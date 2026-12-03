'use client';

import { fmtDist, fmtDur, hm, lineColors, lineLabel, modeName, trainNumber } from '../lib/geo';

export function Badge({ o }) {
  const { bg, fg } = lineColors(o);
  return (
    <span className="badge" style={{ background: bg, color: fg }}>
      {lineLabel(o)}
    </span>
  );
}

function delayMin(actual, scheduled) {
  if (!actual || !scheduled) return 0;
  return Math.round((new Date(actual) - new Date(scheduled)) / 60000);
}

export function LegList({ legs }) {
  return (
    <div className="legs">
      {legs.map((l, i) => {
        const s = new Date(l.startTime);
        const e = new Date(l.endTime);
        if (l.mode === 'WALK') {
          return (
            <div className="leg" key={i}>
              <span className="lt">{hm(s)}</span>
              <div>
                <b>Walk</b> {fmtDur(l.duration)}
                {l.distance ? ` · ${fmtDist(l.distance)}` : ''}
                <div className="ln">to {l.to.name}</div>
              </div>
            </div>
          );
        }
        const del = delayMin(l.startTime, l.scheduledStartTime);
        const stops = (l.intermediateStops || []).length;
        const no = trainNumber(l);
        return (
          <div className="leg" key={i}>
            <span className="lt">
              {hm(s)}
              {del > 0 && <span className="small err d">+{del}</span>}
            </span>
            <div>
              <div className="row tight">
                <Badge o={l} /> <b>{modeName(l.mode)}</b> {no && <span className="small mute">{no}</span>}
              </div>
              <div className="ln">
                towards {l.headsign || l.to.name}
                {l.agencyName ? ` · ${l.agencyName}` : ''}
              </div>
              <div>
                {l.from.name}
                {l.from.track ? <b>{` · platform ${l.from.track}`}</b> : null}
              </div>
              <div className="ln">
                {fmtDur(l.duration)}
                {stops ? ` · ${stops} stops` : ''} · arrives {hm(e)}
                {l.to.track ? ` · platform ${l.to.track}` : ''}
                {l.realTime ? ' · live' : ''}
              </div>
              <div>{l.to.name}</div>
              {l.cancelled && <div className="err">Cancelled</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function TransitCard({ it, selected, onSelect }) {
  const st = new Date(it.startTime);
  const en = new Date(it.endTime);
  const tl = it.legs.filter((l) => l.mode !== 'WALK');
  const first = tl[0];
  const changes = it.transfers ?? Math.max(0, tl.length - 1);
  const del = first ? delayMin(first.startTime, first.scheduledStartTime) : 0;
  const cancelled = it.legs.some((l) => l.cancelled);
  return (
    <div className={`opt${selected ? ' sel' : ''}`} onClick={onSelect} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onSelect()}>
      <div className="optTop">
        <span className="tt">
          {hm(st)} → {hm(en)}
        </span>
        <span className="nowrap">
          <b>{fmtDur(it.duration)}</b> · {changes} change{changes === 1 ? '' : 's'}
        </span>
      </div>
      <div className="lines">
        {tl.map((l, i) => (
          <span key={i} className="row tight">
            {i > 0 && <span className="mute">›</span>}
            <Badge o={l} />
          </span>
        ))}
        {del > 0 && <span className="small err">+{del} min</span>}
        {cancelled && <span className="small err">Cancellation</span>}
      </div>
      {first && (
        <div className="small mute" style={{ marginTop: 4 }}>
          From {first.from.name}
          {first.from.track ? ` · platform ${first.from.track}` : ''} at {hm(new Date(first.startTime))}
          {trainNumber(first) ? ` · ${trainNumber(first)}` : ''}
        </div>
      )}
      {selected && <LegList legs={it.legs} />}
    </div>
  );
}

const ROAD_NAME = { car: 'Drive', foot: 'Walk', bike: 'Cycle' };

export function RoadCard({ mode, route, depart, selected, onSelect }) {
  const arr = new Date(depart.getTime() + route.duration * 1000);
  return (
    <div className={`opt road${selected ? ' sel' : ''}`} onClick={onSelect} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && onSelect()}>
      <div className="optTop">
        <span className="tt">{ROAD_NAME[mode]}</span>
        <span className="nowrap">
          <b>{fmtDur(route.duration)}</b> · {fmtDist(route.distance)}
        </span>
      </div>
      <div className="small mute">
        Leave {hm(depart)}, arrive about {hm(arr)}
        {mode === 'car' ? ' without traffic' : ''}
      </div>
    </div>
  );
}
