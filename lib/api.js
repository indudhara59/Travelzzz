// Browser-side calls to this app's own API routes.
import { decodePolyline } from './geo';

async function get(path, params) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== '')).toString();
  const res = await fetch(`${path}?${qs}`);
  let j = null;
  try {
    j = await res.json();
  } catch (e) {
    /* not JSON */
  }
  if (!res.ok) throw new Error((j && j.error) || `Request failed (${res.status})`);
  return j;
}

export const searchPlaces = (q, near) => get('/api/geocode', { q, lat: near && near.lat, lon: near && near.lon });
export const reverse = (lat, lon) => get('/api/reverse', { lat, lon });
export const roadRoute = (mode, a, b) => get('/api/route', { mode, fromLat: a.lat, fromLon: a.lon, toLat: b.lat, toLon: b.lon });
export const weather = (lat, lon, date) => get('/api/weather', { lat, lon, date });
export const places = (lat, lon, cat, radius) => get('/api/places', { lat, lon, cat, radius });
export const discover = (lat, lon, cat, radius) => get('/api/discover', { lat, lon, cat, radius });
export const wikiNearby = (lat, lon, radius, lang) => get('/api/wiki', { type: 'nearby', lat, lon, radius, lang });
export const wikiCity = (title, lat, lon, lang) => get('/api/wiki', { type: 'city', title, lat, lon, lang });
export const events = (lat, lon, radius) => get('/api/events', { lat, lon, radius });
export const forecast = (lat, lon, days = 7) => get('/api/weather', { lat, lon, days });

export async function transitPlan(a, b, when, arriveBy = false, num = 6) {
  const { version, data } = await get('/api/transit/plan', {
    fromPlace: `${a.lat},${a.lon}`,
    toPlace: `${b.lat},${b.lon}`,
    time: when.toISOString(),
    arriveBy: arriveBy ? 'true' : 'false',
    numItineraries: num,
  });
  const its = (data.itineraries || []).filter((it) => it.legs && it.legs.some((l) => l.mode !== 'WALK'));
  return { version, itineraries: its, direct: data.direct || [] };
}

export async function nearbyStops(lat, lon) {
  const dLat = 0.006;
  const dLon = 0.009;
  const { data } = await get('/api/transit/map/stops', { min: `${lat - dLat},${lon - dLon}`, max: `${lat + dLat},${lon + dLon}` });
  return Array.isArray(data) ? data : data.stops || [];
}

export async function departures(stopId) {
  const { data } = await get('/api/transit/stoptimes', { stopId, n: 20, time: new Date().toISOString() });
  return data.stopTimes || [];
}

// Coordinates [lon, lat][] of one leg, falling back to a straight line.
export function legCoords(leg, version) {
  const g = leg.legGeometry;
  if (g && g.points) {
    try {
      const pts = decodePolyline(g.points, g.precision || (version === 'v1' ? 7 : 6));
      if (pts.length > 1) return pts;
    } catch (e) {
      /* fall through */
    }
  }
  return [
    [leg.from.lon, leg.from.lat],
    [leg.to.lon, leg.to.lat],
  ];
}
