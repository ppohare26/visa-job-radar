// The vendored PDF and Word readers must be exactly the files recorded in site/vendor/README.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";

const dir = new URL("../site/vendor/", import.meta.url);
const readme = readFileSync(new URL("README.md", dir), "utf8");
const recorded = Object.fromEntries([...readme.matchAll(/\| `([^`]+)` \|[^\n]*\| `([0-9a-f]{64})` \|/g)].map((m) => [m[1], m[2]]));

test("every vendored script is recorded with its SHA-256", () => {
  const scripts = readdirSync(dir).filter((f) => /\.(m?js)$/.test(f));
  assert.deepEqual(scripts.sort(), Object.keys(recorded).sort());
});

for (const [file, hash] of Object.entries(recorded)) {
  test(`${file} matches its recorded SHA-256`, () => {
    const actual = createHash("sha256").update(readFileSync(new URL(file, dir))).digest("hex");
    assert.equal(actual, hash);
  });
}

test("vendored licences are present", () => {
  assert.match(readFileSync(new URL("LICENSE.pdfjs", dir), "utf8"), /Apache License/);
  assert.match(readFileSync(new URL("LICENSE.mammoth", dir), "utf8"), /BSD|Redistribution/);
});
