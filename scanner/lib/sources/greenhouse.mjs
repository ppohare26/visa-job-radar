import { plainText, isTechRole } from "../classify.mjs";
import { makeJob } from "../job.mjs";

// https://developers.greenhouse.io/job-board.html
export async function greenhouse(slug, ctx) {
  const base = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}`;
  let company = ctx.prettyName(slug);
  try {
    const b = await ctx.getJSON(base, {}, { tries: 1 });
    if (b?.name) company = b.name;
  } catch { /* the name is optional */ }
  const d = await ctx.getJSON(`${base}/jobs?content=true`);
  const jobs = [];
  for (const j of d.jobs || []) {
    const ts = Date.parse(j.first_published || j.updated_at);
    if (!ts || ts < ctx.cutoffMs || !isTechRole(j.title)) continue;
    const job = makeJob({
      source: "gh", board: slug, company, id: j.id, title: j.title, url: j.absolute_url,
      location: [j.location?.name, ...(j.offices || []).map((o) => o.location || o.name)].filter(Boolean).join("; "),
      postedMs: ts, text: plainText(j.content), knownSponsors: ctx.knownSponsors,
    });
    if (job) jobs.push(job);
  }
  return { jobs };
}
