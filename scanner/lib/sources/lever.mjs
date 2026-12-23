import { plainText, isTechRole } from "../classify.mjs";
import { makeJob } from "../job.mjs";

// https://github.com/lever/postings-api
export async function lever(slug, ctx) {
  const d = await ctx.getJSON(`https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`);
  const company = ctx.prettyName(slug);
  const jobs = [];
  for (const j of Array.isArray(d) ? d : []) {
    if (!j.createdAt || j.createdAt < ctx.cutoffMs || !isTechRole(j.text)) continue;
    const c = j.categories || {};
    const text = [j.descriptionPlain || plainText(j.description), ...(j.lists || []).map((l) => `${l.text}: ${plainText(l.content)}`), j.additionalPlain || plainText(j.additional)]
      .filter(Boolean).join(" ");
    const job = makeJob({
      source: "lv", board: slug, company, id: j.id, title: j.text, url: j.hostedUrl,
      location: [c.location, ...(c.allLocations || [])].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join("; "),
      postedMs: j.createdAt, text, knownSponsors: ctx.knownSponsors,
    });
    if (job) jobs.push(job);
  }
  return { jobs };
}
