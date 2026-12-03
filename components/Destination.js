'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Icon, { weatherIcon } from './Icon';
import * as api from '../lib/api';
import { CATEGORIES, CAT, isChristmasSeason } from '../lib/categories';
import { WEATHER, dist, fmtDist } from '../lib/geo';

const LOCAL_LANG = { DE: 'de', AT: 'de', CH: 'de', LI: 'de', FR: 'fr', BE: 'fr', LU: 'fr', ES: 'es', IT: 'it', NL: 'nl' };
const DAY = new Intl.DateTimeFormat(undefined, { weekday: 'short' });

function sameSpot(a, b) {
  return dist(a.lat, a.lon, b.lat, b.lon) < 150 && a.name.toLowerCase().slice(0, 6) === b.name.toLowerCase().slice(0, 6);
}

function eventWhen(e) {
  if (!e.date) return 'Date to be announced';
  const d = new Date(`${e.date}T${e.time || '12:00'}`);
  const day = d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  return e.time ? `${day} · ${e.time}` : day;
}

export function Thumb({ item, size = 'md' }) {
  const c = CAT[item.cat] || CAT.sights;
  const [broken, setBroken] = useState(false);
  if (item.image && !broken) {
    return (
      <span className={`thumb ${size}`}>
        <img src={item.image} alt="" loading="lazy" onError={() => setBroken(true)} />
      </span>
    );
  }
  return (
    <span className={`thumb ${size} tile`} style={{ '--c': c.color }}>
      <Icon name={c.icon} size={size === 'lg' ? 40 : 22} />
    </span>
  );
}

function PlaceCard({ item, onOpen, saved, onSave, from }) {
  const d = from ? dist(from.lat, from.lon, item.lat, item.lon) : item.d;
  return (
    <div className="pcard" role="button" tabIndex={0} onClick={() => onOpen(item)} onKeyDown={(e) => e.key === 'Enter' && onOpen(item)}>
      <Thumb item={item} />
      <div className="pbody2">
        <b className="pname">{item.name}</b>
        <span className="pkind">{item.cat === 'events' ? eventWhen(item) : item.kind}</span>
        <span className="pmeta">
          {item.cat === 'events' && item.venue ? item.venue : null}
          {item.cat === 'xmas' && item.dates ? item.dates : null}
          {item.cat !== 'events' && item.cat !== 'xmas' && item.opening ? item.opening : null}
        </span>
      </div>
      <div className="pside">
        {d != null && Number.isFinite(d) && <span className="pdist">{fmtDist(d)}</span>}
        <button
          type="button"
          className={`heart${saved ? ' on' : ''}`}
          aria-label={saved ? 'Remove from saved' : 'Save'}
          onClick={(e) => {
            e.stopPropagation();
            onSave(item);
          }}
        >
          <Icon name="heart" size={18} />
        </button>
      </div>
    </div>
  );
}

function Carousel({ items, onOpen }) {
  return (
    <div className="carousel">
      {items.map((it) => (
        <button type="button" key={it.id} className="ccard" onClick={() => onOpen(it)}>
          <Thumb item={it} size="lg" />
          <span className="ccap">
            <b>{it.name}</b>
            <span>{it.cat === 'events' ? eventWhen(it) : it.cat === 'xmas' ? it.dates || 'Christmas market' : it.kind}</span>
          </span>
        </button>
      ))}
    </div>
  );
}

export default function Destination({ dest, me, mapRef, padding, isSaved, onSave, onGetThere, onBack, onCategory }) {
  const [city, setCity] = useState({ state: 'loading' });
  const [wx, setWx] = useState(null);
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState({});
  const [sel, setSel] = useState(null);
  const gen = useRef(0);
  const season = isChristmasSeason();
  const from = me && dist(me.lat, me.lon, dest.lat, dest.lon) < 30000 ? me : dest;
  const fromLabel = from === me ? 'from you' : 'from the centre';

  const lang = LOCAL_LANG[(dest.cc || '').toUpperCase()] || null;

  /* ---------- loading ---------- */
  function setCat(cat, v) {
    setData((d) => ({ ...d, [cat]: { ...(d[cat] || {}), ...v } }));
  }

  async function loadCat(cat, my) {
    setCat(cat, { state: 'loading', error: '' });
    try {
      let items = [];
      let extra = {};
      if (cat === 'events') {
        const r = await api.events(dest.lat, dest.lon, 25);
        items = r.events;
        extra = { configured: r.configured };
        if (r.error) extra.error = r.error;
      } else if (cat === 'sights') {
        const [w, wl, o] = await Promise.all([
          api.wikiNearby(dest.lat, dest.lon, 6000, 'en').then((x) => x.places).catch(() => []),
          lang ? api.wikiNearby(dest.lat, dest.lon, 6000, lang).then((x) => x.places).catch(() => []) : Promise.resolve([]),
          api.discover(dest.lat, dest.lon, 'sights').then((x) => x.places).catch(() => []),
        ]);
        const merged = [];
        [...w, ...wl].forEach((p) => {
          if (!merged.some((m) => sameSpot(m, p))) merged.push(p);
        });
        o.forEach((p) => {
          if (!merged.some((m) => sameSpot(m, p) || dist(m.lat, m.lon, p.lat, p.lon) < 40)) merged.push(p);
        });
        items = merged.sort((a, b) => Boolean(b.image) - Boolean(a.image) || a.d - b.d).slice(0, 80);
        if (!items.length && !w.length && !o.length) throw new Error('No sights could be loaded right now');
      } else {
        const r = await api.discover(dest.lat, dest.lon, cat);
        items = r.places;
      }
      if (my !== gen.current) return;
      setCat(cat, { state: 'done', items, ...extra });
    } catch (e) {
      if (my !== gen.current) return;
      setCat(cat, { state: 'error', error: e.message, items: [] });
    }
  }

  useEffect(() => {
    const my = ++gen.current;
    setCity({ state: 'loading' });
    setWx(null);
    setData({});
    setSel(null);
    setTab('overview');
    if (mapRef.current) {
      mapRef.current.setPins('discover', []);
      mapRef.current.drawRoute([]);
      mapRef.current.cinematic(dest.lon, dest.lat, { zoom: dest.zoom || 14.6 });
    }
    api
      .wikiCity(dest.name, dest.lat, dest.lon, 'en')
      .then((r) => my === gen.current && setCity({ state: 'done', data: r.city }))
      .catch(() => my === gen.current && setCity({ state: 'done', data: null }));
    api
      .forecast(dest.lat, dest.lon, 7)
      .then((r) => my === gen.current && setWx(r))
      .catch(() => {});
    loadCat('sights', my);
    loadCat('events', my);
    if (season) loadCat('xmas', my);
    // opened from "Christmas markets near me" and similar shortcuts
    const start = dest.startTab;
    if (start && start !== 'overview') {
      setTab(start);
      if (onCategory) onCategory(start);
      if (!['sights', 'events'].includes(start) && !(season && start === 'xmas')) loadCat(start, my);
    } else if (onCategory) onCategory('overview');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dest.lat, dest.lon, dest.name]);

  /* ---------- map pins follow the open tab ---------- */
  const shown = useMemo(() => {
    if (tab === 'overview') {
      const s = (data.sights && data.sights.items) || [];
      const x = (data.xmas && data.xmas.items) || [];
      return [...x.slice(0, 12), ...s.slice(0, 20)];
    }
    const d = data[tab];
    return (d && d.items) || [];
  }, [tab, data]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const pts = shown.filter((p) => p.lat != null && p.lon != null).slice(0, 60);
    map.setPins(
      'discover',
      pts.map((p) => {
        const c = CAT[p.cat] || CAT.sights;
        return { lat: p.lat, lon: p.lon, icon: c.icon, color: c.color, title: p.name, onClick: () => open(p) };
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  useEffect(() => () => mapRef.current && mapRef.current.setPins('discover', []), [mapRef]);

  function openTab(id) {
    setSel(null);
    setTab(id);
    if (onCategory) onCategory(id);
    if (id !== 'overview' && (!data[id] || data[id].state === 'error')) loadCat(id, gen.current);
    const d = data[id];
    if (d && d.items && d.items.length && mapRef.current) {
      mapRef.current.fit(d.items.filter((p) => p.lat != null).slice(0, 25).map((p) => [p.lon, p.lat]), padding(), 16);
    }
  }

  // when a category finishes loading while open, frame its results
  const lastFramed = useRef('');
  useEffect(() => {
    if (tab === 'overview') return;
    const d = data[tab];
    if (!d || d.state !== 'done' || !d.items.length) return;
    const key = `${dest.name}|${tab}`;
    if (lastFramed.current === key) return;
    lastFramed.current = key;
    mapRef.current && mapRef.current.fit(d.items.filter((p) => p.lat != null).slice(0, 25).map((p) => [p.lon, p.lat]), padding(), 16);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, tab]);

  function open(p) {
    setSel(p);
    if (p.lat != null && mapRef.current) mapRef.current.cinematic(p.lon, p.lat, { zoom: 17.2 });
    const scroller = document.querySelector('.pbody');
    if (scroller) scroller.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const cityInfo = city.data;
  const tabs = [
    ['overview', 'Overview', 'globe'],
    ...(season ? [['xmas', 'Christmas markets', 'star']] : []),
    ['events', 'Events', 'ticket'],
    ...CATEGORIES.filter((c) => c.id !== 'xmas' && c.id !== 'events').map((c) => [c.id, c.short, c.icon]),
    ...(!season ? [['xmas', 'Christmas', 'star']] : []),
  ];

  /* ---------- detail view ---------- */
  if (sel) {
    return (
      <PlaceDetail
        p={sel}
        from={from}
        fromLabel={fromLabel}
        saved={isSaved(sel)}
        onSave={() => onSave({ ...sel, destName: dest.name })}
        onBack={() => setSel(null)}
        onGetThere={() => onGetThere(sel)}
      />
    );
  }

  return (
    <div className="dest fadeIn">
      <div className="hero2" style={cityInfo && cityInfo.image ? { '--img': `url("${cityInfo.image.replace(/"/g, '%22')}")` } : undefined}>
        <div className="heroTop">
          <button type="button" className="iconbtn" onClick={onBack} aria-label="Back to search">
            <Icon name="back" />
          </button>
          <button
            type="button"
            className={`iconbtn${isSaved({ id: `city-${dest.name}` }) ? ' on' : ''}`}
            aria-label="Save this destination"
            onClick={() => onSave({ id: `city-${dest.name}`, name: dest.name, kind: dest.label || 'Destination', lat: dest.lat, lon: dest.lon, cat: 'city', image: cityInfo && cityInfo.image, cc: dest.cc })}
          >
            <Icon name="heart" />
          </button>
        </div>
        <div className="heroText">
          <h1>{dest.name}</h1>
          <span>{(cityInfo && cityInfo.description) || dest.label || ''}</span>
        </div>
      </div>

      {wx && wx.days && wx.days.length > 0 && (
        <div className="wxStrip" aria-label="7-day weather">
          {wx.days.map((d, i) => (
            <div key={d.date} className="wxDay" title={WEATHER[d.code] || ''}>
              <span className="small">{i === 0 ? 'Today' : DAY.format(new Date(`${d.date}T12:00`))}</span>
              <Icon name={weatherIcon(d.code)} size={20} />
              <b>{Math.round(d.max)}°</b>
              <span className="small mute">{Math.round(d.min)}°</span>
            </div>
          ))}
        </div>
      )}

      <div className="row" style={{ margin: '10px 0 4px' }}>
        <button type="button" className="btn pri" style={{ flex: 1 }} onClick={() => onGetThere({ name: dest.name, lat: dest.lat, lon: dest.lon })}>
          <Icon name="route" /> Get there
        </button>
        <button type="button" className="btn" onClick={() => mapRef.current && mapRef.current.cinematic(dest.lon, dest.lat, { zoom: 15.5 })}>
          <Icon name="sparkle" /> Fly over
        </button>
      </div>

      <nav className="cats" aria-label="Categories">
        {tabs.map(([id, n, icon]) => {
          const d = data[id];
          const count = d && d.state === 'done' && d.items ? d.items.length : null;
          return (
            <button key={id} type="button" className={`cat${tab === id ? ' on' : ''}`} onClick={() => openTab(id)} style={{ '--c': (CAT[id] && CAT[id].color) || '#0f3b2e' }}>
              <Icon name={icon} size={16} />
              {n}
              {count != null && id !== 'overview' && <em>{count}</em>}
            </button>
          );
        })}
      </nav>

      {tab === 'overview' && (
        <Overview dest={dest} city={city} data={data} season={season} onOpen={open} openTab={openTab} />
      )}

      {tab !== 'overview' && (
        <CategoryList
          cat={tab}
          d={data[tab]}
          dest={dest}
          from={from}
          fromLabel={fromLabel}
          onOpen={open}
          isSaved={isSaved}
          onSave={(it) => onSave({ ...it, destName: dest.name })}
          onRetry={() => loadCat(tab, gen.current)}
          openTab={openTab}
        />
      )}
    </div>
  );
}

function Section({ title, action, onAction, children }) {
  return (
    <section className="sec">
      <div className="secHead">
        <h2>{title}</h2>
        {action && (
          <button type="button" className="link" onClick={onAction}>
            {action}
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

function Overview({ dest, city, data, season, onOpen, openTab }) {
  const c = city.data;
  const sights = (data.sights && data.sights.items) || [];
  const xmas = (data.xmas && data.xmas.items) || [];
  const ev = (data.events && data.events.items) || [];
  const loading = (k) => !data[k] || data[k].state === 'loading';
  return (
    <div>
      {city.state === 'loading' && <div className="skel" style={{ height: 70 }} />}
      {c && c.extract && (
        <p className="about">
          {c.extract.length > 420 ? c.extract.slice(0, c.extract.lastIndexOf('.', 420) + 1 || 420) : c.extract}{' '}
          {c.url && (
            <a href={c.url} target="_blank" rel="noopener noreferrer">
              Wikipedia
            </a>
          )}
        </p>
      )}

      {season && (
        <Section title="Christmas markets" action={xmas.length ? 'See all' : null} onAction={() => openTab('xmas')}>
          {loading('xmas') && <div className="skel row3" />}
          {!loading('xmas') && xmas.length > 0 && <Carousel items={xmas.slice(0, 10)} onOpen={onOpen} />}
          {!loading('xmas') && !xmas.length && (
            <p className="small mute">
              No Christmas market is mapped near {dest.name} in OpenStreetMap.{' '}
              <a href={`https://www.google.com/search?q=${encodeURIComponent(`Weihnachtsmarkt ${dest.name} ${new Date().getFullYear()}`)}`} target="_blank" rel="noopener noreferrer">
                Search the web
              </a>
            </p>
          )}
        </Section>
      )}

      <Section title="Top sights" action={sights.length ? 'See all' : null} onAction={() => openTab('sights')}>
        {loading('sights') && <div className="skel row3" />}
        {!loading('sights') && sights.length > 0 && <Carousel items={sights.slice(0, 12)} onOpen={onOpen} />}
        {!loading('sights') && !sights.length && <p className="small mute">{(data.sights && data.sights.error) || 'No sights found nearby.'}</p>}
      </Section>

      <Section title="Upcoming events" action={ev.length ? 'See all' : null} onAction={() => openTab('events')}>
        {loading('events') && <div className="skel row3" />}
        {!loading('events') && ev.length > 0 && <Carousel items={ev.slice(0, 10)} onOpen={onOpen} />}
        {!loading('events') && !ev.length && <EventsFallback dest={dest} d={data.events} openTab={openTab} />}
      </Section>

      <Section title="Explore">
        <div className="catGrid">
          {CATEGORIES.filter((x) => !['sights', 'events'].includes(x.id)).map((x) => (
            <button key={x.id} type="button" className="catTile" style={{ '--c': x.color }} onClick={() => openTab(x.id)}>
              <Icon name={x.icon} size={24} />
              <span>{x.n}</span>
            </button>
          ))}
        </div>
      </Section>
    </div>
  );
}

function EventsFallback({ dest, d, openTab }) {
  const notSet = d && d.configured === false;
  return (
    <div className="card small">
      {notSet ? (
        <>
          <b>Live event listings are not switched on yet.</b>
          <div className="mute" style={{ marginTop: 4 }}>
            Add a free Ticketmaster API key as <code>TICKETMASTER_API_KEY</code> in Vercel to show concerts, sports and shows here.
          </div>
        </>
      ) : (
        <span className="mute">{d && d.error ? `Events could not be loaded (${d.error}).` : `No ticketed events found around ${dest.name} right now.`}</span>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        <button type="button" className="btn sm" onClick={() => openTab('culture')}>
          <Icon name="mask" size={16} /> Theatres & venues
        </button>
        <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/search?q=${encodeURIComponent(`events ${dest.name} this week`)}`}>
          Search events
        </a>
      </div>
    </div>
  );
}

function CategoryList({ cat, d, dest, from, fromLabel, onOpen, isSaved, onSave, onRetry, openTab }) {
  const c = CAT[cat];
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(cat === 'events' ? 'date' : 'best');
  const items = (d && d.items) || [];
  const list = useMemo(() => {
    let l = items;
    if (q.trim()) {
      const s = q.trim().toLowerCase();
      l = l.filter((p) => (p.name + ' ' + (p.kind || '') + ' ' + (p.venue || '')).toLowerCase().includes(s));
    }
    if (sort === 'near') l = [...l].sort((a, b) => dist(from.lat, from.lon, a.lat ?? 0, a.lon ?? 0) - dist(from.lat, from.lon, b.lat ?? 0, b.lon ?? 0));
    if (sort === 'az') l = [...l].sort((a, b) => a.name.localeCompare(b.name));
    return l;
  }, [items, q, sort, from]);

  return (
    <div>
      <h2 style={{ marginTop: 14 }}>
        {c ? c.n : 'Places'} {cat !== 'events' ? `in and around ${dest.name}` : `near ${dest.name}`}
      </h2>
      {(!d || d.state === 'loading') && (
        <div>
          <div className="skel" />
          <div className="skel" />
          <div className="skel" />
          <p className="small mute">Searching… (map data can take up to 20 seconds)</p>
        </div>
      )}
      {d && d.state === 'error' && (
        <div className="card">
          <span className="err">Couldn&apos;t load this right now ({d.error}).</span>
          <div style={{ marginTop: 8 }}>
            <button type="button" className="btn sm" onClick={onRetry}>Try again</button>
          </div>
        </div>
      )}
      {d && d.state === 'done' && (
        <>
          {items.length > 6 && (
            <div className="row" style={{ marginBottom: 6 }}>
              <input type="text" placeholder={`Filter ${items.length} results`} value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: '1 1 160px' }} />
              <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ flex: '0 0 140px' }} aria-label="Sort">
                {cat === 'events' && <option value="date">By date</option>}
                {cat !== 'events' && <option value="best">Best first</option>}
                <option value="near">Nearest {fromLabel}</option>
                <option value="az">A–Z</option>
              </select>
            </div>
          )}
          {cat === 'events' && !items.length && <EventsFallback dest={dest} d={d} openTab={openTab} />}
          {cat === 'xmas' && !items.length && (
            <div className="card small">
              No Christmas market is mapped within 15 km of {dest.name} in OpenStreetMap. Many towns still have one.{' '}
              <a href={`https://www.google.com/search?q=${encodeURIComponent(`Weihnachtsmarkt ${dest.name} ${new Date().getFullYear()}`)}`} target="_blank" rel="noopener noreferrer">
                Search the web
              </a>
            </div>
          )}
          {cat !== 'events' && cat !== 'xmas' && !items.length && <div className="empty">Nothing found here.</div>}
          <div className="plist">
            {list.map((it) => (
              <PlaceCard key={it.id} item={it} onOpen={onOpen} saved={isSaved(it)} onSave={onSave} from={it.lat != null ? from : null} />
            ))}
          </div>
          {cat === 'xmas' && items.length > 0 && (
            <p className="foot">Market dates and hours come from OpenStreetMap volunteers and can be from earlier years. Check the official website before you go.</p>
          )}
          {cat === 'events' && items.length > 0 && <p className="foot">Event data from Ticketmaster.</p>}
          {cat !== 'events' && cat !== 'xmas' && <p className="foot">Places from OpenStreetMap{cat === 'sights' ? ' and Wikipedia' : ''}. Distances are {fromLabel}.</p>}
        </>
      )}
    </div>
  );
}

function PlaceDetail({ p, from, fromLabel, saved, onSave, onBack, onGetThere }) {
  const c = CAT[p.cat] || CAT.sights;
  const d = p.lat != null ? dist(from.lat, from.lon, p.lat, p.lon) : null;
  const mapsQ = p.lat != null ? `${p.lat},${p.lon}` : encodeURIComponent(p.name);
  return (
    <div className="detail fadeIn">
      <div className="dHero" style={{ '--c': c.color }}>
        {p.image ? <img src={p.image} alt="" /> : <Icon name={c.icon} size={56} />}
        <button type="button" className="iconbtn back" onClick={onBack} aria-label="Back">
          <Icon name="back" />
        </button>
      </div>
      <span className="dCat" style={{ '--c': c.color }}>
        <Icon name={c.icon} size={14} /> {c.n}
      </span>
      <h1 className="dTitle">{p.name}</h1>
      <div className="mute">{p.kind}</div>

      <div className="facts">
        {p.cat === 'events' && <div><Icon name="calendar" /> {eventWhen(p)}</div>}
        {p.cat === 'events' && p.venue && <div><Icon name="pin" /> {p.venue}{p.city ? `, ${p.city}` : ''}</div>}
        {p.dates && <div><Icon name="calendar" /> {p.dates}</div>}
        {p.opening && <div><Icon name="clock" /> {p.opening}</div>}
        {p.address && <div><Icon name="pin" /> {p.address}</div>}
        {d != null && <div><Icon name="walk" /> {fmtDist(d)} {fromLabel}{d < 4000 ? ` · about ${Math.max(1, Math.round((d * 1.3) / 80))} min walk` : ''}</div>}
        {p.price && <div><Icon name="ticket" /> {p.price.min === p.price.max ? '' : 'from '}{p.price.min} {p.price.currency}</div>}
        {p.phone && <div><Icon name="phone" /> <a href={`tel:${p.phone.replace(/\s/g, '')}`}>{p.phone}</a></div>}
        {p.stars && <div><Icon name="star" /> {p.stars} stars</div>}
      </div>

      {(p.extract || p.note) && <p className="about">{p.extract || p.note}</p>}

      <div className="row" style={{ marginTop: 12 }}>
        {p.lat != null && (
          <button type="button" className="btn pri" style={{ flex: '1 1 140px' }} onClick={onGetThere}>
            <Icon name="route" /> Get there
          </button>
        )}
        <button type="button" className={`btn${saved ? ' gold' : ''}`} style={{ flex: '1 1 110px' }} onClick={onSave}>
          <Icon name="heart" /> {saved ? 'Saved' : 'Save'}
        </button>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        {p.website && (
          <a className="btn sm" href={p.website} target="_blank" rel="noopener noreferrer">
            <Icon name="link" size={16} /> {p.cat === 'events' ? 'Tickets' : p.source === 'wikipedia' ? 'Wikipedia' : 'Website'}
          </a>
        )}
        <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${mapsQ}`}>Google Maps</a>
        <a className="btn sm" target="_blank" rel="noopener noreferrer" href={`https://maps.apple.com/?q=${encodeURIComponent(p.name)}${p.lat != null ? `&ll=${p.lat},${p.lon}` : ''}`}>Apple Maps</a>
      </div>
      {p.cat === 'xmas' && <p className="foot">Dates and hours come from OpenStreetMap and may be from an earlier year.</p>}
    </div>
  );
}
