# Stage 6 QA report: Privacy, security and launch (v1.0)

**Done when (from the proposal):** security and privacy checks pass, and you approve the launch.

**Verdict: the security and privacy checks pass.** Launch (the `v1.0` tag) waits for two things:
- your approval;
- the three scheduled daily runs from Stage 5, which start on 2026-12-23 at 11:15 UTC.

## What changed

| Area | Change |
|---|---|
| **Page talks only to its own site** | Kept the strict CSP from Stage 4: `default-src`, `script-src`, `style-src` and `connect-src` all `'self'`; `object-src`, `base-uri` and `form-action` all `'none'`; no inline code, no eval. It is now pinned by a test that reads each directive. `no-referrer` is set, and job links use `noopener noreferrer` |
| **Harmful text in job postings** | The scanner (`scanner/lib/job.mjs`) drops a posting unless its link parses as a real `https` URL (`javascript:`, `data:` and similar are refused). It removes control characters and caps title (200 characters), company (100), location (300), evidence (400) and pay (100). Before this, one bad link from a job board would have failed the health check and blocked the whole day's publish. The page already escapes every value it shows and ignores non-https links; tests now prove it |
| **Oversized input** | The resume is read only up to its first 100,000 characters, so a huge file can't freeze the page. The health gate refuses a `jobs.json` over 5 MB |
| **Workflows** | `persist-credentials: false` on every checkout. Tests check every workflow for: permissions set, no write access to contents, no secrets, no `pull_request_target`, and every checkout dropping the token |
| **Privacy page** | `site/privacy.html`, linked from the footer: what's read, what's saved and where, what the share buttons do, hosting logs, and how to delete your data. It has the same CSP |
| **SECURITY.md** | How to report a vulnerability privately, and what protections are in place |
| **README** | New "Privacy and security" section; roadmap updated |

## Tests

| Suite | Result |
|---|---|
| Unit: 102 tests, 9 new in `tests/security.test.mjs` | All pass |
| Browser: 18 tests, 3 new | All pass |
| Syntax check, actionlint, `npm audit` (0 vulnerabilities) | Pass |

**The new tests:**
- **Links:** http is upgraded; `javascript:`, `JAVASCRIPT:`, `data:`, `ftp:`, protocol-relative, garbage and empty links are refused, and such a posting is dropped.
- **Text fields:** control characters are removed and every field is capped, even when the input is 5,000 characters long.
- **Health:** a data file over 5 MB is refused.
- **Resume:** text past 100,000 characters is ignored, and a long one is read in under 1 second.
- **CSP:** checked directive by directive. No resume text is written to storage.
- **Escaping:** every job field placed into the page's HTML goes through `esc()`. The test scans the page's code for this.
- **Workflows:** least privilege, as listed above.
- **Vendored readers:** pinned versions, and only `site/` is published.
- **Privacy page:** same CSP, linked from the main page, and it states the promises.
- **Browser, harmful job text:**
  - a job whose title, company, location, evidence, pay, level, skills and even id contain `<img onerror>`, `<script>`, `<svg onload>`, `onmouseover` or `javascript:` links;
  - the test lists it, opens Details, hovers, tracks it and opens My applications;
  - **no element from the data reaches the page and no code runs**; the text is shown literally;
  - the `javascript:` and plain-`http` jobs are not shown.
- **Browser, size and speed with 3,000 jobs:**
  - page code on first load: **80 KB** (budget 120 KB, before compression);
  - the PDF and Word readers aren't loaded until needed;
  - ready in **about 70 ms**;
  - resume to ranked list in **about 30 ms**;
  - two filter changes in **about 5 ms**, timed inside the page;
  - at most 50 rows are drawn.
- **Browser, privacy page:** no outside requests, no CSP violations, fits a 390 px screen, **axe: 0 violations**.

**Checking that the tests can fail:** I removed the escaping of the job title, and separately let `javascript:` links through. The escaping unit test and the harmful-text browser test both failed. Both changes were then reverted.

**Real scan with the hardened scanner:** 1,286 jobs, the same as the data live now. 0 dropped, 0 fields clipped, 0.71 MB, and every health check passed. Real postings are unaffected.

## Known limits

- GitHub Pages can't send HTTP security headers, so the CSP is set in the page (`<meta>`). That means `frame-ancestors` (blocking other sites from framing the page) isn't available. The site has no logins or actions worth tricking someone into, so the risk is low.
- Pages and job-board traffic go over HTTPS, but GitHub, as the host, may keep standard server logs. This is stated on the privacy page.
- **Private vulnerability reporting is not yet enabled** on the repo. SECURITY.md relies on it, and it's a one-click repo setting: needs your OK.

## Launch checklist (v1.0)

| Item | Status |
|---|---|
| Security and privacy checks (this report) | ✅ |
| Live site checked after Stage 5 merge | ✅ (see the Stage 5 report) |
| Three scheduled daily runs succeed in a row | ⏳ from 2026-12-23 11:15 UTC |
| Private vulnerability reporting enabled | ⏳ needs your OK |
| Your launch approval | ⏳ |
| Tag `v1.0` and a GitHub release | After the items above |
