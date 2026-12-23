# Visa Job Radar

[![CI](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml)

A free website that shows freshly posted tech jobs in the USA, Canada, the UK and Europe. Jobs are ranked by how well they fit **your** resume, and each one shows what the posting says about visa sponsorship.

**Site:** https://ppohare26.github.io/visa-job-radar/ (a placeholder until Stage 4)

> **Status: in development.** Stage 2 of 6. See the [roadmap](#roadmap).

## How it will work

- **Every morning, GitHub Actions reads company career sites.** It uses the companies' own public job boards (Greenhouse, Lever, Ashby and Workday), not aggregators. Links go to the real posting, and closed jobs drop off the next day.
- **Each posting is checked for visa wording.** The label is *Sponsors*, *Likely*, *Check* or *No*, and it comes from what the posting itself says.
- **You add your resume on the website.** It's read in your browser and **never uploaded**. The site picks out your skills, years and kind of role, which you can edit, and ranks the jobs by fit.
- **You track your applications** in your own browser.

**It costs $0 to run:** GitHub Actions and Pages are free for public repos, the job boards' APIs are public, and no paid AI is used.

## Roadmap

| Stage | What | Status |
|---|---|---|
| 1 | Repo, CI and placeholder site | Done |
| 2 | Job scanner (Greenhouse, Lever, Ashby, Workday) | In review |
| 3 | Resume reading and job matching | Planned |
| 4 | Website: upload, results, tracker | Planned |
| 5 | Daily automatic scan and deploy | Planned |
| 6 | Privacy, security and v1.0 launch | Planned |

Each stage is built in its own pull request and comes with a QA report in [`docs/qa/`](docs/qa/).

## The scanner

`scanner/scan.mjs` reads about 136 company job boards and writes `jobs.json` and `meta.json` ([format](docs/data-format.md)).

```sh
node scanner/scan.mjs site/data          # full scan, about 10–25 minutes
ONLY=stripe,ramp node scanner/scan.mjs   # just a few boards, for debugging
node scripts/health.mjs site/data        # is the result good enough to publish?
node scripts/sample-check.mjs site/data 50   # open 50 random postings and check they're still open
```

- **Greenhouse, Lever and Ashby** have public JSON APIs, and each company is read in a single request.
- **Workday** rate-limits. Each Workday company is read one request at a time, and the pause between requests doubles after any refusal. Workday lists the newest jobs first, so paging stops at the first posting older than 30 days. Only the newest 50 jobs per company get their full description read.
- The whole scan has a 25-minute budget. Boards that fail are skipped and listed in `meta.json`.

### Add a company

Edit [`scanner/companies.json`](scanner/companies.json):

| Board | Careers URL looks like | Add |
|---|---|---|
| Greenhouse | `boards.greenhouse.io/acme` or `job-boards.greenhouse.io/acme` | `"acme"` to `greenhouse` |
| Lever | `jobs.lever.co/acme` | `"acme"` to `lever` |
| Ashby | `jobs.ashbyhq.com/acme` | `"acme"` to `ashby` |
| Workday | `acme.wd5.myworkdayjobs.com/en-US/External` | `{"name":"Acme","host":"acme.wd5.myworkdayjobs.com","tenant":"acme","site":"External"}` to `workday` |

## Develop

You need Node 20 or later. There are no dependencies to install.

```sh
npm run check   # syntax-check every JavaScript file
npm test        # unit tests
npm run serve   # preview the site at http://localhost:8080
```

## License

[MIT](LICENSE)
