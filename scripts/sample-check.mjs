// Spot-check a scan: picks N random jobs (fixed seed, so a run can be repeated), opens each
// posting's own page, and reports whether it still looks open. It also lists every sampled job's
// visa label with the sentence that decided it, for a person to read and confirm.
//
//   node scripts/sample-check.mjs [dataDir] [N=50] [seed=1]
//
// Open is decided by the job board's own API, which is authoritative:
//   Greenhouse: GET /v1/boards/<board>/jobs/<id> answers 200 (404 when closed)
//   Lever:      GET /v0/postings/<board>/<id> answers 200 (404 when closed)
//   Ashby:      the posting is still in the board's list
//   SmartRecruiters: GET /v1/companies/<board>/postings/<id> answers 200 (404 when closed)
//   Recruitee:  the posting is still in the board's offers list
//   Personio:   the posting is still in the board's XML feed
//   Workday:    the job's JSON says canApply
// The posting's public page is also fetched and reported. Some company sites answer 403 to
// scripts (bot protection), so the page alone can't decide.
import { readFileSync } from "node:fs";

const dir = process.argv[2] || "site/data";
const N = Number(process.argv[3] || 50);
let seed = Number(process.argv[4] || 1);
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

const jobs = JSON.parse(readFileSync(`${dir}/jobs.json`, "utf8"));
const pick = [...jobs].map((j) => [rand(), j]).sort((a, b) => a[0] - b[0]).slice(0, N).map(([, j]) => j);

const CLOSED = /(no longer (accepting|available|open)|job (is )?(closed|expired)|position (has been )?filled|this job (posting )?(has )?(expired|closed)|page (you('re| are) looking for )?(can('|no)t be found|not found)|job not found)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const ashbyLists = new Map();
const boardLists = new Map(); // Recruitee and Personio: the ids open now, per board
async function idsOf(key, url, read) {
  if (!boardLists.has(key)) {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    boardLists.set(key, r.ok ? read(await r.text()) : null);
  }
  return boardLists.get(key);
}
async function apiOpen(j) {
  const [src, board, ...rest] = j.id.split(":");
  const id = rest.join(":");
  if (src === "gh") {
    const r = await fetch(`https://boards-api.greenhouse.io/v1/boards/${board}/jobs/${id}`, { signal: AbortSignal.timeout(30000) });
    return r.status === 200 ? true : r.status === 404 ? false : null;
  }
  if (src === "lv") {
    const r = await fetch(`https://api.lever.co/v0/postings/${board}/${id}`, { signal: AbortSignal.timeout(30000) });
    return r.status === 200 ? true : r.status === 404 ? false : null;
  }
  if (src === "ab") {
    if (!ashbyLists.has(board)) {
      const r = await fetch(`https://api.ashbyhq.com/posting-api/job-board/${board}`, { signal: AbortSignal.timeout(30000) });
      ashbyLists.set(board, r.ok ? new Set(((await r.json()).jobs || []).map((x) => x.id)) : null);
    }
    const set = ashbyLists.get(board);
    return set ? set.has(id) : null;
  }
  if (src === "sr") {
    const r = await fetch(`https://api.smartrecruiters.com/v1/companies/${board}/postings/${id}`, { signal: AbortSignal.timeout(30000) });
    return r.status === 200 ? true : r.status === 404 ? false : null;
  }
  if (src === "rc") {
    const set = await idsOf(`rc:${board}`, `https://${board}.recruitee.com/api/offers/`, (t) => new Set((JSON.parse(t).offers || []).map((o) => String(o.id))));
    return set ? set.has(id) : null;
  }
  if (src === "ps") {
    const set = await idsOf(`ps:${board}`, `https://${board}.jobs.personio.de/xml?language=en`, (t) => new Set([...t.matchAll(/<position>\s*<id>(\d+)<\/id>/g)].map((m) => m[1])));
    return set ? set.has(id) : null;
  }
  return null;
}

async function pageCheck(j) {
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

async function check(j) {
  const page = await pageCheck(j);
  if (j.source === "wd") return page;
  let api = null;
  try { api = await apiOpen(j); } catch { api = null; }
  if (api === null) return { open: page.open, why: `API unavailable; page: ${page.why}` };
  return { open: api, why: api ? (page.open ? "API + page" : `API open; page: ${page.why}`) : "API: posting removed" };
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
  console.log(`| ${i + 1} | ${r.open === true ? "yes" : r.open === false ? "**NO**" : "?"} | ${j.sponsorship} | ${j.company} | [${j.title.replace(/\|/g, "/")}](${j.url}) | ${j.posted} | ${r.why}${ev ? ` · “${ev}”` : ""} |`);
});
// Exit non-zero if any sampled job is closed: the scan must only list open jobs.
process.exit(closedN ? 1 : 0);
