# Data format

The daily scan writes two files, which are published with the site under `data/`.

## `jobs.json`

An array of jobs, newest first. Each job:

| Field | Type | Meaning |
|---|---|---|
| `id` | string | `<source>:<board>:<posting id>`. Stable from day to day, so the website can remember statuses |
| `source` | `gh` \| `lv` \| `ab` \| `sr` \| `rc` \| `ps` \| `wd` | Greenhouse, Lever, Ashby, SmartRecruiters, Recruitee, Personio or Workday |
| `title` | string | Job title as posted |
| `company` | string | Company name |
| `url` | string | Link to the posting on the company's own career site |
| `location` | string | Location text as posted (several places are joined with `; `) |
| `countries` | string[] | Target countries found in `location`: `USA`, `Canada`, `UK`, `Ireland`, `Germany`, … or `Europe (any)` |
| `remote` | boolean | The location mentions remote work |
| `posted` | `YYYY-MM-DD` | Date first published (Workday gives only "N days ago", so it's computed from that) |
| `family` | string | Kind of role from the title: `backend`, `frontend`, `fullstack`, `mobile`, `data`, `ml`, `devops`, `security`, `qa`, `embedded` |
| `level` | string | From the title: `intern`, `junior`, `mid`, `senior`, `staff`, `principal`, `manager` |
| `yearsMin` | number \| null | Smallest "N+ years of experience" the posting asks for |
| `skills` | string[] | Skills mentioned in the title and description (see `site/skills.js`) |
| `salary` | string \| null | Pay range, if the posting states one |
| `sponsorship` | `yes` \| `no` \| `likely` \| `unknown` | What the posting says about visa sponsorship (below) |
| `evidence` | string | The sentence that decided `yes` or `no`; empty otherwise |
| `records` | `[{ country, text }]`, optional | Facts from the official sponsor list of each country the job is in, with their date, e.g. `{ "country": "USA", "text": "61 H-1B approvals in FY2023 (USCIS)" }`. Left out when there are none |
| `described` | boolean | `false` when only the listing was read, not the full description (some older Workday jobs) |

### Sponsorship labels

| Label | Rule |
|---|---|
| `no` | The posting says it won't sponsor, requires work authorization "without sponsorship", requires US citizenship, or requires a security clearance. Wins over `yes` if a posting says both |
| `yes` | The posting offers visa sponsorship or visa/immigration support |
| `likely` | The posting says neither, and the company is on the official sponsor list of a country the job is in (see `records` and [the lists](../README.md#official-sponsor-lists)). It's about the company, not a promise for this job |
| `unknown` | The posting says neither. Ask the recruiter |

## `site/visa-rules.json`

Salary minimums for the pay check in Details (Stage 7.3). It isn't made by the scan: each entry is copied by hand from an official page.

| Field | |
|---|---|
| `maxAgeDays` | An amount checked longer ago than this shows a warning instead of an answer (400). |
| `rules[].country` | As in `jobs.json` `countries` (`UK`, `Netherlands`, `France`). |
| `rules[].scheme`, `name` | The visa, and which minimum (for example `highly skilled migrants under 30`). |
| `rules[].currency` | ISO code. Pay is compared only in the same currency. |
| `rules[].perYear` or `perMonth` | The gross amount, exactly one of the two; monthly is × 12. |
| `rules[].note` | What the amount covers, shown under the result. |
| `rules[].source` | The official page (`https`, a government domain). |
| `rules[].checked` | The date the amount was copied from the page (YYYY-MM-DD). |
| `rules[].validFrom`, `validUntil` | Optional: the period the amount applies to. |

An entry with a missing or malformed field is ignored by the page.

## `site/feeds/` (made by the daily run)

[`scripts/feeds.mjs`](../scripts/feeds.mjs) writes RSS 2.0 feeds from the published `jobs.json` and `meta.json`: `<country>.xml` and `<country>-<family>.xml` for every country the site offers and every kind of role (for example `uk.xml`, `uk-backend.xml`, `europe-any-ml.xml`), and `index.html` listing them with counts. Items are jobs posted in the 7 days before `generatedAt`, without `sponsorship: "no"`, newest first, at most 100. Each item has `title` ("<title> at <company>"), `link` (the posting), `guid` (the job id), `pubDate` (the posted date), `category` ("Visa: Sponsors" etc.) and a plain-text `description`.

## `meta.json`

The health of the run: `generatedAt`, `jobs`, `companies`, `boards`, `boardsFailed`, `failedShare`, `seconds`, `requests`, counts `bySponsorship` / `byCountry` / `bySource` / `withRecords` (jobs with an official record, by country), `sponsorLists` (each list's `status`: `ok`, `stale`, `missing` or `unreadable`, with its `period` and number of names), and lists of `failures`, `partial` boards and the `slowest` boards.

The health rules ([`scripts/lib/health.mjs`](../scripts/lib/health.mjs)) refuse a scan with fewer than 1,000 jobs, more than 5% failed boards, a run over 30 minutes, malformed jobs (including a sponsor-list fact that is too long, for a country the job isn't in, or from a list that isn't `ok`), or fewer than half the jobs currently published. `scripts/health.mjs` runs them by hand; `scripts/choose-data.mjs` runs them before every deploy.
