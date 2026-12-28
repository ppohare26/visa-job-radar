import { plainText, isTechRole } from "../classify.mjs";
import { makeJob } from "../job.mjs";

// https://developer.personio.de/docs/retrieving-open-job-positions (public XML feed of open positions)
// Offices are city names only ("Munich"); a job whose city our location rules don't know is skipped, never guessed.
const tag = (xml, name) => {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1").trim() : "";
};
const unxml = (s) => plainText(s); // entities and tags → text

export function personioPositions(xml) {
  return [...String(xml).matchAll(/<position>([\s\S]*?)<\/position>/g)].map(([, p]) => ({
    id: tag(p, "id"),
    name: unxml(tag(p, "name")),
    office: unxml(tag(p, "office")),
    offices: [...tag(p, "additionalOffices").matchAll(/<office>([\s\S]*?)<\/office>/g)].map((m) => unxml(m[1])),
    subcompany: unxml(tag(p, "subcompany")),
    createdAt: tag(p, "createdAt"),
    html: tag(p, "jobDescriptionCombined")
      || [...p.matchAll(/<value>([\s\S]*?)<\/value>/g)].map((m) => m[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")).join(" "),
  }));
}

export async function personio(slug, ctx) {
  const host = `https://${encodeURIComponent(slug)}.jobs.personio.de`;
  const xml = await ctx.getText(`${host}/xml?language=en`);
  if (!/<workzag-jobs\b/.test(xml)) throw new Error("not a Personio job feed");
  const jobs = [];
  for (const p of personioPositions(xml)) {
    const ts = Date.parse(p.createdAt);
    if (!p.id || !ts || ts < ctx.cutoffMs || !isTechRole(p.name)) continue;
    const job = makeJob({
      source: "ps", board: slug, company: ctx.prettyName(slug), id: p.id, title: p.name, url: `${host}/job/${encodeURIComponent(p.id)}`,
      location: [p.office, ...p.offices].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join("; "),
      postedMs: ts, text: plainText(p.html), recordsFor: ctx.recordsFor,
    });
    if (job) jobs.push(job);
  }
  return { jobs };
}
