// Decides which job data the site publishes, and copies it into the site.
//   node scripts/choose-data.mjs <freshDir> <previousDir> <outDir> [--fresh-only]
//
// - "fresh":    today's scan passes every health rule (scripts/lib/health.mjs). Publish it.
// - "previous": today's scan failed, but the data live now is well formed. Republishing it keeps the site
//               as it was (used when site code changes on a day the scan is broken).
// - "none":     neither is usable. Exit 1, publish nothing.
// With --fresh-only or FRESH_ONLY=true (pull requests, scheduled runs), anything but "fresh" exits 1.
// Writes `choice=…` to $GITHUB_OUTPUT and a summary to $GITHUB_STEP_SUMMARY when run in Actions.
import { appendFileSync, copyFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { readData, healthChecks, shapeChecks, passes, report } from "./lib/health.mjs";

export function choose(fresh, previous) {
  const freshChecks = fresh ? healthChecks(fresh, previous) : [{ name: "today's scan wrote jobs.json and meta.json", ok: false, detail: "" }];
  if (passes(freshChecks)) return { choice: "fresh", freshChecks };
  const prevChecks = previous ? shapeChecks(previous).map(([name, ok, detail]) => ({ name, ok: !!ok, detail })) : [];
  if (previous && passes(prevChecks)) return { choice: "previous", freshChecks, prevChecks };
  return { choice: "none", freshChecks, prevChecks };
}

function main([freshDir, prevDir, outDir, flag]) {
  const fresh = readData(freshDir);
  const previous = readData(prevDir);
  const { choice, freshChecks, prevChecks } = choose(fresh, previous);
  const freshOnly = flag === "--fresh-only" || process.env.FRESH_ONLY === "true";
  const lines = [
    `Today's scan: ${fresh ? `${fresh.jobs?.length} jobs` : "no data"}. Live now: ${previous ? `${previous.jobs?.length} jobs from ${previous.meta?.generatedAt}` : "none"}.`,
    "", report(freshChecks), "",
    choice === "fresh" ? "Publishing today's scan."
      : choice === "previous" ? (freshOnly ? "Today's scan failed the health check. Not publishing." : `Today's scan failed the health check. Keeping the data live now (${previous.meta.generatedAt}).`)
      : "No usable data. Not publishing.",
  ];
  console.log(lines.join("\n"));
  if (prevChecks?.length && choice !== "fresh") console.log(`\nData live now:\n${report(prevChecks)}`);
  const publish = choice === "fresh" || (choice === "previous" && !freshOnly);
  if (publish) {
    const src = choice === "fresh" ? freshDir : prevDir;
    mkdirSync(outDir, { recursive: true });
    for (const f of ["jobs.json", "meta.json"]) copyFileSync(`${src}/${f}`, `${outDir}/${f}`);
  }
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `choice=${choice}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Job data\n\n\`\`\`\n${lines.join("\n")}\n\`\`\`\n`);
  if (choice === "previous" && !freshOnly) console.log("::warning::Today's scan failed the health check; the site keeps the data live now.");
  return publish ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) process.exit(main(process.argv.slice(2)));
