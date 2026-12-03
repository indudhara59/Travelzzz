import { fetchJSON, num, bad, fail } from '../../../lib/server';
import { dist } from '../../../lib/geo';

export const dynamic = 'force-dynamic';

// Wikipedia: a short guide to the destination, and well-known places nearby with photos.
const LANGS = ['en', 'de', 'fr', 'es', 'it', 'nl'];

// Articles that are not things to visit
const SKIP = /district|borough|quarter|neighbourhood|neighborhood|municipality|county|urban area|metropolitan|region|constituency|electoral|company|operator|manufacturer|brand|footballer|politician|businessman|actor|singer|born |person|family|human settlement|village|hamlet|suburb|railway line|railway station|train station|stadtbahn|tram|bus|motorway|autobahn|highway|road|street|school|gymnasium|college|hospital|clinic|court|prison|police|cemetery|band|newspaper|radio|television|club|association|party|election|battle|disaster|fire|attack|list of|former|demolished|mine$|colliery|power station|plant|factory|airport|harbour|port of|ship|aircraft|river|stream|canal|lake in/i;
const SIGHT = /museum|church|cathedral|basilica|chapel|minster|castle|palace|park|garden|zoo|aquarium|planetarium|theatre|theater|opera|concert|stadium|arena|tower|monument|memorial|square|market|bridge|gallery|observatory|landmark|attraction|historic|building|hall|abbey|monastery|fountain|gate|old town|viewpoint|lighthouse|ruins?|fortress|fort|botanical|nature|forest|hill|mountain|waterfall|beach|island|cinema|library|university building|mansion|villa|house/i;

function thumb(p) {
  return p.thumbnail ? p.thumbnail.source : null;
}
// A sharper but still light version of a Wikipedia thumbnail, for the big header picture.
function bigThumb(p) {
  const t = thumb(p);
  if (t && /\/thumb\//.test(t) && /\/\d+px-/.test(t)) return t.replace(/\/\d+px-/, '/1000px-');
  return t || (p.originalimage && p.originalimage.source) || (p.original && p.original.source) || null;
}

export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type') || 'nearby';
  const lat = num(searchParams.get('lat'));
  const lon = num(searchParams.get('lon'));
  const lang = LANGS.includes(searchParams.get('lang')) ? searchParams.get('lang') : 'en';
  if (lat == null || lon == null) return bad('lat and lon are required');

  try {
    if (type === 'city') {
      const title = (searchParams.get('title') || '').trim();
      // 1. the article with that title, if it is near the coordinates
      for (const l of [lang, 'de', 'en']) {
        if (!title) break;
        try {
          const s = await fetchJSON(`https://${l}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}`, { timeout: 8000 });
          if (s.type === 'standard' && (!s.coordinates || dist(lat, lon, s.coordinates.lat, s.coordinates.lon) < 40000)) {
            return Response.json({
              city: {
                title: s.title,
                description: s.description || null,
                extract: s.extract || null,
                image: bigThumb(s),
                url: s.content_urls && s.content_urls.desktop ? s.content_urls.desktop.page : null,
                lang: l,
              },
            });
          }
        } catch (e) {
          /* try the next language */
        }
      }
      // 2. otherwise the nearest article describing a city or town
      const j = await fetchJSON(
        `https://${lang}.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=10000&ggslimit=20&prop=pageimages|description|extracts&exintro=1&explaintext=1&exsentences=3&piprop=thumbnail|original&pithumbsize=800&format=json&formatversion=2`,
        { timeout: 10000 }
      );
      const pages = (j.query && j.query.pages) || [];
      const town = pages.find((p) => /city|town|municipality|capital|village/i.test(p.description || '')) || null;
      if (!town) return Response.json({ city: null });
      return Response.json({
        city: {
          title: town.title,
          description: town.description || null,
          extract: town.extract || null,
          image: bigThumb(town),
          url: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(town.title.replace(/ /g, '_'))}`,
          lang,
        },
      });
    }

    // nearby places worth seeing, with photos
    const radius = Math.min(10000, Math.max(500, num(searchParams.get('radius')) || 6000));
    const j = await fetchJSON(
      `https://${lang}.wikipedia.org/w/api.php?action=query&generator=geosearch&ggscoord=${lat}|${lon}&ggsradius=${radius}&ggslimit=80&prop=pageimages|description|coordinates|extracts&exintro=1&explaintext=1&exsentences=2&exlimit=80&piprop=thumbnail&pithumbsize=640&format=json&formatversion=2`,
      { timeout: 12000 }
    );
    const pages = (j.query && j.query.pages) || [];
    const places = pages
      .filter((p) => p.coordinates && p.coordinates[0])
      .filter((p) => {
        const d = (p.description || '') + ' ' + p.title;
        if (SKIP.test(p.description || '')) return false;
        return SIGHT.test(d) && thumb(p);
      })
      .map((p) => {
        const c = p.coordinates[0];
        return {
          id: `wiki-${lang}-${p.pageid}`,
          source: 'wikipedia',
          cat: 'sights',
          name: p.title.replace(/\s*\([^)]*\)$/, ''),
          kind: p.description ? p.description.charAt(0).toUpperCase() + p.description.slice(1) : 'Sight',
          type: 'attraction',
          lat: c.lat,
          lon: c.lon,
          d: dist(lat, lon, c.lat, c.lon),
          image: thumb(p),
          extract: p.extract || null,
          website: `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(p.title.replace(/ /g, '_'))}`,
          famous: true,
        };
      })
      .sort((a, b) => a.d - b.d);
    return Response.json({ places });
  } catch (e) {
    return fail(e);
  }
}
