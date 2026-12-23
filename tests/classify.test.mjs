import { test } from "node:test";
import assert from "node:assert/strict";
import { sponsorship, yearsRequired, salary, isTechRole, plainText, workdayDaysAgo } from "../scanner/lib/classify.mjs";

const label = (text, opts) => sponsorship(text, opts).sponsorship;

test("sponsorship: postings that say they won't sponsor are 'no'", () => {
  const no = [
    "We will not sponsor visas for this position.",
    "Visa sponsorship is not available for this role.",
    "We do not offer visa sponsorship.",
    "Candidates must be authorized to work in the US without the need for current or future visa sponsorship.",
    "Applicants must be eligible to work in the U.S. without sponsorship.",
    "We are unable to sponsor or take over sponsorship of an employment visa.",
    "This role is not eligible for visa sponsorship.",
    "We cannot sponsor work visas at this time.",
    "We don't sponsor visas.",
    "No visa sponsorship is offered for this role.",
    "Will you now or in the future require sponsorship? Sponsorship is not available.",
    "You must be a U.S. citizen to be considered.",
    "Active Secret clearance needed for this program.",
    "Company is not able to provide sponsorship for this role.",
  ];
  for (const t of no) assert.equal(label(t), "no", t);
});

test("sponsorship: postings that offer sponsorship or visa help are 'yes'", () => {
  const yes = [
    "We sponsor visas for qualified candidates.",
    "Visa sponsorship is available for this position.",
    "We offer visa sponsorship and relocation support.",
    "We can sponsor H-1B transfers.",
    "We provide immigration support for international hires.",
    "This role is eligible for the Skilled Worker visa.",
    "Kennismigrant (highly skilled migrant) visa provided.",
  ];
  for (const t of yes) assert.equal(label(t), "yes", t);
});

test("sponsorship: silence, EEO wording and relocation alone are not a 'yes' or 'no'", () => {
  const silent = [
    "We are an equal opportunity employer and do not discriminate on the basis of race, religion, citizenship status, or national origin.",
    "Relocation package available.",
    "Join our team building payment systems in Go and Kafka.",
    "Must be authorized to work in the United States.",
    "",
  ];
  for (const t of silent) assert.equal(label(t), "unknown", t);
});

test("sponsorship: 'no' wins when a posting says both", () => {
  assert.equal(label("We sponsor visas in the UK. For this US role we will not sponsor visas."), "no");
});

test("sponsorship: 'likely' only for a silent posting, in the USA, at a known sponsor", () => {
  const silent = "Build distributed systems.";
  assert.equal(label(silent, { knownSponsor: true, inUSA: true }), "likely");
  assert.equal(label(silent, { knownSponsor: true, inUSA: false }), "unknown", "known sponsor list is about US visas");
  assert.equal(label(silent, { knownSponsor: false, inUSA: true }), "unknown");
  assert.equal(label("We will not sponsor visas.", { knownSponsor: true, inUSA: true }), "no", "posting wording beats the list");
});

test("sponsorship: evidence quotes the sentence that decided it", () => {
  const r = sponsorship("Great team. Unfortunately we cannot sponsor visas for this role. Apply now.");
  assert.match(r.evidence, /cannot sponsor visas/);
});

test("yearsRequired picks the smallest stated minimum", () => {
  assert.equal(yearsRequired("5+ years of experience with Go"), 5);
  assert.equal(yearsRequired("3-5 years of professional experience"), 3);
  assert.equal(yearsRequired("You have 2 years experience"), 2);
  assert.equal(yearsRequired("7+ years of backend experience; 3+ years of experience leading teams"), 3);
  assert.equal(yearsRequired("Founded 100 years ago"), null);
  assert.equal(yearsRequired("No requirements listed"), null);
});

test("salary finds a stated pay range", () => {
  assert.equal(salary("The base salary range is $150,000 - $210,000 per year."), "$150,000 - $210,000");
  assert.equal(salary("Pay: £70k to £90k"), "£70k to £90k");
  assert.equal(salary("Competitive pay"), null);
});

test("isTechRole keeps engineering roles and drops sales, support and non-software engineering", () => {
  for (const t of ["Senior Software Engineer", "Backend Developer (Go)", "Data Scientist", "Staff SRE", "Machine Learning Engineer", "Engineering Manager, Payments", "Member of Technical Staff"])
    assert.ok(isTechRole(t), t);
  for (const t of ["Sales Engineer", "Solutions Architect", "Account Executive", "Mechanical Engineer", "Technical Recruiter", "Customer Support Engineer", "Forward Deployed Engineer", "Marketing Manager"])
    assert.ok(!isTechRole(t), t);
});

test("plainText strips tags and double-escaped HTML", () => {
  assert.equal(plainText("&lt;p&gt;Hello &amp;amp; welcome&lt;/p&gt;"), "Hello & welcome");
  assert.equal(plainText("<ul><li>Go</li><li>Kafka</li></ul>"), "Go Kafka");
  assert.equal(plainText(null), "");
});

test("workdayDaysAgo reads Workday's relative dates", () => {
  assert.equal(workdayDaysAgo("Posted Today"), 0);
  assert.equal(workdayDaysAgo("Posted Yesterday"), 1);
  assert.equal(workdayDaysAgo("Posted 5 Days Ago"), 5);
  assert.equal(workdayDaysAgo("Posted 15 Days Ago"), 15, "15 is not read as 5");
  assert.equal(workdayDaysAgo("Posted 30+ Days Ago"), null);
  assert.equal(workdayDaysAgo(undefined), null);
});
