'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { circlePolygon } from '../lib/geo';
import { iconSvg } from './Icon';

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
const reduceMotion = () => typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MapView = forwardRef(function MapView({ onUserMove }, ref) {
  const box = useRef(null);
  const st = useRef({
    pitch: 60, map: null, lib: null, ready: false, hero: null, heroEl: null, heading: null, raf: 0,
    pins: {}, queue: [], spin: false, spinRaf: 0, orbit: null, orbitRaf: 0, userBusy: false,
  });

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
  /* slow spin of the globe on the home screen */
  function spinStep() {
    const s = st.current;
    if (!s.spin || !s.map) return;
    if (!s.map.isMoving() && s.map.getZoom() < 4.5) {
      const c = s.map.getCenter();
      s.map.jumpTo({ center: [c.lng + 0.06, c.lat] });
    }
    s.spinRaf = requestAnimationFrame(spinStep);
  }
  /* cinematic slow orbit around the current view */
  function stopOrbit() {
    const s = st.current;
    s.orbit = null;
    cancelAnimationFrame(s.orbitRaf);
  }
  function orbitStep() {
    const s = st.current;
    if (!s.orbit || !s.map) return;
    if (!s.map.isMoving()) s.map.jumpTo({ bearing: s.map.getBearing() + 0.08 });
    s.orbitRaf = requestAnimationFrame(orbitStep);
  }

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
        center: [10, 30],
        zoom: 1.6,
        pitch: 0,
        maxPitch: 80,
        attributionControl: false,
        canvasContextAttributes: { antialias: true },
      });
      s.map = map;
      map.addControl(new lib.AttributionControl({ compact: true }), 'top-left');
      map.addControl(new lib.NavigationControl({ visualizePitch: true }), 'top-right');

      map.on('dragstart', () => {
        s.userBusy = true;
        stopOrbit();
        s.spin = false;
        if (onUserMove) onUserMove();
      });
      map.on('touchstart', () => stopOrbit());
      map.on('wheel', () => stopOrbit());
      map.on('rotate', () => updateCone());

      map.on('style.load', () => {
        try {
          map.setProjection({ type: 'globe' });
        } catch (e) {
          /* stay flat if globe is unsupported */
        }
        try {
          map.setSky({
            'sky-color': '#0b2a45',
            'horizon-color': '#9ec9f0',
            'fog-color': '#e8f1fb',
            'sky-horizon-blend': 0.6,
            'horizon-fog-blend': 0.7,
            'fog-ground-blend': 0.4,
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 6, 0.6, 9, 0],
          });
        } catch (e) {
          /* sky not supported */
        }
      });

      map.on('load', () => {
        try {
          if (!map.getLayer('building-3d') && map.getSource('openmaptiles')) {
            map.addLayer({
              id: 'building-3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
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
          map.addLayer({ id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#2f7cf6', 'line-width': 4, 'line-opacity': 0.4 } });
          map.addSource('route', { type: 'geojson', data: empty });
          map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 9 } });
          map.addLayer({
            id: 'route', type: 'line', source: 'route', filter: ['!=', ['get', 'dashed'], true],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': ['coalesce', ['get', 'color'], '#2f7cf6'], 'line-width': 5 },
          });
          map.addLayer({
            id: 'route-dash', type: 'line', source: 'route', filter: ['==', ['get', 'dashed'], true],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: { 'line-color': ['coalesce', ['get', 'color'], '#2f7cf6'], 'line-width': 5, 'line-dasharray': [0.6, 1.8] },
          });
        } catch (err) {
          console.error('Map layer setup failed', err);
        }
        s.ready = true;
        s.queue.splice(0).forEach((fn) => {
          try {
            fn();
          } catch (err) {
            console.error(err);
          }
        });
      });
    })();
    return () => {
      cancelled = true;
      const s = st.current;
      cancelAnimationFrame(s.raf);
      cancelAnimationFrame(s.spinRaf);
      cancelAnimationFrame(s.orbitRaf);
      if (s.map) s.map.remove();
      s.map = null;
      s.ready = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function cinematic(lon, lat, { zoom = 15.2, orbit = true, bearing } = {}) {
    whenReady(() => {
      const s = st.current;
      stopOrbit();
      s.spin = false;
      cancelAnimationFrame(s.spinRaf);
      s.userBusy = false;
      const rm = reduceMotion();
      s.map.flyTo({
        center: [lon, lat], zoom, pitch: s.pitch, bearing: bearing != null ? bearing : -25,
        duration: rm ? 0 : 4200, curve: 1.6, essential: true,
      });
      if (orbit && !rm) {
        s.map.once('moveend', () => {
          if (s.userBusy) return;
          s.orbit = { lon, lat };
          s.orbitRaf = requestAnimationFrame(orbitStep);
        });
      }
    });
  }

  useImperativeHandle(ref, () => ({
    get map() {
      return st.current.map;
    },
    spin(on) {
      const s = st.current;
      const want = on && !reduceMotion();
      s.spin = want;
      cancelAnimationFrame(s.spinRaf);
      if (want) whenReady(() => { s.spinRaf = requestAnimationFrame(spinStep); });
    },
    showGlobe() {
      whenReady(() => {
        stopOrbit();
        st.current.map.flyTo({ center: [10, 30], zoom: 1.6, pitch: 0, bearing: 0, duration: 2500, essential: true });
      });
    },
    cinematic,
    flyTo(lon, lat, zoom = 16.5, orbit = false) {
      cinematic(lon, lat, { zoom, orbit });
    },
    stopOrbit,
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
        if (first) {
          stopOrbit();
          s.spin = false;
          map.flyTo({ center: [me.lon, me.lat], zoom: 16.5, pitch: s.pitch, duration: 2500, essential: true });
        }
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
    fit(coords, padding, maxZoom = 16.5) {
      whenReady(() => {
        const { map, lib } = st.current;
        if (!coords || !coords.length) return;
        stopOrbit();
        const b = new lib.LngLatBounds(coords[0], coords[0]);
        coords.forEach((c) => b.extend(c));
        try {
          map.fitBounds(b, { padding, maxZoom, pitch: Math.min(st.current.pitch, 50), duration: 1600 });
        } catch (e) {
          map.fitBounds(b, { maxZoom, duration: 1600 });
        }
      });
    },
    // pins: [{ lat, lon, label, icon, color, cls, title, onClick }]
    setPins(group, pins) {
      whenReady(() => {
        const s = st.current;
        (s.pins[group] || []).forEach((m) => m.remove());
        s.pins[group] = (pins || []).map((p, i) => {
          const el = document.createElement('div');
          el.className = `pin ${p.cls || ''}`;
          el.style.setProperty('--c', p.color || '#165a45');
          el.style.animationDelay = `${Math.min(i, 30) * 25}ms`;
          el.setAttribute('role', 'button');
          if (p.title) el.setAttribute('aria-label', p.title);
          const inner = document.createElement('span');
          if (p.icon) inner.innerHTML = iconSvg(p.icon, 14);
          else {
            const b = document.createElement('b');
            b.textContent = p.label || '';
            inner.appendChild(b);
          }
          el.appendChild(inner);
          if (p.title) {
            const tip = document.createElement('em');
            tip.textContent = p.title;
            el.appendChild(tip);
          }
          if (p.onClick) el.addEventListener('click', (e) => { e.stopPropagation(); p.onClick(); });
          return new s.lib.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(s.map);
        });
      });
    },
    highlightPin(group, index) {
      (st.current.pins[group] || []).forEach((m, i) => m.getElement().classList.toggle('sel', i === index));
    },
    easeTo(opts) {
      whenReady(() => st.current.map.easeTo(opts));
    },
    set3D(on) {
      st.current.pitch = on ? 60 : 0;
      whenReady(() => {
        const { map } = st.current;
        if (map.getLayer('building-3d')) map.setLayoutProperty('building-3d', 'visibility', on ? 'visible' : 'none');
        map.easeTo({ pitch: on ? 60 : 0, duration: 600 });
      });
    },
    bearing() {
      return st.current.map ? st.current.map.getBearing() : 0;
    },
    isMoving() {
      return st.current.map ? st.current.map.isMoving() : false;
    },
  }));

  return <div ref={box} className="map" aria-label="3D map" />;
});

export default MapView;
