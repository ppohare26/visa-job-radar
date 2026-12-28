# Stage 7.2, part B: QA report

**Verdict: ready to merge, with one done-when check not met.** Part B adds 115 reviewed job boards (164 → 279). That doubles the jobs, from 1,149 live today to **2,226**, but stays **short of the plan's 5,000**. Every other check passes.

## Done when

| Check (from the Stage 7 plan) | Result |
| --- | --- |
| A real scan returns at least 5,000 open jobs (target 10,000) | **Not met: 2,226 jobs** from 279 boards and 232 companies (see *Why not 5,000*) |
| Finishes in under 30 minutes | **Met:** 15 seconds, 762 requests |
| No more than 5% of boards fail | **Met:** 0 of 279 |
| 50 random postings: every one open | **Met:** two samples of 50 (seeds 72 and 7), **100 of 100 open**, checked with each service's own API |
| None that refuse sponsorship labelled Sponsors | **Met:** every *Sponsors* label in both samples quotes the posting's own offer (Anthropic, Verkada). Every refusal is *No* (SpaceX, Rocket Lab, Arista) |
| Health thresholds raised to match | **Kept at 1,000** (decision D: raise to 4,000 "once a few scans show steady numbers"; 4,000 can't apply below 5,000). The rule "at least 50% of the jobs now live" already stops a scan that loses half its jobs |

## Why not 5,000

The finder ran on GitHub (run 52337478022) over every US employer with 10+ H-1B approvals (2,702) plus 335 well-known tech employers, on all six services. That's about 23,500 checks, with 3 errors and no service stopped early.
- It found **410 boards**, but only **128 have any job the scan keeps**: a tech role, in a target country, posted in the last 30 days.
- Together they had about 1,300 jobs, and SpaceX alone had 355 of them.
- The biggest sponsors (outsourcing firms, banks, Amazon, Google, Microsoft, Meta, Apple) don't use these six services. Most are on Workday or their own sites, which GitHub's servers can't read (the Stage 2 finding).
- Recruitee and Personio turned out to be mostly small European firms, with 1 and 13 useful jobs.

Reaching 5,000 would need a different source of large boards. That's a decision for you, not something to fix quietly here (see the PR).

## Boards added (115) and left out (13)

Each board was checked against its own company name, its job links and sample postings.

| Service | Added |
| --- | --- |
| Greenhouse (56) | spacex, rocketlab, asm, graphcore, axon, zscaler, asteralabs, purestorage (shown as Everpure, its new name), samsungsemiconductor, natera, flatironhealth, appian, tenstorrent, roku, onetrust, coupang, zoominfo, tripadvisor, oura, uberfreight, samsungresearchamerica, toshibaglobalcommercesolutions, moloco, netskope, tanium, twitch, zocdoc, torcrobotics, blockchain, pingidentity, stabilityai, commvault, 8451, point72, zuora, prolific, smartsheet, oscar, tide, truecaller, qualtrics, alixpartners, eab, akunacapital, anaplan, pubmatic, cargurus, earnin, cloverhealth, consensys, doximity, justworks, labelbox, launchdarkly, public, wallapop |
| Ashby (37) | crusoe, faculty, lambda, illumio, skydio, hopper, preply, wayve, uipath, servicetitan, quantexa, writer, inovalon, benevity, cribl, enpal, jobber, hex, paddle, airbyte, docebo, glia, insitro, klue, supercell, synthesia, trainline, upgrade, circle, dave, fullstory, n8n, neofinancial, paxos, pinecone, truelayer, zego |
| Lever (8) | zopa, coupa, matchgroup, veeva, modeln, snaplogic, moonpig, olo |
| SmartRecruiters (11) | abbvie, alten, renesaselectronics, westerndigital, solidigm, aristanetworks, deliveryhero, nielseniq, harvarduniversity, microchip, optimizely |
| Recruitee (1), Personio (2) | channable; personio, clark |

| Left out | Why |
| --- | --- |
| air, raven, squad, symphony (Greenhouse) | A different company from the sponsor-list employer of that name: the sponsor fact would be wrong |
| apexit (Greenhouse) | Staffing firm, 1 job |
| flink, kaizen, spruce, genesis, mirage, oath, lightspeed (Ashby) | The postings show a different company from the one looked for (for example, `flink` is a Zürich robotics firm, not the Berlin grocery app) |
| capital (Lever) | Capital.com: an ambiguous name that would get the wrong sponsor facts |
| turnertownsend (SmartRecruiters) | Construction consultancy: its "Engineering" titles aren't tech jobs |

## Sponsor matches (the 7.1 rule: every new match checked by hand)

`scripts/sponsor-review.mjs` was run on the scan, and every new company's line was checked against the register entries it matched.
- **Automatic facts:** all correct. Each is an exact, unique legal-name match, for example Zscaler (36 H-1B), Harvard University (73), Graphcore (licensed UK sponsor), Klue and Neo Financial (positive LMIA).
- **Added by hand** in `scanner/sponsor-names.json` (24 companies listed under their legal name):
  - USA: ASM America, Axon Enterprise, Commvault Systems, Coupa Software, Coupang Global, EAB Global, Pure Storage, Microchip Technology, Optimizely North America, Paxos Trust / Paxos Technology Solutions, Renesas Electronics America, Toshiba Global Commerce Solutions, Twitch Interactive, Western Digital Technologies.
  - UK: Axon Public Safety, Faculty Science, Moonpig.com, Paddle.com Market, Personio Group SE UK Branch, Preply UK Services, Prolific Academic, Trainline.com, Wayve Technologies, Zopa Bank.
  - Netherlands: ASM International, ASM Europe.
  - Canada: Renesas Electronics Canada, Tenstorrent AI.
- **Set to "not on it":** Prolific (USA). "Prolific Technologies" is a different company.
- **Left without a fact on purpose:** "Blockchain GB", "Clover Health Labs", "Lambda Software Services" and "Rocket Lab USA" (not on the list). Each was unclear or a different company.

Result: 1,074 *Likely* labels from official records (USA 1,022, UK 179, Canada 43, Netherlands 16 jobs with a fact).

## Label fixes found while reviewing

| Fix | Why | Effect on today's live jobs |
| --- | --- | --- |
| Export-control wording is a **No** | SpaceX postings say "applicant must be a (i) U.S. citizen or national, (ii) U.S. lawful, permanent resident…", which the old rule ("must be a U.S. citizen") missed: 353 of 355 SpaceX jobs were *Check* | Not on the live site yet (SpaceX is new) |
| "Scientist" counts as tech only with a computing word (data, research, applied, ML, AI…) | AbbVie lists many lab roles ("Senior Scientist I, Method Development") | No live job removed: all 59 live scientist titles have a computing word (Discord's "Staff Scaled Abuse Scientist" is kept: "abuse scientist" is on the list) |
| Chip-manufacturing, hardware, supplier, sourcing and solution-engineering titles are left out | New industrial boards (SpaceX, Rocket Lab, ALTEN, Axon) brought in avionics, materials, supplier and sourcing roles. Sales "Solution Engineering" managers were already meant to be out | 26 of 1,149 live jobs removed, all sales, sourcing or hardware. Checked one by one; "Quality Engineer" and "Procurement" were taken back out of the rule after the check, because they caught software and IT roles |
| A title with "software engineer" or "software developer" always counts | So "Senior Software Engineer II – Ads Data Solutions Engineering" isn't caught by the rule above | — |
| Board titles "Careers at Tide" and "… - External" are cleaned to the company name | Shown as the company on the site | — |

## Tests and checks

| Check | Result |
| --- | --- |
| Unit tests | **135/135 pass** (4 new: export-control No, scientist and hardware titles, software override, company clean-up) |
| Health gate on the real scan | All 9 checks pass. jobs.json is 1.36 MB (limit 5 MB) |
| Sample 1 (seed 72) | 50/50 open |
| Sample 2 (seed 7) | 50/50 open |

## Known limits

- **2,226 jobs, not 5,000.** See above.
- **SpaceX is 15% of all jobs and they are all *No*** (US citizens or green-card holders only). They're kept, because the site's job is to show the label truthfully, and *No* jobs can be hidden with the visa filter.
- The title filter is still word-based. A few non-software roles get through (for example "Mission Engineer" at Axon), and a few are lost. Both are rare in the samples.
