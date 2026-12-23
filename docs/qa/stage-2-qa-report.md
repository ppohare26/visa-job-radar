# Stage 2 QA report: job scanner

**Date:** 2026-12-23 · **Branch:** `stage-2-scanner` · **PR:** #3 · **Tester:** Claude (acting as QA)

## Scope (from the approved proposal)

> Readers for Greenhouse, Lever, Ashby and Workday. Each board gets a time limit, and Workday makes fewer, slower requests. Also a tech-role filter, country detection, visa-wording classifier, skills, years, salary, de-duplication, a health file, and a stricter "Likely" rule.
>
> **Done when:** tests pass on saved sample postings. A real scan returns **at least 1,000 open jobs**, finishes in **under 30 minutes**, and **no more than 5% of boards fail**. A hand-check of **50 random postings** finds every one open and no posting that says it won't sponsor labelled Sponsors.

### Scope change, decided by the owner during the stage

In the first live scan on GitHub's runners (PR run 51210152203), Workday refused **32 of 54** requests, even with pauses up to 30 s. 7 of the 9 Workday companies returned nothing or only part of their jobs. The owner chose to **take Workday out of the daily scan and add more Greenhouse, Lever and Ashby boards**.
- The Workday reader stays in the code, tested, with its shared pacer.
- The 9 companies are listed under `workdayLater` in `companies.json`.
- 37 boards were added, each checked against the live API to have current jobs: **164 boards** in total.

## Requirement → evidence

| # | Requirement | Evidence | Result |
|---|---|---|---|
| R1 | Readers for Greenhouse, Lever, Ashby | `scanner/lib/sources/*.mjs`; unit tests for each (filters, fields, unlisted jobs, compensation, http→https) | Passed |
| R1b | Workday reader | Built and unit-tested: newest-first early stop, shared adaptive pacer, per-company deadline, partial results, `canApply`. **Not in the daily scan**, per the owner decision above | Passed (tests); not used live |
| R2 | Each board gets a time limit | Per-request timeout of 30 s. Scan budget of 25 min, and waits never run past it (unit-tested). Workday fair-share deadline (unit-tested) | Passed |
| R3 | Tech-role filter | `isTechRole`: 9 positive and 12 negative titles tested, including real titles found in the QA scan (Structural Engineer, Executive Assistant, GTM Engineer) | Passed |
| R4 | Country detection | `countriesOf`: 21 positive and 10 non-target cases, including "Pune, IN", "Tel Aviv, IL", "Bogotá, CO" and "DE-Berlin" | Passed |
| R5 | Visa-wording classifier | 14 "no", 7 "yes" and 5 silent cases, plus 5 regressions taken word for word from live postings (Roblox, Cloudflare, Anthropic, BILL, Verkada) | Passed |
| R6 | Stricter "Likely" | Only when the posting is silent, the job is in the USA, **and** the company is a known sponsor. Share of jobs went from 65% (prototype) to **34%** (436 / 1,291) | Passed |
| R7 | Skills, years, salary | Unit-tested: smallest stated minimum years, pay ranges in $, £ and k | Passed |
| R8 | De-duplication | Keeps the newest copy and prefers one with a description; unit-tested; ids unique (health check) | Passed |
| R9 | Health file | `meta.json`: counts, failures, partial boards, slowest boards. `scripts/health.mjs` enforces the thresholds, with 5 pass/fail cases unit-tested | Passed |
| R10 | Tests on sample postings | 43 unit tests run against a fake network, with responses in each API's real shape. The regression cases use wording copied from live postings | Passed (Node 20, 22, 24 in CI) |
| R11 | **≥ 1,000 open jobs** | GitHub runner (scan run 51215865073): **1,291 jobs**, 123 companies. Local: 1,291 | Passed |
| R12 | **Under 30 minutes** | GitHub runner: **8 s**. Local: 17 s | Passed |
| R13 | **≤ 5% of boards fail** | **0 / 164** failed (GitHub runner and local) | Passed |
| R14 | **50 random postings all open** | `scripts/sample-check.mjs`, seed 1: **50 / 50 open** according to each board's own API. 46 pages also loaded; 4 company sites (Coinbase, Peloton, Riskified, Dropbox) answer HTTP 403 to scripts. Full table: [stage-2-sample-check.md](stage-2-sample-check.md) | Passed |
| R15 | **No "won't sponsor" posting labelled Sponsors** | I read **every** "Sponsors" sentence in the scan (60 jobs; Anthropic, Verkada, Affirm, Monzo, Flexport), and every one is a real offer. I also read every "No" sentence (65 jobs), and all are correct (see the limits below). The sample has 4 Sponsors, 18 Likely, 27 Check and 1 No | Passed |

## Defects found and fixed during QA

| Found by | Defect | Fix |
|---|---|---|
| Live scan, local | Workday companies ran 36 min. Three in parallel triggered Workday's shared limit, and retry waits ignored the budget | One shared pacer, Workday one at a time, fair time slices, waits capped at the deadline |
| Live scan, GitHub | Workday refuses most requests from runners | Owner decision: Workday out of the daily scan, 37 boards added |
| Health check | 24 jobs had `http://` links (Block, Squarespace career pages) | Links upgraded to `https://` (tested) |
| Reading "Sponsors" evidence | Roblox's "may not be able to … support future H-1B sponsorship" was labelled **Sponsors** | New "may not be able to … sponsor" rule that reads through "U.S." (tested). Roblox is now No |
| Reading "No" evidence | Cloudflare's "without sponsorship for an export license" was labelled **No** | Export-licence sentences ignored (tested). Cloudflare is now Check |
| Sponsor-list check | 19 known sponsors never matched: board names like "Gusto, Inc.", "DoorDash USA" | Company names cleaned; also matched on the board slug (tested) |
| Sampling titles and locations | "DE-Berlin" read as Delaware; non-software titles kept | State codes are a case-sensitive fallback; title filter extended (tested) |
| Code review | First "won't sponsor" pattern had an optional "not", so "we will sponsor" would read as No | Pattern now requires a negative word; tests cover both directions |
| First sample check | Bot-protection HTTP 403 counted as "closed" | Open is decided by each board's API (authoritative) |

## Known limits (accepted, documented)

- **Nuanced wording collapses to one label.** For example, YugabyteDB can't sponsor *new* H-1Bs but welcomes transfers, and is labelled No. The deciding sentence is stored as `evidence` and will be shown on the site (Stage 4).
- **Coverage is 164 companies** on Greenhouse, Lever and Ashby. Big Workday employers (PayPal, Visa, Mastercard, NVIDIA, Capital One, Salesforce, Fiserv, FIS and Global Payments) aren't scanned.
- **The known-sponsor list is hand-curated** (`companies.json`). It's used only to label silent US postings "Likely".
- **One unexplained local timing.** In one local run, a Workday company ran ~18 minutes despite its time slice. The same code on the GitHub runner kept every slice (150–180 s each). It wasn't reproduced; possibly the Mac slept during the run. It doesn't affect the daily scan, because Workday isn't in it.

## Summary

Passed: 16 (R1–R15, with R1b passed in tests and not used live) · Failed: 0 · Skipped: 0 · Not executed: 0
