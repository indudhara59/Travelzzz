'use client';

import Icon from './Icon';
import { Thumb } from './Destination';
import { CAT } from '../lib/categories';

export default function Saved({ items, onOpenCity, onShow, onGetThere, onRemove }) {
  if (!items.length) {
    return (
      <div className="empty fadeIn">
        <Icon name="heart" size={36} />
        <p>
          <b>Nothing saved yet</b>
          <br />
          Tap the heart on a city, sight, market or event to keep it here.
        </p>
      </div>
    );
  }
  const cities = items.filter((i) => i.cat === 'city');
  const places = items.filter((i) => i.cat !== 'city');
  return (
    <div className="fadeIn">
      {cities.length > 0 && (
        <>
          <h2>Destinations</h2>
          <div className="ideas">
            {cities.map((c, i) => (
              <div key={c.id} className="idea saved" style={{ '--i': i }}>
                <button type="button" className="ideaOpen" onClick={() => onOpenCity(c)}>
                  <span className="ideaName">{c.name}</span>
                  <span className="ideaTag">{c.kind}</span>
                </button>
                <button type="button" className="x" aria-label={`Remove ${c.name}`} onClick={() => onRemove(c)}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            ))}
          </div>
        </>
      )}
      {places.length > 0 && (
        <>
          <h2>Places & events</h2>
          <div className="plist">
            {places.map((p) => {
              const c = CAT[p.cat] || CAT.sights;
              return (
                <div key={p.id} className="pcard">
                  <Thumb item={p} />
                  <div className="pbody2">
                    <b className="pname">{p.name}</b>
                    <span className="pkind">{c.short}{p.destName ? ` · ${p.destName}` : ''}</span>
                    <span className="row" style={{ marginTop: 6 }}>
                      {p.lat != null && <button type="button" className="btn sm" onClick={() => onShow(p)}>Show</button>}
                      {p.lat != null && <button type="button" className="btn sm" onClick={() => onGetThere(p)}>Get there</button>}
                      {p.website && <a className="btn sm" href={p.website} target="_blank" rel="noopener noreferrer">{p.cat === 'events' ? 'Tickets' : 'Website'}</a>}
                    </span>
                  </div>
                  <button type="button" className="heart on" aria-label={`Remove ${p.name}`} onClick={() => onRemove(p)}>
                    <Icon name="heart" size={18} />
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
      <p className="foot">Saved on this device only.</p>
    </div>
  );
}
