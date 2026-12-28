// The daily publish: health rules, the choice between today's scan and the data live now,
// and the workflow wiring (schedule, health gate before deploy, keep-alive).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { healthChecks, shapeChecks, passes } from "../scripts/lib/health.mjs";
import { choose } from "../scripts/choose-data.mjs";

const LIMITS = { minJobs: 3, maxFailedShare: 0.05, maxMinutes: 30, minShareOfPrevious: 0.5 };
const job = (i) => ({ id: `gh:x:${i}`, title: "Engineer", company: "X", url: `https://x.example/${i}`, countries: ["USA"], posted: "2026-12-22" });
const data = (n, meta = {}) => ({ jobs: Array.from({ length: n }, (_, i) => job(i)), meta: { generatedAt: "2026-12-23T11:20:00Z", jobs: n, boards: 100, boardsFailed: 0, failedShare: 0, seconds: 30, ...meta } });
const failing = (checks) => checks.filter((c) => !c.ok).map((c) => c.name);

test("health: a good scan passes; each rule can fail it", () => {
  assert.ok(passes(healthChecks(data(10), null, LIMITS)));
  assert.match(failing(healthChecks(data(2), null, LIMITS))[0], /at least 3 jobs/);
  assert.match(failing(healthChecks(data(10, { failedShare: 0.1, boardsFailed: 10 }), null, LIMITS))[0], /boards failed/);
  assert.match(failing(healthChecks(data(10, { seconds: 31 * 60 }), null, LIMITS))[0], /30 minutes/);
  assert.match(failing(healthChecks(data(10, { jobs: 9 }), null, LIMITS))[0], /agree/);
  const dup = data(10); dup.jobs[1].id = dup.jobs[0].id;
  assert.deepEqual(failing(healthChecks(dup, null, LIMITS)), ["ids are unique"]);
  const http = data(10); http.jobs[3].url = "http://x.example";
  assert.match(failing(healthChecks(http, null, LIMITS))[0], /https link/);
});

test("health: sponsor-list facts must be well formed and come from a list in date", () => {
  const withRecord = (record, status = "ok") => {
    const d = data(10, { sponsorLists: { USA: { status }, UK: { status: "ok" } } });
    d.jobs[0].records = [record];
    return d;
  };
  const rule = /sponsor-list fact/;
  assert.ok(passes(healthChecks(withRecord({ country: "USA", text: "61 H-1B approvals in FY2023 (USCIS)" }), null, LIMITS)));
  assert.match(failing(healthChecks(withRecord({ country: "USA", text: "61 approvals" }, "stale"), null, LIMITS))[0], rule, "a stale list's fact");
  assert.match(failing(healthChecks(withRecord({ country: "UK", text: "Licensed UK sponsor" }), null, LIMITS))[0], rule, "a country the job isn't in");
  assert.match(failing(healthChecks(withRecord({ country: "USA", text: "x".repeat(121) }), null, LIMITS))[0], rule, "too long");
  assert.match(failing(healthChecks(withRecord({ country: "USA", text: "" }), null, LIMITS))[0], rule, "empty");
  const none = data(10); none.jobs[0].records = [];
  assert.match(failing(healthChecks(none, null, LIMITS))[0], rule, "an empty list is left out, not written as []");
  assert.ok(passes(healthChecks(data(10), null, LIMITS)), "jobs without facts (and older data) pass");
});

test("health: a scan with less than half of the jobs live now is refused", () => {
  assert.ok(passes(healthChecks(data(10), data(20), LIMITS)), "exactly half is fine");
  assert.match(failing(healthChecks(data(9), data(20), LIMITS))[0], /50% of the 20 jobs now live/);
  assert.ok(passes(healthChecks(data(10), null, LIMITS)), "no comparison on the first run");
});

test("shape: what the website needs, whatever the size", () => {
  assert.ok(shapeChecks(data(1)).every(([, ok]) => ok));
  assert.ok(!shapeChecks({ jobs: "nope", meta: {} }).every(([, ok]) => ok));
  assert.ok(!shapeChecks(null).every(([, ok]) => ok));
});

test("choose: fresh when healthy, else the live data, else nothing", () => {
  process.env.MIN_JOBS = "3";
  assert.equal(choose(data(1300), data(1200)).choice, "fresh");
  assert.equal(choose(data(100), data(1200)).choice, "previous", "shrunk scan keeps live data");
  assert.equal(choose(null, data(1200)).choice, "previous", "scan crashed");
  assert.equal(choose(null, null).choice, "none");
  assert.equal(choose(data(5), { jobs: [], meta: {} }).choice, "none", "broken live data is not reused");
});

// Runs the real CLI against temporary folders.
function cli(fresh, previous, extraEnv = {}, args = []) {
  const root = mkdtempSync(join(tmpdir(), "vjr-"));
  const write = (name, d) => { if (!d) return; mkdirSync(join(root, name)); for (const k of ["jobs", "meta"]) writeFileSync(join(root, name, `${k}.json`), JSON.stringify(d[k])); };
  write("fresh", fresh);
  write("previous", previous);
  const out = join(root, "site-data");
  const env = { ...process.env, MIN_JOBS: "3", GITHUB_OUTPUT: join(root, "out.txt"), GITHUB_STEP_SUMMARY: join(root, "summary.md"), FRESH_ONLY: "", ...extraEnv };
  const r = spawnSync(process.execPath, ["scripts/choose-data.mjs", join(root, "fresh"), join(root, "previous"), out, ...args], { env, encoding: "utf8" });
  const published = existsSync(join(out, "jobs.json")) ? JSON.parse(readFileSync(join(out, "jobs.json"), "utf8")).length : null;
  return { code: r.status, stdout: r.stdout, output: readFileSync(env.GITHUB_OUTPUT, "utf8"), summary: readFileSync(env.GITHUB_STEP_SUMMARY, "utf8"), published };
}

test("CLI: publishes today's scan when healthy", () => {
  const r = cli(data(12), data(10));
  assert.equal(r.code, 0);
  assert.equal(r.output, "choice=fresh\n");
  assert.equal(r.published, 12);
  assert.match(r.summary, /Publishing today's scan/);
});

test("CLI: on a push, a broken scan keeps the live data so code still deploys", () => {
  const r = cli(data(2), data(10));
  assert.equal(r.code, 0);
  assert.equal(r.output, "choice=previous\n");
  assert.equal(r.published, 10);
  assert.match(r.stdout, /::warning::/);
});

test("CLI: scheduled runs and pull requests publish only a fresh scan", () => {
  for (const r of [cli(data(2), data(10), { FRESH_ONLY: "true" }), cli(data(2), data(10), {}, ["--fresh-only"])]) {
    assert.equal(r.code, 1, "the run fails, so nothing deploys and GitHub emails the owner");
    assert.equal(r.published, null);
    assert.match(r.summary, /Not publishing/);
  }
  assert.equal(cli(data(12), null, { FRESH_ONLY: "true" }).code, 0, "first run, healthy: fine");
});

test("CLI: nothing usable fails", () => {
  const r = cli(null, null);
  assert.equal(r.code, 1);
  assert.equal(r.output, "choice=none\n");
  assert.equal(r.published, null);
});

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("workflow: daily at 11:15 UTC, health gate before upload, deploy only after a good build, never on PRs", () => {
  const wf = read(".github/workflows/pages.yml");
  assert.match(wf, /schedule:\s*\n\s*- cron: "15 11 \* \* \*"/);
  assert.match(wf, /push:\s*\n\s*branches: \[main\]/);
  assert.match(wf, /workflow_dispatch:/);
  const gate = wf.indexOf("scripts/choose-data.mjs fresh previous site/data");
  const upload = wf.indexOf("actions/upload-pages-artifact@");
  assert.ok(gate > 0 && upload > gate, "health gate runs before the site is packaged");
  const chooseStep = wf.slice(wf.indexOf("id: choose"), wf.indexOf("- name:", wf.indexOf("id: choose")));
  assert.ok(chooseStep.includes("choose-data.mjs"));
  assert.doesNotMatch(chooseStep, /continue-on-error/, "a failed gate stops the build");
  // Feeds (Stage 7.4) are written after the gate, from the chosen data, and can't stop the day's jobs.
  const feeds = wf.indexOf("run: node scripts/feeds.mjs site/data site/feeds");
  assert.ok(feeds > gate && feeds < upload, "feeds are made from the chosen data, before the site is packaged");
  assert.match(wf.slice(wf.lastIndexOf("- name:", feeds), feeds), /continue-on-error: true/);
  assert.match(wf, /FRESH_ONLY: \$\{\{ github\.event_name == 'schedule' \|\| github\.event_name == 'pull_request' \}\}/);
  assert.match(wf, /deploy:[\s\S]*needs: build[\s\S]*if: github\.event_name != 'pull_request'/);
  assert.match(wf, /^permissions:\s*\n\s*contents: read\s*$/m, "workflow token is read-only by default");
  assert.match(wf, /timeout-minutes: 40/);
  assert.doesNotMatch(wf, /secrets\./, "needs no secrets");
});

test("workflow: sponsor lists come from the cache, are refreshed without failing the run, and reach the scanner", () => {
  const wf = read(".github/workflows/pages.yml");
  const at = (s) => { const i = wf.indexOf(s); assert.ok(i >= 0, `missing: ${s}`); return i; };
  const restore = at("uses: actions/cache/restore@v6"), refresh = at("run: node scanner/sponsors.mjs .sponsors");
  const save = at("uses: actions/cache/save@v6"), scan = at("run: node scanner/scan.mjs fresh");
  assert.ok(restore < refresh && refresh < save && save < scan, "restore → refresh → save → scan");
  const refreshStep = wf.slice(wf.lastIndexOf("- name:", refresh), refresh);
  assert.match(refreshStep, /continue-on-error: true/, "a government site being down never fails the run");
  assert.match(refreshStep, /timeout-minutes: 10/);
  assert.match(wf.slice(wf.lastIndexOf("- name:", save), save), /if: always\(\) && github.event_name != 'pull_request'/);
  assert.match(wf.slice(wf.lastIndexOf("- name:", scan), scan), /SPONSORS_DIR: \.sponsors/);
  assert.match(wf, /restore-keys: sponsor-lists-/);
  assert.match(read(".gitignore"), /^\.sponsors\/$/m, "the lists are never committed");
  assert.doesNotMatch(wf, /path: \.sponsors[\s\S]*upload-pages-artifact[\s\S]*path: \.sponsors/, "the lists are not published");
});

test("keep-alive: monthly, re-enables via the API, no commits, minimal permissions", () => {
  const wf = read(".github/workflows/keepalive.yml");
  assert.match(wf, /cron: "0 12 1 \* \*"/);
  assert.match(wf, /permissions:\s*\n\s*actions: write\s*\n/);
  assert.doesNotMatch(wf, /contents: write|git push|git commit/);
  assert.match(wf, /actions\/workflows\/\$wf\/enable/);
  assert.match(wf, /for wf in pages\.yml keepalive\.yml/);
});
