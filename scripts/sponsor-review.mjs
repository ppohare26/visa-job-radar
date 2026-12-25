// Prints, for every company and country in a scan, what the official sponsor lists say about it, so new
// matches can be checked by hand before they're trusted.
//
//   node scanner/sponsors.mjs .sponsors && node scanner/scan.mjs fresh
//   node scripts/sponsor-review.mjs [jobs.json] [lists dir]       (defaults: fresh/jobs.json, .sponsors)
//
// Each line: company | country | jobs | the fact the site shows (or "-") | other names on that list that
// start with the company's first word. Check the fact against the government register (town, website),
// and add corrections to scanner/sponsor-names.json: the exact listed names, or [] when the match is a
// different company.
import { readFileSync } from "node:fs";
import { loadLists, makeLookup } from "../scanner/lib/sponsors/records.mjs";
import { sponsorKey } from "../scanner/lib/sponsors/names.mjs";

const jobs = JSON.parse(readFileSync(process.argv[2] || "fresh/jobs.json", "utf8"));
const { lists } = loadLists(process.argv[3] || ".sponsors");
const names = JSON.parse(readFileSync(new URL("../scanner/sponsor-names.json", import.meta.url), "utf8"));
const recordsFor = makeLookup(lists, names);

const byCompany = new Map();
for (const j of jobs) {
  const o = byCompany.get(j.company) || { board: j.id.split(":")[1], countries: {} };
  for (const c of j.countries) if (lists[c]) o.countries[c] = (o.countries[c] || 0) + 1;
  byCompany.set(j.company, o);
}

for (const [company, o] of [...byCompany].sort((a, b) => a[0].localeCompare(b[0]))) {
  for (const [country, n] of Object.entries(o.countries)) {
    const fact = recordsFor([company, o.board], [country])[0]?.text || "-";
    const own = new Set([company, o.board].map(sponsorKey));
    const first = sponsorKey(company).split(" ")[0];
    const others = Object.keys(lists[country].entries).filter((k) => (k === first || k.startsWith(`${first} `)) && !own.has(k)).slice(0, 6);
    const hand = names[company]?.[country] ? " [hand-checked]" : "";
    console.log(`${company} | ${country} | ${n} jobs | ${fact}${hand} | ${others.join("; ")}`);
  }
}
