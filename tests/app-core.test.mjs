import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STORE_KEY, DEFAULT_PREFS, loadState, saveState, cleanApps, daysAgo, postedLabel, countryCounts,
  filterRanked, emptyHint, tidyLocation, setStatus, trackedRows, toCSV, aiPrompt, snapshot, recordsText, listsUsed,
} from "../site/app-core.js";
import { rankJobs } from "../site/match.js";

const NOW = new Date("2026-12-22T15:00:00Z");
const job = (o) => ({
  id: "gh:acme:1", title: "Backend Engineer", company: "Acme", url: "https://acme.example/jobs/1", location: "Austin, TX",
  countries: ["USA"], remote: false, posted: "2026-12-21", family: "backend", level: "mid", yearsMin: 3,
  skills: ["Python", "Django", "MySQL", "Docker"], salary: null, sponsorship: "unknown", evidence: "", ...o,
});
const memory = () => {
  const m = new Map();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m };
};
const profile = { skills: ["Python", "Django", "MySQL", "Docker", "Redis"], years: 6, families: ["backend"], manages: false };

test("saved state: round-trips, and anything malformed falls back to defaults", () => {
  const s = memory();
  const fresh = loadState(s);
  assert.deepEqual(fresh.prefs, DEFAULT_PREFS);
  assert.equal(fresh.hasProfile, false);
  assert.equal(fresh.theme, "auto");

  const apps = setStatus({}, job(), "Applied", NOW);
  assert.ok(saveState(s, { ...fresh, profile, hasProfile: true, apps, hidden: new Set(["x"]), theme: "dark", prefs: { ...fresh.prefs, countries: ["UK"], age: 14 } }));
  const back = loadState(s);
  assert.deepEqual(back.profile, profile);
  assert.equal(back.apps["gh:acme:1"].status, "Applied");
  assert.deepEqual(back.hidden, ["x"]);
  assert.equal(back.theme, "dark");
  assert.deepEqual(back.prefs.countries, ["UK"]);
  assert.equal(back.prefs.age, 14);

  s.setItem(STORE_KEY, "{not json");
  assert.deepEqual(loadState(s).prefs, DEFAULT_PREFS);
  s.setItem(STORE_KEY, JSON.stringify({ prefs: { age: 9999, visa: "bogus", fit: "Z", countries: "USA" }, profile: { years: "lots", families: ["nope"], skills: [1, "Go"] }, theme: "pink" }));
  const bad = loadState(s);
  assert.equal(bad.prefs.age, 7);
  assert.equal(bad.prefs.visa, "hide-no");
  assert.equal(bad.prefs.fit, "B");
  assert.deepEqual(bad.prefs.countries, ["USA"]);
  assert.equal(bad.profile.years, 0);
  assert.deepEqual(bad.profile.families, ["backend"]);
  assert.deepEqual(bad.profile.skills, ["Go"]);
  assert.equal(bad.theme, "auto");
  // A storage that throws (private mode, full) doesn't break anything.
  assert.equal(saveState({ setItem() { throw new Error("full"); } }, fresh), false);
  assert.deepEqual(loadState({ getItem() { throw new Error("blocked"); } }).prefs, DEFAULT_PREFS);
});

test("saved applications: unknown statuses and non-https links are dropped", () => {
  const ok = { status: "Saved", updated: "2026-12-01T00:00:00Z", job: { title: "A", url: "https://x.example" } };
  const out = cleanApps({ a: ok, b: { ...ok, status: "Hacked" }, c: { ...ok, job: { title: "C", url: "javascript:alert(1)" } }, d: null });
  assert.deepEqual(Object.keys(out), ["a"]);
  assert.equal(out.a.job.id, "a");
});

test("dates: days ago and labels by calendar day (UTC)", () => {
  assert.equal(daysAgo("2026-12-22", NOW), 0);
  assert.equal(daysAgo("2026-12-21", NOW), 1);
  assert.equal(daysAgo("2026-12-15", NOW), 7);
  assert.equal(daysAgo("bogus", NOW), Infinity);
  assert.equal(postedLabel("2026-12-22", NOW), "Today");
  assert.equal(postedLabel("2026-12-21", NOW), "Yesterday");
  assert.equal(postedLabel("2026-12-19", NOW), "3 days ago");
});

test("countries: known ones first in a fixed order, then others by count", () => {
  const jobs = [job({ countries: ["UK"] }), job({ countries: ["USA", "Canada"] }), job({ countries: ["Atlantis"] }), job({ countries: ["USA"] })];
  assert.deepEqual(countryCounts(jobs), [
    { country: "USA", count: 2 }, { country: "Canada", count: 1 }, { country: "UK", count: 1 }, { country: "Atlantis", count: 1 },
  ]);
});

test("filters: each choice removes what it should, and the order of ranks is kept", () => {
  const jobs = [
    job({ id: "a" }),
    job({ id: "b", countries: ["Germany"] }),
    job({ id: "c", sponsorship: "no" }),
    job({ id: "d", level: "intern" }),
    job({ id: "e", posted: "2026-11-01" }),
    job({ id: "f", title: "iOS Engineer", family: "mobile", skills: ["Swift", "iOS"] }),
    job({ id: "g", remote: true, sponsorship: "yes" }),
    job({ id: "h", company: "Zebra" }),
  ];
  const ranked = rankJobs(jobs, profile);
  const prefs = { ...DEFAULT_PREFS };
  const run = (p, opts) => filterRanked(ranked, { ...prefs, ...p }, { now: NOW, ...opts });

  const base = run({});
  assert.deepEqual(base.rows.map((r) => r.job.id).sort(), ["a", "g", "h"]);
  assert.deepEqual(base.why, { hidden: 0, country: 1, visa: 1, remote: 0, level: 1, age: 1, search: 0, fit: 1 });
  assert.deepEqual(run({ countries: ["USA", "Germany"] }).rows.map((r) => r.job.id).sort(), ["a", "b", "g", "h"]);
  assert.deepEqual(run({ visa: "any" }).rows.map((r) => r.job.id).sort(), ["a", "c", "g", "h"]);
  assert.deepEqual(run({ visa: "yes" }).rows.map((r) => r.job.id), ["g"]);
  assert.deepEqual(run({ remoteOnly: true }).rows.map((r) => r.job.id), ["g"]);
  assert.deepEqual(run({ hideLevels: false }).rows.map((r) => r.job.id).sort(), ["a", "d", "g", "h"]);
  assert.deepEqual(run({ age: 30 }).rows.map((r) => r.job.id).sort(), ["a", "g", "h"], "Nov 1 is 51 days ago");
  assert.deepEqual(run({ q: "zeb" }).rows.map((r) => r.job.id), ["h"]);
  assert.deepEqual(run({ q: "DJANGO" }).rows.length, 3, "search covers skills, any case");
  assert.ok(run({ fit: "all" }).rows.some((r) => r.job.id === "f"));
  assert.deepEqual(run({}, { hidden: new Set(["a"]) }).rows.map((r) => r.job.id).sort(), ["g", "h"]);
  const order = run({ fit: "all", visa: "any", hideLevels: false, age: 30, countries: ["USA", "Germany"] }).rows.map((r) => r.job.id);
  assert.deepEqual(order, ranked.map((r) => r.job.id).filter((id) => order.includes(id)), "rank order kept");
});

test("empty list: the hint names the filter that removed the most", () => {
  assert.match(emptyHint({ fit: 9, age: 2, country: 0 }), /lower fits/);
  assert.match(emptyHint({ fit: 0, age: 0, country: 4 }), /more countries/);
  assert.match(emptyHint({}), /no jobs/);
});

test("tracker: set, change and clear a status; closed postings stay with their copy", () => {
  let apps = setStatus({}, job({ id: "a" }), "Saved", new Date("2026-12-20T10:00:00Z"));
  apps = setStatus(apps, job({ id: "b", title: "Data Engineer" }), "Applied", new Date("2026-12-21T10:00:00Z"));
  apps = setStatus(apps, job({ id: "a" }), "Interviewing", new Date("2026-12-22T10:00:00Z"));
  assert.equal(apps.a.status, "Interviewing");
  assert.deepEqual(Object.keys(apps.a.job).sort(), Object.keys(snapshot(job())).sort());

  const live = new Map([["a", job({ id: "a", title: "Backend Engineer II" })]]);
  const rows = trackedRows(apps, live, () => ({ grade: "B", total: 60, matched: [], missing: [] }));
  assert.deepEqual(rows.map((r) => [r.job.id, r.closed]), [["a", false], ["b", true]], "most recent first; b no longer listed");
  assert.equal(rows[0].job.title, "Backend Engineer II", "uses today's copy when still listed");
  assert.equal(rows[1].job.title, "Data Engineer", "keeps the saved copy when closed");

  apps = setStatus(apps, job({ id: "b" }), "");
  assert.deepEqual(Object.keys(apps), ["a"]);
});

test("CSV: quoted, formula-safe, readable by Excel", () => {
  const j = job({ title: 'Engineer, "Platform"', company: "=HYPERLINK(\"x\")", evidence: "We sponsor visas." , sponsorship: "yes" });
  const ranked = rankJobs([j], profile);
  const apps = setStatus({}, j, "Applied", NOW);
  const csv = toCSV(ranked, apps);
  assert.ok(csv.startsWith("\uFEFF\"Fit\","));
  const line = csv.split("\r\n")[1];
  assert.match(line, /"Engineer, ""Platform"""/);
  assert.match(line, /"'=HYPERLINK\(""x""\)"/, "formula is neutralised");
  assert.match(line, /"Sponsors","We sponsor visas\."/);
  assert.match(line, /"Applied","2026-12-22","https:\/\/acme\.example\/jobs\/1"$/);
  assert.equal(csv.trimEnd().split("\r\n").length, 2);
});

test("AI prompt: profile, choices and top jobs; no resume text", () => {
  const ranked = rankJobs([job({ id: "a", sponsorship: "yes", evidence: "Visa sponsorship available." }), job({ id: "b" })], profile);
  const text = aiPrompt(profile, { ...DEFAULT_PREFS, countries: ["USA", "Canada"] }, ranked, 1);
  assert.match(text, /in USA, Canada/);
  assert.match(text, /6 years of experience/);
  assert.match(text, /Skills: Python, Django, MySQL, Docker, Redis/);
  assert.match(text, /^1\. Backend Engineer at Acme/m);
  assert.match(text, /Visa: Sponsors \("Visa sponsorship available\."\)/);
  assert.doesNotMatch(text, /^2\./m, "respects the limit");
});

test("official sponsor records: in the CSV, the AI text and tracked copies; lists named with their dates", () => {
  const records = [{ country: "USA", text: "61 H-1B approvals in FY2023 (USCIS)" }, { country: "Canada", text: "Positive LMIA in 2026 Q2 (ESDC)" }];
  const j = job({ sponsorship: "likely", records, countries: ["USA", "Canada"] });
  assert.equal(recordsText(j), "USA: 61 H-1B approvals in FY2023 (USCIS); Canada: Positive LMIA in 2026 Q2 (ESDC)");
  assert.equal(recordsText(job()), "");
  assert.equal(recordsText({ records: "not a list" }), "", "odd data is ignored");
  const csv = toCSV(rankJobs([j], profile), {});
  assert.match(csv.split("\r\n")[0], /"Visa evidence","Official sponsor records","Salary"/);
  assert.match(csv.split("\r\n")[1], /"Likely","","USA: 61 H-1B approvals in FY2023 \(USCIS\); Canada: Positive LMIA in 2026 Q2 \(ESDC\)"/);
  assert.match(aiPrompt(profile, DEFAULT_PREFS, rankJobs([j], profile)), /Visa: Likely\. Official records: USA: 61 H-1B/);
  assert.deepEqual(snapshot(j).records, records, "a tracked job keeps its records after it closes");
  assert.deepEqual(listsUsed({ sponsorLists: {
    Netherlands: { status: "ok", period: "1 Dec 2026" }, UK: { status: "ok", period: "24 Dec 2026" },
    USA: { status: "ok", period: "FY2023" }, Canada: { status: "stale", period: "2025 Q1" },
  } }).map((l) => l.text), [
    "UK register of licensed sponsors (24 Dec 2026)", "USCIS H-1B employer data (FY2023)", "Netherlands IND recognised sponsors (1 Dec 2026)",
  ], "stale lists aren't named; fixed order");
  assert.deepEqual(listsUsed(null), []);
});

test("locations: repeated places are shown once", () => {
  assert.equal(tidyLocation("Remote - United States; Remote - United States"), "Remote - United States");
  assert.equal(tidyLocation("London, UK; Berlin;London, UK"), "London, UK; Berlin");
  assert.equal(tidyLocation(""), "");
});
