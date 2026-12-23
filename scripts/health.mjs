// Fails (exit 1) when a scan result isn't good enough to publish.
//   node scripts/health.mjs [dataDir]
// Thresholds come from the approved proposal (Stage 2 "done when").
import { readFileSync } from "node:fs";

const dir = process.argv[2] || "site/data";
const MIN_JOBS = Number(process.env.MIN_JOBS || 1000);
const MAX_FAILED_SHARE = Number(process.env.MAX_FAILED_SHARE || 0.05);
const MAX_MINUTES = Number(process.env.MAX_MINUTES || 30);

const meta = JSON.parse(readFileSync(`${dir}/meta.json`, "utf8"));
const jobs = JSON.parse(readFileSync(`${dir}/jobs.json`, "utf8"));

const checks = [
  [`at least ${MIN_JOBS} jobs`, jobs.length >= MIN_JOBS, `${jobs.length}`],
  [`jobs.json and meta.json agree`, jobs.length === meta.jobs, `${jobs.length} vs ${meta.jobs}`],
  [`no more than ${MAX_FAILED_SHARE * 100}% of boards failed`, meta.failedShare <= MAX_FAILED_SHARE, `${meta.boardsFailed}/${meta.boards}`],
  [`finished within ${MAX_MINUTES} minutes`, meta.seconds <= MAX_MINUTES * 60, `${(meta.seconds / 60).toFixed(1)} min`],
  [`every job has a title, company, https link, country and date`, jobs.every((j) => j.title && j.company && /^https:\/\//.test(j.url) && j.countries.length && /^\d{4}-\d{2}-\d{2}$/.test(j.posted)), ""],
  [`ids are unique`, new Set(jobs.map((j) => j.id)).size === jobs.length, ""],
];
let bad = 0;
for (const [name, ok, detail] of checks) {
  console.log(`${ok ? "✔" : "✖"} ${name}${detail ? ` (${detail})` : ""}`);
  if (!ok) bad++;
}
if (meta.failures?.length) console.log(`\nFailed boards:\n  ${meta.failures.join("\n  ")}`);
if (meta.partial?.length) console.log(`\nPartial boards:\n  ${meta.partial.join("\n  ")}`);
process.exit(bad ? 1 : 0);
