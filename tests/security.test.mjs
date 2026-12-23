// Security and privacy rules (Stage 6). The browser-side checks are in tests/browser/site.test.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeJob, clip, safeUrl, LIMITS } from "../scanner/lib/job.mjs";
import { profileFromText, MAX_RESUME_CHARS } from "../site/match.js";
import { shapeChecks } from "../scripts/lib/health.mjs";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const base = { source: "gh", board: "acme", company: "Acme", id: "1", title: "Backend Engineer", url: "https://acme.example/jobs/1", location: "Austin, TX", postedMs: Date.UTC(2026, 11, 20), text: "" };

test("links: only real https web links survive; http is upgraded", () => {
  assert.equal(safeUrl("http://acme.example/j?x=1"), "https://acme.example/j?x=1");
  assert.equal(safeUrl(" https://acme.example/j "), "https://acme.example/j");
  for (const bad of ["javascript:alert(1)", "JAVASCRIPT:alert(1)", "data:text/html,<script>", "ftp://x.example", "//evil.example", "not a url", "", null]) {
    assert.equal(safeUrl(bad), null, String(bad));
  }
  assert.equal(makeJob({ ...base, url: "javascript:alert(document.cookie)" }), null, "a posting without a usable link is dropped, not published");
});

test("posting text: control characters removed and every field capped", () => {
  assert.equal(clip("a\u0000b\u2028c\n\td", 50), "a b c d");
  assert.equal(clip("x".repeat(300), 10), "xxxxxxxxx…");
  const j = makeJob({ ...base, title: "T".repeat(5000), company: "C".repeat(5000), location: `Austin, TX ${"L".repeat(5000)}`, text: `We will sponsor your visa. ${"z".repeat(5000)}` });
  assert.ok(j.title.length <= LIMITS.title);
  assert.ok(j.company.length <= LIMITS.company);
  assert.ok(j.location.length <= LIMITS.location);
  assert.ok(j.evidence.length <= LIMITS.evidence);
  // HTML in postings is kept as plain text here; the page escapes it when showing it (browser test).
  const h = makeJob({ ...base, title: '<img src=x onerror="alert(1)">Engineer' });
  assert.equal(h.title, '<img src=x onerror="alert(1)">Engineer');
});

test("health: an oversized data file is refused", () => {
  const big = { jobs: [{ id: "a", title: "x".repeat(6e6), company: "C", url: "https://x.example", countries: ["USA"], posted: "2026-12-20" }], meta: { generatedAt: "2026-12-23T00:00:00Z", jobs: 1 } };
  const failed = shapeChecks(big).filter(([, ok]) => !ok).map(([n]) => n);
  assert.deepEqual(failed, ["jobs.json is under 5 MB (visitors download it)"]);
});

test("resume: only the first 100,000 characters are read, so a huge file can't freeze the page", () => {
  const text = "Skills: Python, Django\n" + "x ".repeat(MAX_RESUME_CHARS) + "\nSkills: Haskell";
  const t0 = performance.now();
  const p = profileFromText(text);
  assert.ok(performance.now() - t0 < 1000);
  assert.ok(p.skills.includes("Python"));
  assert.ok(!p.skills.includes("Haskell"), "text past the cap is ignored");
});

test("page: strict CSP; nothing from other sites; no inline code; links don't leak the page", () => {
  const html = read("site/index.html");
  const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  const dir = Object.fromEntries(csp.split(";").map((d) => d.trim().split(/\s+/)).map(([k, ...v]) => [k, v.join(" ")]));
  assert.equal(dir["default-src"], "'self'");
  assert.equal(dir["script-src"], "'self'");
  assert.equal(dir["style-src"], "'self'");
  assert.equal(dir["connect-src"], "'self'", "the page can only fetch from its own site, so a resume can't be sent anywhere");
  assert.equal(dir["object-src"], "'none'");
  assert.equal(dir["base-uri"], "'none'");
  assert.equal(dir["form-action"], "'none'");
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  const app = read("site/app.js");
  assert.match(app, /target="_blank" rel="noopener noreferrer"/);
  assert.doesNotMatch(app, /localStorage\.setItem\([^)]*text/i, "resume text is never stored");
});

test("every value from job data is escaped before it reaches the page", () => {
  const app = read("site/app.js");
  // Each ${…} in an HTML template that reads job data (j.…, job.…) must go through esc() or be a number/known value.
  const html = [...app.matchAll(/`[^`]*<[a-z][^`]*`/gs)].map((m) => m[0]).join("\n");
  const raw = [...html.matchAll(/\$\{\s*(j|job|r\.job|a\.job)\.([a-zA-Z]+)\s*\}/g)].map((m) => m[0]);
  assert.deepEqual(raw, [], "unescaped job fields in HTML");
});

test("workflows: least privilege, no stored credentials, no secrets", () => {
  for (const f of ["ci.yml", "pages.yml", "keepalive.yml"]) {
    const wf = read(`.github/workflows/${f}`);
    assert.match(wf, /^permissions:/m, `${f} sets permissions`);
    assert.doesNotMatch(wf, /permissions:\s*write-all|contents: write/, `${f} can't push`);
    assert.doesNotMatch(wf, /secrets\.(?!GITHUB_TOKEN)/, `${f} uses no secrets`);
    assert.doesNotMatch(wf, /pull_request_target/, `${f} never runs PR code with write access`);
    const checkouts = (wf.match(/actions\/checkout@/g) || []).length;
    assert.equal((wf.match(/persist-credentials: false/g) || []).length, checkouts, `${f}: every checkout drops the token`);
  }
});

test("vendored readers are the audited versions, and only the site's own folder is published", () => {
  const readme = read("site/vendor/README.md");
  assert.match(readme, /6\.5\.438/);
  assert.match(readme, /1\.13\.1/);
  const pages = read(".github/workflows/pages.yml");
  assert.match(pages, /upload-pages-artifact@v\d+\n\s+if: [^\n]+\n\s+with:\n\s+path: site\n/);
});

test("privacy page: same locked-down CSP, linked from the main page, says the resume isn't uploaded", () => {
  const p = read("site/privacy.html");
  const csp = (h) => h.match(/Content-Security-Policy" content="([^"]+)"/)[1].replace(/ worker-src 'self';| font-src 'self';/g, "");
  assert.equal(csp(p), csp(read("site/index.html")));
  assert.doesNotMatch(p, /<script(?![^>]*src="theme\.js")/, "only the theme script");
  assert.match(p, /never leaves your device/);
  assert.match(p, /Forget everything on this device/);
  assert.match(read("site/index.html"), /<a href="privacy\.html">Privacy<\/a>/);
  assert.match(read("SECURITY.md"), /Report a vulnerability/);
});
