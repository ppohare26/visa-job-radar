import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { runScan, dedupe } from "../scanner/scan.mjs";
import { fakeFetch, noSleep, NOW, iso, daysAgo } from "./helpers.mjs";

const config = {
  greenhouse: ["acme", "broken"],
  lever: ["lev"],
  ashby: ["ash"],
  workday: [{ name: "Wd Co", host: "wd.wd1.myworkdayjobs.com", tenant: "wd", site: "Ext" }],
};
// Acme is on the US list; the UK list is too old to use.
const sponsorLists = {
  lists: { USA: { asOf: "2023-09-30", period: "FY2023", entries: { acme: 12 } } },
  status: { USA: { status: "ok", period: "FY2023" }, UK: { status: "stale", period: "1 Oct 2026" } },
};

const routes = () => [
  [/boards\/acme$/, { name: "Acme" }],
  ["/boards/acme/jobs", { jobs: [
    { id: 1, title: "Backend Engineer", absolute_url: "https://a/1", location: { name: "Seattle, WA" }, first_published: iso(1), content: "Go" },
    { id: 2, title: "Backend Engineer", absolute_url: "https://a/2", location: { name: "Seattle, WA" }, first_published: iso(5), content: "Go" },
  ] }],
  ["/boards/broken", { __status: 404 }],
  ["postings/lev", [{ id: "l1", text: "Data Engineer", hostedUrl: "https://l/1", createdAt: daysAgo(2), categories: { location: "London, UK" }, descriptionPlain: "Spark" }]],
  ["job-board/ash", { jobs: [{ id: "s1", title: "ML Engineer", jobUrl: "https://s/1", publishedAt: iso(3), location: "Berlin, Germany", descriptionPlain: "PyTorch" }] }],
  ["/wday/cxs/wd/Ext/jobs", { jobPostings: [{ title: "Software Engineer", externalPath: "/job/X_R1", postedOn: "Posted Today", locationsText: "Toronto, ON" }] }],
  ["/wday/cxs/wd/Ext/job/", { jobPostingInfo: { jobDescription: "Java", location: "Toronto, ON" } }],
];

test("runScan: combines every source, records failures and builds the health summary", async () => {
  const { fetchImpl } = fakeFetch(routes());
  const { jobs, meta } = await runScan({ config, fetchImpl, sleep: noSleep, nowMs: NOW, sponsorLists });
  assert.equal(meta.boards, 5);
  assert.equal(meta.boardsFailed, 1);
  assert.equal(meta.failedShare, 0.2);
  assert.match(meta.failures[0], /greenhouse:broken: HTTP 404/);
  assert.equal(jobs.length, 4, "the duplicate Acme posting is merged");
  assert.deepEqual(meta.bySource, { gh: 1, lv: 1, ab: 1, wd: 1 });
  assert.deepEqual(meta.byCountry, { USA: 1, UK: 1, Germany: 1, Canada: 1 });
  assert.equal(meta.bySponsorship.likely, 1, "Acme is on the US list and the job is in the USA");
  assert.deepEqual(jobs.find((j) => j.company === "Acme").records, [{ country: "USA", text: "12 H-1B approvals in FY2023 (USCIS)" }]);
  assert.deepEqual(meta.withRecords, { USA: 1 });
  assert.equal(meta.sponsorLists.UK.status, "stale", "list status is reported in meta.json");
  assert.ok(jobs.every((j, i) => i === 0 || jobs[i - 1].posted >= j.posted), "newest first");
});

test("runScan: ONLY limits the boards scanned", async () => {
  const { fetchImpl, calls } = fakeFetch(routes());
  const { meta } = await runScan({ config, fetchImpl, sleep: noSleep, nowMs: NOW, only: ["lev"] });
  assert.equal(meta.boards, 1);
  assert.ok(calls.every((c) => c.url.includes("lever")));
});

test("runScan: the time budget stops new requests instead of running forever", async () => {
  const { fetchImpl } = fakeFetch(routes());
  const { meta } = await runScan({ config, fetchImpl, sleep: noSleep, nowMs: NOW, budgetMs: -1 });
  assert.equal(meta.boardsFailed, 5);
  assert.ok(meta.failures.every((f) => /time budget/.test(f)));
});

test("dedupe keeps the newest copy, and prefers one with a description", () => {
  const base = { company: "A", title: "T", location: "L" };
  const out = dedupe([
    { ...base, id: 1, posted: "2026-12-01", described: true },
    { ...base, id: 2, posted: "2026-12-05", described: false },
    { ...base, id: 3, posted: "2026-12-05", described: true },
  ]);
  assert.equal(out.length, 1);
  assert.equal(out[0].id, 3);
});

test("health check passes good data and fails thin or broken data", () => {
  const dir = mkdtempSync(join(tmpdir(), "vjr-"));
  const job = (i) => ({ id: `x${i}`, title: "T", company: "C", url: "https://x", countries: ["USA"], posted: "2026-12-20" });
  const write = (jobs, meta) => {
    writeFileSync(join(dir, "jobs.json"), JSON.stringify(jobs));
    writeFileSync(join(dir, "meta.json"), JSON.stringify({ generatedAt: "2026-12-20T11:20:00Z", jobs: jobs.length, boards: 100, boardsFailed: 2, failedShare: 0.02, seconds: 600, ...meta }));
  };
  const run = () => spawnSync(process.execPath, ["scripts/health.mjs", dir], { env: { ...process.env, MIN_JOBS: "3" }, encoding: "utf8" });

  write([job(1), job(2), job(3)], {});
  assert.equal(run().status, 0, "good data passes");

  write([job(1), job(2)], {});
  assert.equal(run().status, 1, "too few jobs fails");

  write([job(1), job(2), job(3)], { boardsFailed: 10, failedShare: 0.1 });
  assert.equal(run().status, 1, "too many failed boards fails");

  write([job(1), job(2), job(3)], { seconds: 3600 });
  assert.equal(run().status, 1, "too slow fails");

  write([job(1), job(1), job(3)], {});
  assert.equal(run().status, 1, "duplicate ids fail");
  assert.match(readFileSync(join(dir, "jobs.json"), "utf8"), /x1/);
});
