// Stage 7.2: SmartRecruiters, Recruitee and Personio readers, and the company finder's name helpers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { smartrecruiters, MAX_DETAILS } from "../scanner/lib/sources/smartrecruiters.mjs";
import { recruitee } from "../scanner/lib/sources/recruitee.mjs";
import { personio, personioPositions } from "../scanner/lib/sources/personio.mjs";
import { slugsFor, nameCheck } from "../scripts/find-boards.mjs";
import { fakeFetch, ctxFor, iso, daysAgo } from "./helpers.mjs";

const srPost = (id, name, days, location) => ({ id: String(id), name, releasedDate: iso(days), company: { identifier: "Acme", name: "Acme Inc." }, location });
const BERLIN = { city: "Berlin", country: "de", fullLocation: "Berlin, , Germany" };

test("smartrecruiters: pages the list, reads text only for kept postings, and uses the posting link", async () => {
  const page0 = Array.from({ length: 100 }, (_, i) => srPost(i, "Account Manager", 1, BERLIN));
  page0[5] = srPost(5, "Senior Backend Engineer", 2, BERLIN);
  page0[6] = srPost(6, "Software Engineer", 2, { city: "Pune", country: "in", fullLocation: "Pune, , India" });
  page0[7] = srPost(7, "Software Engineer", 60, BERLIN);
  const { fetchImpl, calls } = fakeFetch([
    [/postings\?limit=100&offset=0$/, { totalFound: 102, content: page0 }],
    [/postings\?limit=100&offset=100$/, { totalFound: 102, content: [srPost(100, "Platform Engineer", 3, { city: "Austin", region: "TX", country: "us", remote: true })] }],
    [/postings\/5$/, { postingUrl: "https://jobs.smartrecruiters.com/Acme/5-senior-backend-engineer", jobAd: { sections: { jobDescription: { text: "<p>Go and Kafka. We sponsor visas.</p>" }, qualifications: { text: "<li>5+ years of experience</li>" } } } }],
    [/postings\/100$/, { __status: 500 }],
  ]);
  const { jobs, partial } = await smartrecruiters("Acme", await ctxFor(fetchImpl));
  assert.equal(jobs.length, 2, "drops sales, India and old postings");
  const be = jobs.find((j) => j.id === "sr:Acme:5");
  assert.equal(be.company, "Acme");
  assert.deepEqual(be.countries, ["Germany"]);
  assert.equal(be.url, "https://jobs.smartrecruiters.com/Acme/5-senior-backend-engineer");
  assert.equal(be.sponsorship, "yes");
  assert.equal(be.yearsMin, 5);
  const pe = jobs.find((j) => j.id === "sr:Acme:100");
  assert.deepEqual(pe.countries, ["USA"]);
  assert.equal(pe.remote, true);
  assert.equal(pe.described, false, "a posting whose text can't be read is kept, without text");
  assert.equal(pe.url, "https://jobs.smartrecruiters.com/Acme/100");
  assert.equal(pe.sponsorship, "likely", "Acme is on the US list");
  assert.equal(partial, undefined);
  assert.equal(calls.filter((c) => /postings\/\d+$/.test(c.url)).length, 1 + 2, "text requested only for the two kept postings (one retried)");
});

test("smartrecruiters: an id with no postings is an error (SmartRecruiters answers 200 for any id)", async () => {
  const { fetchImpl } = fakeFetch([[/postings\?/, { totalFound: 0, content: [] }]]);
  await assert.rejects(smartrecruiters("NoSuchCo", await ctxFor(fetchImpl)), /no postings/);
});

test("smartrecruiters: text is read for at most MAX_DETAILS postings, and the scan says so", async () => {
  const n = MAX_DETAILS + 5;
  const rows = Array.from({ length: n }, (_, i) => srPost(i, "Software Engineer", 1, BERLIN));
  const { fetchImpl, calls } = fakeFetch([
    [/postings\?limit=100&offset=(\d+)$/, ({ url }) => { const o = Number(url.match(/offset=(\d+)/)[1]); return { totalFound: n, content: rows.slice(o, o + 100) }; }],
    [/postings\/\d+$/, { jobAd: { sections: {} } }],
  ]);
  const { jobs, partial } = await smartrecruiters("Acme", await ctxFor(fetchImpl));
  assert.equal(jobs.length, n, "every posting is kept");
  assert.equal(calls.filter((c) => /postings\/\d+$/.test(c.url)).length, MAX_DETAILS);
  assert.match(partial, new RegExp(`${MAX_DETAILS} of ${n}`));
});

test("recruitee: keeps published tech offers in target countries, with all their places and pay", async () => {
  const { fetchImpl } = fakeFetch([["acme.recruitee.com/api/offers/", { offers: [
    { id: 1, title: "Backend Developer (Go)", status: "published", published_at: "2026-12-20 10:00:00 UTC", company_name: "Acme B.V.",
      careers_url: "https://careers.acme.nl/o/backend-developer-go", description: "<p>Go, PostgreSQL.</p>", requirements: "<p>No visa sponsorship is available.</p>",
      locations: [{ city: "Amsterdam", country: "Netherlands" }, { city: "Lisbon", country: "Portugal" }], remote: false, salary: { min: 70000, max: 90000, currency: "EUR", period: "year" } },
    { id: 2, title: "Office Manager", status: "published", published_at: "2026-12-20 10:00:00 UTC", careers_url: "https://x/2", locations: [{ city: "Amsterdam", country: "Netherlands" }] },
    { id: 3, title: "Data Engineer", status: "published", published_at: iso(45), careers_url: "https://x/3", locations: [{ city: "Amsterdam", country: "Netherlands" }] },
    { id: 4, title: "Data Engineer", status: "draft", published_at: iso(1), careers_url: "https://x/4", locations: [{ city: "Amsterdam", country: "Netherlands" }] },
    { id: 5, title: "SRE", status: "published", published_at: iso(1), careers_url: "https://x/5", city: "Toronto", country: "Canada", remote: true },
  ] }]]);
  const { jobs } = await recruitee("acme", await ctxFor(fetchImpl));
  assert.deepEqual(jobs.map((j) => j.id), ["rc:acme:1", "rc:acme:5"]);
  const [be, sre] = jobs;
  assert.equal(be.company, "Acme", "legal suffix removed");
  assert.deepEqual(be.countries, ["Netherlands", "Portugal"]);
  assert.equal(be.sponsorship, "no", "the requirements text is read");
  assert.equal(be.salary, "EUR 70000–90000 per year");
  assert.deepEqual(sre.countries, ["Canada"]);
  assert.equal(sre.remote, true);
});

const PERSONIO_XML = `<?xml version="1.0" encoding="UTF-8"?>
<workzag-jobs>
<position>
  <id>11</id><subcompany>Acme GmbH</subcompany><office>Munich</office>
  <additionalOffices><office>Berlin</office></additionalOffices>
  <name>Senior Software Engineer &amp; Team Lead (m/f/d)</name>
  <jobDescriptions><jobDescription><name>About</name><value><![CDATA[<p>Kotlin &amp; Kafka. 4+ years of experience.</p>]]></value></jobDescription></jobDescriptions>
  <createdAt>${iso(3)}</createdAt>
</position>
<position><id>12</id><office>Kleinstadt</office><name>Software Engineer</name><createdAt>${iso(3)}</createdAt></position>
<position><id>13</id><office>Munich</office><name>Recruiter</name><createdAt>${iso(3)}</createdAt></position>
<position><id>14</id><office>Munich</office><name>DevOps Engineer</name><createdAt>${iso(50)}</createdAt></position>
</workzag-jobs>`;

test("personio: reads the XML feed, decodes text, and skips towns it can't place", async () => {
  const { fetchImpl } = fakeFetch([["acme.jobs.personio.de/xml", PERSONIO_XML]]);
  const { jobs } = await personio("acme", await ctxFor(fetchImpl));
  assert.equal(jobs.length, 1, "drops an unknown town (never guessed), a non-tech role and an old posting");
  const j = jobs[0];
  assert.equal(j.id, "ps:acme:11");
  assert.equal(j.title, "Senior Software Engineer & Team Lead (m/f/d)");
  assert.equal(j.location, "Munich; Berlin");
  assert.deepEqual(j.countries, ["Germany"]);
  assert.equal(j.url, "https://acme.jobs.personio.de/job/11");
  assert.equal(j.yearsMin, 4);
  assert.ok(j.skills.includes("Kafka"));
});

test("personio: a page that isn't a job feed is an error, not an empty board", async () => {
  const { fetchImpl } = fakeFetch([["acme.jobs.personio.de/xml", "<!DOCTYPE html><title>Page Not Found</title>"]]);
  await assert.rejects(personio("acme", await ctxFor(fetchImpl)), /not a Personio job feed/);
  assert.deepEqual(personioPositions(""), []);
});

test("finder: board names to try for a company", () => {
  assert.deepEqual(slugsFor("grafana labs"), ["grafanalabs"]);
  assert.deepEqual(slugsFor("cisco systems"), ["ciscosystems", "cisco"]);
  assert.deepEqual(slugsFor("datadog"), ["datadog"]);
  assert.deepEqual(slugsFor("ab"), [], "too short to be a safe guess");
});

test("finder: the board's own name must match the company", () => {
  assert.equal(nameCheck("abbvie", "AbbVie"), "same");
  assert.equal(nameCheck("citibank na", "Citibank N.A"), "same");
  assert.equal(nameCheck("cisco systems", "Cisco"), "same");
  assert.equal(nameCheck("oath holdings", "Oath Animal Hospital"), "different");
  assert.equal(nameCheck("randstad technologies", "Randstad Austria GmbH"), "different");
  assert.equal(nameCheck("linkedin", ""), "unknown", "Lever and Ashby give no name: reviewed by hand");
});

test("finder workflow: started by hand only, read-only, inputs checked, adds nothing to the repo", async () => {
  const { readFileSync } = await import("node:fs");
  const wf = readFileSync(new URL("../.github/workflows/find-boards.yml", import.meta.url), "utf8");
  const on = wf.slice(wf.indexOf("\non:"), wf.indexOf("\npermissions:"));
  assert.match(on, /workflow_dispatch:/);
  assert.doesNotMatch(on, /schedule:|push:|pull_request/, "never runs on its own (no schedules: the project runs nothing recurring beyond the daily scan)");
  assert.match(wf, /^permissions:\s*\n\s*contents: read\s*$/m);
  assert.match(wf, /persist-credentials: false/);
  // Inputs reach the shell only through env variables (never pasted into a script), and are checked there.
  for (const line of wf.split("\n").filter((l) => l.includes("${{ inputs."))) {
    assert.match(line, /^\s+(if: |[A-Z_]+: \$\{\{ inputs\.[a-z_]+ \}\}$)/, `input used outside env: ${line.trim()}`);
  }
  assert.match(wf, /\[\[ "\$US_MIN" =~ \^\[0-9\]\+\$ \]\]/);
  assert.match(wf, /\[\[ "\$GAP_MS" =~ \^\[0-9\]\+\$ \]\]/);
  const code = wf.split("\n").filter((l) => !l.trim().startsWith("#")).join("\n");
  assert.doesNotMatch(code, /git (commit|push)|companies\.json|contents: write/, "it only reports; boards are added by hand after review");
  assert.doesNotMatch(wf, /cache\/save/, "it doesn't overwrite the daily run's saved lists");
});
