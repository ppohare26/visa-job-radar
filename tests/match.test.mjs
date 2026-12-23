import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { profileFromText, yearsOfExperience, dateRanges, mergedMonths, sections, roleFamilies, scoreJob, rankJobs, grade } from "../site/match.js";

const NOW = new Date("2026-12-22T12:00:00Z");
const fixture = (n) => readFileSync(new URL(`./fixtures/resumes/${n}`, import.meta.url), "utf8");
const EXPECTED = JSON.parse(fixture("expected.json"));
const KINDS = ["backend", "frontend", "data", "ml", "devops"];

// ---------- The five sample resumes ----------
for (const kind of KINDS) {
  test(`sample resume (${kind}): skills, years and kind of role`, () => {
    const p = profileFromText(fixture(`${kind}.txt`), NOW);
    const e = EXPECTED[kind];
    for (const s of e.skills) assert.ok(p.skills.includes(s), `finds ${s}`);
    for (const s of e.notSkills) assert.ok(!p.skills.includes(s), `doesn't invent ${s}`);
    assert.equal(p.years, e.years, "years");
    assert.equal(p.yearsSource, e.yearsSource, "where the years came from");
    assert.equal(p.families[0], e.family, "main kind of role");
  });
}

test("the profile keeps no resume text", () => {
  const p = profileFromText(fixture("backend.txt"), NOW);
  assert.deepEqual(Object.keys(p).sort(), ["families", "manages", "skills", "years", "yearsSource"]);
  assert.equal(typeof p.manages, "boolean");
  assert.ok(!JSON.stringify(p).includes("Shelfwise"), "no employer names");
  assert.ok(!JSON.stringify(p).includes("@"), "no email");
});

// ---------- Years ----------
test("dateRanges reads the common resume date formats", () => {
  const months = (t) => dateRanges(t, NOW).map(([a, b]) => b - a);
  assert.deepEqual(months("Jan 2020 – Dec 2020"), [11]);
  assert.deepEqual(months("01/2020 - 07/2022"), [30]);
  assert.deepEqual(months("2019 – 2021"), [35], "a bare year range runs Jan to Dec");
  assert.deepEqual(months("March 2022 - Present"), [57]);
  assert.deepEqual(months("Sept 2023 – Present"), [39]);
  assert.deepEqual(months("June 2021 to current"), [66]);
  assert.deepEqual(months("Founded in 1999. Phone 2020-2021-555"), [23], "only plausible ranges");
  assert.deepEqual(months("2030 – 2031"), [], "future ranges ignored");
});

test("mergedMonths counts overlapping jobs once", () => {
  assert.equal(mergedMonths([[0, 12], [6, 24], [30, 36]]), 30);
  assert.equal(mergedMonths([]), 0);
});

test("sections: Education dates are kept apart from Experience", () => {
  const s = sections("Experience\nAcme 2020 – 2022\n\nEDUCATION:\nB.S. 2014 – 2018\n");
  assert.match(s.experience, /2020/);
  assert.doesNotMatch(s.experience, /2014/);
  assert.match(s.education, /2014/);
});

test("yearsOfExperience: a stated number wins, then Experience dates, ignoring Education", () => {
  assert.deepEqual(yearsOfExperience("Engineer with 6+ years of experience.\nExperience\nAcme 2024 – Present", NOW), { years: 6, source: "stated" });
  assert.deepEqual(yearsOfExperience("Experience\nAcme Jan 2022 – Dec 2025\nEducation\nB.S. 2010 – 2014", NOW), { years: 4, source: "dates" });
  assert.deepEqual(yearsOfExperience("No dates here at all", NOW), { years: 0, source: "none" });
  assert.equal(yearsOfExperience("Founded 100 years ago. 200 years of history.", NOW).source, "none", "absurd numbers are not a claim");
});

test("roleFamilies: titles weigh more than skills, and full-stack needs both sides", () => {
  assert.deepEqual(roleFamilies(["React", "TypeScript", "Node.js", "PostgreSQL"], "Full-stack engineer"), ["fullstack", "backend"]);
  assert.deepEqual(roleFamilies(["Go", "Kafka", "PostgreSQL"], "Backend engineer"), ["backend"], "no frontend skills, so no full-stack");
  const both = roleFamilies(["Python", "Kubernetes", "Terraform", "AWS"], "Site Reliability Engineer, previously Backend Engineer");
  assert.ok(both.includes("devops") && both.includes("backend"), `two kinds of role: ${both}`);
  assert.deepEqual(roleFamilies([], "nothing useful"), ["backend"], "falls back to backend");
});

// ---------- Scoring ----------
const backend = { skills: ["Go", "Kafka", "PostgreSQL", "Redis", "Kubernetes", "AWS", "gRPC", "Payments"], years: 6, families: ["backend"] };
const job = (over = {}) => ({ title: "Senior Backend Engineer", family: "backend", level: "senior", yearsMin: 5, skills: ["Go", "Kafka", "PostgreSQL", "Redis", "Kubernetes"], posted: "2026-12-20", ...over });

test("scoreJob: a close match is an A, with parts that add up", () => {
  const s = scoreJob(job(), backend);
  assert.equal(s.grade, "A");
  assert.equal(s.total, s.parts.skills + s.parts.role + s.parts.experience);
  assert.equal(s.parts.skills, 60);
  assert.equal(s.parts.role, 25);
  assert.equal(s.parts.experience, 15);
  assert.deepEqual(s.missing, []);
});

test("scoreJob: a different kind of job ranks low", () => {
  const ios = scoreJob(job({ title: "Senior iOS Engineer", family: "mobile", skills: ["Swift", "iOS", "Objective-C"] }), backend);
  assert.ok(ios.total < 35, `iOS job scored ${ios.total}`);
  assert.equal(ios.grade, "–");
});

test("scoreJob: missing every skill named in the title halves the skill points", () => {
  const withTitle = scoreJob(job({ title: "Senior Java Engineer", skills: ["Java", "Kafka", "PostgreSQL"] }), backend);
  const without = scoreJob(job({ title: "Senior Backend Engineer", skills: ["Java", "Kafka", "PostgreSQL"] }), backend);
  assert.equal(withTitle.parts.skills, Math.round(without.parts.skills / 2));
});

test("scoreJob: experience fits the level and the years asked for", () => {
  assert.equal(scoreJob(job({ level: "intern", yearsMin: null }), backend).parts.experience, 0, "6 years → internship is a poor fit");
  assert.equal(scoreJob(job({ level: "principal", yearsMin: null }), backend).parts.experience, 0, "6 years → principal is a stretch too far");
  assert.equal(scoreJob(job({ level: "staff", yearsMin: 8 }), backend).parts.experience, 6, "a stretch scores a little");
  assert.equal(scoreJob(job({ yearsMin: 12 }), backend).parts.experience, 0);
  assert.equal(scoreJob(job({ yearsMin: null, level: "mid" }), backend).parts.experience, 10, "unknown years: neutral");
});

test("scoreJob: related kinds of role get partial credit", () => {
  assert.equal(scoreJob(job({ family: "fullstack" }), backend).parts.role, 15);
  assert.equal(scoreJob(job({ family: "devops" }), backend).parts.role, 8);
  assert.equal(scoreJob(job({ family: "frontend" }), backend).parts.role, 0);
  assert.equal(scoreJob(job({ family: "devops" }), { ...backend, families: ["backend", "devops"] }).parts.role, 20, "second kind of role");
});

test("grade thresholds are A ≥ 70, B ≥ 50, C ≥ 35", () => {
  assert.deepEqual([70, 69, 50, 49, 35, 34].map(grade), ["A", "B", "B", "C", "C", "–"]);
});

test("rankJobs: best fit first, then more of your skills, then newest", () => {
  const jobs = [
    job({ id: 1, family: "frontend", skills: ["React"], title: "Frontend Engineer" }),
    job({ id: 2, posted: "2026-12-01" }),
    job({ id: 3, posted: "2026-12-21" }),
    job({ id: 4, posted: "2026-12-01", skills: ["Go", "Kafka", "PostgreSQL", "Redis", "Kubernetes", "AWS", "gRPC"] }),
  ];
  assert.deepEqual(rankJobs(jobs, backend).map((r) => r.job.id), [4, 3, 2, 1]);
});

test("an A also needs a good experience fit; a stretch is at best a B", () => {
  const stretch = scoreJob(job({ level: "staff", yearsMin: 8 }), backend);
  assert.ok(stretch.total >= 70, `scores ${stretch.total}`);
  assert.equal(stretch.grade, "B");
  assert.equal(scoreJob(job({ yearsMin: null, level: "mid" }), backend).grade, "A", "unknown years is fine");
});

test("manager jobs only count experience if the resume shows managing people", () => {
  const mgr = job({ title: "Engineering Manager, Payments", level: "manager", yearsMin: 5 });
  assert.equal(scoreJob(mgr, backend).parts.experience, 3);
  assert.equal(scoreJob(mgr, { ...backend, manages: true }).parts.experience, 12);
  assert.equal(profileFromText("Engineering Manager at Acme. Managed a team of 8 engineers.").manages, true);
  assert.equal(profileFromText("Backend engineer. Managed Kafka clusters.").manages, false);
});

test("skill share counts up to 10 of a job's skills", () => {
  const ten = ["Go", "Kafka", "PostgreSQL", "Redis", "Kubernetes", "AWS", "gRPC", "Payments", "Java", "Spark"];
  assert.equal(scoreJob(job({ skills: ten }), backend).parts.skills, 48, "8 of 10");
  assert.equal(scoreJob(job({ skills: ["Go", "Kafka"] }), backend).parts.skills, 30, "2 of at least 4");
});

test("job kind from title: explicit backend wins, security before infrastructure", async () => {
  const { titleFamily } = await import("../site/skills.js");
  assert.equal(titleFamily("Backend Engineer, Identity"), "backend");
  assert.equal(titleFamily("Backend Engineer, ML Platform"), "backend");
  assert.equal(titleFamily("Security Engineer, Infrastructure Security"), "security");
  assert.equal(titleFamily("Software Engineer, Crypto Platform"), "devops", "crypto is not cryptography");
  assert.equal(titleFamily("Machine Learning Engineer"), "ml");
});

test("domain skills: benefits text doesn't make a job 'Healthcare'", async () => {
  const { findSkills } = await import("../site/skills.js");
  assert.ok(!findSkills("We offer competitive pay, generous time off, healthcare, and a retirement plan.").includes("Healthcare"));
  assert.ok(findSkills("We build software for healthcare providers.").includes("Healthcare"));
  assert.ok(findSkills("NLP models for clinical notes").includes("Healthcare"));
});

test("an A needs at least 3 of the job's skills, not just two generic ones", () => {
  const profile = { skills: ["REST APIs", "CI/CD", "Python"], years: 8, families: ["backend"], manages: false };
  const job = { title: "Lead Salesforce Developer", family: "backend", level: "staff", yearsMin: 8, skills: ["REST APIs", "CI/CD", "Apex", "SOQL"] };
  const two = scoreJob(job, profile);
  assert.ok(two.total >= 70, `score ${two.total} would be an A on points alone`);
  assert.equal(two.grade, "B");
  const three = scoreJob({ ...job, skills: ["REST APIs", "CI/CD", "Python", "SOQL"] }, profile);
  assert.equal(three.grade, "A");
});
