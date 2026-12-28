// Pay vs. visa salary minimum (Stage 7.3). Pure functions, so they run in the browser and in node tests.
//
// A posting's pay ("£124,000 - £148,000", "€78.5K – €121K", "EUR 70000–90000 per year") is compared with the
// minimums in visa-rules.json only when it is clearly the same currency and per year (or per month, × 12).
// Hourly pay, pay in another currency and pay that can't be read are never guessed at: the result says why.

const CURRENCY = [
  [/(?:CA\$|C\$|\bCAD\b)/i, "CAD"],
  [/(?:\bA\$|AU\$|\bAUD\b)/i, "AUD"],
  [/(?:\bS\$|\bSGD\b)/i, "SGD"],
  [/(?:US\$|\bUSD\b|\$)/i, "USD"],
  [/(?:£|\bGBP\b)/i, "GBP"],
  [/(?:€|\bEUR\b|\beuros?\b)/i, "EUR"],
  [/\bNOK\b/i, "NOK"], [/\bSEK\b/i, "SEK"], [/\bDKK\b/i, "DKK"], [/\bCHF\b/i, "CHF"], [/\bPLN\b|zł/i, "PLN"], [/\bCZK\b/i, "CZK"],
];
const SYMBOL = { GBP: "£", EUR: "€", USD: "$", CAD: "CA$" };

/** "78,500" "47.840,00" "41.1K" "100k" "70000" → a number, or NaN. */
export function amount(raw) {
  let s = String(raw).trim().toLowerCase();
  const k = /k$/.test(s);
  s = s.replace(/k$/, "").trim();
  if (k) return Number(s.replace(",", ".")) * 1000; // "41.1k", "41,1k"
  s = s.replace(/[.,](\d{2})$/, ""); // drop cents: "47,840.00", "47.840,00"
  if (/^\d{1,3}([.,\s]\d{3})+$/.test(s)) s = s.replace(/[.,\s]/g, ""); // thousands separators
  return /^\d+$/.test(s) ? Number(s) : NaN;
}

/**
 * Reads a pay text. @returns {{currency, min, max, period}} or null if it holds no readable amount.
 * period: "year", "month", "hour" or null (not stated).
 */
export function parsePay(text) {
  const t = String(text || "");
  if (!t.trim()) return null;
  const found = CURRENCY.find(([re]) => re.test(t));
  const nums = [...t.matchAll(/\d[\d.,\s]*\d\s?[kK]\b|\d+(?:[.,]\d+)?\s?[kK]\b|\d{1,3}(?:[.,\s]\d{3})+(?:[.,]\d{2})?|\d+(?:\.\d+)?/g)]
    .map((m) => amount(m[0].replace(/\s+(?=[kK]$)/, ""))).filter((n) => Number.isFinite(n) && n > 0);
  if (!found || !nums.length) return null;
  const per = (w) => new RegExp(`(?:\\bper|\\ban?|\\/)\\s?(?:${w})\\b`, "i");
  const period = per("hour|hr").test(t) || /hourly/i.test(t) ? "hour"
    : per("month|mo").test(t) || /monthly/i.test(t) ? "month"
    : per("year|yr|annum").test(t) || /yearly|annual|\bp\.?a\b/i.test(t) ? "year" : null;
  // Outside hourly pay, small numbers are other things ("25 days holiday", "10% bonus"): skip them.
  const big = nums.filter((n) => n >= 1000);
  const use = period !== "hour" && big.length ? big : nums;
  const [min, max] = [use[0], use[1] ?? use[0]];
  return { currency: found[1], min: Math.min(min, max), max: Math.max(min, max), period };
}

export const yearlyOf = (rule) => (rule.perYear != null ? rule.perYear : Math.round(rule.perMonth * 12));

const DAY = 864e5;
/** Is the amount too old to use? Past validUntil, or checked more than maxAgeDays ago. */
export function isStale(rule, today, maxAgeDays = 400) {
  const now = Date.parse(today);
  if (rule.validUntil && now > Date.parse(rule.validUntil) + DAY - 1) return true;
  return !(now - Date.parse(rule.checked) <= maxAgeDays * DAY);
}

export const money = (n, cur) => `${SYMBOL[cur] || `${cur} `}${Math.round(n).toLocaleString("en-GB")}`;

/**
 * The pay checks to show for a job: one per rule for each country the job is in that has rules.
 * @returns [{ country, scheme, name, yearly, currency, result, text, note, source, checked }]
 *   result: "meets" | "below" | "depends" | "stale" | "not-compared"
 * Returns [] when the job has no pay or is in no country with rules.
 */
/** Is this rule complete enough to use? (A broken or tampered file is ignored rule by rule.) */
export function usableRule(r) {
  const n = r?.perYear ?? r?.perMonth;
  return !!r && typeof r.country === "string" && typeof r.name === "string" && typeof r.scheme === "string"
    && /^[A-Z]{3}$/.test(r.currency || "") && Number.isFinite(n) && n > 0
    && /^https:\/\/[^\s"<>]+$/.test(r.source || "") && /^\d{4}-\d{2}-\d{2}$/.test(r.checked || "");
}

export function payChecks(job, rules, today = new Date().toISOString().slice(0, 10)) {
  const list = Array.isArray(rules?.rules) ? rules.rules.filter(usableRule) : [];
  const countries = (job?.countries || []).filter((c) => list.some((r) => r.country === c));
  if (!job?.salary || !countries.length) return [];
  const pay = parsePay(job.salary);
  const out = [];
  for (const country of countries) {
    for (const rule of list.filter((r) => r.country === country)) {
      const yearly = yearlyOf(rule);
      const base = { country, scheme: rule.scheme, name: rule.name, yearly, currency: rule.currency, note: rule.note, source: rule.source, checked: rule.checked };
      const say = (result, text) => out.push({ ...base, result, text });
      if (isStale(rule, today, rules.maxAgeDays)) { say("stale", `The amount we have was checked on ${rule.checked} and may be out of date: see the official page.`); continue; }
      if (!pay) { say("not-compared", "The pay in this posting couldn't be read, so it isn't compared."); continue; }
      if (pay.period === "hour") { say("not-compared", "Hourly pay isn't compared with a yearly minimum."); continue; }
      if (pay.currency !== rule.currency) { say("not-compared", `The pay is in ${pay.currency} and this minimum is in ${rule.currency}, so they aren't compared.`); continue; }
      const k = pay.period === "month" ? 12 : 1;
      const [lo, hi] = [pay.min * k, pay.max * k];
      if (!pay.period && hi < 10000) { say("not-compared", "It isn't clear whether this pay is yearly, so it isn't compared."); continue; }
      if (lo >= yearly) say("meets", `Meets the minimum for ${rule.name} (${money(yearly, rule.currency)} a year).`);
      else if (hi < yearly) say("below", `Below the minimum for ${rule.name} (${money(yearly, rule.currency)} a year).`);
      else say("depends", `Depends on the offer: the range spans the minimum for ${rule.name} (${money(yearly, rule.currency)} a year).`);
    }
  }
  return out;
}
