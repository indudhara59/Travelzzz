import { fetchJSON, num, bad } from '../../../lib/server';
import { dist } from '../../../lib/geo';

export const dynamic = 'force-dynamic';

// Upcoming concerts, sports, theatre and more from the Ticketmaster Discovery API.
// Needs a free key in the Vercel environment variable TICKETMASTER_API_KEY.
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const radius = Math.min(100, Math.max(5, num(searchParams.get('radius')) || 25));
  if (lat == null || lon == null) return bad('lat and lon are required');

  const key = process.env.TICKETMASTER_API_KEY;
  if (!key) return Response.json({ configured: false, events: [] });

  const now = new Date();
  now.setSeconds(0, 0);
  const start = now.toISOString().replace('.000Z', 'Z');
  const url =
    `https://app.ticketmaster.com/discovery/v2/events.json?apikey=${encodeURIComponent(key)}` +
    `&latlong=${lat},${lon}&radius=${radius}&unit=km&size=60&sort=date,asc&startDateTime=${start}&locale=*`;
  try {
    const j = await fetchJSON(url, { timeout: 12000 });
    const list = (j._embedded && j._embedded.events) || [];
    const seen = new Set();
    const events = [];
    for (const e of list) {
      const venue = e._embedded && e._embedded.venues && e._embedded.venues[0];
      const vl = venue && venue.location;
      const vlat = vl ? parseFloat(vl.latitude) : null;
      const vlon = vl ? parseFloat(vl.longitude) : null;
      const date = e.dates && e.dates.start ? e.dates.start : {};
      const key2 = `${e.name}|${date.localDate}|${venue ? venue.name : ''}`;
      if (seen.has(key2)) continue;
      seen.add(key2);
      const imgs = (e.images || []).filter((i) => i.ratio === '16_9').sort((a, b) => b.width - a.width);
      const img = imgs.find((i) => i.width <= 1100) || imgs[0] || (e.images || [])[0];
      const cls = e.classifications && e.classifications[0];
      const price = e.priceRanges && e.priceRanges[0];
      events.push({
        id: `tm-${e.id}`,
        source: 'ticketmaster',
        cat: 'events',
        name: e.name,
        date: date.localDate || null,
        time: date.localTime ? date.localTime.slice(0, 5) : null,
        dateTBA: Boolean(date.dateTBA || date.timeTBA),
        venue: venue ? venue.name : null,
        city: venue && venue.city ? venue.city.name : null,
        address: venue && venue.address ? venue.address.line1 : null,
        lat: Number.isFinite(vlat) ? vlat : null,
        lon: Number.isFinite(vlon) ? vlon : null,
        d: Number.isFinite(vlat) && Number.isFinite(vlon) ? dist(lat, lon, vlat, vlon) : null,
        image: img ? img.url : null,
        website: e.url || null,
        kind: [cls && cls.segment && cls.segment.name, cls && cls.genre && cls.genre.name]
          .filter((x) => x && x !== 'Undefined')
          .join(' · ') || 'Event',
        price: price ? { min: price.min, max: price.max, currency: price.currency } : null,
        status: e.dates && e.dates.status ? e.dates.status.code : null,
      });
    }
    return Response.json({ configured: true, events });
  } catch (e) {
    return Response.json({ configured: true, events: [], error: e.message }, { status: 502 });
  }
}
