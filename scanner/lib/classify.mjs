// Pure text classifiers used on every posting. No network, so all of this is unit-tested.

const ENTITIES = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " ", "&amp;": "&" };
const decodeOnce = (s) => s.replace(/&(lt|gt|quot|#39|apos|nbsp|amp);/g, (m) => ENTITIES[m]).replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));

/** HTML (sometimes double-escaped, as Greenhouse sends it) → plain text on one line. */
export function plainText(html) {
  if (!html) return "";
  return decodeOnce(decodeOnce(String(html)))
    .replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ---------- Is this a software/tech role? ----------
// "Scientist" counts only with a computing word before it (data, research, ML…): Stage 7.2 boards such as AbbVie
// list many lab roles ("Senior Scientist I, Method Development"). Chip-manufacturing roles (wafer, yield, NAND…)
// are left out with the other non-software engineering titles.
const TECH = /\b(engineer(ing)?|developer|programmer|architect|sre|devops|(?:data|research|applied|machine learning|ml|ai|computer|algorithms?|decision|quantitative|quant|nlp|analytics|abuse)\s+scientist|machine learning|data analyst|analytics engineer|security analyst|tech(nical)? lead|software|sdet|member of technical staff)\b/i;
const NOT_TECH = /\b(sales|solutions? (engineer|architect|consultant)|pre-?sales|account (executive|manager)|recruit(er|ing)|talent|marketing|counsel|legal|attorney|customer success|customer support|support engineer|field (engineer|service)|forward deployed|implementation (engineer|consultant|manager)|mechanical|electrical|civil|hvac|wafer|yield|nand|process integration|package design|failure analysis|acoustic|cmm|metrology|lithography|etch|sourc(?:er|ing)|industrial|materials|facility|customer engineering|solutions? engineering|business (?:&|and) project development|business development|propulsion|avionics|thermal|structures|test technician|supplier|facilities|manufacturing|process engineer|hardware technician|construction|chemical|mining|nurse|clinical|physician|structural|(executive|administrative) assistant|gtm|go-to-market|customer (engineer|architect)|deal desk|technical services|developer (success|relations|advocate|advocacy)|devrel|technical account)\b/i;

// A title that says it's a software engineer or developer is always a tech role, whatever else it says
// ("Senior Software Engineer II - Ads Data Solutions Engineering").
const SOFTWARE = /\bsoftware\s+(?:engineer|developer|development engineer)\b/i;

export function isTechRole(title) {
  const t = title || "";
  return TECH.test(t) && (!NOT_TECH.test(t) || SOFTWARE.test(t));
}

// ---------- Visa sponsorship wording ----------
// "No" wins over "Yes": postings that say both ("we sponsor in the UK, but not for this US role")
// should be treated as a no for safety.
const NO_SPONSOR = [
  /\b(?:not|never)\s+(?:be\s+)?(?:able|eligible|in a position)\s+to\s+(?:offer|provide|support|sponsor)/i,
  /\b(?:will not|won['’]t|do not|don['’]t|does not|doesn['’]t|cannot|can['’]t|can not|(?:are|is)?\s*unable to)\s+(?:currently\s+)?(?:offer|provide|support|consider|accommodate)?\s*(?:any\s+)?(?:visa|immigration|employment|work)?\s*(?:visa\s+)?sponsor(?:ship|ing)?\b/i,
  /\bnot\s+(?:be\s+)?(?:offering|providing|sponsoring|eligible for)\s+(?:visa\s+|immigration\s+|employment\s+)?sponsorship/i,
  /\bno\s+(?:visa\s+|immigration\s+)?sponsorship\b/i,
  /\bsponsorship\s+(?:is|will)\s+not\s+(?:be\s+)?(?:available|provided|offered|considered)/i,
  /\bwithout\s+(?:the\s+need\s+for\s+)?(?:current\s+or\s+future\s+|any\s+|future\s+)?(?:visa\s+|employer\s+|company\s+)?sponsorship/i,
  /\bnow\s+or\s+in\s+the\s+future\b[^.]{0,40}\bsponsorship/i,
  /\bsponsorship\b[^.]{0,40}\bnow\s+or\s+in\s+the\s+future/i,
  /\bmust\s+be\s+(?:a\s+)?(?:u\.?s\.?|united states)\s+citizen/i,
  // Export-control (ITAR/EAR) wording, as SpaceX uses: "applicant must be a (i) U.S. citizen or national, (ii) U.S. lawful,
  // permanent resident (aka green card holder)…". Also "must be a U.S. person".
  /\bmust\s+be\s+(?:a\s+|an\s+)?(?:\(i\)\s*)?(?:u\.?s\.?|united states)\s+(?:citizen|national|person)\b/i,
  /\b(?:u\.?s\.?|united states)\s+citizenship\s+(?:is\s+)?required/i,
  /\brequires?\s+(?:u\.?s\.?|united states)\s+citizenship/i,
  /\b(?:active|current)\s+(?:secret|top secret|ts\/sci|security)\s+clearance\b/i,
  /\b(?:security\s+)?clearance\s+(?:is\s+)?required\b/i,
  // Lets the window run through abbreviations such as "U.S." but not past the end of a sentence.
  /\bmay\s+not\s+be\s+able\s+to\b(?:[^.]|(?<=\b[A-Za-z])\.){0,220}?\bsponsor/i,
];
const YES_SPONSOR = [
  /\b(?:we|company|employer)\s+(?:can\s+|will\s+|do\s+|are able to\s+)?sponsor\b/i,
  /\bwill\s+sponsor\b/i,
  /\b(?:visa|immigration|work permit)\s+sponsorship\s+(?:is\s+|may be\s+)?(?:available|provided|offered|possible)/i,
  /\b(?:offer|offers|offering|provide|provides|providing)\s+(?:visa\s+|immigration\s+)?sponsorship/i,
  /\bsponsorship\s+(?:is\s+)?available\b/i,
  /\b(?:visa|immigration|work permit)\s+(?:support|assistance)\b/i,
  /\bsupport\s+(?:with|for)\s+(?:your\s+)?(?:visa|immigration|work permit)/i,
  /\bh-?1b\s+(?:transfer|sponsorship)\b/i,
  /\b(?:skilled worker visa|kennismigrant|highly skilled migrant|eu blue card|blue card)\b/i,
];

const snippet = (text, i, len) => text.slice(Math.max(0, i - 60), i + Math.max(len, 0) + 100).trim();

function firstMatch(text, patterns) {
  let best = null;
  for (const re of patterns) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.index)) best = m;
  }
  return best;
}

/**
 * What the posting says about visa sponsorship.
 * @returns {{sponsorship: "yes"|"no"|"likely"|"unknown", evidence: string}}
 *   "likely" only when the posting is silent and the company is on the official sponsor list of a
 *   country the job is in (scanner/lib/sponsors). The posting's own words always come first.
 */
export function sponsorship(text, { onOfficialList = false } = {}) {
  // Sentences about export-control licences ("…without sponsorship for an export license") are not about visas.
  const t = (text || "").replace(/[^.]*\bexport licen[cs]e[^.]*\.?/gi, " ");
  const no = firstMatch(t, NO_SPONSOR);
  if (no) return { sponsorship: "no", evidence: snippet(t, no.index, no[0].length) };
  const yes = firstMatch(t, YES_SPONSOR);
  if (yes) return { sponsorship: "yes", evidence: snippet(t, yes.index, yes[0].length) };
  return { sponsorship: onOfficialList ? "likely" : "unknown", evidence: "" };
}

// ---------- Years of experience the posting asks for ----------
export function yearsRequired(text) {
  const re = /(\d{1,2})\s*\+?\s*(?:-|–|to)?\s*(?:\d{1,2}\s*)?\+?\s*(?:or more\s+)?years?['’]?\s+(?:of\s+)?(?:[a-z-]+\s+){0,3}?(?:experience|exp\b)/gi;
  let min = null;
  for (const m of (text || "").matchAll(re)) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 20 && (min === null || n < min)) min = n;
  }
  return min;
}

// ---------- Pay range, if the posting states one ----------
export function salary(text) {
  const money = String.raw`(?:US\$|CA\$|C\$|\$|£|€|USD\s?|CAD\s?|GBP\s?|EUR\s?)\s?\d{1,3}(?:[,.]\d{3})+(?:\.\d+)?|(?:US\$|CA\$|\$|£|€)\s?\d{2,3}(?:\.\d)?\s?[kK]`;
  const m = (text || "").match(new RegExp(`(${money})\\s?(?:-|–|—|to)\\s?(${money}|\\d{1,3}(?:[,.]\\d{3})+|\\d{2,3}\\s?[kK])`));
  return m ? m[0].replace(/\s+/g, " ").trim() : null;
}

/** Parses Workday's "Posted N Days Ago" text. Returns days, or null for "30+ Days Ago" or anything unknown. */
export function workdayDaysAgo(postedOn) {
  const s = String(postedOn || "");
  if (/\d+\+\s*days?/i.test(s)) return null;
  if (/today/i.test(s)) return 0;
  if (/yesterday/i.test(s)) return 1;
  const m = s.match(/(\d+)\s*days?\s*ago/i);
  return m ? Number(m[1]) : null;
}

/** "Gusto, Inc." → "Gusto", "Wolt - English" → "Wolt". */
export function cleanCompany(name) {
  return String(name || "")
    .replace(/\s+-\s+(English|EN|Careers|Jobs|External)$/i, "")
    .replace(/^Careers at\s+/i, "")
    .replace(/,?\s+(Inc\.?|LLC|Ltd\.?|Limited|GmbH|Corp\.?|Corporation|S\.?A\.?|B\.?V\.?|plc)$/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lower-case letters and digits only, for comparing names: "DoorDash USA" → "doordashusa". */
export const nameKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
