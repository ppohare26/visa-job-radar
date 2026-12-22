// Stage 1 checks: the repo skeleton is complete and the placeholder page is sound.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("package.json is an ES module project with test and check scripts", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.type, "module");
  assert.equal(pkg.license, "MIT");
  assert.ok(pkg.scripts.test, "has a test script");
  assert.ok(pkg.scripts.check, "has a check script");
  assert.match(pkg.engines.node, />=\s*20/);
  assert.equal(pkg.dependencies, undefined, "no runtime dependencies, so it stays free and simple");
});

test("LICENSE is MIT", () => {
  assert.match(read("LICENSE"), /^MIT License/);
});

test(".gitignore keeps generated job data out of git", () => {
  const lines = read(".gitignore").split("\n").map((l) => l.trim());
  assert.ok(lines.includes("site/data/"));
  assert.ok(lines.includes("node_modules/"));
});

test("README explains the project, the stages and the privacy promise", () => {
  const md = read("README.md");
  assert.match(md, /^# Visa Job Radar/m);
  assert.match(md, /never (leaves|uploaded)/i);
  for (let n = 1; n <= 6; n++) assert.match(md, new RegExp(`\\|\\s*${n}\\s*\\|`), `roadmap lists stage ${n}`);
});

test("placeholder page is valid, self-contained and loads nothing from other sites", () => {
  const html = read("site/index.html");
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  assert.match(html, /Content-Security-Policy/);
  assert.doesNotMatch(html, /<script[^>]+src=/i, "no external scripts");
  assert.doesNotMatch(html, /<link[^>]+rel="stylesheet"[^>]+href="https?:/i, "no external stylesheets");
  // Every opened main element is closed
  assert.equal((html.match(/<main>/g) || []).length, (html.match(/<\/main>/g) || []).length);
});

test("workflows exist: CI on every push and PR, Pages deploy from main", () => {
  assert.ok(existsSync(new URL("../.github/workflows/ci.yml", import.meta.url)));
  const ci = read(".github/workflows/ci.yml");
  assert.match(ci, /pull_request/);
  assert.match(ci, /npm test/);
  const pages = read(".github/workflows/pages.yml");
  assert.match(pages, /branches:\s*\[main\]/);
  assert.match(pages, /actions\/deploy-pages@/);
  assert.match(pages, /path:\s*site/);
});

test("no personal data or secrets are committed", () => {
  for (const f of ["README.md", "site/index.html", "package.json"]) {
    const t = read(f);
    assert.doesNotMatch(t, /[A-Za-z0-9._%+-]+@(gmail|yahoo|outlook|hotmail)\.com/i, `${f} has no personal email`);
    assert.doesNotMatch(t, /(ghp_|github_pat_|sk-[A-Za-z0-9]{20})/, `${f} has no tokens`);
  }
});

test("Pages upload and deploy actions are on matching current majors", () => {
  // upload-pages-artifact@v3 with the current Pages service fails with "No artifacts named github-pages".
  // Keep upload-pages-artifact and deploy-pages on the same major, at v5 or later.
  const pages = read(".github/workflows/pages.yml");
  const up = Number(pages.match(/actions\/upload-pages-artifact@v(\d+)/)[1]);
  const dep = Number(pages.match(/actions\/deploy-pages@v(\d+)/)[1]);
  assert.ok(up >= 5, `upload-pages-artifact v${up} is too old`);
  assert.equal(up, dep, "upload-pages-artifact and deploy-pages majors match");
});
