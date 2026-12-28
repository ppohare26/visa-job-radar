// Looks a job's company up on the official list of each country the job is in, and says what was found.
import { readFileSync, existsSync } from "node:fs";
import { LISTS } from "./lists.mjs";
import { sponsorKey } from "./names.mjs";

const DAY = 864e5;

/**
 * Reads the saved lists from a folder (written by scanner/sponsors.mjs).
 * A list older than its limit is not used, so a government site that has been down for weeks
 * can't keep showing old facts. Returns { lists, status } where status is for meta.json.
 */
export function loadLists(dir, nowMs = Date.now()) {
  const lists = {}, status = {};
  for (const [country, spec] of Object.entries(LISTS)) {
    const file = `${dir}/${country}.json`;
    if (!dir || !existsSync(file)) { status[country] = { status: "missing" }; continue; }
    try {
      const list = JSON.parse(readFileSync(file, "utf8"));
      const ageDays = Math.floor((nowMs - Date.parse(list.asOf)) / DAY);
      const stale = spec.maxAgeDays != null && !(ageDays <= spec.maxAgeDays);
      status[country] = { status: stale ? "stale" : "ok", asOf: list.asOf, period: list.period, entries: Object.keys(list.entries || {}).length, source: spec.source };
      if (!stale) lists[country] = list;
    } catch (e) {
      status[country] = { status: "unreadable", error: e.message };
    }
  }
  return { lists, status };
}

/**
 * scanner/sponsor-names.json: hand-checked names, by company key.
 *   { "datadog": { "UK": ["Datadog Ireland Limited"] }, "block": { "UK": [] } }
 * A country given here replaces the automatic match: a list of the exact names on the register, or []
 * for "not on it" (used when the automatic match is a different company with the same name).
 */
export function makeLookup(lists, overrides = {}) {
  const ov = {};
  for (const [k, v] of Object.entries(overrides)) if (!k.startsWith("_")) ov[sponsorKey(k)] = v;
  /** names: the company's names (display name, board slug…); countries: the job's countries. */
  return function recordsFor(names, countries) {
    const keys = [...new Set(names.map(sponsorKey).filter(Boolean))];
    const hand = keys.map((k) => ov[k]).find(Boolean) || {};
    const out = [];
    for (const country of countries) {
      const list = lists[country];
      if (!list) continue;
      const lookFor = Array.isArray(hand[country]) ? hand[country].map(sponsorKey) : keys;
      let n = 0;
      for (const k of new Set(lookFor)) n += list.entries[k] || 0;
      if (n > 0) out.push({ country, text: LISTS[country].describe(list, n) });
    }
    return out;
  };
}
