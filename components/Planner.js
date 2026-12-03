'use client';

import { useEffect, useRef, useState } from 'react';
import PlaceInput from './PlaceInput';
import Icon from './Icon';
import { Badge, RoadCard, TransitCard } from './Results';
import * as api from '../lib/api';
import { WEATHER, addMin, dist, fmtDist, fmtDur, hm, modeColor, toDateStr, toLocalInput } from '../lib/geo';
import { buildDayPlan } from '../lib/plan';
import { isChristmasSeason } from '../lib/categories';

// Getting there: public transport, car, bike and walking routes, plus a day plan at the destination.
export default function Planner({ me, myPlace, preset, mapRef, padding, say, stopFollowing, active }) {
  const [view, setView] = useState('routes');
  const [from, setFrom] = useState({ name: 'My location', isMe: true });
  const [to, setTo] = useState(null);
  const [when, setWhen] = useState('');
  const [arriveBy, setArriveBy] = useState(false);
  const [until, setUntil] = useState('20:00');
  const [res, setRes] = useState(null);
  const [sel, setSel] = useState(null);
  const [trip, setTrip] = useState(null);
  const reqId = useRef({ plan: 0, trip: 0 });
  const lastPreset = useRef(null);

  useEffect(() => {
    setWhen(toLocalInput(new Date()));
  }, []);

  // a place or city chosen elsewhere in the app becomes the destination
  useEffect(() => {
    if (!preset || preset === lastPreset.current) return;
    lastPreset.current = preset;
    setTo({ name: preset.name, lat: preset.lat, lon: preset.lon });
    setRes(null);
    setSel(null);
    setTrip(null);
    setView('routes');
    if (preset.autoRun && me) setTimeout(() => runPlan({ name: preset.name, lat: preset.lat, lon: preset.lon }), 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset]);

  // clear this tab's drawings when leaving it
  useEffect(() => {
    if (active || !mapRef.current) return;
    mapRef.current.setPins('ends', []);
    mapRef.current.setPins('trip', []);
  }, [active, mapRef]);

  function resolve(p, label) {
    if (!p) throw new Error(`Choose ${label} from the suggestions`);
    if (p.isMe) {
      if (!me) throw new Error('Live location is not on yet. Start tracking (top of the screen) or type a start address.');
      return { name: myPlace || 'My location', lat: me.lat, lon: me.lon, isMe: true };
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

  async function runPlan(toOverride) {
    let a;
    let b;
    try {
      a = resolve(from, 'a start');
      b = resolve(toOverride || to, 'a destination');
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
    setView('routes');
    const map = mapRef.current;
    if (map) {
      map.setPins('trip', []);
      map.setPins('ends', [
        ...(a.isMe ? [] : [{ lat: a.lat, lon: a.lon, label: 'A', cls: 'origin', color: '#0f3b2e', title: a.name }]),
        { lat: b.lat, lon: b.lon, label: 'B', cls: 'dest', color: '#d63a32', title: b.name },
      ]);
    }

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
    else if (map) map.fit([[a.lon, a.lat], [b.lon, b.lat]], padding());
  }

  function choose(s) {
    setSel(s);
    setTrip(null);
    reqId.current.trip++;
    if (mapRef.current) mapRef.current.setPins('trip', []);
    drawOption(res, s);
  }

  const roadDepart = (r, rt) => (arriveBy ? new Date(r.t.getTime() - rt.duration * 1000) : r.t);
  function arrivalOf(r, s) {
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
    endBy.setHours(Number.isFinite(uh) ? uh : 20, Number.isFinite(um) ? um : 0, 0, 0);
    let note = '';
    if (endBy - arrival < 75 * 60000) {
      const latest = new Date(arrival);
      latest.setHours(23, 0, 0, 0);
      endBy = new Date(Math.min(addMin(arrival, 240).getTime(), Math.max(latest.getTime(), addMin(arrival, 60).getTime())));
      note = `You arrive at ${hm(arrival)}, after your "Explore until" time of ${until}, so this plan runs until about ${hm(endBy)}.`;
    }
    const my = ++reqId.current.trip;
    setTrip({ loading: true });
    setView('day');
    try {
      let s = [];
      let f = [];
      let x = [];
      let placesErr = '';
      const season = isChristmasSeason(arrival);
      const [all, xm] = await Promise.all([
        api.places(r.b.lat, r.b.lon, 'trip', 2500).then((v) => v.places).catch((e) => {
          placesErr = e.message;
          return [];
        }),
        season ? api.discover(r.b.lat, r.b.lon, 'xmas', 6000).then((v) => v.places).catch(() => []) : Promise.resolve([]),
      ]);
      f = all.filter((p) => p.group === 'food');
      s = all.filter((p) => p.group !== 'food');
      x = xm;
      if (my !== reqId.current.trip) return;
      const plan = buildDayPlan({ dest: r.b, arrival, endBy, sights: s, food: f, xmas: x });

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
      } else if (r[sel.kind]) {
        const rt = r[sel.kind];
        ret = { kind: sel.kind, duration: rt.duration, distance: rt.distance };
      }
      if (my !== reqId.current.trip) return;
      setTrip({ loading: false, r, sel, arrival, plan, ret, retErr, note, found: s.length, placesErr });

      let n = 0;
      const map = mapRef.current;
      map.setPins(
        'trip',
        plan.steps
          .filter((st) => st.type !== 'walk')
          .map((st) => ({
            lat: st.place.lat, lon: st.place.lon,
            label: st.type === 'visit' ? String(++n) : '',
            icon: st.type === 'meal' ? 'food' : st.type === 'xmas' ? 'star' : null,
            color: st.type === 'xmas' ? '#d63a32' : st.type === 'meal' ? '#c2410c' : '#f2b632',
            cls: 'trip',
            title: `${hm(st.start)} ${st.place.name}`,
          }))
      );
      const pts = plan.steps.filter((st) => st.place).map((st) => [st.place.lon, st.place.lat]);
      if (pts.length) {
        map.drawRoute([{ type: 'Feature', properties: { dashed: true, color: '#f2b632' }, geometry: { type: 'LineString', coordinates: [[r.b.lon, r.b.lat], ...pts] } }]);
        stopFollowing();
        map.fit([[r.b.lon, r.b.lat], ...pts], padding());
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
  }

  function swap() {
    const f = from;
    setFrom(to);
    setTo(f);
  }

  const r = res;
  return (
    <div>
      <div className="seg" style={{ marginTop: 4 }}>
        <button type="button" className={view === 'routes' ? 'on' : ''} onClick={() => setView('routes')}>Routes</button>
        <button type="button" className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>Day plan</button>
      </div>

      <div hidden={view !== 'routes'}>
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
          <button type="button" className="btn pri" style={{ flex: 1 }} onClick={() => runPlan()} disabled={r && r.loading}>
            {r && r.loading ? <><span className="spin" /> Finding routes…</> : <><Icon name="route" /> Find routes</>}
          </button>
        </div>

        {r && r.error && <p className="err">{r.error}</p>}

        {r && !r.error && !r.loading && (
          <div className="fadeIn">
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
              <div className="card cta">
                <b>Make a day plan in {r.b.name}</b>
                <div className="small mute">Uses your arrival time, real sights, restaurants{isChristmasSeason(r.t) ? ' and Christmas markets' : ''} nearby, and finds a way back.</div>
                <button type="button" className="btn gold" style={{ marginTop: 10, width: '100%' }} onClick={makeTrip}>
                  <Icon name="sparkle" /> Build day plan
                </button>
              </div>
            )}
            <div className="row">
              <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/dir/?api=1&origin=${r.a.lat},${r.a.lon}&destination=${r.b.lat},${r.b.lon}&travelmode=transit`}>Google Maps</a>
              <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://maps.apple.com/?saddr=${r.a.lat},${r.a.lon}&daddr=${r.b.lat},${r.b.lon}&dirflg=r`}>Apple Maps</a>
            </div>
          </div>
        )}
        <p className="foot">
          Timetables: <a href="https://transitous.org/sources/" target="_blank" rel="noopener noreferrer">Transitous and its data sources</a> · Roads and places: © OpenStreetMap contributors · Weather: Open-Meteo. Always confirm tickets and last connections with the operator.
        </p>
      </div>

      <div hidden={view !== 'day'}>
        {!trip && <div className="empty">Find routes first, pick one, then tap <b>Build day plan</b>.</div>}
        {trip && trip.loading && <div className="empty"><span className="spin" /> Finding sights, food and the way back…</div>}
        {trip && trip.error && <p className="err">{trip.error}</p>}
        {trip && trip.plan && <DayPlan trip={trip} onWalk={walkTo} mapRef={mapRef} onRetry={makeTrip} />}
      </div>
    </div>
  );
}

function DayPlan({ trip, onWalk, mapRef, onRetry }) {
  const { r, sel, arrival, plan, ret, retErr, note, found, placesErr } = trip;
  const out = sel.kind === 'transit' ? r.transit.itineraries[sel.i] : null;
  const depart = out ? new Date(out.startTime) : new Date(arrival.getTime() - r[sel.kind].duration * 1000);
  let n = 0;
  const retStart = ret && ret.kind === 'transit' ? new Date(ret.it.startTime) : plan.endAt;
  const retEnd = ret ? (ret.kind === 'transit' ? new Date(ret.it.endTime) : new Date(plan.endAt.getTime() + ret.duration * 1000)) : null;
  const visits = plan.steps.filter((s) => s.type === 'visit' || s.type === 'xmas').length;

  return (
    <div className="fadeIn">
      <h2 style={{ marginTop: 10 }}>{r.a.name} → {r.b.name}</h2>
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
          const label = s.type === 'meal' ? `${s.label}: ` : s.type === 'xmas' ? 'Christmas market: ' : '';
          return (
            <li key={i} className={s.type === 'xmas' ? 'xm' : ''}>
              <time>{hm(s.start)}</time>
              <div>
                <b>{s.type === 'visit' ? <span className="num">{++n}</span> : null}{label}{p.name}</b>
                <span className="small mute">
                  {p.kind}
                  {` · about ${Math.round((s.end - s.start) / 60000)} min`}
                  {p.famous && s.type === 'visit' ? ' · well-known' : ''}
                </span>
                {p.dates && <div className="small mute">Dates: {p.dates}</div>}
                {p.opening && <div className="small mute">Hours: {p.opening}</div>}
                <div className="row" style={{ marginTop: 6 }}>
                  <button type="button" className="btn sm" onClick={() => mapRef.current.flyTo(p.lon, p.lat, 17.5, true)}>Show</button>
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
      <p className="foot">Visit lengths are suggestions. Opening hours and market dates come from OpenStreetMap and may be out of date, so check before you go.</p>
    </div>
  );
}
