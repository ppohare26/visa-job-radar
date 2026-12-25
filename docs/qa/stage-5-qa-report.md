# Stage 5 QA report: Daily automation and deploy

**Done when (from the proposal):** three daily runs in a row succeed with no manual step.

**Verdict before merge: ready.**
- Everything that can be checked before merge passes.
- The "done when" can only be shown after merge, because scheduled workflows run only from `main`. The table at the end is filled in as the first three scheduled runs happen.

## What was built

| Piece | What it does |
|---|---|
| `.github/workflows/pages.yml`, now **"Daily scan and deploy"** | Runs daily at **11:15 UTC** (decision D), on push to `main`, on demand, and on pull requests that change the scanner. Steps: download the data live now, scan, health gate, then package and deploy `site/` with `site/data/`. Its token is read-only, and only the deploy job gets `pages: write` and `id-token: write`. No secrets |
| `scripts/choose-data.mjs` | **Health gate.** Publishes today's scan if it passes every rule. If not, on a push or manual run it re-publishes the data live now so code still deploys. On a scheduled run or PR it fails, so nothing deploys (yesterday's site stays up) and GitHub emails the owner |
| `scripts/lib/health.mjs` | The rules, shared with `scripts/health.mjs`:<br>• at least 1,000 jobs<br>• no more than 5% of boards failed<br>• under 30 minutes<br>• every job well formed and ids unique<br>• meta matches jobs and has a run time<br>• **new:** at least 50% of the jobs live now, which catches a source quietly breaking |
| `.github/workflows/keepalive.yml` | Monthly (1st, 12:00 UTC). Re-enables the daily workflow and itself through the GitHub API, so the 60-day inactivity pause doesn't stop the schedule (decision E). It makes no commits and its only permission is `actions: write` |
| `scan.yml` removed | Its job, scanning on scanner PRs, is now done by the build job of `pages.yml`, without deploying |

## Tests

| Suite | Result |
|---|---|
| Unit: 93 tests, 10 new in `tests/publish.test.mjs` | All pass |
| Syntax check, actionlint | Pass |
| Browser: 15 | Unchanged from Stage 4; run in CI |

The new tests cover:
- **Health:** each rule can fail a scan, including the new "half of what's live" rule and the exact 50% edge.
- **Choice:** fresh, previous (the scan shrank or crashed), and none (broken live data is never reused).
- **The real CLI against temporary folders:**
  - a healthy scan is published;
  - on a push, a broken scan keeps the live data and logs a warning;
  - scheduled and PR runs publish nothing and exit 1;
  - with nothing usable, it exits 1.
- **Workflow wiring:**
  - the 11:15 UTC cron;
  - the gate runs before the site is packaged, and can't be skipped by `continue-on-error`;
  - fresh-only applies on schedule and PR runs;
  - deploy needs a good build and never runs on PRs;
  - the token is read-only by default, and no secrets are used.
- **Keep-alive:** monthly, API only, no commits, minimal permission.

A local dry run of the data steps passed. The live site has no data yet (404), so the gate published the fresh scan (1,286 jobs).

## Known limits

- GitHub can start scheduled runs late, by minutes and sometimes over an hour, when its runners are busy. The site shows when the data was last updated, and the header turns amber after 36 hours.
- Keep-alive works through the API's "enable workflow" call; this is the method widely used to avoid the 60-day pause. If GitHub ever pauses the schedule anyway, it emails a warning first and one click re-enables it.
- Failure emails go to the repo owner's GitHub notification settings (Actions → "Send notifications for failed workflows only", the default).

## After merge: three daily runs in a row

| Run | Date (UTC) | Result | Jobs | Notes |
|---|---|---|---|---|
| Deploy on merge (push) | 2026-12-23 02:33 | ✅ [run](https://github.com/ppohare26/visa-job-radar/actions/runs/51229197716): scan 12 s, deploy 8 s | 1,286 (123 companies, 0/164 boards failed) | Live site checked in Chromium (desktop and phone): PDF upload → 27 matches, tracking kept after reload, no outside requests, no CSP errors |
| Scheduled 1 | 2026-12-23 17:52 | ✅ [run](https://github.com/ppohare26/visa-job-radar/actions/runs/51399600275): scan + gate 19 s, deploy 11 s | 1,266 (122 companies, 0/164 boards failed) | Started 6 h 37 min after the 11:15 cron (GitHub queue delay); gate passed |
| Scheduled 2 | 2026-12-24 17:41 | ✅ [run](https://github.com/ppohare26/visa-job-radar/actions/runs/51636621739): scan + gate 19 s, deploy 10 s | 1,236 (122 companies, 0/164 boards failed) | Started 6 h 26 min late; gate passed |
| Scheduled 3 | 2026-12-25 17:41 | ✅ [run](https://github.com/ppohare26/visa-job-radar/actions/runs/51823497067): scan + gate 15 s, deploy 11 s | 1,193 (120 companies, 0/164 boards failed) | Started 6 h 26 min late; gate passed (1,193 is 96% of the 1,236 live before) |

**Result: three scheduled runs in a row passed, so Stage 5's "done when" is met.** Each run started about 6½ hours after 11:15 UTC; GitHub delays free scheduled runs when its runners are busy, and the site shows when its data was last updated.
