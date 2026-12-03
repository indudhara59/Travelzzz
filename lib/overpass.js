// Server-side OpenStreetMap queries through public Overpass servers.
import { UA } from './server';

// Tried in order. Each answer must be real JSON: broken servers return an HTML error page with status 200.
const ENDPOINTS = [
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];
const cache = new Map(); // query -> { at, data }
const CACHE_MS = 20 * 60 * 1000;

export async function overpass(query, budgetMs = 52000) {
  const hit = cache.get(query);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.data;
  const started = Date.now();
  let lastErr = 'No answer';
  for (const ep of ENDPOINTS) {
    const left = budgetMs - (Date.now() - started);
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
      cache.set(query, { at: Date.now(), data: json });
      if (cache.size > 300) cache.delete(cache.keys().next().value);
      return json;
    } catch (e) {
      lastErr = e.name === 'AbortError' ? 'The places service took too long' : e.message;
    }
  }
  const err = new Error(lastErr);
  err.status = 502;
  throw err;
}

const KIND = {
  restaurant: 'Restaurant', fast_food: 'Fast food', food_court: 'Food court', cafe: 'Café', ice_cream: 'Ice cream',
  bar: 'Bar', pub: 'Pub', biergarten: 'Beer garden', nightclub: 'Club', theatre: 'Theatre', cinema: 'Cinema',
  arts_centre: 'Arts centre', concert_hall: 'Concert hall', events_venue: 'Event venue', museum: 'Museum',
  gallery: 'Gallery', attraction: 'Attraction', viewpoint: 'Viewpoint', artwork: 'Artwork', zoo: 'Zoo',
  theme_park: 'Theme park', aquarium: 'Aquarium', castle: 'Castle', monument: 'Monument', memorial: 'Memorial',
  ruins: 'Ruins', palace: 'Palace', city_gate: 'City gate', fort: 'Fort', place_of_worship: 'Church / place of worship',
  park: 'Park', garden: 'Garden', nature_reserve: 'Nature reserve', water_park: 'Water park', bowling_alley: 'Bowling',
  escape_game: 'Escape room', miniature_golf: 'Mini golf', amusement_arcade: 'Arcade', ice_rink: 'Ice rink',
  hotel: 'Hotel', hostel: 'Hostel', guest_house: 'Guest house', apartment: 'Apartment', mall: 'Shopping centre',
  department_store: 'Department store', marketplace: 'Market', market: 'Christmas market', event: 'Christmas event',
  bakery: 'Bakery', confectionery: 'Sweets', chocolate: 'Chocolate', books: 'Books', gift: 'Gifts', planetarium: 'Planetarium',
};

function commonsUrl(v) {
  if (!v) return null;
  const file = String(v).replace(/^File:/i, '').trim();
  if (!/\.(jpe?g|png|webp)$/i.test(file)) return null;
  return `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file)}?width=640`;
}

// Turns Overpass elements into clean place objects.
export function toPlaces(json, cat, center, dist) {
  const seen = new Set();
  const out = [];
  for (const el of json.elements || []) {
    const lat = el.lat ?? (el.center && el.center.lat);
    const lon = el.lon ?? (el.center && el.center.lon);
    if (lat == null || lon == null) continue;
    const t = el.tags || {};
    const xmas = t['xmas:feature'];
    const type = xmas || t.tourism || t.historic || t.leisure || t.amenity || t.shop || t.natural || '';
    const name = t['xmas:name'] || t.name || t.brand || t.operator || null;
    if (!name && !['toilets', 'atm'].includes(type)) continue;
    const key = (name || type).toLowerCase() + '|' + lat.toFixed(3) + '|' + lon.toFixed(3);
    if (seen.has(key)) continue;
    seen.add(key);
    const street = [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' ');
    const imgTag = t.image && /^https:\/\/upload\.wikimedia\.org\//.test(t.image) ? t.image : null;
    out.push({
      id: `osm-${el.type}-${el.id}`,
      source: 'osm',
      cat,
      name: name || KIND[type] || type,
      type,
      kind: t.cuisine
        ? `${KIND[type] || 'Restaurant'} · ${t.cuisine.replace(/_/g, ' ').replace(/;/g, ', ')}`
        : KIND[type] || type.replace(/_/g, ' '),
      lat,
      lon,
      d: center ? dist(center.lat, center.lon, lat, lon) : null,
      address: [street, t['addr:city']].filter(Boolean).join(', ') || null,
      opening: (xmas ? t['xmas:opening_hours'] : null) || t.opening_hours || null,
      dates: t['xmas:day_date'] || t['xmas:date'] || null,
      note: t['xmas:note'] || t['xmas:description'] || t.description || null,
      website: t['xmas:url'] || t.website || t['contact:website'] || t.url || null,
      phone: t.phone || t['contact:phone'] || null,
      wikidata: t.wikidata || null,
      wikipedia: t.wikipedia || null,
      image: imgTag || commonsUrl(t.wikimedia_commons),
      stars: t.stars || null,
      wheelchair: t.wheelchair || null,
      famous: Boolean(t.wikidata || t.wikipedia),
    });
  }
  return out;
}
