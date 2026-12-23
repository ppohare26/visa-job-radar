import { plainText, isTechRole } from "../classify.mjs";
import { makeJob } from "../job.mjs";

// https://developers.ashbyhq.com/docs/public-job-posting-api
export async function ashby(slug, ctx) {
  const d = await ctx.getJSON(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}?includeCompensation=true`);
  const company = ctx.prettyName(slug);
  const jobs = [];
  for (const j of d.jobs || []) {
    const ts = Date.parse(j.publishedAt);
    if (!ts || ts < ctx.cutoffMs || j.isListed === false || !isTechRole(j.title)) continue;
    const locs = [j.location, ...(j.secondaryLocations || []).map((s) => s.location)];
    if (j.isRemote) locs.push(`Remote ${j.address?.postalAddress?.addressCountry || ""}`.trim());
    const job = makeJob({
      source: "ab", board: slug, company, id: j.id, title: j.title, url: j.jobUrl,
      location: locs.filter(Boolean).join("; "), postedMs: ts,
      text: j.descriptionPlain || plainText(j.descriptionHtml), knownSponsors: ctx.knownSponsors,
    });
    if (!job) continue;
    if (!job.salary && j.compensation?.compensationTierSummary) job.salary = j.compensation.compensationTierSummary;
    jobs.push(job);
  }
  return { jobs };
}
