'use client';

import { useEffect, useRef, useState } from 'react';
import * as api from '../lib/api';
import { dist, fmtDist, hm, hms, modeName, trainNumber } from '../lib/geo';
import { Badge } from './Results';

const CATS = [
  { id: 'sights', n: 'Sights', l: 'i' },
  { id: 'food', n: 'Food', l: 'F' },
  { id: 'cafe', n: 'Cafés', l: 'C' },
  { id: 'bar', n: 'Bars', l: 'B' },
  { id: 'toilets', n: 'Toilets', l: 'WC' },
  { id: 'atm', n: 'ATM & bank', l: '€' },
  { id: 'pharmacy', n: 'Pharmacy', l: '+' },
  { id: 'shop', n: 'Supermarket', l: 'S' },
  { id: 'hotel', n: 'Hotels', l: 'H' },
  { id: 'fuel', n: 'Fuel & charging', l: 'E' },
];

function CenterSwitch({ me, dest, value, onChange }) {
  return (
    <div className="seg" role="group" aria-label="Search around">
      <button type="button" className={value === 'me' ? 'on' : ''} onClick={() => onChange('me')} disabled={!me}>
        Around me
      </button>
      <button type="button" className={value === 'dest' ? 'on' : ''} onClick={() => onChange('dest')} disabled={!dest}>
        {dest ? `Around ${dest.name.length > 16 ? dest.name.slice(0, 15) + '…' : dest.name}` : 'Around destination'}
      </button>
    </div>
  );
}

function pickCenter(where, me, dest) {
  if (where === 'dest' && dest) return dest;
  if (me) return me;
  return dest || null;
}

export function NearbyView({ me, dest, mapRef, onWalk, padding }) {
  const [where, setWhere] = useState(me ? 'me' : 'dest');
  const [cat, setCat] = useState(null);
  const [list, setList] = useState([]);
  const [state, setState] = useState('idle');
  const [err, setErr] = useState('');

  useEffect(() => {
    if (!me && dest) setWhere('dest');
  }, [me, dest]);

  async function load(c, w = where) {
    const center = pickCenter(w, me, dest);
    setCat(c);
    if (!center) {
      setState('error');
      setErr('Turn on live location or plan a trip first.');
      return;
    }
    setState('loading');
    try {
      const { places } = await api.places(center.lat, center.lon, c.id, 1000);
      const sorted = places
        .map((p) => ({ ...p, d: dist(center.lat, center.lon, p.lat, p.lon) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 40);
      setList(sorted);
      setState('done');
      const m = mapRef.current;
      m.setPins(
        'places',
        sorted.map((p, i) => ({
          lat: p.lat, lon: p.lon, label: c.l, cls: 'place',
          popup: { title: p.name, text: [p.kind, p.opening].filter(Boolean).join(' · ') },
          onClick: () => choose(p, i),
        }))
      );
      if (sorted.length) m.fit(sorted.slice(0, 15).map((p) => [p.lon, p.lat]).concat([[center.lon, center.lat]]), padding());
    } catch (e) {
      setState('error');
      setErr(e.message);
    }
  }

  function choose(p, i) {
    mapRef.current.highlightPin('places', i);
    onWalk(p);
  }

  useEffect(() => () => mapRef.current && mapRef.current.setPins('places', []), [mapRef]);

  return (
    <div>
      <div style={{ marginTop: 6 }}>
        <CenterSwitch me={me} dest={dest} value={where} onChange={(w) => { setWhere(w); if (cat) load(cat, w); }} />
      </div>
      <div className="chips" style={{ marginTop: 10 }}>
        {CATS.map((c) => (
          <button key={c.id} type="button" className={`chip${cat && cat.id === c.id ? ' on' : ''}`} onClick={() => load(c)}>
            {c.n}
          </button>
        ))}
      </div>
      {state === 'idle' && <div className="empty">Pick a category to see places within about 1 km.</div>}
      {state === 'loading' && <div className="empty"><span className="spin" /> Searching…</div>}
      {state === 'error' && <p className="err">{err}</p>}
      {state === 'done' && !list.length && <div className="empty">Nothing found within 1 km.</div>}
      {state === 'done' &&
        list.map((p, i) => (
          <div className="pl" key={p.id} onClick={() => choose(p, i)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && choose(p, i)}>
            <b>{p.name}</b>
            <span className="d">{fmtDist(p.d)}</span>
            <span className="k">
              {p.kind}
              {p.opening ? ` · ${p.opening}` : ''}
            </span>
            <span className="k" style={{ textAlign: 'right' }}>{Math.max(1, Math.round((p.d * 1.3) / 80))} min walk</span>
          </div>
        ))}
      <p className="foot">Places and opening hours come from OpenStreetMap. Check them before you go.</p>
    </div>
  );
}

export function DeparturesView({ me, dest, active }) {
  const [where, setWhere] = useState(me ? 'me' : 'dest');
  const [stops, setStops] = useState([]);
  const [stop, setStop] = useState(null);
  const [deps, setDeps] = useState([]);
  const [state, setState] = useState('idle');
  const [err, setErr] = useState('');
  const loadedFor = useRef(null);

  const center = pickCenter(where, me, dest);

  useEffect(() => {
    if (!active || !center) return;
    if (loadedFor.current && dist(loadedFor.current.lat, loadedFor.current.lon, center.lat, center.lon) < 250) return;
    loadedFor.current = { lat: center.lat, lon: center.lon };
    (async () => {
      setState('loading');
      try {
        const all = await api.nearbyStops(center.lat, center.lon);
        // one entry per stop name, holding the ids of all its platforms
        const groups = new Map();
        all
          .map((s) => ({ ...s, d: dist(center.lat, center.lon, s.lat, s.lon) }))
          .sort((a, b) => a.d - b.d)
          .forEach((s) => {
            const id = s.stopId || s.id;
            if (!id) return;
            const g = groups.get(s.name);
            if (g) {
              if (g.ids.length < 4) g.ids.push(id);
            } else groups.set(s.name, { name: s.name, d: s.d, ids: [id] });
          });
        const near = [...groups.values()].slice(0, 6);
        setStops(near);
        if (near.length) setStop(near[0]);
        else setState('none');
      } catch (e) {
        setState('error');
        setErr(e.message);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, center && center.lat, center && center.lon, where]);

  useEffect(() => {
    if (!stop || !active) return;
    let alive = true;
    setDeps([]);
    setState('loading');
    const load = async () => {
      try {
        const lists = await Promise.allSettled(stop.ids.map((id) => api.departures(id)));
        if (!alive) return;
        const ok = lists.filter((x) => x.status === 'fulfilled');
        if (!ok.length) throw lists[0].reason || new Error('No answer');
        const seen = new Set();
        const merged = ok
          .flatMap((x) => x.value)
          .filter((s) => s.place && (s.place.departure || s.place.scheduledDeparture))
          .filter((s) => {
            const k = (s.tripId || '') + '|' + (s.place.scheduledDeparture || '');
            if (seen.has(k)) return false;
            seen.add(k);
            return true;
          })
          .sort((a, b) => new Date(a.place.departure || a.place.scheduledDeparture) - new Date(b.place.departure || b.place.scheduledDeparture))
          .filter((s) => new Date(s.place.departure || s.place.scheduledDeparture) > Date.now() - 60000)
          .slice(0, 30);
        setDeps(merged);
        setState('done');
      } catch (e) {
        if (!alive) return;
        setState('error');
        setErr(e.message);
      }
    };
    load();
    const t = setInterval(load, 60000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [stop, active]);

  return (
    <div>
      <div style={{ marginTop: 6 }}>
        <CenterSwitch me={me} dest={dest} value={where} onChange={(w) => { loadedFor.current = null; setStop(null); setWhere(w); }} />
      </div>
      {!center && <div className="empty">Turn on live location or plan a trip to see departures.</div>}
      <div className="chips" style={{ marginTop: 10 }}>
        {stops.map((s) => (
          <button key={s.name} type="button" className={`chip${stop && stop.name === s.name ? ' on' : ''}`} onClick={() => setStop(s)}>
            {s.name} · {fmtDist(s.d)}
          </button>
        ))}
      </div>
      {state === 'loading' && <div className="empty"><span className="spin" /> Loading live departures…</div>}
      {state === 'none' && <div className="empty">No stops found nearby.</div>}
      {state === 'error' && <p className="err">Couldn&apos;t load departures: {err}</p>}
      {state === 'done' && !deps.length && <div className="empty">No departures soon.</div>}
      {state === 'done' &&
        deps.map((s, i) => {
          const p = s.place;
          const rt = new Date(p.departure || p.scheduledDeparture);
          const sc = p.scheduledDeparture ? new Date(p.scheduledDeparture) : rt;
          const del = Math.round((rt - sc) / 60000);
          const canc = s.cancelled || p.cancelled;
          const no = trainNumber(s);
          return (
            <div className="dep" key={(s.tripId || '') + i}>
              <span className="t">
                {canc ? <span className="late">Cancelled</span> : hm(rt)}
                {!canc && s.realTime && <s className={del > 0 ? 'late' : 'ok'}>{del > 0 ? `+${del} min` : 'on time'}</s>}
              </span>
              <Badge o={s} />
              <span className="dir">{s.headsign || ''}</span>
              <span className="tr">{p.track ? `Pl. ${p.track}` : ''}</span>
              <span className="meta">
                {modeName(s.mode)}
                {no ? ` · ${no}` : ''}
                {s.agencyName ? ` · ${s.agencyName}` : ''} · in {Math.max(0, Math.round((rt - Date.now()) / 60000))} min
              </span>
            </div>
          );
        })}
      <p className="foot">Updates every minute while this tab is open.</p>
    </div>
  );
}

export function MeView({ me, heading, walked, tracking, onToggle, place }) {
  const [msg, setMsg] = useState('');
  if (!me) {
    return (
      <div>
        <div className="card">
          <b>{tracking ? 'Waiting for GPS…' : 'Live location is off'}</b>
          <div className="small mute">Your position, speed and a timestamp show up here once GPS has a fix.</div>
        </div>
        <button type="button" className="btn pri" onClick={onToggle}>{tracking ? 'Stop tracking' : 'Start live tracking'}</button>
      </div>
    );
  }
  const cells = [
    ['Last update', `${me.ts.toLocaleDateString()} ${hms(me.ts)}`, true],
    ['Address', place || '…', true],
    ['Latitude', me.lat.toFixed(6)],
    ['Longitude', me.lon.toFixed(6)],
    ['Accuracy', `±${Math.round(me.acc)} m`],
    ['Altitude', me.alt != null ? `${Math.round(me.alt)} m` : '–'],
    ['Speed', me.spd != null && me.spd >= 0 ? `${(me.spd * 3.6).toFixed(1)} km/h` : '–'],
    ['Heading', heading != null ? `${Math.round(heading)}°` : '–'],
    ['Walked today', fmtDist(walked)],
    ['Status', tracking ? 'Live' : 'Paused'],
  ];
  async function copy() {
    const t = `${me.lat.toFixed(6)}, ${me.lon.toFixed(6)} (${me.ts.toLocaleString()}, ±${Math.round(me.acc)} m)`;
    try {
      await navigator.clipboard.writeText(t);
      setMsg(`Copied: ${t}`);
    } catch (e) {
      setMsg(t);
    }
  }
  return (
    <div>
      <div className="loc">
        {cells.map(([k, v, wide]) => (
          <div key={k} className={wide ? 'wide' : ''}>
            <span>{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button type="button" className="btn" onClick={copy}>Copy coordinates</button>
        <button type="button" className="btn" onClick={onToggle}>{tracking ? 'Pause tracking' : 'Resume tracking'}</button>
        <a className="btn" href={`https://maps.apple.com/?ll=${me.lat},${me.lon}&q=My%20location`} target="_blank" rel="noopener noreferrer">Apple Maps</a>
        <a className="btn" href={`https://www.google.com/maps/search/?api=1&query=${me.lat},${me.lon}`} target="_blank" rel="noopener noreferrer">Google Maps</a>
      </div>
      {msg && <p className="small mute">{msg}</p>}
    </div>
  );
}

