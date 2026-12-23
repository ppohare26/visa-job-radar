// One request at a time, with an adaptive pause between requests.
// Workday allows a short burst (about 10 requests) and then refuses for a while, and the limit
// appears to be shared across all Workday sites for one caller. So every Workday request in a scan
// goes through one pacer:
//   - a refusal (429) or server error doubles the pause (up to maxGapMs);
//   - every `easeAfter` successes in a row shrink it by 20% (down to minGapMs).
// Waits never run past the deadline: when the deadline is reached the request throws instead.

export class BudgetError extends Error {
  constructor() { super("scan time budget used up"); }
}

export function makePacer({ minGapMs = 3000, maxGapMs = 30000, easeAfter = 5, sleep, now = Date.now } = {}) {
  let gap = minGapMs;
  let nextAt = 0;
  let streak = 0;
  let chain = Promise.resolve();
  const stats = { requests: 0, refusals: 0, maxGapMs: minGapMs };

  /** Waits for this caller's turn. Rejects with BudgetError if the turn would come after `deadline`. */
  function turn(deadline = Infinity) {
    const mine = chain.then(async () => {
      const wait = Math.max(0, nextAt - now());
      if (now() + wait > deadline) throw new BudgetError();
      if (wait) await sleep(wait);
      nextAt = now() + gap;
    });
    chain = mine.catch(() => {});
    return mine;
  }

  function ok() {
    stats.requests++;
    if (++streak >= easeAfter) { gap = Math.max(minGapMs, Math.round(gap * 0.8)); streak = 0; }
  }

  function refused() {
    stats.requests++;
    stats.refusals++;
    streak = 0;
    gap = Math.min(maxGapMs, gap * 2);
    stats.maxGapMs = Math.max(stats.maxGapMs, gap);
    nextAt = now() + gap;
  }

  return { turn, ok, refused, stats, get gapMs() { return gap; } };
}
