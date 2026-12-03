// Categories shown in the destination guide. Shared by the browser and the API.

export const CATEGORIES = [
  { id: 'xmas', n: 'Christmas markets', short: 'Christmas', icon: 'star', color: '#d63a32', radius: 15000 },
  { id: 'events', n: 'Events', short: 'Events', icon: 'ticket', color: '#7b3fe4', radius: 20000 },
  { id: 'sights', n: 'Sights', short: 'Sights', icon: 'landmark', color: '#165a45', radius: 4000 },
  { id: 'museums', n: 'Museums & galleries', short: 'Museums', icon: 'museum', color: '#8a5a12', radius: 8000 },
  { id: 'parks', n: 'Parks & nature', short: 'Parks', icon: 'tree', color: '#2f8f46', radius: 8000 },
  { id: 'food', n: 'Restaurants', short: 'Food', icon: 'food', color: '#c2410c', radius: 1500 },
  { id: 'cafe', n: 'Cafés & sweets', short: 'Cafés', icon: 'cup', color: '#9a6b4f', radius: 1500 },
  { id: 'nightlife', n: 'Bars & nightlife', short: 'Nightlife', icon: 'glass', color: '#6d28d9', radius: 2000 },
  { id: 'culture', n: 'Theatre, music & cinema', short: 'Culture', icon: 'mask', color: '#be185d', radius: 6000 },
  { id: 'family', n: 'Family & fun', short: 'Fun', icon: 'smile', color: '#0e7490', radius: 12000 },
  { id: 'shopping', n: 'Shopping', short: 'Shopping', icon: 'bag', color: '#b45309', radius: 3000 },
  { id: 'stay', n: 'Hotels & hostels', short: 'Hotels', icon: 'bed', color: '#1d4ed8', radius: 3000 },
];

export const CAT = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

// Christmas markets are seasonal: show them prominently from November to early January.
export function isChristmasSeason(d = new Date()) {
  const m = d.getMonth();
  return m === 10 || m === 11 || (m === 0 && d.getDate() <= 6);
}

// Curated ideas for the home screen (well-known destinations).
export const IDEAS = [
  { name: 'Cologne', label: 'Cologne, Germany', lat: 50.9384, lon: 6.9599, tag: 'Christmas markets' },
  { name: 'Nuremberg', label: 'Nuremberg, Germany', lat: 49.4521, lon: 11.0767, tag: 'Christkindlesmarkt' },
  { name: 'Dresden', label: 'Dresden, Germany', lat: 51.0504, lon: 13.7373, tag: 'Striezelmarkt' },
  { name: 'Strasbourg', label: 'Strasbourg, France', lat: 48.5734, lon: 7.7521, tag: 'Christmas capital' },
  { name: 'Vienna', label: 'Vienna, Austria', lat: 48.2082, lon: 16.3738, tag: 'Culture & cafés' },
  { name: 'Amsterdam', label: 'Amsterdam, Netherlands', lat: 52.3676, lon: 4.9041, tag: 'Canals & museums' },
  { name: 'Prague', label: 'Prague, Czechia', lat: 50.0755, lon: 14.4378, tag: 'Old town' },
  { name: 'Munich', label: 'Munich, Germany', lat: 48.1351, lon: 11.582, tag: 'Beer halls & art' },
];
