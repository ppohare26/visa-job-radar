// A small JSON client with a per-request timeout, retries that respect Retry-After,
// and a scan-wide deadline. `fetchImpl` and `sleep` can be swapped out in tests.

export const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

export class HttpError extends Error {
  constructor(status, url) {
    super(`HTTP ${status}`);
    this.status = status;
    this.url = url;
  }
}

export function makeClient({ fetchImpl = globalThis.fetch, sleep = defaultSleep, deadline = Infinity, userAgent } = {}) {
  const UA = userAgent || "visa-job-radar (+https://github.com/ppohare26/visa-job-radar)";
  let requests = 0;
  const debug = typeof process !== "undefined" && process.env?.DEBUG_HTTP;

  // Never wait past the deadline.
  async function pause(ms) {
    const left = deadline - Date.now();
    if (left <= 0) throw new Error("scan time budget used up");
    await sleep(Math.min(ms, left));
  }

  async function get(as, url, opts = {}, { tries = 4, timeoutMs = 30000, backoffMs = 5000, onRetry } = {}) {
    let lastErr;
    for (let i = 0; i < tries; i++) {
      if (Date.now() > deadline) throw new Error("scan time budget used up");
      requests++;
      const t = Date.now();
      try {
        const r = await fetchImpl(url, {
          ...opts,
          headers: { "User-Agent": UA, Accept: as === "json" ? "application/json" : "*/*", ...(opts.headers || {}) },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (debug) console.error(`[http] ${opts.method || "GET"} ${url} → ${r.status} in ${Date.now() - t} ms (try ${i + 1})`);
        if (r.status === 429 || r.status >= 500) {
          lastErr = new HttpError(r.status, url);
          onRetry?.(r.status);
          const retryAfter = Number(r.headers?.get?.("retry-after"));
          if (i < tries - 1) await pause(Math.min(60000, retryAfter > 0 ? retryAfter * 1000 : backoffMs * 2 ** i));
          continue;
        }
        if (!r.ok) throw new HttpError(r.status, url); // 4xx other than 429: don't retry
        return as === "json" ? await r.json() : await r.text();
      } catch (e) {
        if (debug && !(e instanceof HttpError)) console.error(`[http] ${opts.method || "GET"} ${url} ✖ ${e.name}: ${e.message} after ${Date.now() - t} ms (try ${i + 1})`);
        if (e instanceof HttpError && e.status < 500 && e.status !== 429) throw e;
        if (/time budget/.test(e.message)) throw e;
        lastErr = e;
        if (i < tries - 1) await pause(1000 * (i + 1));
      }
    }
    throw lastErr || new Error("request failed");
  }

  const getJSON = (...a) => get("json", ...a);
  // For feeds that aren't JSON (Personio's XML).
  const getText = (...a) => get("text", ...a);
  return { getJSON, getText, sleep, get requests() { return requests; } };
}

/** Runs `fn` over `items` with at most `n` running at once. Keeps input order. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) {
      const k = next++;
      out[k] = await fn(items[k], k);
    }
  }));
  return out;
}
