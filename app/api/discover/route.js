import { num, bad } from '../../../lib/server';
import { overpass, toPlaces } from '../../../lib/overpass';
import { CAT } from '../../../lib/categories';
import { dist } from '../../../lib/geo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

// OpenStreetMap queries per category. {A} is replaced with the search area.
const Q = {
  xmas:
    'nwr["xmas:feature"~"^(market|event|ice_rink)$"]{A};' +
    'nwr["amenity"="marketplace"]["name"~"Weihnacht|Christmas|Advent|Christkind|Winterzauber|Wintermarkt|Wintertraum|Nikolaus|Noël|Noel|Kerst|Vánoční",i]{A};' +
    'nwr["name"~"Weihnachtsmarkt|Christkindl|Christmas market|Marché de Noël|Kerstmarkt|Adventsmarkt",i]["tourism"]{A};' +
    'nwr["name"~"Weihnachtsmarkt|Christkindl|Christmas market|Marché de Noël|Kerstmarkt|Adventsmarkt",i]["amenity"]["amenity"!="parking"]{A};',
  sights:
    'nwr["name"]["tourism"~"^(attraction|viewpoint)$"]{A};' +
    'nwr["name"]["tourism"="artwork"]["wikidata"]{A};' +
    'nwr["name"]["historic"~"^(castle|monument|memorial|ruins|palace|city_gate|fort|manor|tower)$"]{A};' +
    'nwr["name"]["amenity"="place_of_worship"]["wikidata"]{A};' +
    'nwr["name"]["man_made"~"^(tower|lighthouse)$"]["tourism"]{A};',
  museums: 'nwr["name"]["tourism"~"^(museum|gallery)$"]{A};nwr["name"]["amenity"="planetarium"]{A};',
  parks:
    'nwr["name"]["leisure"~"^(park|garden|nature_reserve)$"]{A};' +
    'nwr["name"]["tourism"="viewpoint"]{A};' +
    'nwr["name"]["natural"~"^(peak|waterfall)$"]{A};',
  food: 'nwr["name"]["amenity"~"^(restaurant|food_court)$"]{A};nwr["name"]["amenity"="fast_food"]["cuisine"]{A};',
  cafe: 'nwr["name"]["amenity"~"^(cafe|ice_cream)$"]{A};nwr["name"]["shop"~"^(confectionery|chocolate)$"]{A};',
  nightlife: 'nwr["name"]["amenity"~"^(bar|pub|biergarten|nightclub)$"]{A};',
  culture: 'nwr["name"]["amenity"~"^(theatre|cinema|arts_centre|concert_hall|events_venue)$"]{A};',
  family:
    'nwr["name"]["tourism"~"^(zoo|theme_park|aquarium)$"]{A};' +
    'nwr["name"]["leisure"~"^(water_park|bowling_alley|escape_game|miniature_golf|amusement_arcade|ice_rink|trampoline_park)$"]{A};' +
    'nwr["name"]["amenity"="planetarium"]{A};',
  shopping:
    'nwr["name"]["shop"~"^(mall|department_store)$"]{A};' +
    'nwr["name"]["amenity"="marketplace"]{A};' +
    'nwr["name"]["shop"~"^(books|gift|toys|chocolate)$"]{A};',
  stay: 'nwr["name"]["tourism"~"^(hotel|hostel|guest_house|apartment)$"]{A};',
};

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const cat = searchParams.get('cat') || '';
  if (lat == null || lon == null) return bad('lat and lon are required');
  if (!Q[cat]) return bad('Unknown category');
  const def = CAT[cat] ? CAT[cat].radius : 3000;
  const radius = Math.round(Math.min(25000, Math.max(300, num(searchParams.get('radius')) || def)));

  const area = `(around:${radius},${lat.toFixed(5)},${lon.toFixed(5)})`;
  const query = `[out:json][timeout:25];(${Q[cat].replaceAll('{A}', area)});out center tags 250;`;
  try {
    const json = await overpass(query);
    const center = { lat, lon };
    let places = toPlaces(json, cat, center, dist);
    // well-known places first, then by distance
    places.sort((a, b) => (b.famous - a.famous) * (cat === 'food' || cat === 'cafe' || cat === 'nightlife' || cat === 'stay' ? 0 : 1) || a.d - b.d);
    if (cat === 'shopping') places = places.filter((p) => p.type !== 'marketplace' || !/weihnacht|christmas|advent/i.test(p.name));
    return Response.json({ cat, radius, places: places.slice(0, 80) });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 502 });
  }
}
