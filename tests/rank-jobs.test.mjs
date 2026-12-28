// The job-search agent: its ranking script (scripts/rank-jobs.mjs) and the agent file itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { docx } from "./browser/zip.mjs";
import { docxText, readResume, parseArgs, makeProfile, rank, loadData, SITE } from "../scripts/rank-jobs.mjs";

const RESUME = readFileSync(new URL("./fixtures/resumes/backend.txt", import.meta.url), "utf8");
const RULES = JSON.parse(readFileSync(new URL("../site/visa-rules.json", import.meta.url), "utf8"));
const NOW = new Date("2026-12-28T12:00:00Z");
const day = (n) => new Date(NOW - n * 864e5).toISOString().slice(0, 10);
const J = (id, o) => ({ id: `gh:${id}`, source: "gh", title: "Senior Backend Engineer", company: "Acme", url: `https://jobs.example/${id}`, location: "London, UK",
  countries: ["UK"], remote: false, posted: day(1), family: "backend", level: "senior", yearsMin: 5, skills: ["Python", "Django", "MySQL", "Redis"],
  salary: null, sponsorship: "yes", evidence: "We offer visa sponsorship.", ...o });
const JOBS = [
  J("uk:1", { salary: "£60,000 - £70,000" }),
  J("uk:2", { sponsorship: "no", evidence: "We can't sponsor." }),
  J("nl:3", { countries: ["Netherlands"], location: "Amsterdam", sponsorship: "likely", evidence: "", records: [{ country: "Netherlands", text: "Recognised sponsor (IND, 1 Dec 2026)" }] }),
  J("us:4", { countries: ["USA"], location: "Austin, TX" }),
  J("old:5", { posted: day(20) }),
  J("bad:6", { url: "javascript:alert(1)" }),
];
const DATA = { jobs: JOBS, meta: { generatedAt: NOW.toISOString() } };

test("reads Word resumes without any library, and text files", () => {
  assert.match(docxText(docx(RESUME)), /Python/);
  const dir = mkdtempSync(join(tmpdir(), "vjr-"));
  writeFileSync(join(dir, "cv.docx"), docx(RESUME));
  writeFileSync(join(dir, "cv.txt"), RESUME);
  writeFileSync(join(dir, "cv.pdf"), "%PDF-1.4");
  assert.equal(readResume(join(dir, "cv.txt")), RESUME);
  assert.deepEqual(makeProfile(readResume(join(dir, "cv.docx"))).profile, makeProfile(RESUME).profile, "Word and text give the same profile");
  assert.throws(() => readResume(join(dir, "cv.pdf")), /--stdin/);
  assert.throws(() => docxText(Buffer.from("not a zip at all, just some text here")), /doesn't look like a Word/);
});

test("options: defaults, corrections and bad input", () => {
  assert.deepEqual(parseArgs(["--resume", "a.txt"]), { top: 15, data: SITE, resume: "a.txt" });
  const o = parseArgs(["--stdin", "--countries", "UK, Netherlands", "--visa", "likely", "--age", "14", "--fit", "C", "--remote", "--levels", "--top", "500"]);
  assert.deepEqual([o.countries, o.visa, o.age, o.fit, o.remoteOnly, o.hideLevels, o.top], [["UK", "Netherlands"], "likely", 14, "C", true, false, 100]);
  assert.throws(() => parseArgs([]), /--resume <file> or --stdin/);
  assert.throws(() => parseArgs(["--resume"]), /needs a value/);
  assert.throws(() => parseArgs(["--resume", "a", "--upload"]), /Unknown option/);
  const p = makeProfile(RESUME, { years: 3, families: ["data", "nonsense"], addSkills: ["go", "Kafka", "Underwater basket weaving"] });
  assert.equal(p.profile.years, 3);
  assert.deepEqual(p.profile.families, ["data"]);
  assert.ok(p.profile.skills.includes("Go") && p.profile.skills.includes("Kafka"), "skills are matched to the site's names");
  assert.deepEqual(p.unknownSkills, ["Underwater basket weaving"]);
});

test("ranking uses the site's filters, fit, visa facts and pay check", () => {
  const r = rank(RESUME, DATA, RULES, { countries: ["UK", "Netherlands"], fit: "all" }, NOW);
  assert.equal(r.data.jobs, 5, "the unsafe link is dropped");
  assert.deepEqual(r.jobs.map((j) => j.url), ["https://jobs.example/uk:1", "https://jobs.example/nl:3"]);
  assert.equal(r.removedBy.visa, 1, "won't-sponsor hidden by default");
  assert.equal(r.removedBy.age, 1);
  assert.equal(r.removedBy.country, 1);
  const uk = r.jobs[0];
  assert.equal(uk.visa.label, "Sponsors");
  assert.equal(uk.visa.evidence, "We offer visa sponsorship.");
  assert.deepEqual(uk.payVsVisaMinimum.map((c) => c.result), ["meets"]);
  assert.match(uk.payVsVisaMinimum[0].source, /^https:\/\/www\.gov\.uk\//);
  assert.ok(uk.fit.youHave.includes("Python") && uk.fit.grade && uk.fit.total > 0);
  const nl = r.jobs[1];
  assert.equal(nl.visa.label, "Likely");
  assert.match(nl.visa.officialRecords, /Recognised sponsor \(IND, 1 Dec 2026\)/);
  assert.equal(rank(RESUME, DATA, RULES, { countries: ["UK"], visa: "any", fit: "all" }, NOW).jobs.length, 2, "--visa any shows won't-sponsor too");
  assert.equal(rank(RESUME, DATA, RULES, { countries: ["UK", "Netherlands", "USA"], fit: "all", top: 1 }, NOW).jobs.length, 1);
});

test("the output never contains the resume text", () => {
  const r = JSON.stringify(rank(RESUME, DATA, RULES, { countries: ["UK", "Netherlands"], fit: "all" }, NOW));
  for (const line of RESUME.split("\n").map((l) => l.trim()).filter((l) => l.length > 12)) assert.ok(!r.includes(line), `resume line in output: ${line}`);
});

test("job data comes only from the site or a local folder", async () => {
  await assert.rejects(loadData("https://evil.example/data"), /only read from/);
  const dir = mkdtempSync(join(tmpdir(), "vjr-"));
  writeFileSync(join(dir, "jobs.json"), JSON.stringify(JOBS));
  const d = await loadData(dir);
  assert.equal(d.jobs.length, JOBS.length);
  assert.equal(d.meta, null, "no meta.json is fine");
});

test("command line: ranks from a folder, reads the resume from stdin, writes no files", () => {
  const dir = mkdtempSync(join(tmpdir(), "vjr-"));
  writeFileSync(join(dir, "jobs.json"), JSON.stringify(JOBS.map((j) => ({ ...j, posted: new Date().toISOString().slice(0, 10) }))));
  writeFileSync(join(dir, "meta.json"), JSON.stringify(DATA.meta));
  const before = readdirSync(dir).sort();
  const run = spawnSync(process.execPath, ["scripts/rank-jobs.mjs", "--stdin", "--data", dir, "--countries", "UK", "--fit", "all"], { input: RESUME, encoding: "utf8", cwd: new URL("..", import.meta.url) });
  assert.equal(run.status, 0, run.stderr);
  const out = JSON.parse(run.stdout);
  assert.deepEqual(out.jobs.map((j) => j.url).sort(), ["https://jobs.example/old:5", "https://jobs.example/uk:1"], "UK jobs that sponsor (all dated today here)");
  assert.deepEqual(readdirSync(dir).sort(), before);
  const short = spawnSync(process.execPath, ["scripts/rank-jobs.mjs", "--stdin", "--data", dir], { input: "hi", encoding: "utf8", cwd: new URL("..", import.meta.url) });
  assert.equal(short.status, 1);
  assert.match(short.stderr, /very short/);
});

test("the script talks only to the site, writes nothing, and runs no other programs", () => {
  const src = readFileSync(new URL("../scripts/rank-jobs.mjs", import.meta.url), "utf8").replace(/^\s*\/\/.*$/gm, "");
  assert.doesNotMatch(src, /writeFile|appendFile|createWriteStream|child_process|exec\(|spawn/);
  assert.deepEqual([...new Set(src.match(/https?:\/\/[^\s"'`)]+/g))], [SITE]);
});

test("agent file: valid, limited tools, the privacy and honesty rules, nothing personal", () => {
  const md = readFileSync(new URL("../.claude/agents/visa-job-finder.md", import.meta.url), "utf8");
  const [, front, body] = md.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  const field = (k) => front.match(new RegExp(`^${k}: (.+)$`, "m"))?.[1];
  assert.equal(field("name"), "visa-job-finder");
  assert.ok(field("description").length > 80);
  assert.deepEqual(field("tools").split(",").map((s) => s.trim()), ["Read", "Bash", "WebFetch"], "no Write or Edit tool");
  assert.match(body, /scripts\/rank-jobs\.mjs/);
  assert.match(body, /<<'RESUME_EOF'/, "resume text goes through a quoted heredoc, so the shell runs nothing in it");
  assert.match(body, /Don't write it, or anything from it, to a file, don't commit or push anything/);
  assert.match(body, /never a promise/);
  assert.match(body, /not legal or immigration advice/);
  assert.match(body, /never invent/);
  assert.doesNotMatch(md, /[\w.+-]+@[\w-]+\.[\w.]+/, "no email addresses");
  assert.deepEqual([...new Set(md.match(/https?:\/\/[^\s)"'`]+/g))], ["https://ppohare26.github.io/visa-job-radar/"], "the only link is the site");
});
