# Visa Job Radar

[![CI](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml)

A free website that shows freshly posted tech jobs in the USA, Canada, the UK and Europe. Jobs are ranked by how well they fit **your** resume, and each one shows what the posting says about visa sponsorship.

**Site:** https://ppohare26.github.io/visa-job-radar/ (a placeholder until Stage 4)

> **Status: in development.** Stage 1 of 6. See the [roadmap](#roadmap).

## How it will work

- **Every morning, GitHub Actions reads company career sites.** It uses the companies' own public job boards (Greenhouse, Lever, Ashby and Workday), not aggregators. Links go to the real posting, and closed jobs drop off the next day.
- **Each posting is checked for visa wording.** The label is *Sponsors*, *Likely*, *Check* or *No*, and it comes from what the posting itself says.
- **You add your resume on the website.** It's read in your browser and **never uploaded**. The site picks out your skills, years and kind of role, which you can edit, and ranks the jobs by fit.
- **You track your applications** in your own browser.

**It costs $0 to run:** GitHub Actions and Pages are free for public repos, the job boards' APIs are public, and no paid AI is used.

## Roadmap

| Stage | What | Status |
|---|---|---|
| 1 | Repo, CI and placeholder site | In review |
| 2 | Job scanner (Greenhouse, Lever, Ashby, Workday) | Planned |
| 3 | Resume reading and job matching | Planned |
| 4 | Website: upload, results, tracker | Planned |
| 5 | Daily automatic scan and deploy | Planned |
| 6 | Privacy, security and v1.0 launch | Planned |

Each stage is built in its own pull request and comes with a QA report in [`docs/qa/`](docs/qa/).

## Develop

You need Node 20 or later. There are no dependencies to install.

```sh
npm run check   # syntax-check every JavaScript file
npm test        # unit tests
npm run serve   # preview the site at http://localhost:8080
```

## License

[MIT](LICENSE)
