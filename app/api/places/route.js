import { num, bad, UA } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Nearby places from OpenStreetMap via the Overpass API.
const CATS = {
  sights:
    'nwr["name"]["tourism"~"^(attraction|museum|gallery|viewpoint|zoo|theme_park|artwork|aquarium)$"]{A};' +
    'nwr["name"]["historic"~"^(castle|monument|memorial|ruins|fort|palace|city_gate|church)$"]{A};' +
    'nwr["name"]["amenity"="place_of_worship"]["wikidata"]{A};' +
    'nwr["name"]["leisure"~"^(park|garden)$"]["wikidata"]{A};',
  food: 'nwr["name"]["amenity"~"^(restaurant|fast_food|food_court)$"]{A};',
  cafe: 'nwr["name"]["amenity"~"^(cafe|ice_cream)$"]{A};',
  bar: 'nwr["name"]["amenity"~"^(bar|pub|biergarten)$"]{A};',
  toilets: 'nwr["amenity"="toilets"]{A};',
  atm: 'nwr["amenity"~"^(atm|bank)$"]{A};',
  pharmacy: 'nwr["amenity"="pharmacy"]{A};',
  shop: 'nwr["shop"~"^(supermarket|convenience)$"]{A};',
  hotel: 'nwr["name"]["tourism"~"^(hotel|hostel|guest_house)$"]{A};',
  fuel: 'nwr["amenity"~"^(fuel|charging_station)$"]{A};',
};
const ENDPOINTS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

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
  const query = `[out:json][timeout:25];(${CATS[cat].replaceAll('{A}', around)});out center tags 150;`;

  let data = null;
  let lastErr = 'No answer';
  for (const ep of ENDPOINTS) {
    try {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 28000);
      const res = await fetch(ep, {
        method: 'POST',
        body: 'data=' + encodeURIComponent(query),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
        signal: ctrl.signal,
        cache: 'no-store',
      });
      clearTimeout(t);
      if (!res.ok) throw new Error('Upstream ' + res.status);
      data = await res.json();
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
      dwell: DWELL[type] || 30,
      fee: t.fee || null,
    });
  }
  return Response.json({ places });
}
