# QA report: job-search agent for Claude Code

**Verdict: pass.**

## What was built

- [`.claude/agents/visa-job-finder.md`](../../.claude/agents/visa-job-finder.md) is a Claude Code agent with the tools Read, Bash and WebFetch, and no Write or Edit.
  - It asks only for what changes the search, ranks the live jobs with the script, and shows the profile it read so the person can correct it.
  - It presents the jobs with their fit, visa label (quoting the posting and any official record), pay and pay check, then gives its top picks.
  - It can read a posting and suggest what to put first in an application.
  - Its rules cover privacy (the resume is never written to a file, committed or sent anywhere), visa honesty (a label is never a promise), the pay check being a guide, sticking to the data, and the site's scope.
- [`scripts/rank-jobs.mjs`](../../scripts/rank-jobs.mjs) uses the site's own `profileFromText`, `rankJobs`, `filterRanked` and `payChecks`, so its results agree with the website.
  - It reads `.docx` (its own small zip reader, no library), `.txt` and `.md`, or resume text on standard input (used for PDFs).
  - It fetches the job list only from the site, or reads it from a local folder.
  - It prints JSON: the profile, the filters, the number of matches, which filter removed how many jobs, and the top jobs.

## Tests

- `npm test`: **167/167** pass, 8 of them new in `tests/rank-jobs.test.mjs`:
  - **Resume reading:** Word and text files give the same profile; PDFs are refused with a pointer to `--stdin`; broken files give a clear error.
  - **Options:** defaults, corrections and unknown options.
  - **Ranking:** it uses the site's filters, visa facts, official records and pay check.
  - **Privacy:** the output never contains a resume line; job data comes only from the site or a local folder; the command line reads stdin and writes no files.
  - **Source checks:** the script's code has no file writing, no running of other programs, and no address other than the site.
  - **Agent file:** valid front matter, only Read, Bash and WebFetch, the privacy and honesty rules present, nothing personal.
- `npm run check`: 56/56 files pass.

## End-to-end run

The agent was run headless in Claude Code with the made-up sample resume (`tests/fixtures/resumes/backend.txt`): UK or Netherlands, last 30 days, defaults otherwise. Its tools were limited to Read and the ranking script. It:
- stated the profile it read (Backend, about 8 years, 14 skills) and the defaults it used, and offered to rerun if they were wrong;
- listed the top 14 of 20 matches with fit, the skills present and missing, the visa label, and official records with dates;
- applied the pay check to the one posting with pay in pounds, citing gov.uk;
- gave five top picks with reasons;
- repeated that labels aren't promises and that sponsorship must be confirmed with the employer;
- pointed out the thin Netherlands coverage and offered next steps.

It wrote no files and made no commits.
