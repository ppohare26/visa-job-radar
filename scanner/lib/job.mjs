// Builds the job record the website reads. One place, so every source produces the same shape.
import { findSkills, titleFamily, titleLevel } from "../../site/skills.js";
import { sponsorship, yearsRequired, salary, cleanCompany, nameKey } from "./classify.mjs";
import { countriesOf, isRemote } from "./location.mjs";

export const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * @returns the job, or null when it isn't in a target country.
 * `text` is the plain-text description ("" when the source didn't give one).
 */
export function makeJob({ source, board, company, id, title, url, location, postedMs, text, knownSponsors }) {
  const loc = String(location || "").trim();
  const countries = countriesOf(loc);
  if (!countries.length) return null;
  const body = text || "";
  const name = cleanCompany(company);
  // Known sponsors match on the company name, the name without a country suffix, or the board's slug.
  const keys = [nameKey(name), nameKey(name.replace(/\s+(USA|US|UK)$/i, "")), nameKey(board)];
  const sp = sponsorship(body, {
    knownSponsor: knownSponsors ? keys.some((k) => knownSponsors.has(k)) : false,
    inUSA: countries.includes("USA"),
  });
  return {
    id: `${source}:${board}:${id}`,
    source,
    title: String(title).replace(/\s+/g, " ").trim(),
    company: name,
    url: String(url || "").replace(/^http:\/\//i, "https://"),
    location: loc,
    countries,
    remote: isRemote(loc),
    posted: isoDay(postedMs),
    family: titleFamily(title),
    level: titleLevel(title),
    yearsMin: yearsRequired(body),
    skills: findSkills(`${title} ${body}`),
    salary: salary(body),
    sponsorship: sp.sponsorship,
    evidence: sp.evidence,
    described: body.length > 0,
  };
}
