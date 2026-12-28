import { test } from "node:test";
import assert from "node:assert/strict";
import { sponsorship, yearsRequired, salary, isTechRole, plainText, workdayDaysAgo, cleanCompany, nameKey } from "../scanner/lib/classify.mjs";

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

test("sponsorship: 'likely' only for a silent posting at a company on an official sponsor list", () => {
  const silent = "Build distributed systems in Go.";
  assert.equal(label(silent, { onOfficialList: true }), "likely");
  assert.equal(label(silent, { onOfficialList: false }), "unknown");
  assert.equal(label(silent), "unknown");
  assert.equal(label("We will not sponsor visas.", { onOfficialList: true }), "no", "posting wording beats the list");
  assert.equal(label("We offer visa sponsorship.", { onOfficialList: false }), "yes");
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
  for (const t of ["Senior Software Engineer", "Backend Developer (Go)", "Data Scientist", "Staff SRE", "Machine Learning Engineer", "Engineering Manager, Payments", "Member of Technical Staff", "Software Engineer, Revenue Platform", "Software Engineer, AI Assistant"])
    assert.ok(isTechRole(t), t);
  for (const t of ["Sales Engineer", "Solutions Architect", "Account Executive", "Mechanical Engineer", "Technical Recruiter", "Customer Support Engineer", "Forward Deployed Engineer", "Marketing Manager",
    "Structural Engineer, Data Center Infrastructure", "Executive Assistant, Engineering", "Customer Architect Observability", "GTM Engineer",
    "Senior Technical Services Engineer", "Senior Developer Success Engineer", "Developer Advocate"])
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

// Wording found in real postings during the Stage 2 QA scan.
test("sponsorship: real-posting regressions", () => {
  assert.equal(label("For US based roles only, please note the Company may not be able to employ candidates for this role who have United States work authorization related to certain U.S. visa categories, or support future H-1B sponsorship at this time."), "no", "Roblox: 'may not be able to … sponsorship'");
  assert.equal(label("Candidates may need to obtain an export license. Cloudflare may not be able to employ persons who would need access to technology controlled under these U.S. export laws without sponsorship for an export license. Cloudflare is proud to be an equal opportunity employer."), "unknown", "Cloudflare: export licences are not visas");
  assert.equal(label("Visa sponsorship: We do sponsor visas! However, we aren't able to successfully sponsor visas for every role and every candidate."), "yes", "Anthropic");
  assert.equal(label("Please note that this position is not eligible for visa sponsorship."), "no", "BILL");
  assert.equal(label("This role requires U.S. citizenship or permanent residency for FedRAMP compliance."), "no", "Verkada: citizens or green-card holders only, so no visa route");
});

test("cleanCompany and nameKey", () => {
  assert.equal(cleanCompany("Gusto, Inc."), "Gusto");
  assert.equal(cleanCompany("Chime Financial, Inc"), "Chime Financial");
  assert.equal(cleanCompany("Wolt - English"), "Wolt");
  assert.equal(cleanCompany("Deliveroo "), "Deliveroo");
  assert.equal(nameKey("DoorDash USA"), "doordashusa");
  assert.equal(nameKey("1Password"), "1password");
});

test("sponsorship: export-control wording that needs a US citizen, green card holder or US person is a No (Stage 7.2)", async () => {
  const { sponsorship } = await import("../scanner/lib/classify.mjs");
  const spacex = "ITAR REQUIREMENTS: To conform to U.S. Government export regulations, applicant must be a (i) U.S. citizen or national, (ii) U.S. lawful, permanent resident (aka green card holder), (iii) Refugee under 8 U.S.C. § 1157, or (iv) Asylee under 8 U.S.C. § 1158.";
  assert.equal(sponsorship(spacex).sponsorship, "no");
  assert.equal(sponsorship("Due to export controls, you must be a U.S. person.").sponsorship, "no");
  assert.equal(sponsorship("We work with U.S. persons and global teams.", { onOfficialList: true }).sponsorship, "likely", "mentioning US persons isn't a requirement");
});

test("isTechRole: scientists count only with a computing word; chip-manufacturing roles are left out (Stage 7.2)", async () => {
  const { isTechRole } = await import("../scanner/lib/classify.mjs");
  for (const t of ["Data Scientist", "Research Scientist, LLM", "Applied Scientist II", "Senior Machine Learning Scientist", "Senior Algorithm Scientist",
    "Research Engineer / Scientist, Pretraining", "Site Reliability Engineer", "Firmware Engineer", "Systems Test Engineer"]) assert.ok(isTechRole(t), t);
  for (const t of ["Senior Scientist I, Method Development", "Associate Scientist II, Biobanking", "Wafer Yield & Failure Analysis Engineer",
    "Senior NAND Process Integration Engineer", "Acoustic Engineer", "Principal Package Design Engineer", "Metrology & Measurement Engineer"]) assert.ok(!isTechRole(t), t);
});

test("cleanCompany: board titles such as 'Careers at Tide' and '… - External' become the company name (Stage 7.2)", () => {
  assert.equal(cleanCompany("Careers at Tide"), "Tide");
  assert.equal(cleanCompany("Toshiba Global Commerce Solutions - External"), "Toshiba Global Commerce Solutions");
});

test("isTechRole: hardware, supplier and solution-engineering titles are left out, but a software engineer title always counts (Stage 7.2)", () => {
  for (const t of ["Senior Avionics Engineer II", "Sr. Materials Engineer, Polymer Development", "Supplier Development Engineer, Fabrications",
    "Electronic Sourcing Engineer II (Onsite)", "Technical Sourcer - Data Science/Machine Learning", "Solution Engineering Manager",
    "Industrial Engineer - Standard Line Balancing", "Facility Operations Engineer (Plano, TX)", "Senior Thermal Engineer II"]) assert.ok(!isTechRole(t), t);
  for (const t of ["Senior Software Engineer II - Ads Data Solutions Engineering", "Software Engineer, Supplier Platform", "Software Developer, Compute",
    "Senior Backend Engineer"]) assert.ok(isTechRole(t), t);
});
