'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { circlePolygon } from '../lib/geo';

const STYLE = 'https://tiles.openfreemap.org/styles/liberty';

const HERO_SVG = `<div class="cone"></div><div class="ring"></div><div class="shadow"></div>
<svg viewBox="0 0 52 70" aria-hidden="true"><g class="bodyG">
 <rect class="legL" x="18" y="46" width="6" height="18" rx="3" fill="#1f2a44"/>
 <rect class="legR" x="28" y="46" width="6" height="18" rx="3" fill="#1f2a44"/>
 <rect class="armL" x="10" y="30" width="6" height="16" rx="3" fill="#245a96"/>
 <rect class="armR" x="36" y="30" width="6" height="16" rx="3" fill="#245a96"/>
 <rect x="13" y="27" width="26" height="24" rx="10" fill="#2b6cb0"/>
 <rect x="14" y="27" width="24" height="6" rx="3" fill="#2f9e5c"/><rect x="30" y="31" width="5" height="10" rx="2" fill="#2f9e5c"/>
 <rect x="15" y="40" width="22" height="9" rx="3" fill="#7a4a24"/>
 <circle cx="26" cy="19" r="10" fill="#f1c7a1"/>
 <path d="M15 17 Q26 -2 37 17 Z" fill="#d63a32"/><rect x="14.5" y="14" width="23" height="5" rx="2.5" fill="#fff"/><circle cx="26" cy="1.5" r="4" fill="#fff"/>
 <circle cx="29" cy="21" r="1.5" fill="#13201b"/><circle cx="34" cy="21" r="1.5" fill="#13201b"/>
 <path d="M29 25 Q31.5 27 34 25" stroke="#13201b" stroke-width="1.2" fill="none" stroke-linecap="round"/>
 <circle cx="35" cy="23.5" r="1.8" fill="#f29a8a" opacity=".7"/>
</g></svg><div class="tag">You</div>`;

const empty = { type: 'FeatureCollection', features: [] };

const MapView = forwardRef(function MapView({ onUserMove, center }, ref) {
  const box = useRef(null);
  const st = useRef({ pitch: 58, map: null, lib: null, ready: false, hero: null, heroEl: null, heading: null, raf: 0, pins: {}, queue: [] });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const lib = (await import('maplibre-gl')).default;
      if (cancelled || !box.current) return;
      const s = st.current;
      s.lib = lib;
      const map = new lib.Map({
        container: box.current,
        style: STYLE,
        center: center || [10.45, 51.16],
        zoom: center ? 15.5 : 5,
        pitch: center ? 55 : 0,
        maxPitch: 75,
        attributionControl: false,
      });
      s.map = map;
      // keep controls and the map credits clear of the bottom sheet / side panel
      map.addControl(new lib.AttributionControl({ compact: true }), 'top-left');
      map.addControl(new lib.NavigationControl({ visualizePitch: true }), 'top-right');
      map.addControl(new lib.ScaleControl({ unit: 'metric' }), 'top-left');
      map.on('dragstart', () => onUserMove && onUserMove());
      map.on('rotate', () => updateCone());
      map.on('load', () => {
        try {
        if (!map.getLayer('building-3d') && map.getSource('openmaptiles')) {
          map.addLayer({
            id: 'building-3d',
            type: 'fill-extrusion',
            source: 'openmaptiles',
            'source-layer': 'building',
            minzoom: 14,
            paint: {
              'fill-extrusion-color': '#d8d0c2',
              'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 10],
              'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
              'fill-extrusion-opacity': 0.9,
            },
          });
        }
        map.addSource('acc', { type: 'geojson', data: empty });
        map.addLayer({ id: 'acc-fill', type: 'fill', source: 'acc', paint: { 'fill-color': '#2f7cf6', 'fill-opacity': 0.12 } });
        map.addLayer({ id: 'acc-line', type: 'line', source: 'acc', paint: { 'line-color': '#2f7cf6', 'line-opacity': 0.5, 'line-width': 1.5 } });
        map.addSource('trail', { type: 'geojson', data: empty });
        map.addLayer({
          id: 'trail', type: 'line', source: 'trail',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#2f7cf6', 'line-width': 4, 'line-opacity': 0.4 },
        });
        map.addSource('route', { type: 'geojson', data: empty });
        map.addLayer({
          id: 'route-casing', type: 'line', source: 'route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#ffffff', 'line-width': 9 },
        });
        map.addLayer({
          id: 'route', type: 'line', source: 'route',
          filter: ['!=', ['get', 'dashed'], true],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['coalesce', ['get', 'color'], '#2f7cf6'], 'line-width': 5 },
        });
        map.addLayer({
          id: 'route-dash', type: 'line', source: 'route',
          filter: ['==', ['get', 'dashed'], true],
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': ['coalesce', ['get', 'color'], '#2f7cf6'], 'line-width': 5, 'line-dasharray': [0.6, 1.8] },
        });
        } catch (err) {
          console.error('Map layer setup failed', err);
        }
        s.ready = true;
        s.queue.splice(0).forEach((fn) => {
          try { fn(); } catch (err) { console.error(err); }
        });
      });
    })();
    return () => {
      cancelled = true;
      const s = st.current;
      cancelAnimationFrame(s.raf);
      if (s.map) s.map.remove();
      s.map = null;
      s.ready = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function whenReady(fn) {
    const s = st.current;
    if (s.ready) fn();
    else s.queue.push(fn);
  }
  function setData(id, data) {
    whenReady(() => {
      const src = st.current.map && st.current.map.getSource(id);
      if (src) src.setData(data);
    });
  }
  function updateCone() {
    const s = st.current;
    if (!s.heroEl || !s.map) return;
    const h = s.heading;
    s.heroEl.classList.toggle('hasHeading', h != null);
    if (h == null) return;
    const rel = (((h - s.map.getBearing()) % 360) + 360) % 360;
    s.heroEl.querySelector('.cone').style.transform = `rotate(${rel}deg)`;
    s.heroEl.classList.toggle('west', rel > 180);
  }

  useImperativeHandle(ref, () => ({
    get map() {
      return st.current.map;
    },
    updateMe(me, { walking, heading, first } = {}) {
      whenReady(() => {
        const s = st.current;
        const { map, lib } = s;
        if (!s.hero) {
          s.heroEl = document.createElement('div');
          s.heroEl.className = 'hero';
          s.heroEl.innerHTML = HERO_SVG;
          s.hero = new lib.Marker({ element: s.heroEl, anchor: 'bottom' }).setLngLat([me.lon, me.lat]).addTo(map);
        } else {
          const from = s.hero.getLngLat();
          const t0 = performance.now();
          cancelAnimationFrame(s.raf);
          const step = (t) => {
            const k = Math.min(1, (t - t0) / 900);
            const e = 1 - (1 - k) ** 3;
            s.hero.setLngLat([from.lng + (me.lon - from.lng) * e, from.lat + (me.lat - from.lat) * e]);
            if (k < 1) s.raf = requestAnimationFrame(step);
          };
          s.raf = requestAnimationFrame(step);
        }
        s.heroEl.classList.toggle('walking', !!walking);
        s.heading = heading;
        updateCone();
        setData('acc', { type: 'FeatureCollection', features: [circlePolygon(me.lat, me.lon, Math.min(me.acc || 30, 400))] });
        if (first) map.flyTo({ center: [me.lon, me.lat], zoom: 16.8, pitch: s.pitch, duration: 1800 });
      });
    },
    setHeading(h) {
      st.current.heading = h;
      updateCone();
    },
    setTrail(coords) {
      setData('trail', { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.length > 1 ? coords : [] } });
    },
    drawRoute(features) {
      setData('route', { type: 'FeatureCollection', features: features || [] });
    },
    fit(coords, padding) {
      whenReady(() => {
        const { map, lib } = st.current;
        if (!coords || !coords.length) return;
        const b = new lib.LngLatBounds(coords[0], coords[0]);
        coords.forEach((c) => b.extend(c));
        map.fitBounds(b, { padding, maxZoom: 17, duration: 1200 });
      });
    },
    setPins(group, pins) {
      whenReady(() => {
        const s = st.current;
        (s.pins[group] || []).forEach((m) => m.remove());
        s.pins[group] = (pins || []).map((p) => {
          const el = document.createElement('div');
          el.className = `pin ${p.cls || ''}`;
          const span = document.createElement('span');
          span.textContent = p.label || '';
          el.appendChild(span);
          if (p.onClick) el.addEventListener('click', (e) => { e.stopPropagation(); p.onClick(); });
          const m = new s.lib.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]);
          if (p.popup) {
            const div = document.createElement('div');
            const b = document.createElement('b');
            b.textContent = p.popup.title || '';
            div.appendChild(b);
            if (p.popup.text) {
              div.appendChild(document.createElement('br'));
              div.appendChild(document.createTextNode(p.popup.text));
            }
            m.setPopup(new s.lib.Popup({ offset: 28 }).setDOMContent(div));
          }
          return m.addTo(s.map);
        });
      });
    },
    highlightPin(group, index) {
      (st.current.pins[group] || []).forEach((m, i) => m.getElement().classList.toggle('sel', i === index));
    },
    flyTo(lon, lat, zoom = 16.5) {
      whenReady(() => st.current.map.flyTo({ center: [lon, lat], zoom, pitch: st.current.pitch, duration: 1400 }));
    },
    easeTo(opts) {
      whenReady(() => st.current.map.easeTo(opts));
    },
    set3D(on) {
      st.current.pitch = on ? 58 : 0;
      whenReady(() => {
        const { map } = st.current;
        if (map.getLayer('building-3d')) map.setLayoutProperty('building-3d', 'visibility', on ? 'visible' : 'none');
        map.easeTo({ pitch: on ? 58 : 0, duration: 600 });
      });
    },
    bearing() {
      return st.current.map ? st.current.map.getBearing() : 0;
    },
    isMoving() {
      return st.current.map ? st.current.map.isMoving() : false;
    },
  }));

  return <div ref={box} className="map" aria-label="Map" />;
});

export default MapView;
