// Syntax-checks every JavaScript file in the repo with `node --check`.
// No dependencies, so it runs the same locally and in CI.
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

// vendor/ holds minified third-party files, checked by hash in tests/vendor.test.mjs instead.
const SKIP = new Set(["node_modules", ".git", ".prototype", "data", "vendor"]);
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(m?js)$/.test(name)) files.push(p);
  }
})(".");

let failed = 0;
for (const f of files) {
  try { execFileSync(process.execPath, ["--check", f], { stdio: "pipe" }); }
  catch (e) { failed++; console.error(`✗ ${f}\n${e.stderr}`); }
}
console.log(`${files.length - failed}/${files.length} files passed the syntax check`);
process.exit(failed ? 1 : 0);
