// Phone GPS: show where you are, put a site box around you, or walk the boundary and tap each corner.
// Phone GPS is typically good to a few metres in the open and worse under trees or beside buildings,
// so every fix carries its accuracy and the boundary card says so. Needs HTTPS (github.io is).
/* global L */

const FT = 0.3048;
const OK = 'geolocation' in navigator;

/** Weighted mean of fixes (weight 1/acc²); returns {lat, lng, acc} with the combined accuracy. */
function average(fixes) {
  let w = 0, la = 0, ln = 0;
  for (const f of fixes) { const k = 1 / Math.max(1, f.acc) ** 2; w += k; la += f.lat * k; ln += f.lng * k; }
  // Reported accuracy: the median of the fixes (averaging steadies the point but can't remove GPS bias).
  const accs = fixes.map(f => f.acc).sort((a, b) => a - b);
  return { lat: la / w, lng: ln / w, acc: accs[Math.floor(accs.length / 2)], n: fixes.length };
}

/** Rectangle bounds `ft` square centred on a point. */
export function boxAround(lat, lng, ft) {
  const h = ft * FT / 2;
  const dLat = h / 111320, dLng = h / (111320 * Math.cos(lat * Math.PI / 180));
  return [[lat - dLat, lng - dLng], [lat + dLat, lng + dLng]];
}

/**
 * opts: { map, onRect(bounds), onPolygon(latlngs), status(msg, isError), els: {...ids} }
 */
export function initGps({ map, onRect, onPolygon, status }) {
  const $ = id => document.getElementById(id);
  const row = $('gps-row');
  if (!OK) { if (row) row.hidden = true; return { supported: false }; }

  let watchId = null, last = null, follow = false, waiters = [];
  const dot = L.circleMarker([0, 0], { radius: 7, color: '#fff', weight: 2.5, fillColor: '#1e88ff', fillOpacity: 1, interactive: false });
  const ring = L.circle([0, 0], { radius: 1, color: '#1e88ff', weight: 1, fillColor: '#1e88ff', fillOpacity: 0.12, interactive: false });

  // Map button (under the zoom buttons).
  const Locate = L.Control.extend({
    options: { position: 'topleft' },
    onAdd() {
      const b = L.DomUtil.create('a', 'leaflet-bar gps-locate');
      b.href = '#'; b.title = 'Show my location'; b.setAttribute('role', 'button'); b.setAttribute('aria-label', 'Show my location');
      b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.5"/><circle cx="12" cy="12" r="8"/><path d="M12 1.5v3M12 19.5v3M1.5 12h3M19.5 12h3"/></svg>';
      L.DomEvent.disableClickPropagation(b);
      L.DomEvent.on(b, 'click', e => { L.DomEvent.preventDefault(e); locate(true); });
      this._b = b;
      return b;
    },
  });
  const ctl = new Locate().addTo(map);
  const setBtn = cls => { ctl._b.classList.toggle('on', cls === 'on'); ctl._b.classList.toggle('wait', cls === 'wait'); };

  function onFix(p) {
    last = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy || 50, t: Date.now() };
    dot.setLatLng([last.lat, last.lng]); ring.setLatLng([last.lat, last.lng]).setRadius(last.acc);
    if (!map.hasLayer(ring)) { ring.addTo(map); dot.addTo(map); }
    setBtn('on');
    if (follow) { follow = false; map.setView([last.lat, last.lng], Math.max(map.getZoom(), 18)); }
    waiters.forEach(w => w(last));
    updateWalk();
    const a = $('gps-acc');
    if (a) a.textContent = `±${fmtAcc(last.acc)}`;
  }
  function onErr(e) {
    setBtn('');
    const msg = e.code === 1
      ? 'Location is blocked for this site. On iPhone: Settings › Privacy & Security › Location Services › Safari Websites → While Using, then allow it for this page.'
      : e.code === 3 ? 'Still waiting for a GPS fix — step outside or away from buildings and try again.' : `Location unavailable (${e.message || 'no fix'}).`;
    status(msg, true);
  }
  function start() {
    if (watchId != null) return;
    setBtn('wait');
    watchId = navigator.geolocation.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
  }
  function locate(center) {
    follow = !!center;
    start();
    if (last && center) { follow = false; map.setView([last.lat, last.lng], Math.max(map.getZoom(), 18)); }
  }
  /** Next fix newer than `since` (ms), or reject after `ms`. */
  function nextFix(since = 0, ms = 30000) {
    start();
    if (last && last.t > since) return Promise.resolve(last);
    return new Promise((res, rej) => {
      const t = setTimeout(() => { waiters = waiters.filter(w => w !== h); rej(new Error('No GPS fix yet — step outside or away from buildings and try again.')); }, ms);
      const h = f => { if (f.t <= since) return; clearTimeout(t); waiters = waiters.filter(w => w !== h); res(f); };
      waiters.push(h);
    });
  }
  /** Collect fixes for `ms` and average them (at least one). */
  async function settle(ms) {
    const got = [];
    const first = await nextFix(Date.now() - 1500);
    got.push(first);
    const h = f => got.push(f);
    waiters.push(h);
    await new Promise(r => setTimeout(r, ms));
    waiters = waiters.filter(w => w !== h);
    return average(got);
  }

  // ---- Box around me ----
  $('gps-box')?.addEventListener('click', async () => {
    const ft = Number($('gps-box-size').value) || 300;
    status('Finding your location…');
    try {
      const f = await settle(1200);
      onRect(boxAround(f.lat, f.lng, ft));
      map.fitBounds(boxAround(f.lat, f.lng, ft * 1.4));
      status(`Site box ${ft}′ × ${ft}′ centred on you (GPS ±${fmtAcc(f.acc)}). Drag its corners to adjust.`);
    } catch (e) { status(e.message, true); }
  });

  // ---- Walk the boundary ----
  const walk = { on: false, pts: [], line: null, marks: L.layerGroup() };
  const card = $('gps-walk');
  function updateWalk() {
    if (!walk.on) return;
    $('gw-count').textContent = walk.pts.length ? `${walk.pts.length} corner${walk.pts.length === 1 ? '' : 's'}` : 'No corners yet';
    $('gw-acc').textContent = last ? `GPS ±${fmtAcc(last.acc)}` : 'Waiting for GPS…';
    $('gw-acc').classList.toggle('bad', !!last && last.acc > 10);
    $('gw-finish').disabled = walk.pts.length < 3;
    $('gw-undo').disabled = !walk.pts.length;
    const ll = walk.pts.map(p => [p.lat, p.lng]);
    if (!walk.line) walk.line = L.polygon([], { color: '#e8913f', weight: 2, dashArray: '6 5', fillOpacity: 0.06, interactive: false }).addTo(map);
    walk.line.setLatLngs(ll);
    walk.marks.clearLayers();
    walk.pts.forEach((p, i) => {
      L.circle([p.lat, p.lng], { radius: p.acc, color: '#e8913f', weight: 1, fillOpacity: 0.1, interactive: false }).addTo(walk.marks);
      L.marker([p.lat, p.lng], { interactive: false, icon: L.divIcon({ className: 'gw-pin', html: String(i + 1), iconSize: [22, 22] }) }).addTo(walk.marks);
    });
  }
  function openWalk() {
    walk.on = true; walk.pts = [];
    walk.marks.addTo(map);
    card.hidden = false;
    document.body.classList.add('gps-walking');
    locate(true);
    updateWalk();
    status('Walk to a corner of the site and tap Add corner. Hold still while it averages a few fixes.');
  }
  function closeWalk() {
    walk.on = false; card.hidden = true;
    document.body.classList.remove('gps-walking');
    walk.line?.remove(); walk.line = null;
    walk.marks.clearLayers(); walk.marks.remove();
  }
  $('gps-walk-btn')?.addEventListener('click', openWalk);
  $('gw-add')?.addEventListener('click', async () => {
    const b = $('gw-add');
    b.disabled = true;
    const old = b.textContent;
    b.textContent = 'Hold still…';
    try {
      const f = await settle(3000);
      walk.pts.push(f);
      if (navigator.vibrate) navigator.vibrate(30);
      updateWalk();
      map.panTo([f.lat, f.lng]);
    } catch (e) { status(e.message, true); }
    b.textContent = old; b.disabled = false;
  });
  $('gw-undo')?.addEventListener('click', () => { walk.pts.pop(); updateWalk(); });
  $('gw-cancel')?.addEventListener('click', () => { closeWalk(); status(''); });
  $('gw-finish')?.addEventListener('click', () => {
    if (walk.pts.length < 3) return;
    const ll = walk.pts.map(p => [p.lat, p.lng]);
    const worst = Math.max(...walk.pts.map(p => p.acc));
    closeWalk();
    onPolygon(ll);
    // The map grows back to its normal size once the walking card closes; fit after it has.
    setTimeout(() => { map.invalidateSize({ pan: false }); map.fitBounds(L.latLngBounds(ll).pad(0.25)); }, 80);
    status(`Boundary from ${ll.length} GPS corners (each within about ±${fmtAcc(worst)}). Drag corners to adjust, then Survey the site.`);
  });

  return { supported: true, locate };
}

function fmtAcc(m) { return `${Math.round(m / FT)} ft`; }
