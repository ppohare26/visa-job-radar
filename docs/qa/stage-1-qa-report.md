# Stage 1 QA report: repo and skeleton

**Date:** 2026-12-22 · **Branch:** `stage-1-skeleton` · **Tester:** Claude (acting as QA)

## Scope (from the approved proposal)

> The public repo `ppohare26/visa-job-radar` with README, MIT license, .gitignore, a CI workflow (syntax check and unit tests) and a placeholder page on GitHub Pages.
> **Done when:** the repo is live, CI is green and the Pages URL loads.

## Requirement → evidence

| # | Requirement | Evidence | Result |
|---|---|---|---|
| R1 | Public repo `ppohare26/visa-job-radar` | Created with `gh repo create --public`. Description, homepage and topics set | Passed |
| R2 | README | `README.md`: what it does, the privacy promise, the $0 cost, the stage roadmap and dev commands. Tested by `README explains…` | Passed |
| R3 | MIT license | `LICENSE`. Tested by `LICENSE is MIT` | Passed |
| R4 | .gitignore | Ignores `site/data/` (generated job data) and `node_modules/`. Tested | Passed |
| R5 | CI: syntax check | `npm run check` runs `node --check` on every `.js`/`.mjs` file, with no dependencies | Passed locally (2/2 files) |
| R6 | CI: unit tests | `npm test` runs `node --test`, 7 tests. CI runs them on Node 20, 22 and 24 | Passed locally on Node 24 (7/7) |
| R7 | CI: workflows linted | `actionlint` 1.7.7 job | Passed locally (Docker, same image as CI) |
| R8 | Placeholder page on Pages | `site/index.html`: self-contained, light and dark mode, and a strict Content-Security-Policy with no scripts and no outside requests | Served locally: HTTP 200, correct title |
| R9 | Pages deploys from `main` | First deploy after merging PR #1 **failed** (`No artifacts named "github-pages"`). The workflow used outdated action versions (`upload-pages-artifact@v3`, `deploy-pages@v4`). Fixed in PR #2: all actions moved to their current majors, plus a test that keeps upload and deploy on matching majors | Passed after PR #2: Deploy site run 51189350919 succeeded; the live URL returns 200 and matches `site/index.html` |
| R10 | CI green on the PR | See PR checks | Checked on the PR, recorded in the QA verdict comment |

## Negative tests (the checks must catch mistakes)

| Test | Expected | Result |
|---|---|---|
| Add a JS file with a syntax error | `npm run check` fails | Passed (caught) |
| Add an external `<script src>` to the page | `npm test` fails | Passed (caught) |

## Not in this stage
The scanner, matching, the real website and the daily schedule (Stages 2–5). The prototype for those stays local, outside git, until its stage.

## Summary
Passed: 10 (R9 after the fix in PR #2) · Failed: 0 · Skipped: 0
