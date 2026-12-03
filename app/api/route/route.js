import { fetchJSON, num, bad, fail } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Road routing (car, foot, bike) via the OSRM servers of FOSSGIS / OpenStreetMap Germany.
const SERVERS = {
  car: ['https://routing.openstreetmap.de/routed-car/route/v1/driving', 'https://router.project-osrm.org/route/v1/driving'],
  foot: ['https://routing.openstreetmap.de/routed-foot/route/v1/driving'],
  bike: ['https://routing.openstreetmap.de/routed-bike/route/v1/driving'],
};

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get('mode') || 'car';
  const fromLat = num(searchParams.get('fromLat'));
  const fromLon = num(searchParams.get('fromLon'));
  const toLat = num(searchParams.get('toLat'));
  const toLon = num(searchParams.get('toLon'));
  if (!SERVERS[mode]) return bad('mode must be car, foot or bike');
  if ([fromLat, fromLon, toLat, toLon].some((v) => v == null)) return bad('Coordinates are required');

  const coords = `${fromLon},${fromLat};${toLon},${toLat}`;
  let lastErr;
  for (const base of SERVERS[mode]) {
    try {
      const j = await fetchJSON(`${base}/${coords}?overview=full&geometries=geojson&alternatives=false&steps=false`, { timeout: 15000 });
      const r = j.routes && j.routes[0];
      if (!r) return Response.json({ route: null });
      return Response.json({
        route: { mode, duration: r.duration, distance: r.distance, coordinates: r.geometry.coordinates },
      });
    } catch (e) {
      lastErr = e;
    }
  }
  return fail(lastErr);
}
