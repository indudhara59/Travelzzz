import { fetchJSON, fail, bad } from '../../../../lib/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Proxy for the Transitous public transport API (MOTIS 2).
// Tries the newest endpoint version first and remembers which one works.
const BASE = 'https://api.transitous.org';
const ALLOWED = {
  plan: ['v6', 'v5', 'v4', 'v3', 'v2', 'v1'],
  stoptimes: ['v6', 'v5', 'v4', 'v3', 'v2', 'v1'],
  'map/stops': ['v1', 'v6', 'v5'],
  trip: ['v6', 'v5', 'v4', 'v3', 'v2', 'v1'],
};
const working = {};

export async function GET(req, ctx) {
  const params = await ctx.params;
  const path = (params.path || []).join('/');
  const versions = ALLOWED[path];
  if (!versions) return bad('Unknown endpoint', 404);

  const qs = new URL(req.url).searchParams.toString();
  const order = working[path] ? [working[path], ...versions.filter((v) => v !== working[path])] : versions;

  let lastErr;
  for (const v of order) {
    try {
      const data = await fetchJSON(`${BASE}/api/${v}/${path}?${qs}`, { timeout: 25000 });
      working[path] = v;
      return Response.json({ version: v, data });
    } catch (e) {
      lastErr = e;
      // 404 / 400 usually means this API version does not exist: try the next one
      if (!(e.status === 404 || e.status === 400)) break;
    }
  }
  return fail(lastErr);
}
