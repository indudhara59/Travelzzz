'use client';

import PlaceInput from './PlaceInput';
import Icon from './Icon';
import { CATEGORIES, IDEAS, isChristmasSeason } from '../lib/categories';

export default function Home({ me, onPick, onNearMe, recent, onClearRecent, tracking, onStartTracking }) {
  const season = isChristmasSeason();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  return (
    <div className="home fadeIn">
      <p className="kicker">{greet}</p>
      <h1 className="bigTitle">Where to next?</h1>
      <PlaceInput
        id="where"
        label="Search a city, town or place"
        value={null}
        onChange={(p) => p && !p.isMe && onPick(p)}
        near={me}
        placeholder="Try Bochum, Cologne, Vienna…"
        big
      />

      <div className="quick">
        <button type="button" className="qbtn" onClick={() => (me ? onNearMe(null) : onStartTracking())}>
          <Icon name="locate" size={22} />
          <span>
            <b>Explore near me</b>
            <em>{me ? 'Sights, food & more around you' : tracking ? 'Finding your location…' : 'Turn on location'}</em>
          </span>
        </button>
        {season && (
          <button type="button" className="qbtn xmas" onClick={() => (me ? onNearMe('xmas') : onStartTracking())}>
            <Icon name="star" size={22} />
            <span>
              <b>Christmas markets near me</b>
              <em>Dates, opening hours & directions</em>
            </span>
          </button>
        )}
        <button type="button" className="qbtn" onClick={() => (me ? onNearMe('events') : onStartTracking())}>
          <Icon name="ticket" size={22} />
          <span>
            <b>What&apos;s on near me</b>
            <em>Events, theatre & concerts</em>
          </span>
        </button>
      </div>

      {recent.length > 0 && (
        <section className="sec">
          <div className="secHead">
            <h2>Recent</h2>
            <button type="button" className="link" onClick={onClearRecent}>Clear</button>
          </div>
          <div className="chips">
            {recent.map((r) => (
              <button key={r.name + r.lat} type="button" className="chip" onClick={() => onPick(r)}>
                <Icon name="clock" size={14} /> {r.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="sec">
        <div className="secHead">
          <h2>{season ? 'Famous Christmas markets & city breaks' : 'Ideas for your next trip'}</h2>
        </div>
        <div className="ideas">
          {IDEAS.map((d, i) => (
            <button key={d.name} type="button" className="idea" style={{ '--i': i }} onClick={() => onPick({ ...d })}>
              <span className="ideaName">{d.name}</span>
              <span className="ideaTag">{d.tag}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="sec">
        <div className="secHead"><h2>What you can find</h2></div>
        <div className="catGrid">
          {CATEGORIES.map((c) => (
            <div key={c.id} className="catTile static" style={{ '--c': c.color }}>
              <Icon name={c.icon} size={22} />
              <span>{c.n}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
