// Official sponsor lists (Stage 7.1): name matching, the four readers, list age, and the download step.
import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sponsorKey, namesOf } from "../scanner/lib/sponsors/names.mjs";
import { parseCSV, csvObjects, unzipEntry, xlsxRows } from "../scanner/lib/sponsors/files.mjs";
import { UK, USA, CANADA, NETHERLANDS, prettyDate } from "../scanner/lib/sponsors/lists.mjs";
import { loadLists, makeLookup } from "../scanner/lib/sponsors/records.mjs";
import { refreshLists, FETCHERS } from "../scanner/sponsors.mjs";
import { makeJob } from "../scanner/lib/job.mjs";
import { NOW } from "./helpers.mjs";

// ---------- names ----------
test("sponsorKey: legal forms, punctuation, case and accents don't matter", () => {
  for (const [a, b] of [
    ["Acme Ltd", "ACME LIMITED"], ["Acme, Inc.", "acme"], ["The Acme Company", "Acme"], ["Acme B.V.", "ACME BV"],
    ["Société Générale S.A.", "societe generale"], ["Snowflake Computing U.K. Limited", "snowflake computing"],
    ["Box.com (UK) Limited", "box com"], ["Ben & Jerry's", "ben and jerry s"], ["COHERE US INC", "cohere"],
  ]) assert.equal(sponsorKey(a), sponsorKey(b), `${a} vs ${b}`);
});

test("sponsorKey: different companies stay different (no prefix matching)", () => {
  assert.notEqual(sponsorKey("Monzo Bank Ltd"), sponsorKey("Monzo"), "a hand-checked name is needed, never a guess");
  assert.notEqual(sponsorKey("Block Builders Ltd"), sponsorKey("Block"));
  assert.notEqual(sponsorKey("Elastic Path Software Inc."), sponsorKey("Elastic"));
  assert.equal(sponsorKey("Limited"), "limited", "a name that is only a legal form is kept");
});

test("namesOf: legal and trading names are both kept", () => {
  assert.deepEqual(namesOf("MAPLEBEAR INC D/B/A INSTACART").map(sponsorKey), ["maplebear", "instacart"]);
  assert.deepEqual(namesOf("ANTHROPIC PBC D B A ANTHROPIC INC").map(sponsorKey), ["anthropic", "anthropic"]);
  assert.deepEqual(namesOf("Roofoods Ltd t/a Deliveroo").map(sponsorKey), ["roofoods", "deliveroo"]);
  assert.deepEqual(namesOf("Social Promotions Limited (T/A Popsa)").map(sponsorKey), ["social promotions", "popsa"]);
  assert.deepEqual(namesOf("AgileBits UK Ltd trading as 1Password").map(sponsorKey), ["agilebits", "1password"]);
  assert.deepEqual(namesOf("Tabard Ltd").map(sponsorKey), ["tabard"], "'ta' inside a word is not a trading name");
});

// ---------- file formats ----------
test("parseCSV: quotes, escaped quotes, commas and newlines inside quotes, BOM, CRLF", () => {
  const rows = parseCSV('\uFEFFa,b,c\r\n"x, y","say ""hi""","line1\nline2"\r\n1,,3');
  assert.deepEqual(rows, [["a", "b", "c"], ["x, y", 'say "hi"', "line1\nline2"], ["1", "", "3"]]);
  assert.deepEqual(csvObjects("Name,Town\n Acme ,London\n,\n"), [{ Name: "Acme", Town: "London" }]);
});

// A minimal ZIP writer, only for building test XLSX files.
function makeZip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text)), n = Buffer.from(name);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(Buffer.byteLength(text), 22); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(Buffer.byteLength(text), 24); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, data); central.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}
const sheet = (rows) => `<worksheet><sheetData>${rows.join("")}</sheetData></worksheet>`;
const LMIA_XLSX = makeZip({
  "xl/sharedStrings.xml": `<sst><si><t>Employers Who Were Issued a Positive LMIA, April to June 2026</t></si><si><t>Province/Territory</t></si><si><t>Program Stream</t></si><si><t>Employer</t></si><si><t>Approved Positions</t></si><si><r><t>Stripe</t></r></si><si><t>Ontario</t></si><si><t>Cohere Inc.</t></si><si><t>Tim &amp; Co Ltd</t></si></sst>`,
  "xl/worksheets/sheet1.xml": sheet([
    `<row r="1"><c r="A1" t="s"><v>0</v></c></row>`,
    `<row r="2"><c r="A2" t="s"><v>1</v></c><c r="B2" t="s"><v>2</v></c><c r="C2" t="s"><v>3</v></c><c r="E2" t="s"><v>4</v></c></row>`,
    `<row r="3"><c r="A3" t="s"><v>6</v></c><c r="C3" t="s"><v>5</v></c><c r="E3"><v>4</v></c></row>`,
    `<row r="4"><c r="A4" t="s"><v>6</v></c><c r="C4" t="s"><v>5</v></c><c r="E4"><v>2</v></c></row>`,
    `<row r="5"><c r="C5" t="inlineStr"><is><t>Wealthsimple Technologies Inc.</t></is></c><c r="E5"><v>1</v></c></row>`,
    `<row r="6"><c r="C6" t="s"><v>8</v></c></row>`,
  ]),
});

test("xlsxRows: shared and inline strings, rich text, gaps between columns", () => {
  const rows = xlsxRows(LMIA_XLSX);
  assert.deepEqual(rows[1], ["Province/Territory", "Program Stream", "Employer", "", "Approved Positions"]);
  assert.deepEqual(rows[2], ["Ontario", "", "Stripe", "", "4"]);
  assert.equal(rows[4][2], "Wealthsimple Technologies Inc.");
  assert.equal(rows[5][2], "Tim & Co Ltd");
});

test("unzipEntry: missing entries and non-zip data", () => {
  assert.equal(unzipEntry(LMIA_XLSX, "nope.xml"), null);
  assert.throws(() => unzipEntry(Buffer.from("not a zip at all, just some text"), "x"), /not a zip/);
});

// ---------- UK ----------
const UK_CSV = `Organisation Name,Town/City,County,Type & Rating,Route
Monzo Bank Ltd,London,,Worker (A rating),Skilled Worker
Monzo Bank Ltd,London ,,Worker (A rating),Global Business Mobility: Senior or Specialist Worker
"Acme Farms, Ltd",Kent,,Temporary Worker (A rating),Seasonal Worker
Roofoods Ltd t/a Deliveroo,London,,Worker (A rating),Skilled Worker
Revolut Ltd,London,,Worker (A rating),Scale-up
`;

test("UK: finds the CSV on the GOV.UK content API and reads only routes that fit tech jobs", () => {
  const loc = UK.locate({ public_updated_at: "2026-12-24T09:34:17+00:00", details: { attachments: [
    { title: "Register of Worker and Temporary Worker licensed sponsors", content_type: "text/csv", url: "https://assets.publishing.service.gov.uk/media/x/Worker_Register_-_2026-12-24.csv" },
  ] } });
  assert.deepEqual(loc, { url: "https://assets.publishing.service.gov.uk/media/x/Worker_Register_-_2026-12-24.csv", asOf: "2026-12-24" });
  assert.throws(() => UK.locate({ details: { attachments: [] } }), /no CSV/);
  const e = UK.parse(UK_CSV);
  assert.deepEqual(Object.keys(e).sort(), ["deliveroo", "monzo bank", "revolut", "roofoods"]);
  assert.equal(e["monzo bank"], 1);
  assert.equal(e["acme farms"], undefined, "seasonal workers are not a tech route");
});

// ---------- USA ----------
const USCIS_CSV = `"Fiscal Year",Employer,"Initial Approval","Initial Denial","Continuing Approval","Continuing Denial",NAICS,"Tax ID",State,City,ZIP
2023,"STRIPE INC",7,0,48,1,52,1234,CA,SOUTH SAN FRANCISCO,94080
2023,"STRIPE INC",0,0,6,0,52,1234,CA,S SAN FRAN,94080
2023,"MAPLEBEAR INC D/B/A INSTACART",0,0,42,0,45,0001,CA,SAN FRANCISCO,94107
2023,"ANTHROPIC PBC D B A ANTHROPIC INC",1,0,0,0,54,0002,CA,SAN FRANCISCO,94110
2023,"DENIED ONLY LLC",0,3,0,2,54,0003,TX,AUSTIN,73301
2023,,1,0,0,0,51,8070,DE,WILMINGTON,19801
`;

test("USA: approvals are summed per employer, trading names count, denied-only employers are left out", () => {
  const { entries, fy } = USA.parse(USCIS_CSV);
  assert.equal(fy, 2023);
  assert.equal(entries.stripe, 61);
  assert.equal(entries.instacart, 42);
  assert.equal(entries.maplebear, 42);
  assert.equal(entries.anthropic, 1, "legal and trading name reduce to one key: counted once");
  assert.equal(entries["denied only"], undefined);
  assert.equal(USA.asOf(2023), "2023-09-30");
  assert.throws(() => USA.parse("Employer,Count\nX,1"), /Fiscal Year/);
});

// ---------- Canada ----------
test("Canada: picks the newest English quarter and reads XLSX or CSV", () => {
  const pkg = { result: { resources: [
    { url: "https://open.canada.ca/x/tfwp_2025q4_pos_en.xlsx" },
    { url: "https://open.canada.ca/x/tfwp_2026q2_pos_fr.xlsx" },
    { url: "https://open.canada.ca/x/tfwp_2026q2_pos_en.xlsx" },
    { url: "https://open.canada.ca/x/tfwp_2026q1_pos_en.csv" },
  ] } };
  assert.deepEqual(CANADA.locate(pkg), { url: "https://open.canada.ca/x/tfwp_2026q2_pos_en.xlsx", year: 2026, quarter: 2, format: "xlsx" });
  assert.throws(() => CANADA.locate({ result: { resources: [] } }), /no English/);
  const e = CANADA.parse(LMIA_XLSX, "xlsx");
  assert.equal(e.stripe, 6, "positions are summed across rows");
  assert.equal(e["wealthsimple technologies"], 1);
  assert.equal(e.tim, 1, "a row without a number counts as one ('Tim & Co Ltd' → 'tim')");
  const csv = CANADA.parse(Buffer.from("Title line\nProvince/Territory,Program Stream,Employer,Address,Occupation,Incorporate Status,Approved LMIAs,Approved Positions\nOntario,High Wage,Cohere Inc.,Toronto,2173,Yes,1,3\n"), "csv");
  assert.equal(csv.cohere, 3);
  assert.deepEqual([1, 2, 3, 4].map((q) => CANADA.asOf(2026, q)), ["2026-03-31", "2026-06-30", "2026-09-30", "2026-12-31"]);
  assert.throws(() => CANADA.parseRows([["no", "header"]]), /no Employer column/);
});

// ---------- Netherlands ----------
const IND_HTML = `<p>The register is updated once a month.</p><p>This register was updated on 1 December 2026.</p>
<table><thead><tr><th scope="col">Organisation</th><th scope="col">KVK (Chamber of Commerce) number</th></tr></thead><tbody>
<tr><th scope="row">Adyen N.V.</th><td>34259528</td></tr>
<tr><th scope="row">Booking.com B.V.</th><td>31047344</td></tr>
<tr><th scope="row">"AAE" Advanced &amp; Automated B.V.</th><td>17037842</td></tr>
<tr><th scope="row">Foreign Org Without KVK</th><td></td></tr>
</tbody></table>`;

test("Netherlands: reads the register table and its 'updated on' date", () => {
  const { entries, asOf } = NETHERLANDS.parse(IND_HTML);
  assert.equal(asOf, "2026-12-01");
  assert.deepEqual(Object.keys(entries).sort(), ["aae advanced and automated", "adyen", "booking com", "foreign org without kvk"]);
  assert.throws(() => NETHERLANDS.parse("<table></table>"), /updated on/);
  assert.equal(prettyDate("2026-12-01"), "1 Dec 2026");
});

// ---------- saved lists: age limits ----------
function listsDir(lists) {
  const dir = mkdtempSync(join(tmpdir(), "vjr-sponsors-"));
  for (const [c, l] of Object.entries(lists)) writeFileSync(join(dir, `${c}.json`), typeof l === "string" ? l : JSON.stringify(l));
  return dir;
}

test("loadLists: a list past its age limit is not used; missing and broken files are reported", () => {
  const now = Date.parse("2026-12-25T12:00:00Z");
  const dir = listsDir({
    UK: { asOf: "2026-11-01", period: "1 Nov 2026", entries: { monzo: 1 } }, // 54 days: over 21
    USA: { asOf: "2023-09-30", period: "FY2023", entries: { stripe: 61 } }, // a yearly file: no limit
    Canada: "{not json",
  });
  const { lists, status } = loadLists(dir, now);
  assert.deepEqual(Object.keys(lists), ["USA"]);
  assert.equal(status.UK.status, "stale");
  assert.equal(status.USA.status, "ok");
  assert.equal(status.Canada.status, "unreadable");
  assert.equal(status.Netherlands.status, "missing");
  assert.equal(loadLists(listsDir({ UK: { asOf: "2026-12-20", period: "20 Dec 2026", entries: {} } }), now).status.UK.status, "ok");
});

// ---------- lookup ----------
const LISTS = {
  UK: { asOf: "2026-12-24", period: "24 Dec 2026", entries: { "monzo bank": 1, box: 1, "box com": 1, ripple: 1 } },
  USA: { asOf: "2023-09-30", period: "FY2023", entries: { stripe: 61, elastic: 1, elasticsearch: 8, anthropic: 1 } },
  Canada: { asOf: "2026-06-30", period: "2026 Q2", entries: { stripe: 6 } },
  Netherlands: { asOf: "2026-12-01", period: "1 Dec 2026", entries: { adyen: 1 } },
};

test("makeLookup: exact match on the list of each country the job is in, described with its date", () => {
  const r = makeLookup(LISTS);
  assert.deepEqual(r(["Stripe"], ["USA", "Canada", "UK"]), [
    { country: "USA", text: "61 H-1B approvals in FY2023 (USCIS)" },
    { country: "Canada", text: "Positive LMIA in 2026 Q2 (ESDC)" },
  ]);
  assert.deepEqual(r(["Anthropic"], ["USA"]), [{ country: "USA", text: "1 H-1B approval in FY2023 (USCIS)" }]);
  assert.deepEqual(r(["Adyen"], ["Netherlands"]), [{ country: "Netherlands", text: "IND recognised sponsor (register of 1 Dec 2026)" }]);
  assert.deepEqual(r(["Monzo"], ["UK"]), [], "no guessing: 'Monzo' is not 'Monzo Bank'");
  assert.deepEqual(r(["Stripe"], ["Germany"]), [], "countries without a list get nothing");
});

test("makeLookup: hand-checked names replace the automatic match, and [] removes a wrong one", () => {
  const r = makeLookup(LISTS, {
    _comment: "ignored",
    Monzo: { UK: ["Monzo Bank Ltd"] },
    Box: { UK: ["Box.com (UK) Limited"] },
    Ripple: { UK: [] },
    Elastic: { USA: ["ELASTICSEARCH INC"] },
  });
  assert.equal(r(["Monzo"], ["UK"])[0].text, "Licensed UK sponsor (register of 24 Dec 2026)");
  assert.equal(r(["Box", "box"], ["UK"]).length, 1);
  assert.deepEqual(r(["Ripple"], ["UK"]), [], "the automatic 'Ripple' entry was another company");
  assert.equal(r(["Elastic"], ["USA"])[0].text, "8 H-1B approvals in FY2023 (USCIS)", "not the 1 approval of an unrelated 'Elastic'");
});

test("makeJob: the label and the records together; the posting's 'no' still wins", () => {
  const recordsFor = makeLookup(LISTS);
  const base = { source: "gh", board: "stripe", company: "Stripe, Inc.", id: "1", title: "Backend Engineer", url: "https://x.test/1", location: "Toronto, ON", postedMs: NOW };
  const silent = makeJob({ ...base, text: "Build payment systems in Go.", recordsFor });
  assert.equal(silent.sponsorship, "likely");
  assert.deepEqual(silent.records, [{ country: "Canada", text: "Positive LMIA in 2026 Q2 (ESDC)" }]);
  const refuses = makeJob({ ...base, text: "We are unable to sponsor visas for this role.", recordsFor });
  assert.equal(refuses.sponsorship, "no", "the company is on the list, but this posting says no");
  assert.equal(refuses.records.length, 1, "the fact is still shown next to it");
  const elsewhere = makeJob({ ...base, location: "Berlin, Germany", text: "Go.", recordsFor });
  assert.equal(elsewhere.sponsorship, "unknown");
  assert.equal("records" in elsewhere, false);
});

// ---------- download step ----------
const FULL_HTML = IND_HTML;
function govFetch({ ukDown = false, usYears = [2023] } = {}) {
  const calls = [];
  const res = (body, type = "text/plain", status = 200) => ({
    ok: status < 400, status, headers: { get: (h) => (h === "content-type" ? type : null) },
    arrayBuffer: async () => (Buffer.isBuffer(body) ? body : Buffer.from(body)),
  });
  const fetchImpl = async (url) => {
    calls.push(url);
    if (url === UK.api) return ukDown ? res("", "text/html", 503) : res(JSON.stringify({ details: { attachments: [{ title: "Worker register", content_type: "text/csv", url: "https://assets.test/Register_-_2026-12-24.csv" }] } }), "application/json");
    if (url.startsWith("https://assets.test/")) return res(UK_CSV, "text/csv");
    const fy = url.match(/datahubexport-(\d{4})\.csv$/);
    if (fy) return usYears.includes(Number(fy[1])) ? res(USCIS_CSV.replace(/^2023,/gm, `${fy[1]},`), "text/csv") : res("<html>Page not found</html>", "text/html", Number(fy[1]) % 2 ? 404 : 200);
    if (url === CANADA.api) return res(JSON.stringify({ result: { resources: [{ url: "https://open.canada.test/tfwp_2026q2_pos_en.xlsx" }] } }), "application/json");
    if (url.startsWith("https://open.canada.test/")) return res(LMIA_XLSX, "application/octet-stream");
    if (url === NETHERLANDS.page) return res(FULL_HTML, "text/html");
    return res("", "text/html", 404);
  };
  return { fetchImpl, calls };
}
const small = { UK: 1, USA: 1, Canada: 1, Netherlands: 1 };

test("refreshLists: writes every list with its date and source", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vjr-refresh-"));
  const { fetchImpl } = govFetch();
  const summary = await refreshLists(dir, { fetchImpl, nowMs: NOW, log: () => {}, minEntries: small });
  assert.match(summary.UK, /^updated/);
  const usa = JSON.parse(readFileSync(join(dir, "USA.json"), "utf8"));
  assert.equal(usa.period, "FY2023");
  assert.equal(usa.entries.stripe, 61);
  assert.equal(usa.source, "USCIS H-1B Employer Data Hub");
  assert.equal(JSON.parse(readFileSync(join(dir, "Canada.json"), "utf8")).period, "2026 Q2");
  assert.equal(JSON.parse(readFileSync(join(dir, "Netherlands.json"), "utf8")).asOf, "2026-12-01");
  assert.equal(JSON.parse(readFileSync(join(dir, "UK.json"), "utf8")).fetchedAt, new Date(NOW).toISOString());
});

test("refreshLists: a failing site keeps the last good copy; a suspiciously small list is refused", async () => {
  const dir = listsDir({ UK: { country: "UK", asOf: "2026-12-10", period: "10 Dec 2026", fetchedAt: "2026-12-10T11:00:00Z", entries: { old: 1 } } });
  const logs = [];
  const summary = await refreshLists(dir, { fetchImpl: govFetch({ ukDown: true }).fetchImpl, nowMs: NOW, log: (m) => logs.push(m), minEntries: { ...small, Netherlands: 100 } });
  assert.match(summary.UK, /FAILED \(HTTP 503.*kept the copy of 10 Dec 2026/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir, "UK.json"), "utf8")).entries, { old: 1 });
  assert.match(summary.Netherlands, /FAILED \(only 4 names.*no earlier copy/);
  assert.equal(existsSync(join(dir, "Netherlands.json")), false);
  assert.equal(logs.length, 4, "one line per country");
});

test("USA fetcher: tries newer fiscal years first and skips web pages served instead of a CSV", async () => {
  const { fetchImpl, calls } = govFetch({ usYears: [2023, 2024] });
  const list = await FETCHERS.USA(fetchImpl, Date.parse("2026-12-25T00:00:00Z"));
  assert.equal(list.period, "FY2024");
  assert.deepEqual(calls.map((u) => u.match(/(\d{4})\.csv$/)[1]), ["2027", "2026", "2025", "2024"]);
  await assert.rejects(FETCHERS.USA(govFetch({ usYears: [] }).fetchImpl, NOW), /no USCIS file/);
});
