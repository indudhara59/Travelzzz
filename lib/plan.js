// Builds a realistic day plan at the destination from real places.
import { addMin, dist } from './geo';

const WALK_M_PER_MIN = 75; // relaxed sightseeing pace
const DETOUR = 1.3; // streets are longer than straight lines

export const walkMinutes = (a, b) => Math.max(2, Math.round((dist(a.lat, a.lon, b.lat, b.lon) * DETOUR) / WALK_M_PER_MIN));

// Indoor attractions usually open about 10:00–17:30 (exact hours are not reliable in map data).
const INDOOR = new Set(['museum', 'gallery', 'zoo', 'theme_park', 'aquarium', 'castle', 'palace']);
function openAt(place, start, end) {
  if (!INDOOR.has(place.type)) return true;
  const s = start.getHours() + start.getMinutes() / 60;
  const e = end.getHours() + end.getMinutes() / 60 + (end.getDate() !== start.getDate() ? 24 : 0);
  return s >= 10 && e <= 17.5;
}

function inMealWindow(d) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 12 && h < 14) return 'Lunch';
  if (h >= 18 && h < 20.5) return 'Dinner';
  return null;
}

/**
 * @param dest     destination with lat, lon and name
 * @param arrival  Date the traveller reaches the destination
 * @param endBy    Date to stop exploring (start of the way home)
 * @param sights   places from /api/places?cat=sights
 * @param food     places from /api/places?cat=food
 */
export function buildDayPlan({ dest, arrival, endBy, sights, food, xmas = [] }) {
  const steps = [];
  let cur = { lat: dest.lat, lon: dest.lon, name: dest.name };
  let t = addMin(arrival, 5);
  const meals = new Set();

  const pool = sights
    .filter((s) => dist(dest.lat, dest.lon, s.lat, s.lon) < 3500)
    .sort((a, b) => (b.famous - a.famous) || dist(dest.lat, dest.lon, a.lat, a.lon) - dist(dest.lat, dest.lon, b.lat, b.lon))
    .slice(0, 18);

  const maybeMeal = () => {
    const kind = inMealWindow(t);
    if (!kind || meals.has(kind) || !food.length) return;
    // closest sit-down restaurant, fast food only if it is much closer
    const cost = (p) => walkMinutes(cur, p) + (p.type === 'fast_food' || p.type === 'food_court' ? 6 : 0);
    const near = [...food].sort((a, b) => cost(a) - cost(b))[0];
    const w = walkMinutes(cur, near);
    if (w > 20 || addMin(t, w + 60) > endBy) return;
    steps.push({ type: 'walk', start: t, end: addMin(t, w), min: w, to: near.name });
    t = addMin(t, w);
    steps.push({ type: 'meal', label: kind, start: t, end: addMin(t, 60), place: near });
    t = addMin(t, 60);
    cur = near;
    meals.add(kind);
  };

  // In the evening, a Christmas market (if there is one nearby) replaces dinner.
  let didXmas = false;
  const markets = xmas.filter((m) => dist(dest.lat, dest.lon, m.lat, m.lon) < 6000);
  const maybeMarket = () => {
    if (didXmas || !markets.length) return;
    const h = t.getHours() + t.getMinutes() / 60;
    if (h < 16 || h > 21) return;
    const m = [...markets].sort((a, b) => walkMinutes(cur, a) - walkMinutes(cur, b))[0];
    const w = walkMinutes(cur, m);
    if (w > 40 || addMin(t, w + 75) > endBy) return;
    steps.push({ type: 'walk', start: t, end: addMin(t, w), min: w, to: m.name });
    t = addMin(t, w);
    steps.push({ type: 'xmas', start: t, end: addMin(t, 90 > (endBy - t) / 60000 ? 75 : 90), place: m });
    t = steps[steps.length - 1].end;
    cur = m;
    didXmas = true;
    meals.add('Dinner');
  };

  let visits = 0;
  while (pool.length && visits < 7) {
    maybeMarket();
    maybeMeal();
    // next stop: close by, with a bonus for well-known places
    let best = -1;
    let bestScore = Infinity;
    pool.forEach((s, i) => {
      const score = walkMinutes(cur, s) - (s.famous ? 12 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = i;
      }
    });
    const s = pool[best];
    const w = walkMinutes(cur, s);
    const arriveAt = addMin(t, w);
    const leaveAt = addMin(arriveAt, s.dwell);
    if (w > 35 || leaveAt > endBy || !openAt(s, arriveAt, leaveAt)) {
      pool.splice(best, 1);
      continue;
    }
    pool.splice(best, 1);
    steps.push({ type: 'walk', start: t, end: addMin(t, w), min: w, to: s.name });
    t = addMin(t, w);
    steps.push({ type: 'visit', start: t, end: addMin(t, s.dwell), place: s });
    t = addMin(t, s.dwell);
    cur = s;
    visits++;
  }
  maybeMarket();
  maybeMeal();
  return { steps, endAt: t, last: cur };
}
