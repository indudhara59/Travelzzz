// Builds a realistic day plan at the destination from real places.
import { addMin, dist } from './geo';

const WALK_M_PER_MIN = 75; // relaxed sightseeing pace
const DETOUR = 1.3; // streets are longer than straight lines

export const walkMinutes = (a, b) => Math.max(2, Math.round((dist(a.lat, a.lon, b.lat, b.lon) * DETOUR) / WALK_M_PER_MIN));

function inMealWindow(d) {
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 12 && h < 14) return 'Lunch';
  if (h >= 18 && h < 20.5) return 'Dinner';
  return null;
}

/**
 * @param dest     {lat, lon, name}
 * @param arrival  Date the traveller reaches the destination
 * @param endBy    Date to stop exploring (start of the way home)
 * @param sights   places from /api/places?cat=sights
 * @param food     places from /api/places?cat=food
 */
export function buildDayPlan({ dest, arrival, endBy, sights, food }) {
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
    const near = [...food].sort((a, b) => dist(cur.lat, cur.lon, a.lat, a.lon) - dist(cur.lat, cur.lon, b.lat, b.lon))[0];
    const w = walkMinutes(cur, near);
    if (addMin(t, w + 60) > endBy) return;
    steps.push({ type: 'walk', start: t, end: addMin(t, w), min: w, to: near.name });
    t = addMin(t, w);
    steps.push({ type: 'meal', label: kind, start: t, end: addMin(t, 60), place: near });
    t = addMin(t, 60);
    cur = near;
    meals.add(kind);
  };

  let visits = 0;
  while (pool.length && visits < 7) {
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
    if (addMin(t, w + s.dwell) > endBy) {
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
  maybeMeal();
  return { steps, endAt: t, last: cur };
}
