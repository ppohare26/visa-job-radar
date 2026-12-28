// The website's logic that doesn't touch the page: saved state, filters, the application tracker,
// CSV and the "Copy for an AI chat" text. Kept separate so it can be tested in Node.
// Nothing here sends data anywhere. The resume text itself is never stored, only the profile
// (skills, years, kinds of role) that the visitor can see and edit.

import { FAMILIES, SKILLS } from "./skills.js";

export const STATUSES = ["Saved", "Applied", "Interviewing", "Offer", "Rejected", "Not interested"];
export const VISA = {
  yes: { label: "Sponsors", tip: "The posting mentions visa sponsorship or relocation support." },
  likely: { label: "Likely", tip: "The posting doesn't say, but the company is on the official sponsor list of a country the job is in. That's a fact about the company, not a promise for this job." },
  unknown: { label: "Check", tip: "The posting doesn't mention sponsorship. Ask the recruiter." },
  no: { label: "No", tip: "The posting says it won't sponsor visas." },
};
export const VISA_FILTERS = {
  any: { label: "All jobs", allow: ["yes", "likely", "unknown", "no"] },
  "hide-no": { label: "Hide won't sponsor", allow: ["yes", "likely", "unknown"] },
  likely: { label: "Sponsors or likely", allow: ["yes", "likely"] },
  yes: { label: "Says it sponsors", allow: ["yes"] },
};
export const FIT_FILTERS = { A: ["A"], B: ["A", "B"], C: ["A", "B", "C"], all: ["A", "B", "C", "–"] };
export const AGES = [1, 3, 7, 14, 30];
// Countries in the order they're offered; others found in the data follow, by number of jobs.
export const COUNTRY_ORDER = ["USA", "Canada", "UK", "Ireland", "Germany", "Netherlands", "France", "Spain", "Portugal", "Poland",
  "Sweden", "Denmark", "Finland", "Norway", "Switzerland", "Austria", "Belgium", "Italy", "Czechia", "Estonia", "Lithuania",
  "Romania", "Greece", "Europe (any)"];

export const DEFAULT_PROFILE = { skills: [], years: 0, families: ["backend"], manages: false };
export const DEFAULT_PREFS = { countries: ["USA"], visa: "hide-no", remoteOnly: false, hideLevels: true, age: 7, fit: "B", q: "" };

// ---------- Saved state ----------
// Everything lives under one localStorage key. Anything malformed falls back to the default,
// so a bad value can never break the page.
export const STORE_KEY = "vjr.v1";
const isStr = (x) => typeof x === "string";
const strList = (x) => (Array.isArray(x) ? x.filter(isStr) : []);

export function cleanProfile(p) {
  if (!p || typeof p !== "object") return { ...DEFAULT_PROFILE };
  const families = [...new Set(strList(p.families).filter((f) => f in FAMILIES))];
  const years = Number(p.years);
  return {
    skills: [...new Set(strList(p.skills))],
    years: Number.isFinite(years) ? Math.max(0, Math.min(50, Math.round(years))) : 0,
    families: families.length ? families : [...DEFAULT_PROFILE.families],
    manages: p.manages === true,
  };
}

export function cleanPrefs(p) {
  if (!p || typeof p !== "object") return { ...DEFAULT_PREFS, countries: [...DEFAULT_PREFS.countries] };
  return {
    countries: Array.isArray(p.countries) ? [...new Set(strList(p.countries))] : [...DEFAULT_PREFS.countries],
    visa: p.visa in VISA_FILTERS ? p.visa : DEFAULT_PREFS.visa,
    remoteOnly: p.remoteOnly === true,
    hideLevels: p.hideLevels !== false,
    age: AGES.includes(Number(p.age)) ? Number(p.age) : DEFAULT_PREFS.age,
    fit: p.fit in FIT_FILTERS ? p.fit : DEFAULT_PREFS.fit,
    q: isStr(p.q) ? p.q.slice(0, 100) : "",
  };
}

// A tracked job keeps a copy of the posting, so it stays in "My applications" after the posting closes.
const SNAPSHOT = ["id", "title", "company", "url", "location", "countries", "remote", "posted", "family", "level", "yearsMin", "skills", "salary", "sponsorship", "evidence", "records"];

/** The official sponsor-list facts of a job as one line: "USA: 61 H-1B approvals in FY2023 (USCIS); Canada: …". */
export const recordsText = (j) => (Array.isArray(j?.records) ? j.records : []).map((r) => `${r.country}: ${r.text}`).join("; ");

// How each official list is named on the page, with its date (from meta.json).
const LIST_NAMES = { UK: "UK register of licensed sponsors", USA: "USCIS H-1B employer data", Canada: "Canada positive LMIA employers", Netherlands: "Netherlands IND recognised sponsors" };
/** The official lists used for today's labels: [{ country, text }] for those in date, in a fixed order. */
export function listsUsed(meta) {
  const s = meta?.sponsorLists || {};
  return Object.keys(LIST_NAMES).filter((c) => s[c]?.status === "ok" && s[c].period)
    .map((c) => ({ country: c, text: `${LIST_NAMES[c]} (${s[c].period})` }));
}
export const snapshot = (job) => Object.fromEntries(SNAPSHOT.filter((k) => k in job).map((k) => [k, job[k]]));

export function cleanApps(a) {
  const out = {};
  if (!a || typeof a !== "object") return out;
  for (const [id, v] of Object.entries(a)) {
    if (!v || !STATUSES.includes(v.status) || !v.job || !isStr(v.job.title) || !isStr(v.job.url)) continue;
    if (!/^https:\/\//.test(v.job.url)) continue;
    out[id] = { status: v.status, updated: isStr(v.updated) ? v.updated : "", note: isStr(v.note) ? v.note.slice(0, 500) : "", job: { ...v.job, id, skills: strList(v.job.skills), countries: strList(v.job.countries) } };
  }
  return out;
}

export function loadState(storage) {
  let raw = {};
  try { raw = JSON.parse(storage?.getItem(STORE_KEY) || "{}") || {}; } catch { raw = {}; }
  return {
    profile: cleanProfile(raw.profile),
    hasProfile: raw.hasProfile === true,
    prefs: cleanPrefs(raw.prefs),
    apps: cleanApps(raw.apps),
    hidden: strList(raw.hidden),
    theme: ["light", "dark"].includes(raw.theme) ? raw.theme : "auto",
  };
}

export function saveState(storage, s) {
  try {
    storage?.setItem(STORE_KEY, JSON.stringify({ profile: s.profile, hasProfile: s.hasProfile, prefs: s.prefs, apps: s.apps, hidden: [...s.hidden], theme: s.theme }));
    return true;
  } catch {
    return false; // storage full or blocked (private mode): the page still works, it just won't remember
  }
}

/** Location text with repeated places removed ("Remote - US; Remote - US" → "Remote - US"). */
export const tidyLocation = (loc) => [...new Set(String(loc || "").split(/\s*;\s*/).filter(Boolean))].join("; ");

// ---------- Dates ----------
export function daysAgo(isoDate, now = new Date()) {
  const t = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(t)) return Infinity;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.round((today - t) / 864e5));
}
export function postedLabel(isoDate, now = new Date()) {
  const d = daysAgo(isoDate, now);
  return d === Infinity ? "–" : d === 0 ? "Today" : d === 1 ? "Yesterday" : `${d} days ago`;
}

// ---------- Filters ----------
/** Countries in the data with job counts, in a stable order. */
export function countryCounts(jobs) {
  const n = {};
  for (const j of jobs) for (const c of j.countries || []) n[c] = (n[c] || 0) + 1;
  const known = COUNTRY_ORDER.filter((c) => n[c]);
  const other = Object.keys(n).filter((c) => !COUNTRY_ORDER.includes(c)).sort((a, b) => n[b] - n[a]);
  return [...known, ...other].map((c) => ({ country: c, count: n[c] }));
}

/**
 * Applies the visitor's choices to ranked jobs ({ job, score } from rankJobs) and returns the ones to show,
 * keeping the rank order. `why` counts what each filter removed, for the empty-state hint.
 */
export function filterRanked(ranked, prefs, { hidden = new Set(), now = new Date() } = {}) {
  const countries = new Set(prefs.countries);
  const visa = new Set(VISA_FILTERS[prefs.visa]?.allow || VISA_FILTERS["hide-no"].allow);
  const fit = new Set(FIT_FILTERS[prefs.fit] || FIT_FILTERS.B);
  const q = String(prefs.q || "").trim().toLowerCase();
  const why = { hidden: 0, country: 0, visa: 0, remote: 0, level: 0, age: 0, search: 0, fit: 0 };
  const rows = [];
  for (const r of ranked) {
    const j = r.job;
    if (hidden.has(j.id)) { why.hidden++; continue; }
    if (!(j.countries || []).some((c) => countries.has(c))) { why.country++; continue; }
    if (!visa.has(j.sponsorship)) { why.visa++; continue; }
    if (prefs.remoteOnly && !j.remote) { why.remote++; continue; }
    if (prefs.hideLevels && (j.level === "intern" || j.level === "manager")) { why.level++; continue; }
    if (daysAgo(j.posted, now) > prefs.age) { why.age++; continue; }
    if (q && !`${j.title} ${j.company} ${j.location} ${(j.skills || []).join(" ")}`.toLowerCase().includes(q)) { why.search++; continue; }
    if (!fit.has(r.score.grade)) { why.fit++; continue; }
    rows.push(r);
  }
  return { rows, why };
}

/** The filter that removed the most jobs, as advice for an empty list. */
export function emptyHint(why) {
  const tips = {
    fit: "Try showing lower fits (C or everything), or add skills to your profile.",
    age: "Try a longer time window.",
    country: "Try adding more countries.",
    visa: "Try a less strict visa filter.",
    remote: "Try turning off Remote only.",
    level: "Try showing internships and manager roles.",
    search: "Try a different search, or clear it.",
    hidden: "You've hidden the jobs that would show. Use Unhide to bring them back.",
  };
  const top = Object.entries(why).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1])[0];
  return top ? tips[top[0]] : "There are no jobs in today's list yet.";
}

// ---------- Tracker ----------
export function setStatus(apps, job, status, now = new Date()) {
  const next = { ...apps };
  if (!STATUSES.includes(status)) delete next[job.id];
  else next[job.id] = { status, updated: now.toISOString(), note: apps[job.id]?.note || "", job: snapshot(job) };
  return next;
}

/** Tracked jobs, most recently changed first, using today's copy of the posting when it's still listed. */
export function trackedRows(apps, liveById, scoreOf) {
  return Object.entries(apps)
    .map(([id, a]) => {
      const live = liveById.get(id);
      const job = live || a.job;
      return { job, score: scoreOf(job), closed: !live, app: a };
    })
    .sort((x, y) => y.app.updated.localeCompare(x.app.updated));
}

// ---------- Export ----------
// A leading = + - @ makes spreadsheet apps run the cell as a formula; prefix those with '.
const cell = (v) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export function toCSV(rows, apps) {
  const head = ["Fit", "Score", "Title", "Company", "Location", "Countries", "Remote", "Posted", "Visa", "Visa evidence", "Official sponsor records", "Salary", "Your matching skills", "Skills you don't list", "Application", "Updated", "Link"];
  const lines = [head.map(cell).join(",")];
  for (const { job: j, score: s, closed } of rows) {
    const a = apps[j.id];
    lines.push([s.grade, s.total, j.title, j.company, j.location, (j.countries || []).join("; "), j.remote ? "Yes" : "No", j.posted,
      VISA[j.sponsorship]?.label || "", j.evidence || "", recordsText(j), j.salary || "", s.matched.join("; "), s.missing.join("; "),
      a ? a.status + (closed ? " (no longer listed)" : "") : "", a ? a.updated.slice(0, 10) : "", j.url].map(cell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n") + "\r\n"; // BOM so Excel reads accents correctly
}

export function aiPrompt(profile, prefs, rows, limit = 25) {
  const top = rows.slice(0, limit);
  const fams = profile.families.map((f) => FAMILIES[f] || f).join(", ");
  const where = prefs.countries.length ? ` in ${prefs.countries.join(", ")}` : "";
  const list = top.map(({ job: j, score: s }, i) =>
    `${i + 1}. ${j.title} at ${j.company} (${j.location}). Posted ${j.posted}. Visa: ${VISA[j.sponsorship]?.label || "?"}${j.evidence ? ` ("${j.evidence}")` : ""}${recordsText(j) ? `. Official records: ${recordsText(j)}` : ""}. Fit ${s.grade} (${s.total}/100). Skills the posting mentions: ${(j.skills || []).join(", ") || "none listed"}. ${j.url}`).join("\n");
  return `I'm looking for a tech job${where} and need visa sponsorship.
My profile: ${profile.years} years of experience. Kinds of role: ${fams}. Skills: ${profile.skills.join(", ") || "none listed"}.

Below are ${top.length} recently posted jobs from company career sites, ranked by a simple keyword match. For each one, tell me whether it's worth applying, what from my background to emphasise, and what to check about visa sponsorship. Then pick my top 5 and explain why.

${list}`;
}

// ---------- Share links (Stage 7.4) ----------
// A search is shared as the part of the link after "#", which browsers never send to the server.
// It holds the filters; the profile only if the visitor ticks the box, and then only the skill names from
// our own list, the years and the kinds of role. Never the resume text, notes or tracked jobs.
//   #c=UK,Netherlands&v=likely&a=7&f=B&r=0&l=1&q=payments[&s=Go,Kafka&y=6&k=backend,data&m=0]
const SKILL_NAMES = new Set(SKILLS.map(([n]) => n));
const SEP = "|"; // no skill name or country contains it (C# and others have no "|")
const MAX_LIST = 40;

export function shareHash(prefs, profile, withProfile = false) {
  const p = cleanPrefs(prefs);
  const h = new URLSearchParams();
  h.set("c", p.countries.slice(0, MAX_LIST).join(SEP));
  h.set("v", p.visa);
  h.set("a", String(p.age));
  h.set("f", p.fit);
  h.set("r", p.remoteOnly ? "1" : "0");
  h.set("l", p.hideLevels ? "1" : "0");
  if (p.q.trim()) h.set("q", p.q.trim());
  if (withProfile && profile) {
    const pr = cleanProfile(profile);
    h.set("s", pr.skills.filter((x) => SKILL_NAMES.has(x)).slice(0, MAX_LIST * 2).join(SEP));
    h.set("y", String(pr.years));
    h.set("k", pr.families.join(SEP));
    h.set("m", pr.manages ? "1" : "0");
  }
  return `#${h.toString()}`;
}

/**
 * Reads a shared link's "#…". @returns {{ prefs, profile|null }} or null when it isn't a shared search.
 * Everything is checked: unknown values fall back to the defaults, unknown skills are dropped.
 */
export function readShareHash(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw || raw.length > 4000) return null;
  let h;
  try { h = new URLSearchParams(raw); } catch { return null; }
  if (!h.has("c") && !h.has("v") && !h.has("f")) return null;
  const list = (k) => (h.get(k) || "").split(SEP).map((x) => x.trim()).filter(Boolean).slice(0, MAX_LIST * 2);
  const prefs = cleanPrefs({
    countries: h.has("c") ? list("c").filter((c) => /^[\p{L} ().'-]{2,40}$/u.test(c)).slice(0, MAX_LIST) : undefined,
    visa: h.get("v") ?? undefined,
    age: h.get("a") ?? undefined,
    fit: h.get("f") ?? undefined,
    remoteOnly: h.get("r") === "1",
    hideLevels: h.get("l") !== "0",
    q: h.get("q") || "",
  });
  if (!h.has("s")) return { prefs, profile: null };
  const profile = cleanProfile({
    skills: list("s").filter((x) => SKILL_NAMES.has(x)),
    years: Number(h.get("y")),
    families: list("k"),
    manages: h.get("m") === "1",
  });
  return { prefs, profile };
}
