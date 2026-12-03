'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import MapView from '../components/MapView';
import PlaceInput from '../components/PlaceInput';
import { RoadCard, TransitCard, Badge } from '../components/Results';
import { DeparturesView, MeView, NearbyView } from '../components/Views';
import * as api from '../lib/api';
import {
  WEATHER, addMin, bearing, dist, fmtDist, fmtDur, hm, hms, modeColor, save, store, toDateStr, toLocalInput,
} from '../lib/geo';
import { buildDayPlan } from '../lib/plan';

const TABS = [
  ['plan', 'Plan'],
  ['trip', 'Day plan'],
  ['nearby', 'Nearby'],
  ['depart', 'Departures'],
  ['me', 'My location'],
];
const SNAP = [0.2, 0.55, 0.9];

export default function Home() {
  const mapRef = useRef(null);
  const panelRef = useRef(null);

  const [intro, setIntro] = useState(true);
  const [tab, setTab] = useState('plan');
  const [toast, setToast] = useState('');

  // live location
  const [me, setMe] = useState(null);
  const [place, setPlace] = useState('');
  const [tracking, setTracking] = useState(false);
  const [gpsErr, setGpsErr] = useState('');
  const [heading, setHeading] = useState(null);
  const [walked, setWalked] = useState(0);
  const [now, setNow] = useState(0);
  const [follow, setFollow] = useState(true);
  const [threeD, setThreeD] = useState(true);
  const [headUp, setHeadUp] = useState(false);
  const reqId = useRef({ plan: 0, trip: 0 });
  const g = useRef({ watch: null, prev: null, trail: [], compass: null, gpsHeading: null, walkT: 0, follow: true, headUp: false, placeAt: null, first: true });

  // planner
  const [from, setFrom] = useState({ name: 'My location', isMe: true });
  const [to, setTo] = useState(null);
  const [when, setWhen] = useState('');
  const [arriveBy, setArriveBy] = useState(false);
  const [until, setUntil] = useState('19:00');
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [trip, setTrip] = useState(null);

  /* ---------------- helpers ---------------- */
  const say = useCallback((t) => {
    setToast(t);
    clearTimeout(say.t);
    say.t = setTimeout(() => setToast(''), 4000);
  }, []);

  const padding = useCallback(() => {
    if (typeof window === 'undefined') return 60;
    if (window.innerWidth >= 900) return { left: window.innerWidth >= 1400 ? 520 : 470, right: 80, top: 80, bottom: 60 };
    const h = panelRef.current ? panelRef.current.getBoundingClientRect().height : 300;
    return { top: 90, left: 40, right: 70, bottom: Math.min(h + 30, window.innerHeight * 0.6) };
  }, []);

  const stopFollowing = useCallback(() => {
    g.current.follow = false;
    setFollow(false);
  }, []);

  /* ---------------- startup ---------------- */
  useEffect(() => {
    setWhen(toLocalInput(new Date()));
    setNow(Date.now());
    const key = 'trail-' + new Date().toDateString();
    const trail = store(key, []);
    g.current.trail = trail;
    let w = 0;
    for (let i = 1; i < trail.length; i++) w += dist(trail[i - 1][1], trail[i - 1][0], trail[i][1], trail[i][0]);
    setWalked(w);
    const t = setInterval(() => setNow(Date.now()), 1000);
    if (store('seenIntro', false)) setIntro(false);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!intro && store('autoTrack', false)) startTracking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intro]);

  /* ---------------- GPS ---------------- */
  const dirNow = () => (g.current.compass != null ? g.current.compass : g.current.gpsHeading);

  function onFix(p) {
    const c = p.coords;
    const m = { lat: c.latitude, lon: c.longitude, acc: c.accuracy, alt: c.altitude, spd: c.speed, hdg: c.heading, ts: new Date(p.timestamp || Date.now()) };
    const s = g.current;
    let moved = 0;
    if (s.prev) {
      moved = dist(s.prev.lat, s.prev.lon, m.lat, m.lon);
      if (moved > 2 && m.acc < 40) {
        s.gpsHeading = m.hdg != null && !Number.isNaN(m.hdg) && m.spd > 0.6 ? m.hdg : bearing(s.prev.lat, s.prev.lon, m.lat, m.lon);
      }
    }
    s.prev = m;
    // GPS noise of a few metres must not count as walking
    const noise = Math.max(3, Math.min(m.acc || 10, 30) * 0.5);
    const walking = (m.spd != null && m.spd > 0.6) || (moved > noise && moved < 60);
    clearTimeout(s.walkT);
    s.walkT = setTimeout(() => mapRef.current && s.prev && mapRef.current.updateMe(s.prev, { walking: false, heading: dirNow() }), 4000);

    if (m.acc < 35) {
      const last = s.trail[s.trail.length - 1];
      const step = last ? dist(last[1], last[0], m.lat, m.lon) : Infinity;
      if (step > Math.max(8, m.acc)) {
        if (last) setWalked((w) => w + step);
        s.trail.push([m.lon, m.lat]);
        if (s.trail.length > 4000) s.trail.shift();
        save('trail-' + new Date().toDateString(), s.trail);
      }
    }
    const map = mapRef.current;
    if (map) {
      map.setTrail(s.trail);
      map.updateMe(m, { walking, heading: dirNow(), first: s.first });
      if (!s.first && s.follow) map.easeTo({ center: [m.lon, m.lat], duration: 900, ...(s.headUp && dirNow() != null ? { bearing: dirNow() } : {}) });
    }
    s.first = false;
    setHeading(dirNow());
    setMe(m);
    setGpsErr('');
    if (!s.placeAt || dist(s.placeAt.lat, s.placeAt.lon, m.lat, m.lon) > 150) {
      s.placeAt = { lat: m.lat, lon: m.lon };
      api.reverse(m.lat, m.lon).then((r) => setPlace(r.label || '')).catch(() => {});
    }
  }

  function startTracking() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsErr('This browser has no location access');
      return;
    }
    if (!window.isSecureContext) {
      setGpsErr('Location needs https');
      return;
    }
    if (g.current.watch != null) return;
    g.current.watch = navigator.geolocation.watchPosition(
      onFix,
      (e) => {
        if (e.code === 1) {
          navigator.geolocation.clearWatch(g.current.watch);
          g.current.watch = null;
          setTracking(false);
          save('autoTrack', false);
          setGpsErr('Location blocked. Allow it for this site in your browser settings, then tap here.');
        } else setGpsErr('Searching for GPS…');
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 }
    );
    setTracking(true);
    save('autoTrack', true);
  }
  function stopTracking() {
    if (g.current.watch != null) navigator.geolocation.clearWatch(g.current.watch);
    g.current.watch = null;
    setTracking(false);
    save('autoTrack', false);
  }

  function enableCompass() {
    if (g.current.compassOn) return;
    g.current.compassOn = true;
    const handler = (e) => {
      let h = null;
      if (e.webkitCompassHeading != null) h = e.webkitCompassHeading;
      else if (e.alpha != null && e.absolute) h = 360 - e.alpha;
      if (h == null) return;
      g.current.compass = h;
      const t = Date.now();
      if (!g.current.headAt || t - g.current.headAt > 500) {
        g.current.headAt = t;
        setHeading(h);
      }
      const map = mapRef.current;
      if (!map) return;
      map.setHeading(h);
      if (g.current.headUp && g.current.follow && !map.isMoving() && Math.abs(((map.bearing() - h + 540) % 360) - 180) > 4) {
        map.easeTo({ bearing: h, duration: 300 });
      }
    };
    const add = () => {
      window.addEventListener('deviceorientationabsolute', handler);
      window.addEventListener('deviceorientation', handler);
    };
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission().then((r) => r === 'granted' && add()).catch(() => {});
    } else if (typeof window !== 'undefined') add();
  }

  /* ---------------- sheet drag (phone) ---------------- */
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const set = (f) => panel.style.setProperty('--h', `${Math.round(window.innerHeight * f)}px`);
    set(0.45);
    let y0 = 0;
    let h0 = 0;
    let drag = false;
    const handles = panel.querySelectorAll('[data-drag]');
    const down = (e) => {
      if (window.innerWidth >= 900) return;
      drag = true;
      y0 = e.clientY;
      h0 = panel.getBoundingClientRect().height;
      panel.classList.add('dragging');
      if (e.target.setPointerCapture) e.target.setPointerCapture(e.pointerId);
    };
    const move = (e) => {
      if (!drag) return;
      const h = Math.max(110, Math.min(window.innerHeight * 0.94, h0 + (y0 - e.clientY)));
      panel.style.setProperty('--h', `${h}px`);
    };
    const up = () => {
      if (!drag) return;
      drag = false;
      panel.classList.remove('dragging');
      const f = panel.getBoundingClientRect().height / window.innerHeight;
      set(SNAP.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a)));
    };
    handles.forEach((el) => {
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    });
    panel._set = set;
    return () => handles.forEach((el) => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    });
  }, []);

  function openTab(id) {
    setTab(id);
    const panel = panelRef.current;
    if (panel && window.innerWidth < 900 && panel.getBoundingClientRect().height < window.innerHeight * 0.45) panel._set(0.55);
  }

  /* ---------------- planning ---------------- */
  function resolve(p, label) {
    if (!p) throw new Error(`Choose ${label} from the suggestions`);
    if (p.isMe) {
      if (!me) throw new Error('Live location is not on yet. Start tracking or type a start address.');
      return { name: place || 'My location', lat: me.lat, lon: me.lon, isMe: true };
    }
    return p;
  }

  function drawOption(r, s) {
    const map = mapRef.current;
    if (!map || !r || !s) return;
    let feats = [];
    if (s.kind === 'transit') {
      const it = r.transit.itineraries[s.i];
      feats = it.legs.map((l) => ({
        type: 'Feature',
        properties: { dashed: l.mode === 'WALK', color: l.mode === 'WALK' ? '#2f7cf6' : l.routeColor ? `#${String(l.routeColor).replace('#', '')}` : modeColor(l.mode) },
        geometry: { type: 'LineString', coordinates: api.legCoords(l, r.transit.version) },
      }));
    } else {
      const rt = r[s.kind];
      feats = [{ type: 'Feature', properties: { dashed: s.kind === 'foot', color: modeColor(s.kind === 'car' ? 'CAR' : s.kind === 'bike' ? 'BIKE' : 'WALK') }, geometry: { type: 'LineString', coordinates: rt.coordinates } }];
    }
    map.drawRoute(feats);
    stopFollowing();
    map.fit(feats.flatMap((f) => f.geometry.coordinates), padding());
  }

  async function runPlan() {
    let a;
    let b;
    try {
      a = resolve(from, 'a start');
      b = resolve(to, 'a destination');
    } catch (e) {
      setRes({ error: e.message });
      return;
    }
    const t = when ? new Date(when) : new Date();
    if (Number.isNaN(t.getTime())) {
      setRes({ error: 'Please pick a valid date and time.' });
      return;
    }
    const d = dist(a.lat, a.lon, b.lat, b.lon);
    if (d < 50) {
      setRes({ error: 'Start and destination are the same place.' });
      return;
    }
    const my = ++reqId.current.plan;
    reqId.current.trip++;
    setRes({ a, b, t, d, loading: true });
    setSel(null);
    setTrip(null);
    mapRef.current && mapRef.current.setPins('trip', []);
    mapRef.current &&
      mapRef.current.setPins('ends', [
        ...(a.isMe ? [] : [{ lat: a.lat, lon: a.lon, label: 'A', cls: 'origin', popup: { title: a.name } }]),
        { lat: b.lat, lon: b.lon, label: 'B', cls: 'dest', popup: { title: b.name } },
      ]);

    const wrap = (p) => p.catch((e) => ({ error: e.message }));
    const [transit, car, foot, bike, wx] = await Promise.all([
      wrap(api.transitPlan(a, b, t, arriveBy)),
      wrap(api.roadRoute('car', a, b).then((r) => r.route)),
      d < 25000 ? wrap(api.roadRoute('foot', a, b).then((r) => r.route)) : Promise.resolve(null),
      d < 80000 ? wrap(api.roadRoute('bike', a, b).then((r) => r.route)) : Promise.resolve(null),
      wrap(api.weather(b.lat, b.lon, toDateStr(t)).then((r) => r.weather)),
    ]);
    if (my !== reqId.current.plan) return;
    const clean = (x) => (x && !x.error ? x : null);
    const r = {
      a, b, t, d, loading: false,
      transit: transit && !transit.error ? transit : { itineraries: [], error: transit && transit.error },
      car: clean(car), foot: clean(foot), bike: clean(bike), weather: clean(wx),
      carErr: car && car.error,
    };
    setRes(r);
    let first = null;
    if (r.transit.itineraries.length) first = { kind: 'transit', i: 0 };
    else if (r.car) first = { kind: 'car' };
    else if (r.foot) first = { kind: 'foot' };
    setSel(first);
    if (first) drawOption(r, first);
    else mapRef.current && mapRef.current.fit([[a.lon, a.lat], [b.lon, b.lat]], padding());
  }

  function choose(s) {
    setSel(s);
    setTrip(null);
    reqId.current.trip++;
    if (mapRef.current) mapRef.current.setPins('trip', []);
    drawOption(res, s);
  }

  function roadDepart(r, rt) {
    return arriveBy ? new Date(r.t.getTime() - rt.duration * 1000) : r.t;
  }

  function arrivalOf(r, s) {
    if (!r || !s) return null;
    if (s.kind === 'transit') return new Date(r.transit.itineraries[s.i].endTime);
    const rt = r[s.kind];
    return new Date(roadDepart(r, rt).getTime() + rt.duration * 1000);
  }

  async function makeTrip() {
    if (!res || !sel) return;
    const r = res;
    const arrival = arrivalOf(r, sel);
    const [uh, um] = until.split(':').map(Number);
    let endBy = new Date(arrival);
    endBy.setHours(Number.isFinite(uh) ? uh : 19, Number.isFinite(um) ? um : 0, 0, 0);
    let note = '';
    if (endBy - arrival < 75 * 60000) {
      const latest = new Date(arrival);
      latest.setHours(23, 0, 0, 0);
      endBy = new Date(Math.min(addMin(arrival, 240).getTime(), Math.max(latest.getTime(), addMin(arrival, 60).getTime())));
      note = `You arrive at ${hm(arrival)}, after your "Explore until" time of ${until}, so this plan runs until about ${hm(endBy)}.`;
    }
    const my = ++reqId.current.trip;
    setTrip({ loading: true });
    openTab('trip');
    try {
      let s = [];
      let f = [];
      let placesErr = '';
      try {
        const { places: all } = await api.places(r.b.lat, r.b.lon, 'trip', 2500);
        f = all.filter((p) => p.group === 'food');
        s = all.filter((p) => p.group !== 'food');
      } catch (e) {
        placesErr = e.message;
      }
      if (my !== reqId.current.trip) return;
      const plan = buildDayPlan({ dest: r.b, arrival, endBy, sights: s, food: f });

      let ret = null;
      let retErr = '';
      if (sel.kind === 'transit') {
        try {
          const back = await api.transitPlan(plan.last, r.a, plan.endAt, false, 3);
          if (back.itineraries[0]) ret = { kind: 'transit', it: back.itineraries[0] };
          else retErr = 'No public transport found for the way back at that time.';
        } catch (e) {
          retErr = e.message;
        }
      }
      if (!ret && r[sel.kind] && sel.kind !== 'transit') {
        const rt = r[sel.kind];
        ret = { kind: sel.kind, duration: rt.duration, distance: rt.distance };
      }
      if (my !== reqId.current.trip) return;
      setTrip({ loading: false, r, sel, arrival, plan, ret, retErr, note, found: s.length, placesErr });

      let n = 0;
      mapRef.current.setPins(
        'trip',
        plan.steps
          .filter((x) => x.type !== 'walk')
          .map((x) => ({
            lat: x.place.lat, lon: x.place.lon,
            label: x.type === 'meal' ? 'M' : String(++n),
            cls: 'trip',
            popup: { title: `${hm(x.start)} · ${x.place.name}`, text: x.type === 'meal' ? x.label : x.place.kind },
          }))
      );
      const pts = plan.steps.filter((x) => x.place).map((x) => [x.place.lon, x.place.lat]);
      if (pts.length) {
        mapRef.current.drawRoute([
          { type: 'Feature', properties: { dashed: true, color: '#f2b632' }, geometry: { type: 'LineString', coordinates: [[r.b.lon, r.b.lat], ...pts] } },
        ]);
        stopFollowing();
        mapRef.current.fit([[r.b.lon, r.b.lat], ...pts], padding());
      }
    } catch (e) {
      setTrip({ loading: false, error: e.message });
    }
  }

  async function walkTo(p) {
    const start = me ? { lat: me.lat, lon: me.lon } : res && res.b ? res.b : null;
    if (!start) {
      mapRef.current.flyTo(p.lon, p.lat, 17);
      return;
    }
    const straight = dist(start.lat, start.lon, p.lat, p.lon);
    try {
      const { route } = await api.roadRoute('foot', start, p);
      if (route) {
        mapRef.current.drawRoute([{ type: 'Feature', properties: { dashed: true, color: '#2f7cf6' }, geometry: { type: 'LineString', coordinates: route.coordinates } }]);
        stopFollowing();
        mapRef.current.fit(route.coordinates, padding());
        say(`${p.name}: ${fmtDur(route.duration)} walk, ${fmtDist(route.distance)}`);
        return;
      }
    } catch (e) {
      /* fall back below */
    }
    mapRef.current.flyTo(p.lon, p.lat, 17);
    say(`${p.name}: about ${fmtDist(straight * 1.3)} away`);
  }

  function swap() {
    const f = from;
    setFrom(to);
    setTo(f);
  }

  /* ---------------- floating buttons ---------------- */
  function toggleFollow() {
    const on = !follow;
    g.current.follow = on;
    setFollow(on);
    if (on && me) mapRef.current.easeTo({ center: [me.lon, me.lat], zoom: 16.8, duration: 700 });
    if (on && !tracking) startTracking();
  }
  function toggle3D() {
    const on = !threeD;
    setThreeD(on);
    mapRef.current.set3D(on);
  }
  function toggleHead() {
    const on = !headUp;
    g.current.headUp = on;
    setHeadUp(on);
    if (on) {
      enableCompass();
      g.current.follow = true;
      setFollow(true);
    } else mapRef.current.easeTo({ bearing: 0, duration: 500 });
  }

  /* ---------------- status ---------------- */
  let pillState = '';
  let pillText = 'Location off · tap to start';
  if (gpsErr) {
    pillState = 'err';
    pillText = gpsErr;
  } else if (tracking && !me) pillText = 'Finding you…';
  else if (me) {
    const ago = Math.max(0, Math.round((now - me.ts.getTime()) / 1000));
    pillState = tracking && ago < 30 ? 'on' : '';
    pillText = `${tracking ? 'Live' : 'Paused'} · ${hms(me.ts)} · ±${Math.round(me.acc)} m${ago >= 10 ? ` · ${ago}s ago` : ''}`;
  }

  const r = res;
  const dest = r && r.b ? r.b : to && !to.isMe ? to : null;

  return (
    <>
      <MapView ref={mapRef} onUserMove={stopFollowing} />

      <div className="status">
        <button type="button" className="pill" onClick={() => (tracking ? openTab('me') : startTracking())}>
          <span className={`live ${pillState}`} />
          <span>{pillText}</span>
        </button>
      </div>

      <div className="fab">
        <button type="button" className={follow ? 'on' : ''} onClick={toggleFollow} aria-label="Follow my location" title="Follow me">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"><circle cx="12" cy="12" r="4" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /></svg>
        </button>
        <button type="button" className={threeD ? 'on' : ''} onClick={toggle3D} aria-label="Toggle 3D buildings">3D</button>
        <button type="button" className={headUp ? 'on' : ''} onClick={toggleHead} aria-label="Rotate map with my heading" title="Compass">
          <svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2l5 18-5-4-5 4z" /></svg>
        </button>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      <section className="panel" ref={panelRef}>
        <div className="grab" data-drag="1" aria-hidden="true" />
        <div className="phead" data-drag="1">
          <h1>Travelzzz</h1>
          <div className="small mute">Live trip planner · anywhere to anywhere</div>
        </div>
        <nav className="tabs" role="tablist">
          {TABS.map(([id, n]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => openTab(id)}>
              {n}
            </button>
          ))}
        </nav>
        <div className="pbody">
          {/* ---------- PLAN ---------- */}
          <div hidden={tab !== 'plan'}>
            <PlaceInput id="from" label="From" value={from} onChange={setFrom} near={me} allowMe placeholder="Start: address, station or place" />
            <div className="swap">
              <button type="button" className="btn sm" onClick={swap} aria-label="Swap start and destination">⇅ Swap</button>
            </div>
            <PlaceInput id="to" label="To" value={to} onChange={setTo} near={me} allowMe placeholder="Destination: city, station, address…" />
            <div className="grid2">
              <div>
                <label className="f" htmlFor="when">{arriveBy ? 'Arrive by' : 'Leave at'}</label>
                <input id="when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
              </div>
              <div>
                <label className="f" htmlFor="until">Explore until</label>
                <input id="until" type="time" value={until} onChange={(e) => setUntil(e.target.value)} />
              </div>
            </div>
            <div className="row" style={{ marginTop: 10 }}>
              <div className="seg" style={{ flex: '1 1 200px' }}>
                <button type="button" className={!arriveBy ? 'on' : ''} onClick={() => setArriveBy(false)}>Depart</button>
                <button type="button" className={arriveBy ? 'on' : ''} onClick={() => setArriveBy(true)}>Arrive</button>
              </div>
              <button type="button" className="btn sm" onClick={() => setWhen(toLocalInput(new Date()))}>Now</button>
            </div>
            <div className="row" style={{ marginTop: 12 }}>
              <button type="button" className="btn pri" style={{ flex: 1 }} onClick={runPlan} disabled={r && r.loading}>
                {r && r.loading ? <><span className="spin" /> Finding routes…</> : 'Find routes'}
              </button>
            </div>

            {r && r.error && <p className="err">{r.error}</p>}

            {r && !r.error && !r.loading && (
              <>
                {r.weather && (
                  <div className="card wx">
                    <span className="temp">{Math.round(r.weather.max)}°</span>
                    <div>
                      <b>{WEATHER[r.weather.code] || 'Forecast'} in {r.b.name}</b>
                      <div className="small mute">
                        {Math.round(r.weather.min)}° to {Math.round(r.weather.max)}°C
                        {r.weather.rain != null ? ` · ${r.weather.rain}% chance of rain` : ''} · sunset {(r.weather.sunset || '').slice(11, 16)}
                      </div>
                    </div>
                  </div>
                )}

                <h2>Public transport</h2>
                {r.transit.itineraries.length === 0 && (
                  <p className="small mute">
                    {r.transit.error ? `Live timetable unavailable right now (${r.transit.error}).` : 'No public transport connection found for this time.'}
                  </p>
                )}
                {r.transit.itineraries.map((it, i) => (
                  <TransitCard key={i} it={it} selected={sel && sel.kind === 'transit' && sel.i === i} onSelect={() => choose({ kind: 'transit', i })} />
                ))}

                <h2>By road</h2>
                {r.car && <RoadCard mode="car" route={r.car} depart={roadDepart(r, r.car)} selected={sel && sel.kind === 'car'} onSelect={() => choose({ kind: 'car' })} />}
                {r.bike && <RoadCard mode="bike" route={r.bike} depart={roadDepart(r, r.bike)} selected={sel && sel.kind === 'bike'} onSelect={() => choose({ kind: 'bike' })} />}
                {r.foot && <RoadCard mode="foot" route={r.foot} depart={roadDepart(r, r.foot)} selected={sel && sel.kind === 'foot'} onSelect={() => choose({ kind: 'foot' })} />}
                {!r.car && !r.bike && !r.foot && (
                  <p className="small mute">{r.carErr ? `Road routing unavailable (${r.carErr}).` : 'No road route found. The places may be separated by sea; consider a flight or ferry.'}</p>
                )}

                {sel && (
                  <div className="card">
                    <b>Make a day plan in {r.b.name}</b>
                    <div className="small mute">Uses the selected route&apos;s arrival time, real sights and restaurants nearby, and finds a way back.</div>
                    <button type="button" className="btn gold" style={{ marginTop: 10, width: '100%' }} onClick={makeTrip}>Build day plan</button>
                  </div>
                )}
                <div className="row">
                  <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&origin=${r.a.lat},${r.a.lon}&destination=${r.b.lat},${r.b.lon}&travelmode=transit`}>Open in Google Maps</a>
                  <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://maps.apple.com/?saddr=${r.a.lat},${r.a.lon}&daddr=${r.b.lat},${r.b.lon}&dirflg=r`}>Open in Apple Maps</a>
                </div>
              </>
            )}
            <p className="foot">
              Timetables: <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">Transitous and its data sources</a> · Roads and places: © OpenStreetMap contributors · Weather: Open-Meteo. Always confirm tickets and last connections with the operator.
            </p>
          </div>

          {/* ---------- DAY PLAN ---------- */}
          <div hidden={tab !== 'trip'}>
            {!trip && <div className="empty">Plan a route first, then tap <b>Build day plan</b>.</div>}
            {trip && trip.loading && <div className="empty"><span className="spin" /> Finding sights and food, checking the way back…</div>}
            {trip && trip.error && <p className="err">{trip.error}</p>}
            {trip && trip.plan && <DayPlan trip={trip} onWalk={walkTo} mapRef={mapRef} onRetry={makeTrip} />}
          </div>

          {/* ---------- NEARBY ---------- */}
          <div hidden={tab !== 'nearby'}>
            {tab === 'nearby' && <NearbyView me={me} dest={dest} mapRef={mapRef} onWalk={walkTo} padding={padding} />}
          </div>

          {/* ---------- DEPARTURES ---------- */}
          <div hidden={tab !== 'depart'}>
            <DeparturesView me={me} dest={dest} active={tab === 'depart'} />
          </div>

          {/* ---------- ME ---------- */}
          <div hidden={tab !== 'me'}>
            <MeView me={me} heading={heading} walked={walked} tracking={tracking} place={place} onToggle={() => (tracking ? stopTracking() : startTracking())} />
          </div>
        </div>
      </section>

      {intro && (
        <div className="intro">
          <div className="box">
            <svg viewBox="0 0 80 100" width="90" height="112" aria-hidden="true">
              <ellipse cx="40" cy="94" rx="18" ry="5" fill="rgba(0,0,0,.3)" />
              <rect x="31" y="66" width="7" height="24" rx="3" fill="#1f2a44" />
              <rect x="42" y="66" width="7" height="24" rx="3" fill="#1f2a44" />
              <rect x="24" y="40" width="32" height="32" rx="12" fill="#2b6cb0" />
              <rect x="25" y="40" width="30" height="7" rx="3" fill="#2f9e5c" />
              <circle cx="40" cy="30" r="13" fill="#f1c7a1" />
              <path d="M26 28 Q40 6 54 28 Z" fill="#d63a32" />
              <rect x="25" y="25" width="30" height="6" rx="3" fill="#fff" />
              <circle cx="40" cy="10" r="5" fill="#fff" />
              <circle cx="35" cy="32" r="1.8" fill="#13201b" />
              <circle cx="45" cy="32" r="1.8" fill="#13201b" />
            </svg>
            <h1>Travelzzz</h1>
            <p>Plan a trip from anywhere to anywhere with live trains and buses. Your walking buddy follows your real position on a 3D map.</p>
            <button
              type="button"
              className="btn gold"
              onClick={() => {
                save('seenIntro', true);
                setIntro(false);
                enableCompass();
                startTracking();
              }}
            >
              Start with live location
            </button>
            <button
              type="button"
              className="skip"
              onClick={() => {
                save('seenIntro', true);
                setIntro(false);
              }}
            >
              Continue without location
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function DayPlan({ trip, onWalk, mapRef, onRetry }) {
  const { r, sel, arrival, plan, ret, retErr, note, found, placesErr } = trip;
  const out = sel.kind === 'transit' ? r.transit.itineraries[sel.i] : null;
  const depart = out ? new Date(out.startTime) : new Date(arrival.getTime() - r[sel.kind].duration * 1000);
  let n = 0;
  const retStart = ret && ret.kind === 'transit' ? new Date(ret.it.startTime) : plan.endAt;
  const retEnd = ret ? (ret.kind === 'transit' ? new Date(ret.it.endTime) : new Date(plan.endAt.getTime() + ret.duration * 1000)) : null;
  const visits = plan.steps.filter((s) => s.type === 'visit').length;

  return (
    <div>
      <h2 style={{ marginTop: 6 }}>{r.a.name} → {r.b.name}</h2>
      <div className="small mute">
        {depart.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })} · {visits} stop{visits === 1 ? '' : 's'} · back around {retEnd ? hm(retEnd) : '–'}
      </div>
      {r.weather && (
        <div className="card wx">
          <span className="temp">{Math.round(r.weather.max)}°</span>
          <div>
            <b>{WEATHER[r.weather.code] || 'Forecast'}</b>
            <div className="small mute">
              {Math.round(r.weather.min)}° to {Math.round(r.weather.max)}°C{r.weather.rain != null ? ` · ${r.weather.rain}% rain` : ''} · sunset {(r.weather.sunset || '').slice(11, 16)}
            </div>
          </div>
        </div>
      )}
      {note && <p className="small mute">{note}</p>}

      <ol className="tl">
        <li>
          <time>{hm(depart)}</time>
          <div>
            <b>Leave {r.a.name}</b>
            {out ? (
              <div className="lines">{out.legs.filter((l) => l.mode !== 'WALK').map((l, i) => <Badge key={i} o={l} />)}</div>
            ) : (
              <span className="small mute">{sel.kind === 'car' ? 'Drive' : sel.kind === 'bike' ? 'Cycle' : 'Walk'} {fmtDist(r[sel.kind].distance)}</span>
            )}
          </div>
        </li>
        <li>
          <time>{hm(arrival)}</time>
          <div><b>Arrive in {r.b.name}</b><span className="small mute">Travel time {fmtDur((arrival - depart) / 1000)}</span></div>
        </li>
        {plan.steps.map((s, i) => {
          if (s.type === 'walk') {
            return (
              <li key={i} className="walk">
                <time>{s.min} min</time>
                <div>Walk to {s.to}</div>
              </li>
            );
          }
          const p = s.place;
          return (
            <li key={i}>
              <time>{hm(s.start)}</time>
              <div>
                <b>{s.type === 'visit' ? <span className="num">{++n}</span> : null}{s.type === 'meal' ? `${s.label}: ` : ''}{p.name}</b>
                <span className="small mute">
                  {p.kind}
                  {s.type === 'visit' ? ` · about ${Math.round((s.end - s.start) / 60000)} min` : ' · about 1 h'}
                  {p.famous && s.type === 'visit' ? ' · well-known' : ''}
                </span>
                {p.opening && <div className="small mute">Hours: {p.opening}</div>}
                <div className="row" style={{ marginTop: 6 }}>
                  <button type="button" className="btn sm" onClick={() => mapRef.current.flyTo(p.lon, p.lat, 17.5)}>Show</button>
                  <button type="button" className="btn sm" onClick={() => onWalk(p)}>Walk here</button>
                  {p.website && <a className="btn sm" href={p.website} target="_blank" rel="noopener noreferrer">Website</a>}
                </div>
              </div>
            </li>
          );
        })}
        {plan.steps.length === 0 && (
          <li>
            <time>–</time>
            <div className="small mute">
              {placesErr
                ? `Couldn't load sights right now (${placesErr}).`
                : found
                  ? 'Not enough time for the sights nearby. Try a later "Explore until" or an earlier departure.'
                  : 'No mapped sights found near the destination.'}
              {placesErr && (
                <div style={{ marginTop: 6 }}>
                  <button type="button" className="btn sm" onClick={onRetry}>Try again</button>
                </div>
              )}
            </div>
          </li>
        )}
        <li>
          <time>{hm(retStart)}</time>
          <div>
            <b>Head back to {r.a.name}</b>
            {ret && ret.kind === 'transit' && <TransitCard it={ret.it} selected onSelect={() => {}} />}
            {ret && ret.kind !== 'transit' && <span className="small mute">{fmtDur(ret.duration)} · {fmtDist(ret.distance)}</span>}
            {!ret && <span className="small err">{retErr || 'No way back found.'}</span>}
          </div>
        </li>
        {retEnd && (
          <li>
            <time>{hm(retEnd)}</time>
            <div><b>Back at {r.a.name}</b></div>
          </li>
        )}
      </ol>
      <p className="foot">Visit lengths are suggestions. Opening hours come from OpenStreetMap and may be out of date, so check before you go.</p>
    </div>
  );
}
