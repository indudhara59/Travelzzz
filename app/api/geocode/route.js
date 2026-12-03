import { fetchJSON, num, bad, fail } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Place search (autocomplete) via Photon, which is built on OpenStreetMap.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get('q') || '').trim();
  if (q.length < 2) return bad('Type at least 2 characters');
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const lang = ['en', 'de', 'fr', 'it'].includes(searchParams.get('lang')) ? searchParams.get('lang') : 'en';

  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', q);
  url.searchParams.set('limit', '8');
  url.searchParams.set('lang', lang);
  if (lat != null && lon != null) {
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lon));
  }

  try {
    const j = await fetchJSON(url.toString(), { timeout: 10000 });
    const results = (j.features || []).map((f) => {
      const p = f.properties || {};
      const [plon, plat] = f.geometry.coordinates;
      const name = p.name || [p.street, p.housenumber].filter(Boolean).join(' ') || p.city || 'Unnamed place';
      const area = [p.city && p.city !== name ? p.city : null, p.state, p.country].filter(Boolean);
      return {
        name,
        label: [name, ...area].join(', '),
        detail: area.join(', '),
        kind: (p.osm_value || p.type || '').replace(/_/g, ' '),
        type: p.type || null,
        cc: p.countrycode || null,
        extent: p.extent || null,
        lat: plat,
        lon: plon,
      };
    });
    return Response.json({ results });
  } catch (e) {
    return fail(e);
  }
}
