// Writes the free job feeds (Stage 7.4): one RSS feed per country and per country × kind of role, with the
// jobs posted in the last 7 days and their visa labels, plus a page that lists them.
//   node scripts/feeds.mjs <dataDir> <outDir>      (the daily run: site/data → site/feeds)
//
// Feeds are made only from the published job data. They hold nothing about any visitor: no profile,
// no resume, no choices. Jobs whose posting says it won't sponsor are left out, as on the site by default.
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { FAMILIES } from "../site/skills.js";
import { COUNTRY_ORDER, VISA, tidyLocation } from "../site/app-core.js";

export const SITE = "https://ppohare26.github.io/visa-job-radar/";
export const DAYS = 7;
export const MAX_ITEMS = 100;
const DAY = 864e5;

// XML 1.0 can't hold most control characters, so they're dropped; the rest is escaped.
const BAD_XML = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;
export const xml = (s) => String(s ?? "").replace(BAD_XML, "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const html = xml;

/** "UK" → "uk", "Europe (any)" → "europe-any". */
export const slug = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

const rfc822 = (iso) => new Date(/T/.test(iso) ? iso : `${iso}T00:00:00Z`).toUTCString();

/** The plain-text summary of a job in a feed item. */
export function itemText(j) {
  const v = VISA[j.sponsorship] || VISA.unknown;
  const parts = [`Visa: ${v.label}. ${j.evidence ? `“${j.evidence}”` : v.tip}`];
  const recs = (Array.isArray(j.records) ? j.records : []).map((r) => `${r.country}: ${r.text}`);
  if (recs.length) parts.push(`Official sponsor records: ${recs.join("; ")}.`);
  parts.push(`Location: ${tidyLocation(j.location) || (j.countries || []).join(", ")}${j.remote ? " (remote)" : ""}.`);
  if (j.salary) parts.push(`Pay: ${j.salary}.`);
  if (j.skills?.length) parts.push(`Skills: ${j.skills.slice(0, 10).join(", ")}.`);
  parts.push(`Posted ${j.posted}. Always confirm sponsorship with the employer.`);
  return parts.join(" ");
}

/** One RSS 2.0 document. */
export function rss({ title, description, path, siteLink, jobs, built }) {
  const items = jobs.map((j) => `    <item>
      <title>${xml(`${j.title} at ${j.company}`)}</title>
      <link>${xml(j.url)}</link>
      <guid isPermaLink="false">${xml(j.id)}</guid>
      <pubDate>${rfc822(j.posted)}</pubDate>
      <category>${xml(`Visa: ${(VISA[j.sponsorship] || VISA.unknown).label}`)}</category>
      <description>${xml(itemText(j))}</description>
    </item>`).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(title)}</title>
    <link>${xml(siteLink)}</link>
    <atom:link href="${xml(SITE + path)}" rel="self" type="application/rss+xml"/>
    <description>${xml(description)}</description>
    <language>en</language>
    <lastBuildDate>${rfc822(built)}</lastBuildDate>
    <ttl>720</ttl>
${items}
  </channel>
</rss>
`;
}

/** Jobs for the feeds: posted in the last DAYS days before the scan, not "won't sponsor", newest first. */
export function recentJobs(jobs, generatedAt) {
  const end = Date.parse(generatedAt);
  return jobs
    .filter((j) => j && typeof j.id === "string" && /^https:\/\//.test(j.url || "") && j.sponsorship !== "no")
    .filter((j) => { const t = Date.parse(`${j.posted}T00:00:00Z`); return Number.isFinite(t) && end - t <= DAYS * DAY; })
    .sort((a, b) => String(b.posted).localeCompare(String(a.posted)) || String(a.id).localeCompare(String(b.id)));
}

/**
 * Every feed, and the page that lists them. Countries are all those the site offers, so a feed's address
 * never disappears on a quiet day (it just has no items).
 * @returns {{ files: Map<string,string>, list: [{country, path, count, roles: [{family, label, path, count}]}] }}
 */
export function buildFeeds(jobs, meta) {
  const built = meta?.generatedAt || new Date().toISOString();
  const recent = recentJobs(Array.isArray(jobs) ? jobs : [], built);
  const countries = [...new Set([...COUNTRY_ORDER, ...recent.flatMap((j) => j.countries || [])])].filter((c) => typeof c === "string" && c.length <= 40);
  const files = new Map();
  const list = [];
  const visaNote = "Jobs posted in the last 7 days, newest first, with what each posting says about visa sponsorship. Postings that say they won't sponsor are left out.";
  for (const country of countries) {
    const inCountry = recent.filter((j) => (j.countries || []).includes(country));
    const cs = slug(country);
    const siteLink = `${SITE}#c=${encodeURIComponent(country)}`;
    const entry = { country, path: `feeds/${cs}.xml`, count: inCountry.length, roles: [] };
    files.set(`${cs}.xml`, rss({ title: `Visa Job Radar: ${country}`, description: `Tech jobs in ${country}. ${visaNote}`, path: entry.path, siteLink, jobs: inCountry.slice(0, MAX_ITEMS), built }));
    for (const [family, label] of Object.entries(FAMILIES)) {
      const these = inCountry.filter((j) => j.family === family);
      const path = `feeds/${cs}-${family}.xml`;
      files.set(`${cs}-${family}.xml`, rss({ title: `Visa Job Radar: ${country} · ${label}`, description: `${label} jobs in ${country}. ${visaNote}`, path, siteLink, jobs: these.slice(0, MAX_ITEMS), built }));
      entry.roles.push({ family, label, path, count: these.length });
    }
    list.push(entry);
  }
  files.set("index.html", indexPage(list, built));
  return { files, list };
}

function indexPage(list, built) {
  const rows = list.filter((c) => c.count > 0).concat(list.filter((c) => c.count === 0)).map((c) => `    <section class="card feed-country" id="${html(slug(c.country))}">
      <h2>${html(c.country)} <span class="muted small">${c.count.toLocaleString("en")} in the last 7 days</span></h2>
      <ul>
        <li><a href="${html(c.path.replace("feeds/", ""))}">All roles</a> <span class="muted">(${c.count})</span></li>
${c.roles.map((r) => `        <li><a href="${html(r.path.replace("feeds/", ""))}">${html(r.label)}</a> <span class="muted">(${r.count})</span></li>`).join("\n")}
      </ul>
    </section>`).join("\n");
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>Job feeds · Visa Job Radar</title>
<link rel="stylesheet" href="../style.css">
<script src="../theme.js"></script>
</head>
<body>
<main class="wrap prose">
  <p><a href="../">← Visa Job Radar</a></p>
  <h1>Free job feeds</h1>
  <p>Get new jobs in any feed reader (RSS), with no account here. Each feed has the tech jobs posted in the last 7 days for one country, or one country and kind of role, with what the posting says about visa sponsorship. Postings that say they won't sponsor are left out, and a feed holds at most the ${MAX_ITEMS} newest jobs. To subscribe, copy a feed's link into your feed reader.</p>
  <p class="muted small">Updated every morning. Last update: ${html(new Date(built).toUTCString())}. Feeds hold only public job postings: nothing about you.</p>
  <div class="feeds">
${rows}
  </div>
</main>
</body>
</html>
`;
}

function main([dataDir, outDir]) {
  if (!dataDir || !outDir) { console.error("usage: node scripts/feeds.mjs <dataDir> <outDir>"); return 2; }
  const jobs = JSON.parse(readFileSync(join(dataDir, "jobs.json"), "utf8"));
  const meta = JSON.parse(readFileSync(join(dataDir, "meta.json"), "utf8"));
  const { files, list } = buildFeeds(jobs, meta);
  rmSync(outDir, { recursive: true, force: true });
  mkdirSync(outDir, { recursive: true });
  let bytes = 0;
  for (const [name, text] of files) { writeFileSync(join(outDir, name), text); bytes += Buffer.byteLength(text); }
  const withJobs = list.reduce((n, c) => n + (c.count ? 1 : 0) + c.roles.filter((r) => r.count).length, 0);
  console.log(`Wrote ${files.size - 1} feeds (${withJobs} with jobs) and the feed list, ${(bytes / 1024).toFixed(0)} KB, to ${outDir}.`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
