// Builds the job record the website reads. One place, so every source produces the same shape.
import { findSkills, titleFamily, titleLevel } from "../../site/skills.js";
import { sponsorship, yearsRequired, salary, cleanCompany } from "./classify.mjs";
import { countriesOf, isRemote } from "./location.mjs";

export const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);

// Job boards are outside our control: every text field is cleaned of control characters and capped,
// so one odd posting can't bloat the data or break the page.
export const LIMITS = { title: 200, company: 100, location: 300, evidence: 400, salary: 100, record: 120 };
export function clip(value, max) {
  const s = String(value ?? "").replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** The posting's link as an https URL, or null if it isn't a web link at all (javascript:, data:, garbage). */
export function safeUrl(url) {
  try {
    const u = new URL(String(url || "").trim().replace(/^http:\/\//i, "https://"));
    return u.protocol === "https:" && u.hostname ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * @returns the job, or null when it isn't in a target country or has no usable https link.
 * `text` is the plain-text description ("" when the source didn't give one).
 */
export function makeJob({ source, board, company, id, title, url, location, postedMs, text, recordsFor }) {
  const loc = clip(location, LIMITS.location);
  const countries = countriesOf(loc);
  if (!countries.length) return null;
  const link = safeUrl(url);
  if (!link) return null;
  const body = text || "";
  const name = clip(cleanCompany(company), LIMITS.company);
  // The company on the official sponsor list of each country the job is in, by its name or board name.
  const records = recordsFor ? recordsFor([name, name.replace(/\s+(USA|US|UK)$/i, ""), board], countries)
    .map((r) => ({ country: r.country, text: clip(r.text, LIMITS.record) })) : [];
  const pay = salary(body);
  const sp = sponsorship(body, { onOfficialList: records.length > 0 });
  return {
    id: `${source}:${board}:${id}`,
    source,
    title: clip(title, LIMITS.title),
    company: name,
    url: link,
    location: loc,
    countries,
    remote: isRemote(loc),
    posted: isoDay(postedMs),
    family: titleFamily(title),
    level: titleLevel(title),
    yearsMin: yearsRequired(body),
    skills: findSkills(`${title} ${body}`),
    salary: pay ? clip(pay, LIMITS.salary) : null,
    sponsorship: sp.sponsorship,
    evidence: clip(sp.evidence, LIMITS.evidence),
    ...(records.length ? { records } : {}),
    described: body.length > 0,
  };
}
