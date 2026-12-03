import { fetchJSON, num, bad, fail } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Forecast from Open-Meteo (free, no key). ?date=YYYY-MM-DD gives one day, ?days=7 a week from today.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const date = searchParams.get('date');
  const days = Math.min(16, Math.max(1, num(searchParams.get('days')) || 0));
  if (lat == null || lon == null) return bad('lat and lon are required');
  if (!searchParams.get('days') && !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return bad('date (YYYY-MM-DD) or days is required');

  const range = searchParams.get('days') ? `&forecast_days=${days}` : `&start_date=${date}&end_date=${date}`;
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset` +
    `&current=temperature_2m,weather_code,is_day&timezone=auto${range}`;
  try {
    const j = await fetchJSON(url, { timeout: 10000 });
    const d = j.daily;
    if (!d || !d.time || !d.time.length) return Response.json({ weather: null, days: [] });
    const list = d.time.map((t, i) => ({
      date: t,
      code: d.weather_code[i],
      max: d.temperature_2m_max[i],
      min: d.temperature_2m_min[i],
      rain: d.precipitation_probability_max ? d.precipitation_probability_max[i] : null,
      sunrise: d.sunrise[i],
      sunset: d.sunset[i],
    }));
    return Response.json({
      weather: { ...list[0], timezone: j.timezone },
      days: list,
      current: j.current ? { temp: j.current.temperature_2m, code: j.current.weather_code, isDay: j.current.is_day } : null,
      timezone: j.timezone,
    });
  } catch (e) {
    if (e.status === 400) return Response.json({ weather: null, days: [], note: 'No forecast this far ahead yet' });
    return fail(e);
  }
}
