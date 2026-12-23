import { test } from "node:test";
import assert from "node:assert/strict";
import { makePacer, BudgetError } from "../scanner/lib/pacer.mjs";

function clock() {
  let t = 0;
  return { now: () => t, sleep: async (ms) => { t += ms; }, get t() { return t; } };
}

test("pacer spaces requests by the gap, one at a time", async () => {
  const c = clock();
  const p = makePacer({ minGapMs: 1000, sleep: c.sleep, now: c.now });
  const starts = [];
  await Promise.all([1, 2, 3].map(async () => { await p.turn(); starts.push(c.t); p.ok(); }));
  assert.deepEqual(starts, [0, 1000, 2000]);
});

test("pacer doubles the gap on refusal, up to the maximum, and eases back after successes", async () => {
  const c = clock();
  const p = makePacer({ minGapMs: 1000, maxGapMs: 5000, easeAfter: 2, sleep: c.sleep, now: c.now });
  p.refused(); assert.equal(p.gapMs, 2000);
  p.refused(); assert.equal(p.gapMs, 4000);
  p.refused(); assert.equal(p.gapMs, 5000, "capped");
  p.ok(); p.ok(); assert.equal(p.gapMs, 4000, "eases by 20% after 2 successes");
  for (let i = 0; i < 40; i++) p.ok();
  assert.equal(p.gapMs, 1000, "never below the minimum");
});

test("pacer refuses a turn that would come after the deadline, without waiting", async () => {
  const c = clock();
  const p = makePacer({ minGapMs: 1000, sleep: c.sleep, now: c.now });
  await p.turn(5000);
  await assert.rejects(p.turn(500), BudgetError);
  assert.equal(c.t, 0, "did not sleep");
  await p.turn(5000);
  assert.equal(c.t, 1000, "the queue still works after a refused turn");
});
