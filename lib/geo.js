// Small, dependency-free helpers used in the browser.

export const pad = (n) => String(n).padStart(2, '0');
export const hm = (d) => (d ? `${pad(d.getHours())}:${pad(d.getMinutes())}` : '–');
export const hms = (d) => (d ? `${hm(d)}:${pad(d.getSeconds())}` : '–');

export function dist(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const r = Math.PI / 180;
  const x = (lat2 - lat1) * r;
  const y = (lon2 - lon1) * r;
  const h = Math.sin(x / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(y / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * r) * Math.cos(lat2 * r);
  const x = Math.cos(lat1 * r) * Math.sin(lat2 * r) - Math.sin(lat1 * r) * Math.cos(lat2 * r) * Math.cos((lon2 - lon1) * r);
  return ((Math.atan2(y, x) / r) + 360) % 360;
}

export const fmtDist = (m) => (m == null ? '–' : m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(m < 10000 ? 1 : 0)} km`);

export function fmtDur(sec) {
  const m = Math.max(1, Math.round(sec / 60));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return `${h} h ${pad(m % 60)} min`;
}

export function decodePolyline(str, precision = 6) {
  const factor = 10 ** precision;
  let i = 0;
  let lat = 0;
  let lng = 0;
  const out = [];
  while (i < str.length) {
    for (let k = 0; k < 2; k++) {
      let b;
      let shift = 0;
      let result = 0;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 31) << shift;
        shift += 5;
      } while (b >= 32);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (k === 0) lat += d;
      else lng += d;
    }
    out.push([lng / factor, lat / factor]);
  }
  return out;
}

export function circlePolygon(lat, lon, meters, n = 48) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * 2 * Math.PI;
    pts.push([lon + (meters / (111320 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a), lat + (meters / 110540) * Math.sin(a)]);
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [pts] } };
}

export const MODE_NAME = {
  WALK: 'Walk', BIKE: 'Bike', CAR: 'Car', BUS: 'Bus', TRAM: 'Tram', SUBWAY: 'U-Bahn / Metro', SUBURBAN: 'S-Bahn',
  METRO: 'S-Bahn', REGIONAL_RAIL: 'Regional train', REGIONAL_FAST_RAIL: 'Regional express', HIGHSPEED_RAIL: 'High-speed train',
  LONG_DISTANCE: 'Intercity train', NIGHT_RAIL: 'Night train', RAIL: 'Train', COACH: 'Long-distance bus', FERRY: 'Ferry',
  AIRPLANE: 'Flight', AERIAL_LIFT: 'Cable car', FUNICULAR: 'Funicular', ODM: 'On-demand', OTHER: 'Transit',
};
export const MODE_COLOR = {
  BUS: '#8b2f8f', TRAM: '#d7262c', SUBWAY: '#1d58a6', SUBURBAN: '#2a8a3e', METRO: '#2a8a3e', REGIONAL_RAIL: '#4a5560',
  REGIONAL_FAST_RAIL: '#4a5560', HIGHSPEED_RAIL: '#c7101f', LONG_DISTANCE: '#c7101f', NIGHT_RAIL: '#2c2f6b',
  COACH: '#3b8a7a', FERRY: '#1f7bb6', WALK: '#2f7cf6', CAR: '#0f3b2e', BIKE: '#e08a00',
};
export const modeName = (m) => MODE_NAME[m] || m || 'Transit';
export const modeColor = (m) => MODE_COLOR[m] || '#4a5560';

export const lineLabel = (o) => o.displayName || o.routeShortName || o.tripShortName || modeName(o.mode);
export function trainNumber(o) {
  const n = o.tripShortName ? String(o.tripShortName).replace(/^0+(?=\d)/, '') : '';
  if (!n) return '';
  return String(lineLabel(o)).includes(n) ? '' : `No. ${n}`;
}
export function lineColors(o) {
  const bg = o.routeColor ? `#${String(o.routeColor).replace('#', '')}` : modeColor(o.mode);
  const fg = o.routeTextColor ? `#${String(o.routeTextColor).replace('#', '')}` : '#ffffff';
  return { bg, fg };
}

export const WEATHER = {
  0: 'Clear sky', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast', 45: 'Fog', 48: 'Freezing fog', 51: 'Light drizzle',
  53: 'Drizzle', 55: 'Heavy drizzle', 56: 'Freezing drizzle', 57: 'Freezing drizzle', 61: 'Light rain', 63: 'Rain',
  65: 'Heavy rain', 66: 'Freezing rain', 67: 'Freezing rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow', 77: 'Snow grains',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Violent showers', 85: 'Snow showers', 86: 'Snow showers', 95: 'Thunderstorm',
  96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail',
};

export const toLocalInput = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const toDateStr = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addMin = (d, m) => new Date(d.getTime() + m * 60000);

export function store(key, fallback) {
  try {
    const v = JSON.parse(localStorage.getItem(key));
    return v ?? fallback;
  } catch (e) {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) {
    /* storage unavailable */
  }
}
