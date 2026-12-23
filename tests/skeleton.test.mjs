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

test("site page is valid, self-contained and loads nothing from other sites", () => {
  const html = read("site/index.html");
  assert.match(html, /^<!DOCTYPE html>/i);
  assert.match(html, /<html lang="en">/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /<title>[^<]+<\/title>/);
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)?.[1] || "";
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /script-src 'self'(;|$)/, "scripts only from this site, no inline or eval");
  assert.doesNotMatch(csp, /unsafe-(inline|eval)|https?:|\*/, "CSP allows nothing from other sites");
  for (const m of html.matchAll(/<(script|link|img|iframe)\b[^>]*\b(src|href)="([^"]+)"/gi)) {
    assert.doesNotMatch(m[3], /^(https?:)?\/\//i, `${m[1]} ${m[3]} is local`);
  }
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, "no inline scripts");
  assert.doesNotMatch(html, /\sstyle="/i, "no inline styles (the CSP blocks them)");
  // The only outside link is the project's own GitHub page.
  const outside = [...html.matchAll(/href="(https?:[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(outside)], ["https://github.com/ppohare26/visa-job-radar"]);
  assert.equal((html.match(/<main\b/g) || []).length, (html.match(/<\/main>/g) || []).length);
});

test("site scripts load nothing from other sites", () => {
  for (const f of ["app.js", "app-core.js", "match.js", "skills.js", "resume-file.js", "theme.js"]) {
    const js = read(`site/${f}`);
    assert.doesNotMatch(js, /(fetch|import)\(\s*["'`]https?:/, `${f} fetches only from this site`);
    assert.doesNotMatch(js, /from\s+["']https?:/, `${f} imports only local modules`);
    assert.doesNotMatch(js, /\beval\(|new Function\(/, `${f} doesn't eval`);
  }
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
