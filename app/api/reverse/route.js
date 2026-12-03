import { fetchJSON, num, bad, fail } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Turns coordinates into a readable address (used for "My location").
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  if (lat == null || lon == null) return bad('lat and lon are required');
  try {
    const j = await fetchJSON(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&limit=1&lang=en`, { timeout: 8000 });
    const p = (j.features && j.features[0] && j.features[0].properties) || {};
    const street = [p.street, p.housenumber].filter(Boolean).join(' ');
    const label = [p.name && p.name !== street ? p.name : null, street || null, p.city || p.town || p.village || null]
      .filter(Boolean)
      .join(', ');
    return Response.json({ label: label || null, city: p.city || p.town || p.village || null, country: p.country || null, cc: p.countrycode || null });
  } catch (e) {
    return fail(e);
  }
}
