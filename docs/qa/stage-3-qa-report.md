# Stage 3 QA report: resume reading and job matching

**Date:** 2026-12-23 · **Branch:** `stage-3-matching` · **PR:** #4 · **Tester:** Claude (acting as QA)

## Scope (from the approved proposal)

> Resume reading for PDF, DOCX, TXT and pasted text. Skills, years and kind of role are found automatically. Includes the scoring and the A, B and C grades.
>
> **Done when:** tests against **5 made-up sample resumes** (backend, frontend, data, ML and DevOps) find the expected skills. The top 10 for each resume are judged sensible by a hand review.

## Requirement → evidence

| # | Requirement | Evidence | Result |
|---|---|---|---|
| R1 | Read PDF | `site/resume-file.js` with pdf.js 6.5.438. Each sample resume is printed to PDF by Chromium and read back in headless Chromium (5 browser tests) | Passed |
| R2 | Read DOCX | mammoth 1.13.1. Each sample resume is built as a .docx and read back in the browser | Passed |
| R3 | Read TXT and pasted text | Text files are read in the browser. Pasted text goes through the same `profileFromText` (unit tests) | Passed |
| R4 | Find skills | `expected.json` lists 10–18 skills per resume that must be found, and 2–3 that must not be. All found, none invented, from TXT, PDF and DOCX alike | Passed |
| R5 | Find years | Stated claims win ("5+ years"). Otherwise Experience-section dates are merged, ignoring Education. All 5 resumes are exact (8, 5, 8, 7, 3), plus 8 date-format and section tests | Passed |
| R6 | Find kind of role | The main kind is correct for all 5. A full-stack resume needs both sides, and two-kind resumes keep both (unit tests) | Passed |
| R7 | Scoring and A/B/C grades | Skills 60 + kind of role 25 + experience 15, with A ≥ 70, B ≥ 50, C ≥ 35. Parts add up to the total (tested). 13 scoring tests | Passed |
| R8 | **Tests against 5 sample resumes find the expected skills** | `tests/match.test.mjs` (23 tests) and `tests/browser/resume-file.test.mjs` (8 tests). CI is green on Node 20, 22 and 24, plus Chromium | Passed |
| R9 | **Top 10 for each resume judged sensible by hand review** | [stage-3-match-report.md](stage-3-match-report.md), against a live scan of 1,286 jobs. Two review rounds; findings below | Passed |
| R10 | Privacy: the resume stays in the browser | The browser test records every request while reading files: **none to any other site**. pdf.js and mammoth come from `site/vendor/`. The profile holds no resume text (tested) | Passed |
| R11 | Vendored code is the published code | Downloaded from npm and checked against npm's sha512 integrity. The SHA-256 of each file is recorded and tested (5 tests). Licences included | Passed |
| R12 | Helpful errors | Wrong file type, scanned image, over 10 MB, broken PDF and empty file each give a plain-language message (browser test) | Passed |

## Hand review of the top 10s

**Round 1 found six problems. All are fixed and tested:**

| Problem | Example | Fix |
|---|---|---|
| Support and customer-facing roles ranked as backend jobs | "Senior Technical Services Engineer" (MongoDB), "Senior Developer Success Engineer" (Temporal) | Title filter now drops technical services, developer success, relations and advocacy, and technical account roles |
| Scores saturated: many jobs at exactly 100 for a broad resume | 172 A grades for the backend resume | Skill share counts up to 10 job skills (was 8). Ties go to more matched skills |
| Stretch roles graded A | 5-year frontend dev → A for a Staff role asking 10 years; 3-year SRE → A for Senior roles | An A also needs at least 10 of the 15 experience points; a stretch is at best a B |
| Manager roles for individual contributors | "Senior Manager, Data Engineering" at #8 for the data resume | Manager jobs count experience only if the resume shows managing people |
| "Healthcare" from benefits text | Twilio: "…wellness leave, **healthcare**, a retirement savings program…" (148 jobs tagged) | Healthcare needs industry wording ("healthcare providers", HIPAA, clinical…). Now 20 jobs |
| Security role filed as DevOps | "Security Engineer, Infrastructure Security" | Security is checked before infrastructure. An explicit "Backend …" title wins over the team name. "crypto" alone no longer means security |

**Round 2 (final, in the match report): judged sensible.**
- **Backend** (Python/Django, RabbitMQ, MySQL, e-commerce; 8 yrs): Python backend roles at Back Market, Reddit, Roblox and Twilio lead the list. (This sample was replaced in Stage 4 with a different made-up stack; the match report was regenerated then.)
- **Frontend** (React, TypeScript; 5 yrs): BILL frontend (A), Roblox, FanDuel, OpenAI and Stripe frontend. The Staff and Design Engineer stretches are correctly B.
- **Data** (Spark, Airflow, dbt; 8 yrs): OpenAI, FanDuel, Twilio, Riskified and Discord data engineering, plus analytics engineering. See the limits below for analyst roles.
- **ML** (PyTorch, LLMs; 7 yrs): Epic Games, Waymo, Nuro, Twilio ML, Reddit ML platform and OpenAI. All relevant.
- **DevOps** (SRE; 3 yrs): CoreWeave, Block, PostHog, Coinbase and Baseten infrastructure and SRE roles. Senior roles are B.

## Defects found and fixed during QA

| Found by | Defect | Fix |
|---|---|---|
| Browser test | pdf.js 6 removed `PDFDocumentProxy.destroy()`, so every PDF failed | Destroy the loading task instead, in `finally` |
| Browser test | Words split around ligatures: "Air fl ow", "Snow fl ake" lost skills | Pieces join by their real gap on the page; text is NFKC-normalised |
| Sample resume | "music streaming" not recognised as Streaming/Media | Pattern widened; "event streaming with Kafka" is still not media (tested) |
| Unit test | A full-stack resume came out "backend" first | Full-stack gets the title signal plus the smaller of the frontend and backend scores |
| Hand review | Six ranking problems (table above) | Fixed and tested |

## Known limits (accepted, documented)

- **"Data" covers analysts and data engineers alike.** The data-engineer sample sees two analyst-leaning roles at #1–2, both with full skill overlap.
- **Keyword skills.** The dictionary (`site/skills.js`) recognises about 100 skills. The visitor can edit the list in Stage 4.
- **PDF layout.** Tested on single-column PDFs printed by Chromium. Two-column resumes may interleave lines; skills still match, but section detection for years may fall back to all dates. Visitors can correct years in Stage 4.
- **Scanned (image-only) PDFs** have no text. The visitor is told to paste the text instead (tested).

## Summary

Passed: 12 (R1–R12) · Failed: 0 · Skipped: 0 · Not executed: 0
Tests: 71 unit tests (Node 20, 22, 24) and 8 browser tests (Chromium). The scan health check still passes with the shared skills changes (1,286 jobs, 0/164 failed).
