// Company names as they appear on government sponsor lists, reduced to a key that can be compared
// exactly: "ACME LIMITED", "Acme Ltd." and "Acme, Inc." all become "acme".
// Matching is exact on this key (never "starts with"), so "Block" doesn't match "Block Builders Ltd".
// Subsidiaries with other names ("Datadog Ireland Limited") are added by hand in scanner/sponsor-names.json.

// Legal forms removed from the END of a name, repeatedly ("Foo Holdings Ltd" keeps "holdings").
const SUFFIXES = new Set([
  "inc", "incorporated", "llc", "llp", "lp", "ltd", "limited", "plc", "corp", "corporation", "co", "company",
  "gmbh", "ag", "kg", "se", "bv", "nv", "sa", "sas", "sarl", "srl", "spa", "sl", "ab", "as", "oy", "aps",
  "ulc", "pbc", "pty", "pte", "ltda", "uk", "usa", "us",
]);

/** "Monzo Bank Ltd" → "monzo bank"; "The Toast Co." → "toast"; "Société Générale S.A." → "societe generale". */
export function sponsorKey(name) {
  let s = String(name || "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    // "B.V." / "S.A." / "L.L.C." → "bv" / "sa" / "llc" before other punctuation is dropped
    .replace(/\b((?:[a-z]\.){2,})/g, (m) => m.replace(/\./g, ""))
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const words = s.split(" ").filter(Boolean);
  if (words[0] === "the" && words.length > 1) words.shift();
  // "Smith & Co Ltd" → "smith": drop legal forms, and an "and" left dangling by "& Co".
  while (words.length > 1 && (SUFFIXES.has(words[words.length - 1]) || words[words.length - 1] === "and")) words.pop();
  s = words.join(" ");
  return s;
}

/**
 * A name on a list can carry a trading name: "0965688 BC LTD DBA PROCOGIA", "ANTHROPIC PBC D B A ANTHROPIC INC",
 * "Roofoods Ltd t/a Deliveroo", "Social Promotions Limited (T/A Popsa)" → both names.
 */
export function namesOf(listed) {
  return String(listed || "")
    .split(/\s+\(?\s*(?:d\s?[./]?\s?b\s?[./]?\s?a\b\.?|t\/as?\b|trading as\b)\s*/i)
    .map((s) => s.replace(/^[\s(-]+|[\s)-]+$/g, "").trim())
    .filter(Boolean);
}
