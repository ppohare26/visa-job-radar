// End-to-end tests of the website in a real headless browser:
// upload → results → track → reload, filters, details, CSV, "Copy for an AI chat", phone size, dark mode,
// accessibility (axe-core), and that the page loads nothing from other sites and breaks no CSP rule.
// Job data comes from a fixture made relative to today, so the tests don't depend on the daily scan.
//   npm run test:browser   (needs: npx playwright install chromium)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";
import { docx } from "./zip.mjs";
import { buildFeeds } from "../../scripts/feeds.mjs";

const RESUME = readFileSync(new URL("../fixtures/resumes/backend.txt", import.meta.url), "utf8");
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const J = (id, o) => ({
  id: `gh:${id}`, source: "gh", title: "Backend Engineer", company: "Acme", url: `https://jobs.example/${id}`, location: "Austin, TX",
  countries: ["USA"], remote: false, posted: day(1), family: "backend", level: "mid", yearsMin: null, skills: ["Python", "Django"],
  salary: null, sponsorship: "unknown", evidence: "", described: true, ...o,
});
const JOBS = [
  J("shopwave:1", { title: "Senior Backend Engineer (Python)", company: "Shopwave", level: "senior", yearsMin: 5, salary: "$150,000 - $190,000", sponsorship: "yes", evidence: "We offer visa sponsorship for this role.", skills: ["Python", "Django", "MySQL", "RabbitMQ", "Redis", "Docker"] }),
  J("cartly:2", { title: "Backend Developer", company: "Cartly", posted: day(2), sponsorship: "likely", skills: ["Python", "Flask", "FastAPI", "Elasticsearch", "Docker"],
    records: [{ country: "USA", text: "61 H-1B approvals in FY2023 (USCIS)" }] }),
  J("basketly:3", { title: "Software Engineer, Orders", company: "Basketly", posted: day(3), location: "New York, NY", skills: ["Python", "Django", "AWS", "Kafka"] }),
  J("novisa:4", { title: "Backend Engineer", company: "NoVisa Co", sponsorship: "no", evidence: "We are unable to sponsor visas for this role.", skills: ["Python", "Django", "MySQL"] }),
  J("londonly:5", { title: "Backend Engineer", company: "Londonly", location: "London, UK", countries: ["UK"], posted: day(2), sponsorship: "yes", evidence: "Visa sponsorship is available.", skills: ["Python", "Django", "MySQL"] }),
  J("berlino:6", { title: "Python Developer", company: "Berlino", location: "Berlin, Germany", countries: ["Germany"], posted: day(4), skills: ["Python", "Django"] }),
  J("pixel:7", { title: "Frontend Engineer", company: "Pixel", family: "frontend", sponsorship: "yes", skills: ["React", "TypeScript", "CSS"] }),
  J("intern:8", { title: "Software Engineering Intern", company: "Interny", level: "intern", skills: ["Python", "Django"] }),
  J("old:9", { title: "Backend Engineer", company: "Oldco", posted: day(20), skills: ["Python", "Django", "MySQL"] }),
  J("remote:10", { title: "Backend Engineer, Search", company: "Findly", location: "Remote - US", remote: true, sponsorship: "likely", skills: ["Python", "Elasticsearch", "Docker", "Redis"] }),
];
const META = { generatedAt: new Date(Date.now() - 3 * 36e5).toISOString(), jobs: JOBS.length, companies: 10,
  sponsorLists: { UK: { status: "ok", period: "24 Dec 2026" }, USA: { status: "ok", period: "FY2023" }, Canada: { status: "stale", period: "2025 Q1" }, Netherlands: { status: "missing" } } };

let browser, srv;
before(async () => { srv = await startServer(); browser = await chromium.launch(); });
after(async () => { await browser?.close(); srv?.server.close(); });

/** A fresh visitor (empty storage unless `storage` is passed), with the job data served from the fixture. */
async function visit({ jobs = JOBS, meta = META, rules, viewport, colorScheme = "light", context } = {}) {
  const ctx = context || await browser.newContext({ viewport: viewport || { width: 1280, height: 900 }, colorScheme });
  await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: srv.origin });
  const page = await ctx.newPage();
  const seen = { requests: [], errors: [], csp: [] };
  page.on("request", (r) => seen.requests.push(r.url()));
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  page.on("console", (m) => { if (m.type() === "error") seen.errors.push(m.text()); });
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => (window.__csp ||= []).push(`${e.violatedDirective} ${e.blockedURI}`)));
  await page.route("**/site/data/jobs.json", (r) => (jobs ? r.fulfill({ json: jobs }) : r.fulfill({ status: 404, body: "not found" })));
  await page.route("**/site/data/meta.json", (r) => (meta ? r.fulfill({ json: meta }) : r.fulfill({ status: 404, body: "" })));
  if (rules) await page.route("**/site/visa-rules.json", (r) => (typeof rules === "string" ? r.fulfill({ body: rules, contentType: "application/json" }) : r.fulfill({ json: rules })));
  await page.goto(`${srv.origin}/site/index.html`);
  await page.waitForSelector("body[data-ready=true]");
  return { ctx, page, seen };
}

async function clean(page, seen) {
  seen.csp.push(...((await page.evaluate(() => window.__csp)) || []));
  const outside = seen.requests.filter((u) => !u.startsWith(srv.origin) && !u.startsWith("data:") && !u.startsWith("blob:"));
  assert.deepEqual(outside, [], "no requests to other sites");
  assert.deepEqual(seen.csp, [], "no Content-Security-Policy violations");
  assert.deepEqual(seen.errors.filter((e) => !/404|Failed to load resource/.test(e)), [], "no script errors");
}

const rowIds = (page) => page.$$eval("#jobs tbody tr.job", (trs) => trs.map((t) => t.dataset.id));

async function upload(page, name, mimeType, buffer) {
  await page.setInputFiles("#file", { name, mimeType, buffer });
  await page.waitForFunction(() => /found \d+ skills/.test(document.querySelector("#file-status").textContent), null, { timeout: 30000 });
}

async function axe(page, label) {
  await page.addScriptTag({ url: `${srv.origin}/node_modules/axe-core/axe.min.js` });
  const r = await page.evaluate(() => window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } }));
  const v = r.violations.map((x) => `${x.id} (${x.impact}): ${x.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  assert.deepEqual(v, [], `${label}: accessibility violations`);
}

test("first visit: header shows the list's size and age; asks for a resume", async () => {
  const { ctx, page, seen } = await visit();
  assert.match(await page.textContent("#updated"), /10 open jobs from 10 companies · updated 3 h ago/);
  assert.match(await page.textContent("#empty"), /Add your resume/);
  assert.equal((await rowIds(page)).length, 0);
  assert.ok(await page.isDisabled("#csv"));
  await clean(page, seen);
  await ctx.close();
});

test("upload → results → track → reload → closed posting stays tracked", async () => {
  const { ctx, page, seen } = await visit();
  // A Word file, read in the browser.
  await upload(page, "resume.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx(RESUME));
  assert.match(await page.textContent("#file-status"), /resume\.docx: found 1\d skills and 8 years of experience/);
  const chips = await page.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent));
  for (const s of ["Python", "Django", "RabbitMQ", "MySQL"]) assert.ok(chips.includes(s), `profile has ${s}`);
  assert.equal(await page.inputValue("#years"), "8");
  assert.equal(await page.inputValue("#main-family"), "backend");

  // Results: best fit first; defaults are USA, 7 days, hide "won't sponsor", hide interns, fit A–B.
  let ids = await rowIds(page);
  assert.equal(ids[0], "gh:shopwave:1");
  assert.equal(await page.textContent("#jobs tbody tr.job:first-child .fit"), "A, 100 out of 100");
  for (const gone of ["gh:novisa:4", "gh:londonly:5", "gh:berlino:6", "gh:intern:8", "gh:old:9"]) assert.ok(!ids.includes(gone), `${gone} filtered out`);
  assert.match(await page.textContent("#summary"), /jobs? posted in the last 7 days in USA, best fit first/);

  // Filters
  await page.check("#countries input[value=UK]");
  assert.ok((await rowIds(page)).includes("gh:londonly:5"), "UK added");
  await page.selectOption("#visa", "any");
  assert.ok((await rowIds(page)).includes("gh:novisa:4"), "won't-sponsor shown when asked");
  await page.selectOption("#visa", "yes");
  assert.deepEqual((await rowIds(page)).sort(), ["gh:londonly:5", "gh:shopwave:1"]);
  await page.selectOption("#visa", "hide-no");
  await page.selectOption("#age", "30");
  assert.ok((await rowIds(page)).includes("gh:old:9"));
  await page.check("#remote-only");
  assert.deepEqual(await rowIds(page), ["gh:remote:10"]);
  await page.uncheck("#remote-only");
  await page.fill("#q", "basket");
  await page.waitForFunction(() => document.querySelectorAll("#jobs tbody tr.job").length === 1);
  assert.deepEqual(await rowIds(page), ["gh:basketly:3"]);
  await page.fill("#q", "zzz-nothing");
  await page.waitForSelector("#empty:not([hidden])");
  assert.match(await page.textContent("#empty"), /different search/);
  await page.fill("#q", "");
  await page.waitForFunction(() => document.querySelectorAll("#jobs tbody tr.job").length > 1);

  // Editing the profile changes the ranking straight away.
  await page.click('#chips button[aria-label="Remove Python"]');
  assert.ok(!(await page.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent))).includes("Python"));
  await page.fill("#skill-input", "python");
  await page.click("#add-skill");
  assert.ok((await page.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent))).includes("Python"), "skill added back, canonical name");

  // Details show the visa evidence and the score breakdown.
  await page.click('tr.job[data-id="gh:shopwave:1"] .toggle');
  const detail = await page.textContent("tr.detail");
  assert.match(detail, /We offer visa sponsorship for this role\./);
  assert.match(detail, /Skills 60\/60 · Kind of role 25\/25 · Experience 15\/15/);
  assert.doesNotMatch(detail, /Official sponsor records/, "no records section when there are none");
  // A "Likely" job shows the official record behind it, with its date.
  await page.click('tr.job[data-id="gh:cartly:2"] .toggle');
  const likely = await page.locator("tr.detail").filter({ hasText: "Official sponsor records" }).innerText();
  assert.match(likely, /USA: 61 H-1B approvals in FY2023 \(USCIS\)/);
  assert.match(likely, /official sponsor list of a country the job is in/);
  assert.match(await page.getAttribute('tr.job[data-id="gh:cartly:2"] .badge', "title"), /USA: 61 H-1B approvals in FY2023/);
  await page.click('tr.job[data-id="gh:cartly:2"] .toggle');
  // "How to read this" names the lists used today; stale and missing ones are left out.
  assert.equal(await page.textContent("#lists-used"), "UK register of licensed sponsors (24 Dec 2026) · USCIS H-1B employer data (FY2023)");
  assert.equal(await page.isVisible("#lists"), true);
  assert.equal(await page.getAttribute('tr.job[data-id="gh:shopwave:1"] .toggle', "aria-expanded"), "true");

  // Track two jobs.
  await page.selectOption('tr.job[data-id="gh:shopwave:1"] select.app', "Applied");
  await page.selectOption('tr.job[data-id="gh:cartly:2"] select.app', "Saved");
  assert.equal(await page.textContent("#n-mine"), "2");

  // Hide one, then unhide.
  await page.click('tr.job[data-id="gh:basketly:3"] .hide-btn');
  assert.ok(!(await rowIds(page)).includes("gh:basketly:3"));
  assert.equal(await page.textContent("#unhide"), "Unhide (1)");
  await page.click("#unhide");
  assert.ok((await rowIds(page)).includes("gh:basketly:3"));

  // Reload: profile, choices and tracking are remembered; the resume text is not stored.
  await page.reload();
  await page.waitForSelector("body[data-ready=true]");
  assert.equal(await page.inputValue("#years"), "8");
  assert.ok(await page.isChecked("#countries input[value=UK]"));
  assert.equal(await page.inputValue("#age"), "30");
  assert.equal(await page.inputValue('tr.job[data-id="gh:shopwave:1"] select.app'), "Applied");
  const stored = await page.evaluate(() => localStorage.getItem("vjr.v1"));
  assert.doesNotMatch(stored, /Taylor|Shelfwise|Trailhead|example\.com/, "no resume text saved");

  await page.click("#tab-mine");
  assert.deepEqual(await rowIds(page), ["gh:cartly:2", "gh:shopwave:1"], "most recently changed first");
  await page.click('tr.job[data-id="gh:shopwave:1"] .toggle');
  await page.fill("tr.detail textarea.app-note", "Referred by a friend");
  await clean(page, seen);

  // Next day: Shopwave's posting has closed. It stays in My applications.
  const { page: p2, seen: s2 } = await visit({ jobs: JOBS.filter((j) => j.id !== "gh:shopwave:1"), context: ctx });
  assert.ok(!(await rowIds(p2)).includes("gh:shopwave:1"), "gone from matches");
  await p2.click("#tab-mine");
  assert.deepEqual(await rowIds(p2), ["gh:cartly:2", "gh:shopwave:1"]);
  assert.match(await p2.textContent('tr.job[data-id="gh:shopwave:1"]'), /No longer listed/);
  await p2.click('tr.job[data-id="gh:shopwave:1"] .toggle');
  assert.equal(await p2.inputValue("tr.detail textarea.app-note"), "Referred by a friend");
  await p2.selectOption('tr.job[data-id="gh:cartly:2"] select.app', "");
  assert.deepEqual(await rowIds(p2), ["gh:shopwave:1"], "untracking removes it");
  await clean(p2, s2);
  await ctx.close();
});

test("PDF upload, CSV download and Copy for an AI chat", async () => {
  const { ctx, page, seen } = await visit();
  const maker = await ctx.newPage();
  await maker.setContent(`<pre style="font: 11pt Helvetica">${RESUME.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</pre>`);
  const pdf = await maker.pdf({ format: "Letter" });
  await maker.close();
  await upload(page, "resume.pdf", "application/pdf", pdf);
  assert.match(await page.textContent("#file-status"), /resume\.pdf: found 1\d skills and 8 years/);
  await page.selectOption('tr.job[data-id="gh:shopwave:1"] select.app', "Interviewing");

  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#csv")]);
  assert.match(dl.suggestedFilename(), /^visa-job-radar-matches-\d{4}-\d\d-\d\d\.csv$/);
  const csv = readFileSync(await dl.path(), "utf8");
  const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  assert.match(lines[0], /^"Fit","Score","Title","Company"/);
  assert.equal(lines.length - 1, (await rowIds(page)).length, "one line per job shown");
  assert.match(lines[1], /^"A","100","Senior Backend Engineer \(Python\)","Shopwave".*"Interviewing"/);

  await page.click("#prompt");
  await page.waitForSelector("#toast:not([hidden])");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(copied, /^I'm looking for a tech job in USA and need visa sponsorship\./);
  assert.match(copied, /8 years of experience/);
  assert.match(copied, /^1\. Senior Backend Engineer \(Python\) at Shopwave/m);
  assert.doesNotMatch(copied, /Taylor|Shelfwise/, "no resume text, only the profile");
  await clean(page, seen);
  await ctx.close();
});

test("errors: unreadable file, too-short paste, and a missing job list", async () => {
  const { ctx, page, seen } = await visit({ jobs: null, meta: null });
  assert.match(await page.textContent("#empty"), /isn't available right now/);
  assert.match(await page.textContent("#updated"), /unavailable/);
  await page.setInputFiles("#file", { name: "photo.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71]) });
  await page.waitForSelector("#file-status.error");
  assert.match(await page.textContent("#file-status"), /PDF, Word \(\.docx\) or text file/);
  await page.click(".paste summary");
  await page.fill("#paste", "hello");
  await page.click("#use-paste");
  assert.match(await page.textContent("#file-status"), /too short/);
  await page.fill("#paste", RESUME);
  await page.click("#use-paste");
  assert.match(await page.textContent("#file-status"), /Pasted text: found 1\d skills/);
  seen.errors = seen.errors.filter((e) => !/jobs\.json|meta\.json/.test(e));
  await clean(page, seen);
  await ctx.close();
});

test("phone-sized screen: no sideways scrolling, jobs show as cards, tracking works", async () => {
  const { ctx, page, seen } = await visit({ viewport: { width: 375, height: 740 } });
  await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
  const width = await page.evaluate(() => document.documentElement.scrollWidth);
  assert.ok(width <= 375, `page is ${width}px wide on a 375px screen`);
  assert.equal(await page.$eval("#jobs tbody tr.job", (tr) => getComputedStyle(tr).display), "grid", "rows are cards");
  assert.equal(await page.$eval("#jobs thead", (t) => t.getBoundingClientRect().height <= 1), true, "column headings hidden visually");
  await page.click('tr.job[data-id="gh:shopwave:1"] .toggle');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 375), "details fit too");
  await page.selectOption('tr.job[data-id="gh:shopwave:1"] select.app', "Saved");
  await page.click("#tab-mine");
  assert.deepEqual(await rowIds(page), ["gh:shopwave:1"]);
  const tap = await page.$eval('tr.job[data-id="gh:shopwave:1"] select.app', (s) => s.getBoundingClientRect().height);
  assert.ok(tap >= 24, `status control is ${tap}px tall`);
  await axe(page, "phone");
  await clean(page, seen);
  await ctx.close();
});

test("dark mode follows the device, the theme menu overrides it, and both pass accessibility checks", async () => {
  const { ctx, page, seen } = await visit({ colorScheme: "dark" });
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  assert.equal(await bg(), "rgb(11, 23, 38)", "dark by default on a dark device");
  await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
  await page.click('tr.job[data-id="gh:shopwave:1"] .toggle');
  await axe(page, "dark");
  await page.selectOption("#theme", "light");
  assert.equal(await bg(), "rgb(245, 248, 251)");
  await page.reload();
  await page.waitForSelector("body[data-ready=true]");
  assert.equal(await bg(), "rgb(245, 248, 251)", "choice remembered");
  await page.click('tr.job[data-id="gh:shopwave:1"] .toggle');
  await page.selectOption('tr.job[data-id="gh:shopwave:1"] select.app', "Saved");
  await axe(page, "light");
  await page.click("#tab-mine");
  await axe(page, "light, My applications");
  await clean(page, seen);
  await ctx.close();
});

test("keyboard: tabs move with arrow keys; Forget clears everything", async () => {
  const { ctx, page, seen } = await visit();
  await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
  await page.focus("#tab-matches");
  await page.keyboard.press("ArrowRight");
  assert.equal(await page.getAttribute("#tab-mine", "aria-selected"), "true");
  assert.equal(await page.evaluate(() => document.activeElement.id), "tab-mine");
  await page.keyboard.press("ArrowLeft");
  assert.equal(await page.getAttribute("#tab-matches", "aria-selected"), "true");

  page.once("dialog", (d) => d.accept());
  await Promise.all([page.waitForEvent("load"), page.click("#forget")]);
  await page.waitForSelector("body[data-ready=true]");
  assert.equal(await page.evaluate(() => localStorage.getItem("vjr.v1")), null);
  assert.match(await page.textContent("#empty"), /Add your resume/);
  await clean(page, seen);
  await ctx.close();
});

test("Details: pay vs. visa minimum, with sources, dates and the not-advice line", async () => {
  // The real rules file is served with the site.
  const real = await (await fetch(`${srv.origin}/site/visa-rules.json`)).json();
  assert.ok(real.rules.length >= 6);
  // The page compares with today's date, so the fixture moves the dates to be valid today.
  const fresh = { ...real, rules: real.rules.map((r) => ({ ...r, checked: day(1), ...(r.validUntil ? { validFrom: day(30), validUntil: day(-30) } : {}) })) };
  const old = real.rules.find((r) => r.country === "France");
  const rules = { ...fresh, rules: [...fresh.rules.filter((r) => r.country !== "France"), { ...old, checked: day(500) }] };
  const pay = [
    J("ukpay:11", { title: "Backend Engineer", company: "Payly", location: "London, UK", countries: ["UK"], salary: "£50,000 - £60,000", skills: ["Python", "Django", "MySQL"] }),
    J("ukusd:12", { title: "Backend Engineer", company: "Dollarco", location: "London, UK", countries: ["UK"], salary: "$150,000 - $200,000", skills: ["Python", "Django", "MySQL"] }),
    J("nlpay:13", { title: "Backend Engineer", company: "Amsterly", location: "Amsterdam, Netherlands", countries: ["Netherlands"], salary: "€60,000 - €65,000", skills: ["Python", "Django", "MySQL"] }),
    J("frpay:14", { title: "Backend Engineer", company: "Parisly", location: "Paris, France", countries: ["France"], salary: "€70,000", skills: ["Python", "Django", "MySQL"] }),
    J("hourly:15", { title: "Backend Engineer", company: "Hourly", location: "London, UK", countries: ["UK"], salary: "£50 - £70 per hour", skills: ["Python", "Django", "MySQL"] }),
  ];
  const { ctx, page, seen } = await visit({ jobs: [...JOBS, ...pay], rules });
  await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
  for (const c of ["UK", "Netherlands", "France"]) await page.check(`#countries input[value=${c}]`);
  const details = async (id) => {
    await page.click(`tr.job[data-id="gh:${id}"] .toggle`);
    const text = await page.locator(`tr.job[data-id="gh:${id}"] + tr.detail`).innerText();
    await page.click(`tr.job[data-id="gh:${id}"] .toggle`);
    return text;
  };

  const uk = await details("ukpay:11");
  assert.match(uk, /Pay vs\. visa minimum/);
  assert.match(uk, /UK, Skilled Worker visa:\s+Meets the minimum for most Skilled Worker jobs \(£41,700 a year\)\./);
  assert.match(uk, /Source: www\.gov\.uk, checked /);
  assert.match(uk, /A guide, not immigration advice/);
  await page.click('tr.job[data-id="gh:ukpay:11"] .toggle');
  assert.equal(await page.getAttribute('tr.detail a[href^="https://www.gov.uk"]', "rel"), "noopener noreferrer");
  await axe(page, "pay check in Details");
  await page.click('tr.job[data-id="gh:nlpay:13"] .toggle'); // meets and below side by side
  await page.emulateMedia({ colorScheme: "dark" });
  await axe(page, "pay check in Details, dark");
  await page.emulateMedia({ colorScheme: "light" });
  await page.click('tr.job[data-id="gh:nlpay:13"] .toggle');
  await page.click('tr.job[data-id="gh:ukpay:11"] .toggle');

  assert.match(await details("ukusd:12"), /The pay is in USD and this minimum is in GBP, so they aren't compared\./);
  assert.match(await details("hourly:15"), /Hourly pay isn't compared with a yearly minimum\./);
  const nl = await details("nlpay:13");
  assert.match(nl, /Below the minimum for highly skilled migrants aged 30 or older, and the EU Blue Card \(€71,304 a year\)\./);
  assert.match(nl, /Meets the minimum for highly skilled migrants under 30 \(€52,284 a year\)\./);
  assert.match(nl, /Source: ind\.nl/);
  assert.equal((nl.match(/Source:/g) || []).length, 1, "one source line for the four Dutch minimums");
  const fr = await details("frpay:14");
  assert.match(fr, /may be out of date: see the official page/, "an old amount gives a warning, not an answer");
  assert.doesNotMatch(fr, /Meets|Below/);
  // No pay, or a country without amounts: no pay-check section.
  assert.doesNotMatch(await details("londonly:5"), /Pay vs\. visa minimum/);
  await clean(page, seen);
  await ctx.close();
});

test("Details: a broken or missing rules file shows no pay check and breaks nothing", async () => {
  const pay = J("ukpay:11", { company: "Payly", location: "London, UK", countries: ["UK"], salary: "£50,000 - £60,000", skills: ["Python", "Django", "MySQL"] });
  const evil = { maxAgeDays: 400, rules: [{ country: "UK", scheme: "<img src=x onerror=window.__pwned=1>", name: "x", currency: "GBP", perYear: 1,
    note: "<script>window.__pwned=2</script>", source: "https://www.gov.uk/x", checked: new Date().toISOString().slice(0, 10) },
  { country: "UK", scheme: "s", name: "y", currency: "GBP", perYear: 1, note: "n", source: "javascript:window.__pwned=3", checked: "2026-12-01" }] };
  for (const rules of [evil, "{not json"]) {
    const { ctx, page, seen } = await visit({ jobs: [pay], rules });
    await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
    await page.check("#countries input[value=UK]");
    await page.click('tr.job[data-id="gh:ukpay:11"] .toggle');
    const d = await page.locator("tr.detail").innerText();
    if (typeof rules === "string") assert.doesNotMatch(d, /Pay vs\. visa minimum/);
    else { assert.match(d, /<img src=x onerror=window\.__pwned=1>/, "shown as text"); assert.equal(await page.$$eval("tr.detail a", (a) => a.filter((x) => x.href.startsWith("javascript")).length), 0); }
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    await clean(page, seen);
    await ctx.close();
  }
});

test("share link: copies the filters (skills only if ticked, never the resume) and restores them in a fresh browser", async () => {
  const { ctx, page, seen } = await visit();
  await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
  await page.check("#countries input[value=UK]");
  await page.selectOption("#visa", "likely");
  await page.selectOption("#age", "14");
  await page.selectOption("#fit", "C");
  await page.check("#remote-only");
  await page.uncheck("#hide-levels");
  await page.fill("#q", "search");
  await page.waitForTimeout(300);
  const want = async (p) => ({
    countries: await p.$$eval("#countries input:checked", (i) => i.map((x) => x.value)),
    visa: await p.inputValue("#visa"), age: await p.inputValue("#age"), fit: await p.inputValue("#fit"),
    remote: await p.isChecked("#remote-only"), levels: await p.isChecked("#hide-levels"), q: await p.inputValue("#q"),
  });
  const before = await want(page);
  const skills = await page.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent));

  await page.click("#share");
  const plain = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(plain, /^http:\/\/[^#]+\/site\/index\.html#c=/);
  assert.doesNotMatch(plain, /[&#]s=/, "no skills unless the box is ticked");
  await page.check("#share-skills");
  await page.click("#share");
  const withSkills = await page.evaluate(() => navigator.clipboard.readText());
  const sent = new URLSearchParams(withSkills.split("#")[1]);
  assert.deepEqual(sent.get("s").split("|").sort(), [...skills].sort());
  // Not one line of the resume is in either link.
  for (const line of RESUME.split("\n").map((l) => l.trim()).filter((l) => l.length > 12)) {
    for (const link of [plain, withSkills]) assert.ok(!decodeURIComponent(link.replace(/\+/g, " ")).includes(line), `resume line in link: ${line}`);
  }
  await clean(page, seen);
  await ctx.close();

  // A fresh browser (empty storage) opens the link: same filters, the link's skills, and a clean address.
  const fresh = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const p2 = await fresh.newPage();
  await p2.route("**/site/data/jobs.json", (r) => r.fulfill({ json: JOBS }));
  await p2.route("**/site/data/meta.json", (r) => r.fulfill({ json: META }));
  await p2.goto(withSkills);
  await p2.waitForSelector("body[data-ready=true]");
  assert.deepEqual(await want(p2), before, "the same filters");
  assert.deepEqual((await p2.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent))).sort(), [...skills].sort());
  assert.match(await p2.textContent("#toast"), /Opened a shared search, with its skills/);
  assert.equal(new URL(p2.url()).hash, "", "the # part is removed after reading");
  assert.ok((await rowIds(p2)).length > 0, "results show straight away");
  await p2.reload();
  await p2.waitForSelector("body[data-ready=true]");
  assert.deepEqual(await want(p2), before, "and they are remembered");
  // Someone with their own profile keeps it.
  await p2.fill("#skill-input", "Rust");
  await p2.click("#add-skill");
  const own = await p2.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent));
  await p2.goto(plain.replace(/#.*/, "#c=Canada&v=any&a=3&f=A&r=0&l=1&s=Go&y=2&k=frontend&m=0"));
  await p2.waitForSelector("body[data-ready=true]");
  assert.deepEqual(await p2.$$eval("#countries input:checked", (i) => i.map((x) => x.value)), ["Canada"]);
  assert.deepEqual(await p2.$$eval("#chips .chip", (c) => c.map((x) => x.firstChild.textContent)), own, "own profile kept");
  assert.match(await p2.textContent("#toast"), /your own profile was kept/);
  await fresh.close();
});

test("share link: a hostile link runs nothing and falls back to safe values", async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.route("**/site/data/jobs.json", (r) => r.fulfill({ json: JOBS }));
  await page.route("**/site/data/meta.json", (r) => r.fulfill({ json: META }));
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  const evil = encodeURIComponent('<img src=x onerror="window.__pwned=1">');
  await page.goto(`${srv.origin}/site/index.html#c=UK|${evil}&v=${evil}&q=${evil}&s=Go|${evil}&k=${evil}`);
  await page.waitForSelector("body[data-ready=true]");
  assert.equal(await page.evaluate(() => window.__pwned), undefined);
  assert.deepEqual(await page.$$eval("#countries input:checked", (i) => i.map((x) => x.value)), ["UK"]);
  assert.equal(await page.inputValue("#visa"), "hide-no");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("feeds page: linked from the site, lists the feeds, clean and accessible; feeds are served as XML", async () => {
  const { files } = buildFeeds(JOBS, META);
  const { ctx, page, seen } = await visit();
  await page.route("**/site/feeds/**", (r) => {
    const name = new URL(r.request().url()).pathname.split("/feeds/")[1] || "index.html";
    return files.has(name) ? r.fulfill({ body: files.get(name), contentType: name.endsWith(".xml") ? "application/rss+xml" : "text/html" }) : r.fulfill({ status: 404, body: "" });
  });
  await page.click("#feeds");
  await page.waitForSelector("h1");
  assert.match(await page.textContent("h1"), /Free job feeds/);
  assert.match(await page.textContent("#uk"), /UK 1 in the last 7 days/);
  await axe(page, "feeds page");
  for (const theme of ["dark"]) { await page.emulateMedia({ colorScheme: theme }); await axe(page, `feeds page, ${theme}`); }
  const xml = await page.evaluate(() => fetch("uk-backend.xml").then((r) => r.text()));
  assert.match(xml, /<title>Backend Engineer at Londonly<\/title>/);
  await clean(page, seen);
  await ctx.close();
});

test("harmful text in job data is shown as plain text and never runs", async () => {
  const evil = [
    J("evil:1", {
      id: `gh:evil:"]'><img src=x onerror=window.__pwned=9>`,
      title: `<img src=x onerror="window.__pwned=1">Backend Engineer`,
      company: `"><script>window.__pwned=2</script>`,
      location: `<svg onload="window.__pwned=3">Austin, TX`,
      evidence: `</blockquote><img src=x onerror="window.__pwned=4">We sponsor visas.`,
      sponsorship: "yes",
      salary: `<a href="javascript:window.__pwned=5">$1</a>`,
      level: `<i onmouseover="window.__pwned=6">x</i>`,
      skills: ["Python", "Django", `<b onmouseover="window.__pwned=7">MySQL</b>`],
      records: [{ country: `<img src=x onerror="window.__pwned=10">USA`, text: `</li><script>window.__pwned=11</script>H-1B` }],
    }),
    J("evil:2", { title: "Click me", company: "JsLink", url: "javascript:window.__pwned=8" }),
    J("evil:3", { title: "Plain http", company: "OldLink", url: "http://jobs.example/old" }),
  ];
  const { ctx, page, seen } = await visit({ jobs: [...JOBS, ...evil] });
  await upload(page, "resume.txt", "text/plain", Buffer.from(RESUME));
  await page.selectOption("#fit", "all");
  await page.selectOption("#visa", "any");
  await page.check("#remote-only"); await page.uncheck("#remote-only");
  const id = evil[0].id;
  const row = page.locator("tr.job").filter({ hasText: "Backend Engineer" }).filter({ hasText: "script" });
  assert.equal(await row.count(), 1, "the hostile job is listed, as text");
  assert.equal(await row.getAttribute("data-id"), id, "its id survives escaping");
  assert.match(await row.innerText(), /<img src=x onerror="window.__pwned=1">Backend Engineer/);
  await row.locator(".toggle").click();
  await row.locator("select.app").selectOption("Applied");
  await page.click("#tab-mine"); // Details stay open across tabs
  assert.match(await page.textContent("tr.detail"), /<\/blockquote><img src=x onerror="window.__pwned=4">We sponsor visas\./);
  assert.match(await page.textContent("tr.detail"), /<\/li><script>window.__pwned=11<\/script>H-1B/, "record text is shown as text");
  await page.hover("tr.job .badge");
  await page.click("#tab-matches");
  const injected = await page.$$eval("#jobs img, #jobs script, #jobs svg, #jobs [onerror], #jobs [onload], #jobs [onmouseover], #jobs a[href^='javascript']", (e) => e.length);
  assert.equal(injected, 0, "no elements from job data made it into the page");
  assert.equal(await page.evaluate(() => window.__pwned), undefined, "no code from job data ran");
  const ids = await rowIds(page);
  assert.ok(!ids.includes("gh:evil:2"), "a javascript: link is never shown");
  assert.ok(!ids.includes("gh:evil:3"), "plain http links are dropped by the page too (the scanner upgrades them)");
  await clean(page, seen);
  await ctx.close();
});

test("size and speed: small first load, readers only when needed, fast with 3,000 jobs", async () => {
  const many = Array.from({ length: 3000 }, (_, i) => J(`load:${i}`, {
    title: ["Backend Engineer", "Data Engineer", "Frontend Engineer", "Platform Engineer"][i % 4], company: `Company ${i % 300}`,
    posted: day(i % 30), skills: ["Python", "Django", "Go", "React", "AWS", "Kafka", "MySQL", "Docker"].filter((_, k) => (i + k) % 3),
    countries: [["USA"], ["UK"], ["Germany", "Europe (any)"], ["Canada"]][i % 4], sponsorship: ["yes", "likely", "unknown", "no"][i % 4],
  }));
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const bytes = {};
  page.on("response", async (r) => { try { bytes[new URL(r.url()).pathname] = (await r.body()).length; } catch { /* redirects */ } });
  await page.route("**/site/data/jobs.json", (r) => r.fulfill({ json: many }));
  await page.route("**/site/data/meta.json", (r) => r.fulfill({ json: { ...META, jobs: many.length } }));
  const t0 = Date.now();
  await page.goto(`${srv.origin}/site/index.html`);
  await page.waitForSelector("body[data-ready=true]");
  const ready = Date.now() - t0;
  const code = Object.entries(bytes).filter(([p]) => !p.includes("/data/"));
  const total = code.reduce((n, [, b]) => n + b, 0);
  assert.ok(total < 120_000, `first load is ${total} bytes of page code (budget 120 KB, uncompressed)`);
  assert.ok(!code.some(([p]) => p.includes("/vendor/")), "PDF and Word readers aren't loaded until needed");
  assert.ok(ready < 3000, `ready in ${ready} ms with 3,000 jobs`);

  const t1 = Date.now();
  await page.setInputFiles("#file", { name: "r.txt", mimeType: "text/plain", buffer: Buffer.from(RESUME) });
  await page.waitForFunction(() => /found \d+ skills/.test(document.querySelector("#file-status").textContent));
  const ranked = Date.now() - t1;
  assert.ok(ranked < 1500, `resume → ranked list in ${ranked} ms`);
  // Timed inside the page: the work the page does for two filter changes, without the test tool's own delays.
  const filtered = Math.round(await page.evaluate(() => {
    const t = performance.now();
    const age = document.querySelector("#age");
    age.value = "30";
    age.dispatchEvent(new Event("change", { bubbles: true }));
    const uk = document.querySelector("#countries input[value=UK]");
    uk.checked = true;
    uk.dispatchEvent(new Event("change", { bubbles: true }));
    return performance.now() - t;
  }));
  assert.ok(filtered < 300, `two filter changes in ${filtered} ms`);
  assert.ok((await page.$$("#jobs tbody tr.job")).length <= 50, "only the first 50 rows are drawn");
  console.log(`  budget: ${total} B page code, ready ${ready} ms, rank ${ranked} ms, filters ${filtered} ms`);
  await ctx.close();
});

test("privacy page loads cleanly and passes accessibility checks", async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const seen = { requests: [], errors: [], csp: [] };
  page.on("request", (r) => seen.requests.push(r.url()));
  page.on("pageerror", (e) => seen.errors.push(String(e)));
  await page.addInitScript(() => document.addEventListener("securitypolicyviolation", (e) => (window.__csp ||= []).push(e.violatedDirective)));
  await page.goto(`${srv.origin}/site/privacy.html`);
  assert.match(await page.textContent("h1"), /Privacy/);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 390));
  await axe(page, "privacy");
  await clean(page, seen);
  await ctx.close();
});
