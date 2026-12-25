// The official sponsor lists: where each one is published, how to read it, and how a match is described.
// Every parser is pure (text or bytes in, list out), so each is tested on a small sample of the real format.
//
// A list is { country, source, sourceUrl, asOf, period, fetchedAt, entries: { [sponsorKey]: number } }.
//   asOf    the date the government's own file gives (register date, or end of the period it covers)
//   period  how the site names that date: "24 Dec 2026", "FY2023", "2026 Q2"
//   entries company key → a count (H-1B approvals, LMIA positions) or 1 when the list only says "yes"
import { csvObjects, parseCSV, xlsxRows } from "./files.mjs";
import { sponsorKey, namesOf } from "./names.mjs";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const prettyDate = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : String(iso);
};

function add(entries, listed, n = 1) {
  // A row counts once per key, even when its legal and trading names reduce to the same key.
  for (const k of new Set(namesOf(listed).map(sponsorKey))) {
    if (k) entries[k] = (entries[k] || 0) + n;
  }
}

// ---------- UK: register of licensed sponsors (workers) ----------
// The CSV's address changes with every update, so it is looked up on GOV.UK's content API each time.
export const UK = {
  country: "UK",
  source: "UK Home Office register of licensed sponsors: workers",
  page: "https://www.gov.uk/government/publications/register-of-licensed-sponsors-workers",
  api: "https://www.gov.uk/api/content/government/publications/register-of-licensed-sponsors-workers",
  maxAgeDays: 21,
  // Routes that can apply to a tech job. Seasonal, charity, religious and creative routes are left out.
  routes: /^(skilled worker|global business mobility: senior or specialist worker|scale-up)$/i,
  /** GOV.UK content API JSON → { url, asOf } of the worker register CSV. */
  locate(api) {
    const files = (api?.details?.attachments || []).filter((a) => /csv/i.test(a.content_type || a.url || "") && /worker/i.test(a.title || ""));
    const f = files[0];
    if (!f?.url) throw new Error("UK register: no CSV attachment found");
    const date = (f.url.match(/(\d{4}-\d{2}-\d{2})\.csv$/) || [])[1] || String(api.public_updated_at || "").slice(0, 10);
    return { url: f.url, asOf: date };
  },
  parse(text) {
    const entries = {};
    for (const r of csvObjects(text)) {
      if (UK.routes.test(r.Route || "")) add(entries, r["Organisation Name"]);
    }
    for (const k of Object.keys(entries)) entries[k] = 1;
    return entries;
  },
  describe: (list) => `Licensed UK sponsor (register of ${prettyDate(list.asOf)})`,
};

// ---------- USA: USCIS H-1B Employer Data Hub, one CSV per fiscal year ----------
// USCIS publishes newer years only inside its interactive dashboard (checked 25 Dec 2026), so the newest
// downloadable file is used and always named by its fiscal year. Newer files are tried first.
export const USA = {
  country: "USA",
  source: "USCIS H-1B Employer Data Hub",
  page: "https://www.uscis.gov/archive/h-1b-employer-data-hub-files",
  fileUrl: (fy) => `https://www.uscis.gov/sites/default/files/document/data/h1b_datahubexport-${fy}.csv`,
  firstYear: 2023,
  maxAgeDays: null, // a fixed yearly file: its year is shown instead
  parse(text) {
    const entries = {};
    let fy = null;
    for (const r of csvObjects(text)) {
      const n = ["Initial Approval", "Continuing Approval"].reduce((a, k) => a + (Number(String(r[k] || "0").replace(/,/g, "")) || 0), 0);
      fy = fy || r["Fiscal Year"];
      if (n > 0 && r.Employer) add(entries, r.Employer, n);
    }
    if (!fy) throw new Error("USCIS file: no Fiscal Year column");
    return { entries, fy: Number(fy) };
  },
  // US federal fiscal year N ends on 30 September of year N.
  asOf: (fy) => `${fy}-09-30`,
  describe: (list, n) => `${n.toLocaleString("en-US")} H-1B approval${n === 1 ? "" : "s"} in ${list.period} (USCIS)`,
};

// ---------- Canada: employers issued a positive LMIA, one file per quarter ----------
export const CANADA = {
  country: "Canada",
  source: "ESDC Temporary Foreign Worker Program: employers issued a positive LMIA",
  page: "https://open.canada.ca/data/en/dataset/90fed587-1364-4f33-a9ee-208181dc0b97",
  api: "https://open.canada.ca/data/api/action/package_show?id=90fed587-1364-4f33-a9ee-208181dc0b97",
  maxAgeDays: 400, // quarterly, and published about 4 months after the quarter ends
  /** CKAN package JSON → the newest English file: { url, year, quarter, format }. */
  locate(pkg) {
    const files = (pkg?.result?.resources || []).map((r) => {
      const m = String(r.url || "").match(/(\d{4})q([1-4])_pos_en\.(xlsx|csv)$/i);
      return m ? { url: r.url, year: Number(m[1]), quarter: Number(m[2]), format: m[3].toLowerCase() } : null;
    }).filter(Boolean);
    if (!files.length) throw new Error("Canada LMIA: no English quarterly file found");
    files.sort((a, b) => b.year - a.year || b.quarter - a.quarter);
    return files[0];
  },
  /** Rows (from XLSX or CSV) → entries keyed by employer, counting approved positions. */
  parseRows(rows) {
    const h = rows.findIndex((r) => r.some((c) => /^employer$/i.test(String(c).trim())));
    if (h < 0) throw new Error("Canada LMIA: no Employer column");
    const col = (re) => rows[h].findIndex((c) => re.test(String(c).trim()));
    const emp = col(/^employer$/i), pos = col(/approved positions/i);
    const entries = {};
    for (const r of rows.slice(h + 1)) {
      if (!r[emp]) continue;
      add(entries, r[emp], Math.max(1, Number(String(r[pos] || "1").replace(/,/g, "")) || 1));
    }
    return entries;
  },
  parse(bytes, format) {
    return CANADA.parseRows(format === "csv" ? parseCSV(Buffer.from(bytes).toString("utf8")) : xlsxRows(bytes));
  },
  asOf: (year, q) => `${year}-${String(q * 3).padStart(2, "0")}-${q === 1 || q === 4 ? 31 : 30}`,
  describe: (list) => `Positive LMIA in ${list.period} (ESDC)`,
};

// ---------- Netherlands: IND public register of recognised sponsors (work) ----------
// Published as one web page with a table (no download file), updated monthly. Each row is
// <tr><th>organisation</th><td>KVK number</td></tr>; a cell can't run on into the next row.
export const NETHERLANDS = {
  country: "Netherlands",
  source: "IND public register of recognised sponsors: work",
  page: "https://ind.nl/en/public-register-recognised-sponsors/public-register-work",
  maxAgeDays: 75,
  parse(html) {
    const t = String(html || "");
    const when = t.match(/updated on (\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December) (\d{4})/i);
    if (!when) throw new Error("IND register: no 'updated on' date");
    const month = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"].indexOf(when[2].toLowerCase()) + 1;
    const asOf = `${when[3]}-${String(month).padStart(2, "0")}-${when[1].padStart(2, "0")}`;
    const entries = {};
    for (const m of t.matchAll(/<tr[^>]*>\s*<t[hd]\b[^>]*>([^<]*(?:<(?!\/?t[rhd]\b)[^<]*)*)<\/t[hd]>\s*<td[^>]*>\s*\d*\s*<\/td>\s*<\/tr>/g)) {
      const name = m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, " ").trim();
      if (name) add(entries, name);
    }
    for (const k of Object.keys(entries)) entries[k] = 1;
    return { entries, asOf };
  },
  describe: (list) => `IND recognised sponsor (register of ${prettyDate(list.asOf)})`,
};

export const LISTS = { UK, USA, Canada: CANADA, Netherlands: NETHERLANDS };
