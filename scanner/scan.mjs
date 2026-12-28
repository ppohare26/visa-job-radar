// Daily job scan. Reads company job boards, keeps tech roles in target countries posted
// in the last MAX_AGE_DAYS days, and writes jobs.json + meta.json for the website.
//
//   node scanner/scan.mjs [outDir]          (default: site/data)
//
// Environment: MAX_AGE_DAYS (30), SCAN_BUDGET_MIN (25), ONLY (comma-separated board names, for debugging),
// SPONSORS_DIR (.sponsors: the official sponsor lists saved by scanner/sponsors.mjs)

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { makeClient, pool, defaultSleep } from "./lib/http.mjs";
import { greenhouse } from "./lib/sources/greenhouse.mjs";
import { lever } from "./lib/sources/lever.mjs";
import { ashby } from "./lib/sources/ashby.mjs";
import { workday } from "./lib/sources/workday.mjs";
import { smartrecruiters } from "./lib/sources/smartrecruiters.mjs";
import { recruitee } from "./lib/sources/recruitee.mjs";
import { personio } from "./lib/sources/personio.mjs";
import { makePacer } from "./lib/pacer.mjs";
import { loadLists, makeLookup } from "./lib/sponsors/records.mjs";

const SOURCES = { greenhouse, lever, ashby, smartrecruiters, recruitee, personio, workday };
// How many boards of each kind run at once. Workday boards run one after another
// (alongside the other kinds), because Workday's rate limit is shared across its sites.
const CONCURRENCY = { greenhouse: 8, lever: 4, ashby: 6, smartrecruiters: 3, recruitee: 4, personio: 4, workday: 1 };
const RESERVE_MS = 60e3; // time kept back at the end of the budget for writing files

const NAMES = {
  doordashusa: "DoorDash", billcom: "Bill.com", cockroachlabs: "Cockroach Labs", grafanalabs: "Grafana Labs",
  moderntreasury: "Modern Treasury", openai: "OpenAI", posthog: "PostHog", coreweave: "CoreWeave",
  singlestore: "SingleStore", planetscale: "PlanetScale", gocardless: "GoCardless", hellofresh: "HelloFresh",
  sofi: "SoFi", mongodb: "MongoDB", gitlab: "GitLab", bitgo: "BitGo", n26: "N26", sumup: "SumUp",
  shieldai: "Shield AI", ionos: "IONOS", solarisbank: "Solaris", whoop: "WHOOP",
  elevenlabs: "ElevenLabs", clickhouse: "ClickHouse", backmarket: "Back Market", "1password": "1Password",
  // Stage 7.2 boards whose services give no company name (Ashby, Lever, Personio)
  servicetitan: "ServiceTitan", uipath: "UiPath", n8n: "n8n", truelayer: "TrueLayer", fullstory: "FullStory",
  neofinancial: "Neo Financial", matchgroup: "Match Group", modeln: "Model N", snaplogic: "SnapLogic",
  cribl: "Cribl", writer: "Writer", hex: "Hex", glia: "Glia", klue: "Klue", circle: "Circle", dave: "Dave",
  upgrade: "Upgrade", zego: "Zego", paxos: "Paxos", lambda: "Lambda", crusoe: "Crusoe", faculty: "Faculty",
  clark: "CLARK", coupa: "Coupa", veeva: "Veeva Systems", olo: "Olo", zopa: "Zopa", moonpig: "Moonpig",
};
export const prettyName = (slug) => NAMES[slug] || String(slug).replace(/(^|[-_])(\w)/g, (_, __, c) => c.toUpperCase());

/** Keeps the newest copy of jobs that share company, title and location. */
export function dedupe(jobs) {
  const byKey = new Map();
  for (const j of jobs) {
    const k = `${j.company}|${j.title}|${j.location}`.toLowerCase();
    const prev = byKey.get(k);
    if (!prev || prev.posted < j.posted || (prev.posted === j.posted && !prev.described && j.described)) byKey.set(k, j);
  }
  return [...byKey.values()].sort((a, b) => b.posted.localeCompare(a.posted) || a.company.localeCompare(b.company));
}

const count = (arr, key) => arr.reduce((a, x) => {
  for (const k of [].concat(key(x))) a[k] = (a[k] || 0) + 1;
  return a;
}, {});

export async function runScan({
  config,
  fetchImpl = globalThis.fetch,
  sleep = defaultSleep,
  nowMs = Date.now(),
  maxAgeDays = 30,
  budgetMs = 25 * 60e3,
  only = null,
  log = () => {},
  sponsorLists = { lists: {}, status: {} },
  sponsorNames = {},
} = {}) {
  const t0 = Date.now();
  const deadline = t0 + budgetMs;
  const client = makeClient({ fetchImpl, sleep, deadline });
  const wd = config.workdayOptions || {};
  const workdayPacer = makePacer({ sleep, minGapMs: wd.minGapMs ?? 3000, maxGapMs: wd.maxGapMs ?? 30000 });
  const ctx = {
    getJSON: client.getJSON,
    getText: client.getText,
    sleep,
    nowMs,
    cutoffMs: nowMs - maxAgeDays * 864e5,
    recordsFor: makeLookup(sponsorLists.lists, sponsorNames),
    prettyName,
    workday: wd,
    workdayPacer,
  };

  const boards = [];
  for (const kind of Object.keys(SOURCES)) {
    for (const b of config[kind] || []) {
      const name = typeof b === "string" ? b : b.name;
      if (!only || only.includes(name)) boards.push({ kind, board: b, name });
    }
  }

  const results = [];
  let workdayLeft = boards.filter((b) => b.kind === "workday").length;
  const runBoard = async ({ kind, board, name }) => {
    const start = Date.now();
    const r = { kind, name, ok: false, jobs: 0, seconds: 0 };
    // Each Workday company gets a fair share of the time that's left.
    const bctx = kind === "workday"
      ? { ...ctx, boardDeadline: start + Math.max(0, deadline - RESERVE_MS - start) / Math.max(1, workdayLeft) }
      : ctx;
    try {
      const out = await SOURCES[kind](board, bctx);
      r.ok = true;
      r.jobs = out.jobs.length;
      if (out.partial) r.partial = out.partial;
      results.push(r);
      log(`${kind}:${name} ${out.jobs.length}${out.partial ? ` (partial: ${out.partial})` : ""}`);
      return out.jobs;
    } catch (e) {
      r.error = e.message;
      results.push(r);
      log(`${kind}:${name} FAILED ${e.message}`);
      return [];
    } finally {
      r.seconds = Math.round((Date.now() - start) / 100) / 10;
      if (kind === "workday") workdayLeft--;
    }
  };

  const groups = await Promise.all(Object.keys(SOURCES).map((kind) =>
    pool(boards.filter((b) => b.kind === kind), CONCURRENCY[kind], runBoard)));
  const jobs = dedupe(groups.flat(2));

  const failed = results.filter((r) => !r.ok);
  const meta = {
    generatedAt: new Date(nowMs).toISOString(),
    maxAgeDays,
    jobs: jobs.length,
    companies: new Set(jobs.map((j) => j.company)).size,
    boards: results.length,
    boardsFailed: failed.length,
    failedShare: results.length ? Math.round((failed.length / results.length) * 1000) / 1000 : 0,
    seconds: Math.round((Date.now() - t0) / 1000),
    requests: client.requests,
    workday: { requests: workdayPacer.stats.requests, refusals: workdayPacer.stats.refusals, maxGapMs: workdayPacer.stats.maxGapMs },
    bySponsorship: count(jobs, (j) => j.sponsorship),
    sponsorLists: sponsorLists.status,
    withRecords: count(jobs, (j) => (j.records || []).map((r) => r.country)),
    byCountry: count(jobs, (j) => j.countries),
    bySource: count(jobs, (j) => j.source),
    failures: failed.map((r) => `${r.kind}:${r.name}: ${r.error}`),
    partial: results.filter((r) => r.partial).map((r) => `${r.kind}:${r.name}: ${r.partial}`),
    slowest: [...results].sort((a, b) => b.seconds - a.seconds).slice(0, 10).map((r) => `${r.kind}:${r.name} ${r.seconds}s`),
  };
  return { jobs, meta };
}

// ---------- command line ----------
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const outDir = process.argv[2] || fileURLToPath(new URL("../site/data/", import.meta.url));
  const config = JSON.parse(await readFile(new URL("./companies.json", import.meta.url), "utf8"));
  const sponsorNames = JSON.parse(await readFile(new URL("./sponsor-names.json", import.meta.url), "utf8"));
  const sponsorLists = loadLists(process.env.SPONSORS_DIR || ".sponsors");
  for (const [c, s] of Object.entries(sponsorLists.status)) console.error(`sponsor list ${c}: ${s.status}${s.period ? ` (${s.period}, ${s.entries} names)` : ""}`);
  const { jobs, meta } = await runScan({
    config,
    sponsorLists,
    sponsorNames,
    maxAgeDays: Number(process.env.MAX_AGE_DAYS || 30),
    budgetMs: Number(process.env.SCAN_BUDGET_MIN || 25) * 60e3,
    only: process.env.ONLY ? process.env.ONLY.split(",").map((s) => s.trim()) : null,
    log: (m) => console.error(m),
  });
  await mkdir(outDir, { recursive: true });
  await writeFile(`${outDir}/jobs.json`, JSON.stringify(jobs));
  await writeFile(`${outDir}/meta.json`, JSON.stringify(meta, null, 1));
  console.log(JSON.stringify({ ...meta, failures: meta.failures.length, partial: meta.partial.length }, null, 1));
}
