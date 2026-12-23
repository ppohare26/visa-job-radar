# Visa Job Radar

[![CI](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml)

A free website that shows freshly posted tech jobs in the USA, Canada, the UK and Europe. Jobs are ranked by how well they fit **your** resume, and each one shows what the posting says about visa sponsorship.

**Site:** https://ppohare26.github.io/visa-job-radar/ (a placeholder until Stage 4)

> **Status: in development.** Stage 3 of 6. See the [roadmap](#roadmap).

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
| 3 | Resume reading and job matching | In review |
| 4 | Website: upload, results, tracker | Planned |
| 5 | Daily automatic scan and deploy | Planned |
| 6 | Privacy, security and v1.0 launch | Planned |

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
- **Grades:** **A** is 70 or more with a good experience fit, **B** is 50 or more, and **C** is 35 or more.

`site/resume-file.js` reads PDF, Word (.docx) and text files in the browser. The PDF and Word readers (pdf.js and mammoth) are saved in [`site/vendor/`](site/vendor/README.md), so nothing is loaded from other sites.

```sh
node scripts/match-report.mjs site/data 10   # top 10 jobs for each sample resume, for review
```

## Develop

You need Node 20 or later. The site and the scanner have no dependencies. The browser tests use Playwright.

```sh
npm run check          # syntax-check every JavaScript file
npm test               # unit tests
npm ci && npx playwright install chromium
npm run test:browser   # read the sample resumes as PDF, Word and text in headless Chromium
npm run serve          # preview the site at http://localhost:8080
```

## License

[MIT](LICENSE)
