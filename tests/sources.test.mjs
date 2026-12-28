import { test } from "node:test";
import assert from "node:assert/strict";
import { greenhouse } from "../scanner/lib/sources/greenhouse.mjs";
import { lever } from "../scanner/lib/sources/lever.mjs";
import { ashby } from "../scanner/lib/sources/ashby.mjs";
import { workday } from "../scanner/lib/sources/workday.mjs";
import { makePacer } from "../scanner/lib/pacer.mjs";
import { fakeFetch, ctxFor, iso, daysAgo } from "./helpers.mjs";

const DESC = "&lt;p&gt;Build payment APIs in Go, Kafka and PostgreSQL on Kubernetes. 5+ years of experience. We sponsor visas.&lt;/p&gt;";

test("greenhouse: keeps recent tech jobs in target countries and reads the description", async () => {
  const { fetchImpl } = fakeFetch([
    [/boards\/acme$/, { name: "Acme, Inc." }],
    ["/boards/acme/jobs", { jobs: [
      { id: 1, title: "Senior Backend Engineer", absolute_url: "https://boards.greenhouse.io/acme/jobs/1", location: { name: "New York, NY" }, first_published: iso(2), content: DESC },
      { id: 2, title: "Account Executive", absolute_url: "https://x/2", location: { name: "New York, NY" }, first_published: iso(1), content: "" },
      { id: 3, title: "Software Engineer", absolute_url: "https://x/3", location: { name: "Bengaluru, India" }, first_published: iso(1), content: "" },
      { id: 4, title: "Software Engineer", absolute_url: "https://x/4", location: { name: "Austin, TX" }, first_published: iso(45), content: "" },
    ] }],
  ]);
  const { jobs } = await greenhouse("acme", await ctxFor(fetchImpl));
  assert.equal(jobs.length, 1, "drops sales, non-target country and old postings");
  const j = jobs[0];
  assert.equal(j.id, "gh:acme:1");
  assert.equal(j.company, "Acme", "legal suffix removed");
  assert.deepEqual(j.countries, ["USA"]);
  assert.equal(j.posted, new Date(daysAgo(2)).toISOString().slice(0, 10));
  assert.equal(j.sponsorship, "yes");
  assert.equal(j.yearsMin, 5);
  assert.equal(j.family, "backend");
  assert.equal(j.level, "senior");
  for (const s of ["Go", "Kafka", "PostgreSQL", "Kubernetes"]) assert.ok(j.skills.includes(s), s);
  assert.equal(j.described, true);
});

test("greenhouse: a missing board name falls back to the slug", async () => {
  const { fetchImpl } = fakeFetch([["/boards/acme/jobs", { jobs: [] }]]);
  const r = await greenhouse("acme", await ctxFor(fetchImpl));
  assert.deepEqual(r.jobs, []);
});

test("lever: reads lists and locations", async () => {
  const { fetchImpl } = fakeFetch([["api.lever.co/v0/postings/acme", [
    { id: "a1", text: "Platform Engineer", hostedUrl: "https://jobs.lever.co/acme/a1", createdAt: daysAgo(3),
      categories: { location: "Toronto, ON", allLocations: ["Toronto, ON", "Remote - Canada"] },
      descriptionPlain: "Run Kubernetes clusters.", lists: [{ text: "Requirements", content: "<li>3+ years of experience with Terraform</li>" }], additionalPlain: "" },
    { id: "a2", text: "Platform Engineer", hostedUrl: "https://x", createdAt: daysAgo(90), categories: { location: "Toronto, ON" } },
  ]]]);
  const { jobs } = await lever("acme", await ctxFor(fetchImpl));
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].countries, ["Canada"]);
  assert.equal(jobs[0].remote, true);
  assert.equal(jobs[0].yearsMin, 3);
  assert.ok(jobs[0].skills.includes("Terraform"));
  assert.equal(jobs[0].sponsorship, "unknown", "Acme is on the US list only, and this job is in Canada");
  assert.equal(jobs[0].records, undefined, "no record is attached when there is none");
});

test("ashby: skips unlisted jobs, adds remote country and compensation", async () => {
  const { fetchImpl } = fakeFetch([["posting-api/job-board/acme", { jobs: [
    { id: "x1", title: "Software Engineer, Data", jobUrl: "https://jobs.ashbyhq.com/acme/x1", publishedAt: iso(1), location: "Remote",
      isRemote: true, address: { postalAddress: { addressCountry: "United States" } }, isListed: true,
      descriptionPlain: "Python and Spark.", compensation: { compensationTierSummary: "$150K – $190K" } },
    { id: "x2", title: "Software Engineer", jobUrl: "https://x", publishedAt: iso(1), location: "London", isListed: false, descriptionPlain: "" },
  ] }]]);
  const { jobs } = await ashby("acme", await ctxFor(fetchImpl));
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].countries, ["USA"]);
  assert.equal(jobs[0].salary, "$150K – $190K");
  assert.equal(jobs[0].sponsorship, "likely", "silent posting, company on the official list of the job's country");
  assert.deepEqual(jobs[0].records, [{ country: "USA", text: "12 H-1B approvals in FY2023 (USCIS)" }]);
});

const WD = { name: "Acme", host: "acme.wd1.myworkdayjobs.com", tenant: "acme", site: "Careers" };
const wdPost = (n, days, extra = {}) => ({ title: `Software Engineer ${n}`, externalPath: `/job/Austin-TX/Software-Engineer_R${n}`, postedOn: days === 0 ? "Posted Today" : `Posted ${days} Days Ago`, locationsText: "Austin, TX", ...extra });

test("workday: pages newest-first and stops at postings older than the cutoff", async () => {
  const pages = [
    Array.from({ length: 20 }, (_, i) => wdPost(i, 1)),
    Array.from({ length: 20 }, (_, i) => wdPost(20 + i, 31 + i)),
  ];
  const { fetchImpl, calls } = fakeFetch([
    ["/wday/cxs/acme/Careers/jobs", ({ body }) => ({ total: 999, jobPostings: pages[body.offset / 20] || [] })],
    ["/wday/cxs/acme/Careers/job/", { jobPostingInfo: { jobDescription: "<p>Go and Redis. We will not sponsor visas.</p>", location: "Austin, TX", canApply: true } }],
  ]);
  const ctx = await ctxFor(fetchImpl, { workday: { queries: [{ q: "engineer", pages: 10 }], maxDetails: 5 } });
  const r = await workday(WD, ctx);
  const listCalls = calls.filter((c) => c.method === "POST");
  assert.equal(listCalls.length, 2, "stops after the page where every posting is too old");
  assert.equal(r.jobs.length, 20);
  assert.equal(r.details, 5, "descriptions are capped");
  const described = r.jobs.filter((j) => j.described);
  assert.equal(described.length, 5);
  assert.ok(described.every((j) => j.sponsorship === "no"));
  assert.equal(r.jobs[0].url, "https://acme.wd1.myworkdayjobs.com/en-US/Careers/job/Austin-TX/Software-Engineer_R0");
});

test("workday: skips postings that can no longer be applied to", async () => {
  const { fetchImpl } = fakeFetch([
    ["/jobs", { jobPostings: [wdPost(1, 0)] }],
    ["/job/", { jobPostingInfo: { jobDescription: "x", canApply: false } }],
  ]);
  const r = await workday(WD, await ctxFor(fetchImpl, { workday: { queries: [{ q: "engineer", pages: 1 }] } }));
  assert.equal(r.jobs.length, 0);
});

test("workday: a refusal (429) is retried after a longer pause", async () => {
  const { fetchImpl, calls } = fakeFetch([
    ["/jobs", ({ n }) => (n === 1 ? { __status: 429 } : { jobPostings: [wdPost(1, 0)] })],
    ["/job/", { jobPostingInfo: { jobDescription: "Kafka", canApply: true } }],
  ]);
  const pacer = makePacer({ sleep: async () => {}, minGapMs: 100 });
  const r = await workday(WD, await ctxFor(fetchImpl, { workdayPacer: pacer, workday: { queries: [{ q: "engineer", pages: 1 }] } }));
  assert.equal(r.jobs.length, 1);
  assert.equal(calls.filter((c) => c.method === "POST").length, 2, "listing retried once");
  assert.equal(pacer.stats.refusals, 1);
  assert.ok(pacer.stats.maxGapMs >= 200, "pause doubled after the refusal");
});

test("workday: if Workday keeps refusing part-way, the board keeps what it found", async () => {
  const { fetchImpl } = fakeFetch([
    ["/jobs", ({ body }) => (body.offset === 0 ? { jobPostings: Array.from({ length: 20 }, (_, i) => wdPost(i, 2)) } : { __status: 429 })],
    ["/job/", { jobPostingInfo: { jobDescription: "Kafka", canApply: true } }],
  ]);
  const r = await workday(WD, await ctxFor(fetchImpl, { workday: { queries: [{ q: "engineer", pages: 5 }], attempts: 2 } }));
  assert.equal(r.jobs.length, 20, "keeps the first page");
  assert.match(r.partial, /listing stopped early/);
});

test("workday: a board that refuses from the start fails", async () => {
  const { fetchImpl } = fakeFetch([["/jobs", { __status: 429 }]]);
  await assert.rejects(workday(WD, await ctxFor(fetchImpl, { workday: { attempts: 2 } })), /refusing/);
});

test("workday: the board's own deadline stops it and it returns what it has", async () => {
  let t = 0;
  const pacer = makePacer({ sleep: async (ms) => { t += ms; }, now: () => t, minGapMs: 1000 });
  const { fetchImpl } = fakeFetch([
    ["/jobs", ({ body }) => ({ jobPostings: Array.from({ length: 20 }, (_, i) => wdPost(body.offset + i, 1)) })],
    ["/job/", { jobPostingInfo: { jobDescription: "Go", canApply: true } }],
  ]);
  // Deadline allows 3 requests (t = 0, 1000, 2000).
  const r = await workday(WD, await ctxFor(fetchImpl, { workdayPacer: pacer, boardDeadline: 2500, workday: { queries: [{ q: "engineer", pages: 10 }] } }));
  assert.equal(r.jobs.length, 60, "three listing pages");
  assert.match(r.partial, /time budget/);
  assert.equal(pacer.stats.requests, 3);
});

test("job links are always https (some companies list http:// career pages)", async () => {
  const { fetchImpl } = fakeFetch([["/boards/acme/jobs", { jobs: [
    { id: 9, title: "Software Engineer", absolute_url: "http://acme.example/careers/9", location: { name: "Austin, TX" }, first_published: iso(1), content: "Go" },
  ] }]]);
  const { jobs } = await greenhouse("acme", await ctxFor(fetchImpl));
  assert.equal(jobs[0].url, "https://acme.example/careers/9");
});
