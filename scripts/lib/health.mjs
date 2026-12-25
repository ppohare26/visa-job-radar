// Health rules for a scan result. Used by scripts/health.mjs and scripts/choose-data.mjs.
// Thresholds come from the approved proposal; they can be overridden by environment variables.
import { readFileSync } from "node:fs";

export const LIMITS = {
  minJobs: Number(process.env.MIN_JOBS || 1000),
  maxFailedShare: Number(process.env.MAX_FAILED_SHARE || 0.05),
  maxMinutes: Number(process.env.MAX_MINUTES || 30),
  // A scan with less than this share of the jobs now live is treated as broken (e.g. a source quietly failing).
  minShareOfPrevious: Number(process.env.MIN_SHARE_OF_PREVIOUS || 0.5),
};

/** Reads jobs.json and meta.json from a folder; null if either is missing or not JSON. */
export function readData(dir) {
  try {
    return { jobs: JSON.parse(readFileSync(`${dir}/jobs.json`, "utf8")), meta: JSON.parse(readFileSync(`${dir}/meta.json`, "utf8")) };
  } catch {
    return null;
  }
}

const MAX_MB = Number(process.env.MAX_DATA_MB || 5);
const goodJob = (j) => j && typeof j.id === "string" && j.title && j.company && /^https:\/\//.test(j.url) && Array.isArray(j.countries) && j.countries.length && /^\d{4}-\d{2}-\d{2}$/.test(j.posted);

const goodRecords = (j, meta) => j?.records === undefined || (Array.isArray(j.records) && j.records.length > 0 && j.records.every((r) =>
  r && typeof r.text === "string" && r.text.length > 0 && r.text.length <= 120 && j.countries.includes(r.country)
  && meta?.sponsorLists?.[r.country]?.status === "ok"));

/** The data is well formed (what the website needs), whatever its size. */
export function shapeChecks(data) {
  const { jobs, meta } = data || {};
  const arr = Array.isArray(jobs);
  return [
    ["jobs.json is a list and meta.json has a run time", arr && !!meta && !Number.isNaN(Date.parse(meta.generatedAt)), ""],
    ["jobs.json and meta.json agree", arr && jobs.length === meta?.jobs, arr ? `${jobs.length} vs ${meta?.jobs}` : ""],
    ["every job has an id, title, company, https link, country and date", arr && jobs.every(goodJob), ""],
    ["ids are unique", arr && new Set(jobs.map((j) => j?.id)).size === jobs.length, ""],
    // Sponsor facts (Stage 7.1): short text, for a country the job is in, from a list that was within its age limit.
    ["every sponsor-list fact is well formed and from a list in date", arr && jobs.every((j) => goodRecords(j, meta)), ""],
    [`jobs.json is under ${MAX_MB} MB (visitors download it)`, arr && JSON.stringify(jobs).length <= MAX_MB * 1e6, arr ? `${(JSON.stringify(jobs).length / 1e6).toFixed(2)} MB` : ""],
  ];
}

/** Every rule a fresh scan must pass to be published. `previous` is the data live now, if any. */
export function healthChecks(data, previous = null, limits = LIMITS) {
  const { jobs = [], meta = {} } = data || {};
  const n = Array.isArray(jobs) ? jobs.length : 0;
  const checks = [
    [`at least ${limits.minJobs} jobs`, n >= limits.minJobs, `${n}`],
    [`no more than ${limits.maxFailedShare * 100}% of boards failed`, meta.failedShare <= limits.maxFailedShare, `${meta.boardsFailed}/${meta.boards}`],
    [`finished within ${limits.maxMinutes} minutes`, meta.seconds <= limits.maxMinutes * 60, `${(meta.seconds / 60).toFixed(1)} min`],
    ...shapeChecks(data),
  ];
  const before = Array.isArray(previous?.jobs) ? previous.jobs.length : 0;
  if (before) checks.push([`at least ${limits.minShareOfPrevious * 100}% of the ${before} jobs now live`, n >= before * limits.minShareOfPrevious, `${n}`]);
  return checks.map(([name, ok, detail]) => ({ name, ok: !!ok, detail }));
}

export const passes = (checks) => checks.every((c) => c.ok);
export const report = (checks) => checks.map((c) => `${c.ok ? "✔" : "✖"} ${c.name}${c.detail ? ` (${c.detail})` : ""}`).join("\n");
