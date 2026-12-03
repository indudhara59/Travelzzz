import { fetchJSON, num, bad, fail } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Daily forecast from Open-Meteo (free, no key). Forecasts reach about 16 days ahead.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const date = searchParams.get('date');
  if (lat == null || lon == null || !/^\d{4}-\d{2}-\d{2}$/.test(date || '')) return bad('lat, lon and date (YYYY-MM-DD) are required');

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset` +
    `&timezone=auto&start_date=${date}&end_date=${date}`;
  try {
    const j = await fetchJSON(url, { timeout: 10000 });
    const d = j.daily;
    if (!d || !d.time || !d.time.length) return Response.json({ weather: null });
    return Response.json({
      weather: {
        date: d.time[0],
        code: d.weather_code[0],
        max: d.temperature_2m_max[0],
        min: d.temperature_2m_min[0],
        rain: d.precipitation_probability_max ? d.precipitation_probability_max[0] : null,
        sunrise: d.sunrise[0],
        sunset: d.sunset[0],
        timezone: j.timezone,
      },
    });
  } catch (e) {
    if (e.status === 400) return Response.json({ weather: null, note: 'No forecast this far ahead yet' });
    return fail(e);
  }
}
