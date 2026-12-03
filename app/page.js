'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import MapView from '../components/MapView';
import Home from '../components/Home';
import Destination from '../components/Destination';
import Planner from '../components/Planner';
import Saved from '../components/Saved';
import Snow from '../components/Snow';
import Icon from '../components/Icon';
import { DeparturesView, MeView } from '../components/Views';
import * as api from '../lib/api';
import { bearing, dist, hms, save, store } from '../lib/geo';
import { isChristmasSeason } from '../lib/categories';

const NAV = [
  ['explore', 'Explore', 'globe'],
  ['go', 'Get there', 'route'],
  ['saved', 'Saved', 'heart'],
  ['me', 'Me', 'user'],
];
const SNAP = [0.22, 0.55, 0.92];

export default function App() {
  const mapRef = useRef(null);
  const panelRef = useRef(null);
  const bodyRef = useRef(null);

  const [intro, setIntro] = useState(true);
  const [nav, setNav] = useState('explore');
  const [toast, setToast] = useState('');

  // explore
  const [dest, setDest] = useState(null);
  const [destTab, setDestTab] = useState('overview');
  const [recent, setRecent] = useState([]);
  const [saved, setSaved] = useState([]);
  const [preset, setPreset] = useState(null);
  const destRef = useRef(null);

  // live location
  const [me, setMe] = useState(null);
  const [place, setPlace] = useState('');
  const [placeCc, setPlaceCc] = useState(null);
  const [tracking, setTracking] = useState(false);
  const [gpsErr, setGpsErr] = useState('');
  const [heading, setHeading] = useState(null);
  const [walked, setWalked] = useState(0);
  const [now, setNow] = useState(0);
  const [follow, setFollow] = useState(true);
  const [threeD, setThreeD] = useState(true);
  const [headUp, setHeadUp] = useState(false);
  const g = useRef({ watch: null, prev: null, trail: [], compass: null, gpsHeading: null, walkT: 0, follow: true, headUp: false, placeAt: null, first: true });

  /* ---------------- helpers ---------------- */
  const toastT = useRef(0);
  const say = useCallback((t) => {
    setToast(t);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToast(''), 4000);
  }, []);

  const padding = useCallback(() => {
    if (typeof window === 'undefined') return 60;
    if (window.innerWidth >= 900) return { left: window.innerWidth >= 1400 ? 540 : 490, right: 90, top: 90, bottom: 70 };
    const h = panelRef.current ? panelRef.current.getBoundingClientRect().height : 300;
    return { top: 100, left: 40, right: 70, bottom: Math.min(h + 30, window.innerHeight * 0.6) };
  }, []);

  const stopFollowing = useCallback(() => {
    g.current.follow = false;
    setFollow(false);
  }, []);

  /* ---------------- startup ---------------- */
  useEffect(() => {
    setNow(Date.now());
    const trail = store('trail-' + new Date().toDateString(), []);
    g.current.trail = trail;
    let w = 0;
    for (let i = 1; i < trail.length; i++) w += dist(trail[i - 1][1], trail[i - 1][0], trail[i][1], trail[i][0]);
    setWalked(w);
    setRecent(store('recent', []));
    setSaved(store('saved', []));
    const t = setInterval(() => setNow(Date.now()), 1000);
    if (store('seenIntro', false)) setIntro(false);
    if (mapRef.current) mapRef.current.spin(true);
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
      // don't pull the camera away while the user is browsing a destination
      map.updateMe(m, { walking, heading: dirNow(), first: s.first && !destRef.current });
      if (!s.first && s.follow && !destRef.current) {
        map.easeTo({ center: [m.lon, m.lat], duration: 900, ...(s.headUp && dirNow() != null ? { bearing: dirNow() } : {}) });
      }
    }
    if (s.first && !destRef.current && map) map.spin(false);
    s.first = false;
    setHeading(dirNow());
    setMe(m);
    setGpsErr('');
    if (!s.placeAt || dist(s.placeAt.lat, s.placeAt.lon, m.lat, m.lon) > 150) {
      s.placeAt = { lat: m.lat, lon: m.lon };
      api
        .reverse(m.lat, m.lon)
        .then((r) => {
          setPlace(r.label || '');
          s.city = r.city || null;
          setPlaceCc(r.cc || null);
        })
        .catch(() => {});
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
    setGpsErr('');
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
    if (!panel) return undefined;
    const set = (f) => panel.style.setProperty('--h', `${Math.round(window.innerHeight * f)}px`);
    set(0.55);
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
      const h = Math.max(120, Math.min(window.innerHeight * 0.95, h0 + (y0 - e.clientY)));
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
    return () =>
      handles.forEach((el) => {
        el.removeEventListener('pointerdown', down);
        el.removeEventListener('pointermove', move);
        el.removeEventListener('pointerup', up);
        el.removeEventListener('pointercancel', up);
      });
  }, []);

  function ensureSheet(f = 0.55) {
    const panel = panelRef.current;
    if (panel && panel._set && window.innerWidth < 900 && panel.getBoundingClientRect().height < window.innerHeight * (f - 0.05)) panel._set(f);
  }

  function go(id) {
    setNav(id);
    ensureSheet();
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
  }

  /* ---------------- explore ---------------- */
  function pickDest(p, startTab) {
    const d = {
      name: p.name,
      label: p.label || p.detail || '',
      lat: p.lat,
      lon: p.lon,
      cc: p.cc || null,
      zoom: p.zoom,
      startTab: startTab || null,
      key: Date.now(),
    };
    destRef.current = d;
    stopFollowing();
    if (mapRef.current) mapRef.current.spin(false);
    setDest(d);
    setDestTab(startTab || 'overview');
    setNav('explore');
    ensureSheet(0.55);
    if (bodyRef.current) bodyRef.current.scrollTop = 0;
    const r = [{ name: d.name, label: d.label, lat: d.lat, lon: d.lon, cc: d.cc }, ...recent.filter((x) => x.name !== d.name)].slice(0, 8);
    setRecent(r);
    save('recent', r);
  }

  function nearMe(cat) {
    if (!me) return;
    pickDest({ name: g.current.city || 'Near you', label: place || 'Around your location', lat: me.lat, lon: me.lon, cc: placeCc, zoom: 15.5 }, cat);
  }

  function backHome() {
    destRef.current = null;
    setDest(null);
    if (mapRef.current) {
      mapRef.current.setPins('discover', []);
      mapRef.current.drawRoute([]);
      mapRef.current.showGlobe();
      setTimeout(() => mapRef.current && !destRef.current && mapRef.current.spin(true), 2600);
    }
  }

  const isSaved = useCallback((item) => saved.some((s) => s.id === item.id), [saved]);
  function toggleSave(item) {
    const exists = saved.some((s) => s.id === item.id);
    const keep = ['id', 'name', 'kind', 'lat', 'lon', 'cat', 'image', 'website', 'dates', 'opening', 'date', 'time', 'venue', 'destName', 'cc'];
    const slim = Object.fromEntries(keep.filter((k) => item[k] != null).map((k) => [k, item[k]]));
    const next = exists ? saved.filter((s) => s.id !== item.id) : [slim, ...saved].slice(0, 200);
    setSaved(next);
    save('saved', next);
    say(exists ? 'Removed from Saved' : 'Saved');
  }

  function getThere(p) {
    setPreset({ name: p.name, lat: p.lat, lon: p.lon, autoRun: Boolean(me), key: Date.now() });
    go('go');
  }

  /* ---------------- floating buttons ---------------- */
  function toggleFollow() {
    const on = !follow;
    g.current.follow = on;
    setFollow(on);
    if (on && me) {
      destRef.current = null;
      mapRef.current.spin(false);
      mapRef.current.easeTo({ center: [me.lon, me.lat], zoom: 16.8, pitch: threeD ? 60 : 0, duration: 900 });
    }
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

  const season = isChristmasSeason();
  const snowOn = season && ((nav === 'explore' && !dest) || (nav === 'explore' && dest && destTab === 'xmas'));

  return (
    <>
      <MapView ref={mapRef} onUserMove={stopFollowing} />
      <Snow on={snowOn} />

      <div className="status">
        <button type="button" className="pill" onClick={() => (tracking ? go('me') : startTracking())}>
          <span className={`live ${pillState}`} />
          <span>{pillText}</span>
        </button>
      </div>

      <div className="fab">
        <button type="button" className={follow && me ? 'on' : ''} onClick={toggleFollow} aria-label="Show and follow my location" title="My location">
          <Icon name="locate" size={22} />
        </button>
        <button type="button" className={threeD ? 'on' : ''} onClick={toggle3D} aria-label="Toggle 3D buildings">3D</button>
        <button type="button" className={headUp ? 'on' : ''} onClick={toggleHead} aria-label="Rotate map with my heading" title="Compass">
          <Icon name="compass" size={22} />
        </button>
      </div>

      {toast && <div className="toast" role="status">{toast}</div>}

      <section className="panel" ref={panelRef}>
        <div className="grab" data-drag="1" aria-hidden="true" />
        <div className="phead" data-drag="1">
          <span className="brand">
            <span className="logo" aria-hidden="true"><Icon name="globe" size={18} /></span>
            Travelzzz
          </span>
        </div>
        <nav className="tabs" role="tablist">
          {NAV.map(([id, n, icon]) => (
            <button key={id} type="button" role="tab" aria-selected={nav === id} onClick={() => go(id)}>
              <Icon name={icon} size={16} /> {n}
              {id === 'saved' && saved.length > 0 && <em className="count">{saved.length}</em>}
            </button>
          ))}
        </nav>
        <div className="pbody" ref={bodyRef}>
          <div hidden={nav !== 'explore'}>
            {!dest && (
              <Home
                me={me}
                tracking={tracking}
                onStartTracking={() => {
                  startTracking();
                  say('Turning on your location…');
                }}
                onPick={(p) => pickDest(p)}
                onNearMe={nearMe}
                recent={recent}
                onClearRecent={() => {
                  setRecent([]);
                  save('recent', []);
                }}
              />
            )}
            {dest && (
              <Destination
                key={dest.key}
                dest={dest}
                me={me}
                mapRef={mapRef}
                padding={padding}
                isSaved={isSaved}
                onSave={toggleSave}
                onGetThere={getThere}
                onBack={backHome}
                onCategory={setDestTab}
              />
            )}
          </div>

          <div hidden={nav !== 'go'}>
            <Planner me={me} myPlace={place} preset={preset} mapRef={mapRef} padding={padding} say={say} stopFollowing={stopFollowing} active={nav === 'go'} />
          </div>

          <div hidden={nav !== 'saved'}>
            <Saved
              items={saved}
              onOpenCity={(c) => pickDest(c)}
              onShow={(p) => {
                stopFollowing();
                mapRef.current.cinematic(p.lon, p.lat, { zoom: 17 });
              }}
              onGetThere={getThere}
              onRemove={toggleSave}
            />
          </div>

          <div hidden={nav !== 'me'}>
            <MeView me={me} heading={heading} walked={walked} tracking={tracking} place={place} onToggle={() => (tracking ? stopTracking() : startTracking())} />
            <h2 style={{ marginTop: 22 }}>Departures near you</h2>
            <DeparturesView me={me} dest={dest} active={nav === 'me'} />
          </div>
        </div>
      </section>

      {intro && (
        <div className="intro">
          <div className="box">
            <div className="introGlobe" aria-hidden="true">
              <Icon name="globe" size={64} />
            </div>
            <h1>Travelzzz</h1>
            <p>Discover what&apos;s on anywhere: Christmas markets, events, sights, food and nightlife, on a 3D globe. Plan the trip with live trains and buses, then follow yourself on the map.</p>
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
              Start with my location
            </button>
            <button
              type="button"
              className="skip"
              onClick={() => {
                save('seenIntro', true);
                setIntro(false);
              }}
            >
              Explore without location
            </button>
          </div>
        </div>
      )}
    </>
  );
}
