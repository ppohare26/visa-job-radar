import { plainText, isTechRole } from "../classify.mjs";
import { makeJob } from "../job.mjs";
import { countriesOf } from "../location.mjs";
import { pool } from "../http.mjs";

// https://developers.smartrecruiters.com/docs/posting-api
// The list gives title, date and place; the text of each posting needs one more request, so it is
// only fetched for tech roles in a target country posted within the window, and at most MAX_DETAILS per board.
const API = "https://api.smartrecruiters.com/v1/companies";
const PAGE = 100;
const MAX_PAGES = 60; // 6,000 postings: more than the largest board seen (Bosch, about 3,900)
export const MAX_DETAILS = 250;

const placeOf = (l = {}) => {
  const parts = (l.fullLocation || [l.city, l.region, l.country].filter(Boolean).join(", "))
    .split(",").map((s) => s.trim()).filter(Boolean);
  if (l.remote) parts.push("Remote");
  return parts.join(", ");
};

export async function smartrecruiters(id, ctx) {
  const base = `${API}/${encodeURIComponent(id)}/postings`;
  const picked = [];
  let company = ctx.prettyName(id);
  let total = Infinity;
  for (let page = 0; page < MAX_PAGES && page * PAGE < total; page++) {
    const d = await ctx.getJSON(`${base}?limit=${PAGE}&offset=${page * PAGE}`);
    total = Number(d.totalFound) || 0;
    const rows = d.content || [];
    if (!rows.length) break;
    if (rows[0].company?.name) company = rows[0].company.name;
    for (const p of rows) {
      const ts = Date.parse(p.releasedDate);
      const location = placeOf(p.location);
      if (!ts || ts < ctx.cutoffMs || !isTechRole(p.name) || !countriesOf(location).length) continue;
      picked.push({ p, ts, location });
    }
  }
  if (total === 0) throw new Error("no postings: the company id may be wrong");
  picked.sort((a, b) => b.ts - a.ts);

  const jobs = [];
  await pool(picked, 4, async ({ p, ts, location }, i) => {
    let text = "", url = `https://jobs.smartrecruiters.com/${encodeURIComponent(id)}/${encodeURIComponent(p.id)}`;
    if (i < MAX_DETAILS) {
      try {
        const d = await ctx.getJSON(`${base}/${encodeURIComponent(p.id)}`, {}, { tries: 2 });
        const s = d.jobAd?.sections || {};
        text = ["jobDescription", "qualifications", "additionalInformation"].map((k) => plainText(s[k]?.text)).filter(Boolean).join(" ");
        if (d.postingUrl) url = d.postingUrl;
      } catch { /* keep the posting without its text */ }
    }
    const job = makeJob({ source: "sr", board: id, company, id: p.id, title: p.name, url, location, postedMs: ts, text, recordsFor: ctx.recordsFor });
    if (job) jobs.push(job);
  });
  return { jobs, ...(picked.length > MAX_DETAILS ? { partial: `text read for ${MAX_DETAILS} of ${picked.length} postings` } : {}) };
}
