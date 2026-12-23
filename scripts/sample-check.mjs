// Spot-check a scan: picks N random jobs (fixed seed, so a run can be repeated), opens each
// posting's own page, and reports whether it still looks open. It also lists every sampled job's
// visa label with the sentence that decided it, for a person to read and confirm.
//
//   node scripts/sample-check.mjs [dataDir] [N=50] [seed=1]
//
// Open means: the page answers 200, isn't a redirect to a generic careers/search page, and
// doesn't say the job is closed. For Workday the job's JSON is checked (canApply).
import { readFileSync } from "node:fs";

const dir = process.argv[2] || "site/data";
const N = Number(process.argv[3] || 50);
let seed = Number(process.argv[4] || 1);
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

const jobs = JSON.parse(readFileSync(`${dir}/jobs.json`, "utf8"));
const pick = [...jobs].map((j) => [rand(), j]).sort((a, b) => a[0] - b[0]).slice(0, N).map(([, j]) => j);

const CLOSED = /(no longer (accepting|available|open)|job (is )?(closed|expired)|position (has been )?filled|this job (posting )?(has )?(expired|closed)|page (you('re| are) looking for )?(can('|no)t be found|not found)|job not found)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check(j) {
  try {
    if (j.source === "wd") {
      const u = new URL(j.url);
      const [, , site, ...rest] = u.pathname.split("/"); // /en-US/<site>/job/...
      const tenant = u.hostname.split(".")[0];
      const r = await fetch(`https://${u.hostname}/wday/cxs/${tenant}/${site}/${rest.join("/")}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(30000) });
      if (!r.ok) return { open: false, why: `HTTP ${r.status}` };
      const d = await r.json();
      return d.jobPostingInfo?.canApply === false ? { open: false, why: "canApply=false" } : { open: true, why: "canApply" };
    }
    const r = await fetch(j.url, { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 visa-job-radar sample check" }, signal: AbortSignal.timeout(30000) });
    if (!r.ok) return { open: false, why: `HTTP ${r.status}` };
    const html = await r.text();
    if (CLOSED.test(html)) return { open: false, why: `page says: "${html.match(CLOSED)[0]}"` };
    const finalPath = new URL(r.url).pathname;
    if (/\/(jobs|careers|search)\/?$/.test(finalPath) && finalPath !== new URL(j.url).pathname) return { open: false, why: `redirected to ${r.url}` };
    return { open: true, why: "HTTP 200" };
  } catch (e) {
    return { open: null, why: e.message };
  }
}

const rows = [];
for (const j of pick) {
  const r = await check(j);
  rows.push({ j, r });
  await sleep(j.source === "wd" ? 2500 : 400);
}

const openN = rows.filter((x) => x.r.open === true).length;
const closedN = rows.filter((x) => x.r.open === false).length;
const errN = rows.filter((x) => x.r.open === null).length;
console.log(`# Sample check: ${N} random jobs (seed ${process.argv[4] || 1})\n`);
console.log(`Open ${openN} · Closed ${closedN} · Couldn't check ${errN}\n`);
console.log("| # | Open | Visa | Company | Title | Posted | Evidence / reason |\n|---|---|---|---|---|---|---|");
rows.forEach(({ j, r }, i) => {
  const ev = (j.evidence || "").replace(/\|/g, "/").slice(0, 160);
  console.log(`| ${i + 1} | ${r.open === true ? "yes" : r.open === false ? "**NO**" : "?"} | ${j.sponsorship} | ${j.company} | [${j.title.replace(/\|/g, "/")}](${j.url}) | ${j.posted} | ${r.open ? "" : r.why + " "}${ev} |`);
});
// Exit non-zero if any sampled job is closed: the scan must only list open jobs.
process.exit(closedN ? 1 : 0);
