// Reads the five sample resumes as PDF, Word (.docx) and text files in a real headless browser,
// through site/resume-file.js, and checks the matcher finds the same profile from each.
//   npm run test:browser   (needs: npx playwright install chromium)
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { startServer } from "./server.mjs";
import { docx } from "./zip.mjs";

const fixture = (n) => readFileSync(new URL(`../fixtures/resumes/${n}`, import.meta.url), "utf8");
const EXPECTED = JSON.parse(fixture("expected.json"));
const KINDS = ["backend", "frontend", "data", "ml", "devops"];

let browser, srv, page;
const requests = [];

before(async () => {
  srv = await startServer();
  browser = await chromium.launch();
  page = await browser.newPage();
  page.on("request", (r) => requests.push(r.url()));
  await page.goto(`${srv.origin}/tests/browser/harness.html`);
  await page.waitForFunction(() => window.__ready === true);
});

after(async () => {
  await browser?.close();
  srv?.server.close();
});

/** A PDF made by Chrome's own print-to-PDF, like a resume saved from Word or Google Docs. */
async function makePdf(text) {
  const p = await browser.newPage();
  const esc = text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  await p.setContent(`<html><body style="font: 11pt Helvetica, Arial, sans-serif; margin: 40px"><pre style="font: inherit; white-space: pre-wrap">${esc}</pre></body></html>`);
  const buf = await p.pdf({ format: "Letter" });
  await p.close();
  return buf;
}

async function read(name, mimeType, buffer) {
  await page.evaluate(() => { window.__result = undefined; });
  await page.setInputFiles("#file", { name, mimeType, buffer });
  await page.waitForFunction(() => window.__result !== undefined && window.__result !== null, null, { timeout: 30000 });
  return page.evaluate(() => window.__result);
}

function checkProfile(kind, r, format) {
  assert.ok(r.ok, `${kind}.${format} read: ${r.error}`);
  const e = EXPECTED[kind];
  for (const s of e.skills) assert.ok(r.profile.skills.includes(s), `${kind}.${format}: finds ${s}`);
  for (const s of e.notSkills) assert.ok(!r.profile.skills.includes(s), `${kind}.${format}: doesn't invent ${s}`);
  assert.equal(r.profile.years, e.years, `${kind}.${format}: years`);
  assert.equal(r.profile.families[0], e.family, `${kind}.${format}: kind of role`);
}

for (const kind of KINDS) {
  test(`${kind} resume: PDF, Word and text give the same profile`, async () => {
    const text = fixture(`${kind}.txt`);
    checkProfile(kind, await read(`${kind}.pdf`, "application/pdf", await makePdf(text)), "pdf");
    checkProfile(kind, await read(`${kind}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", docx(text)), "docx");
    checkProfile(kind, await read(`${kind}.txt`, "text/plain", Buffer.from(text)), "txt");
  });
}

test("PDF keeps line breaks, so sections are found", async () => {
  const r = await read("backend.pdf", "application/pdf", await makePdf(fixture("backend.txt")));
  assert.match(r.text, /\nEducation\n/);
  assert.equal(r.profile.yearsSource, "dates");
});

test("helpful errors: wrong type, scanned image, too large, empty", async () => {
  const png = await read("photo.png", "image/png", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]));
  assert.match(png.error, /PDF, Word \(\.docx\) or text/);

  const p = await browser.newPage();
  await p.setContent('<div style="width:400px;height:300px;background:#888"></div>');
  const imageOnly = await read("scan.pdf", "application/pdf", await p.pdf());
  await p.close();
  assert.match(imageOnly.error, /almost no text/);

  const big = await read("huge.txt", "text/plain", Buffer.alloc(11 * 1024 * 1024, "a"));
  assert.match(big.error, /over 10 MB/);

  const broken = await read("broken.pdf", "application/pdf", Buffer.from("not really a pdf"));
  assert.match(broken.error, /couldn't read that file/);

  const empty = await read("empty.txt", "text/plain", Buffer.from("   \n  "));
  assert.match(empty.error, /almost no text/);
});

test("reading a resume makes no request to any other site", () => {
  const others = requests.filter((u) => !u.startsWith(srv.origin) && !u.startsWith("blob:") && !u.startsWith("data:"));
  assert.deepEqual(others, []);
  assert.ok(requests.some((u) => u.includes("/site/vendor/pdf.min.mjs")), "pdf.js came from this site");
  assert.ok(requests.some((u) => u.includes("/site/vendor/mammoth.browser.min.js")), "mammoth came from this site");
});
