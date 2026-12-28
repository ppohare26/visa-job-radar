# Visa Job Radar

[![CI](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml/badge.svg)](https://github.com/ppohare26/visa-job-radar/actions/workflows/ci.yml)

A free website that shows freshly posted tech jobs in the USA, Canada, the UK and Europe. Jobs are ranked by how well they fit **your** resume, and each one shows what the posting says about visa sponsorship.

**Site:** https://ppohare26.github.io/visa-job-radar/ (updated every day at 11:15 UTC)

> **Status: v1.0 released** (25 Dec 2026). Stage 7 in progress: official sponsor lists. See the [roadmap](#roadmap).

## How it works

- **Every morning, GitHub Actions reads company career sites.** It uses the public job boards of 279 companies (Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee and Personio), not aggregators. Links go to the real posting, and closed jobs drop off the next day.
- **Each posting is checked for visa wording.** The label is *Sponsors*, *Likely*, *Check* or *No*. It comes from what the posting itself says, and *Likely* means the posting is silent but the company is on the government's official sponsor list for that country (UK, USA, Canada, Netherlands).
- **You add your resume on the website.** It's read in your browser and **never uploaded**. The site picks out your skills, years and kind of role, which you can edit, and ranks the jobs by fit.
- **Pay is compared with the visa salary minimum** where a posting lists yearly pay: UK Skilled Worker, Netherlands highly skilled migrant and EU Blue Card, and France EU Blue Card. Every amount links to the official page it came from.
- **You track your applications** in your own browser.
- **Free alerts, no account:** RSS feeds per country and kind of role, and a link that shares a search.
- **A job-search agent for Claude Code** ranks the jobs against your resume on your own computer and explains each pick. See [Job-search agent](#job-search-agent-claude-code).

**It costs $0 to run:** GitHub Actions and Pages are free for public repos, the job boards' APIs are public, and no paid AI is used.

## Roadmap

| Stage | What | Status |
|---|---|---|
| 1 | Repo, CI and placeholder site | Done |
| 2 | Job scanner (Greenhouse, Lever, Ashby) | Done |
| 3 | Resume reading and job matching | Done |
| 4 | Website: upload, results, tracker | Done |
| 5 | Daily automatic scan and deploy | Done |
| 6 | Privacy, security and v1.0 launch | Done: [v1.0](https://github.com/ppohare26/visa-job-radar/releases/tag/v1.0) |
| 7.1 | Official sponsor lists (UK, USA, Canada, Netherlands) | Done |
| 7.2 | More job boards (SmartRecruiters, Recruitee, Personio) and a company finder: 279 boards, about 2,200 jobs | Done |
| 7.3 | Pay vs. visa minimum (UK, Netherlands, France) | Done |
| 7.4 | Free RSS feeds and share links | Done |
| Agent | Job-search agent for Claude Code | In review |

Each stage is built in its own pull request and comes with a QA report in [`docs/qa/`](docs/qa/).

## The scanner

`scanner/scan.mjs` reads 279 company job boards and writes `jobs.json` and `meta.json` ([format](docs/data-format.md)). A full scan takes under a minute.

```sh
node scanner/scan.mjs site/data              # full scan
ONLY=stripe,ramp node scanner/scan.mjs       # just a few boards, for debugging
node scripts/health.mjs site/data            # is the result good enough to publish?
node scripts/sample-check.mjs site/data 50   # check 50 random postings are still open
```

- Greenhouse, Lever, Ashby and Recruitee have public JSON APIs, and each company is read in one request. Personio has a public XML feed, also one request.
- SmartRecruiters lists postings 100 at a time without their text, so the text is fetched only for tech roles in a target country from the last 30 days, at most 250 per company (`meta.json` lists any company over that under `partial`).
- Personio gives only a city name for each office. A job in a city the location rules don't know is skipped, never guessed.
- The visa label comes from the posting's own wording ([rules](docs/data-format.md#sponsorship-labels)).
- Boards that fail are skipped and listed in `meta.json`. The scan has a 25-minute time budget.
- **Workday isn't scanned.** Workday career sites, used for example by PayPal, Visa and NVIDIA, refuse most requests from GitHub's servers. The reader is kept in `scanner/lib/sources/workday.mjs` and those companies are listed under `workdayLater` in `companies.json`, in case that changes.

## Official sponsor lists

`scanner/sponsors.mjs` downloads four free government lists. The daily workflow keeps them in GitHub's cache (they're never committed or published), and the scanner looks each company up on the list of the country the job is in.

| Country | List | Updated | Shown as |
|---|---|---|---|
| UK | [Register of licensed sponsors: workers](https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers) (Skilled Worker, Senior or Specialist Worker and Scale-up routes) | Most working days | "Licensed UK sponsor (register of 24 Dec 2026)" |
| USA | [USCIS H-1B Employer Data Hub](https://www.uscis.gov/archive/h-1b-employer-data-hub-files) files | Yearly | "61 H-1B approvals in FY2023 (USCIS)" |
| Canada | [Employers issued a positive LMIA](https://open.canada.ca/data/en/dataset/90fed587-1364-4f33-a9ee-208181dc0b97) | Quarterly | "Positive LMIA in 2026 Q2 (ESDC)" |
| Netherlands | [IND public register of recognised sponsors: work](https://ind.nl/en/public-register-recognised-sponsors/public-register-work) | Monthly | "IND recognised sponsor (register of 1 Dec 2026)" |

```sh
node scanner/sponsors.mjs .sponsors                     # download the lists
SPONSORS_DIR=.sponsors node scanner/scan.mjs fresh      # scan with them
node scripts/sponsor-review.mjs fresh/jobs.json .sponsors   # check every company match by hand
```

- **US data is from FY2023.** USCIS publishes newer years only inside an interactive dashboard, so the newest downloadable file is used and its year is always shown. Newer files are picked up automatically if USCIS publishes them.
- **Matching is exact** after removing legal forms ("Ltd", "Inc.", "B.V."…) and punctuation, and it reads trading names ("Roofoods Ltd t/a Deliveroo"). It never guesses from a partial name. Companies listed under another name (for example "Datadog Ireland Limited" in the UK), or whose exact name belongs to a different company, are set by hand in [`scanner/sponsor-names.json`](scanner/sponsor-names.json).
- **If a government site is down,** the last good copy is kept. A copy older than its limit (UK 21 days, Netherlands 75 days, Canada 400 days) is no longer used, and `meta.json` says so.
- **The posting's own words always win.** A company on a list whose posting says it won't sponsor is still labelled *No*.

### Add a company

Find the company's careers page and edit [`scanner/companies.json`](scanner/companies.json):

| Board | Careers URL looks like | Add |
|---|---|---|
| Greenhouse | `boards.greenhouse.io/acme` or `job-boards.greenhouse.io/acme` | `"acme"` to `greenhouse` |
| Lever | `jobs.lever.co/acme` | `"acme"` to `lever` |
| Ashby | `jobs.ashbyhq.com/acme` | `"acme"` to `ashby` |
| SmartRecruiters | `jobs.smartrecruiters.com/Acme` or `careers.smartrecruiters.com/Acme` | `"acme"` to `smartrecruiters` |
| Recruitee | `acme.recruitee.com` | `"acme"` to `recruitee` |
| Personio | `acme.jobs.personio.de` or `acme.jobs.personio.com` | `"acme"` to `personio` |

**Or let the company finder look.** It takes employers from the official sponsor lists, guesses their board names, and checks all six services:

```sh
node scanner/sponsors.mjs .sponsors                              # the lists it reads
node scripts/find-boards.mjs --us-min 10 --kinds greenhouse --out find-boards.json  # US employers with 10+ H-1B approvals, one service
node scripts/find-boards.mjs --us-min 100000 --names scanner/finder-names.txt      # only the hand-written list of tech employers
node scripts/find-boards.mjs --nl --out find-boards-nl.json      # every name on the Netherlands register
```

**Run it on GitHub, not your own computer.** The services limit how fast one address may check names, and a long run from a home connection gets that connection slowed down for a while. On GitHub: **Actions → Find job boards (by hand) → Run workflow**. Each service runs as its own job, at about 2 checks a second, and its report is saved under the run's **Artifacts** (and shown on the run's summary page). The workflow can only be started by hand, has read-only access, and changes nothing in the repo.

It writes a report (`.json` and a `.md` table) with each board's own company name, a name check (*same*, *different* or *unknown*), and how many jobs the daily scan would keep. **Nothing is added automatically.** A board is added only after a person checks that it belongs to that company: a board name can belong to someone else (in the first run, `oath` on Greenhouse was an animal hospital, not Oath Holdings).

Then run `node scripts/sponsor-review.mjs` on a scan that includes it, and check its line against each government register. If its listed name differs from its board name, or the automatic match is a different company, add it to [`scanner/sponsor-names.json`](scanner/sponsor-names.json).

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
- **Pay vs. visa minimum** (in Details): see below.
- **Copy link to this search** and **Feeds**: see [Feeds and share links](#feeds-and-share-links).
- **My applications:** set a status (Saved, Applied, Interviewing, Offer, Rejected, Not interested) and a note. Tracked jobs stay even after the posting closes.
- **Download CSV** and **Copy for an AI chat** (your profile and the jobs shown, ready to paste into any AI chat; the resume text isn't included).
- Works on phones, follows the device's dark mode (or pick a theme), and passes automated accessibility checks (axe-core).
- **Privacy:** the page loads nothing from other sites (its Content-Security-Policy only allows this site). The resume text is never stored; the profile, choices and applications are saved in your browser's localStorage only, and *Forget everything on this device* clears them.

## Pay vs. visa minimum

Where a posting lists pay, Details says whether it **meets** or is **below** the main salary minimum for a work visa in the country of the job, or that it **depends on the offer** when the range spans the minimum. The code is [`site/pay-check.js`](site/pay-check.js); the amounts are in [`site/visa-rules.json`](site/visa-rules.json).

| Country | Minimum | Official source |
|---|---|---|
| UK | Skilled Worker: £41,700 a year (or the going rate for the job, if higher) | [gov.uk](https://www.gov.uk/skilled-worker-visa/your-job) |
| Netherlands | Highly skilled migrant and EU Blue Card: €5,942 a month (30 or older, and Blue Card), €4,357 (under 30), €4,754 (Blue Card within 3 years of graduating), €3,122 (highly skilled migrant within 3 years of graduating). Valid for 2026. | [ind.nl](https://ind.nl/en/required-amounts-income-requirements) |
| France | EU Blue Card: €59,373 a year | [service-public.gouv.fr](https://www.service-public.gouv.fr/particuliers/vosdroits/F16922) |

- **Only the same currency, and only per year.** Monthly pay is multiplied by 12. Hourly pay, pay in another currency (for example dollars for a London job) and pay that can't be read are not compared, and Details says why. Nothing is converted.
- **Old amounts aren't used.** An amount past its `validUntil` date, or checked more than 400 days ago, shows a warning and a link to the official page instead of an answer.
- **Other countries show nothing** until their amount is added from the government's own page. Other EU Blue Card countries aren't included yet because their official pages couldn't be checked.
- **This is a guide, not immigration advice.** The real minimum can depend on the occupation's going rate, your age, your degree and other conditions. Posted pay can include bonus (for example *OTE*) or holiday allowance.

**Keeping it up to date (by hand, no schedule):** each January, check the Netherlands amounts on the IND page and update `validFrom`, `validUntil`, `checked` and the amounts. When any government changes its minimum, update that entry. To add a country, copy an entry, fill every field from the government's own page, add the government's domain to the list in [`tests/pay-check.test.mjs`](tests/pay-check.test.mjs), and run `npm test`.

## Feeds and share links

**Feeds.** The daily run writes free RSS feeds into the site ([`scripts/feeds.mjs`](scripts/feeds.mjs)), listed on the [feeds page](https://ppohare26.github.io/visa-job-radar/feeds/):

- one per country (`feeds/uk.xml`) and per country and kind of role (`feeds/uk-backend.xml`), for every country the site offers, so a feed's address never disappears on a quiet day;
- each has the jobs posted in the last 7 days, newest first, at most 100, with the visa label, the posting's sentence, official records, location, pay and skills;
- postings that say they won't sponsor are left out, as on the site by default.

Feeds are made only from the published job data and hold nothing about any visitor. Writing them can't stop the day's jobs: if it fails, the site is published without feeds.

**Share links.** *Copy link to this search* copies the site's address with the countries and filters after a `#`. That part of a link is never sent to the server. Your skills, years and kinds of role are added only if you tick *Include my skills in the link*, and then only skill names from the site's own list. Never the resume, notes or tracked jobs.

Opening a link sets its filters. Its skills are used only if that browser has no profile yet, so a link never replaces someone's own profile.

## Job-search agent (Claude Code)

If you use [Claude Code](https://claude.com/claude-code), this repo includes a job-search agent, [`.claude/agents/visa-job-finder.md`](.claude/agents/visa-job-finder.md).

1. Clone the repo and open Claude Code in its folder. Node.js 20 or newer is needed; nothing has to be installed with npm.
2. Ask: *"Use the visa-job-finder agent. My resume is at ~/Documents/resume.pdf. I want backend jobs in the UK or the Netherlands."*

The agent:
- reads your resume;
- ranks the site's live jobs with [`scripts/rank-jobs.mjs`](scripts/rank-jobs.mjs), using the site's own matching, filters and pay check;
- lists the best fits with their visa labels (quoting the posting and any official sponsor record), pay and the pay check, and gives its top picks;
- on request, reads a posting and suggests what to put first in your application, using only facts from your resume and the posting.

**Privacy:** the resume stays on your computer and in your own Claude conversation. The agent can't write files (it has no Write or Edit tool) and is told never to commit or send the resume anywhere. The script reads `.docx`, `.txt` and `.md` files itself; for a PDF, the agent reads the text and passes it to the script on standard input. The script fetches only the site's public job list, writes nothing and runs no other programs. It costs this project nothing: the agent runs on your own Claude account.

You can also run the script by hand: `node scripts/rank-jobs.mjs --resume cv.docx --countries "UK,Netherlands" --age 14`. It prints JSON; run it with no options to see the usage.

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
