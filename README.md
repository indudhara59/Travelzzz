# Travelzzz – live trip planner

Plan a trip from anywhere to anywhere and follow yourself live on a 3D map.

## Features

- **Any start, any destination.** Search for cities, stations, addresses or places, or use your live GPS position.
- **Public transport, live.** Connections with line names (RE 11, S1, bus 354…), train numbers, platforms, delays, cancellations, duration, changes and every stop on the way. Tap a connection to see it on the map.
- **By road.** Driving, cycling and walking routes with time and distance.
- **Weather** at the destination for your travel date: high and low, chance of rain, sunset.
- **Day plan.** Built from the arrival time of the route you pick. It adds real sights near the destination in a walkable order, fits in lunch or dinner, and finds the connection home.
- **Nearby.** Sights, food, cafés, bars, toilets, ATMs, pharmacies, supermarkets, hotels and fuel or charging, around you or around the destination, with walking routes.
- **Departures.** Live departure board for the stops closest to you.
- **Live location.** A walking character follows your GPS position. It faces your direction, its legs move while you walk, and your path is drawn on the map. Shows latitude and longitude, accuracy, speed, heading, altitude, address and timestamp.
- **3D map** with buildings, tilt and rotate, follow mode and a compass mode.
- **Responsive.** Bottom sheet on phones, side panel on laptops and desktops. Can be installed to the iPhone home screen.

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000. Browsers allow GPS on localhost. On a phone you need https, so use the deployed version.

## Deploy on Vercel

1. Go to vercel.com, then Add New, then Project, and import this repository.
2. The framework is detected as Next.js. No settings or environment variables are needed.
3. Click Deploy, then open the https URL on your phone.

### Add to the iPhone home screen
Open the URL in Safari, then tap Share and **Add to Home Screen**. Allow location, and motion for the compass, when asked.

## Data sources (all free, no API keys)

| What | Service |
| --- | --- |
| Map tiles and 3D buildings | OpenFreeMap (© OpenStreetMap contributors) |
| Place search | Photon (komoot), OpenStreetMap data |
| Public transport | Transitous (MOTIS), see https://transitous.org/sources/ |
| Car, bike and walking routes | OSRM servers of FOSSGIS (routing.openstreetmap.de) |
| Sights, food and other places | OpenStreetMap via the Overpass API |
| Weather | Open-Meteo |

All requests go through the app's own `/api/*` routes, which keep these services' usage polite and avoid browser CORS problems.

These are community services with fair-use limits, so the app is meant for personal use. Always confirm tickets and the last connection with the transport operator.

## Project structure

```
app/
  page.js            main screen (map, planner, tabs)
  layout.js          metadata, PWA settings
  globals.css        all styles
  api/
    geocode/         place search
    reverse/         coordinates to address
    transit/[...]    public transport (plan, departures, stops)
    route/           car / bike / foot routing
    places/          nearby places
    weather/         forecast
components/          MapView, PlaceInput, Results, Views
lib/                 helpers, API client, day-plan builder
```
