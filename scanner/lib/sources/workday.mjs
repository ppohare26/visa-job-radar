import { plainText, isTechRole, workdayDaysAgo } from "../classify.mjs";
import { makeJob } from "../job.mjs";
import { countriesOf } from "../location.mjs";
import { HttpError } from "../http.mjs";
import { BudgetError, makePacer } from "../pacer.mjs";

// Workday career sites expose a JSON API (the one their own pages use). It rate-limits hard, so:
// - every Workday request in a scan goes through one shared pacer (see pacer.mjs);
// - listings come newest first, so paging stops at the first page that is all older than the cutoff;
// - each company has its own deadline (a fair share of the scan budget) and returns what it has by then;
// - only the newest postings get their full description fetched (maxDetails); the rest are listed
//   from the search results alone (title, place, date).
export const WORKDAY_DEFAULTS = {
  queries: [{ q: "engineer", pages: 10 }, { q: "developer", pages: 3 }],
  maxDetails: 20,
  detailDays: 14,
  attempts: 6,
};

async function call(ctx, pacer, deadline, url, opts, attempts) {
  for (let i = 0; i < attempts; i++) {
    await pacer.turn(deadline);
    try {
      const d = await ctx.getJSON(url, opts, { tries: 1 });
      pacer.ok();
      return d;
    } catch (e) {
      if (e instanceof HttpError && (e.status === 429 || e.status >= 500)) { pacer.refused(); continue; }
      if (!(e instanceof HttpError)) { pacer.refused(); if (i < attempts - 1) continue; } // network error/timeout
      throw e;
    }
  }
  throw new Error("Workday kept refusing (HTTP 429)");
}

export async function workday(board, ctx) {
  const o = { ...WORKDAY_DEFAULTS, ...(ctx.workday || {}) };
  const pacer = ctx.workdayPacer || makePacer({ sleep: ctx.sleep, minGapMs: 0 });
  const deadline = ctx.boardDeadline ?? Infinity;
  const base = `https://${board.host}/wday/cxs/${board.tenant}/${board.site}`;
  const maxDays = Math.floor((ctx.nowMs - ctx.cutoffMs) / 864e5);
  const seen = new Map();
  let partial = null;

  try {
    for (const { q, pages } of o.queries) {
      for (let page = 0; page < pages; page++) {
        const d = await call(ctx, pacer, deadline, `${base}/jobs`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: page * 20, searchText: q }),
        }, o.attempts);
        const posts = d.jobPostings || [];
        let tooOld = 0;
        for (const p of posts) {
          const days = workdayDaysAgo(p.postedOn);
          if (days === null || days > maxDays) { tooOld++; continue; }
          if (!p.externalPath || seen.has(p.externalPath) || !isTechRole(p.title)) continue;
          seen.set(p.externalPath, { p, days });
        }
        if (posts.length < 20 || tooOld === posts.length) break; // the rest are older
      }
    }
  } catch (e) {
    if (!seen.size) throw e;
    partial = `listing stopped early: ${e.message}`;
  }

  // Newest first. Descriptions for the newest ones that may be in a target country.
  const entries = [...seen.entries()].sort((a, b) => a[1].days - b[1].days);
  let details = 0;
  let stopDetails = false;
  const jobs = [];
  for (const [path, { p, days }] of entries) {
    let text = "";
    let location = p.locationsText || "";
    const listedPlace = /^\d+ Locations?$/i.test(location) ? null : countriesOf(location).length > 0;
    if (listedPlace === false) continue; // the listing already shows it's outside the target countries
    if (!stopDetails && days <= o.detailDays && details < o.maxDetails) {
      try {
        const det = await call(ctx, pacer, deadline, `${base}${path}`, {}, o.attempts);
        details++;
        const info = det.jobPostingInfo || {};
        if (info.canApply === false) continue;
        text = plainText(info.jobDescription);
        location = [info.location, ...(info.additionalLocations || [])].filter(Boolean).join("; ") || location;
      } catch (e) {
        stopDetails = true;
        if (e instanceof BudgetError || !partial) partial = partial || `descriptions stopped early: ${e.message}`;
      }
    }
    const job = makeJob({
      source: "wd", board: board.tenant, company: board.name, id: path.split("_").pop() || path, title: p.title,
      url: `https://${board.host}/en-US/${board.site}${path}`, location,
      postedMs: ctx.nowMs - days * 864e5, text, knownSponsors: ctx.knownSponsors,
    });
    if (job) jobs.push(job);
  }
  return { jobs, partial, details };
}
