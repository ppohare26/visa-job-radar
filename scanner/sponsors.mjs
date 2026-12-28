// Downloads the official sponsor lists into a folder, one small JSON file per country.
//
//   node scanner/sponsors.mjs [dir]            (default: .sponsors)
//
// The daily workflow keeps this folder in GitHub's cache, so the files are never committed.
// If a government site is down or its file has changed shape, that country's last good copy is kept
// and the problem is printed: this script never fails the run. The scanner then decides, by each
// list's age, whether it can still be used (scanner/lib/sponsors/records.mjs).
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { LISTS, UK, USA, CANADA, NETHERLANDS, prettyDate } from "./lib/sponsors/lists.mjs";

const UA = "Mozilla/5.0 (compatible; visa-job-radar/1.0; +https://github.com/ppohare26/visa-job-radar)";
const MAX_BYTES = 60e6;

async function get(fetchImpl, url, { timeoutMs = 120e3 } = {}) {
  const res = await fetchImpl(url, { headers: { "user-agent": UA, accept: "*/*" }, signal: AbortSignal.timeout(timeoutMs), redirect: "follow" });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error(`${url} is larger than ${MAX_BYTES / 1e6} MB`);
  return { bytes, type: res.headers.get("content-type") || "" };
}
const getText = async (f, url) => (await get(f, url)).bytes.toString("utf8");

/** Each fetcher returns a list without fetchedAt. Exported for tests (with a fake fetch). */
export const FETCHERS = {
  async UK(f) {
    const { url, asOf } = UK.locate(JSON.parse(await getText(f, UK.api)));
    return { asOf, period: prettyDate(asOf), sourceUrl: url, entries: UK.parse(await getText(f, url)) };
  },
  async USA(f, nowMs) {
    const errors = [];
    for (let fy = new Date(nowMs).getUTCFullYear() + 1; fy >= USA.firstYear; fy--) {
      try {
        const { bytes, type } = await get(f, USA.fileUrl(fy));
        if (/html/i.test(type)) throw new Error("got a web page, not a CSV");
        const { entries, fy: year } = USA.parse(bytes.toString("utf8"));
        return { asOf: USA.asOf(year), period: `FY${year}`, sourceUrl: USA.fileUrl(fy), entries };
      } catch (e) {
        errors.push(`FY${fy}: ${e.message}`);
      }
    }
    throw new Error(`no USCIS file: ${errors.slice(-2).join("; ")}`);
  },
  async Canada(f) {
    const file = CANADA.locate(JSON.parse(await getText(f, CANADA.api)));
    const { bytes } = await get(f, file.url);
    return { asOf: CANADA.asOf(file.year, file.quarter), period: `${file.year} Q${file.quarter}`, sourceUrl: file.url, entries: CANADA.parse(bytes, file.format) };
  },
  async Netherlands(f) {
    const { entries, asOf } = NETHERLANDS.parse(await getText(f, NETHERLANDS.page));
    return { asOf, period: prettyDate(asOf), sourceUrl: NETHERLANDS.page, entries };
  },
};

// A list much smaller than usual means the format changed (or a block page was parsed): keep the old one.
const MIN_ENTRIES = { UK: 50000, USA: 10000, Canada: 2000, Netherlands: 5000 };

export async function refreshLists(dir, { fetchImpl = globalThis.fetch, nowMs = Date.now(), log = console.error, minEntries = MIN_ENTRIES } = {}) {
  await mkdir(dir, { recursive: true });
  const summary = {};
  for (const country of Object.keys(LISTS)) {
    const file = `${dir}/${country}.json`;
    try {
      const list = await FETCHERS[country](fetchImpl, nowMs);
      const n = Object.keys(list.entries).length;
      if (n < (minEntries[country] || 1)) throw new Error(`only ${n} names (expected at least ${minEntries[country]})`);
      await writeFile(file, JSON.stringify({ country, source: LISTS[country].source, ...list, fetchedAt: new Date(nowMs).toISOString() }));
      summary[country] = `updated: ${n} names, ${list.period}`;
    } catch (e) {
      let kept = "no earlier copy";
      try {
        const old = JSON.parse(await readFile(file, "utf8"));
        kept = `kept the copy of ${old.period} (fetched ${String(old.fetchedAt).slice(0, 10)})`;
      } catch { /* none */ }
      summary[country] = `FAILED (${e.message}); ${kept}`;
    }
    log(`${country}: ${summary[country]}`);
  }
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await refreshLists(process.argv[2] || ".sponsors");
}
