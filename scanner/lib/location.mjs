// Location text → the target countries it names (USA, Canada, UK and Europe).
// A location can list several places ("New York, NY; London, UK"); each part is checked on its own,
// and parts that name a non-target place (India, Israel, Brazil…) are skipped, so "Pune, IN" or
// "Tel Aviv, IL" are never mistaken for Indiana or Illinois.

const US_STATES = "Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming|District of Columbia";
const US_CITIES = "San Francisco|New York City|NYC|Seattle|Austin|Boston|Chicago|Denver|Atlanta|Los Angeles|Bay Area|Palo Alto|Mountain View|Sunnyvale|San Jose|Menlo Park|Miami|Dallas|Portland|Salt Lake City|Phoenix|Pittsburgh|Philadelphia|Minneapolis|Raleigh|Bellevue|Redmond|Kirkland|Brooklyn|San Diego|Santa Clara|Santa Monica|Oakland|Irvine|O'Fallon|Jersey City|Charlotte|Nashville|Detroit|Columbus|Houston|Plano|Frisco|Reston|McLean|Arlington|Somerville|San Mateo|Foster City|Lehi|Boulder|Durham|Tampa|Orlando|Baltimore|Richmond|Wilmington|Hoboken|Stamford|Purchase|Ann Arbor|Madison|Milwaukee|St\\.? Louis|Kansas City|Cincinnati|Cleveland|Indianapolis|Omaha|Las Vegas|Sacramento|Fremont|Cupertino|Burlingame|Emeryville|Herndon|Alpharetta|Scottsdale|Tempe|Chandler";
const US_CODES = "AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC";

// Accents are folded away before matching ("Bogotá" → "Bogota"), because \b in JavaScript
// regular expressions treats accented letters as non-letters.
const fold = (s) => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const folded = (re) => new RegExp(fold(re.source), re.flags);

const RAW_PATTERNS = [
  ["USA", new RegExp(String.raw`\b(United States|USA|U\.S\.A?\.?|US|America|${US_STATES}|${US_CITIES})\b`, "i")],
  ["Canada", /\b(Canada|Toronto|Vancouver|Montr[eé]al|Ottawa|Calgary|Waterloo|Edmonton|Burnaby|Ontario|Qu[eé]bec|British Columbia|Alberta|Halifax|Winnipeg|Kitchener|Mississauga|Markham)\b|,\s*(ON|BC|QC|AB|MB|NS)\b/i],
  ["UK", /\b(United Kingdom|UK|U\.K\.|Great Britain|England|Scotland|Wales|Northern Ireland|London|Manchester|Edinburgh|Cardiff|Bristol|Oxford|Glasgow|Leeds|Belfast|Birmingham|Nottingham|Reading|Cambridge,?\s*(UK|England|United Kingdom))\b/i],
  ["Ireland", /\b(Ireland|Dublin|Cork|Galway|Limerick)\b/i],
  ["Germany", /\b(Germany|Deutschland|Berlin|Munich|München|Hamburg|Frankfurt|Cologne|Köln|Stuttgart|Düsseldorf|Leipzig)\b/i],
  ["Netherlands", /\b(Netherlands|Amsterdam|Rotterdam|Utrecht|The Hague|Eindhoven)\b/i],
  ["France", /\b(France|Paris|Lyon|Toulouse|Nantes|Bordeaux|Lille|Sophia Antipolis)\b/i],
  ["Spain", /\b(Spain|España|Madrid|Barcelona|Valencia|Málaga|Malaga)\b/i],
  ["Portugal", /\b(Portugal|Lisbon|Lisboa|Porto)\b/i],
  ["Poland", /\b(Poland|Warsaw|Kraków|Krakow|Wrocław|Wroclaw|Gdańsk|Gdansk|Poznań|Poznan)\b/i],
  ["Sweden", /\b(Sweden|Stockholm|Gothenburg|Malmö|Malmo)\b/i],
  ["Denmark", /\b(Denmark|Copenhagen|Aarhus)\b/i],
  ["Finland", /\b(Finland|Helsinki)\b/i],
  ["Norway", /\b(Norway|Oslo)\b/i],
  ["Switzerland", /\b(Switzerland|Zurich|Zürich|Geneva|Lausanne|Basel)\b/i],
  ["Austria", /\b(Austria|Vienna|Wien)\b/i],
  ["Belgium", /\b(Belgium|Brussels|Antwerp|Ghent)\b/i],
  ["Italy", /\b(Italy|Milan|Milano|Rome|Turin|Torino)\b/i],
  ["Czechia", /\b(Czechia|Czech Republic|Prague|Brno)\b/i],
  ["Estonia", /\b(Estonia|Tallinn)\b/i],
  ["Lithuania", /\b(Lithuania|Vilnius)\b/i],
  ["Romania", /\b(Romania|Bucharest|Cluj)\b/i],
  ["Greece", /\b(Greece|Athens)\b/i],
];
// Two-letter state codes ("Austin, TX", "CA - San Jose") are only a fallback: they count when nothing
// else in that part names a country, so "DE-Berlin" stays Germany. Case-sensitive, so ", in office" isn't Indiana.
const US_CODE_FALLBACK = new RegExp(String.raw`,\s*(${US_CODES})\b|^(${US_CODES})\s*[-–]`);

export const COUNTRY_PATTERNS = RAW_PATTERNS.map(([c, re]) => [c, folded(re)]);
export const TARGET_COUNTRIES = COUNTRY_PATTERNS.map(([c]) => c).concat("Europe (any)");

// Places outside the target countries, including ones whose codes collide with US states
// (IN India, IL Israel, DE, CO Colombia, AR Argentina, ID Indonesia, PA Panama, MA Morocco…).
const NON_TARGET = folded(/\b(Latin America|LATAM|South America|Central America|India|Bengaluru|Bangalore|Hyderabad|Pune|Mumbai|Chennai|Gurgaon|Gurugram|Noida|Delhi|Kolkata|Ahmedabad|Israel|Tel Aviv|Herzliya|Haifa|Jerusalem|Brazil|Brasil|São Paulo|Sao Paulo|Rio de Janeiro|Mexico|Ciudad de M[eé]xico|Guadalajara|Monterrey|Argentina|Buenos Aires|Colombia|Bogot[aá]|Medell[ií]n|Chile|Santiago|Peru|Lima|Costa Rica|Uruguay|Montevideo|Singapore|Japan|Tokyo|China|Beijing|Shanghai|Shenzhen|Hong Kong|Taiwan|Taipei|Korea|Seoul|Australia|Sydney|Melbourne|Brisbane|Perth|New Zealand|Auckland|Philippines|Manila|Indonesia|Jakarta|Vietnam|Ho Chi Minh|Hanoi|Thailand|Bangkok|Malaysia|Kuala Lumpur|UAE|Dubai|Abu Dhabi|Saudi|Riyadh|Egypt|Cairo|Nigeria|Lagos|Kenya|Nairobi|South Africa|Cape Town|Johannesburg|Turkey|T[uü]rkiye|Istanbul|Pakistan|Karachi|Lahore|Bangladesh|Dhaka|Sri Lanka|Colombo|Morocco|Panama|Ukraine|Kyiv|Serbia|Belgrade|Armenia|Yerevan|Georgia,\s*Tbilisi|Tbilisi)\b/i);

// Europe-wide remote roles.
const EUROPE_WIDE = /\b(Europe|European Union|EMEA|EU)\b/i;

/** Target countries named in a location string, in a stable order, without duplicates. */
export function countriesOf(location) {
  const found = new Set();
  let europeWide = false;
  for (const part of fold(location || "").split(/\s*(?:;|\||\n|\/(?=\s)|\bor\b)\s*/)) {
    if (!part || NON_TARGET.test(part)) continue;
    let hit = false;
    for (const [country, re] of COUNTRY_PATTERNS) if (re.test(part)) { found.add(country); hit = true; }
    if (!hit && US_CODE_FALLBACK.test(part)) { found.add("USA"); hit = true; }
    if (!hit && EUROPE_WIDE.test(part)) europeWide = true;
  }
  const out = COUNTRY_PATTERNS.map(([c]) => c).filter((c) => found.has(c));
  if (!out.length && europeWide) out.push("Europe (any)");
  return out;
}

export function isRemote(location) {
  return /\bremote\b|\banywhere\b|\bwork from home\b/i.test(String(location || ""));
}
