// Company finder (Stage 7.2), run by hand. Takes employers from the official sponsor lists, guesses their
// job-board names, and checks which of the six board services each one uses. Nothing is added to
// scanner/companies.json automatically: the report is reviewed first (see README > Add a company).
//
//   node scripts/find-boards.mjs [options]
//     --lists DIR       the saved sponsor lists (default .sponsors; fill it with: node scanner/sponsors.mjs)
//     --us-min N        US employers with at least N H-1B approvals (default 10)
//     --nl              also try every name on the Netherlands list (Recruitee, Personio and SmartRecruiters only)
//     --names FILE      also try the company names in FILE, one per line
//     --limit N         try at most N companies (default: all)
//     --kinds a,b       only these services (default: all six)
//     --gap-ms N        pause after each check, per worker (default 600: about 3 checks a second per service)
//     --out FILE        where to write the report (default find-boards.json; a .md table is written beside it)
//
// For each board found it records the board's own company name (where the service gives one), how many
// postings it has, and how many would be kept by the daily scan (tech roles in a target country, last 30 days).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { makeClient, pool } from "../scanner/lib/http.mjs";
import { sponsorKey } from "../scanner/lib/sponsors/names.mjs";
import { loadLists, makeLookup } from "../scanner/lib/sponsors/records.mjs";
import { prettyName } from "../scanner/scan.mjs";
import { greenhouse } from "../scanner/lib/sources/greenhouse.mjs";
import { lever } from "../scanner/lib/sources/lever.mjs";
import { ashby } from "../scanner/lib/sources/ashby.mjs";
import { smartrecruiters } from "../scanner/lib/sources/smartrecruiters.mjs";
import { recruitee } from "../scanner/lib/sources/recruitee.mjs";
import { personio, personioPositions } from "../scanner/lib/sources/personio.mjs";

const READERS = { greenhouse, lever, ashby, smartrecruiters, recruitee, personio };

// Words that are usually not part of a board name: "Cisco Systems" → "cisco", "Capgemini America" → "capgemini".
const GENERIC = new Set("services service technologies technology tech solutions solution group holdings holding america americas north usa us international intl global systems software consulting enterprises enterprise corporation incorporated worldwide development center operations na".split(" "));

/** Board names to try for a company key ("grafana labs" → grafanalabs, grafana). */
export function slugsFor(key) {
  const words = String(key).split(" ").filter(Boolean).filter((w) => /^[a-z0-9]+$/.test(w));
  if (!words.length) return [];
  let core = [...words];
  while (core.length > 1 && GENERIC.has(core[core.length - 1])) core.pop();
  // Joined forms only: hyphenated board names are rare, and every guess is a request to someone else's service.
  const out = [words.join(""), core.join("")];
  return [...new Set(out)].filter((s) => s.length >= 3 && s.length <= 40);
}

/** Does a board's own name belong to the company we looked for? same | different | unknown. */
export function nameCheck(candidateKey, boardName) {
  if (!boardName) return "unknown";
  const a = sponsorKey(boardName), b = candidateKey;
  if (!a) return "unknown";
  const core = (k) => slugsFor(k).at(-1)?.replace(/-/g, "");
  return a === b || core(a) === core(b) || a.replace(/ /g, "") === b.replace(/ /g, "") ? "same" : "different";
}

// Whether a board exists, and its own name. Each returns null for "no board here".
const PROBES = {
  greenhouse: async (get, s) => { const d = await get.json(`https://boards-api.greenhouse.io/v1/boards/${s}`); return d ? { name: d.name || "" } : null; },
  lever: async (get, s) => { const d = await get.json(`https://api.lever.co/v0/postings/${s}?mode=json&limit=1`); return Array.isArray(d) ? { name: "" } : null; },
  ashby: async (get, s) => { const d = await get.json(`https://api.ashbyhq.com/posting-api/job-board/${s}`); return Array.isArray(d?.jobs) ? { name: "", total: d.jobs.length } : null; },
  smartrecruiters: async (get, s) => {
    const d = await get.json(`https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=1`);
    return d?.totalFound > 0 ? { name: d.content?.[0]?.company?.name || "", total: d.totalFound } : null; // any id answers 200, so 0 postings = no board
  },
  recruitee: async (get, s) => { const d = await get.json(`https://${s}.recruitee.com/api/offers/`); return Array.isArray(d?.offers) ? { name: d.offers[0]?.company_name || "", total: d.offers.length } : null; },
  personio: async (get, s) => {
    const x = await get.text(`https://${s}.jobs.personio.de/xml?language=en`);
    if (!/<workzag-jobs\b/.test(x)) return null;
    const p = personioPositions(x);
    return { name: p[0]?.subcompany || "", total: p.length };
  },
};

function args(argv) {
  const o = { lists: ".sponsors", usMin: 10, nl: false, names: null, limit: Infinity, kinds: null, gapMs: 600, out: "find-boards.json" };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--lists") o.lists = argv[++i];
    else if (a === "--us-min") o.usMin = Number(argv[++i]);
    else if (a === "--nl") o.nl = true;
    else if (a === "--names") o.names = argv[++i];
    else if (a === "--limit") o.limit = Number(argv[++i]);
    else if (a === "--out") o.out = argv[++i];
    else if (a === "--gap-ms") o.gapMs = Number(argv[++i]);
    else if (a === "--kinds") o.kinds = argv[++i].split(",").map((k) => k.trim());
    else throw new Error(`unknown option ${a}`);
  }
  return o;
}

async function main() {
  const opt = args(process.argv.slice(2));
  const { lists, status } = loadLists(opt.lists);
  if (!lists.USA && !lists.Netherlands) throw new Error(`no sponsor lists in ${opt.lists}: run node scanner/sponsors.mjs ${opt.lists}`);
  const config = JSON.parse(readFileSync(new URL("../scanner/companies.json", import.meta.url), "utf8"));
  const known = new Set(Object.values(config).filter(Array.isArray).flat().map((b) => String(typeof b === "string" ? b : b.name).toLowerCase()));

  // Candidates: [key, where from, how strong]
  const cands = new Map();
  const add = (key, from, kinds) => { if (key && !cands.has(key)) cands.set(key, { key, from, kinds }); };
  const all = Object.keys(READERS);
  for (const k of opt.kinds || []) if (!READERS[k]) throw new Error(`unknown service ${k}: use ${all.join(", ")}`);
  const kinds = opt.kinds || all;
  for (const [k, n] of Object.entries(lists.USA?.entries || {}).sort((a, b) => b[1] - a[1])) if (n >= opt.usMin) add(k, `USA ${n} H-1B`, all);
  if (opt.names && existsSync(opt.names)) for (const line of readFileSync(opt.names, "utf8").split("\n")) if (!line.startsWith("#")) add(sponsorKey(line), "names file", all);
  if (opt.nl) for (const k of Object.keys(lists.Netherlands?.entries || {})) add(k, "Netherlands register", ["smartrecruiters", "recruitee", "personio"]);
  const list = [...cands.values()].slice(0, opt.limit);
  console.error(`${list.length} companies to try (lists: ${Object.entries(status).map(([c, s]) => `${c} ${s.status}`).join(", ")})`);

  // The services answer "too many requests" (429) to a steady stream of checks: Greenhouse refused about a
  // quarter of them at 4 at a time, but answered 150 in a short burst without complaint. So each service gets
  // a steady pace (2 at a time, each waiting GAP_MS between its checks: about 3 a second), and a refusal is
  // waited out and retried instead of counted as "no board".
  const PATIENT = { tries: 5, timeoutMs: 20000, backoffMs: 4000 };
  const GAP_MS = opt.gapMs;
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const client = makeClient({ sleep: pause });
  const get = {
    json: (u) => client.getJSON(u, {}, PATIENT).catch((e) => (e.status === 404 || e.status === 400 ? null : Promise.reject(e))),
    text: (u) => client.getText(u, {}, PATIENT).catch((e) => (e.status === 404 ? "" : Promise.reject(e))),
  };
  const recordsFor = makeLookup(lists, JSON.parse(readFileSync(new URL("../scanner/sponsor-names.json", import.meta.url), "utf8")));
  const ctx = {
    // SmartRecruiters' per-posting text isn't needed to count jobs, so it isn't requested.
    getJSON: (u, o, r) => (/smartrecruiters\.com\/.*\/postings\/[^/?]+$/.test(u) ? Promise.reject(new Error("skipped")) : client.getJSON(u, o, PATIENT)),
    getText: (u, o) => client.getText(u, o, PATIENT), nowMs: Date.now(), cutoffMs: Date.now() - 30 * 864e5, recordsFor, prettyName,
  };

  const hits = [];
  const errors = {};
  const stopped = [];
  const finished = [];
  // A service that fails STOP_AFTER times in a row (throttling us, or down) is not tried further this run.
  // The report names it; run it again later with --kinds.
  const STOP_AFTER = 20;

  // The report is rewritten each time a service finishes, so a slow service never holds back the others'.
  const writeReport = () => {
    const rows = [...hits].filter((h) => h.check).sort((a, b) => (b.jobs || 0) - (a.jobs || 0));
    writeFileSync(opt.out, JSON.stringify({ generatedAt: new Date().toISOString(), tried: list.length, kinds, finished, errors, stopped, requests: client.requests, hits: rows }, null, 1));
    const md = [`# Boards found (${new Date().toISOString().slice(0, 10)})`, "",
      `${list.length} companies tried; services finished: ${finished.join(", ") || "none yet"} of ${kinds.join(", ")}. ${rows.length} boards found, ${client.requests} requests, errors: ${JSON.stringify(errors)}.`, "",
      stopped.length ? `**Stopped early (try again later with --kinds):** ${stopped.join("; ")}.` : "No service was stopped early.", "",
      "| Service | Board | From | Board's own name | Name check | Postings | Kept by scan | On a list |", "| --- | --- | --- | --- | --- | --- | --- | --- |",
      ...rows.map((h) => `| ${h.kind} | ${h.slug} | ${h.key} (${h.from}) | ${h.boardName || "—"} | ${h.check} | ${h.total ?? "?"} | ${h.jobs}${h.error ? ` (${h.error})` : ""} | ${h.likely ?? 0} |`)];
    writeFileSync(opt.out.replace(/\.json$/, "") + ".md", md.join("\n") + "\n");
  };

  await Promise.all(kinds.map(async (kind) => {
    // 1) Probe: does a board with this name exist on this service?
    const tasks = [];
    for (const c of list) if (c.kinds.includes(kind)) for (const s of slugsFor(c.key)) if (!known.has(s)) tasks.push({ c, s });
    const seen = new Set();
    const mine = [];
    let done = 0, failsInRow = 0;
    await pool(tasks, 2, async ({ c, s }) => {
      if (seen.has(s) || failsInRow >= STOP_AFTER) return;
      seen.add(s);
      try {
        const r = await PROBES[kind](get, s);
        failsInRow = 0;
        if (r) mine.push({ kind, slug: s, key: c.key, from: c.from, boardName: r.name, total: r.total ?? null });
      } catch (e) {
        const k = `${kind} ${e.status || e.name}`;
        errors[k] = (errors[k] || 0) + 1;
        if (++failsInRow === STOP_AFTER) { stopped.push(`${kind} after ${done} of ${tasks.length}`); console.error(`${kind}: ${STOP_AFTER} failures in a row, stopped`); }
      }
      if (++done % 250 === 0) console.error(`${kind}: ${done}/${tasks.length}, ${mine.length} boards`);
      await pause(GAP_MS);
    });
    // 2) For each board found, run the real reader to see how many jobs the daily scan would keep.
    await pool(mine, 2, async (h) => {
      try {
        const { jobs } = await READERS[h.kind](h.slug, ctx);
        h.jobs = jobs.length;
        h.likely = jobs.filter((j) => j.records).length;
        h.sample = jobs.slice(0, 2).map((j) => `${j.title} | ${j.location} | ${j.url}`);
      } catch (e) { h.jobs = 0; h.error = e.message; }
      h.check = nameCheck(h.key, h.boardName);
      await pause(GAP_MS);
    });
    hits.push(...mine);
    finished.push(kind);
    writeReport();
    console.error(`${kind}: done, ${mine.length} boards, ${mine.reduce((a, h) => a + (h.jobs || 0), 0)} jobs the scan would keep`);
  }));
  writeReport();
  console.error(`wrote ${opt.out}: ${hits.length} boards, ${hits.reduce((a, h) => a + (h.jobs || 0), 0)} jobs the scan would keep`);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) await main();
