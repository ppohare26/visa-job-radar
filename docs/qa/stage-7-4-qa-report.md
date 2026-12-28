# Stage 7.4 QA report: free RSS feeds and share links

**Verdict: pass, with one check left for after the merge.** The feeds pass the W3C feed validator's own code. The online validator has been offline since W3C's security incident of 22 Dec 2026. A shared link restores exactly the same filters in a fresh browser, and tests show no resume text can reach a link or a feed. Opening a feed in a real feed reader can only be done once the feeds are live, so it is the first thing to check after the merge.

## What was built

- **Feeds:** [`scripts/feeds.mjs`](../../scripts/feeds.mjs) runs in the daily workflow right after the health gate, from the data just chosen. It writes RSS 2.0 feeds into `site/feeds/`:
  - one per country, for all 24 countries the site offers;
  - one per country and kind of role (24 × 10);
  - `index.html`, a page listing them with job counts, linked as **Feeds** from the site.
  Each feed has the jobs posted in the last 7 days, newest first, at most 100. Each item has the visa label, the posting's sentence, official records, location, pay and skills. Postings that say they won't sponsor are left out. The step is `continue-on-error`, so a feed failure can't stop the day's jobs.
- **Share links:** **Copy link to this search** copies the address with the countries and filters after a `#` (`#c=UK|Netherlands&v=likely&a=7&f=B&r=0&l=1&q=…`).
  - With **Include my skills in the link** ticked, it also holds the skills (only names from the site's own list), the years and the kinds of role.
  - Opening a link sets its filters and saves them. Its skills are used only if that browser has no profile yet, and the toast says which happened. The `#…` is then removed from the address.
  - It works both on a fresh load and when the link is opened in a tab that already shows the site.
- The README, privacy page, "How to read this" and `docs/data-format.md` are updated.

## Done-when checklist

| Item | Result |
|---|---|
| The feeds pass the W3C feed validator | ✓ **All 264 feeds made from the live data (28 Dec 2026, 2,225 jobs) have 0 errors and 0 warnings** at the level the online validator uses ("AA"). The checker is W3C's own validator code (github.com/w3c/feedvalidator, commit e270098, 29 Nov 2026), run locally. The online validator at validator.w3.org/feed has redirected to W3C's incident page ("System intrusion", since 22 Dec 2026) and couldn't be used. To prove the checker works, it was given 3 broken copies (bad date, missing title, bad self link, bad `isPermaLink`), and it reported every error. |
| The feeds open in a real feed reader | **After the merge** (the feeds must be live first): add `https://ppohare26.github.io/visa-job-radar/feeds/uk-backend.xml` to a feed reader. Before the merge: feedparser 6.0.14, the parser many feed readers are built on, reads all 264 feeds and 381 items with 0 problems (every item has a title, an https link, a date and an id). |
| A shared link restores exactly the same filters in a fresh browser | ✓ The browser test sets all 7 filters (countries, visa, age, fit, remote only, hide levels, search), copies the link and opens it in a new browser with empty storage. The filters are the same and are remembered after a reload. The link's skills are applied, and results show at once. |
| A test proves no resume text can appear in a link or a feed | ✓ Unit test: a profile stuffed with every line of a sample resume gives a link with only known skill names, numbers and kinds of role, and no resume line. Browser test: after a real resume upload, neither link (with or without skills) contains any line of it. Feeds are built only from `jobs.json`/`meta.json`, and a test checks that the feed script never touches profile, resume, prefs or browser storage. |

## Tests

- `npm test`: **159/159** pass. 11 are new in `tests/feeds.test.mjs`:
  - **Feed set:** the same feed addresses every day, even with no jobs; at most 100 items; 7-day window; newest first; "won't sponsor" and non-https links left out.
  - **Format:** RSS structure, self link, RFC 822 dates; escaping, with control characters dropped.
  - **Feeds page:** has a strict CSP.
  - **Share links:** exact round trip; skills only on request and only known names; resume lines never included; hostile or broken links fall back to safe values.
  The workflow test now also checks that the feeds come after the gate and before packaging, and can't fail the build.
- `npm run test:browser`: **23/23** pass, 3 of them new:
  - **The share link:** copy, then open in a fresh browser, then remember after reload; someone with their own profile keeps it.
  - **A hostile share link:** HTML in every field runs nothing and falls back to safe values.
  - **The feeds page:** reached from the site; no axe-core violations in light or dark mode; no CSP errors and no outside requests.
- `npm run check`: 54/54 files pass.

## Sizes

On the live data: 264 feeds plus the list, 490 KB in total. 54 feeds have jobs today; the rest are valid empty feeds that fill when jobs appear. That's well within the Pages size limits, and the site's own first load doesn't change.

## Known limits

- **7 days, at most 100 items:** the USA "All roles" feed has 119 jobs this week, so it shows the newest 100. The feeds page says so.
- **Feed readers check on their own schedule.** The feeds say `ttl` 720 (12 hours) and are rebuilt every morning.
- **A shared link with skills can be read by anyone it's sent to:** skill names, years and kinds of role. The privacy page says so, and the box is off by default.
