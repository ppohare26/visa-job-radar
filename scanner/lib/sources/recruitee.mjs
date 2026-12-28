import { plainText, isTechRole } from "../classify.mjs";
import { makeJob } from "../job.mjs";

// https://docs.recruitee.com/reference/offers (public careers-site API: published offers only)
export async function recruitee(slug, ctx) {
  const d = await ctx.getJSON(`https://${encodeURIComponent(slug)}.recruitee.com/api/offers/`);
  const jobs = [];
  for (const o of d.offers || []) {
    const ts = Date.parse(o.published_at || o.created_at);
    if (!ts || ts < ctx.cutoffMs || (o.status && o.status !== "published") || !isTechRole(o.title)) continue;
    const places = (o.locations?.length ? o.locations : [o])
      .map((l) => [l.city, l.state_name || l.state, l.country].filter(Boolean).join(", ")).filter(Boolean);
    if (!places.length && o.location) places.push(o.location);
    if (o.remote) places.push(`Remote ${o.country || ""}`.trim());
    const job = makeJob({
      source: "rc", board: slug, company: o.company_name || ctx.prettyName(slug), id: o.id, title: o.title, url: o.careers_url,
      location: places.join("; "), postedMs: ts, text: [plainText(o.description), plainText(o.requirements)].filter(Boolean).join(" "),
      recordsFor: ctx.recordsFor,
    });
    if (!job) continue;
    const s = o.salary || {};
    if (!job.salary && s.min && s.currency) job.salary = `${s.currency} ${s.min}${s.max ? `–${s.max}` : ""}${s.period ? ` per ${s.period}` : ""}`.slice(0, 100);
    jobs.push(job);
  }
  return { jobs };
}
