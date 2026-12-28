# Stage 7.2, part A: QA report

**Verdict: ready to merge.** This part adds the three new job-board readers, the company finder, and a hand-started workflow that runs the finder on GitHub. **It adds no new boards**, so the daily scan reads exactly the same 164 companies as before. The boards come in part B, after the finder's report has been reviewed.

## Why 7.2 is in two parts

The finder checks thousands of guessed board names. Run from a home computer, it got that connection rate-limited by Greenhouse, Ashby, Lever and SmartRecruiters within an hour:
- Greenhouse refused about 1 check in 4 at 4 at a time ("429 Too Many Requests", with no Retry-After).
- SmartRecruiters stopped answering at all.

So the finder now:
- **runs on GitHub**, one service per job;
- goes at a steady pace (2 at a time, with a pause after each check: about 2 checks a second);
- waits out refusals instead of counting them as "no board";
- stops a service after 20 failures in a row, and says so in the report;
- writes its report as each service finishes.

Part B (the reviewed boards, a full scan and the done-when checks) follows the first run of this workflow.

## What's in it

| Part | What it does |
| --- | --- |
| `scanner/lib/sources/smartrecruiters.mjs` | Pages the posting list (100 at a time, up to 6,000). Fetches each posting's text only for tech roles in a target country from the last 30 days, at most 250 per company. Over that, the rest are kept without text and the scan lists the company under `partial`. An id with no postings is an error, because SmartRecruiters answers 200 for any id |
| `scanner/lib/sources/recruitee.mjs` | One request per company. Reads all of an offer's places, its remote flag, the description and requirements, and its pay range |
| `scanner/lib/sources/personio.mjs` | One XML request per company. Offices are city names only, so a job in a city the location rules don't know is skipped, never guessed. A page that isn't a Personio feed is an error, not an empty board |
| `scanner/lib/http.mjs` | `getText` for non-JSON feeds, with the same retries and time limits as `getJSON` |
| `scripts/find-boards.mjs` | The company finder. Candidates come from US employers with N+ H-1B approvals, the Netherlands register, and `scanner/finder-names.txt`. For each board found it records the board's own company name, a name check, the total postings, and how many jobs the daily scan would keep |
| `.github/workflows/find-boards.yml` | Starts by hand only. Read-only access. Inputs are checked and reach the shell only through environment variables. One job per service. It saves the report as an artifact and changes nothing in the repo |
| `scripts/sample-check.mjs` | The 50-posting check now asks SmartRecruiters, Recruitee and Personio whether a posting is still open |

## Checks

| Check | Result |
| --- | --- |
| Unit tests | **131/131 pass** (9 new in `tests/boards.test.mjs`) |
| Syntax check | 50/50 files pass |
| Readers against real boards | A scan of 6 boards (Delivery Hero, Bosch and Ubisoft on SmartRecruiters; bunq and Channable on Recruitee; Personio on Personio) gave **144 jobs in 25 seconds** with 184 requests. Links open the real postings, places and dates are right, and Channable's pay range was read |
| Finder name check, real boards | It caught both wrong matches seen so far: `oath` on Greenhouse is "Oath Animal Hospital" (*different*), and `randstad` on Personio is "Randstad Austria GmbH" (*different*). Boards with no name of their own (Lever, Ashby, some Personio) are marked *unknown*, for a person to check |
| Daily scan unchanged | `scanner/companies.json` is unchanged. The new readers only run for boards listed under their names, and there are none yet |

## Known limits

- **Personio** offices outside the cities in the location rules are skipped. That loses some jobs in smaller towns, rather than risk showing a job in the wrong country.
- **SmartRecruiters** postings beyond the first 250 kept per company have no text, so their visa label can only come from the official lists. Delivery Hero and Bosch, the largest seen, are well under that.
- **The finder guesses names.** The biggest US sponsors (outsourcing firms, banks, big tech) mostly use their own careers sites or Workday, so most guesses find nothing. That's why `scanner/finder-names.txt` adds a list of well-known tech employers.
