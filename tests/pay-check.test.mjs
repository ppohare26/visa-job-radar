// Stage 7.3: pay vs. visa minimum. Every country in visa-rules.json, both sides of every minimum, and the
// cases that must never be guessed at (no pay, hourly pay, another currency, unclear period, old amounts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { amount, parsePay, payChecks, isStale, usableRule, yearlyOf } from "../site/pay-check.js";

const RULES = JSON.parse(readFileSync(new URL("../site/visa-rules.json", import.meta.url), "utf8"));
const TODAY = "2026-12-28"; // a day every amount in the file is valid on
const job = (salary, countries) => ({ id: "x:1", title: "Engineer", salary, countries });
const results = (salary, countries, today = TODAY) => payChecks(job(salary, countries), RULES, today).map((c) => [c.country, c.name, c.result]);
const only = (salary, country, today) => { const r = payChecks(job(salary, [country]), RULES, today); return r.map((c) => c.result); };

// ---------- The rules file itself ----------
const OFFICIAL = [/(^|\.)gov\.uk$/, /(^|\.)ind\.nl$/, /(^|\.)gouv\.fr$/]; // add the government's domain when adding a country

test("visa-rules.json: every amount is complete, dated and traced to an official government page", () => {
  assert.ok(Number.isInteger(RULES.maxAgeDays) && RULES.maxAgeDays > 0 && RULES.maxAgeDays <= 400);
  assert.ok(RULES.rules.length >= 6);
  for (const r of RULES.rules) {
    assert.ok(usableRule(r), `complete: ${r.country} ${r.name}`);
    assert.ok((r.perYear == null) !== (r.perMonth == null), `exactly one of perYear / perMonth: ${r.country} ${r.name}`);
    const host = new URL(r.source).hostname;
    assert.ok(OFFICIAL.some((re) => re.test(host)), `official source: ${r.source}`);
    assert.ok(!Number.isNaN(Date.parse(r.checked)) && r.checked <= new Date().toISOString().slice(0, 10), `checked date is real and not in the future: ${r.checked}`);
    if (r.validUntil) assert.ok(r.validFrom && r.validFrom < r.validUntil, `valid period: ${r.country} ${r.name}`);
    assert.ok(typeof r.note === "string" && r.note.length > 10, "each amount says what it covers");
  }
  for (const c of ["UK", "Netherlands", "France"]) assert.ok(RULES.rules.some((r) => r.country === c), c);
});

test("visa-rules.json: the amounts are the ones on the official pages (checked 28 Dec 2026)", () => {
  const y = (c, name) => yearlyOf(RULES.rules.find((r) => r.country === c && r.name.startsWith(name)));
  assert.equal(y("UK", "most Skilled"), 41700);
  assert.equal(y("Netherlands", "highly skilled migrants aged 30"), 5942 * 12);
  assert.equal(y("Netherlands", "highly skilled migrants under 30"), 4357 * 12);
  assert.equal(y("Netherlands", "the EU Blue Card within"), 4754 * 12);
  assert.equal(y("Netherlands", "highly skilled migrants within"), 3122 * 12);
  assert.equal(y("France", "the EU Blue Card"), 59373);
});

// ---------- Reading pay ----------
test("amount: separators, cents and k", () => {
  assert.equal(amount("78,500"), 78500);
  assert.equal(amount("47.840,00"), 47840);
  assert.equal(amount("47,840.00"), 47840);
  assert.equal(amount("41.1K"), 41100);
  assert.equal(amount("41,1k"), 41100);
  assert.equal(amount("100k"), 100000);
  assert.equal(amount("70 000"), 70000);
  assert.ok(Number.isNaN(amount("abc")));
});

test("parsePay: the formats found in real postings", () => {
  const p = (t) => { const r = parsePay(t); return r && [r.currency, r.min, r.max, r.period]; };
  assert.deepEqual(p("£124,000 - £148,000"), ["GBP", 124000, 148000, null]);
  assert.deepEqual(p("€41.1K – €54.8K"), ["EUR", 41100, 54800, null]);
  assert.deepEqual(p("€90K – €110K • Offers Equity"), ["EUR", 90000, 110000, null]);
  assert.deepEqual(p("EUR 108,000 - EUR 130,000"), ["EUR", 108000, 130000, null]);
  assert.deepEqual(p("€50,000 - 69,000"), ["EUR", 50000, 69000, null]);
  assert.deepEqual(p("€ 100k to 120k"), ["EUR", 100000, 120000, null]);
  assert.deepEqual(p("€47.840,00 - €59.800,00"), ["EUR", 47840, 59800, null]);
  assert.deepEqual(p("EUR 70000–90000 per year"), ["EUR", 70000, 90000, "year"]);
  assert.deepEqual(p("£60,000 p.a."), ["GBP", 60000, 60000, "year"]);
  assert.deepEqual(p("€5.000 per month"), ["EUR", 5000, 5000, "month"]);
  assert.deepEqual(p("£50 - £70 per hour"), ["GBP", 50, 70, "hour"]);
  assert.deepEqual(p("$45/hr"), ["USD", 45, 45, "hour"]);
  assert.deepEqual(p("NOK 640K – NOK 900K • Offers Equity"), ["NOK", 640000, 900000, null]);
  assert.deepEqual(p("CA$300K – CA$375K"), ["CAD", 300000, 375000, null]);
  assert.deepEqual(p("A$150,000"), ["AUD", 150000, 150000, null]);
  assert.deepEqual(p("$190K – $230K • Offers Equity"), ["USD", 190000, 230000, null]);
  assert.deepEqual(p("25 days holiday, €60,000 - €70,000 + 10% bonus"), ["EUR", 60000, 70000, null], "small numbers aren't pay");
  assert.equal(parsePay("Competitive"), null);
  assert.equal(parsePay("€ depending on experience"), null);
  assert.equal(parsePay(""), null);
  assert.equal(parsePay(null), null);
});

// ---------- Each country, both sides of each minimum ----------
test("UK Skilled Worker (£41,700): meets, exactly at, just below, below, depends", () => {
  assert.deepEqual(only("£45,000 - £50,000", "UK"), ["meets"]);
  assert.deepEqual(only("£41,700", "UK"), ["meets"], "the minimum itself meets it");
  assert.deepEqual(only("£41,699", "UK"), ["below"]);
  assert.deepEqual(only("£30,000 - £40,000", "UK"), ["below"]);
  assert.deepEqual(only("£40,000 - £45,000", "UK"), ["depends"]);
  assert.deepEqual(only("£3,500 per month", "UK"), ["meets"], "monthly × 12 = £42,000");
  assert.deepEqual(only("£3,400 per month", "UK"), ["below"], "monthly × 12 = £40,800");
});

test("Netherlands (yearly = monthly × 12): each of the four minimums on both sides", () => {
  const nl = (s) => Object.fromEntries(payChecks(job(s, ["Netherlands"]), RULES, TODAY).map((c) => [c.name, c.result]));
  // 30+ / Blue Card 71,304 · Blue Card reduced 57,048 · under 30 52,284 · HSM reduced 37,464
  assert.deepEqual(Object.values(nl("€75,000")), ["meets", "meets", "meets", "meets"]);
  assert.deepEqual(Object.values(nl("€30,000 - €35,000")), ["below", "below", "below", "below"]);
  const mid = nl("€60,000 - €65,000");
  assert.equal(mid["highly skilled migrants aged 30 or older, and the EU Blue Card"], "below");
  assert.equal(mid["highly skilled migrants under 30"], "meets");
  assert.equal(mid["the EU Blue Card within 3 years of graduating"], "meets");
  assert.equal(mid["highly skilled migrants within 3 years of graduating"], "meets");
  const edge = nl("€71,304");
  assert.equal(edge["highly skilled migrants aged 30 or older, and the EU Blue Card"], "meets", "exactly 5,942 × 12");
  assert.equal(nl("€71,303")["highly skilled migrants aged 30 or older, and the EU Blue Card"], "below");
  assert.equal(nl("€52,283")["highly skilled migrants under 30"], "below");
  assert.equal(nl("€52,284")["highly skilled migrants under 30"], "meets");
  assert.equal(nl("€57,047")["the EU Blue Card within 3 years of graduating"], "below");
  assert.equal(nl("€37,463")["highly skilled migrants within 3 years of graduating"], "below");
  assert.equal(nl("€37,464")["highly skilled migrants within 3 years of graduating"], "meets");
  assert.equal(nl("€6,000 per month")["highly skilled migrants aged 30 or older, and the EU Blue Card"], "meets", "monthly pay is × 12");
  assert.equal(nl("€5,900 per month")["highly skilled migrants aged 30 or older, and the EU Blue Card"], "below");
  assert.equal(nl("€65,000 - €80,000")["highly skilled migrants aged 30 or older, and the EU Blue Card"], "depends");
});

test("France EU Blue Card (€59,373): meets, below, depends", () => {
  assert.deepEqual(only("€60,000", "France"), ["meets"]);
  assert.deepEqual(only("€59,373", "France"), ["meets"]);
  assert.deepEqual(only("€59,372", "France"), ["below"]);
  assert.deepEqual(only("€45,000 - €55,000", "France"), ["below"]);
  assert.deepEqual(only("€55k – €65k", "France"), ["depends"]);
});

// ---------- What is never guessed at ----------
test("missing pay, or a country with no amount: nothing is shown", () => {
  assert.deepEqual(payChecks(job(null, ["UK"]), RULES, TODAY), []);
  assert.deepEqual(payChecks(job("", ["UK"]), RULES, TODAY), []);
  assert.deepEqual(payChecks(job("€90,000", ["Germany"]), RULES, TODAY), [], "no amount for Germany yet");
  assert.deepEqual(payChecks(job("$200,000", ["USA"]), RULES, TODAY), []);
  assert.deepEqual(payChecks({ id: "x" }, RULES, TODAY), []);
  assert.deepEqual(payChecks(job("£90,000", ["UK"]), null, TODAY), [], "no rules file: nothing shown");
});

test("hourly pay, another currency, unreadable pay and an unclear period are not compared", () => {
  const why = (s, c) => payChecks(job(s, [c]), RULES, TODAY).map((x) => [x.result, x.text]);
  assert.deepEqual(why("£50 - £70 per hour", "UK"), [["not-compared", "Hourly pay isn't compared with a yearly minimum."]]);
  assert.deepEqual(why("$150,000 - $200,000", "UK"), [["not-compared", "The pay is in USD and this minimum is in GBP, so they aren't compared."]]);
  assert.deepEqual(why("€90,000", "UK")[0][0], "not-compared", "euros are not turned into pounds");
  assert.deepEqual(why("£90,000", "France")[0][0], "not-compared");
  assert.deepEqual(why("Competitive salary", "UK"), [["not-compared", "The pay in this posting couldn't be read, so it isn't compared."]]);
  assert.deepEqual(why("£5,000 - £6,000", "UK"), [["not-compared", "It isn't clear whether this pay is yearly, so it isn't compared."]]);
});

test("a job in several countries gets a check per country, each on its own currency", () => {
  assert.deepEqual(results("€70,000 - €80,000", ["UK", "France", "Germany"]), [
    ["UK", "most Skilled Worker jobs", "not-compared"],
    ["France", "the EU Blue Card", "meets"],
  ]);
});

// ---------- Old amounts ----------
test("old amounts show a warning instead of an answer", () => {
  // Netherlands amounts are for 2026 only.
  assert.deepEqual([...new Set(only("€90,000", "Netherlands", "2027-01-01"))], ["stale"]);
  assert.deepEqual([...new Set(only("€90,000", "Netherlands", "2026-12-31"))], ["meets"], "still valid on the last day");
  // Any amount checked more than maxAgeDays ago.
  assert.deepEqual(only("£90,000", "UK", "2028-02-02"), ["stale"]);
  assert.deepEqual(only("£90,000", "UK", "2027-06-01"), ["meets"]);
  assert.match(payChecks(job("£90,000", ["UK"]), RULES, "2028-02-02")[0].text, /checked on 2026-12-28 and may be out of date/);
  assert.equal(isStale({ checked: "2026-01-01" }, "2026-06-01", 400), false);
  assert.equal(isStale({ checked: "not a date" }, "2026-06-01", 400), true, "an unreadable date counts as old");
});

test("a broken or tampered rule is ignored, not used", () => {
  const bad = { maxAgeDays: 400, rules: [
    { ...RULES.rules[0], source: "http://example.com/" },
    { ...RULES.rules[0], source: "javascript:alert(1)" },
    { ...RULES.rules[0], perYear: "41700" },
    { ...RULES.rules[0], perYear: -1 },
    { ...RULES.rules[0], checked: "yesterday" },
    { ...RULES.rules[0], currency: "<b>" },
  ] };
  assert.deepEqual(payChecks(job("£90,000", ["UK"]), bad, TODAY), []);
  assert.equal(payChecks(job("£90,000", ["UK"]), { rules: "nope" }, TODAY).length, 0);
});

test("each answer carries its source and date, so the page can show them", () => {
  const [c] = payChecks(job("£90,000", ["UK"]), RULES, TODAY);
  assert.equal(c.source, "https://www.gov.uk/skilled-worker-visa/your-job");
  assert.equal(c.checked, "2026-12-28");
  assert.match(c.text, /^Meets the minimum for most Skilled Worker jobs \(£41,700 a year\)\.$/);
});
