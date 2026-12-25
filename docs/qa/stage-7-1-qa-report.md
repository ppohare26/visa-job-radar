# Stage 7.1 QA report: official sponsor lists

**Verdict: ready to merge.**
- Every "done when" item passes.
- A hand check of all 129 company matches found every one correct after corrections. The plan asked for at least 95% of 100 random matches.
- One known limit needs your attention: the US list is from FY2023 (see "Known limits").

## What was built

| Piece | What it does |
|---|---|
| `scanner/sponsors.mjs` | Downloads the four government lists into `.sponsors/`, one small JSON file per country. A failed or suspiciously small download keeps the last good copy. Never fails the run |
| `scanner/lib/sponsors/lists.mjs` | Where each list is published and how to read it. **UK**: the register CSV, whose link is looked up on GOV.UK's content API each time; only the Skilled Worker, Senior or Specialist Worker and Scale-up routes are used. **USA**: the newest USCIS H-1B Employer Data Hub file (newer years tried first), with approvals summed per employer. **Canada**: the newest English quarterly LMIA file from open.canada.ca (XLSX or CSV). **Netherlands**: the IND work register page and its "updated on" date |
| `scanner/lib/sponsors/files.mjs` | Small CSV, ZIP and XLSX readers with size limits, so the project still has no runtime dependencies |
| `scanner/lib/sponsors/names.mjs` | Name matching: legal forms, punctuation, case and accents are removed, then names must match **exactly**. Trading names are read ("t/a", "DBA", "trading as"). No partial-name guessing |
| `scanner/lib/sponsors/records.mjs` | Loads the lists and drops any older than its limit (UK 21 days, Netherlands 75, Canada 400; the US file is labelled by its year). Looks each job's company up on the list of **each country the job is in** |
| `scanner/sponsor-names.json` | Hand-checked names for 36 companies listed under another name ("Datadog Ireland Limited", "SOCIAL FINANCE INC"), and `[]` where the automatic match was a different company (Vercel US, Orum US) |
| `scanner/lib/classify.mjs` | **Likely** now means: the posting says nothing, and the company is on that country's official list. The hand-made `knownSponsors` list is removed. The posting's own words still come first, so a company on a list whose posting refuses sponsorship is **No** |
| `jobs.json` / `meta.json` | Jobs carry `records: [{ country, text }]`, for example "61 H-1B approvals in FY2023 (USCIS)". `meta.json` adds `sponsorLists` (each list's status, period and size) and `withRecords` |
| Health gate | New rule: every fact is at most 120 characters, is for a country the job is in, and comes from a list whose status is `ok` |
| Daily workflow | Restore `.sponsors` from GitHub's cache, refresh it (10-minute limit, `continue-on-error`), save it again, then scan with `SPONSORS_DIR`. The lists are never committed or published (decision E) |
| Website | Details shows "Official sponsor records" with dates. The Likely explanation is updated, and the badge's tooltip includes the facts. "How to read this" names the lists used today and their dates. The CSV gains an "Official sponsor records" column, and the AI-chat text includes the facts. Tracked jobs keep their facts |
| `scripts/sponsor-review.mjs` | Prints every company and country with the fact shown and similar names on the list, for checking new companies by hand (README > Add a company) |

## The four sources (checked 25 Dec 2026)

| Country | Readable? | Today's copy | Names |
|---|---|---|---|
| UK | Yes: CSV, link found through the GOV.UK content API | Register of 24 Dec 2026 | 128,700 |
| USA | Partly: the downloadable files stop at FY2023. Newer years are only inside an interactive dashboard, whose export ignores the year filter, so its numbers can't be dated. The Labor Department's H-1B files refuse automated downloads (HTTP 403). **You chose the FY2023 file, always labelled "FY2023"** | FY2023 | 28,844 |
| Canada | Yes: quarterly XLSX on open.canada.ca | 2026 Q2 | 6,506 |
| Netherlands | Yes: the register is one web page with a table (decision B) | Updated 1 Dec 2026 | 13,101 |

## "Done when" checks

| Check | Result |
|---|---|
| Hand check of 100 random company matches finds at least 95% correct, and no wrong match is shown as a fact | **Pass.** All 129 matches in today's scan were checked, not a sample, against the register entry's town (or KVK number) and the company's known locations. The table is at the end. **Before** the corrections, the automatic matching had 3 wrong matches: "Box UK Limited" (a Cardiff agency, not Box.com), "Ripple+ Limited" (not Ripple), and "A52 LLC DBA ELASTIC" (a Santa Monica agency, not Elastic). It also had 2 doubtful ones: Vercel Inc in Walnut, CA, and Orum Inc in Austin. All 5 are corrected or removed in `sponsor-names.json`, and 129 of 129 are now correct |
| The lists refresh automatically | Pass: a workflow step every run (wiring tested) |
| A government site that is down: the last good copy is used | Pass: tested with a fake 503. The old copy is kept and the problem is logged |
| Its age is shown and checked by the health gate | Pass: each fact carries its date, and "How to read this" lists each source with its date. Copies past their limit are dropped (`status: "stale"` in `meta.json`), and the gate refuses any fact from a list that isn't `ok` |
| Tests cover name matching ("Acme Ltd" vs "ACME LIMITED", "Monzo Bank" vs "Monzo") | Pass. "Acme Ltd" and "ACME LIMITED" match automatically. "Monzo" and "Monzo Bank" deliberately **don't**: matching a shorter name to a longer one is how "Ripple" and "Box" went wrong. That case is handled with a hand-checked name, and a test covers both |

## Effect on the labels (today's scan compared with the live site)

| Change | Jobs |
|---|---|
| Check → Likely (now on an official list) | 403, mostly US companies missing from the old hand-made list (Zoox, Snowflake, Waymo, Lucid), plus new UK, Canada and Netherlands facts (Elastic UK, Grafana UK, Deliveroo) |
| Likely → Check | 99: **OpenAI (53), CoreWeave (32), GitLab (11) and Vercel (3) in the US**. They were on the hand-made list but have no entry in the FY2023 USCIS file. Chime moved too until its listed name was added |
| Sponsors / No | Unchanged (52 / 59): the posting's own words decide these |

Today: 707 Likely, 367 Check, 52 Sponsors and 59 No, out of 1,185 jobs. 858 jobs carry at least one official fact (USA 687, UK 116, Canada 37, Netherlands 18; a job can be in more than one country).

## Tests

| Suite | Result |
|---|---|
| Unit: 122 (17 new in `tests/sponsors.test.mjs`, plus new health, workflow and site-logic tests) | All pass |
| Browser: 18 (Details shows the records, the "lists used" line, and hostile record text) | All pass |
| Syntax check | 45/45 files |
| actionlint | Runs in CI |

**Mutation checks.** Each flaw below was planted, caught by its test, then reverted:
- legal forms not removed
- partial-name (prefix) matching
- stale lists still used
- the list overriding the posting's "No"
- the health gate ignoring list status
- record text displayed without escaping (caught by the browser hostile-data test)

**Real run:** download of the lists, 8 seconds; scan, 1,185 jobs and 0 of 164 boards failed. The health gate passed every rule, and jobs.json grew from 0.65 MB to 0.71 MB.

**Real page, Chromium, desktop and phone:** a Likely job's Details shows "USA: 40 H-1B approvals in FY2023 (USCIS)", and the line naming the four lists and their dates appears. There are no requests to other sites and no sideways scrolling.

## Known limits

- **US data is from FY2023**, the newest file USCIS publishes. Companies that started sponsoring since then (OpenAI, CoreWeave, GitLab) show **Check** in the US, not Likely. If USCIS publishes FY2024 or later as files, the scanner picks them up automatically, because newer years are tried first.
- A company on a list may not sponsor **this** job. The page says so, and the posting's own "no" always wins.
- Canada's list covers LMIA approvals only. Many tech hires use LMIA-exempt routes, so being absent from it says little.
- Companies added later need a hand check (`scripts/sponsor-review.mjs`). Stage 7.2 will add many, so it includes that review.
- The GitHub cache drops entries unused for 7 days. The daily run keeps the lists in use, and after a long pause the first run simply downloads them again.

## Every company match, checked by hand (scan of 25 Dec 2026)

| Company | Country | Shown on the site | Register entry it matched (town, or KVK number) | How |
|---|---|---|---|---|
| 1Password | UK | Licensed UK sponsor (register of 24 Dec 2026) | AgileBits UK Ltd trading as 1Password (Cambridge) | automatic |
| 1Password | USA | 1 H-1B approval in FY2023 (USCIS) | AGILEBITS USA INC DBA 1PASSWORD (WILMINGTON DE) | automatic |
| Affirm | Canada | Positive LMIA in 2026 Q2 (ESDC) | Affirm Canada Holdings Ltd. (Toronto, ON M5X 1E3) | hand-checked name |
| Affirm | UK | Licensed UK sponsor (register of 24 Dec 2026) | AFFIRM UK LTD (London) | automatic |
| Affirm | USA | 40 H-1B approvals in FY2023 (USCIS) | AFFIRM INC ; AFFIRM INC (SAN FRANCISCO CA) | automatic |
| Airbnb | USA | 71 H-1B approvals in FY2023 (USCIS) | AIRBNB INC ; AIRBNB INC (SAN FRANCISCO CA) | automatic |
| Airwallex | UK | Licensed UK sponsor (register of 24 Dec 2026) | Airwallex (UK) Limited (London) | automatic |
| Airwallex | USA | 1 H-1B approval in FY2023 (USCIS) | AIRWALLEX US LLC (SAN FRANCISCO CA) | automatic |
| Amplitude | USA | 8 H-1B approvals in FY2023 (USCIS) | AMPLITUDE INC (SAN FRANCISCO CA) | automatic |
| Anthropic | UK | Licensed UK sponsor (register of 24 Dec 2026) | Anthropic Limited (London) | automatic |
| Anthropic | USA | 1 H-1B approval in FY2023 (USCIS) | ANTHROPIC PBC D B A ANTHROPIC INC (SAN FRANCISCO CA) | automatic |
| Asana | USA | 32 H-1B approvals in FY2023 (USCIS) | ASANA INC (SAN FRANCISCO CA) | automatic |
| BILL | USA | 49 H-1B approvals in FY2023 (USCIS) | BILL COM ; BILL COM (ALVISO CA) ; BILL COM (SAN JOSE CA) | hand-checked name |
| Baseten | USA | 1 H-1B approval in FY2023 (USCIS) | BASETEN LABS INC (SAN FRANCISCO CA) | hand-checked name |
| Benchling | USA | 7 H-1B approvals in FY2023 (USCIS) | BENCHLING INC (SAN FRANCISCO CA) | automatic |
| BitGo | USA | 1 H-1B approval in FY2023 (USCIS) | BITGO INC (PALO ALTO CA) | automatic |
| Block | USA | 120 H-1B approvals in FY2023 (USCIS) | BLOCK INC ; BLOCK INC (OAKLAND CA) ; BLOCK INC (SAN FRANCISCO CA) | automatic |
| Box | UK | Licensed UK sponsor (register of 24 Dec 2026) | Box.com (UK) Limited (London) | hand-checked name |
| Box | USA | 21 H-1B approvals in FY2023 (USCIS) | BOX INC (REDWOOD CITY CA) | automatic |
| Brex | Canada | Positive LMIA in 2026 Q2 (ESDC) | Brex Research Canada Ltd. (Vancouver, BC V7X 1M3) | hand-checked name |
| Brex | USA | 17 H-1B approvals in FY2023 (USCIS) | BREX INC ; BREX INC (SAN FRANCISCO CA) ; BREX INC (DRAPER UT) | automatic |
| Celonis | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | Celonis B.V. (67121780) | automatic |
| Celonis | UK | Licensed UK sponsor (register of 24 Dec 2026) | Celonis Ltd (London) | automatic |
| Celonis | USA | 4 H-1B approvals in FY2023 (USCIS) | CELONIS INC (NEW YORK NY) | automatic |
| Cerebras | Canada | Positive LMIA in 2026 Q2 (ESDC) | Cerebras Systems (Toronto, ON M5H  1J) | hand-checked name |
| Cerebras | USA | 2 H-1B approvals in FY2023 (USCIS) | CEREBRAS SYSTEMS INC (SUNNYVALE CA) | hand-checked name |
| Checkr | USA | 9 H-1B approvals in FY2023 (USCIS) | CHECKR INC ; CHECKR INC (SAN FRANCISCO CA) | automatic |
| Chime Financial | USA | 20 H-1B approvals in FY2023 (USCIS) | CHIME FINANCIAL INC (SAN FRANCISCO CA) | automatic |
| ClickHouse | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | ClickHouse B.V. (83934162) | automatic |
| ClickHouse | USA | 2 H-1B approvals in FY2023 (USCIS) | CLICKHOUSE INC (PORTOLA VALLEY CA) | automatic |
| Cloudflare | UK | Licensed UK sponsor (register of 24 Dec 2026) | Cloudflare Limited (London) | automatic |
| Cloudflare | USA | 30 H-1B approvals in FY2023 (USCIS) | CLOUDFLARE INC (SAN FRANCISCO CA) | automatic |
| Cohere | Canada | Positive LMIA in 2026 Q2 (ESDC) | Cohere Inc. (Toronto, ON M5T  1X) | automatic |
| Cohere | UK | Licensed UK sponsor (register of 24 Dec 2026) | Cohere UK Ltd (London) | automatic |
| Cohere | USA | 4 H-1B approvals in FY2023 (USCIS) | COHERE US INC ; COHERE US INC (PALO ALTO CA) | automatic |
| Coinbase | USA | 44 H-1B approvals in FY2023 (USCIS) | COINBASE INC ; COINBASE INC (OAKLAND CA) ; COINBASE INC (SAN FRANCISCO CA) | automatic |
| Databricks | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | Databricks (51208121) | automatic |
| Databricks | UK | Licensed UK sponsor (register of 24 Dec 2026) | Databricks UK Limited (London) | automatic |
| Databricks | USA | 78 H-1B approvals in FY2023 (USCIS) | DATABRICKS INC ; DATABRICKS INC (SAN FRANCISCO CA) | automatic |
| Datadog | UK | Licensed UK sponsor (register of 24 Dec 2026) | Datadog Ireland Limited (London) | hand-checked name |
| Datadog | USA | 14 H-1B approvals in FY2023 (USCIS) | DATADOG INC (NEW YORK NY) | automatic |
| Dataiku | UK | Licensed UK sponsor (register of 24 Dec 2026) | Dataiku Ltd (London) | automatic |
| Dataiku | USA | 1 H-1B approval in FY2023 (USCIS) | DATAIKU INC (NEW YORK NY) | automatic |
| Deliveroo | UK | Licensed UK sponsor (register of 24 Dec 2026) | Roofoods Ltd t/a Deliveroo (London) | automatic |
| Discord | USA | 6 H-1B approvals in FY2023 (USCIS) | DISCORD INC ; DISCORD INC (SAN FRANCISCO CA) | automatic |
| DoorDash USA | USA | 147 H-1B approvals in FY2023 (USCIS) | DOORDASH INC ; DOORDASH INC (SAN FRANCISCO CA) | automatic |
| Dropbox | USA | 33 H-1B approvals in FY2023 (USCIS) | DROPBOX INC ; DROPBOX INC (SAN FRANCISCO CA) ; DROPBOX INC (SAN JOSE CA) | automatic |
| Duolingo | USA | 5 H-1B approvals in FY2023 (USCIS) | DUOLINGO INC (PITTSBURGH PA) | automatic |
| Elastic | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | elasticsearch B.V. (54656230) | hand-checked name |
| Elastic | UK | Licensed UK sponsor (register of 24 Dec 2026) | Elasticsearch Limited (London) | hand-checked name |
| Elastic | USA | 8 H-1B approvals in FY2023 (USCIS) | ELASTICSEARCH INC ; ELASTICSEARCH INC (MOUNTAIN VIEW CA) | hand-checked name |
| ElevenLabs | UK | Licensed UK sponsor (register of 24 Dec 2026) | Eleven Labs Ltd (London) | hand-checked name |
| Epic Games | Canada | Positive LMIA in 2026 Q2 (ESDC) | Epic Games Canada ULC (Montreal, QC H3A 2Y1) | hand-checked name |
| Epic Games | UK | Licensed UK sponsor (register of 24 Dec 2026) | Epic Games UK Ltd (London) | automatic |
| Epic Games | USA | 4 H-1B approvals in FY2023 (USCIS) | EPIC GAMES INC (CARY NC) ; EPIC GAMES INC (DRUMORE PA) | automatic |
| Faire | USA | 7 H-1B approvals in FY2023 (USCIS) | FAIRE WHOLESALE INC (SAN FRANCISCO CA) | hand-checked name |
| FanDuel | UK | Licensed UK sponsor (register of 24 Dec 2026) | FanDuel Limited (Edinburgh) | automatic |
| FanDuel | USA | 1 H-1B approval in FY2023 (USCIS) | FANDUEL INC (NEW YORK NY) | automatic |
| Fastly | USA | 3 H-1B approvals in FY2023 (USCIS) | FASTLY INC (SAN FRANCISCO CA) | automatic |
| Feedzai | UK | Licensed UK sponsor (register of 24 Dec 2026) | Feedzai UK Limited (London) | automatic |
| Figma | USA | 10 H-1B approvals in FY2023 (USCIS) | FIGMA INC (SAN FRANCISCO CA) | automatic |
| Fivetran | USA | 4 H-1B approvals in FY2023 (USCIS) | FIVETRAN INC (OAKLAND CA) | automatic |
| Flexport | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | Flexport International B.V. (80033946) | hand-checked name |
| Flexport | USA | 39 H-1B approvals in FY2023 (USCIS) | FLEXPORT INC ; FLEXPORT INC (SAN FRANCISCO CA) | automatic |
| Grafana Labs | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | Grafana Labs Netherlands B.V. (86435027) | hand-checked name |
| Grafana Labs | UK | Licensed UK sponsor (register of 24 Dec 2026) | Grafana Labs Ltd (London) | automatic |
| Gusto | USA | 7 H-1B approvals in FY2023 (USCIS) | GUSTO INC (SAN FRANCISCO CA) | automatic |
| HelloFresh | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | HelloFresh Benelux B.V. (54601312) | hand-checked name |
| HelloFresh | USA | 8 H-1B approvals in FY2023 (USCIS) | GROCERY DELIVERY E SERVICES USA INC DBA HELLOFRESH ; GROCERY DELIVERY E SERVICES USA INC DBA HELLOFRESH (NEW YORK NY) | automatic |
| Instacart | USA | 42 H-1B approvals in FY2023 (USCIS) | MAPLEBEAR INC D/B/A INSTACART (SAN FRANCISCO CA) | automatic |
| Klaviyo | USA | 10 H-1B approvals in FY2023 (USCIS) | KLAVIYO INC ; KLAVIYO INC (BOSTON MA) | automatic |
| Lucid Motors | USA | 108 H-1B approvals in FY2023 (USCIS) | LUCID USA INC ; LUCID USA INC (NEWARK CA) | hand-checked name |
| Lyft | USA | 99 H-1B approvals in FY2023 (USCIS) | LYFT INC ; LYFT INC (DALY CITY CA) ; LYFT INC (SAN DIEGO CA) | automatic |
| Mercury | USA | 1 H-1B approval in FY2023 (USCIS) | MERCURY TECHNOLOGIES INC (SAN FRANCISCO CA) | hand-checked name |
| Mixpanel | USA | 5 H-1B approvals in FY2023 (USCIS) | MIXPANEL INC (SAN FRANCISCO CA) | automatic |
| Modern Treasury | USA | 2 H-1B approvals in FY2023 (USCIS) | MODERN TREASURY CORPORATION (SAN FRANCISCO CA) | automatic |
| Mollie | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | Mollie B.V. (30204462) | automatic |
| MongoDB | USA | 30 H-1B approvals in FY2023 (USCIS) | MONGODB INC ; MONGODB INC (NEW YORK NY) | automatic |
| Nextdoor | USA | 14 H-1B approvals in FY2023 (USCIS) | NEXTDOOR INC ; NEXTDOOR INC (SAN FRANCISCO CA) | automatic |
| Notion | USA | 8 H-1B approvals in FY2023 (USCIS) | NOTION LABS INC (SAN FRANCISCO CA) | hand-checked name |
| Nuro | USA | 15 H-1B approvals in FY2023 (USCIS) | NURO INC (MOUNTAIN VIEW CA) | automatic |
| Okta | USA | 52 H-1B approvals in FY2023 (USCIS) | OKTA INC ; OKTA INC (SAN FRANCISCO CA) | automatic |
| OpenAI | UK | Licensed UK sponsor (register of 24 Dec 2026) | OpenAI UK Ltd (London) | automatic |
| Palantir | UK | Licensed UK sponsor (register of 24 Dec 2026) | Palantir UK Limited (London) ; Palantir Technologies UK Limited (London) | hand-checked name |
| Palantir | USA | 24 H-1B approvals in FY2023 (USCIS) | PALANTIR TECHNOLOGIES INC (DENVER CO) | hand-checked name |
| Payoneer | USA | 1 H-1B approval in FY2023 (USCIS) | PAYONEER INC (NEW YORK NY) | automatic |
| Peloton | USA | 34 H-1B approvals in FY2023 (USCIS) | PELOTON INTERACTIVE INC ; PELOTON INTERACTIVE INC (NEW YORK NY) | hand-checked name |
| Perplexity | UK | Licensed UK sponsor (register of 24 Dec 2026) | Perplexity AI Ltd (London) | hand-checked name |
| Pinterest | USA | 53 H-1B approvals in FY2023 (USCIS) | PINTEREST INC ; PINTEREST INC (SAN FRANCISCO CA) | automatic |
| Plaid | USA | 9 H-1B approvals in FY2023 (USCIS) | PLAID INC (SAN FRANCISCO CA) | automatic |
| Pleo | UK | Licensed UK sponsor (register of 24 Dec 2026) | Pleo Technologies Ltd (Farringdon) | hand-checked name |
| Quora | USA | 3 H-1B approvals in FY2023 (USCIS) | QUORA INC (MOUNTAIN VIEW CA) | automatic |
| Ramp | USA | 2 H-1B approvals in FY2023 (USCIS) | RAMP BUSINESS CORPORATION (NEW YORK NY) | hand-checked name |
| Reddit | UK | Licensed UK sponsor (register of 24 Dec 2026) | Reddit UK Ltd (London) | automatic |
| Reddit | USA | 40 H-1B approvals in FY2023 (USCIS) | REDDIT INC ; REDDIT INC (SAN FRANCISCO CA) | automatic |
| Riot Games | USA | 33 H-1B approvals in FY2023 (USCIS) | RIOT GAMES INC (LOS ANGELES CA) | automatic |
| Ripple | UK | Licensed UK sponsor (register of 24 Dec 2026) | Ripple Markets UK Ltd (London) | hand-checked name |
| Ripple | USA | 17 H-1B approvals in FY2023 (USCIS) | RIPPLE LABS INC (SAN FRANCISCO CA) | hand-checked name |
| Robinhood | USA | 37 H-1B approvals in FY2023 (USCIS) | ROBINHOOD MARKETS INC (MENLO PARK CA) ; ROBINHOOD MARKETS INC | hand-checked name |
| Roblox | USA | 48 H-1B approvals in FY2023 (USCIS) | ROBLOX CORPORATION ; ROBLOX CORPORATION (SAN MATEO CA) | automatic |
| Rubrik Job Board | USA | 23 H-1B approvals in FY2023 (USCIS) | RUBRIK INC (PALO ALTO CA) | automatic |
| Samsara | USA | 20 H-1B approvals in FY2023 (USCIS) | SAMSARA INC (SAN FRANCISCO CA) | automatic |
| Sardine | USA | 3 H-1B approvals in FY2023 (USCIS) | SARDINEAI CORP (MIAMI FL) | hand-checked name |
| Scale AI | USA | 3 H-1B approvals in FY2023 (USCIS) | SCALE AI INC ; SCALE AI INC (SAN FRANCISCO CA) | automatic |
| Snowflake | Canada | Positive LMIA in 2026 Q2 (ESDC) | Snowflake Computing Canada ULC (TORONTO, ON M5H 4E3) | hand-checked name |
| Snowflake | Netherlands | IND recognised sponsor (register of 1 Dec 2026) | Snowflake Computing Netherlands B.V. (73059277) | hand-checked name |
| Snowflake | UK | Licensed UK sponsor (register of 24 Dec 2026) | Snowflake Computing U.K. Limited (London) | hand-checked name |
| Snowflake | USA | 110 H-1B approvals in FY2023 (USCIS) | SNOWFLAKE INC ; SNOWFLAKE INC (SAN MATEO CA) | automatic |
| Snyk | UK | Licensed UK sponsor (register of 24 Dec 2026) | Snyk Limited (London) | automatic |
| Snyk | USA | 1 H-1B approval in FY2023 (USCIS) | SNYK LTD (BOSTON MA) | automatic |
| SoFi | USA | 49 H-1B approvals in FY2023 (USCIS) | SOCIAL FINANCE INC ; SOCIAL FINANCE INC (SAN FRANCISCO CA) | hand-checked name |
| Squarespace | USA | 7 H-1B approvals in FY2023 (USCIS) | SQUARESPACE INC (NEW YORK NY) | automatic |
| Starburst | USA | 2 H-1B approvals in FY2023 (USCIS) | STARBURST DATA INC ; STARBURST DATA INC (BOSTON MA) | hand-checked name |
| Stripe | Canada | Positive LMIA in 2026 Q2 (ESDC) | Stripe (Toronto, ON M5B  1M) | automatic |
| Stripe | USA | 64 H-1B approvals in FY2023 (USCIS) | STRIPE INC ; STRIPE INC (S SAN FRAN CA) ; STRIPE INC (SOUTH SAN FRANCISCO CA) | automatic |
| SumUp | UK | Licensed UK sponsor (register of 24 Dec 2026) | SumUp Payments Limited (London) | hand-checked name |
| Temporal | USA | 3 H-1B approvals in FY2023 (USCIS) | TEMPORAL TECHNOLOGIES INC (BELLEVUE WA) | hand-checked name |
| Thumbtack | USA | 9 H-1B approvals in FY2023 (USCIS) | THUMBTACK INC (SAN FRANCISCO CA) | automatic |
| Toast | USA | 8 H-1B approvals in FY2023 (USCIS) | TOAST INC (BOSTON MA) | automatic |
| Twilio | UK | Licensed UK sponsor (register of 24 Dec 2026) | Twilio UK Limited (London) | automatic |
| Twilio | USA | 65 H-1B approvals in FY2023 (USCIS) | TWILIO INC ; TWILIO INC (SAN FRANCISCO CA) | automatic |
| Upstart | USA | 24 H-1B approvals in FY2023 (USCIS) | UPSTART NETWORK INC ; UPSTART NETWORK INC (SAN MATEO CA) | hand-checked name |
| Vanta | USA | 2 H-1B approvals in FY2023 (USCIS) | VANTA INC (SAN FRANCISCO CA) | automatic |
| Verkada | UK | Licensed UK sponsor (register of 24 Dec 2026) | Verkada Limited (London) | automatic |
| Verkada | USA | 19 H-1B approvals in FY2023 (USCIS) | VERKADA INC ; VERKADA INC (SAN MATEO CA) | automatic |
| Waymo | USA | 87 H-1B approvals in FY2023 (USCIS) | WAYMO LLC ; WAYMO LLC (MOUNTAIN VIEW CA) | automatic |
| Wealthsimple | Canada | Positive LMIA in 2026 Q2 (ESDC) | Wealthsimple Technologies Inc. (Toronto, ON M6J 1C9) | hand-checked name |
| YugabyteDB | USA | 5 H-1B approvals in FY2023 (USCIS) | YUGABYTE INC ; YUGABYTE INC (SUNNYVALE CA) | automatic |
| Zoox | USA | 81 H-1B approvals in FY2023 (USCIS) | ZOOX INC (FOSTER CITY CA) ; ZOOX INC (SAN MATEO CA) | automatic |
