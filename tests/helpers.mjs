// A fake network for tests: maps URL patterns to responses, records every call.
export const NOW = Date.parse("2026-12-22T12:00:00Z");
export const daysAgo = (d) => NOW - d * 864e5;
export const iso = (d) => new Date(daysAgo(d)).toISOString();

export function fakeFetch(routes) {
  const calls = [];
  const counters = new Map();
  const fetchImpl = async (url, opts = {}) => {
    calls.push({ url, method: opts.method || "GET", body: opts.body });
    for (const [pattern, handler] of routes) {
      if (!(typeof pattern === "string" ? url.includes(pattern) : pattern.test(url))) continue;
      const n = (counters.get(pattern) || 0) + 1;
      counters.set(pattern, n);
      const res = typeof handler === "function" ? await handler({ url, opts, n, body: opts.body ? JSON.parse(opts.body) : null }) : handler;
      const status = res?.__status || 200;
      return {
        ok: status >= 200 && status < 300,
        status,
        headers: { get: (h) => (res?.__headers || {})[h.toLowerCase()] ?? null },
        json: async () => res,
        text: async () => (typeof res === "string" ? res : JSON.stringify(res)),
      };
    }
    return { ok: false, status: 404, headers: { get: () => null }, json: async () => ({}), text: async () => "" };
  };
  return { fetchImpl, calls };
}

export const noSleep = async () => {};

export function ctxFor(fetchImpl, extra = {}) {
  return import("../scanner/lib/http.mjs").then(({ makeClient }) => {
    const client = makeClient({ fetchImpl, sleep: noSleep });
    return {
      getJSON: client.getJSON,
      getText: client.getText,
      sleep: noSleep,
      nowMs: NOW,
      cutoffMs: daysAgo(30),
      // Stands in for the official sponsor lists: Acme is on the US list only.
      recordsFor: (names, countries) => (names.some((n) => /acme/i.test(n)) && countries.includes("USA")
        ? [{ country: "USA", text: "12 H-1B approvals in FY2023 (USCIS)" }] : []),
      prettyName: (s) => s.charAt(0).toUpperCase() + s.slice(1),
      ...extra,
    };
  });
}
