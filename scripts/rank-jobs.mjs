// Ranks Visa Job Radar's live jobs against a resume, on your own computer. Used by the job-search agent
// (.claude/agents/visa-job-finder.md), and usable by hand. It uses the website's own matching, filters and
// pay check, so the results agree with the site.
//
//   node scripts/rank-jobs.mjs --resume resume.docx [options]      (.docx, .txt or .md)
//   some-command | node scripts/rank-jobs.mjs --stdin [options]     (resume text on standard input, e.g. from a PDF)
//
// Options (as on the site):
//   --countries "UK,Netherlands"   default USA
//   --visa any|hide-no|likely|yes  default hide-no (hide jobs that say they won't sponsor)
//   --age 1|3|7|14|30              days since posting, default 7
//   --fit A|B|C|all                lowest fit grade to show, default B
//   --remote                       remote jobs only
//   --levels                       also show internships and manager roles
//   --q "payments"                 search text
//   --years N --families "backend,data" --add-skills "Go,Kafka"   correct the profile read from the resume
//   --top N                        how many jobs to print, default 15 (at most 100)
//   --data DIR|URL                 job data: a folder with jobs.json and meta.json, or the site (default)
//
// Privacy: the resume is read here and never written to disk or sent anywhere. The only network request
// is for the public job list on the site (or the --data URL, which must be the site). Prints JSON.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { profileFromText, rankJobs } from "../site/match.js";
import { cleanPrefs, filterRanked, VISA, recordsText, tidyLocation, DEFAULT_PREFS } from "../site/app-core.js";
import { payChecks } from "../site/pay-check.js";
import { SKILLS, FAMILIES } from "../site/skills.js";

export const SITE = "https://ppohare26.github.io/visa-job-radar/";
const MAX_RESUME_BYTES = 10 * 1024 * 1024;

// ---------- Reading the resume ----------
/** The text of a .docx file (Word), read from its zip without any library. */
export function docxText(buf) {
  // Find the zip's central directory (End Of Central Directory record), then word/document.xml.
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("This doesn't look like a Word (.docx) file.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nameLen);
    if (name === "word/document.xml") {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      const xml = (method === 8 ? inflateRawSync(data, { maxOutputLength: 50 * 1024 * 1024 }) : data).toString("utf8");
      return xml.replace(/<w:tab\/>/g, "\t").replace(/<\/w:p>|<w:br\/>/g, "\n").replace(/<[^>]+>/g, "")
        .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&").trim();
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error("This Word file has no document text.");
}

export function readResume(path) {
  const buf = readFileSync(path);
  if (buf.length > MAX_RESUME_BYTES) throw new Error("The resume file is over 10 MB.");
  if (/\.docx$/i.test(path)) return docxText(buf);
  if (/\.(txt|md|text)$/i.test(path)) return buf.toString("utf8");
  throw new Error("Use a .docx, .txt or .md file, or pass the text with --stdin (for a PDF, read its text first).");
}

// ---------- Options ----------
export function parseArgs(argv) {
  const o = { top: 15, data: SITE };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = () => { const x = argv[++i]; if (x === undefined) throw new Error(`${k} needs a value`); return x; };
    switch (k) {
      case "--resume": o.resume = v(); break;
      case "--stdin": o.stdin = true; break;
      case "--countries": o.countries = v().split(",").map((s) => s.trim()).filter(Boolean); break;
      case "--visa": o.visa = v(); break;
      case "--age": o.age = Number(v()); break;
      case "--fit": o.fit = v(); break;
      case "--remote": o.remoteOnly = true; break;
      case "--levels": o.hideLevels = false; break;
      case "--q": o.q = v(); break;
      case "--years": o.years = Number(v()); break;
      case "--families": o.families = v().split(",").map((s) => s.trim()).filter(Boolean); break;
      case "--add-skills": o.addSkills = v().split(",").map((s) => s.trim()).filter(Boolean); break;
      case "--top": o.top = Math.max(1, Math.min(100, Number(v()) || 15)); break;
      case "--data": o.data = v(); break;
      default: throw new Error(`Unknown option: ${k}`);
    }
  }
  if (!o.resume && !o.stdin) throw new Error("Give the resume: --resume <file> or --stdin.");
  return o;
}

// ---------- Job data ----------
export async function loadData(where) {
  if (/^https?:\/\//.test(where)) {
    if (!where.startsWith(SITE)) throw new Error(`Job data is only read from ${SITE}`);
    const get = async (f) => { const r = await fetch(new URL(`data/${f}`, where.endsWith("/") ? where : `${where}/`)); if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`); return r.json(); };
    return { jobs: await get("jobs.json"), meta: await get("meta.json").catch(() => null) };
  }
  return { jobs: JSON.parse(readFileSync(join(where, "jobs.json"), "utf8")), meta: (() => { try { return JSON.parse(readFileSync(join(where, "meta.json"), "utf8")); } catch { return null; } })() };
}

async function loadRules(where) {
  try {
    if (/^https?:\/\//.test(where)) { const r = await fetch(new URL("visa-rules.json", SITE)); return r.ok ? r.json() : null; }
    return JSON.parse(readFileSync(new URL("../site/visa-rules.json", import.meta.url), "utf8"));
  } catch { return null; }
}

// ---------- Ranking ----------
const SKILL_NAMES = new Map(SKILLS.map(([n]) => [n.toLowerCase(), n]));

/** The profile from the resume text, with the user's corrections. */
export function makeProfile(text, o = {}) {
  const p = profileFromText(text);
  const profile = { skills: p.skills, years: p.years, families: p.families, manages: p.manages };
  if (Number.isFinite(o.years) && o.years >= 0) profile.years = Math.min(50, Math.round(o.years));
  if (o.families?.length) { const f = o.families.filter((x) => x in FAMILIES); if (f.length) profile.families = f; }
  for (const s of o.addSkills || []) { const n = SKILL_NAMES.get(s.toLowerCase()); if (n && !profile.skills.includes(n)) profile.skills.push(n); }
  return { profile, yearsSource: p.yearsSource, unknownSkills: (o.addSkills || []).filter((s) => !SKILL_NAMES.has(s.toLowerCase())) };
}

/** The result printed for the agent: the profile used, the filters, and the top jobs with everything needed to explain them. */
export function rank(text, { jobs, meta }, rules, o = {}, now = new Date()) {
  const { profile, yearsSource, unknownSkills } = makeProfile(text, o);
  const prefs = cleanPrefs({ ...DEFAULT_PREFS, ...Object.fromEntries(Object.entries({ countries: o.countries, visa: o.visa, age: o.age, fit: o.fit, remoteOnly: o.remoteOnly, hideLevels: o.hideLevels, q: o.q }).filter(([, v]) => v !== undefined)) });
  const valid = (Array.isArray(jobs) ? jobs : []).filter((j) => j && typeof j.id === "string" && typeof j.title === "string" && /^https:\/\//.test(j.url || ""));
  const { rows, why } = filterRanked(rankJobs(valid, profile), prefs, { now });
  const today = now.toISOString().slice(0, 10);
  return {
    data: { jobs: valid.length, updated: meta?.generatedAt || null, site: SITE },
    profile: { ...profile, familyNames: profile.families.map((f) => FAMILIES[f]), yearsSource, unknownSkills },
    filters: prefs,
    matches: rows.length,
    removedBy: why,
    jobs: rows.slice(0, o.top ?? 15).map(({ job: j, score: s }) => ({
      title: j.title, company: j.company, url: j.url, location: tidyLocation(j.location), countries: j.countries, remote: !!j.remote,
      posted: j.posted, level: j.level, asksYears: j.yearsMin ?? null,
      fit: { grade: s.grade, total: s.total, parts: s.parts, youHave: s.matched, itAlsoMentions: s.missing },
      visa: { label: (VISA[j.sponsorship] || VISA.unknown).label, meaning: (VISA[j.sponsorship] || VISA.unknown).tip, evidence: j.evidence || null, officialRecords: recordsText(j) || null },
      pay: j.salary || null,
      payVsVisaMinimum: payChecks(j, rules, today).map((c) => ({ country: c.country, scheme: c.scheme, result: c.result, text: c.text, source: c.source, checked: c.checked })),
    })),
  };
}

async function readStdin() {
  const chunks = [];
  let size = 0;
  for await (const c of process.stdin) { size += c.length; if (size > MAX_RESUME_BYTES) throw new Error("The resume text is over 10 MB."); chunks.push(c); }
  return Buffer.concat(chunks).toString("utf8");
}

async function main(argv) {
  try {
    const o = parseArgs(argv);
    const text = o.stdin ? await readStdin() : readResume(o.resume);
    if (text.trim().length < 200) throw new Error("The resume text is very short; check it was read correctly.");
    const data = await loadData(o.data);
    const rules = await loadRules(o.data);
    console.log(JSON.stringify(rank(text, data, rules, o), null, 1));
    return 0;
  } catch (e) {
    console.error(`rank-jobs: ${e.message}`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
