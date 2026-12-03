import { num, bad, UA } from '../../../lib/server';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// Nearby places from OpenStreetMap via the Overpass API.
const SIGHTS =
  'nwr["name"]["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|aquarium)$"]{A};' +
  'nwr["name"]["tourism"="artwork"]["wikidata"]{A};' +
  'nwr["name"]["historic"~"^(castle|monument|memorial|ruins|fort|palace|city_gate)$"]{A};' +
  'nwr["name"]["amenity"="place_of_worship"]["wikidata"]{A};' +
  'nwr["name"]["leisure"~"^(park|garden)$"]["wikidata"]{A};';
const FOOD = 'nwr["name"]["amenity"~"^(restaurant|fast_food|food_court)$"]{F};';
const CATS = {
  // sights plus restaurants in one request, for the day plan
  trip: SIGHTS + FOOD,
  sights: SIGHTS,
  food: FOOD.replace('{F}', '{A}'),
  cafe: 'nwr["name"]["amenity"~"^(cafe|ice_cream)$"]{A};',
  bar: 'nwr["name"]["amenity"~"^(bar|pub|biergarten)$"]{A};',
  toilets: 'nwr["amenity"="toilets"]{A};',
  atm: 'nwr["amenity"~"^(atm|bank)$"]{A};',
  pharmacy: 'nwr["amenity"="pharmacy"]{A};',
  shop: 'nwr["shop"~"^(supermarket|convenience)$"]{A};',
  hotel: 'nwr["name"]["tourism"~"^(hotel|hostel|guest_house)$"]{A};',
  fuel: 'nwr["amenity"~"^(fuel|charging_station)$"]{A};',
};
// Public Overpass servers, tried in order. Each answer must be real JSON, because broken
// servers return an HTML error page with status 200.
const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const cache = new Map(); // query -> { at, data }
const CACHE_MS = 15 * 60 * 1000;

const DWELL = {
  museum: 90, gallery: 60, zoo: 150, theme_park: 180, aquarium: 90, castle: 75, palace: 75, fort: 60,
  ruins: 40, park: 40, garden: 45, viewpoint: 20, monument: 15, memorial: 15, artwork: 10,
  city_gate: 10, church: 25, place_of_worship: 25, attraction: 45,
};

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const cat = searchParams.get('cat') || 'sights';
  const radius = Math.min(5000, Math.max(200, num(searchParams.get('radius')) || 1000));
  if (lat == null || lon == null) return bad('lat and lon are required');
  if (!CATS[cat]) return bad('Unknown category');

  const around = `(around:${radius},${lat},${lon})`;
  const aroundFood = `(around:${Math.min(radius, 800)},${lat},${lon})`;
  const limit = cat === 'trip' ? 500 : 200;
  const query = `[out:json][timeout:25];(${CATS[cat].replaceAll('{A}', around).replaceAll('{F}', aroundFood)});out center tags ${limit};`;

  let data = null;
  let lastErr = 'No answer';
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < CACHE_MS) data = hit.data;
  const started = Date.now();
  for (const ep of data ? [] : ENDPOINTS) {
    const left = 55000 - (Date.now() - started);
    if (left < 3000) break;
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), Math.min(22000, left));
      const res = await fetch(ep, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(query),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Accept: 'application/json' },
        signal: ctrl.signal,
        cache: 'no-store',
      });
      const text = await res.text();
      clearTimeout(t);
      if (!res.ok) throw new Error('Upstream ' + res.status);
      let json;
      try {
        json = JSON.parse(text);
      } catch (e) {
        throw new Error('Server busy');
      }
      if (!Array.isArray(json.elements)) throw new Error('Unexpected answer');
      data = json;
      cache.set(query, { at: Date.now(), data });
      if (cache.size > 200) cache.delete(cache.keys().next().value);
      break;
    } catch (e) {
      lastErr = e.name === 'AbortError' ? 'The places service took too long' : e.message;
    }
  }
  if (!data) return Response.json({ error: lastErr }, { status: 502 });

  const seen = new Set();
  const places = [];
  for (const el of data.elements || []) {
    const plat = el.lat ?? (el.center && el.center.lat);
    const plon = el.lon ?? (el.center && el.center.lon);
    if (plat == null || plon == null) continue;
    const t = el.tags || {};
    const type = t.tourism || t.historic || t.leisure || t.amenity || t.shop || '';
    const name = t.name || t.brand || t.operator || null;
    const key = (name || type) + '|' + plat.toFixed(4) + '|' + plon.toFixed(4);
    if (seen.has(key)) continue;
    seen.add(key);
    const famous = Boolean(t.wikidata || t.wikipedia);
    const group = /^(restaurant|fast_food|food_court)$/.test(t.amenity || '') ? 'food' : 'sight';
    places.push({
      id: `${el.type}/${el.id}`,
      name: name || type.replace(/_/g, ' ') || 'Place',
      type,
      kind: (t.cuisine || type).replace(/_/g, ' ').replace(/;/g, ', '),
      lat: plat,
      lon: plon,
      opening: t.opening_hours || null,
      website: t.website || t['contact:website'] || null,
      famous,
      group,
      dwell: DWELL[type] || 30,
      fee: t.fee || null,
    });
  }
  return Response.json({ places });
}
