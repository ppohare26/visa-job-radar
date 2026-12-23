# Stage 4 QA report: Website

**Done when (from the proposal):** end-to-end browser tests (Playwright) of upload → results → track → reload pass, and the site works on a phone-sized screen.

**Verdict: passes.** Details and known limits below.

## What was built

- `site/index.html`, `site/style.css`, `site/theme.js` and `site/app.js`: the full page.
- `site/app-core.js`: saved state, filters, tracker, CSV and the AI-chat text. It has no page code, so it's unit-tested in Node.
- Features:
  - Resume: upload (button or drop) or paste.
  - Editable profile: skills, years, main and other kinds of role, people management.
  - Choices: countries with job counts, visa filter, posted within, minimum fit, remote only, hide internships and manager roles, and search.
  - Ranked table, with **Details** per job showing the score breakdown, matched and missing skills, and the visa evidence sentence.
  - Hide and unhide jobs.
  - **My applications**: status and note per job; a job stays listed after its posting closes.
  - **Download CSV** and **Copy for an AI chat**, with a fallback dialog when the browser blocks copying.
  - Light and dark themes (follow the device, or choose one).
  - **Forget everything on this device.**
- The page has a strict Content-Security-Policy:
  - Scripts, styles, data and workers come only from this site.
  - No inline scripts or styles, no eval.
  - System fonts only: the prototype's Google Fonts and CDN scripts are gone.

## Removing the remaining links to the original job seeker

As agreed before this stage:

- "CBDC" was removed from the Fintech/Banking keyword in `site/skills.js`.
- The backend sample resume (`tests/fixtures/resumes/backend.txt`) is rewritten as a made-up person, Taylor Brooks. The stack is now Python/Django, Flask/FastAPI, RabbitMQ/Celery, MySQL, Elasticsearch, Azure and e-commerce.
  - `expected.json` now also checks that Go, Kafka, Kubernetes, Payments, Fraud/Risk and Java are *not* found.
  - `docs/qa/stage-3-match-report.md` and the Stage 3 QA report's description of the sample were regenerated or updated to match.
- A repo-wide search finds no remaining mention of the old sample's names or of CBDC.

## Matching change found while reviewing

With the new sample, "Lead Salesforce Developer" (Asana) and "Senior Automation Engineer" (Lucid) scored A from only two generic skills (REST APIs and CI/CD).

- **Fix:** an A now also needs at least 3 of the job's skills. Otherwise it's at most a B.
- A unit test covers the rule. The README's grade description was updated.

## Tests

| Suite | Result |
|---|---|
| Unit (`npm test`): 83 tests, 12 new: 10 for `app-core`, 1 for the A rule, and the page check now covers the real page and its scripts | All pass |
| Browser (`npm run test:browser`): 15 tests, 8 for resume files and 7 new end-to-end site tests | All pass |
| Syntax check (`npm run check`), actionlint | Pass |

The new end-to-end tests (`tests/browser/site.test.mjs`) use fixture jobs dated relative to today. Every test also asserts:

- **no requests to other sites**,
- **no CSP violations**,
- **no script errors**.

| Test | Checks |
|---|---|
| First visit | Header shows "10 open jobs from 10 companies · updated 3 h ago"; asks for a resume; CSV disabled |
| **Upload → results → track → reload** | DOCX upload: profile finds Python, Django, RabbitMQ and MySQL, 8 years, backend.<br>Best fit first: Shopwave, A 100. Default filters hide the won't-sponsor, UK, Germany, intern and 20-day-old jobs.<br>Each filter (country, the 3 visa levels, age, remote, search) and the empty-list hint.<br>Remove and re-add a skill.<br>Details show the evidence sentence and "Skills 60/60 · Kind of role 25/25 · Experience 15/15".<br>Track 2 jobs; hide and unhide one.<br>**Reload:** years, countries, age and status are all kept, and no resume text is in storage. My applications lists newest first; a note is added.<br>**Next day, posting closed:** it's gone from Matches but stays in My applications as "No longer listed" with the note kept. Untracking removes it |
| PDF, CSV, AI chat | PDF made by Chromium reads the same profile.<br>CSV filename, header, one line per job shown, first line "A, 100 … Interviewing".<br>Clipboard text has the profile and jobs, and no resume text |
| Errors | Missing job list shows a clear message; an unsupported file and a too-short paste show friendly errors; a full paste then works |
| **Phone (375 × 740)** | No sideways scrolling, with or without Details open.<br>Rows render as cards; the status control is at least 24 px tall.<br>Tracking works.<br>**axe: 0 violations** |
| Dark mode | Dark on a dark device; the theme menu switches to light and is remembered.<br>**axe: 0 violations** in dark, light, and light on My applications (WCAG 2.1 A/AA and best-practice rules) |
| Keyboard | Arrow keys move between tabs and keep focus; Forget clears storage and returns to the first-visit state |

**Checking that the tests can fail:** I added an outside fetch, an inline style and an unlabelled input to the page. All 7 site tests failed, from CSP violations and axe violations. The change was then reverted.

## Manual review with a real scan

- Scan: 1,286 jobs, 0 boards failed.
- Screenshots taken at desktop 1366 px (light and dark) and phone 390 px.
- With the backend sample, 27 jobs show by default (USA, 7 days, A–B). It took about 30 ms from choosing the file to seeing results.
- Fixed after review:
  - The Visa menu labels were cut off: shortened.
  - Repeated places in location text ("Remote - United States; Remote - United States") are now shown once.

## Known limits

- **The live site shows "job list isn't available" until Stage 5.** The Pages workflow still deploys `site/` without `data/`; publishing the daily scan is Stage 5.
- Some non-engineering titles (e.g. "Senior Business Engineer - Ads") are still treated as backend roles by the title rules. The new A rule limits the effect; a better title list is a Stage 7 candidate.
- When a company lists the same role twice (e.g. a US and a Canada posting), both show. They have different links and pay.
- Not covered by automated tests:
  - drag-and-drop upload (the same code path as the file button),
  - the copy fallback dialog,
  - real iOS Safari and Firefox (only Chromium is tested).
