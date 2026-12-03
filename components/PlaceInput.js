'use client';

import { useEffect, useRef, useState } from 'react';
import { searchPlaces } from '../lib/api';

// Text box with place suggestions. value: {name, lat, lon, isMe?} | null
export default function PlaceInput({ id, label, value, onChange, near, allowMe, placeholder, big }) {
  const [text, setText] = useState(value ? value.name : '');
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [searched, setSearched] = useState(false);
  const timer = useRef(null);
  const reqId = useRef(0);
  const typing = useRef(false);

  // show the chosen place; keep what the user is typing while nothing is chosen
  useEffect(() => {
    if (value) setText(value.name);
    else if (!typing.current) setText('');
  }, [value]);

  function onInput(e) {
    const q = e.target.value;
    typing.current = true;
    setText(q);
    setErr('');
    setSearched(false);
    // the old choice no longer matches what is typed
    if (value) onChange(null);
    clearTimeout(timer.current);
    if (q.trim().length < 2) {
      setItems([]);
      setOpen(!!allowMe);
      return;
    }
    timer.current = setTimeout(async () => {
      const my = ++reqId.current;
      setBusy(true);
      try {
        const { results } = await searchPlaces(q.trim(), near);
        if (my !== reqId.current) return;
        setItems(results);
        setSearched(true);
        setOpen(true);
      } catch (e2) {
        if (my === reqId.current) setErr(e2.message);
      } finally {
        if (my === reqId.current) setBusy(false);
      }
    }, 300);
  }

  function pick(p) {
    typing.current = false;
    onChange(p);
    setText(p.name);
    setOpen(false);
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && items.length && !value) {
      e.preventDefault();
      pick(items[0]);
    } else if (e.key === 'Escape') setOpen(false);
  }

  return (
    <div className={`pi${big ? ' big' : ''}`}>
      <label className="f" htmlFor={id}>{label}</label>
      <div className="piRow">
        <input
          id={id}
          type="text"
          value={text}
          placeholder={placeholder}
          autoComplete="off"
          onChange={onInput}
          onKeyDown={onKeyDown}
          onFocus={(e) => {
            e.target.select();
            if (allowMe || items.length) setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 200)}
          aria-autocomplete="list"
        />
        {busy && <span className="spin piSpin" aria-hidden="true" />}
      </div>
      {err && <div className="small err">{err}</div>}
      {!err && !busy && searched && !items.length && !value && text.trim().length >= 2 && (
        <div className="small mute">No places found. Try a city, station or full address.</div>
      )}
      {!value && !busy && text.trim().length >= 2 && items.length > 0 && !open && (
        <div className="small err">Pick one of the suggestions.</div>
      )}
      {open && (allowMe || items.length > 0) && (
        <div className="sugg" role="listbox">
          {allowMe && (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick({ name: 'My location', isMe: true })}>
              <b>My location</b>
              <span className="small mute">Use live GPS</span>
            </button>
          )}
          {items.map((p, i) => (
            <button key={i} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(p)}>
              <b>{p.name}</b>
              <span className="small mute">{[p.kind, p.detail].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
