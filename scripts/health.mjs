// Fails (exit 1) when a scan result isn't good enough to publish.
//   node scripts/health.mjs [dataDir] [previousDataDir]
import { readData, healthChecks, passes, report } from "./lib/health.mjs";

const dir = process.argv[2] || "site/data";
const data = readData(dir);
if (!data) { console.log(`✖ ${dir}/jobs.json and meta.json can't be read`); process.exit(1); }
const checks = healthChecks(data, process.argv[3] ? readData(process.argv[3]) : null);
console.log(report(checks));
if (data.meta.failures?.length) console.log(`\nFailed boards:\n  ${data.meta.failures.join("\n  ")}`);
if (data.meta.partial?.length) console.log(`\nPartial boards:\n  ${data.meta.partial.join("\n  ")}`);
process.exit(passes(checks) ? 0 : 1);
