// Top matches for each sample resume against a real scan, for a person to review.
//   node scripts/match-report.mjs [dataDir] [N=10] [country]
// Prints a Markdown table per resume: grade, score (skills + role + experience), title,
// company, kind of role, level, years asked, and the job skills the resume has.
import { readFileSync } from "node:fs";
import { profileFromText, rankJobs } from "../site/match.js";

const dir = process.argv[2] || "site/data";
const N = Number(process.argv[3] || 10);
const country = process.argv[4] || null;
const jobs = JSON.parse(readFileSync(`${dir}/jobs.json`, "utf8")).filter((j) => !country || j.countries.includes(country));
const meta = JSON.parse(readFileSync(`${dir}/meta.json`, "utf8"));

console.log(`# Match report\n\nScan of ${meta.generatedAt.slice(0, 10)}: ${jobs.length} jobs${country ? ` in ${country}` : ""}. Top ${N} per sample resume.\n`);
for (const kind of ["backend", "frontend", "data", "ml", "devops"]) {
  const text = readFileSync(new URL(`../tests/fixtures/resumes/${kind}.txt`, import.meta.url), "utf8");
  const profile = profileFromText(text);
  const ranked = rankJobs(jobs, profile);
  const grades = ranked.reduce((a, r) => ((a[r.score.grade] = (a[r.score.grade] || 0) + 1), a), {});
  console.log(`## ${kind} resume\n`);
  console.log(`Profile: ${profile.years} years (${profile.yearsSource}), ${profile.families.join(" / ")}; ${profile.skills.length} skills. Grades: A ${grades.A || 0} · B ${grades.B || 0} · C ${grades.C || 0}\n`);
  console.log("| # | Fit | Score (S+R+E) | Title | Company | Kind | Level | Yrs | Skills you have |\n|---|---|---|---|---|---|---|---|---|");
  ranked.slice(0, N).forEach(({ job: j, score: s }, i) => {
    console.log(`| ${i + 1} | ${s.grade} | ${s.total} (${s.parts.skills}+${s.parts.role}+${s.parts.experience}) | ${j.title.replace(/\|/g, "/")} | ${j.company} | ${j.family} | ${j.level} | ${j.yearsMin ?? "–"} | ${s.matched.join(", ")} |`);
  });
  console.log("");
}
