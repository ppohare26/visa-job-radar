# Visa Job Radar

[![CI](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml)

A free website that shows freshly posted tech jobs in the USA, Canada, the UK and Europe. Jobs are ranked by how well they fit **your** resume, and each one shows what the posting says about visa sponsorship.

**Site:** https://ppohare26.github.io/visa-job-radar/ (updated every day at 11:15 UTC)

> **Status: in development.** Stage 6 of 6: launch checks. See the [roadmap](#roadmap).

## How it will work

- **Every morning, GitHub Actions reads company career sites.** It uses the public job boards of 164 companies (Greenhouse, Lever and Ashby), not aggregators. Links go to the real posting, and closed jobs drop off the next day.
- **Each posting is checked for visa wording.** The label is *Sponsors*, *Likely*, *Check* or *No*, and it comes from what the posting itself says.
- **You add your resume on the website.** It's read in your browser and **never uploaded**. The site picks out your skills, years and kind of role, which you can edit, and ranks the jobs by fit.
- **You track your applications** in your own browser.

**It costs $0 to run:** GitHub Actions and Pages are free for public repos, the job boards' APIs are public, and no paid AI is used.

## Roadmap

| Stage | What | Status |
|---|---|---|
| 1 | Repo, CI and placeholder site | Done |
| 2 | Job scanner (Greenhouse, Lever, Ashby) | Done |
| 3 | Resume reading and job matching | Done |
| 4 | Website: upload, results, tracker | Done |
| 5 | Daily automatic scan and deploy | Done (3 scheduled runs being verified) |
| 6 | Privacy, security and v1.0 launch | In review |

Each stage is built in its own pull request and comes with a QA report in [`docs/qa/`](docs/qa/).

## The scanner

`scanner/scan.mjs` reads 164 company job boards and writes `jobs.json` and `meta.json` ([format](docs/data-format.md)). A full scan takes under a minute.

```sh
node scanner/scan.mjs site/data              # full scan
ONLY=stripe,ramp node scanner/scan.mjs       # just a few boards, for debugging
node scripts/health.mjs site/data            # is the result good enough to publish?
node scripts/sample-check.mjs site/data 50   # check 50 random postings are still open
```

- Greenhouse, Lever and Ashby have public JSON APIs, and each company is read in one request.
- The visa label comes from the posting's own wording ([rules](docs/data-format.md#sponsorship-labels)).
- Boards that fail are skipped and listed in `meta.json`. The scan has a 25-minute time budget.
- **Workday isn't scanned.** Workday career sites, used for example by PayPal, Visa and NVIDIA, refuse most requests from GitHub's servers. The reader is kept in `scanner/lib/sources/workday.mjs` and those companies are listed under `workdayLater` in `companies.json`, in case that changes.

### Add a company

Find the company's careers page and edit [`scanner/companies.json`](scanner/companies.json):

| Board | Careers URL looks like | Add |
|---|---|---|
| Greenhouse | `boards.greenhouse.io/acme` or `job-boards.greenhouse.io/acme` | `"acme"` to `greenhouse` |
| Lever | `jobs.lever.co/acme` | `"acme"` to `lever` |
| Ashby | `jobs.ashbyhq.com/acme` | `"acme"` to `ashby` |

## Matching

`site/match.js` turns resume text into a profile and scores each job. It runs in the browser, and the same code runs in the tests.

- **Profile:** the skills found ([`site/skills.js`](site/skills.js)), years of experience, the kinds of role, and whether the resume shows people management. The resume text itself is not kept.
- **Years:** a stated number ("6+ years of experience") wins. Otherwise the dates in the Experience section are added up, counting overlaps once and ignoring Education.
- **Fit score (out of 100):**
  - Skills: up to 60, for the share of the job's skills you have (counting up to 10 of them). Halved if you have none of the skills named in the job title.
  - Kind of role: 25 for your main kind, 20 for another of yours, and partial credit for related kinds.
  - Experience: up to 15, for the years asked for and the level in the title. Manager roles need a management background.
- **Grades:** **A** is 70 or more with a good experience fit and at least 3 of the job's skills, **B** is 50 or more, and **C** is 35 or more.

`site/resume-file.js` reads PDF, Word (.docx) and text files in the browser. The PDF and Word readers (pdf.js and mammoth) are saved in [`site/vendor/`](site/vendor/README.md), so nothing is loaded from other sites.

```sh
node scripts/match-report.mjs site/data 10   # top 10 jobs for each sample resume, for review
```

## Daily run

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs **every day at 11:15 UTC**, on every push to `main`, and on demand. It needs no secrets.

1. Download the job data that's live now, for comparison.
2. Scan the company job boards.
3. **Health gate** ([`scripts/choose-data.mjs`](scripts/choose-data.mjs)): today's scan is published only if it has at least 1,000 jobs, no more than 5% of boards failed, it took under 30 minutes, every job is well formed, and it has at least half as many jobs as the data live now.
4. Deploy the site with that data to GitHub Pages.

If a **scheduled** scan fails the gate, nothing is deployed, so yesterday's site stays up, and GitHub emails the repo owner that the run failed. On a **push**, a failed scan doesn't block the code: the site is deployed with the data that's live now, and the page shows how old it is. On pull requests that change the scanner, the scan and gate run without deploying.

GitHub pauses scheduled workflows in public repos after 60 days without activity. [`keepalive.yml`](.github/workflows/keepalive.yml) re-enables the daily run through the API on the 1st of each month, without making commits. If it's ever paused anyway, GitHub emails a warning and it can be re-enabled with one click on the Actions tab.

## The website

[`site/index.html`](site/index.html), [`site/app.js`](site/app.js) (the page) and [`site/app-core.js`](site/app-core.js) (filters, tracker, CSV and the AI-chat text, tested in Node).

- **Resume:** choose or drop a PDF, Word or text file, or paste the text. The profile it finds (skills, years, kinds of role) can be edited and is used straight away.
- **Choices:** countries, a visa filter (hide *No* by default), how recent, minimum fit, remote only, hide internships and manager roles, and a search box.
- **Results:** best fit first. **Details** on each job shows the score breakdown, the skills you have and don't, and the sentence that decided the visa label.
- **My applications:** set a status (Saved, Applied, Interviewing, Offer, Rejected, Not interested) and a note. Tracked jobs stay even after the posting closes.
- **Download CSV** and **Copy for an AI chat** (your profile and the jobs shown, ready to paste into any AI chat; the resume text isn't included).
- Works on phones, follows the device's dark mode (or pick a theme), and passes automated accessibility checks (axe-core).
- **Privacy:** the page loads nothing from other sites (its Content-Security-Policy only allows this site). The resume text is never stored; the profile, choices and applications are saved in your browser's localStorage only, and *Forget everything on this device* clears them.

## Privacy and security

- **Your resume never leaves your device.** It's read in the browser, and the text is never stored. Only the profile you can see, your choices and your tracked jobs are saved, in your browser's localStorage. There are no accounts, cookies, analytics or ads. See the [privacy page](https://ppohare26.github.io/visa-job-radar/privacy.html).
- **The page can only talk to its own site.** Its Content-Security-Policy allows nothing from other sites and no inline code or eval.
- **Job postings are untrusted input.** The scanner drops postings without a real `https` link and caps every text field. The page escapes everything it shows. Tests feed hostile postings (script tags, event handlers, `javascript:` links) through the real page and check nothing runs.
- **Size and speed budget,** checked in the browser tests:
  - the first load is about 80 KB of page code;
  - the PDF and Word readers load only when such a file is chosen;
  - with 3,000 jobs, the page is ready in well under a second.
- **Workflows** use read-only tokens by default, drop the token after checkout, and use no secrets.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Develop

You need Node 20 or later. The site and the scanner have no dependencies. The browser tests use Playwright.

```sh
npm run check          # syntax-check every JavaScript file
npm test               # unit tests
npm ci && npx playwright install chromium
npm run test:browser   # resumes as PDF/Word/text, and the whole site end to end, in headless Chromium
npm run serve          # preview the site at http://localhost:8080
```

## License

[MIT](LICENSE)
