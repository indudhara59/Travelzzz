# Travelzzz – discover, plan and go

A travel app on a 3D globe. Search any city or town and see what's there: Christmas markets, events, sights with photos, museums, parks, restaurants, cafés, nightlife, theatres, family fun, shopping and hotels. Then plan the trip with live trains and buses, and follow yourself on the map.

## Features

**Explore**
- Animated 3D globe on the home screen. Picking a destination flies the camera down to it and circles it slowly, with 3D buildings.
- Search for any city, town, address or place, or use "Explore near me".
- **Destination guide:** a Wikipedia photo and summary, a 7-day weather forecast, and categories:
  - **Christmas markets** (in season): dates, opening hours and website from OpenStreetMap
  - **Events**: concerts, sports, theatre and more, with dates, venues and ticket links (needs a free Ticketmaster key, see below)
  - **Sights** with photos and short descriptions (Wikipedia and OpenStreetMap)
  - Museums & galleries, parks & nature, restaurants, cafés & sweets, bars & nightlife, theatre/music/cinema, family & fun, shopping, hotels & hostels
- Every result appears on the map. Tap one for details: photo, description, opening hours, address, phone, website, distance, **Get there**, Save, and open in Google or Apple Maps.
- Filter and sort lists (best, nearest, A–Z, by date).
- Light snowfall over the map during the Christmas season (turned off if the device prefers reduced motion).

**Get there**
- Public transport with lines, train numbers, platforms, delays and cancellations (Transitous), plus car, bike and walking routes.
- **Day plan:** built from your arrival time. It puts real sights in a walkable order, adds lunch and dinner, a Christmas market in the evening when in season, and a live connection home.

**Saved:** keep destinations, sights, markets and events on your device.

**Me:** live location with a walking character on the 3D map, timestamp, accuracy, speed, heading, distance walked today, and live departures from the nearest stops.

Works on phones (bottom sheet) and laptops (side panel). It can be added to the iPhone home screen.

## Turn on live events (optional, free)

1. Create a free account at https://developer.ticketmaster.com and copy your **Consumer Key**.
2. In Vercel, go to your project, then **Settings → Environment Variables**, and add:
   - Name: `TICKETMASTER_API_KEY`
   - Value: your key
3. Redeploy (**Deployments → … → Redeploy**).

Without a key the Events tab still links to theatres and venues and to a web search.

## Run locally

```bash
npm install
npm run dev
```

## Deploy on Vercel

Import the repository on vercel.com. It's detected as Next.js, so no settings are needed. The Ticketmaster key is optional.

## Data sources (free)

| What | Service |
| --- | --- |
| Map, globe and 3D buildings | MapLibre GL + OpenFreeMap (© OpenStreetMap contributors) |
| Search | Photon (komoot), OpenStreetMap data |
| City guide and sight photos | Wikipedia / Wikimedia Commons |
| Christmas markets and places | OpenStreetMap via Overpass |
| Events | Ticketmaster Discovery API (optional key) |
| Public transport | Transitous, see https://transitous.org/sources/ |
| Car, bike and walking routes | OSRM servers of FOSSGIS |
| Weather | Open-Meteo |

These are community and free-tier services with fair-use limits, so the app is intended for personal use. Christmas market dates and opening hours are entered by OpenStreetMap volunteers and can be out of date. Always check official websites and the transport operator.
