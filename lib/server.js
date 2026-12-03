// Server-side helpers shared by the API routes.
export const UA = 'Travelzzz/1.0 (personal trip planner; https://github.com/indudhara59/Travelzzz)';

export async function fetchJSON(url, { timeout = 15000, ...opts } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    const res = await fetch(url, {
      ...opts,
      headers: { 'User-Agent': UA, Accept: 'application/json', ...(opts.headers || {}) },
      signal: ctrl.signal,
      cache: 'no-store',
    });
    if (!res.ok) {
      const err = new Error(`Upstream ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

export function num(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function bad(message, status = 400) {
  return Response.json({ error: message }, { status });
}

export function fail(e) {
  const msg = e && e.name === 'AbortError' ? 'The service took too long to answer' : (e && e.message) || 'Request failed';
  return Response.json({ error: msg }, { status: 502 });
}
