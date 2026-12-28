# Stage 7.3 QA report: pay vs. visa minimum

**Verdict: pass.** Every "done when" item below is met. Two limits are known: the Netherlands amounts expire on 31 Dec 2026 and need a manual update in January, and only three countries are covered.

## What was built

- [`site/visa-rules.json`](../../site/visa-rules.json) holds 6 salary minimums for the UK, the Netherlands (4) and France. Each one has its official source, the date it was checked, a note on what it covers and, for the Netherlands, the period it is valid for.
- [`site/pay-check.js`](../../site/pay-check.js) is a set of pure functions. It reads the pay text, then compares it only in the same currency and per year (monthly pay is × 12). It returns one of: *meets*, *below*, *depends* (the range spans the minimum), *stale* (old amount: a warning, not an answer) or *not compared*, with the reason.
- **Details** shows a *Pay vs. visa minimum* block under the pay, for each country of the job that has amounts. Each result comes with its source link (`rel="noopener noreferrer"`), the date it was checked and the note. The block ends with "A guide, not immigration advice". "How to read this" explains the check, and the README and `docs/data-format.md` describe the file and how to keep it up to date.

## Done-when checklist

| Item | Result |
|---|---|
| Every amount traced to an official page and dated | ✓ Each source was read on 28 Dec 2026 (see *Sources* below). A test checks that every entry has an `https` source on a government domain (gov.uk, ind.nl, gouv.fr), a real `checked` date, exactly one of `perYear`/`perMonth`, a note, and a valid period. A second test pins each amount to the figure on its official page. |
| Tests: each country, both sides of each minimum | ✓ UK: meets, exactly at £41,700, £1 below, below, depends, monthly both sides. Netherlands: all 4 minimums at the exact amount and €1 below, a mixed range, monthly, depends. France: meets, at, €1 below, below, depends. |
| Tests: missing pay, hourly pay, other currencies | ✓ No pay or empty pay shows nothing. Hourly pay, USD or EUR for a UK job, GBP for France, unreadable pay and small amounts with no period all return *not compared* with the reason. A job in several countries is checked per country, each in its own currency. |
| Old amounts show a warning | ✓ Netherlands on 1 Jan 2027 shows *stale*, and 31 Dec 2026 is still valid. An amount checked more than 400 days ago, or with an unreadable date, also shows *stale*. The browser test shows the warning and no answer. |
| Hand check of 30 real postings with pay | ✓ 35 postings checked, all correct (table below). |
| The page says it is a guide, not immigration advice | ✓ In Details under every pay check, and in "How to read this". |

## Tests

- `npm test`: **148/148** pass (13 new in `tests/pay-check.test.mjs`), including the rules file checks, the 20+ real pay formats, every country and boundary, what is never guessed at, stale amounts and tampered rules.
- `npm run test:browser`: **20/20** pass. Two are new:
  - Details on real rules (with dates moved to today, so the test doesn't break in January) for UK meets, UK pay in USD, UK hourly, Netherlands mixed, France stale and a job with no pay. axe-core finds no violations in light or dark mode.
  - A tampered rules file (HTML in the scheme and note, a `javascript:` source) is shown as text and runs nothing. A file that isn't valid JSON shows no block and causes no errors.
- `npm run check`: 52/52 files pass.

## Sources (read 28 Dec 2026)

| Country | Page | Amount |
|---|---|---|
| UK | gov.uk/skilled-worker-visa/your-job | £41,700 a year or the going rate, whichever is higher; £33,400 in some cases (in the note) |
| Netherlands | ind.nl/en/required-amounts-income-requirements | Gross per month without the 8% holiday allowance, 2026: €5,942 (highly skilled migrant 30+ and EU Blue Card), €4,357 (under 30), €4,754 (Blue Card reduced), €3,122 (highly skilled migrant reduced) |
| France | service-public.gouv.fr/particuliers/vosdroits/F16922 | €59,373 a year (1.5 × €39,582, decree of 21 Aug 2025); the page itself was verified on 21 Dec 2026 |

**Not included:** Germany, Spain, Portugal, Italy, Poland, Sweden and Estonia. Their government pages couldn't be read automatically (bot checks, 403 and 404 errors), and the EU immigration portal's figures are out of date (2023/2024). They show nothing until an amount is added from the government's own page.

## Hand check: 35 real postings with pay

These are from the live data of 28 Dec 2026 (2,225 jobs): every posting with pay in a covered country (29), plus 6 with pay in other European countries, where nothing should be shown. For each one I checked the pay reading and the verdict against the amounts by hand. For 5 of them I also matched the pay against the job board's own data: Channable (Recruitee: EUR 100,000–120,000 a year), Grafana Labs UK (Greenhouse text: "£124,000 - £148,000"), Baseten and Trainline (Ashby compensation summary), and Affirm (Greenhouse text: "GBP base pay range per year: £120,000 - £168,000").

| # | Company | Role | Countries | Pay | Shown | OK |
|---|---|---|---|---|---|---|
| 1 | Channable | Senior Engineering Manager - Google | Netherlands | € 100k to 120k | Netherlands: meets all 4 | ✓ |
| 2 | Cloudflare | Data Scientist, Web Security | USA,UK,Portugal | $170,000 - $234,000 | UK not-compared | ✓ |
| 3 | Cohere | Engineering Manager, AI Products | USA,Canada,UK,France | CA$300K – CA$375K • Offers Equity • Multiple Ranges | UK not-compared, France not-compared | ✓ |
| 4 | Flatiron Health | Detection and Response Engineer | USA,UK | $123,000 - $169,500 | UK not-compared | ✓ |
| 5 | Flatiron Health | Detection and Response Engineer | USA,UK | $129,600 - $178,200 | UK not-compared | ✓ |
| 6 | Perplexity | Member of Technical Staff (Detection & Response En | USA,UK,Ireland | $220K – $405K | UK not-compared | ✓ |
| 7 | Grafana Labs | Senior Observability Architect | UK | £124,000 - £148,000 | UK meets | ✓ |
| 8 | Hopper | Staff Machine Learning Engineer, Pricing and Custo | UK | £195K – £235K • Offers Equity | UK meets | ✓ |
| 9 | Cloudflare | Engineering Director, Deploy at Scale | USA,UK,Portugal | $286,000 - $393,000 | UK not-compared | ✓ |
| 10 | Cloudflare | Network Deployment Engineer | UK,Portugal | €50,000 - 69,000 | UK not-compared | ✓ |
| 11 | Grafana Labs | Observability Architect | France | EUR 108,000 - EUR 130,000 | France meets | ✓ |
| 12 | OpenAI | Software Engineer, Integrity Foundations - London | UK | $266K – $445K • Offers Equity | UK not-compared | ✓ |
| 13 | Palantir | Full Stack Software Engineer - Sovereign AI Platfo | UK | $145,000 - $200,000 | UK not-compared | ✓ |
| 14 | Perplexity | Member of Technical Staff (Application Security En | USA,UK | $220K – $405K • Offers Equity | UK not-compared | ✓ |
| 15 | Affirm | Staff Machine Learning Engineer (Credit Internatio | UK,Spain,Poland | £142,000 - £190,000 | UK meets | ✓ |
| 16 | Affirm | Staff Machine Learning Engineer (Credit Internatio | UK,Spain,Poland | €103,000 - €139,000 | UK not-compared | ✓ |
| 17 | Affirm | Senior Software Engineer, Backend (Identity Intern | UK,Spain,Poland | £120,000 - £168,000 | UK meets | ✓ |
| 18 | Grafana Labs | AI Staff Application Security Engineer | | UK,Ireland,Germany,Spain,Sweden | EUR 128,000 - EUR 160,000 | UK not-compared | ✓ |
| 19 | Grafana Labs | AI Staff Application Security Engineer | | UK,Ireland,Germany,Spain,Sweden | EUR 137,000 - EUR 172,000 | UK not-compared | ✓ |
| 20 | Grafana Labs | AI Staff Application Security Engineer | UK,Ireland,Germany,Spain,Sweden | EUR 110,000 - EUR 137,000 | UK not-compared | ✓ |
| 21 | Grafana Labs | AI Staff Application Security Engineer | UK,Ireland,Germany,Spain,Sweden | GBP 121,000 - GBP 152,000 | UK meets | ✓ |
| 22 | Wayve | Sensor Calibration Engineering Manager | USA,UK | $295.5K – $375.1K | UK not-compared | ✓ |
| 23 | Baseten | Applied AI Engineer | UK | £155,250 – £222,250 • Offers Equity | UK meets | ✓ |
| 24 | Modal | Applied AI Architect | UK,Sweden | $200K – $280K • Offers Equity | UK not-compared | ✓ |
| 25 | Affirm | Senior Software Engineer, Backend (International P | UK | £120,000 - £168,000 | UK meets | ✓ |
| 26 | Baseten | Software Engineer - Forward Deployed Engineering | UK | £155,250 – £222,250 • Offers Equity | UK meets | ✓ |
| 27 | OpenAI | Full-Stack Software Engineer, Child Safety Tools & | UK | £161K – £215K • Offers Equity | UK meets | ✓ |
| 28 | Trainline | Data Analyst | UK | £50K – £60K | UK meets | ✓ |
| 29 | Perplexity | Member of Technical Staff (Software Engineer, Priv | USA,UK,Ireland | $220K – $405K • Offers Equity | UK not-compared | ✓ |
| 30 | Squarespace | Senior Software Engineer, Compute | Ireland | €78,500 - €121,000 | nothing shown (no amount for this country) | ✓ |
| 31 | Hopper | Senior Machine Learning Engineer, Pricing & Custom | Spain | €90K – €110K • Offers Equity | nothing shown (no amount for this country) | ✓ |
| 32 | Hopper | Senior Machine Learning Engineer, Pricing & Custom | Italy | $90K – $120K | nothing shown (no amount for this country) | ✓ |
| 33 | Docebo | Product Engineer II - PHP | Italy | €32K – €45K • Offers Bonus | nothing shown (no amount for this country) | ✓ |
| 34 | Twilio | Software Engineer (L2) Supernetwork | Estonia | €47,840.00 - €59,800.00 | nothing shown (no amount for this country) | ✓ |
| 35 | Hopper | Staff Machine Learning Engineer, Pricing and Custo | Spain | €233,300 – €279,960 • Offers Equity | nothing shown (no amount for this country) | ✓ |
**What it shows:**
- Today, every UK posting with pay in pounds is well above £41,700, so real data has no *below* or *depends* result yet. The unit and browser tests cover both.
- Many UK postings list pay in dollars or euros, often a US range on a job open in several countries. These are correctly not compared.
- Some pay is *OTE* (on-target earnings, which include bonus; Grafana Labs, for example). The check uses the posted figure, and the not-advice line says the real minimum depends on the offer.

## Known limits and follow-ups

- **The Netherlands amounts expire on 31 Dec 2026.** From 1 Jan 2027, Dutch jobs will show the "may be out of date" warning until the 2027 IND amounts are copied in by hand. There is no schedule, by design. A small follow-up PR in early January will do it.
- The UK check uses the general minimum. It doesn't know the going rate for each occupation code, which can be higher, so the note says so.
- Only 29 of the 2,225 jobs get a check today, because few European postings list pay.
