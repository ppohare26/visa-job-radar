// Resume text → profile, and profile + job → fit score.
// Pure functions with no DOM and no network, shared by the website and the tests.

import { SKILLS, findSkills } from "./skills.js";

// ---------- Resume sections ----------
// Resumes are split into sections by their headings, so that dates under Education
// ("B.S. 2014 – 2018") aren't counted as work experience.
const HEADINGS = {
  experience: /^(work |professional |relevant |employment |career )?(experience|history|employment)( history)?$|^work$|^employment$/i,
  education: /^(education|academic( background)?|qualifications|degrees?|education (and|&) (training|certifications?))$/i,
  other: /^(skills|technical skills|core skills|summary|profile|about( me)?|objective|projects?|personal projects|side projects|certifications?|awards|publications|languages|interests|volunteer(ing)?|references|contact)$/i,
};

export function sections(text) {
  const out = { experience: [], education: [], other: [], unlabelled: [] };
  let current = "unlabelled";
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    const bare = line.replace(/[:\s]+$/, "").replace(/^[#*\s]+/, "");
    if (bare.length > 0 && bare.length <= 40) {
      const kind = Object.keys(HEADINGS).find((k) => HEADINGS[k].test(bare));
      if (kind) { current = kind; continue; }
    }
    out[current].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join("\n")]));
}

// ---------- Years of experience ----------
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?`;
const YEAR = String.raw`(?:19[89]\d|20[0-4]\d)`;
const POINT = String.raw`(?:(${MONTH})\s*,?\s*|(\d{1,2})\s*[/.-]\s*)?(${YEAR})`;
const RANGE = new RegExp(`${POINT}\\s*(?:-|–|—|to|until|till)\\s*(?:${POINT}|(present|current|now|today|date|ongoing))`, "gi");

const monthIndex = (name, num) => {
  if (name) return MONTHS.indexOf(name.toLowerCase().slice(0, 3));
  if (num) return Math.min(11, Math.max(0, Number(num) - 1));
  return null;
};

/** Date ranges as [startMonth, endMonth] counted in months since year 0. */
export function dateRanges(text, now = new Date()) {
  const nowM = now.getFullYear() * 12 + now.getMonth();
  const out = [];
  for (const m of String(text || "").matchAll(RANGE)) {
    const sm = monthIndex(m[1], m[2]);
    const start = Number(m[3]) * 12 + (sm ?? 0);
    let end;
    if (m[7]) end = nowM;
    else {
      const em = monthIndex(m[4], m[5]);
      end = Number(m[6]) * 12 + (em ?? 11); // "2019 – 2021" runs to the end of 2021
    }
    if (end >= start && end <= nowM + 1 && end - start <= 45 * 12) out.push([start, Math.min(end, nowM)]);
  }
  return out;
}

/** Total months covered by ranges, counting overlaps once. */
export function mergedMonths(ranges) {
  const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
  let total = 0;
  let cur = null;
  for (const r of sorted) {
    if (!cur || r[0] > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [...r]; }
    else cur[1] = Math.max(cur[1], r[1]);
  }
  if (cur) total += cur[1] - cur[0];
  return total;
}

/**
 * Years of professional experience.
 * 1. A stated claim such as "6+ years of experience" wins: people usually know.
 * 2. Otherwise, date ranges in the Experience section (or anywhere outside Education).
 * Returns { years, source: "stated" | "dates" | "none" }.
 */
export function yearsOfExperience(text, now = new Date()) {
  const claim = /(\d{1,2})\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:[a-z/&-]+\s+){0,4}?(?:experience|exp\.?)\b/gi;
  const claims = [...String(text || "").matchAll(claim)].map((m) => Number(m[1])).filter((n) => n >= 1 && n <= 45);
  if (claims.length) return { years: Math.max(...claims), source: "stated" };

  const s = sections(text);
  const scope = s.experience.trim() ? s.experience : [s.unlabelled, s.other].join("\n");
  const months = mergedMonths(dateRanges(scope, now));
  if (months > 0) return { years: Math.round(months / 12), source: "dates" };
  return { years: 0, source: "none" };
}

// ---------- Kind of role ----------
const SKILL_FAMILIES = Object.fromEntries(SKILLS.map(([name, , , fams]) => [name, fams]));
const TITLE_SIGNALS = {
  backend: /back[\s-]?end|server[\s-]side|api (developer|engineer)|platform engineer|distributed systems|software engineer/gi,
  frontend: /front[\s-]?end|ui (developer|engineer)|web developer|javascript developer/gi,
  fullstack: /full[\s-]?stack/gi,
  mobile: /\bios\b|android|mobile (developer|engineer)/gi,
  data: /data engineer|analytics engineer|data analyst|data scientist|bi (developer|analyst)|etl developer/gi,
  ml: /machine learning|ml engineer|ai engineer|deep learning|applied scientist|research scientist|mlops/gi,
  devops: /devops|\bsre\b|site reliability|platform engineer|cloud engineer|infrastructure engineer|systems engineer/gi,
  security: /security engineer|appsec|application security|security analyst|penetration tester/gi,
  qa: /\bqa\b|sdet|test automation|quality assurance|test engineer/gi,
  embedded: /embedded|firmware/gi,
};

/**
 * Up to three role families, strongest first. Each skill counts 1 for the families it signals;
 * each job-title mention counts 3. Full-stack also gets the smaller of the frontend and backend
 * scores, because real full-stack work shows up as both.
 */
export function roleFamilies(skills, text) {
  const score = {};
  for (const s of skills) for (const f of SKILL_FAMILIES[s] || []) score[f] = (score[f] || 0) + 1;
  for (const [f, re] of Object.entries(TITLE_SIGNALS)) score[f] = (score[f] || 0) + 3 * (String(text || "").match(re) || []).length;
  if (score.fullstack) score.fullstack += Math.min(score.frontend || 0, score.backend || 0);
  const ranked = Object.entries(score).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  if (!ranked.length) return ["backend"];
  const top = ranked[0][1];
  return ranked.filter(([, v]) => v >= top * 0.5).slice(0, 3).map(([f]) => f);
}

// Signs the person has managed people, so manager jobs can be ranked sensibly.
const MANAGES = /\b(engineering manager|people manager|managed (a |an )?(team|group)|manag(e|ed|ing) \d+ (engineers|people|reports)|direct reports|head of|director of|led a team of)\b/i;

/** Everything the matcher needs, from resume text. The text itself is not kept. */
// A resume is a few pages; anything past this is ignored, so a huge file can't freeze the page.
export const MAX_RESUME_CHARS = 100_000;

export function profileFromText(text, now = new Date()) {
  text = String(text || "").slice(0, MAX_RESUME_CHARS);
  const skills = findSkills(text);
  const { years, source } = yearsOfExperience(text, now);
  return { skills, years, yearsSource: source, families: roleFamilies(skills, text), manages: MANAGES.test(String(text || "")) };
}

// ---------- Fit score ----------
// Out of 100, per the proposal: skills up to 60, kind of role 25, experience up to 15.
export const GRADES = [["A", 70], ["B", 50], ["C", 35]];
export const grade = (total) => (GRADES.find(([, min]) => total >= min) || ["–"])[0];

export function scoreJob(job, profile) {
  const mine = new Set(profile.skills || []);
  const jobSkills = job.skills || [];
  const matched = jobSkills.filter((s) => mine.has(s));
  const missing = jobSkills.filter((s) => !mine.has(s));

  // Skills: share of the job's skills you have (counting up to 10 of them, so long lists don't dilute).
  const denom = Math.max(4, Math.min(jobSkills.length, 10));
  let skillPart = Math.min(1, matched.length / denom) * 60;
  // A skill in the job title ("iOS Engineer", "Go Developer") is the core of the job: missing all of them halves the skill points.
  const titleSkills = findSkills(job.title || "");
  if (titleSkills.length && !titleSkills.some((s) => mine.has(s))) skillPart *= 0.5;

  // Kind of role.
  const fams = profile.families || [];
  let rolePart = 0;
  if (fams.includes(job.family)) rolePart = fams[0] === job.family ? 25 : 20;
  else if (job.family === "fullstack" && (fams.includes("backend") || fams.includes("frontend"))) rolePart = 15;
  else if ((job.family === "backend" || job.family === "frontend") && fams.includes("fullstack")) rolePart = 15;
  else if (job.family === "devops" && fams.includes("backend")) rolePart = 8;
  else if (job.family === "data" && fams.includes("ml")) rolePart = 12;
  else if (job.family === "ml" && fams.includes("data")) rolePart = 12;

  // Experience: years asked for vs yours, then the level in the title.
  const y = Number(profile.years) || 0;
  let expPart;
  if (job.yearsMin == null) expPart = 10;
  else if (job.yearsMin <= y + 1 && job.yearsMin >= y - 6) expPart = 15;
  else if (job.yearsMin < y - 6) expPart = 8; // you're well past what it asks
  else if (job.yearsMin <= y + 3) expPart = 6; // a stretch
  else expPart = 0;
  const cap = { intern: y <= 1 ? 15 : 0, junior: y <= 3 ? 15 : 5, senior: y >= 4 ? 15 : y >= 2 ? 6 : 2, staff: y >= 7 ? 15 : y >= 5 ? 6 : 0, principal: y >= 10 ? 15 : y >= 8 ? 6 : 0, manager: y >= 6 ? 12 : 3 }[job.level];
  if (cap !== undefined) expPart = Math.min(expPart, cap);
  if (job.level === "manager" && !profile.manages) expPart = Math.min(expPart, 3);

  const total = Math.round(skillPart + rolePart + expPart);
  // An A means "apply": it also needs a good (or unknown) experience fit and at least 3 of the job's
  // skills (two generic ones such as "REST APIs" and "CI/CD" aren't enough). Otherwise it's at best a B.
  let g = grade(total);
  if (g === "A" && (expPart < 10 || matched.length < 3)) g = "B";
  return { total, grade: g, matched, missing, parts: { skills: Math.round(skillPart), role: rolePart, experience: expPart } };
}

/** Scores and sorts jobs: best fit first, then more of your skills, then newest. */
export function rankJobs(jobs, profile) {
  return jobs
    .map((job) => ({ job, score: scoreJob(job, profile) }))
    .sort((a, b) => b.score.total - a.score.total
      || b.score.matched.length - a.score.matched.length
      || String(b.job.posted).localeCompare(String(a.job.posted)));
}
