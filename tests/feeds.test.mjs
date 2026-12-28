// Stage 7.4: the free RSS feeds and the share links.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildFeeds, recentJobs, xml, slug, itemText, SITE, MAX_ITEMS } from "../scripts/feeds.mjs";
import { shareHash, readShareHash, DEFAULT_PREFS, DEFAULT_PROFILE, cleanPrefs } from "../site/app-core.js";
import { COUNTRY_ORDER } from "../site/app-core.js";
import { FAMILIES } from "../site/skills.js";

const GEN = "2026-12-28T12:00:00.000Z";
const day = (n) => new Date(Date.parse(GEN) - n * 864e5).toISOString().slice(0, 10);
const J = (id, o) => ({ id: `gh:${id}`, source: "gh", title: "Backend Engineer", company: "Acme", url: `https://jobs.example/${id}`, location: "London, UK",
  countries: ["UK"], remote: false, posted: day(1), family: "backend", level: "mid", yearsMin: null, skills: ["Go"], salary: null, sponsorship: "yes", evidence: "We sponsor visas.", ...o });
const JOBS = [
  J("a:1", {}),
  J("a:2", { posted: day(3), family: "data", sponsorship: "likely", evidence: "", records: [{ country: "UK", text: "Licensed UK sponsor (register of 24 Dec 2026)" }] }),
  J("a:3", { posted: day(9) }), // too old
  J("a:4", { sponsorship: "no", evidence: "We can't sponsor." }), // left out
  J("a:5", { countries: ["UK", "Netherlands"], location: "London; Amsterdam", salary: "£90,000", posted: day(0) }),
  J("a:6", { url: "javascript:alert(1)" }), // not a real link
  J("a:7", { title: `Engineer <script>x</script> & "friends"\u0001`, company: "Bad & Co", countries: ["Germany"] }),
];
const META = { generatedAt: GEN };

// ---------- Feeds ----------
test("feeds: one per country and per country × kind of role, always the same set of addresses", () => {
  const { files, list } = buildFeeds(JOBS, META);
  const expected = COUNTRY_ORDER.length * (1 + Object.keys(FAMILIES).length) + 1; // + index.html
  assert.equal(files.size, expected);
  assert.ok(files.has("uk.xml") && files.has("uk-backend.xml") && files.has("europe-any-ml.xml") && files.has("index.html"));
  assert.equal(slug("Europe (any)"), "europe-any");
  assert.equal(list.find((c) => c.country === "UK").count, 3);
  // A quiet day: the same feeds exist, with no items.
  const empty = buildFeeds([], META);
  assert.deepEqual([...empty.files.keys()].sort(), [...files.keys()].sort());
  assert.doesNotMatch(empty.files.get("uk.xml"), /<item>/);
});

test("feeds: last 7 days, newest first, no won't-sponsor postings, no unsafe links", () => {
  const ids = recentJobs(JOBS, GEN).map((j) => j.id);
  assert.deepEqual(ids, ["gh:a:5", "gh:a:1", "gh:a:7", "gh:a:2"]);
  const uk = buildFeeds(JOBS, META).files.get("uk.xml");
  assert.deepEqual([...uk.matchAll(/<guid isPermaLink="false">([^<]+)</g)].map((m) => m[1]), ["gh:a:5", "gh:a:1", "gh:a:2"]);
  assert.doesNotMatch(uk, /javascript:/);
  const ukData = buildFeeds(JOBS, META).files.get("uk-data.xml");
  assert.match(ukData, /<category>Visa: Likely<\/category>/);
  assert.match(ukData, /Official sponsor records: UK: Licensed UK sponsor \(register of 24 Dec 2026\)/);
  assert.match(buildFeeds(JOBS, META).files.get("netherlands-backend.xml"), /<title>Backend Engineer at Acme<\/title>/);
});

test("feeds: at most MAX_ITEMS items", () => {
  const many = Array.from({ length: MAX_ITEMS + 30 }, (_, i) => J(`m:${i}`, {}));
  assert.equal((buildFeeds(many, META).files.get("uk.xml").match(/<item>/g) || []).length, MAX_ITEMS);
});

test("feeds: well-formed RSS 2.0 with a self link, dates in RFC 822, text escaped", () => {
  const f = buildFeeds(JOBS, META).files.get("uk-backend.xml");
  assert.match(f, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rss version="2.0" xmlns:atom="http:\/\/www.w3.org\/2005\/Atom">/);
  assert.ok(f.includes(`<atom:link href="${SITE}feeds/uk-backend.xml" rel="self" type="application/rss+xml"/>`));
  assert.match(f, /<pubDate>Sun, 27 Dec 2026 00:00:00 GMT<\/pubDate>/);
  assert.match(f, /<lastBuildDate>Mon, 28 Dec 2026 12:00:00 GMT<\/lastBuildDate>/);
  assert.match(f, /<link>https:\/\/ppohare26.github.io\/visa-job-radar\/#c=UK<\/link>/);
  const de = buildFeeds(JOBS, META).files.get("germany.xml");
  assert.match(de, /<title>Engineer &lt;script&gt;x&lt;\/script&gt; &amp; &quot;friends&quot; at Bad &amp; Co<\/title>/);
  assert.doesNotMatch(de, /<script|\u0001/);
  assert.equal(xml("a\u0000b\u001Fc\uFFFEd"), "abcd");
  // Every tag that opens closes (a light well-formedness check; the W3C validator is run in QA).
  for (const [name, text] of buildFeeds(JOBS, META).files) {
    if (!name.endsWith(".xml")) continue;
    for (const tag of ["rss", "channel", "item", "title", "link", "description", "guid", "pubDate", "category"]) {
      assert.equal((text.match(new RegExp(`<${tag}[ >]`, "g")) || []).length, (text.match(new RegExp(`</${tag}>`, "g")) || []).length, `${name} <${tag}>`);
    }
  }
});

test("feeds: item text says the visa label, evidence, pay and to confirm with the employer", () => {
  const t = itemText(JOBS[4]);
  assert.match(t, /^Visa: Sponsors\. “We sponsor visas\.”/);
  assert.match(t, /Location: London; Amsterdam\./);
  assert.match(t, /Pay: £90,000\./);
  assert.match(t, /Always confirm sponsorship with the employer\.$/);
});

test("feeds page: lists every feed, escapes names, strict CSP, nothing from other sites", () => {
  const page = buildFeeds(JOBS, META).files.get("index.html");
  assert.match(page, /Content-Security-Policy" content="default-src 'self'; script-src 'self'/);
  assert.match(page, /<a href="uk-backend.xml">Backend<\/a> <span class="muted">\(2\)<\/span>/);
  assert.match(page, /nothing about you/);
  assert.doesNotMatch(page, /<script>|https?:\/\/(?!ppohare26)/i);
});

test("feeds are made only from job data: the script never reads a profile, resume or browser storage", () => {
  const src = readFileSync(new URL("../scripts/feeds.mjs", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(src, /localStorage|profile|resume|prefs/i);
});

// ---------- Share links ----------
const PROFILE = { skills: ["Go", "Kafka", "C#", "PostgreSQL"], years: 6, families: ["backend", "data"], manages: false };
const PREFS = { countries: ["UK", "Netherlands", "Europe (any)"], visa: "likely", remoteOnly: true, hideLevels: false, age: 14, fit: "A", q: "payments & fraud" };

test("share link: the filters round-trip exactly", () => {
  const h = shareHash(PREFS, PROFILE);
  assert.ok(h.startsWith("#"));
  assert.deepEqual(readShareHash(h), { prefs: cleanPrefs(PREFS), profile: null });
  assert.deepEqual(readShareHash(shareHash(DEFAULT_PREFS, DEFAULT_PROFILE)).prefs, cleanPrefs(DEFAULT_PREFS));
  assert.deepEqual(readShareHash(shareHash({ ...DEFAULT_PREFS, countries: [] })).prefs.countries, [], "no countries stays no countries");
});

test("share link: skills only when asked, and only names from our own skill list", () => {
  assert.doesNotMatch(shareHash(PREFS, PROFILE, false), /[&#](s|y|k|m)=/);
  const h = shareHash(PREFS, { ...PROFILE, skills: [...PROFILE.skills, "Worked at Secret Corp 2019-2024"] }, true);
  assert.deepEqual(readShareHash(h).profile, PROFILE);
  assert.doesNotMatch(decodeURIComponent(h), /Secret|2019/);
});

test("share link: no resume text can get into a link, whatever the profile holds", () => {
  const resume = readFileSync(new URL("./fixtures/resumes/backend.txt", import.meta.url), "utf8");
  const lines = resume.split("\n").map((l) => l.trim()).filter((l) => l.length > 12);
  const sneaky = { skills: [...lines, "Go"], years: 8, families: ["backend", ...lines], manages: true };
  for (const withProfile of [false, true]) {
    const h = decodeURIComponent(shareHash(DEFAULT_PREFS, sneaky, withProfile).replace(/\+/g, " "));
    for (const l of lines) assert.ok(!h.includes(l), `resume line in link: ${l}`);
  }
  // Every value in the link is a filter, a known skill, a number or a kind of role.
  const h = new URLSearchParams(shareHash(DEFAULT_PREFS, sneaky, true).slice(1));
  assert.deepEqual([...h.keys()].sort(), ["a", "c", "f", "k", "l", "m", "r", "s", "v", "y"]);
  assert.equal(h.get("s"), "Go");
  assert.equal(h.get("k"), "backend");
});

test("share link: hostile or broken links fall back to safe values", () => {
  assert.equal(readShareHash(""), null);
  assert.equal(readShareHash("#top"), null, "an ordinary anchor isn't a shared search");
  assert.equal(readShareHash("#" + "c=x&".repeat(2000)), null, "too long");
  const r = readShareHash("#c=UK|<img src=x onerror=alert(1)>&v=evil&a=999&f=Z&q=" + "x".repeat(500) + "&s=Go|<script>|Kafka&y=-5&k=hacker|backend&m=yes");
  assert.deepEqual(r.prefs.countries, ["UK"], "over-long or odd country names are dropped");
  assert.equal(r.prefs.visa, DEFAULT_PREFS.visa);
  assert.equal(r.prefs.age, DEFAULT_PREFS.age);
  assert.equal(r.prefs.fit, DEFAULT_PREFS.fit);
  assert.equal(r.prefs.q.length, 100);
  assert.deepEqual(r.profile, { skills: ["Go", "Kafka"], years: 0, families: ["backend"], manages: false });
});
