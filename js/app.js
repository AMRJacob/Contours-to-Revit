// Contours to Revit — UI and pipeline.
/* global L, JSZip */
import { ZONES, zoneByCode, zoneUnitsPerMeter, zoneUnitLabel, projector, detectZone, reverseGeocode, geocode, convergence } from './geo.js?v=0.104.1';
import { fetchElevation, sample } from './dem.js?v=0.104.1';
import { buildGrid, gridStats, smooth, contourLines, contourLevels, isMajor, labelPositions } from './contours.js?v=0.104.1';
import { Dxf } from './dxf.js?v=0.104.1';
import { Design, FEATURE_NAMES, contourSegments, designKey, parseDesignKey, f32ToB64, b64ToF32, smoothClosed, smoothOpen } from './design.js?v=0.104.1';
import { drawMap, hillshade, formatElev } from './render.js?v=0.104.1';
import { Flow } from './flow.js?v=0.104.1';
import { placeAt } from './parking-codes.js?v=0.51.1';
import { createSketch, PH_COL } from './sketch.js?v=0.104.1';
import { initTips, coachFrom, setTipDelay } from './tips.js?v=0.104.1';
import { initGps } from './gps.js?v=0.104.1';
import { sunPosition, sunTimes, heightRaster, sunVector, shadeRaster, strideFor, surfaceSamples, sunHours, hoursColor, compass } from './sun.js?v=0.104.1';
import { windRose, roseSummary, sectorName, WindField, WIND_CREDIT, WindFlow, SHELTER, SHELTER_SRC, SHELTER_URL, wallCp, kzRel } from './wind.js?v=0.104.1';
import { IMAGERY_SOURCES, STATE_LIST, sourceById, registerSource, customSource, candidates as imgCandidates, probe as imgProbe, rank as imgRank, fetchBox, emptyFraction, fmtIn } from './imagery.js?v=0.104.1';
import { combineBuildings, orthogonalize, prismMass } from './massing.js?v=0.104.1';
import { loadLidar, applyLidar } from './lidar.js?v=0.104.1';
import { findTrees } from './trees.js?v=0.104.1';
import { initRevit, revitSiteChanged } from './revit.js?v=0.104.1';
import { createOptions, fileStore } from './options.js?v=0.104.1';
import { drawSheet } from './sheet.js?v=0.104.1';
import { budget, budgetCsv, parseCostCsv, KIND_LABEL, componentsOf } from './components.js?v=0.104.1';
import { fetchBuildings, fetchBuildingsMs, fetchBuildingsOsm, BUILDING_SOURCES, fetchArdotWidths, prepareWidths, fetchOsmAreas, prepareOsmAreas, hostedContextIndex, ctxIndexReset, fetchRoadsAny, prepareContext, triangulate, fetchParcels, fetchFlood, fetchZoning, fetchUtilities, prepareOverlays, hatchPolygon, densify } from './context.js?v=0.104.1';

const VERSION = '0.104.1';
document.getElementById('app-ver').textContent = `v${VERSION}`;
document.getElementById('foot-ver').textContent = `Web app v${VERSION}`;
const MAX_POINTS_WARN = 50000;
const MAX_POINTS_HARD = 400000;
const ACRES_WARN = 640;
const ACRES_HARD = 6400;   // 10 square miles
const SQFT_PER_ACRE = 43560;

const OPTIONS = {
  ft: { spacing: [1, 3, 5, 10, 25, 50, 100], spacingDefault: 5, interval: [1, 2, 5], intervalDefault: 2, label: 'ft', tick: '′' },
  m: { spacing: [0.5, 1, 1.5, 3, 5, 10, 25], spacingDefault: 1.5, interval: [0.25, 0.5, 1, 2], intervalDefault: 0.5, label: 'm', tick: ' m' },
};

const $ = id => document.getElementById(id);
const state = {
  rect: null,         // L.Rectangle
  autoZone: null,     // {zone, method}
  result: null,       // last generated site
  contourLayer: null,
};

// ---------- Settings persistence (per-browser convenience only) ----------
const store = {
  get() { try { return JSON.parse(localStorage.getItem('c2r-settings') || '{}'); } catch { return {}; } },
  set(v) { try { localStorage.setItem('c2r-settings', JSON.stringify(v)); } catch { /* ignore */ } projTouch(); },
};

// ---------- Map ----------
// Remembered per browser: last map view, site boundary and picked origin (survive a refresh).
const session = {
  get(k) { try { return JSON.parse(localStorage.getItem('c2r-' + k) || 'null'); } catch { return null; } },
  set(k, v) { try { if (v === null) localStorage.removeItem('c2r-' + k); else localStorage.setItem('c2r-' + k, JSON.stringify(v)); } catch { /* ignore */ } if (k !== 'view') projTouch(); },
};
const savedView = session.get('view');
const map = L.map('map', { zoomControl: true, preferCanvas: true })
  .setView(savedView ? [savedView.lat, savedView.lng] : [34.7465, -92.2896], savedView ? savedView.zoom : 15);
map.on('moveend', () => { const c = map.getCenter(); session.set('view', { lat: c.lat, lng: c.lng, zoom: map.getZoom() }); });
// Wheel-drag pans the map (as in Revit), whatever tool the left button is doing; no browser auto-scroll.
{
  const el = map.getContainer();
  let last = null;
  el.addEventListener('mousedown', e => { if (e.button !== 1) return; e.preventDefault(); last = [e.clientX, e.clientY]; el.classList.add('mid-pan'); });
  window.addEventListener('mousemove', e => { if (!last) return; map.panBy([last[0] - e.clientX, last[1] - e.clientY], { animate: false }); last = [e.clientX, e.clientY]; });
  window.addEventListener('mouseup', e => { if (e.button === 1 && last) { last = null; el.classList.remove('mid-pan'); } });
  el.addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });
}
// Leaflet only notices window resizes. Inside the Revit plugin the map's box can change size without one (window shown,
// docked, moved to a monitor with another scale), which leaves tiles laid out for the old size — re-measure on any change.
if ('ResizeObserver' in window) {
  let rz = 0;
  new ResizeObserver(() => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => map.invalidateSize({ pan: false })); }).observe(document.getElementById('map'));
}
window.addEventListener('focus', () => map.invalidateSize({ pan: false }));
const aerial = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics',
}).addTo(map);
const streets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 20, maxNativeZoom: 19, attribution: '&copy; OpenStreetMap contributors',
});
const labels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 20, maxNativeZoom: 19,
});
// Esri's road overlay for imagery: road lines with street names and highway shields, clear everywhere else.
const roadLabels = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {
  maxZoom: 20, maxNativeZoom: 19,
});
L.control.layers({ Aerial: aerial, Streets: streets }, { 'Street names': roadLabels, 'Place labels': labels }, { position: 'topright' }).addTo(map);
{ // The two label overlays stay as they were left (this browser).
  const KEY = 'c2r-maplabels', over = { roads: roadLabels, places: labels };
  let on = {}; try { on = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* ignore */ }
  for (const [k, l] of Object.entries(over)) if (on[k]) l.addTo(map);
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(Object.entries(over).map(([k, l]) => [k, map.hasLayer(l)])))); } catch { /* ignore */ } };
  map.on('overlayadd overlayremove', keep);
}
L.control.scale({ imperial: true, metric: true }).addTo(map);

const drawn = new L.FeatureGroup().addTo(map);
const drawControl = new L.Control.Draw({
  position: 'topleft',
  draw: { polyline: false, polygon: false, circle: false, marker: false, circlemarker: false,
    rectangle: { shapeOptions: { color: '#e8913f', weight: 2, fillOpacity: 0.08 }, showArea: false } },
  edit: { featureGroup: drawn, edit: false, remove: true },
});
// The boundary stays editable: corner handles (rectangle) or vertex handles (polygon; drag a midpoint to add a
// corner) are always shown on the Existing site tab. Leaflet.draw hides them while the layer is off the map
// (Site design tab) and brings them back with it.
function onBoundaryEdited() {
  saveRect(); onSiteChanged(true);
  if (state.result) setStatus('Boundary changed — not surveyed yet');
}
// (Leaflet.draw fires 'edit' on the shape without bubbling, so listen on the layer itself.)
drawn.on('layeradd', e => { try { e.layer.on('edit', onBoundaryEdited); e.layer.editing?.enable(); } catch { /* not editable */ } });
drawn.on('layerremove', e => { try { e.layer.off('edit', onBoundaryEdited); e.layer.editing?.disable(); } catch { /* ignore */ } });
map.addControl(drawControl);
let rectDrawer = null;

map.on(L.Draw.Event.CREATED, e => {
  drawn.clearLayers();
  state.rect = e.layer;
  drawn.addLayer(e.layer);
  saveRect();
  onSiteChanged(true);
});
map.on(L.Draw.Event.EDITED, () => { saveRect(); onSiteChanged(true); });
function saveRect() {
  const b = state.rect?.getBounds();
  session.set('rect', b ? [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]] : null);
  session.set('poly', sitePolyLL());
}
/** The boundary's corners [[lat, lng], …] when it is a polygon, else null (rectangle). */
function sitePolyLL() {
  const l = state.rect;
  if (!l || l instanceof L.Rectangle) return null;
  const ring = l.getLatLngs()[0] || [];
  return ring.length >= 3 ? ring.map(p => [p.lat, p.lng]) : null;
}
/** Boundary layer from saved data: polygon corners if given, else the rectangle bounds. */
function boundaryLayer(rect, poly) {
  const opt = drawControl.options.draw.rectangle.shapeOptions;
  return poly?.length >= 3 ? L.polygon(poly, opt) : L.rectangle(rect, opt);
}
/** Polygon boundary in native zone coordinates, or null for a rectangle. */
function siteMask(zone) {
  const ll = sitePolyLL();
  if (!ll) return null;
  const p = projector(zone);
  return ll.map(([lat, lng]) => p.fwd([lng, lat]));
}
const polyArea = R => { let a = 0; for (let i = 0, k = R.length - 1; i < R.length; k = i++) a += (R[k][0] + R[i][0]) * (R[k][1] - R[i][1]); return Math.abs(a) / 2; };
/** Grid nodes outside the polygon become NaN (no point, no contour). Returns how many were masked. */
function maskGrid(g, R) {
  let n = 0;
  for (let j = 0; j < g.ny; j++) {
    const y = g.y0 + j * g.s;
    const xs = [];
    for (let a = 0, k = R.length - 1; a < R.length; k = a++) {
      const [ax, ay] = R[a], [bx, by] = R[k];
      if ((ay > y) !== (by > y)) xs.push(ax + (y - ay) / (by - ay) * (bx - ax));
    }
    xs.sort((p, q) => p - q);
    let m = 0;
    for (let i = 0; i < g.nx; i++) {
      const x = g.x0 + i * g.s;
      while (m < xs.length && xs[m] < x) m++;
      if (m % 2 === 0) { const q = j * g.nx + i; if (!Number.isNaN(g.z[q])) { g.z[q] = NaN; n++; } }
    }
  }
  return n;
}
map.on('draw:editmove draw:editresize draw:editvertex', () => onSiteChanged(false));
map.on(L.Draw.Event.DELETED, () => {
  state.rect = drawn.getLayers()[0] || null;
  saveRect();
  onSiteChanged(true);
});

let polyDrawer = null;
$('draw-btn').addEventListener('click', () => {
  polyDrawer?.disable();
  if (!rectDrawer) rectDrawer = new L.Draw.Rectangle(map, drawControl.options.draw.rectangle);
  rectDrawer.enable();
});
$('draw-poly-btn').addEventListener('click', () => {
  rectDrawer?.disable();
  if (!polyDrawer) polyDrawer = new L.Draw.Polygon(map, { shapeOptions: drawControl.options.draw.rectangle.shapeOptions, allowIntersection: false, showArea: false, guidelineDistance: 12 });
  polyDrawer.enable();
  setStatus('Drawing the boundary');
});

/** Make a boundary from code (GPS) exactly as if it had been drawn. */
function setBoundary(layer) {
  rectDrawer?.disable(); polyDrawer?.disable();
  drawn.clearLayers();
  state.rect = layer;
  drawn.addLayer(layer);
  saveRect();
  onSiteChanged(true);
}
initGps({
  map,
  onRect: b => setBoundary(boundaryLayer(b, null)),
  onPolygon: ll => setBoundary(boundaryLayer(null, ll)),
  status: (m, err) => setStatus(m, err),
});

// ---------- Search ----------
$('search-form').addEventListener('submit', async e => {
  e.preventDefault();
  const q = $('search').value.trim();
  if (!q) return;
  const list = $('search-results');
  list.hidden = false;
  list.innerHTML = '<li><button disabled>Searching…</button></li>';
  try {
    const hits = await geocode(q);
    list.innerHTML = '';
    if (!hits.length) { list.innerHTML = '<li><button disabled>No matches</button></li>'; return; }
    for (const h of hits) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = h.label;
      b.addEventListener('click', () => {
        map.setView([h.lat, h.lon], 18);
        list.hidden = true;
      });
      li.appendChild(b);
      list.appendChild(li);
    }
    if (hits.length === 1) { map.setView([hits[0].lat, hits[0].lon], 18); }
  } catch (err) {
    list.innerHTML = `<li><button disabled>Search failed: ${escapeHtml(err.message)}</button></li>`;
  }
});

// ---------- Options ----------
function units() { return document.querySelector('input[name="units"]:checked').value; }

function fillSelect(sel, values, def, tick) {
  const prev = Number(sel.value);
  sel.innerHTML = '';
  for (const v of values) {
    const o = document.createElement('option');
    o.value = String(v);
    o.textContent = `${v}${tick}`;
    sel.appendChild(o);
  }
  sel.value = String(values.includes(prev) ? prev : def);
}

function fillUnitOptions() {
  const o = OPTIONS[units()];
  fillSelect($('spacing'), o.spacing, o.spacingDefault, o.tick);
  fillSelect($('interval'), o.interval, o.intervalDefault, o.tick);
}

function fillZones() {
  const sel = $('zone');
  const byState = new Map();
  for (const z of ZONES) {
    const st = z.state.split(/ (east|west|north|onshore|offshore|mainland)\b/i)[0];
    if (!byState.has(st)) byState.set(st, []);
    byState.get(st).push(z);
  }
  sel.innerHTML = '<option value="auto">Auto-detect</option>';
  for (const st of [...byState.keys()].sort()) {
    const g = document.createElement('optgroup');
    g.label = st;
    for (const z of byState.get(st)) {
      const o = document.createElement('option');
      o.value = String(z.code);
      o.textContent = `${z.name} — EPSG:${z.code}${z.unit === 'ft' ? ' (intl ft)' : ''}`;
      g.appendChild(o);
    }
    sel.appendChild(g);
  }
}

function selectedZone() {
  const v = $('zone').value;
  if (v === 'auto') return state.autoZone?.zone || null;
  return zoneByCode(v);
}

function updateZoneHint() {
  const v = $('zone').value;
  const hint = $('zone-hint');
  const z = selectedZone();
  if (!z) { hint.textContent = state.rect ? 'Detecting zone…' : 'Draw a site to detect the zone.'; return; }
  const unit = zoneUnitLabel(z);
  if (v === 'auto') {
    hint.innerHTML = `<strong>${escapeHtml(z.name)}</strong> (EPSG:${z.code}, ${unit}) — ${escapeHtml(state.autoZone.method)}.`;
  } else {
    const auto = state.autoZone?.zone;
    hint.textContent = `Manual: ${z.name} (EPSG:${z.code}, ${unit}).` + (auto && auto.code !== z.code ? ` Auto-detect suggests ${auto.name}.` : '');
  }
  if (z.note) hint.innerHTML += ` <br>EPSG has no feet version of this zone; using ${escapeHtml(z.note)}.`;
}

function saveSettings() {
  store.set({
    units: units(), spacing: $('spacing').value, interval: $('interval').value,
    localOrigin: $('local-origin').checked, smooth: $('smooth').checked,
    zone: $('zone').value, bldgMode: $('bldg-mode').value, bldgFfe: $('bldg-ffe').value, bldgH: $('bldg-h').value,
    bldgLidar: $('bldg-lidar').checked, bldgLidarRes: $('bldg-lidar-res').value, bldgStyle: $('bldg-style').value, trees: $('trees-lidar').checked,
  });
}

function restoreSettings() {
  const s = store.get();
  if (s.units) { const r = document.querySelector(`input[name="units"][value="${s.units}"]`); if (r) r.checked = true; }
  fillUnitOptions();
  if (s.spacing && [...$('spacing').options].some(o => o.value === s.spacing)) $('spacing').value = s.spacing;
  if (s.interval && [...$('interval').options].some(o => o.value === s.interval)) $('interval').value = s.interval;
  if (typeof s.localOrigin === 'boolean') $('local-origin').checked = s.localOrigin;
  if (typeof s.smooth === 'boolean') $('smooth').checked = s.smooth;
  if (s.zone && [...$('zone').options].some(o => o.value === s.zone)) $('zone').value = s.zone;
  if (['off', 'pad', 'block'].includes(s.bldgMode)) $('bldg-mode').value = s.bldgMode;
  if (s.bldgFfe != null) $('bldg-ffe').value = s.bldgFfe;
  if (s.bldgH != null) $('bldg-h').value = s.bldgH;
  $('bldg-lidar').checked = !!s.bldgLidar;
  if (['1', '2', '5'].includes(String(s.bldgLidarRes))) $('bldg-lidar-res').value = String(s.bldgLidarRes);
  if (['clean', 'planes'].includes(s.bldgStyle)) $('bldg-style').value = s.bldgStyle;
  if (typeof s.trees === 'boolean') $('trees-lidar').checked = s.trees;
  bldgUi();
}
/** Building massing style: 'clean' (squared footprints, simple roofs) or 'planes' (lidar roof planes). */
const massStyle = () => $('bldg-style')?.value === 'planes' ? 'planes' : 'clean';
function bldgUi() {
  const m = $('bldg-mode').value;
  $('bldg-pad-row').hidden = m !== 'pad';
  $('bldg-h-row').hidden = m !== 'block';
  $('bldg-lidar-row').hidden = !$('bldg-lidar').checked || massStyle() !== 'planes';
  $('bldg-hint').textContent = m === 'off' ? ''
    : m === 'pad' ? 'Each footprint becomes a level pad (the CSV, contours and design surface all use it). Uses the building layer shown on the map — Microsoft, OpenStreetMap or FEMA. Assumed, not surveyed.'
    : 'Each footprint is raised to its roof (data height where known). Good for 3D views and water flow around buildings; for a Revit Toposolid you usually want pads or bare earth.';
}

document.querySelectorAll('input[name="units"]').forEach(r => r.addEventListener('change', () => {
  fillUnitOptions(); onSiteChanged(false); saveSettings(); invalidate();
}));
$('local-origin').addEventListener('change', () => { saveSettings(); applyOrigin(); });
$('bldg-mode').addEventListener('change', bldgUi);
$('bldg-lidar').addEventListener('change', bldgUi);
$('bldg-style').addEventListener('change', bldgUi);
['spacing', 'interval', 'smooth', 'bldg-mode', 'bldg-ffe', 'bldg-h', 'bldg-lidar', 'bldg-lidar-res', 'bldg-style', 'trees-lidar'].forEach(id => $(id).addEventListener('change', () => {
  onSiteChanged(false); saveSettings(); invalidate();
}));
$('zone').addEventListener('change', () => { updateZoneHint(); onSiteChanged(false); saveSettings(); invalidate(); });

function updateTopoSummary() {
  const t = OPTIONS[units()].tick;
  if ($('sum-topo')) $('sum-topo').textContent = `pts ${$('spacing').value}${t} · contours ${$('interval').value}${t}`;
}

function invalidate() {
  if (state.result) setStatus('Options changed — generate again to update the downloads.');
}

// ---------- Site measurement ----------
function siteBox(zone) {
  const b = state.rect.getBounds();
  const p = projector(zone);
  const mask = siteMask(zone);
  if (mask) {
    const xs = mask.map(q => q[0]), ys = mask.map(q => q[1]);
    return { xmin: Math.min(...xs), xmax: Math.max(...xs), ymin: Math.min(...ys), ymax: Math.max(...ys) };
  }
  // Inscribed axis-aligned box in grid coordinates, so every grid node lies inside the drawn rectangle.
  const sw = p.fwd([b.getWest(), b.getSouth()]), se = p.fwd([b.getEast(), b.getSouth()]);
  const nw = p.fwd([b.getWest(), b.getNorth()]), ne = p.fwd([b.getEast(), b.getNorth()]);
  return {
    xmin: Math.max(sw[0], nw[0]), xmax: Math.min(se[0], ne[0]),
    ymin: Math.max(sw[1], se[1]), ymax: Math.min(nw[1], ne[1]),
  };
}

function fallbackZoneFor(lon, lat) {
  return detectZone(lon, lat)?.zone || null;
}

let detectSeq = 0;
async function onSiteChanged(redetect) {
  const has = !!state.rect;
  optLater();
  $('site-stats').hidden = !has;
  $('step-site').classList.toggle('done', has);
  if (!has) $('sum-site').textContent = 'Draw a boundary';
  updateTopoSummary();
  $('generate').disabled = !has;
  $('site-warning').hidden = true;
  $('pts-warn').hidden = true; $('st-points').classList.remove('over');
  if (!has) { updateZoneHint(); return; }
  const c = state.rect.getBounds().getCenter();
  if (redetect) {
    const seq = ++detectSeq;
    state.autoZone = detectZone(c.lng, c.lat);
    updateZoneHint();
    const place = await reverseGeocode(c.lat, c.lng);
    if (seq !== detectSeq) return;
    const det = detectZone(c.lng, c.lat, place);
    if (det) state.autoZone = det;
    updateZoneHint();
  }
  const zone = selectedZone() || fallbackZoneFor(c.lng, c.lat);
  if (!zone) {
    showWarning('This location is outside the State Plane zones this tool supports (US only).');
    $('generate').disabled = true;
    return;
  }
  const box = siteBox(zone);
  const u = units();
  const toOut = u === 'ft' ? 1 : 1 / zoneUnitsPerMeter(zone);
  const wOut = (box.xmax - box.xmin) * toOut, hOut = (box.ymax - box.ymin) * toOut;
  const spacing = Number($('spacing').value);
  const mask = siteMask(zone);
  const frac = mask ? Math.min(1, polyArea(mask) / ((box.xmax - box.xmin) * (box.ymax - box.ymin))) : 1;
  const nPts = Math.round((Math.floor(wOut / spacing) + 1) * (Math.floor(hOut / spacing) + 1) * frac);
  const sqft = (box.xmax - box.xmin) * (box.ymax - box.ymin) * frac * (zone.unit === 'ft' ? 1 : (1200 / 3937 / 0.3048) ** 2);
  const acres = sqft / SQFT_PER_ACRE;
  state.siteAcres = acres;
  $('st-size').textContent = `${fmt(wOut, 0)} × ${fmt(hOut, 0)} ${u}`;
  $('sum-site').textContent = `${fmt(wOut, 0)} × ${fmt(hOut, 0)} ${u} · ${fmt(acres, acres < 10 ? 2 : 1)} ac`;
  $('st-area').textContent = `${fmt(acres, acres < 10 ? 2 : 1)} ac`;
  $('st-points').textContent = fmt(nPts, 0);
  const warns = [];
  if (acres > ACRES_HARD) warns.push(`This area is very large (${fmt(acres, 0)} acres). Draw a smaller site — the limit is ${fmt(ACRES_HARD, 0)} acres.`);
  else if (acres > ACRES_WARN) warns.push(`Large area (${fmt(acres, 0)} acres). Generation may be slow; a smaller boundary is recommended.`);
  if (nPts > MAX_POINTS_WARN) {
    // A short note right under the spacing, with a one-click fix: the finest spacing that stays under the limit.
    const better = OPTIONS[u].spacing.find(sp => sp > spacing && (Math.floor(wOut / sp) + 1) * (Math.floor(hOut / sp) + 1) * frac <= MAX_POINTS_WARN);
    $('pts-warn-text').textContent = nPts > MAX_POINTS_HARD ? `⚠ ${fmt(nPts, 0)} points — far too many to survey.${better ? '' : ' Draw a smaller site.'}`
      : `⚠ ${fmt(nPts, 0)} points — too detailed for Revit (keep under ~${fmt(MAX_POINTS_WARN, 0)}).`;
    $('pts-warn-fix').hidden = !better;
    if (better) { $('pts-warn-fix').textContent = `Use ${better}${OPTIONS[u].tick}`; $('pts-warn-fix').dataset.sp = String(better); }
    $('pts-warn').hidden = false; $('st-points').classList.add('over');
  }
  if (warns.length) showWarning(warns.join(' '));
  $('generate').disabled = acres > ACRES_HARD || nPts > MAX_POINTS_HARD;
}

$('pts-warn-fix').addEventListener('click', e => { const sp = e.currentTarget.dataset.sp; if (!sp) return; $('spacing').value = sp; $('spacing').dispatchEvent(new Event('change')); });

function showWarning(msg) {
  const el = $('site-warning');
  el.textContent = msg;
  el.hidden = false;
}

// ---------- Generate ----------
function setStatus(msg, isError = false) {
  const el = $('status');
  el.textContent = msg;
  el.classList.toggle('error', isError);
}

$('generate').addEventListener('click', async () => {
  const btn = $('generate');
  btn.disabled = true;
  try {
    await generate();
  } catch (err) {
    console.error(err);
    setStatus(err.message || String(err), true);
  } finally {
    btn.disabled = !state.rect;
  }
});

/** The building source used for the surface: the one shown on the map for a reopened project, else the most detailed. */
function pickBuildingKey(c, failed) {
  const order = ['bldgBest', 'bldgMs', 'bldgOsm', 'buildings'];
  const len = k => (k === 'buildings' ? c.buildings : c[k] || []).length;
  const ok = order.filter(k => !failed?.[k] && len(k) > 0);
  return (state.keepLayers && ok.find(k => visibility[k])) || ok[0] || null;
}
/** Set every grid node inside a footprint to that building's target elevation. */
function burnBuildings(g, list, targets) {
  list.forEach((b, n) => {
    const t = targets[n];
    const f = typeof t === 'function' ? t : null; // per-point height (lidar roof surface)
    if (!f && !Number.isFinite(t)) return;
    const R = b.ring;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of R) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const i0 = Math.max(0, Math.ceil((x0 - g.x0) / g.s)), i1 = Math.min(g.nx - 1, Math.floor((x1 - g.x0) / g.s));
    const j0 = Math.max(0, Math.ceil((y0 - g.y0) / g.s)), j1 = Math.min(g.ny - 1, Math.floor((y1 - g.y0) / g.s));
    for (let j = j0; j <= j1; j++) {
      const y = g.y0 + j * g.s;
      // Crossings of this row with the ring (even-odd fill).
      const xs = [];
      for (let a = 0, k = R.length - 1; a < R.length; k = a++) {
        const [ax, ay] = R[a], [bx, by] = R[k];
        if ((ay > y) !== (by > y)) xs.push(ax + (y - ay) / (by - ay) * (bx - ax));
      }
      xs.sort((p, q) => p - q);
      for (let m = 0; m + 1 < xs.length; m += 2) {
        const ia = Math.max(i0, Math.ceil((xs[m] - g.x0) / g.s)), ib = Math.min(i1, Math.floor((xs[m + 1] - g.x0) / g.s));
        for (let i = ia; i <= ib; i++) { const v = f ? f(g.x0 + i * g.s, y) : t; if (Number.isFinite(v)) g.z[j * g.nx + i] = v; }
      }
    }
  });
}

async function generate() {
  const c = state.rect.getBounds().getCenter();
  const zone = selectedZone() || fallbackZoneFor(c.lng, c.lat);
  if (!zone) throw new Error('No State Plane zone selected.');
  const p = projector(zone);
  const u = units();
  const nativePerM = zoneUnitsPerMeter(zone);
  const toOut = u === 'ft' ? 1 : 1 / nativePerM;        // native XY -> output XY
  const zPerM = u === 'ft' ? nativePerM : 1;             // DEM meters -> output Z
  const spacingOut = Number($('spacing').value);
  const interval = Number($('interval').value);
  const box = siteBox(zone);
  const sNative = spacingOut / toOut;

  // Lon/lat extent of the grid box (densified), plus a margin of a few DEM pixels.
  const ll = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    ll.push(p.inv([box.xmin + (box.xmax - box.xmin) * t, box.ymin]), p.inv([box.xmin + (box.xmax - box.xmin) * t, box.ymax]),
      p.inv([box.xmin, box.ymin + (box.ymax - box.ymin) * t]), p.inv([box.xmax, box.ymin + (box.ymax - box.ymin) * t]));
  }
  const margin = 0.00006;
  const bbox = [Math.min(...ll.map(q => q[0])) - margin, Math.min(...ll.map(q => q[1])) - margin,
    Math.max(...ll.map(q => q[0])) + margin, Math.max(...ll.map(q => q[1])) + margin];

  // Fetch every context layer up front; the map's Layers panel decides what is shown and exported.
  const inArkansas = /^arkansas/i.test(zone.state);
  const wantB = true, wantR = true, wantF = true, wantP = inArkansas;
  const ctxFetch = (wantB || wantR || wantP || wantF)
    ? Promise.allSettled([
      wantB ? fetchBuildings(bbox) : Promise.resolve([]),
      wantR ? fetchRoadsAny(bbox) : Promise.resolve({ roads: [], source: '' }),
      wantP ? fetchParcels(bbox) : Promise.resolve([]),
      wantF ? fetchFlood(bbox) : Promise.resolve(null),
      fetchBuildingsMs(bbox),
      fetchBuildingsOsm(bbox),
      inArkansas ? fetchArdotWidths(bbox) : Promise.resolve([]),
      fetchOsmAreas(bbox),
    ])
    : null;
  // City zoning, where a city's map is hosted with the app or published as a layer (Searcy, Hot Springs so far); null elsewhere.
  const zonFetch = ctxFetch ? fetchZoning(bbox).then(v => ({ value: v }), e => ({ error: e })) : null;
  // Water / sewer / storm where a city or county publishes them (Pulaski County, Fayetteville, Conway so far).
  const utilFetch = ctxFetch ? fetchUtilities(bbox).then(v => ({ value: v }), e => ({ error: e })) : null;
  const dem = await fetchElevation(bbox, 1, msg => setStatus(msg));

  setStatus('Building point grid…');
  await tick();
  const zAt = (x, y) => sample(dem, ...p.inv([x, y])) * zPerM;
  const pts = buildGrid(box, sNative, zAt);
  let pStats = gridStats(pts);

  setStatus('Tracing contours…');
  await tick();
  const cellsBudget = 1.2e6;
  const area = (box.xmax - box.xmin) * (box.ymax - box.ymin);
  // Contours are traced on their own grid (~3 ft / 1 m, or the point spacing if finer), capped for speed.
  const cTarget = u === 'ft' ? 3 : nativePerM;
  const cNative = Math.max(Math.min(sNative, cTarget), Math.sqrt(area / cellsBudget));
  let cgrid = buildGrid(box, cNative, zAt);
  if ($('smooth').checked) {
    const demPxNative = Math.max(dem.pixelMeters.x, dem.pixelMeters.y) * nativePerM;
    cgrid = smooth(cgrid, Math.max(0.8, demPxNative / cNative));
  }
  // Polygon boundary: everything outside it is dropped (no CSV points, no contours, no design surface).
  const mask = siteMask(zone);
  let maskedPts = 0;
  if (mask) { maskedPts = maskGrid(pts, mask); maskGrid(cgrid, mask); pStats = gridStats(pts); }
  let cStats = gridStats(cgrid);
  let levels = contourLevels(cStats.min, cStats.max, interval);
  let contours = contourLines(cgrid, levels);

  let context = null;
  let floodFailed = false, parcelsFailed = false, zoningFailed = false, utilFailed = false, bldgFailed = {}, widthsFailed = false, areasFailed = false;
  let roadsSource = '';
  const contextNotes = [];
  if (!inArkansas) contextNotes.push('Parcels are only available for sites in Arkansas (statewide data from the Arkansas GIS Office).');
  if (ctxFetch) {
    setStatus('Adding site context…');
    const [bRes, rRes, pRes, fRes, msRes, osmRes, wRes, aRes] = await ctxFetch;
    if (aRes.status === 'rejected') contextNotes.push(aRes.reason?.message || String(aRes.reason));
    areasFailed = aRes.status === 'rejected';
    if (wRes.status === 'rejected') contextNotes.push(wRes.reason?.message || String(wRes.reason));
    widthsFailed = wRes.status === 'rejected';
    if (bRes.status === 'rejected') contextNotes.push(`USA Structures footprints unavailable: ${bRes.reason?.message || bRes.reason}`);
    for (const r of [msRes, osmRes]) if (r.status === 'rejected') contextNotes.push(r.reason?.message || String(r.reason));
    bldgFailed = { buildings: bRes.status === 'rejected', bldgMs: msRes.status === 'rejected', bldgOsm: osmRes.status === 'rejected' };
    if (rRes.status === 'rejected') contextNotes.push(`Roads unavailable: ${rRes.reason?.message || rRes.reason}`);
    else if (rRes.value.note) contextNotes.push(rRes.value.note);
    roadsSource = rRes.status === 'fulfilled' ? rRes.value.source : '';
    context = prepareContext(
      { buildings: bRes.status === 'fulfilled' ? bRes.value : [], roads: rRes.status === 'fulfilled' ? rRes.value.roads : [] },
      { fwd: p.fwd, box, zAt, nativePerM, zPerM });
    // Other footprint sources go through the same projection / draping.
    context.bldgMs = prepareContext({ buildings: msRes.status === 'fulfilled' ? msRes.value : [] }, { fwd: p.fwd, box, zAt, nativePerM, zPerM }).buildings;
    Object.assign(context, prepareOsmAreas(aRes.status === 'fulfilled' ? aRes.value : null, { fwd: p.fwd, box, zAt, nativePerM }));
    context.areasSource = aRes.status === 'fulfilled' ? aRes.value : null;
    context.widths = prepareWidths(wRes.status === 'fulfilled' ? wRes.value : [], { fwd: p.fwd, box, zAt, nativePerM, ftToNative: nativePerM * 0.3048 });
    context.bldgOsm = prepareContext({ buildings: osmRes.status === 'fulfilled' ? osmRes.value : [] }, { fwd: p.fwd, box, zAt, nativePerM, zPerM }).buildings;
    // One layer from all three: hand-mapped OSM outlines first, then Microsoft, then FEMA; heights borrowed across.
    context.bldgBest = combineBuildings(context);
    if (pRes.status === 'rejected') contextNotes.push(pRes.reason?.message || String(pRes.reason));
    if (fRes.status === 'rejected') contextNotes.push(`${fRes.reason?.message || fRes.reason} — flood zones are NOT included; generate again to retry.`);
    floodFailed = fRes.status === 'rejected';
    parcelsFailed = pRes.status === 'rejected';
    // BFE values from FEMA are in their own unit (normally feet, NAVD88); convert to the output Z unit.
    const bfeToOut = (v, unit) => {
      const meters = /met/i.test(unit) ? v : v * 1200 / 3937;
      return meters * zPerM;
    };
    const zRes = await zonFetch;
    if (zRes.error) contextNotes.push(zRes.error.message || String(zRes.error));
    zoningFailed = !!zRes.error;
    const uRes = await utilFetch;
    if (uRes.error) contextNotes.push(uRes.error.message || String(uRes.error));
    else if (uRes.value?.failed.length) contextNotes.push(`${uRes.value.src.area} utilities: no answer for ${uRes.value.failed.join(', ').toLowerCase()} — not shown.`);
    utilFailed = !!uRes.error;
    Object.assign(context, prepareOverlays(
      { parcels: pRes.status === 'fulfilled' ? pRes.value : [], flood: fRes.status === 'fulfilled' ? fRes.value : null, zoning: zRes.value || null, utilities: uRes.value || null },
      { fwd: p.fwd, box, zAt, nativePerM, bfeToOut }));
    context.zoningSrc = zRes.value?.src || (zRes.error ? { failed: true } : null);
    context.utilSrc = uRes.value?.src || null;
    // Each parcel takes the district at a point inside it (its label point, else the middle of its outline).
    if (context.zoning.length) for (const pc of context.parcels) {
      let q = pc.label;
      if (!q && pc.rings[0]?.length) { let x = 0, y = 0; for (const c of pc.rings[0]) { x += c[0]; y += c[1]; } q = { x: x / pc.rings[0].length, y: y / pc.rings[0].length }; }
      pc.zone = q ? zoneAt(context, q.x, q.y) : null;
    }
    // Flood-zone hatching as real linework: floodway cross-hatched, other SFHA zones single hatch,
    // shaded X (0.2% chance) sparse. Spacing scales with the site so the pattern reads at any size.
    const hs = Math.max(Math.max(box.xmax - box.xmin, box.ymax - box.ymin) / 70, 4 * nativePerM / 3.2808);
    for (const z of context.floodZones) {
      if (!z.sfha && !z.shadedX) { z.hatch = []; continue; }
      const angles = z.floodway ? [45, 135] : [45];
      const sp = z.shadedX ? hs * 2.2 : hs;
      z.hatch = angles.flatMap(a => hatchPolygon(z.rings, a, sp, box));
      z.hatch3d = z.hatch.map(seg => densify(seg, 1.5 * nativePerM).map(([x, y]) => [x, y, zAt(x, y)]).filter(q => Number.isFinite(q[2]))).filter(l => l.length > 1);
    }
    await tick();
  }

  // Optional: building heights and roof shapes measured in the USGS lidar point cloud.
  let lidarInfo = null;
  if ($('bldg-lidar').checked && context) {
    try {
      // Only the lidar near buildings (12 m around each footprint, for the ground beside it) is downloaded.
      const lidList = ['bldgBest', 'buildings', 'bldgMs', 'bldgOsm'].filter(k => k === 'bldgBest' || visibility[k])
        .flatMap(k => (k === 'buildings' ? context.buildings : context[k]) || []);
      const pad = 12 * nativePerM;
      const focus = lidList.filter(b => b.ring?.length).map(b => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const [x, y] of b.ring) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        const a = p.inv([x0 - pad, y0 - pad]), c = p.inv([x1 + pad, y1 + pad]);
        return [Math.min(a[0], c[0]), Math.min(a[1], c[1]), Math.max(a[0], c[0]), Math.max(a[1], c[1])];
      });
      if (!focus.length) throw new Error('no buildings on this site');
      const lid = await loadLidar(bbox, p.fwd, msg => setStatus(msg), focus);
      setStatus('Fitting roofs to the lidar…');
      await tick();
      lidarInfo = { cellFt: Number($('bldg-lidar-res').value) || 1, name: lid.name, year: lid.year, n: lid.n, mb: lid.mb, hasBuildingClass: lid.hasBuildingClass, counts: {} };
      // The combined layer always; the single-source layers only if they are switched on (saves time).
      for (const k of ['bldgBest', 'buildings', 'bldgMs', 'bldgOsm']) {
        if (k !== 'bldgBest' && !visibility[k]) continue;
        const list = k === 'buildings' ? context.buildings : context[k];
        if (list?.length) lidarInfo.counts[k] = await applyLidar(list, lid, { zAt, zPerM, nativePerM, cellFt: Number($('bldg-lidar-res').value) || 1, style: massStyle(), tris: triangulate });
      }
    } catch (err) {
      console.error(err);
      lidarInfo = { error: err.message || String(err) };
      contextNotes.push(`Lidar building heights unavailable: ${lidarInfo.error}. Buildings use their dataset heights.`);
    }
  }

  // Existing trees found in the lidar canopy (a lighter whole-site read: ~1–2 points per m² is enough for crowns).
  if ($('trees-lidar').checked && context) {
    try {
      const lidT = await loadLidar(bbox, p.fwd, msg => setStatus(msg.replace('Reading lidar', 'Reading lidar for trees')), null, { maxSpacing: 0.7 });
      setStatus('Finding trees in the lidar canopy…');
      await tick();
      const rings = ['bldgBest', 'buildings', 'bldgMs', 'bldgOsm'].flatMap(k => ((k === 'buildings' ? context.buildings : context[k]) || []).map(b => b.ring)).filter(r => r?.length > 2);
      const T = findTrees(lidT, box, nativePerM, rings);
      context.trees = T.trees.map(t => ({ x: t.x, y: t.y, z: zAt(t.x, t.y), h: t.h * zPerM, hM: t.h, r: t.r * nativePerM, rM: t.r, ev: t.ev, e: t.e, ang: t.ang, ox: (t.ox || 0) * nativePerM, oy: (t.oy || 0) * nativePerM })).filter(t => Number.isFinite(t.z));
      context.treeInfo = { name: lidT.name, year: lidT.year, canopy: T.canopy, hasGround: T.hasGround, mb: lidT.mb };
    } catch (err) {
      console.error(err);
      context.trees = [];
      context.treeInfo = { error: err.message || String(err) };
      contextNotes.push(`Trees from lidar unavailable: ${context.treeInfo.error}.`);
    }
  }

  // Clean massing: every building without lidar massing gets a squared-up footprint extruded to its height.
  if (context && massStyle() === 'clean') {
    for (const k of ['bldgBest', 'buildings', 'bldgMs', 'bldgOsm']) {
      for (const b of (k === 'buildings' ? context.buildings : context[k]) || []) {
        if (b.mass || !b.ring || b.ring.length < 3) continue;
        const ring = orthogonalize(b.ring, 0.6 * nativePerM);
        b.mass = prismMass(ring, b.base, b.top, triangulate);
        b.massRing = ring;
      }
    }
  }

  // Optional: existing buildings burned into the surface (flat pads at an assumed floor, or raised to the roof).
  let bldgSurface = null;
  const bmode = $('bldg-mode').value;
  if (bmode !== 'off' && context) {
    const key = pickBuildingKey(context, bldgFailed);
    const list = key ? (key === 'buildings' ? context.buildings : context[key]) : [];
    if (list.length) {
      setStatus('Adding buildings to the surface…');
      await tick();
      const ftOut = u === 'ft' ? 1 : 0.3048;
      const ffe = (Number($('bldg-ffe').value) || 0) * ftOut, hAss = (Number($('bldg-h').value) || 15) * ftOut;
      const targets = list.map(b => {
        if (bmode === 'block') return b.roofAt || (b.heightKnown ? b.top : b.base + hAss);
        let hi = -Infinity;
        for (const [x, y] of densify([...b.ring, b.ring[0]], nativePerM)) { const z = zAt(x, y); if (z > hi) hi = z; }
        return hi + ffe;
      });
      burnBuildings(pts, list, targets);
      burnBuildings(cgrid, list, targets);
      if (mask) { maskGrid(pts, mask); maskGrid(cgrid, mask); }
      pStats = gridStats(pts);
      cStats = gridStats(cgrid);
      levels = contourLevels(cStats.min, cStats.max, interval);
      contours = contourLines(cgrid, levels);
      bldgSurface = { mode: bmode, key, count: list.length, known: list.filter(b => b.heightKnown).length,
        label: BUILDING_SOURCES.find(s => s.key === key)?.short || key, ffe: Number($('bldg-ffe').value) || 0, h: Number($('bldg-h').value) || 15 };
    }
  }

  setStatus('Fetching aerial imagery…');
  const { bitmap: imagery, credit: imageryCredit, src: imagerySrc, how: imageryHow, notes: imageryNotes, probe: imageryProbe } = await fetchImagery(zone, box);

  const conv = convergence(zone, c.lng, c.lat);
  const shade = hillshade(cgrid, 1 / toOut); // z (output units) -> native XY units
  const base = baseFor(zone, toOut, pts);
  const now = new Date();
  const site = {
    zone, units: u, toOut, zPerM, spacingOut, interval, box, pts, pStats, grid: cgrid, stats: cStats, shade,
    contours, context, contextNotes, roadsSource, lidar: lidarInfo, ctxInclude: { b: wantB, r: wantR, p: wantP, f: wantF }, floodFailed, parcelsFailed, zoningFailed, utilFailed, bldgFailed, widthsFailed, areasFailed, imagery, imageryCredit, imagerySrc, imageryHow, imageryNotes, imageryProbe, bldgSurface, mask, maskedPts, convergence: conv, outUnit: u, dem, base, center: c, generated: now, bbox,
    tinted: false,
  };
  site.meta = buildMeta(site);
  state.result = site;
  sketch.onSite(site, sketchPending); sketchPending = null;
  // Options belong to one site: a different site (not a project being opened) starts a fresh list.
  try { const key = sketch._sk.key; if (!PROJ.opening && optSiteKey && optSiteKey !== key) OPTS.reset(); optSiteKey = key; } catch { /* (not set up yet) */ }

  showResults(site);
  drawContoursOnMap(site);
  dzEnsure();   // the design (grading, removals) loads with the site — Sketch builds on the proposed ground
  applyOrigin();
  drawUnderlayThumb();
  renderPreview();
  v3Dirty();
  flowKick();
  imgUi();
  siteImgDraw();
  revitSiteChanged();
  const missing = pStats.missing - maskedPts;
  setStatus(missing
    ? `Done, but ${fmt(missing, 0)} grid points had no elevation data and were left out of the CSV/DXF.`
    : `Done — ${fmt(pts.nx * pts.ny - pStats.missing, 0)} points, ${levels.length} contour levels.`);
}

const tick = () => new Promise(r => setTimeout(r, 0));

/**
 * Imagery choice: id = 'auto', a source id (catalog or a flight found at a site), or 'custom' (pasted URL);
 * prefer = 'sharp' (most detail) or 'new' (newest source at most 1.5× coarser than the sharpest);
 * states = local catalogs to check (state codes).
 */
const imgChoice = { id: 'auto', custom: '', prefer: 'sharp', states: STATE_LIST.map(s => s.code) };
try {
  imgChoice.id = localStorage.getItem('c2r-imgsrc') || 'auto';
  imgChoice.custom = localStorage.getItem('c2r-imgcustom') || '';
  imgChoice.prefer = localStorage.getItem('c2r-imgprefer') === 'new' ? 'new' : 'sharp';
  const st = JSON.parse(localStorage.getItem('c2r-imgstates') || 'null');
  if (Array.isArray(st)) imgChoice.states = st.filter(c => STATE_LIST.some(s => s.code === c));
} catch { /* ignore */ }

// Probe results per site (sources checked, coverage, measured detail). Kept for the session and, without the
// pixels, in localStorage for a week so reopening a project doesn't re-check every service.
const PROBE_TTL = 7 * 864e5;
const probeMem = new Map();
const probeKey = (zone, box) => `${zone.code}|${[box.xmin, box.ymin, box.xmax, box.ymax].map(v => Math.round(v)).join(',')}|${imgChoice.states.join('+')}|${imgChoice.custom}`;
function probeLoad(key) {
  if (probeMem.has(key)) return probeMem.get(key);
  try {
    const all = JSON.parse(localStorage.getItem('c2r-imgprobe') || '{}');
    const e = all[key];
    if (e && Date.now() - e.t < PROBE_TTL) {
      for (const r of e.p.results) r.src = registerSource(r.src);
      probeMem.set(key, e.p);
      return e.p;
    }
  } catch { /* ignore */ }
  return null;
}
function probeSave(key, p) {
  probeMem.set(key, p);
  try {
    const all = JSON.parse(localStorage.getItem('c2r-imgprobe') || '{}');
    for (const k of Object.keys(all)) if (Date.now() - all[k].t > PROBE_TTL) delete all[k];
    all[key] = { t: Date.now(), p: { ...p, order: undefined } };
    const keys = Object.keys(all).sort((a, b) => all[b].t - all[a].t);
    for (const k of keys.slice(20)) delete all[k];
    localStorage.setItem('c2r-imgprobe', JSON.stringify(all));
  } catch { /* ignore */ }
}
function probeForget(zone, box) {
  const key = probeKey(zone, box);
  probeMem.delete(key);
  try { const all = JSON.parse(localStorage.getItem('c2r-imgprobe') || '{}'); delete all[key]; localStorage.setItem('c2r-imgprobe', JSON.stringify(all)); } catch { /* ignore */ }
}

/** Check the imagery sources at this site (cached), then return the order to try them in. */
async function imgPlanFor(zone, box) {
  const key = probeKey(zone, box);
  let p = probeLoad(key);
  if (!p) {
    setStatus('Checking aerial imagery sources…');
    const c = await imgCandidates(zone, box, { states: imgChoice.states, custom: customSource(imgChoice.custom) });
    p = await imgProbe(zone, box, c.list, {
      onProgress: (d, n, stage) => setStatus(stage === 'coverage'
        ? `Checking which imagery sources cover the site (${d} of ${n})…` : `Measuring detail in each source (${d} of ${n})…`),
    });
    p.notes = c.notes;
    p.checked = new Date().toISOString();
    probeSave(key, p);
  }
  const steps = imgRank(p.results, imgChoice.prefer);
  // Sources that failed only with an error may answer on a second try; they go last. Blank ones never.
  for (const r of p.results) if (r.status === 'error') steps.push([r.src, r.how]);
  const first = [];
  if (imgChoice.id === 'custom') {
    const cs = p.results.filter(r => r.src.id === 'custom').map(r => [r.src, r.how]);
    first.push(...(cs.length ? cs : customSource(imgChoice.custom) ? [[customSource(imgChoice.custom), 'export']] : []));
  } else if (imgChoice.id !== 'auto') {
    const mine = p.results.filter(r => r.src.id === imgChoice.id).sort((a, b) => (a.status === 'ok' ? 0 : 1) - (b.status === 'ok' ? 0 : 1)).map(r => [r.src, r.how]);
    const s0 = sourceById(imgChoice.id);
    if (mine.length) first.push(...mine);
    else if (s0) first.push([s0, s0.kind === 'tiles' ? 'tiles' : 'export']);
  }
  const seen = new Set();
  const order = [...first, ...steps].filter(([q, h]) => { const k = `${q.id}:${h}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return { order, probe: p };
}

/** A fetched image that is mostly blank (no photos there after all) is thrown away. */
function blankCheck(canvas) {
  const f = emptyFraction(canvas);
  if (f > 0.15) { canvas.width = canvas.height = 0; throw new Error(`came back ${Math.round(f * 100)} % blank`); }
  return canvas;
}

/** Site imagery for the map preview, PNG and 3D view: about 0.5 ft/px, at most 4096 px on the long side. */
async function fetchImagery(zone, box) {
  const nativePerFt = zoneUnitsPerMeter(zone) * 0.3048;
  const wFt = (box.xmax - box.xmin) / nativePerFt, hFt = (box.ymax - box.ymin) / nativePerFt;
  const ftPerPx = Math.max(0.5, Math.max(wFt, hFt) / 4096);
  const W = Math.max(1, Math.round(wFt / ftPerPx)), H = Math.max(1, Math.round(hFt / ftPerPx));
  const notes = [];
  let plan;
  try { plan = await imgPlanFor(zone, box); }
  catch (e) { notes.push(`Checking sources failed: ${e.message || e}`); plan = { order: [], probe: null }; }
  for (const [src, how] of plan.order) {
    try {
      setStatus(`Fetching aerial imagery — ${src.label}…`);
      const canvas = blankCheck(await fetchBox(src, how, zone, box, W, H, {
        onTile: (d, n) => { if (n > 1) setStatus(`Fetching aerial imagery — ${src.label} (${d} of ${n})…`); },
      }));
      return { bitmap: canvas, credit: src.credit, src, how, notes, probe: plan.probe };
    } catch (e) { notes.push(`${src.label}${how === 'tiles' && src.kind !== 'tiles' ? ' (tiles)' : ''}: ${e.message || 'failed'}`); }
  }
  return { bitmap: null, credit: '', src: null, how: null, notes, probe: plan.probe };
}
/** The probe row for the source a site ended up using. */
const imgRow = site => site?.imageryProbe?.results.find(r => site.imagerySrc && r.src.id === site.imagerySrc.id && r.how === site.imageryHow) || null;
const AERIAL_RES = [
  { v: 0, label: 'Maximum detail (about 0.25 ft/px)' },
  { v: 0.5, label: '0.5 ft/px' },
  { v: 1, label: '1 ft/px' },
  { v: 2, label: '2 ft/px (small file)' },
];
const AERIAL_MAX_PX = 64e6;   // total pixels (~8000 x 8000) — keeps the browser and Revit responsive
const AERIAL_TILE = 2048;     // per-request size; the services allow 4096 but smaller requests are far more reliable
let aerialRes = (() => { try { const v = parseFloat(localStorage.getItem('c2r-aerial-res')); return AERIAL_RES.some(o => o.v === v) ? v : 0; } catch { return 0; } })();

/**
 * Clean aerial for Revit/CAD: the site box exactly, grid-north up, at the chosen resolution.
 * Large images are requested as a grid of tiles in the State Plane zone and stitched, so pixels line up exactly.
 * Cached per generated site and resolution. Returns { blob, w, h, credit, ftPerPx }.
 */
async function fetchAerialExport(site) {
  if (site._aerial && site._aerial.res === aerialRes && site._aerial.rot === (site.rot || 0)) return site._aerial;
  const { zone, box } = site;
  const toReq = zone.note ? 1 / zoneUnitsPerMeter(zone) : 1;
  const w = box.xmax - box.xmin, h = box.ymax - box.ymin;
  const nativePerFt = zoneUnitsPerMeter(zone) * 0.3048;
  const wFt = w / nativePerFt, hFt = h / nativePerFt;
  let ftPerPx = aerialRes || 0.25;
  if ((wFt / ftPerPx) * (hFt / ftPerPx) > AERIAL_MAX_PX) ftPerPx = Math.sqrt(wFt * hFt / AERIAL_MAX_PX);
  const W = Math.max(1, Math.round(wFt / ftPerPx)), H = Math.max(1, Math.round(hFt / ftPerPx));
  const fails = [];
  // The source that served the map imagery first, then the usual order.
  const steps = (await imgPlanFor(zone, box)).order;
  if (site.imagerySrc) { const i = steps.findIndex(([q, h]) => q.id === site.imagerySrc.id && h === site.imageryHow); if (i > 0) steps.unshift(...steps.splice(i, 1)); }
  for (const [src, how] of steps) {
    let canvas;
    try {
      canvas = blankCheck(await fetchBox(src, how, zone, box, W, H, { tile: AERIAL_TILE, onTile: (d, n) => setStatus(`Downloading aerial (${src.label}) — ${d} of ${n}…`) }));
    } catch (e) { fails.push(src.label); continue; }
    let out = canvas, OW = W, OH = H;
    if (site.rot) {
      setStatus('Turning aerial to project north…');
      out = rotateToProject(site, canvas, W, H);
      OW = out.width; OH = out.height;
      canvas.width = canvas.height = 0;
    }
    setStatus('Saving aerial JPG…');
    const blob = await new Promise(res => out.toBlob(res, 'image/jpeg', 0.92));
    out.width = out.height = 0;
    if (!blob) throw new Error('image too large for this browser — choose a coarser aerial resolution');
    site._aerial = { blob, w: OW, h: OH, credit: src.credit, ftPerPx: wFt / W, res: aerialRes, rot: site.rot || 0 };
    setStatus(`Aerial: ${fmt(OW, 0)} × ${fmt(OH, 0)} px, ${(wFt / W).toFixed(2)} ft/px${site.rot ? ', turned to project north' : ''}.`);
    return site._aerial;
  }
  throw new Error('aerial imagery service did not respond');
}

/**
 * Redraw a grid-north-up site image (W x H px covering site.box) so project north is up, on a white canvas
 * exactly covering aerialExtent(site). Each source pixel is mapped with one affine transform, so the result
 * lines up with the DXF frame and world file to the pixel.
 */
function rotateToProject(site, src, W, H) {
  const e = aerialExtent(site);
  const b = site.box, t = site.toOut;
  const sx = (b.xmax - b.xmin) * t / W, sy = (b.ymax - b.ymin) * t / H; // output units per source pixel
  let px = Math.min(sx, sy);
  let OW = Math.ceil(e.w / px), OH = Math.ceil(e.h / px);
  const cap = AERIAL_MAX_PX * 1.6;
  if (OW * OH > cap) { const k = Math.sqrt(OW * OH / cap); OW = Math.ceil(OW / k); OH = Math.ceil(OH / k); }
  const pX = e.w / OW, pY = e.h / OH;
  const r = site.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const bx0 = b.xmin * t - site.base[0], by1 = b.ymax * t - site.base[1]; // pre-rotation NW corner
  const out = document.createElement('canvas');
  out.width = OW; out.height = OH;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, OW, OH);
  ctx.imageSmoothingQuality = 'high';
  // Source pixel (i, j) -> output pixel: see outXY for the rotation, rows count down from the north edge.
  ctx.setTransform(c * sx / pX, -s * sx / pY, s * sy / pX, c * sy / pY,
    (c * bx0 - s * by1 - e.x0) / pX, (e.y1 - s * bx0 - c * by1) / pY);
  ctx.drawImage(src, 0, 0);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  return out;
}

{
  const sel = $('aerial-res');
  sel.innerHTML = AERIAL_RES.map(o => `<option value="${o.v}"${o.v === aerialRes ? ' selected' : ''}>${o.label}</option>`).join('');
  sel.addEventListener('change', () => {
    aerialRes = parseFloat(sel.value);
    try { localStorage.setItem('c2r-aerial-res', String(aerialRes)); } catch { /* ignore */ }
  });
}

// ---------- Underlay processing (desaturate + wash toward white) ----------
// Colour >100% boosts saturation to offset the wash (USGS imagery is already muted).
const UL_DEFAULT = { sat: 110, wash: 40 };
const ulSettings = (() => { try { return { ...UL_DEFAULT, ...JSON.parse(localStorage.getItem('c2r-underlay2') || '{}') }; } catch { return { ...UL_DEFAULT }; } })();

/** In-place: keep `sat` of the colour (0..1 around luminance), then blend `wash` (0..1) toward white. */
function underlayPixels(data, sat, wash) {
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const y = 0.299 * r + 0.587 * g + 0.114 * b;
    const c = v => 255 - (255 - Math.max(0, Math.min(255, y + (v - y) * sat))) * (1 - wash);
    data[i] = c(r); data[i + 1] = c(g); data[i + 2] = c(b);
  }
}

async function makeUnderlayBlob(blob) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(bmp, 0, 0);
  bmp.close?.();
  const img = ctx.getImageData(0, 0, c.width, c.height);
  underlayPixels(img.data, ulSettings.sat / 100, ulSettings.wash / 100);
  ctx.putImageData(img, 0, 0);
  return new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
}

function drawUnderlayThumb() {
  $('ul-sat-v').textContent = `${ulSettings.sat}%`;
  $('ul-wash-v').textContent = `${ulSettings.wash}%`;
  const c = $('underlay-thumb'), ctx = c.getContext('2d');
  const src = state.result?.imagery;
  ctx.clearRect(0, 0, c.width, c.height);
  if (!src) return;
  // Fit the site image into the thumbnail, then draw a few sample lines so readability can be judged.
  const k = Math.max(c.width / src.width, c.height / src.height);
  ctx.drawImage(src, (c.width - src.width * k) / 2, (c.height - src.height * k) / 2, src.width * k, src.height * k);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  underlayPixels(img.data, ulSettings.sat / 100, ulSettings.wash / 100);
  ctx.putImageData(img, 0, 0);
  ctx.strokeStyle = '#111'; ctx.lineWidth = 1;
  ctx.strokeRect(30, 22, 50, 34);
  ctx.beginPath(); ctx.moveTo(8, 75); ctx.bezierCurveTo(40, 60, 70, 85, 112, 66); ctx.stroke();
  ctx.fillStyle = '#111'; ctx.font = '600 9px system-ui, sans-serif'; ctx.fillText('BLDG A', 38, 43);
}

for (const [id, key] of [['ul-sat', 'sat'], ['ul-wash', 'wash']]) {
  $(id).value = ulSettings[key];
  $(id).addEventListener('input', e => {
    ulSettings[key] = Number(e.target.value);
    try { localStorage.setItem('c2r-underlay2', JSON.stringify(ulSettings)); } catch { /* ignore */ }
    drawUnderlayThumb();
  });
}
$('ul-reset').addEventListener('click', () => {
  Object.assign(ulSettings, UL_DEFAULT);
  $('ul-sat').value = ulSettings.sat; $('ul-wash').value = ulSettings.wash;
  try { localStorage.removeItem('c2r-underlay2'); } catch { /* ignore */ }
  drawUnderlayThumb();
});

/** Image extents in output coordinates (same frame as the CSV/DXF, after any local origin). */
function aerialExtent(site) {
  // With a rotation the image is turned to project north, so its frame is the box around the rotated site.
  const b = site.box;
  const cs = [[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmax, b.ymax], [b.xmin, b.ymax]].map(([x, y]) => outXY(site, x, y));
  const x0 = Math.min(...cs.map(q => q[0])), x1 = Math.max(...cs.map(q => q[0]));
  const y0 = Math.min(...cs.map(q => q[1])), y1 = Math.max(...cs.map(q => q[1]));
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

/** ESRI world file (.jgw): pixel size and the centre of the upper-left pixel, in output coordinates. */
function makeWorldFile(site, img) {
  const e = aerialExtent(site);
  const px = e.w / img.w, py = e.h / img.h;
  return [px, 0, 0, -py, e.x0 + px / 2, e.y1 - py / 2].map(v => v.toFixed(6)).join('\r\n') + '\r\n';
}

function buildMeta(site) {
  const z = site.zone;
  const u = site.units;
  const sources = site.dem.contributions.map(ct => `${ct.tier.label} (${fmt(ct.share * 100, ct.share < 0.995 ? 1 : 0)}%)`).join(', ');
  return {
    title: `Preliminary topography — ${fmtLatLon(site.center.lat, site.center.lng)}`,
    lines: [
      `Elevation: USGS 3DEP — ${sources}`,
      `Coordinates: NAD83 State Plane ${z.name} (EPSG:${z.code})${u === 'm' ? ', meters' : `, ${zoneUnitLabel(z)}`}`,
      `Vertical datum: NAVD88, ${u === 'm' ? 'meters' : zoneUnitLabel(z)}`,
      `Contour interval: ${site.interval}${OPTIONS[u].tick} (index every ${site.interval * 5}${OPTIONS[u].tick})`,
      `Elevation range: ${fmt(site.pStats.min, 1)} – ${fmt(site.pStats.max, 1)} ${u}`,
      `North arrow: grid north; true north is ${fmt(Math.abs(site.convergence), 2)}° ${site.convergence >= 0 ? 'east' : 'west'} of grid north`,
      `Imagery: ${site.imagery ? site.imageryCredit + imgDetailNote(site) : 'not available — hillshade shown'}`,
      `Generated ${site.generated.toISOString().slice(0, 10)} by Contours to Revit ${VERSION}`,
      ...(site.context ? [[BUILDING_SOURCES.filter(b => (site.vis || { buildings: true })[b.key]).map(b => `Buildings: ${b.short} (${(site.context[b.key] || []).length})`).join('; '), (site.vis || {}).roads !== false && site.ctxInclude.r ? `Roads: ${site.roadsSource === 'tiger' ? 'US Census TIGER' : '© OpenStreetMap contributors'}` : '', (site.vis || {}).parcels !== false && site.ctxInclude.p ? 'Parcels: Arkansas GIS Office' : '', (site.vis || {}).flood !== false ? 'Flood: FEMA NFHL' : ''].filter(Boolean).join('; ')] : []),
    ],
  };
}

// ---------- Results UI ----------
function showResults(site) {
  $('dxf-units-note').innerHTML = `In Revit, set <strong>Import units: ${site.units === 'm' ? 'Meters' : 'Feet'}</strong> when linking the DXF (don't use Auto-Detect).`;
  $('step-results').hidden = false;
  const u = site.units;
  $('rs-min').textContent = `${fmt(site.pStats.min, 1)} ${u}`;
  $('rs-max').textContent = `${fmt(site.pStats.max, 1)} ${u}`;
  $('rs-points').textContent = fmt(site.pts.nx * site.pts.ny - site.pStats.missing, 0);
  // (masked nodes outside a polygon boundary count as missing, so this is the real point count)
  const src = $('source');
  const finest = site.dem.contributions[0]?.tier;
  let html = '<div style="margin-bottom:6px;font-weight:600;color:var(--ink)">Elevation source (USGS 3DEP)</div>';
  for (const ct of site.dem.contributions) {
    const coarse = ct.tier.key !== '1m';
    html += `<div class="tier${coarse ? ' coarse' : ''}"><span class="bar"><i style="width:${(ct.share * 100).toFixed(1)}%"></i></span>${escapeHtml(ct.tier.label)} — ${fmt(ct.share * 100, ct.share < 0.995 ? 1 : 0)}%</div>`;
  }
  if (finest && finest.key !== '1m') {
    html += `<div class="warn" style="margin-top:8px">1 m lidar is not available here. Using ${escapeHtml(finest.label)} — expect smoother, less detailed contours.</div>`;
  }
  html += `<div style="margin:10px 0 4px;font-weight:600;color:var(--ink)">Aerial imagery</div><div id="src-imagery">${imgUsedText(site)}</div>`;
  if (site.bldgSurface) {
    const b = site.bldgSurface;
    html += `<div class="warn" style="margin-top:8px">${b.count} ${escapeHtml(b.label)} buildings are in the surface — ${b.mode === 'pad' ? `flat pads at the highest adjacent ground + ${b.ffe} ft` : `raised to the roof (${b.known} with data heights, others ${b.h} ft)`}. Assumed, not surveyed.</div>`;
  }
  const items = site.dem.contributions.flatMap(ct => ct.items);
  if (items.length) {
    html += '<details><summary>Datasets &amp; collection dates</summary><ul>';
    for (const it of items) html += `<li>${escapeHtml(it.title)}${it.start || it.end ? ` — collected ${escapeHtml(dateRange(it.start, it.end))}` : ''}</li>`;
    html += '</ul></details>';
  }
  if (site.context) {
    const nb = site.context.buildings.length;
    const nh = site.context.buildings.filter(b => b.heightKnown).length;
    const nr = site.context.roads.filter(r => r.kind === 'road').length;
    const dates = [...new Set(site.context.buildings.map(b => b.imageDate).filter(Boolean))].sort();
    html += `<div style="margin:10px 0 4px;font-weight:600;color:var(--ink)">Site context</div>`;
    const np = site.context.roads.length - nr;
    if (site.ctxInclude.b) html += `<div>Footprints — USA Structures: ${nb}${dates.length ? ` (imagery ${escapeHtml(dates[0].slice(0, 4))}${dates.length > 1 && dates.at(-1).slice(0, 4) !== dates[0].slice(0, 4) ? '–' + escapeHtml(dates.at(-1).slice(0, 4)) : ''})` : ''}, ${nh} with heights · Microsoft: ${(site.context.bldgMs || []).length}, ${(site.context.bldgMs || []).filter(b => b.heightKnown).length} with estimated heights · OpenStreetMap: ${(site.context.bldgOsm || []).length}, ${(site.context.bldgOsm || []).filter(b => b.heightKnown).length} with heights</div>`;
    if (site.lidar) html += `<div>${lidarSummary(site, true)}</div>`;
    const ti = site.context.treeInfo;
    if (ti) html += `<div>${ti.error ? `Trees: not found (${escapeHtml(ti.error)})` : `${(site.context.trees || []).length} trees from USGS lidar ${escapeHtml(ti.name)} — ${Math.round(ti.canopy * 100)}% canopy cover${(() => { const n = (site.context.trees || []).filter(t => t.ev >= 0.6).length; return n ? `, ${n} likely evergreen (pine / cedar, from crown density — assumes a leaf-off flight)` : ''; })()}; positions, heights and crown spread are estimates`}</div>`;
    if (site.ctxInclude.r) html += `<div>${nr} road segment${nr === 1 ? '' : 's'}${np ? `, ${np} path${np === 1 ? '' : 's'}` : ''} (${site.roadsSource === 'tiger' ? 'US Census TIGER' : 'OpenStreetMap'}) — centerlines only; no source publishes pavement edges</div>`;
    if (site.ctxInclude.p) {
      const npc = site.context.parcels.length;
      html += `<div>${npc} parcel${npc === 1 ? '' : 's'} (Arkansas GIS Office)</div>`;
    }
    if (site.ctxInclude.f) {
      const fz = site.context.floodZones;
      const sfha = fz.filter(z => z.sfha);
      const zones = [...new Set(fz.map(z => z.zone + (z.floodway ? ' floodway' : z.shadedX ? ' (0.2%)' : '')))].sort();
      html += site.floodFailed
        ? ''
        : fz.length
        ? `<div>${sfha.length ? '<strong style="color:var(--warn)">Site is partly in a FEMA Special Flood Hazard Area.</strong> ' : ''}Flood zones: ${escapeHtml(zones.join(', '))}${site.context.bfes.length ? ` · ${site.context.bfes.length} BFE line${site.context.bfes.length === 1 ? '' : 's'}` : ''} (FEMA NFHL)</div>`
        : '<div>No mapped FEMA flood zones on this site (NFHL) — the area may be unmapped; check the FIRM panel.</div>';
    }
    if (site.context.utilSrc && (site.context.utilities || []).length) html += `<div>${site.context.utilities.length} utility items (${escapeHtml(site.context.utilSrc.area)}) — schematic records, approximate locations; not a locate.</div>`;
    for (const n of site.contextNotes) html += `<div class="warn" style="margin-top:6px">${escapeHtml(n)}</div>`;
  }
  src.innerHTML = html;
  document.querySelector('.tab[data-view="preview"]').disabled = false;
  document.querySelector('.tab[data-view="3d"]').disabled = false;
  document.querySelector('.tab[data-view="walk"]').disabled = false;
  $('flow-toggle').disabled = false; $('img-toggle').disabled = false;
  $('sun-toggle').disabled = false;
  $('wind-toggle').disabled = false;
}

// ---------- Layer visibility (map "Layers" panel drives the map, preview, PNG and DXF) ----------
const LAYERS = [
  { key: 'siteImage', label: 'Site aerial (sharper)', swatch: 'linear-gradient(135deg,#6b8f5e,#c9b98f)', note: 'map only' },
  { key: 'contours', label: 'Contours', swatch: '#ffb347' },
  ...BUILDING_SOURCES.map(b => ({ key: b.key, label: b.label, swatch: b.color })),
  { key: 'roads', label: 'Roads', swatch: '#ffe066' },
  { key: 'roadWidths', label: 'Road widths · ArDOT', swatch: '#fde68a' },
  { key: 'roadEdges', label: 'Road edges · ArDOT', swatch: '#facc15' },
  { key: 'streetAreas', label: 'Street surfaces · OSM', swatch: '#f59e0b' },
  { key: 'parking', label: 'Parking lots · OSM', swatch: '#cbd5e1' },
  { key: 'sidewalks', label: 'Sidewalks · OSM', swatch: '#f8fafc' },
  { key: 'trees', label: 'Trees · lidar', swatch: '#16a34a' },
  { key: 'parcels', label: 'Parcels', swatch: '#ff4fd8', hover: 'parcelInfo' },   // hover: the H switch — info card under the cursor (map and 3D)
  { key: 'parcelLabels', label: 'Parcel numbers', swatch: '#ffd1f5', sub: 'parcels' },   // labels of the parcels layer: only with it on
  { key: 'zoning', label: 'Zoning', swatch: '#b794f6', hover: 'zoningInfo' },
  { key: 'zoningFill', label: 'Zoning colours', swatch: 'linear-gradient(135deg,#ffaa00,#ff7f7f,#73ffdf)', sub: 'zoning' },
  { key: 'zoningParcels', label: 'Colour parcels by zoning', swatch: 'linear-gradient(135deg,#ffbf00,#ff00ff,#00ff00)', sub: 'zoning' },
  { key: 'zoningLabels', label: 'Zoning labels', swatch: '#e9d5ff', sub: 'zoning' },
  { key: 'flood', label: 'Flood zones', swatch: '#3b82f6', hover: 'floodInfo' },
  { key: 'utilWater', label: 'Water mains & hydrants', swatch: '#38bdf8', hover: 'utilInfo' },
  { key: 'utilSewer', label: 'Sanitary sewer', swatch: '#4ade80', hover: 'utilInfo' },
  { key: 'utilStorm', label: 'Storm drainage', swatch: '#c084fc', hover: 'utilInfo' },
  { key: 'utilLabels', label: 'Pipe size labels', swatch: '#e2e8f0' },
  { key: 'floodLabels', label: 'Flood zone labels', swatch: '#cfe0ff', sub: 'flood' },
  { key: 'labels', label: 'Labels', swatch: '#ffffff', note: 'preview · PNG · DXF' },
  { key: 'slope', label: 'Slope', swatch: 'linear-gradient(90deg,#3d9b57,#9cc55a,#e6d34c,#e8893a,#d6402f)', note: 'map · 3D', tip: 'slope-layer' },
  { key: 'drainAreas', label: 'Drainage areas', swatch: 'linear-gradient(90deg,#3896eb,#2bb3a3,#8b7cf0)', note: 'map', tip: 'drain-layer' },
  { key: 'imageFrame', label: 'Aerial image frame', swatch: '#93c5fd', note: 'DXF only' },
  { key: 'points', label: 'Grid points', swatch: '#7bd88f', note: 'DXF only' },
];
const visibility = (() => {
  const v = { trees: true, siteImage: true, contours: true, bldgBest: true, buildings: false, bldgMs: false, bldgOsm: false, roads: true, roadWidths: true, roadEdges: true, streetAreas: true, parking: true, sidewalks: true, imageFrame: true, parcels: true, parcelLabels: true, parcelInfo: true, zoning: true, zoningFill: false, zoningParcels: false, zoningLabels: true, zoningInfo: true, flood: true, floodLabels: true, floodInfo: true, utilWater: true, utilSewer: true, utilStorm: true, utilLabels: false, utilInfo: true, labels: true, points: false, slope: false };
  try { Object.assign(v, JSON.parse(localStorage.getItem('c2r-layers') || '{}')); } catch { /* ignore */ }
  return v;
})();
function vis() { return { ...visibility }; }
// The Layers panel groups the layers: one switch per group, the individual layers in a dropdown under it.
const UTIL = {                              // utility kinds: layer key, colour (APWA-style: water blue, sewer green), DXF layer
  water: { key: 'utilWater', color: '#38bdf8', dxf: 'C-WATR', tag: 'W' },
  sewer: { key: 'utilSewer', color: '#4ade80', dxf: 'C-SSWR', tag: 'SS' },
  storm: { key: 'utilStorm', color: '#c084fc', dxf: 'C-STRM', tag: 'SD' },
};
/** Short pipe note: 8" DI. */
const utilSize = u => (u.size ? `${u.size % 1 ? u.size.toFixed(1) : u.size}"` : '');
const LAYER_GROUPS = [
  { key: 'ground', label: 'Ground & aerial', icon: '<path d="M2 17l5-7 4 5 3-4 6 6z"/>', keys: ['siteImage', 'contours', 'slope', 'drainAreas', 'points', 'imageFrame'] },
  { key: 'bldg', label: 'Buildings', icon: '<path d="M4 20V9l6-4 6 4v11M16 20V12h4v8M8 20v-5h4v5"/>', keys: BUILDING_SOURCES.map(b => b.key), pick: true },
  { key: 'roads', label: 'Roads & paving', icon: '<path d="M7 21L10 3M17 21L14 3M12 6v2M12 11v2M12 16v2"/>', keys: ['roads', 'roadWidths', 'roadEdges', 'streetAreas', 'parking', 'sidewalks'] },
  { key: 'trees', label: 'Trees', icon: '<path d="M12 21v-6"/><circle cx="12" cy="10" r="6"/>', keys: ['trees'] },
  { key: 'property', label: 'Property & flood', icon: '<path d="M4 6l8-3 8 3v7c0 4-4 7-8 8-4-1-8-4-8-8z"/>', keys: ['parcels', 'parcelLabels', 'zoning', 'zoningFill', 'zoningParcels', 'zoningLabels', 'flood', 'floodLabels'] },
  { key: 'util', label: 'Utilities', icon: '<path d="M3 8h6v8H3zM15 8h6v8h-6zM9 12h6"/>', keys: ['utilWater', 'utilSewer', 'utilStorm', 'utilLabels'] },
  { key: 'labels', label: 'Labels', icon: '<path d="M5 6h14M12 6v13"/>', keys: ['labels'] },
];
const lpOpen = (() => { try { return new Set(JSON.parse(localStorage.getItem('c2r-lp-open') || '[]')); } catch { return new Set(); } })();
const lpMem = {};                         // layers that were on when a group was switched off

const LayersControl = L.Control.extend({
  options: { position: 'topright' },
  onAdd() {
    const el = L.DomUtil.create('div', 'layers-panel leaflet-bar');
    el.hidden = true; // shown once a site has been generated
    // Phones: start folded to its title so it doesn't cover the small map; tap the title to open / fold.
    if (matchMedia('(max-width: 820px)').matches) el.classList.add('lp-folded');
    el.addEventListener('click', e => { if (e.target.closest('.lp-title')) el.classList.toggle('lp-folded'); });
    const row = l => `
      <label class="lp-row${l.sub ? ' lp-sub' : ''}" data-key="${l.key}"${l.sub ? ` data-sub="${l.sub}"` : ''}${l.tip ? ` data-tip="${l.tip}"` : ''}>
        <input type="checkbox" ${visibility[l.key] ? 'checked' : ''}>
        <span class="lp-sw" style="background:${l.swatch}"></span>
        <span class="lp-name">${l.label}</span>${l.hover ? `<button type="button" class="lp-h" data-hover="${l.hover}" aria-pressed="${!!visibility[l.hover]}" aria-label="${l.label}: info on hover" title="Info on hover — shows ${l.label.toLowerCase()} details beside the cursor on the map and in 3D">H</button>` : ''}
        <span class="lp-count">${l.note || ''}</span>
      </label>`;
    el.innerHTML = '<div class="lp-title" data-tip="layers"><span>Layers</span><span class="lp-fold" aria-hidden="true">▾</span></div>' + LAYER_GROUPS.map(g => {
      const ls = g.keys.map(k => LAYERS.find(l => l.key === k)).filter(Boolean);
      const single = ls.length === 1;
      return `<div class="lp-group${single ? ' lp-single' : ''}${lpOpen.has(g.key) ? ' open' : ''}" data-group="${g.key}">
        <div class="lp-ghead"><input type="checkbox" class="lp-gchk" aria-label="${g.label}"><svg class="lp-gic" viewBox="0 0 24 24" aria-hidden="true">${g.icon}</svg>
          <span class="lp-gname">${g.label}</span><span class="lp-gsum"></span>${single ? '' : '<button type="button" class="lp-caret" aria-label="Show the layers in this group">▾</button>'}</div>
        <div class="lp-items">${ls.map(row).join('')}</div></div>`;
    }).join('');
    L.DomEvent.disableClickPropagation(el);
    L.DomEvent.disableScrollPropagation(el);
    // The H switch beside Parcels / Zoning / Flood zones: info card on hover for that layer.
    el.querySelectorAll('.lp-h').forEach(b => b.addEventListener('click', e => {
      e.preventDefault(); e.stopPropagation();                    // not the row's own checkbox
      visibility[b.dataset.hover] = !visibility[b.dataset.hover];
      try { localStorage.setItem('c2r-layers', JSON.stringify(visibility)); } catch { /* ignore */ }
      projTouch(); parcelTipHide(); lpSync();
    }));
    el.querySelectorAll('.lp-row').forEach(row => row.querySelector('input').addEventListener('change', e => {
      visibility[row.dataset.key] = e.target.checked;
      try { localStorage.setItem('c2r-layers', JSON.stringify(visibility)); } catch { /* ignore */ }
      projTouch();
      applyVisibility();
      siteImgDraw();
      v3Dirty();
      lpSync();
      if (dz.mode === 'design' || dz.mode === 'sketch') dzDraw();
    }));
    el.querySelectorAll('.lp-group').forEach(gEl => {
      const g = LAYER_GROUPS.find(x => x.key === gEl.dataset.group);
      const toggleOpen = () => { gEl.classList.toggle('open'); if (gEl.classList.contains('open')) lpOpen.add(g.key); else lpOpen.delete(g.key); try { localStorage.setItem('c2r-lp-open', JSON.stringify([...lpOpen])); } catch { /* ignore */ } };
      gEl.querySelector('.lp-caret')?.addEventListener('click', toggleOpen);
      gEl.querySelector('.lp-gname').addEventListener('click', () => (gEl.querySelector('.lp-caret') ? toggleOpen() : gEl.querySelector('.lp-gchk').click()));
      gEl.querySelector('.lp-gchk').addEventListener('change', e => {
        const avail = g.keys.filter(k => !el.querySelector(`.lp-row[data-key="${k}"]`)?.hidden);
        if (!e.target.checked) { lpMem[g.key] = avail.filter(k => visibility[k]); for (const k of g.keys) visibility[k] = false; }
        else {
          // Back to what was on before; buildings show one source (they overlap), the others everything found.
          const back = (lpMem[g.key] || []).filter(k => avail.includes(k));
          const on = back.length ? back : g.pick ? avail.slice(0, 1) : avail;
          for (const k of on) visibility[k] = true;
        }
        el.querySelectorAll('.lp-row').forEach(r => { r.querySelector('input').checked = !!visibility[r.dataset.key]; });
        try { localStorage.setItem('c2r-layers', JSON.stringify(visibility)); } catch { /* ignore */ }
        projTouch(); applyVisibility(); siteImgDraw(); v3Dirty(); lpSync(); if (dz.mode === 'design' || dz.mode === 'sketch') dzDraw();
      });
    });
    return el;
  },
});
map.addControl(new LayersControl());
setTimeout(() => lpSync());
/** Group switches (all / some / none on), short summaries, and groups with nothing on this site hidden. */
function lpSync() {
  const el = document.querySelector('.layers-panel'); if (!el) return;
  // A sub-layer (parcel numbers) follows its parent: greyed out while the parent is off.
  el.querySelectorAll('.lp-row[data-sub]').forEach(r => { const off = !visibility[r.dataset.sub]; r.classList.toggle('lp-off', off); r.querySelector('input').disabled = off; });
  el.querySelectorAll('.lp-h').forEach(b => { b.setAttribute('aria-pressed', String(!!visibility[b.dataset.hover])); b.disabled = !visibility[b.closest('.lp-row').dataset.key]; });
  el.querySelectorAll('.lp-group').forEach(gEl => {
    const rows = [...gEl.querySelectorAll('.lp-row')].filter(r => !r.hidden);
    const on = rows.filter(r => visibility[r.dataset.key] && (!r.dataset.sub || visibility[r.dataset.sub]));
    gEl.hidden = !rows.length;
    const chk = gEl.querySelector('.lp-gchk');
    chk.checked = on.length > 0; chk.indeterminate = on.length > 0 && on.length < rows.length && gEl.dataset.group !== 'bldg';
    // Summary: the count of the main layer that's on (or how many are on).
    const first = on[0], raw = first?.querySelector('.lp-count').textContent || '', cnt = (/\d/.test(raw) && !raw.includes('·')) || ['off', 'failed', 'none'].includes(raw) ? raw : 'on';
    gEl.querySelector('.lp-gsum').textContent = !on.length ? 'off' : gEl.classList.contains('lp-single') || gEl.dataset.group === 'bldg' ? cnt : `${on.length} of ${rows.length}`;
  });
}

function updateLayerCounts(site) {
  const c = site?.context;
  const counts = {
    contours: site ? `${site.contours.length} levels` : '',
    buildings: c ? (site.bldgFailed?.buildings ? 'failed' : String(c.buildings.length)) : '',
    bldgMs: c ? (site.bldgFailed?.bldgMs ? 'failed' : String((c.bldgMs || []).length)) : '',
    bldgBest: c ? String((c.bldgBest || []).length) : '',
    bldgOsm: c ? (site.bldgFailed?.bldgOsm ? 'failed' : String((c.bldgOsm || []).length)) : '',
    roads: c ? String(c.roads.length) : '',
    roadWidths: c ? (!site.ctxInclude.p ? 'AR only' : site.widthsFailed ? 'failed' : String((c.widths || []).length)) : '',
    streetAreas: c ? (site.areasFailed ? 'failed' : String((c.streetAreas || []).length)) : '',
    parking: c ? (site.areasFailed ? 'failed' : String((c.parking || []).length)) : '',
    sidewalks: c ? (site.areasFailed ? 'failed' : String((c.sidewalks || []).length)) : '',
    roadEdges: c ? (!site.ctxInclude.p ? 'AR only' : site.widthsFailed ? 'failed' : String((c.widths || []).length)) : '',
    parcels: c ? (!site.ctxInclude.p ? 'AR only' : site.parcelsFailed ? 'failed' : String(c.parcels.length)) : '',
    parcelLabels: c ? (!site.ctxInclude.p ? 'AR only' : String(c.parcels.filter(pc => pc.label && pc.id).length)) : '',
    parcelInfo: c ? (!site.ctxInclude.p ? 'AR only' : c.parcels.length ? 'map · 3D' : '0') : '',
    zoningInfo: c ? ((c.zoning || []).length ? 'map · 3D' : '0') : '',
    floodInfo: c ? (c.floodZones.length ? 'map · 3D' : '0') : '',
    trees: c ? (c.treeInfo?.error ? 'failed' : c.trees ? String(c.trees.length) : 'off') : '',
    zoning: c ? (site.zoningFailed ? 'failed' : String((c.zoning || []).length)) : '',
    zoningFill: c ? String((c.zoning || []).length) : '',
    zoningLabels: c ? String((c.zoning || []).length) : '',
    zoningParcels: c ? String((c.parcels || []).filter(pc => pc.zone).length) : '',
    utilWater: c ? String((c.utilities || []).filter(u => u.kind === 'water').length) : '',
    utilSewer: c ? String((c.utilities || []).filter(u => u.kind === 'sewer').length) : '',
    utilStorm: c ? String((c.utilities || []).filter(u => u.kind === 'storm').length) : '',
    utilLabels: c ? String((c.utilities || []).filter(u => u.geom === 'line' && u.size).length) : '',
    flood: c ? (site.floodFailed ? 'failed' : c.floodZones.length ? String(c.floodZones.length) : 'none') : '',
    floodLabels: c ? String(c.floodZones.filter(z => (z.sfha || z.shadedX) && z.label).length + (c.bfes || []).length) : '',
    points: site ? `${fmt(site.pts.nx * site.pts.ny - site.pStats.missing, 0)} · DXF only` : 'DXF only',
    labels: 'preview · PNG · DXF',
    siteImage: site ? (site.imagery ? (site.imagerySrc?.label || 'yes').replace(/ —.*$/, '') : 'none') : '',
    imageFrame: 'DXF only',
    slope: 'map · 3D',
  };
  // New site: turn on the most detailed building source that has footprints here (Microsoft, then OSM, then
  // FEMA/ORNL), the others off. A project being opened keeps the layers it was saved with.
  if (site && c && layerDefaultsFor !== site) {
    layerDefaultsFor = site;
    if (state.keepLayers) state.keepLayers = false;
    else {
      const order = ['bldgBest', 'bldgMs', 'bldgOsm', 'buildings'];
      const best = order.find(k => /^\d+$/.test(counts[k]) && Number(counts[k]) > 0);
      if (best) {
        for (const k of order) visibility[k] = k === best;
        try { localStorage.setItem('c2r-layers', JSON.stringify(visibility)); } catch { /* ignore */ }
      }
    }
  }
  const panel = document.querySelector('.layers-panel');
  if (panel) panel.hidden = !site;
  // Layers with nothing on this site are hidden rather than listed with a 0 (failed fetches stay visible).
  document.querySelectorAll('.layers-panel .lp-row').forEach(row => {
    const k = row.dataset.key;
    row.querySelector('.lp-count').textContent = counts[k];
    row.hidden = !!site && ['0', 'none', 'AR only'].includes(counts[k]);
    row.querySelector('input').checked = !!visibility[k];
  });
  lpSync();
}
let layerDefaultsFor = null;

function applyVisibility() {
  for (const [key, group] of Object.entries(state.mapGroups || {})) {
    const designOwns = key === 'contours' && $('panel').classList.contains('mode-design');
    const sub = LAYERS.find(l => l.key === key)?.sub;
    if (visibility[key] && (!sub || visibility[sub]) && !designOwns) group.addTo(map); else map.removeLayer(group);
  }
  if (!$('preview').hidden) renderPreview();
}

// ----- Diagram colours for existing buildings and trees (category defaults + paint bucket, from the sketch model) -----
let dgRefs = { trees: [], bldgs: [] };
const treeKey = t => `${Math.round(t.x)},${Math.round(t.y)}`;
const TREE_EMPTY = new Set();
/** A building's key: its footprint centre (stable when the site is generated again). */
function bldgKey(b) {
  const R = b.ring || b.wall?.ring; if (!R?.length) return '';
  let x = 0, y = 0; for (const p of R) { x += p[0]; y += p[1]; }
  return `${Math.round(x / R.length)},${Math.round(y / R.length)}`;
}
const inRingXY = (r, x, y) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
/** Existing tree or building (shown layers only) at a plan point → its key, or null. */
function pickContext([x, y], kind) {
  const site = state.result; if (!site?.context) return null;
  if (kind === 'tree') {
    if (!visibility.trees) return null;
    let best = null;
    for (const t of site.context.trees || []) { const d = Math.hypot(t.x - x, t.y - y); if (d < t.r && (!best || d < best.d)) best = { d, t }; }
    return best ? treeKey(best.t) : null;
  }
  for (const src of BUILDING_SOURCES) {
    if (!visibility[src.key]) continue;
    for (const b of site.context[src.key] || []) if (b.ring && inRingXY(b.ring, x, y)) return bldgKey(b);
  }
  return null;
}
/** Plan: existing buildings and trees take the diagram colours in the Diagram tab, their layer colours elsewhere. */
function dgMapStyle() {
  try { if (!sketch) return; } catch { return; }            // (before the sketch module is set up)
  const on = sketch.diagram, C = sketch.dgColors();
  let rmB = TREE_EMPTY, showB = true;
  try { if (dz.mode !== 'existing') rmB = bldgsRemoved(); showB = dz.mode === 'design' && dz.params.treeShow !== false; } catch { /* (before the design is set up) */ }
  for (const r of dgRefs.bldgs) {
    if (rmB.has(r.key)) { r.poly.setStyle(showB ? { color: '#ef4444', weight: 1.6, opacity: 1, dashArray: '6 4', fillColor: '#ef4444', fillOpacity: 0.08 } : { opacity: 0, fillOpacity: 0 }); continue; }
    r.poly.setStyle(on ? { color: '#57534e', weight: 1, opacity: 1, fillColor: C.fill('b', r.key), fillOpacity: 0.95, dashArray: null } : { opacity: 1, ...r.base, dashArray: null });
  }
  // Trees the site design removes: red dashed crown and × (demolition), or hidden — wherever the design is shown.
  let rm = TREE_EMPTY, show = true;
  // Shown as demolition only while designing; Sketch and Diagram show the new site, so removed trees are hidden there.
  try { if (dz.mode !== 'existing') rm = treesRemoved(); show = dz.mode === 'design' && dz.params.treeShow !== false; } catch { /* (before the design is set up) */ }
  for (const r of dgRefs.trees) {
    if (rm.has(r.key)) {
      r.poly.setStyle(show ? { color: '#ef4444', weight: 1.3, opacity: 0.95, dashArray: '4 3', fillOpacity: 0 } : { opacity: 0, fillOpacity: 0 });
      r.x?.setStyle({ opacity: show ? 0.9 : 0 }); r.dot?.setStyle({ fillColor: '#ef4444', fillOpacity: show ? 0.9 : 0 });
      continue;
    }
    r.x?.setStyle({ opacity: 0 }); r.dot?.setStyle({ fillColor: '#bbf7d0', fillOpacity: 0.9 });
    const f = on && C.fill('t', r.key);
    r.poly.setStyle(on ? { color: shadeHex(f, 0.6), weight: 1, opacity: 0.9, fillColor: f, fillOpacity: 0.9, dashArray: null } : { ...r.base, dashArray: null });
  }
}
function shadeHex(h, k) { const n = parseInt(h.slice(1), 16); const c = v => Math.round(v * k).toString(16).padStart(2, '0'); return `#${c(n >> 16 & 255)}${c(n >> 8 & 255)}${c(n & 255)}`; }

function drawContoursOnMap(site) {
  for (const g of Object.values(state.mapGroups || {})) map.removeLayer(g);
  const p = projector(site.zone);
  const renderer = L.canvas({ padding: 0.3 });
  const ll = ([x, y]) => { const [lon, lat] = p.inv([x, y]); return [lat, lon]; };
  dgRefs = { trees: [], bldgs: [] };
  const groups = { contours: L.layerGroup(), roads: L.layerGroup(), roadWidths: L.layerGroup(), roadEdges: L.layerGroup(), streetAreas: L.layerGroup(), parking: L.layerGroup(), sidewalks: L.layerGroup(), parcels: L.layerGroup(), utilWater: L.layerGroup(), utilSewer: L.layerGroup(), utilStorm: L.layerGroup(), zoning: L.layerGroup(), zoningFill: L.layerGroup(), zoningParcels: L.layerGroup(), zoningLabels: L.layerGroup(), flood: L.layerGroup(), trees: L.layerGroup() };
  for (const src of BUILDING_SOURCES) groups[src.key] = L.layerGroup();
  for (const c of site.contours) {
    const major = isMajor(c.level, site.interval);
    for (const line of c.lines) {
      L.polyline(line.map(ll), { renderer, color: major ? '#ffb347' : '#ffffff', weight: major ? 2 : 0.8, opacity: major ? 0.95 : 0.7, interactive: false }).addTo(groups.contours);
    }
  }
  if (site.context) {
    for (const z of site.context.floodZones || []) {
      if (!z.sfha && !z.shadedX) continue;
      L.polygon(z.rings.map(r => r.map(ll)), { renderer, color: '#8ec5ff', weight: 2, fill: false, interactive: false }).addTo(groups.flood);
      for (const seg of z.hatch || []) L.polyline(seg.map(ll), { renderer, color: '#8ec5ff', weight: 0.9, opacity: 0.85, interactive: false }).addTo(groups.flood);
    }
    for (const pc of site.context.parcels || []) {
      for (const l of pc.lines) L.polyline(l.map(ll), { renderer, color: '#ff4fd8', weight: 1.4, interactive: false }).addTo(groups.parcels);
    }
    for (const pc of site.context.parcels || []) {
      if (pc.zone) L.polygon(pc.rings.map(r => r.map(ll)), { renderer, stroke: false, fillColor: pc.zone.color, fillOpacity: 0.5, interactive: false }).addTo(groups.zoningParcels);
    }
    for (const u of site.context.utilities || []) {
      const U = UTIL[u.kind], grp = groups[U.key];
      if (u.geom === 'line') for (const l of u.lines) L.polyline(l.map(ll), { renderer, color: U.color, weight: 2.4, dashArray: u.priv ? '5 4' : null, interactive: false }).addTo(grp);
      else L.circleMarker(ll(u.pt), { renderer, radius: 3.6, color: '#0b1220', weight: 1, fillColor: U.color, fillOpacity: 1, interactive: false }).addTo(grp);
    }
    for (const z of site.context.zoning || []) {
      if (z.fill.length && !z.overlay) L.polygon(z.fill.map(r => r.map(ll)), { renderer, stroke: false, fillColor: z.color, fillOpacity: 0.4, interactive: false }).addTo(groups.zoningFill);
      for (const l of z.lines) L.polyline(l.map(ll), { renderer, color: z.overlay ? z.color : '#b794f6', weight: z.overlay ? 2.4 : 1.8, dashArray: z.overlay ? '8 5' : null, interactive: false }).addTo(groups.zoning);
      L.marker(ll([z.label.x, z.label.y]), { interactive: false, keyboard: false, icon: L.divIcon({ className: 'zone-tag', html: `<span>${escapeHtml(z.zone)}</span>`, iconSize: [0, 0] }) }).addTo(groups.zoningLabels);
    }
    for (const r of site.context.roads) {
      // Centerlines dashed; edges (solid) only if a source ever provides real ones.
      L.polyline(r.center.map(ll), { renderer, color: r.kind === 'road' ? '#ffe066' : '#9be7ff', weight: r.kind === 'road' ? 2 : 1.2, dashArray: r.kind === 'road' ? '10 6' : '3 4', interactive: false }).addTo(groups.roads);
      for (const e of r.edges) L.polyline(e.map(ll), { renderer, color: '#ffe066', weight: 1.4, interactive: false }).addTo(groups.roads);
    }
    for (const a of site.context.parking || []) L.polygon(a.rings.map(r => r.map(ll)), { renderer, color: '#cbd5e1', weight: 1.4, fillColor: '#cbd5e1', fillOpacity: 0.15, interactive: false }).addTo(groups.parking);
    for (const a of site.context.streetAreas || []) L.polygon(a.rings.map(r => r.map(ll)), { renderer, color: '#f59e0b', weight: 1.4, fillColor: '#f59e0b', fillOpacity: 0.1, interactive: false }).addTo(groups.streetAreas);
    for (const sw of site.context.sidewalks || []) L.polyline(sw.line.map(ll), { renderer, color: '#f8fafc', weight: 1.2, opacity: 0.9, interactive: false }).addTo(groups.sidewalks);
    // Trees: crown outlines (a slightly wobbly circle reads as a tree) and a trunk dot.
    for (const t of site.context.trees || []) {
      const ring = Array.from({ length: 18 }, (_, k) => { const a = k / 18 * 2 * Math.PI, w = 1 + 0.07 * Math.sin(5 * a + t.x); return [t.x + t.r * w * Math.cos(a), t.y + t.r * w * Math.sin(a)]; });
      const tSty = { color: '#4ade80', weight: 1, opacity: 0.9, fillColor: '#16a34a', fillOpacity: 0.28 };
      const poly = L.polygon(ring.map(ll), { renderer, ...tSty, interactive: false }).addTo(groups.trees);
      const dot = L.circleMarker(ll([t.x, t.y]), { renderer, radius: 1.5, color: '#bbf7d0', fillColor: '#bbf7d0', weight: 0, fillOpacity: 0.9, interactive: false }).addTo(groups.trees);
      // Demolition × (shown when the site design removes the tree).
      const xr = t.r * 0.62, x = L.polyline([[ll([t.x - xr, t.y - xr]), ll([t.x + xr, t.y + xr])], [ll([t.x - xr, t.y + xr]), ll([t.x + xr, t.y - xr])]], { renderer, color: '#ef4444', weight: 1.3, opacity: 0, interactive: false }).addTo(groups.trees);
      dgRefs.trees.push({ poly, dot, x, key: treeKey(t), base: tSty });
    }
    for (const w of site.context.widths || []) {
      // Recorded widths: ArDOT's own centerline, hover for the record.
      L.polyline(w.center.map(ll), { color: '#fde68a', weight: 5, opacity: 0.35, interactive: true }).bindTooltip(`${w.text}<br><small>${w.source}</small>`, { sticky: true }).addTo(groups.roadWidths);
      for (const e of w.roadEdges) L.polyline(e.map(ll), { renderer, color: '#facc15', weight: 1.6, interactive: false }).addTo(groups.roadEdges);
      for (const e of w.surfaceEdges) L.polyline(e.map(ll), { renderer, color: '#facc15', weight: 0.8, opacity: 0.7, interactive: false }).addTo(groups.roadEdges);
    }
    for (const src of BUILDING_SOURCES) {
      for (const b of site.context[src.key] || []) {
        const bSty = { color: src.color, weight: 1.5, fillColor: src.color, fillOpacity: 0.12 };
        dgRefs.bldgs.push({ poly: L.polygon(b.ring.map(ll), { renderer, ...bSty, interactive: false }).addTo(groups[src.key]), key: bldgKey(b), base: bSty });
      }
    }
  }
  state.mapGroups = groups;
  dgMapStyle();
  updateLayerCounts(site);
  applyVisibility();
}

function renderPreview() {
  const site = state.result;
  if (!site) return;
  const canvas = $('preview-canvas');
  const r = canvas.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(r.width * dpr);
  canvas.height = Math.round(r.height * dpr);
  site.tinted = document.querySelector('input[name="pv"]:checked').value === 'tint';
  site.vis = vis();
  drawMap(canvas, site, 'preview');
}

// The Walk tab is the 3D view with a first-person camera, so everything that follows the 3D view treats it as '3d'.
const walkOn = () => document.querySelector('.tab[data-view].active')?.dataset.view === 'walk';
const curView = () => { const v = document.querySelector('.tab[data-view].active')?.dataset.view || 'map'; return v === 'walk' ? '3d' : v; };
document.querySelectorAll('.tab[data-view]').forEach(t => t.addEventListener('click', () => {
  if (t.disabled) return;
  document.querySelectorAll('.tab[data-view]').forEach(o => { o.classList.toggle('active', o === t); o.setAttribute('aria-selected', String(o === t)); });
  try { if (t.dataset.view !== '3d') presStop(); presUi(); } catch { /* (before the image settings are set up) */ }
  const v = t.dataset.view === 'walk' ? '3d' : t.dataset.view;
  $('v3-walk-hint').hidden = true; $('v3-orbit-hint').hidden = true;   // how-to lives in the 3D / Walk tab tips
  $('view3d').classList.toggle('v3-walking', t.dataset.view === 'walk');
  if (v !== '3d') v3?.setWalk(false);
  $('preview').hidden = v !== 'preview';
  $('view3d').hidden = v !== '3d';
  if (v === 'preview') renderPreview();
  else if (v === 'map') map.invalidateSize();
  if (v === '3d') v3Open(); else { v3?.show(false); sketch.attach3d(null); dzAttach(); }
  // The Layers panel follows into the 3D view (same toggles: they drape on the ground and switch the massing).
  const lp = document.querySelector('.layers-panel');
  if (lp) {
    if (v === '3d') { $('view3d').appendChild(lp); lp.classList.add('lp-3d'); }
    else if (lp.classList.contains('lp-3d')) { lp.classList.remove('lp-3d'); map._controlCorners.topright.appendChild(lp); }
  }
  flowKick();
  requestAnimationFrame(() => { sketch.fitBar(); if (!dzBar.hidden) dzBarShow(); });   // the bars sit lower in 3D: columns again
}));
document.querySelectorAll('input[name="pv"]').forEach(r => r.addEventListener('change', renderPreview));
window.addEventListener('resize', () => { if (!$('preview').hidden) renderPreview(); });

// ---------- Outputs ----------
/**
 * Native zone XY -> output XY: scale to output units, subtract the local origin, then rotate about it so the
 * building's project-north bearing (site.rot, ° clockwise from grid north) points straight up (+Y).
 */
function outXY(site, x, y) {
  const X = x * site.toOut - site.base[0], Y = y * site.toOut - site.base[1];
  if (!site.rot) return [X, Y];
  const r = site.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  return [X * c - Y * s, X * s + Y * c];
}
/** The reverse of outXY: output XY (after the local origin and rotation) → native State Plane XY. */
function inXY(site, X, Y) {
  let x = X, y = Y;
  if (site.rot) { const r = site.rot * Math.PI / 180, c = Math.cos(r), s = Math.sin(r); x = X * c + Y * s; y = -X * s + Y * c; }
  return [(x + site.base[0]) / site.toOut, (y + site.base[1]) / site.toOut];
}
/** Elevation datum subtracted from every output Z (0 = real NAVD88 elevations). */
const datumOf = site => site.datum || 0;

function makeCsv(site) {
  const { pts } = site;
  const rows = [];
  for (let j = 0; j < pts.ny; j++) {
    for (let i = 0; i < pts.nx; i++) {
      const zv = pts.z[j * pts.nx + i];
      if (Number.isNaN(zv)) continue;
      const [x, y] = outXY(site, pts.x0 + i * pts.s, pts.y0 + j * pts.s);
      rows.push(`${x.toFixed(3)},${y.toFixed(3)},${(zv - datumOf(site)).toFixed(3)}`);
    }
  }
  return rows.join('\r\n') + '\r\n';
}

function labelHeight(site) {
  const ext = Math.max(site.box.xmax - site.box.xmin, site.box.ymax - site.box.ymin) * site.toOut;
  return Math.max(site.units === 'ft' ? 1 : 0.3, Math.min(ext / 120, site.units === 'ft' ? 12 : 4));
}

// ---- DXF label layout (model units), so labels from the contour and context DXFs don't pile up ----
const textW = (str, h) => str.length * h * 0.62;
const dxfBox = (x, y, w, h, ang = 0) => {
  const a = ang * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const hw = (w * c + h * s) / 2 + h * 0.3, hh = (w * s + h * c) / 2 + h * 0.2;
  return { x0: x - hw, x1: x + hw, y0: y - hh, y1: y + hh };
};
const overlaps = (b, list) => list.some(o => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);

/** Positions for flood-zone, parcel and BFE labels (output units) for the visible layers, nudged apart. */
function contextLabels(site, v) {
  const h = labelHeight(site);
  const items = [], boxes = [];
  if (v.labels === false) return { items, boxes };
  const place = (lines, x, y, z, optional = false) => {
    // lines: [{text, size, dy}] stacked around (x, y); try the anchor, then offsets below/above/sideways.
    const w = Math.max(...lines.map(l => textW(l.text, l.size)));
    const hh = lines.reduce((a, l) => a + l.size * 1.4, 0);
    const dirs = [[0, 0], [0, -1], [0, 1], [1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1]];
    for (let ring = 0; ring <= (optional ? 1 : 5); ring++) {
      for (const [dx, dy] of dirs) {
        if ((ring === 0) !== (!dx && !dy)) continue;
        const cx = x + dx * ring * w * 0.6, cy = y + dy * ring * hh;
        const b = dxfBox(cx, cy, w, hh);
        if (!overlaps(b, boxes)) { boxes.push(b); items.push({ lines, x: cx, y: cy, z, ax: x, ay: y }); return; }
      }
    }
    if (optional) return; // no room: drop (parcel labels on dense lots)
    const b = dxfBox(x, y, w, hh); boxes.push(b); items.push({ lines, x, y, z, ax: x, ay: y });
  };
  if (site.context) {
    if (v.zoning && v.zoningLabels !== false) {
      for (const z of site.context.zoning || []) {
        if (!Number.isFinite(z.label.z)) continue;
        const [x, y] = outXY(site, z.label.x, z.label.y);
        place([{ text: z.zone, size: h, layer: 'C-ZONE-TEXT' }], x, y, z.label.z);
      }
    }
    if (site.ctxInclude.f && v.flood && v.floodLabels !== false) {
      for (const z of site.context.floodZones) {
        if (!z.label || !Number.isFinite(z.label.z)) continue;
        const [x, y] = outXY(site, z.label.x, z.label.y);
        place([{ text: z.text, size: h, layer: 'C-FLOD-TEXT' }], x, y, z.label.z);
      }
      for (const b of site.context.bfes) {
        const mid = b.line[Math.floor(b.line.length / 2)];
        const [x, y] = outXY(site, mid[0], mid[1]);
        place([{ text: `BFE ${b.elev}`, size: h * 0.8, layer: 'C-FLOD-TEXT' }], x, y + h, b.elevOut);
      }
    }
    if (v.roadWidths) {
      for (const w of site.context.widths || []) {
        const m = w.center[Math.floor(w.center.length / 2)];
        if (!m) continue;
        const [x, y] = outXY(site, m[0], m[1]);
        place([{ text: w.text, size: h * 0.6, layer: 'C-ROAD-WDTH' }], x, y, m[2], true);
      }
    }
    if (site.ctxInclude.p && v.parcels && v.parcelLabels !== false) {
      for (const pc of site.context.parcels) {
        if (!pc.label || !Number.isFinite(pc.label.z)) continue;
        const [x, y] = outXY(site, pc.label.x, pc.label.y);
        const lines = [];
        if (pc.id) lines.push({ text: pc.id, size: h * 0.8, layer: 'C-PROP-TEXT' });
        if (pc.owner) lines.push({ text: pc.owner.slice(0, 60), size: h * 0.6, layer: 'C-PROP-TEXT' });
        if (lines.length) place(lines, x, y, pc.label.z, true);
      }
    }
  }
  return { items, boxes };
}

/** One DXF with every layer currently shown in the map's Layers panel. */
function makeDxf(site, v) {
  const d = new Dxf(site.units, datumOf(site));
  const labels = contextLabels(site, v);
  if (v.contours) addContours(d, site, labels.boxes, v.labels !== false);
  if (site.context) addContext(d, site, v, labels);
  if (v.points) addPoints(d, site);
  if (v.imageFrame) {
    // Exact extent of the aerial JPG, for snapping the image corner in Revit.
    const e = aerialExtent(site), z = site.pStats.min, h = labelHeight(site);
    d.layer('C-IMAG-BNDY', 140);
    d.polyline3d('C-IMAG-BNDY', [[e.x0, e.y0, z], [e.x1, e.y0, z], [e.x1, e.y1, z], [e.x0, e.y1, z]], true);
    if (v.labels !== false) {
      const t = `AERIAL IMAGE EXTENT ${e.w.toFixed(2)} x ${e.h.toFixed(2)} ${site.units === 'm' ? 'M' : 'FT'} - LOWER-LEFT CORNER`;
      d.text('C-IMAG-BNDY', e.x0 + textW(t, h * 0.6) / 2 + h, e.y0 + h, z, h * 0.6, t);
    }
  }
  if (site.base[0] || site.base[1]) {
    // Origin marker at (0,0): a cross and circle on C-ORIG, at ground level, labelled with its State Plane values.
    const h = labelHeight(site);
    const ox = site.base[0] / site.toOut, oy = site.base[1] / site.toOut;
    const [lon, lat] = projector(site.zone).inv([ox, oy]);
    let z = sample(site.dem, lon, lat) * site.zPerM;
    if (!Number.isFinite(z)) z = site.pStats.min;
    d.layer('C-ORIG', 1);
    const r = h * 2;
    d.polyline3d('C-ORIG', [[-r * 2, 0, z], [r * 2, 0, z]]);
    d.polyline3d('C-ORIG', [[0, -r * 2, z], [0, r * 2, z]]);
    const circ = []; for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2; circ.push([r * Math.cos(a), r * Math.sin(a), z]); }
    d.polyline3d('C-ORIG', circ, true);
    if (v.labels !== false) {
      d.text('C-ORIG', r * 2.2 + textW('LOCAL ORIGIN 0,0', h) / 2, r * 0.9, z, h, 'LOCAL ORIGIN 0,0');
      const t2 = `= E ${site.base[0].toFixed(3)} N ${site.base[1].toFixed(3)} (EPSG:${site.zone.code})`;
      d.text('C-ORIG', r * 2.2 + textW(t2, h * 0.7) / 2, -r * 0.4, z, h * 0.7, t2);
      const lines = [];
      if (site.rot) lines.push(`PROJECT NORTH (UP) = ${bearingText(site.rot)} OF GRID NORTH`);
      if (datumOf(site)) lines.push(`Z = ELEVATION - ${datumOf(site).toFixed(2)} (DATUM = 0)`);
      lines.forEach((t, i) => d.text('C-ORIG', r * 2.2 + textW(t, h * 0.7) / 2, -r * 0.4 - h * 1.2 * (i + 1), z, h * 0.7, t));
    }
    // North arrows from the origin: grid north (survey / State Plane) and true north, in this file's frame.
    d.layer('C-ORIG-NRTH', 1);
    const len = r * 6;
    const arrow = (bearing, label) => {
      const a = (bearing - (site.rot || 0)) * Math.PI / 180; // bearing in the grid frame -> drawing frame
      const ux = Math.sin(a), uy = Math.cos(a), px = -uy, py = ux;
      const tip = [ux * len, uy * len];
      d.polyline3d('C-ORIG-NRTH', [[ux * r, uy * r, z], [tip[0], tip[1], z]]);
      d.polyline3d('C-ORIG-NRTH', [[tip[0] - ux * r + px * r * 0.4, tip[1] - uy * r + py * r * 0.4, z], [tip[0], tip[1], z],
        [tip[0] - ux * r - px * r * 0.4, tip[1] - uy * r - py * r * 0.4, z]]);
      if (v.labels !== false) d.text('C-ORIG-NRTH', tip[0] + ux * h * 1.5, tip[1] + uy * h * 1.5, z, h * 0.7, label, -((bearing - (site.rot || 0))));
    };
    arrow(0, 'GRID N');
    if (Math.abs(site.convergence) > 0.01) arrow(site.convergence, 'TRUE N');
  }
  return d.toString();
}

const TOPO_LAYERS = { majr: 'C-TOPO-MAJR', minr: 'C-TOPO-MINR', text: 'C-TOPO-TEXT', cMaj: 30, cMin: 8, cTxt: 7 };
function addContours(d, site, avoid, labelsOn = true, contours = site.contours, L = TOPO_LAYERS) {
  d.layer(L.majr, L.cMaj).layer(L.minr, L.cMin);
  if (labelsOn) d.layer(L.text, L.cTxt);
  const h = labelHeight(site);
  const taken = [...avoid]; // keep clear of parcel / flood labels
  for (const c of contours) {
    const major = isMajor(c.level, site.interval);
    const layer = major ? L.majr : L.minr;
    for (const line of c.lines) {
      const out = line.map(([x, y]) => [...outXY(site, x, y), c.level]);
      const closed = line.length > 3 && line[0][0] === line[line.length - 1][0] && line[0][1] === line[line.length - 1][1];
      d.polyline3d(layer, closed ? out.slice(0, -1) : out, closed);
      if (major && labelsOn) {
        const str = formatElev(c.level, site.interval);
        let last = null;
        for (const p of labelPositions(out.map(q => [q[0], q[1]]), h * 13, h * 8)) {
          if (last && Math.hypot(p.x - last.x, p.y - last.y) < h * 34) continue;
          const b = dxfBox(p.x, p.y, textW(str, h), h, p.angle);
          if (overlaps(b, taken)) continue;
          d.text(L.text, p.x, p.y, c.level, h, str, p.angle);
          taken.push(b);
          last = p;
        }
      }
    }
  }
}

/** One line about the lidar building heights (html: escaped for the Data sources panel). */
function lidarSummary(site, html) {
  const L = site.lidar, e = html ? escapeHtml : t => t;
  if (L.error) return `Lidar building heights unavailable (${e(L.error)}) — buildings use their dataset heights.`;
  const name = { bldgBest: 'Combined', buildings: 'USA Structures', bldgMs: 'Microsoft', bldgOsm: 'OpenStreetMap' };
  const parts = Object.entries(L.counts).map(([k, c]) => `${name[k]} ${c.used} of ${c.used + c.skipped} (${c.flat} flat, ${c.shaped} pitched or stepped${c.rejected ? `; ${c.rejected} too tree-covered to trust` : ''})`);
  return `Heights & roofs from USGS lidar ${e(L.name)}${L.year ? ` (flown ${L.year})` : ''}: ${parts.join(' · ') || 'no footprints'}. Others keep their dataset height.`;
}

/** Footprint outlines (closed 3D polylines at the lowest ground point) and massing (3DFACE walls + flat roof). */
function addBuildings(d, list, otln, mass, P) {
  for (const b of list) {
    const ring = b.ring;
    d.polyline3d(otln, ring.map(([x, y]) => P(x, y, b.base)), true);
    if (b.mass) {
      // Lidar massing: blocks per roof plane (faces are triangles or quads).
      for (const fc of b.mass.f) d.face3d(mass, fc.map(i => P(...b.mass.v[i])));
      continue;
    }
    const W = b.wall?.ring || ring, tz = i => (b.wall ? b.wall.top[i] : b.ringTop ? b.ringTop[i] : b.top);
    for (let i = 0; i < W.length; i++) {
      const i2 = (i + 1) % W.length, [x0, y0] = W[i], [x1, y1] = W[i2];
      d.face3d(mass, [P(x0, y0, b.base), P(x1, y1, b.base), P(x1, y1, tz(i2)), P(x0, y0, tz(i))]);
    }
    if (b.roof) for (const [i, j, k] of b.roof.tris) d.face3d(mass, [P(...b.roof.pts[i]), P(...b.roof.pts[j]), P(...b.roof.pts[k])]);
    else for (const [i, j, k] of triangulate(ring)) d.face3d(mass, [P(...ring[i], b.top), P(...ring[j], b.top), P(...ring[k], b.top)]);
  }
}

function addContext(d, site, v, labels) {
  const P = (x, y, z) => [...outXY(site, x, y), z];
  if (v.trees && site.context.trees?.length) {
    // Trees: crown outline at the ground, a trunk point, and the height as text (lidar estimate).
    const h = labelHeight(site) * 0.6, u = site.units === 'm' ? 'M' : "'";
    d.layer('L-PLNT-TREE', 3);
    if (v.labels !== false) d.layer('L-PLNT-TEXT', 3);
    for (const t of site.context.trees) {
      d.polyline3d('L-PLNT-TREE', Array.from({ length: 16 }, (_, k) => P(t.x + t.r * Math.cos(k / 16 * 2 * Math.PI), t.y + t.r * Math.sin(k / 16 * 2 * Math.PI), t.z)), true);
      d.point('L-PLNT-TREE', ...P(t.x, t.y, t.z));
      if (v.labels !== false && t.r > h * 2) { const [x, y] = outXY(site, t.x, t.y); d.text('L-PLNT-TEXT', x, y + h * 0.7, t.z, h, `${Math.round(t.h)}${u}`); }
    }
  }
  for (const src of BUILDING_SOURCES) {
    if (!v[src.key]) continue;
    const otln = `C-BLDG-OTLN-${src.tag}`, mass = `A-MASS-${src.tag}`;
    d.layer(otln, src.tag === 'FEMA' ? 4 : src.tag === 'MSFT' ? 3 : 6).layer(mass, 9);
    addBuildings(d, site.context[src.key] || [], otln, mass, P);
  }
  const h = labelHeight(site);
  for (const [kind, U] of Object.entries(UTIL)) {
    const us = v[U.key] ? (site.context.utilities || []).filter(u => u.kind === kind) : [];
    if (!us.length) continue;
    d.layer(U.dxf, kind === 'water' ? 5 : kind === 'sewer' ? 3 : 6);
    const lab = v.labels !== false && v.utilLabels && us.some(u => u.geom === 'line' && u.size);
    if (lab) d.layer(`${U.dxf}-TEXT`, kind === 'water' ? 5 : kind === 'sewer' ? 3 : 6);
    for (const u of us) {
      if (u.geom === 'point') { const [x, y] = outXY(site, u.pt[0], u.pt[1]); d.point(U.dxf, x, y, u.pt[2]); continue; }
      for (const l of u.lines) {
        d.polyline3d(U.dxf, l.map(([x, y, zz]) => P(x, y, zz)));          // on the ground: the records carry no depth
        if (lab && u.size && l.length > 3) { const m = l[l.length >> 1], [x, y] = outXY(site, m[0], m[1]); d.text(`${U.dxf}-TEXT`, x, y, m[2], labelHeight(site) * 0.8, `${utilSize(u)} ${U.tag}${u.material ? ` ${u.material}` : ''}`); }
      }
    }
  }
  if (v.zoning && (site.context.zoning || []).length) {
    d.layer('C-ZONE-LINE', 200);
    if (v.labels !== false && v.zoningLabels !== false) d.layer('C-ZONE-TEXT', 200);
    for (const z of site.context.zoning) for (const l of z.lines) d.polyline3d('C-ZONE-LINE', l.map(([x, y, zz]) => P(x, y, zz)));
  }
  if (site.ctxInclude.p && v.parcels) {
    d.layer('C-PROP-LINE', 6);
    if (v.labels !== false && v.parcelLabels !== false) d.layer('C-PROP-TEXT', 6);
    for (const pc of site.context.parcels) {
      for (const l of pc.lines) d.polyline3d('C-PROP-LINE', l.map(([x, y, z]) => P(x, y, z)));
    }
  }
  if (v.roadWidths && v.labels !== false && (site.context.widths || []).length) d.layer('C-ROAD-WDTH', 2);
  if (site.ctxInclude.f && v.flood) {
    d.layer('C-FLOD-ZONE', 5).layer('C-FLOD-PATT', 5).layer('C-FLOD-BFE', 4);
    if (v.labels !== false && v.floodLabels !== false) d.layer('C-FLOD-TEXT', 5);
    for (const z of site.context.floodZones) for (const l of z.hatch3d || []) d.polyline3d('C-FLOD-PATT', l.map(([x, y, zz]) => P(x, y, zz)));
    for (const z of site.context.floodZones) {
      for (const l of z.lines) d.polyline3d('C-FLOD-ZONE', l.map(([x, y, zz]) => P(x, y, zz)));
    }
    for (const b of site.context.bfes) {
      d.polyline3d('C-FLOD-BFE', b.line.map(([x, y, z]) => P(x, y, z)));
    }
  }
  // Parcel / flood / BFE labels, nudged apart; a leader line marks labels moved off their anchor.
  for (const it of labels.items) {
    const total = it.lines.reduce((a, l) => a + l.size * 1.4, 0);
    let y = it.y + total / 2;
    for (const l of it.lines) { y -= l.size * 0.7; d.text(l.layer, it.x, y, it.z, l.size, l.text); y -= l.size * 0.7; }
    if (Math.hypot(it.x - it.ax, it.y - it.ay) > h) {
      d.polyline3d(it.lines[0].layer, [[it.ax, it.ay, it.z], [it.x, it.y + (it.y > it.ay ? -total / 2 : total / 2), it.z]]);
    }
  }
  if (v.roadEdges && (site.context.widths || []).length) {
    d.layer('C-ROAD-EDGE-ARDOT', 2).layer('C-ROAD-PAVE-ARDOT', 52);
    for (const w of site.context.widths) {
      for (const e of w.roadEdges) d.polyline3d('C-ROAD-EDGE-ARDOT', e.map(([x, y, z]) => P(x, y, z)));
      for (const e of w.surfaceEdges) d.polyline3d('C-ROAD-PAVE-ARDOT', e.map(([x, y, z]) => P(x, y, z)));
    }
  }
  const osmLines = (on, layer, color, list, get) => {
    if (!on || !list?.length) return;
    d.layer(layer, color);
    for (const it of list) for (const l of get(it)) d.polyline3d(layer, l.map(([x, y, z]) => P(x, y, z)));
  };
  osmLines(v.parking, 'C-PRKG-OTLN', 8, site.context.parking, a => a.lines);
  osmLines(v.streetAreas, 'C-ROAD-AREA-OSM', 40, site.context.streetAreas, a => a.lines);
  osmLines(v.sidewalks, 'C-WALK-SDWK', 254, site.context.sidewalks, sw => [sw.line]);
  if (v.roads) d.layer('C-ROAD-CNTR', 2).layer('C-WALK-CNTR', 5);
  for (const r of v.roads ? site.context.roads : []) {
    const layer = r.kind === 'road' ? 'C-ROAD-CNTR' : 'C-WALK-CNTR';
    if (r.center.length > 1) d.polyline3d(layer, r.center.map(([x, y, z]) => P(x, y, z)));
    for (const e of r.edges) { d.layer('C-ROAD-EDGE', 7); d.polyline3d('C-ROAD-EDGE', e.map(([x, y, z]) => P(x, y, z))); }
  }
}

function addPoints(d, site) {
  d.layer('C-TOPO-PNTS', 3);
  const { pts } = site;
  for (let j = 0; j < pts.ny; j++) {
    for (let i = 0; i < pts.nx; i++) {
      const zv = pts.z[j * pts.nx + i];
      if (Number.isNaN(zv)) continue;
      const [x, y] = outXY(site, pts.x0 + i * pts.s, pts.y0 + j * pts.s);
      d.point('C-TOPO-PNTS', x, y, zv);
    }
  }
}

async function makePng(site, v) {
  const g = site.grid;
  const landscape = (g.nx >= g.ny);
  const canvas = document.createElement('canvas');
  canvas.width = landscape ? 3300 : 2550;
  canvas.height = landscape ? 2550 : 3300;
  const tinted = site.tinted;
  site.tinted = false;
  site.vis = v;
  site.meta = buildMeta(site);
  drawMap(canvas, site, 'print');
  site.tinted = tinted;
  return new Promise(res => canvas.toBlob(res, 'image/png'));
}

function makeReadme(site, v = vis()) {
  const z = site.zone;
  const u = site.units;
  const unitName = u === 'm' ? 'meters' : zoneUnitLabel(z);
  const [w, s, e, n] = [site.box.xmin, site.box.ymin, site.box.xmax, site.box.ymax];
  const p = projector(z);
  const llSW = p.inv([w, s]), llNE = p.inv([e, n]);
  const lines = [];
  const L_ = (...a) => lines.push(...a);
  L_('CONTOURS TO REVIT — PRELIMINARY TOPOGRAPHY',
    '==========================================',
    '',
    '*** PRELIMINARY — NOT SURVEY DATA ***',
    'Bare-earth surface from USGS 3DEP. Elevations are interpolated under buildings and',
    'trees and may differ substantially from field conditions. Use for feasibility and',
    'early design only. Obtain a boundary/topographic survey before design development.',
    '',
    `Generated:            ${site.generated.toISOString()}`,
    `Tool:                 Contours to Revit ${VERSION} (https://amrjacob.github.io/Contours-to-Revit/)`,
    '',
    'SOURCE DATA',
    '-----------',
    'Provider:             USGS 3D Elevation Program (3DEP), The National Map',
    `Service:              ${'https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer'}`,
    'Resolution used (share of site area):');
  for (const ct of site.dem.contributions) L_(`  - ${ct.tier.label}: ${(ct.share * 100).toFixed(1)}%`);
  L_('Datasets:');
  const items = site.dem.contributions.flatMap(ct => ct.items);
  if (!items.length) L_('  (default 3DEP mosaic — dataset not reported by the service)');
  for (const it of items) {
    L_(`  - ${it.title}`);
    if (it.start || it.end) L_(`      Collection: ${dateRange(it.start, it.end)}`);
    if (it.published) L_(`      Published:  ${it.published}`);
  }
  L_(`Sampling:             Server-side bilinear resampling to ~${fmt(site.dem.pixelMeters.x, 2)} m, then bilinear interpolation to the point grid.`,
    '',
    'COORDINATES',
    '-----------',
    `Horizontal:           NAD83 State Plane ${z.name}, EPSG:${z.code}`,
    `Horizontal units:     ${unitName}`,
    `Vertical datum:       NAVD88 (as delivered by 3DEP)`,
    `Vertical units:       ${unitName}`);
  if (z.note) L_(`Note:                 ${z.note}.`);
  if (site.base[0] || site.base[1]) {
    L_(`LOCAL ORIGIN:         X/Y have the base point (${site.base[0].toFixed(3)}, ${site.base[1].toFixed(3)}) ${u} SUBTRACTED.`,
      `                      ${state.origin && site.originPicked ? `Picked on the map: ${state.origin.label} (${state.origin.lat.toFixed(7)}, ${state.origin.lon.toFixed(7)}).` : 'South-west corner of the site, rounded down to 100.'}`,
      '                      (0,0) in these files = that point. Add the base point back to recover true State Plane',
      '                      coordinates. In Revit: link/import "Auto - Origin to Origin" so (0,0) lands on the Internal',
      '                      Origin; to report real coordinates, set the Survey Point to the base point values above.',
      '                      The DXF marks the origin on layer C-ORIG.');
  } else {
    L_('Local origin:         none — X/Y are true State Plane coordinates.');
  }
  if (site.rot) {
    L_(`ROTATION:             X/Y are ROTATED about the local origin so project north points up (+Y).`,
      `                      Project north = ${bearingText(site.rot, 4)} of grid north (${site.rot.toFixed(4)}° clockwise).`,
      '                      The aerial JPG is turned the same way; layer C-ORIG-NRTH shows grid and true north.');
  }
  if (datumOf(site)) {
    L_(`ELEVATION DATUM:      ${datumOf(site).toFixed(3)} ${u} SUBTRACTED from every Z (CSV and DXF). Z = 0 is elevation ${datumOf(site).toFixed(2)}.`);
  }
  const rtx = revitText(site);
  if (rtx) L_('', ...rtx.split('\r\n'), '');
  L_(`Grid north vs true:   true north is ${Math.abs(site.convergence).toFixed(3)}° ${site.convergence >= 0 ? 'east' : 'west'} of grid north at the site centre.`,
    '',
    'SITE',
    '----',
    `Bounding box (${unitName}, before any local-origin shift):`,
    `  X ${(w * site.toOut).toFixed(2)} to ${(e * site.toOut).toFixed(2)}`,
    `  Y ${(s * site.toOut).toFixed(2)} to ${(n * site.toOut).toFixed(2)}`,
    `Bounding box (WGS84): SW ${llSW[1].toFixed(6)}, ${llSW[0].toFixed(6)}  NE ${llNE[1].toFixed(6)}, ${llNE[0].toFixed(6)}`,
    `Point grid:           ${site.pts.nx} x ${site.pts.ny} at ${site.spacingOut} ${u} spacing (${(site.pts.nx * site.pts.ny - site.pStats.missing)} points)`,
    `Elevation range:      ${site.pStats.min.toFixed(2)} to ${site.pStats.max.toFixed(2)} ${u}`,
    `Contours:             ${site.interval} ${u} interval; index (major) every ${site.interval * 5} ${u}${$('smooth').checked ? '; lightly smoothed' : ''}`,
    ...(site.bldgSurface ? [`Buildings in surface:  ${site.bldgSurface.count} ${site.bldgSurface.label} footprints ${site.bldgSurface.mode === 'pad'
      ? `as flat pads at the highest ground along each footprint + ${site.bldgSurface.ffe} ft (ASSUMED floor elevations)`
      : `raised to the roof (${site.bldgSurface.known} with data heights, the rest assumed ${site.bldgSurface.h} ft)`} — not surveyed`] : []),
    '',
    'FILES',
    '-----',
    `Layers included in the DXF and PNG (as shown in the app's Layers panel): ${LAYERS.filter(l => v[l.key] && !l.screen && (!l.sub || v[l.sub]) && (l.key !== 'points')).map(l => l.label).join(', ') || 'none'}${v.points ? ', Grid points (DXF only)' : ''}${v.labels === false ? ' (labels off)' : ''}.`,
    '*_points.csv     X,Y,Z, comma-delimited, no header. Revit: Massing & Site > Toposolid >',
    '                 Create from Import > Specify Points File (Toposurface in Revit 2023 and',
    '                 earlier). Choose the same units as this file when prompted. Always the full terrain grid.',
    '*.dxf            AutoCAD R12 DXF with the layers shown in the app. 3D polylines carry true Z on every vertex.',
    ...(v.contours ? ['                 C-TOPO-MAJR / C-TOPO-MINR  index / intermediate contours; C-TOPO-TEXT labels'] : []),
    ...(v.points ? ['                 C-TOPO-PNTS  the CSV grid as 3D POINT entities'] : []),
    ...BUILDING_SOURCES.filter(b => v[b.key]).map(b => `                 C-BLDG-OTLN-${b.tag} / A-MASS-${b.tag}  ${b.short}: footprints at the lowest ground point / massing (3DFACE)`),
    ...(v.roads ? ['                 C-ROAD-CNTR  road centerlines (OSM/TIGER), draped; C-WALK-CNTR paths'] : []),
    ...(v.roadEdges ? ['                 C-ROAD-EDGE-ARDOT / C-ROAD-PAVE-ARDOT  edges from ArDOT RECORDED widths (traveled way / paved), draped'] : []),
    ...(v.roadWidths && v.labels !== false ? ['                 C-ROAD-WDTH  ArDOT lanes / widths labels'] : []),
    ...(v.parcels && site.ctxInclude.p ? [`                 C-PROP-LINE  parcel lines draped on terrain${v.labels !== false && v.parcelLabels !== false ? '; C-PROP-TEXT parcel ID / owner' : ''}`] : []),
    ...(v.trees && site.context?.trees?.length ? ['                 L-PLNT-TREE  existing trees from lidar: crown outline at the ground + trunk point; L-PLNT-TEXT height (estimate, not a tree survey)'] : []),
    ...(v.flood ? ['                 C-FLOD-ZONE  flood zone boundaries draped; C-FLOD-PATT hatch (floodway cross-hatched,', '                 SFHA single hatch, shaded X sparse); C-FLOD-BFE lines AT the BFE' + (v.labels !== false && v.floodLabels !== false ? '; C-FLOD-TEXT labels' : '')] : []),
    `                 REVIT: Insert > Link CAD (or Import CAD) > set "Import units" to ${u === 'm' ? 'METERS' : 'FEET'} — do not rely on`,
    '                 Auto-Detect (older DXF readers default to inches). Positioning: "Auto - Origin to Origin"',
    '                 unless you have set up shared coordinates.',
    '*_map.png        Printable map over aerial imagery with the same layers, grid-north up.',
    ...(() => {
      const e = aerialExtent(site), uu = u === 'm' ? 'm' : 'ft', img = site._aerial;
      return [
        `*_aerial.jpg     Clean aerial photo of the site box, ${site.rot ? 'turned so project north is up (white corners)' : 'grid-north up'}, no linework` + (img ? ` (${img.w} x ${img.h} px, ${img.ftPerPx.toFixed(2)} ft/px; ${img.credit})` : '') + '.',
        '*_aerial.jgw     World file: places the JPG automatically in AutoCAD / Civil 3D / GIS (same coordinates as the DXF).',
        `*_aerial_underlay.jpg / .jgw   Same image processed as a drawing underlay: ${ulSettings.sat}% colour, ${ulSettings.wash}% washed toward white.`,
        `                 Image extent: ${e.w.toFixed(3)} x ${e.h.toFixed(3)} ${uu}`,
        `                 Lower-left corner: X ${e.x0.toFixed(3)}, Y ${e.y0.toFixed(3)}   Upper-right: X ${e.x1.toFixed(3)}, Y ${e.y1.toFixed(3)}`,
        '                 REVIT (Insert > Image does not read world files):',
        '                   1. Link the DXF (Origin to Origin) so layer C-IMAG-BNDY shows the image frame.',
        '                   2. In a plan view: Insert > Image, place it anywhere.',
        `                   3. Properties: check Lock Proportions, set Width = ${e.w.toFixed(3)} ${uu}.`,
        '                   4. Move the image by its lower-left corner onto the frame\'s lower-left corner (or use the',
        '                      coordinates above). Set Draw Layer = Background to keep it under the model.',
        site.rot ? '                 The image is already turned to project north — no rotation needed in Revit.' : '                 Grid north is up; set a project north in the app to get a pre-turned image.',
      ];
    })(),
    '',
    `Map imagery: ${site.imagery ? site.imageryCredit + imgDetailNote(site) : 'none (hillshade shown)'}.`,
    ...imgReadmeLines(site),
    '');
  if (site.context && (BUILDING_SOURCES.some(b => v[b.key]) || v.roads || v.parking || v.streetAreas || v.sidewalks || v.roadWidths || v.roadEdges || v.parcels || v.flood)) {
    const bs = site.context.buildings;
    const dates = [...new Set(bs.map(b => b.imageDate).filter(Boolean))].sort();
    const roads = site.context.roads.filter(r => r.kind === 'road');
    L_('SITE CONTEXT (approximate — verify in the field)',
      '-------------------------------------------------');
    if (v.buildings) {
      L_(`Buildings:            ${bs.length} footprints from FEMA/ORNL USA Structures`,
        '                      https://gis-fema.hub.arcgis.com/pages/usa-structures',
        `Footprint imagery:    ${dates.length ? (dates.length > 1 ? `${dates[0]} to ${dates.at(-1)}` : dates[0]) : 'not reported'} (newer buildings may be missing)`,
        `Heights:              ${bs.filter(b => b.heightKnown).length} of ${bs.length} from the dataset (meters; lidar-derived where`,
        '                      available, otherwise modelled by ORNL). Missing heights use 3.5 m (one storey).',
        '                      Massing is a flat-roofed extrusion from the LOWEST ground point under each footprint.');
    }
    if (v.bldgBest) {
      const cb = site.context.bldgBest || [];
      const from = k => cb.filter(b => b.combinedFrom === k).length;
      L_(`Buildings (BEST):     ${cb.length} combined footprints — ${from('bldgOsm')} OpenStreetMap, ${from('bldgMs')} Microsoft, ${from('buildings')} FEMA/ORNL`,
        '                      (a footprint is skipped when a better source already maps it; FEMA/ORNL footprints, which include',
        '                      demolished buildings, only when the site has no OSM or Microsoft ones). Heights: lidar where measured,',
        `                      else the footprint's own or an overlapping dataset height; ${cb.filter(b => !b.heightKnown).length} use 3.5 m. ${massStyle() === 'clean' ? 'Footprints squared up' : 'Footprints as mapped'}.`);
    }
    if (v.bldgMs) {
      const ms = site.context.bldgMs || [];
      const mh = ms.filter(b => b.heightKnown).length;
      L_(`Buildings (MSFT):     ${ms.length} footprints from Microsoft Building Footprints (machine-detected from imagery).`,
        mh ? `                      Heights: ${mh} of ${ms.length} are Microsoft's machine-learning estimates (Global ML Building Footprints, ODbL),`
          : '                      Esri-hosted copy, no heights.',
        mh ? '                      not measured; others use 3.5 m. Flat roofs — roof shapes are not in the data.'
          : '                      Massing uses 3.5 m (one storey).');
    }
    if (site.lidar) L_(`Building lidar:       ${lidarSummary(site, false)}`,
      '                      Heights are measured against the lidar ground beside each footprint; roofs are a',
      `                      ${site.lidar.cellFt || 5} ft grid fitted to the returns. The lidar has roughly one return per 2–3 ft, so a`,
      '                      finer grid is interpolated between them; small dormers, parapets and equipment are smoothed.');
    const ti = site.context.treeInfo;
    if (v.trees && ti && !ti.error) L_(`Trees:                ${(site.context.trees || []).length} from USGS 3DEP lidar (${ti.name}${ti.year ? `, flown ${ti.year}` : ''}), ${Math.round(ti.canopy * 100)}% canopy cover.`,
      '                      Canopy height above the lidar\'s own ground at 1 m cells; treetops are local highs and crowns are grown',
      '                      down from each top. Positions, heights and crown spread are estimates (dense groves may merge or split;',
      '                      leaf-off flights show smaller crowns). Not a tree survey: species, trunk size and condition are not known.');
    if (v.bldgOsm) {
      const os = site.context.bldgOsm || [];
      L_(`Buildings (OSM):      ${os.length} footprints from OpenStreetMap (© OpenStreetMap contributors, ODbL; hand-mapped).`,
        `                      Heights: ${os.filter(b => b.heightKnown).length} of ${os.length} from height= or building:levels × 3.2 m; others use 3.5 m.`);
    }
    if (v.roads) {
      L_(`Roads:                ${roads.length} segments, ${site.context.roads.length - roads.length} paths, from ${site.roadsSource === 'tiger' ? 'US Census TIGER/Line (public domain)' : 'OpenStreetMap (© OpenStreetMap contributors, ODbL), via Esri\'s hosted OSM North America layer'}`,
        '                      CENTERLINES ONLY. None of these sources publish pavement edges, so no edge lines are drawn;',
        '                      city/county GIS or a survey may have edge-of-pavement data. Bridges are draped on the ground.');
    }
    if (v.parking || v.streetAreas || v.sidewalks) {
      L_(`OSM areas:            ${site.areasFailed ? 'NOT INCLUDED — Overpass did not respond; regenerate to retry' : `${(site.context.parking || []).length} parking lots, ${(site.context.streetAreas || []).length} street-surface areas, ${(site.context.sidewalks || []).length} sidewalk lines`}`,
        `                      from OpenStreetMap (© OpenStreetMap contributors, ODbL), hand-mapped; coverage varies by town.`,
        `                      Data: ${site.context.areasSource?.source === 'site' ? `weekly Arkansas extract (Geofabrik), OSM data as of ${site.context.areasSource.dataDate}` : 'live Overpass query'}.`,
        '                      Layers: C-PRKG-OTLN parking outlines, C-ROAD-AREA-OSM street surfaces, C-WALK-SDWK sidewalks (draped).');
    }
    if ((v.roadWidths || v.roadEdges) && site.ctxInclude.p) {
      const ws = site.context.widths || [];
      L_(`Road widths:          ${site.widthsFailed ? 'NOT INCLUDED — ArDOT service did not respond' : `${ws.length} segment(s) with a RECORDED roadway width (feet), from ArDOT:`}`,
        '                      live Road Inventory (state highway system) + 2019 full inventory copy (ADEM) for other roads.');
      for (const t of [...new Set(ws.map(w => `${w.text}  [${w.source}]`))]) L_(`                      - ${t}`);
      if (v.roadEdges) L_('                      Edge lines (C-ROAD-EDGE-ARDOT = traveled way, C-ROAD-PAVE-ARDOT = paved incl. shoulders) are',
        '                      offset from ArDOT\'s centerline by half the recorded width — assumes the road is centred on it.',
        '                      Roads without a recorded width get no edge lines.');
    }
    if (v.parcels && site.ctxInclude.p) {
      L_(`Parcels:              ${site.context.parcels.length} from the Arkansas GIS Office statewide parcel layer (CAMP / county assessor data).`,
        '                      Assessor parcel lines are NOT boundary survey lines; offsets of several feet are common.');
    }
    if (site.context.utilSrc && (site.context.utilities || []).length) {
      const us = site.context.utilities, n = k => us.filter(u => u.kind === k && v[UTIL[k].key]).length;
      L_(`Utilities:            ${n('water')} water, ${n('sewer')} sanitary sewer, ${n('storm')} storm items — ${site.context.utilSrc.credit}`,
        '                      Schematic utility records drawn on the ground surface (no depths). Approximate locations only:',
        '                      call Arkansas 811 and get the utility\'s as-builts before design or digging.');
    }
    if (v.zoning && site.context.zoningSrc?.city) {
      const zs = site.context.zoning || [];
      L_(`Zoning:               ${zs.length ? [...new Set(zs.map(z => z.zone))].sort().join(', ') : 'none mapped on this site'} — ${site.context.zoningSrc.credit}`,
        '                      Confirm the district with the city before relying on it.');
    }
    if (v.flood) {
      const fz = site.context.floodZones;
      const dfirms = [...new Set(fz.map(z => z.dfirm).filter(Boolean))];
      L_(`Flood zones:          ${site.floodFailed ? 'NOT INCLUDED — the FEMA service did not respond; regenerate to retry' : fz.length ? [...new Set(fz.map(z => z.text))].join('; ') : 'none mapped on this site'}`,
        '                      Source: FEMA National Flood Hazard Layer (NFHL), https://hazards.fema.gov/',
        `                      ${dfirms.length ? `FIRM database(s): ${dfirms.join(', ')}. ` : ''}Confirm against the effective FIRM panel and any LOMRs.`,
        `                      BFE lines: ${site.context.bfes.length}${site.context.bfes.length ? ` (values as published, ${site.context.bfes[0].unit || 'feet'} ${site.context.bfes[0].datum || ''}`.trimEnd() + ')' : ''}.`);
    }
    for (const n of site.contextNotes) L_(`Note:                 ${n}`);
    L_('');
  }
  return lines.join('\r\n');
}

function baseName(site) {
  const { lat, lng } = site.center;
  const d = site.generated.toISOString().slice(0, 10).replace(/-/g, '');
  return `topo_${Math.abs(lat).toFixed(4)}${lat >= 0 ? 'N' : 'S'}_${Math.abs(lng).toFixed(4)}${lng >= 0 ? 'E' : 'W'}_${d}`;
}

const MAKERS = {
  csv: (s, v) => ({ name: `${baseName(s)}_points.csv`, data: makeCsv(s), type: 'text/csv' }),
  dxf: (s, v) => ({ name: `${baseName(s)}.dxf`, data: makeDxf(s, v), type: 'application/dxf' }),
  png: async (s, v) => ({ name: `${baseName(s)}_map.png`, data: await makePng(s, v), type: 'image/png' }),
  readme: (s, v) => ({ name: `${baseName(s)}_README.txt`, data: makeReadme(s, v), type: 'text/plain' }),
  jpg: async (s, v) => { const a = await fetchAerialExport(s); return { name: `${baseName(s)}_aerial.jpg`, data: a.blob, type: 'image/jpeg' }; },
  jgw: async (s, v) => { const a = await fetchAerialExport(s); return { name: `${baseName(s)}_aerial.jgw`, data: makeWorldFile(s, a), type: 'text/plain' }; },
  ulJpg: async (s, v) => { const a = await fetchAerialExport(s); return { name: `${baseName(s)}_aerial_underlay.jpg`, data: await makeUnderlayBlob(a.blob), type: 'image/jpeg' }; },
  ulJgw: async (s, v) => { const a = await fetchAerialExport(s); return { name: `${baseName(s)}_aerial_underlay.jgw`, data: makeWorldFile(s, a), type: 'text/plain' }; },
};

// ---------- Project folder: overwrite fixed file names so Revit links can simply Reload ----------
// Chromium browsers (Chrome, Edge) only. The folder handle is kept in IndexedDB; the browser asks again for
// permission in each new session, on the first download click.
const FOLDER_OK = 'showDirectoryPicker' in window;
const idb = {
  open() { return new Promise((res, rej) => { const r = indexedDB.open('c2r', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  async get(k) { const db = await this.open(); return new Promise(res => { const q = db.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(undefined); }); },
  async keys() { const db = await this.open(); return new Promise(res => { const q = db.transaction('kv').objectStore('kv').getAllKeys(); q.onsuccess = () => res(q.result || []); q.onerror = () => res([]); }); },
  async set(k, v) { const db = await this.open(); return new Promise(res => { const t = db.transaction('kv', 'readwrite'); if (v === undefined) t.objectStore('kv').delete(k); else t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = res; }); },
};
const folder = { handle: null, prefix: (() => { try { return localStorage.getItem('c2r-prefix') || 'site'; } catch { return 'site'; } })() };

/** Fixed names in the project folder, by output kind. */
function folderName(kind) {
  const p = (folder.prefix || 'site').replace(/[\\/:*?"<>|]+/g, '-');
  return { csv: `${p}_points.csv`, dxf: `${p}_existing.dxf`, png: `${p}_map.png`, readme: `${p}_README.txt`,
    jpg: `${p}_aerial.jpg`, jgw: `${p}_aerial.jgw`, ulJpg: `${p}_aerial_underlay.jpg`, ulJgw: `${p}_aerial_underlay.jgw`, revit: `${p}_revit-coordinates.txt`,
    newDxf: `${p}_new.dxf`, newCsv: `${p}_new_points.csv`, design: `${p}_design.json` }[kind];
}

function updateFolderUi() {
  const box = $('folder-box');
  if (!FOLDER_OK) {
    $('folder-hint').textContent = 'Saving into a fixed project folder needs Chrome or Edge. In this browser, files go to your Downloads folder.';
    $('folder-pick').hidden = true; $('folder-off').hidden = true; $('folder-prefix-row').hidden = true;
    $('sum-export').textContent = '→ Downloads';
    $('folder-sum').textContent = '— Chrome or Edge only';
    return;
  }
  box.classList.toggle('on', !!folder.handle);
  $('sum-export').textContent = folder.handle ? `→ ${folder.handle.name}` : '→ Downloads';
  $('folder-sum').textContent = folder.handle ? `— ${folder.handle.name}` : '— off (Downloads)';
  $('folder-pick').textContent = folder.handle ? `📁 ${folder.handle.name}` : 'Choose folder…';
  $('folder-off').hidden = !folder.handle;
  $('folder-prefix-row').hidden = !folder.handle;
  $('folder-hint').innerHTML = folder.handle
    ? `Downloads replace <code>${escapeHtml(folderName('dxf'))}</code>, <code>${escapeHtml(folderName('jpg'))}</code> and the rest in this folder. In Revit, link them from here once; after a change, download again and click <strong>Reload</strong> in Manage Links.`
    : 'Optional. Normally Chrome drops each download into Downloads, and a second download becomes “site (1).dxf”. Choose your project folder here and every download is written there under the same name, replacing the old one — so you link it in Revit once and just click Reload in Manage Links after changes. Chrome asks permission once per folder.';
}

$('folder-pick').addEventListener('click', async () => {
  try {
    folder.handle = await window.showDirectoryPicker({ id: 'c2r-project', mode: 'readwrite' });
    await idb.set('folder', folder.handle);
    updateFolderUi();
    setStatus(`Downloads will be saved into “${folder.handle.name}”.`);
  } catch (err) { if (err?.name !== 'AbortError') setStatus(`Couldn't use that folder: ${err.message}`, true); }
});
$('folder-off').addEventListener('click', async () => { folder.handle = null; await idb.set('folder', undefined); updateFolderUi(); setStatus('Back to normal downloads.'); });
$('folder-prefix').value = folder.prefix;
$('folder-prefix').addEventListener('change', e => {
  folder.prefix = e.target.value.trim() || 'site';
  e.target.value = folder.prefix;
  try { localStorage.setItem('c2r-prefix', folder.prefix); } catch { /* ignore */ }
  updateFolderUi();
});
if (FOLDER_OK) idb.get('folder').then(h => { if (h) { folder.handle = h; updateFolderUi(); } }).catch(() => {});
updateFolderUi();

/** Ask for write access to the project folder (needs the click that started the download). */
async function folderReady() {
  if (!folder.handle) return false;
  const opts = { mode: 'readwrite' };
  if ((await folder.handle.queryPermission(opts)) === 'granted') return true;
  return (await folder.handle.requestPermission(opts)) === 'granted';
}

async function writeToFolder(kind, data, type) {
  const name = folderName(kind);
  const fh = await folder.handle.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(data instanceof Blob ? data : new Blob([data], { type }));
  await w.close();
  return name;
}

const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function saveBlob(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  if (IOS && navigator.canShare) {
    const file = new File([blob], name, { type: blob.type || type || 'application/octet-stream' });
    if (navigator.canShare({ files: [file] })) { shareFile(file, blob, name); return; }
  }
  anchorSave(blob, name);
}
/** Share sheet needs a fresh tap; if the work before it took too long, offer a button to tap. */
async function shareFile(file, blob, name) {
  try { await navigator.share({ files: [file] }); return; } catch (e) {
    if (e.name === 'AbortError') return;
    if (e.name !== 'NotAllowedError') { anchorSave(blob, name); return; }
  }
  const t = document.createElement('div');
  t.className = 'save-toast';
  t.innerHTML = `<span>${escapeHtml(name)} is ready</span><button type="button" class="btn btn-primary">Save / share</button><button type="button" class="btn btn-quiet" aria-label="Dismiss">✕</button>`;
  const [go, x] = t.querySelectorAll('button');
  go.addEventListener('click', async () => { t.remove(); try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') anchorSave(blob, name); } });
  x.addEventListener('click', () => t.remove());
  document.body.appendChild(t);
}
function anchorSave(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

document.querySelectorAll('.dl, .dl-link').forEach(b => b.addEventListener('click', async () => {
  const site = state.result;
  if (!site || !b.dataset.out) return;
  const kind = b.dataset.out;
  const label = (b.querySelector('.dl-name') || b).textContent.replace(/ only$/, '');
  const v = vis();
  // Permission must be asked while the click still counts as a user gesture, so before any other work.
  let toFolder = false;
  try { toFolder = await folderReady(); } catch { toFolder = false; }
  if (folder.handle && !toFolder) setStatus('No permission for the project folder — using normal downloads.', true);
  setStatus(`Preparing ${label}…`);
  await tick();
  try {
    if (toFolder) {
      const kinds = kind === 'zip' ? ['csv', 'dxf', 'png', 'jpg', 'jgw', 'ulJpg', 'ulJgw', 'readme']
        : kind === 'jpg' ? ['jpg', 'jgw', 'ulJpg', 'ulJgw'] : [kind];
      const written = [];
      for (const k of kinds) {
        const f = await MAKERS[k](site, v);
        if (f) written.push(await writeToFolder(k, f.data, f.type));
      }
      const rt = revitText(site);
      if (rt && (kind === 'dxf' || kind === 'zip')) written.push(await writeToFolder('revit', rt, 'text/plain'));
      setStatus(`Saved to “${folder.handle.name}”: ${written.join(', ')}.${kind === 'dxf' || kind === 'jpg' || kind === 'zip' ? ' In Revit: Manage Links › Reload.' : ''}`);
      return;
    }
    if (kind === 'zip') {
      const zip = new JSZip();
      const zdir = zip.folder(baseName(site));
      for (const k of ['csv', 'dxf', 'png', 'jpg', 'jgw', 'ulJpg', 'ulJgw', 'readme']) {
        const f = await MAKERS[k](site, v);
        if (f) zdir.file(f.name, f.data);
      }
      const rt = revitText(site);
      if (rt) zdir.file(`${baseName(site)}_revit-coordinates.txt`, rt);
      saveBlob(`${baseName(site)}.zip`, await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }));
    } else {
      const f = await MAKERS[kind](site, v);
      if (!f) throw new Error('nothing to export');
      saveBlob(f.name, f.data, f.type);
      if (kind === 'jpg') {
        // Also deliver the world file and the underlay version (with its own world file).
        const extra = [await MAKERS.jgw(site, v), await MAKERS.ulJpg(site, v), await MAKERS.ulJgw(site, v)];
        extra.forEach((x, i) => setTimeout(() => saveBlob(x.name, x.data, x.type), 400 * (i + 1)));
      }
    }
    setStatus(`Downloaded ${label}.`);
  } catch (err) {
    console.error(err);
    setStatus(`Couldn't create ${label}: ${err.message}`, true);
  }
}));

// ---------- Local origin: pick on the map with snapping ----------
state.origin = null; // { lat, lon, label }
let originMarker = null;

/** Base point (output units) subtracted from X/Y. */
function baseFor(zone, toOut, pts) {
  if (!$('local-origin').checked) return [0, 0];
  if (state.origin) {
    const [x, y] = projector(zone).fwd([state.origin.lon, state.origin.lat]);
    return [x * toOut, y * toOut];
  }
  return [Math.floor(pts.x0 * toOut / 100) * 100, Math.floor(pts.y0 * toOut / 100) * 100];
}

// ---------- Building alignment: project-north rotation + elevation datum ----------
// rot: bearing of the building's "up" direction, ° clockwise from grid north. datum: Z subtracted (output units).
const align = { rot: 0, datum: null, northRef: 'grid', zeroAtOrigin: false, ...(session.get('align') || {}) };
const saveAlign = () => session.set('align', align);
const normDeg = a => { let x = ((a % 360) + 540) % 360 - 180; if (Object.is(x, -0) || Math.abs(x) < 1e-9) x = 0; return x; };
/** "12.50° EAST" / "3.00° WEST" — clockwise positive. */
function bearingText(a, dec = 2) {
  const x = normDeg(a);
  return x === 0 ? '0°' : `${Math.abs(x).toFixed(dec)}° ${x > 0 ? 'EAST' : 'WEST'}`;
}

function setRot(a, why) {
  align.rot = Math.round(normDeg(Number(a) || 0) * 1e4) / 1e4;
  saveAlign();
  $('rot-deg').value = String(align.rot);
  applyOrigin();
  if (why) setStatus(why);
}
$('rot-deg').addEventListener('change', e => setRot(e.target.value, 'Project north updated — downloads use it, no need to generate again.'));
$('rot-90').addEventListener('click', () => setRot(align.rot + 90, 'Project north turned 90°.'));
$('rot-0').addEventListener('click', () => setRot(0, 'Rotation cleared — grid north is up.'));
$('datum').addEventListener('change', e => {
  const v = e.target.value.trim();
  align.datum = v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
  align.zeroAtOrigin = false; // a typed datum replaces "ground at origin = 0"
  saveAlign(); applyOrigin();
});
$('origin-zero').addEventListener('change', e => {
  align.zeroAtOrigin = e.target.checked;
  if (!align.zeroAtOrigin) { align.datum = null; $('datum').value = ''; }
  saveAlign(); applyOrigin();
  if (align.zeroAtOrigin) setStatus(state.result && align.datum != null ? `Elevation ${align.datum.toFixed(2)} at the origin becomes 0 in the files.` : 'The ground at the origin will become 0 once the site is generated.');
});
$('datum-ground').addEventListener('click', () => {
  const site = state.result;
  const z = site && originGround(site);
  if (!Number.isFinite(z)) { setStatus('Survey the site first so the ground elevation at the origin is known.', true); return; }
  align.datum = Math.round(z * 100) / 100;
  align.zeroAtOrigin = true;
  $('datum').value = align.datum.toFixed(2);
  saveAlign(); applyOrigin();
  setStatus(`Datum set to the ground at the origin: ${align.datum.toFixed(2)} ${site.units}.`);
});
/** Ground elevation (output units) at the local origin, from the DEM. */
function originGround(site) {
  if (!site.originNative) return NaN;
  const [lon, lat] = projector(site.zone).inv(site.originNative);
  return sample(site.dem, lon, lat) * site.zPerM;
}

function applyOrigin() {
  const on = $('local-origin').checked;
  $('reset-origin').hidden = !state.origin;
  const site = state.result;
  if (site) {
    site.base = baseFor(site.zone, site.toOut, site.pts);
    site.originPicked = !!state.origin && on;
    site.originNative = on ? [site.base[0] / site.toOut, site.base[1] / site.toOut] : null;
    site.rot = on ? align.rot : 0;       // rotating about true State Plane (0,0) would be meaningless
    // "Ground at the origin = 0": follow the origin wherever it's picked.
    if (on && align.zeroAtOrigin) {
      const z = originGround(site);
      if (Number.isFinite(z)) { align.datum = Math.round(z * 100) / 100; saveAlign(); $('datum').value = align.datum.toFixed(2); }
    }
    site.datum = align.datum;
  }
  $('origin-zero').checked = !!align.zeroAtOrigin;
  $('origin-zero').disabled = !on;
  document.querySelector('.origin-zero').classList.toggle('disabled', !on);
  $('datum-sum').textContent = align.datum != null ? `— ${align.datum.toFixed(2)} = 0` : '— none';
  $('pn-sum').textContent = !on ? '— needs a local origin' : align.rot ? `— ${bearingText(align.rot).toLowerCase()} of grid north` : '— grid north up';
  $('align-box').classList.toggle('disabled', !on);
  $('rot-hint').textContent = !on
    ? 'Turn on the local origin to rotate — the files rotate about it.'
    : align.rot
    ? `Project north (up in Revit) is ${bearingText(align.rot).toLowerCase()} of grid north. Files are turned so it points up.`
    : '0 = grid north up. Pick the origin on a building corner, then pick a point along a wall or grid line that should run straight up in your Revit plan.';
  $('datum-hint').textContent = align.datum != null
    ? `Z in the files = elevation − ${align.datum.toFixed(2)}. That elevation becomes 0 (Level 1).`
    : 'Enter the finished floor elevation (e.g. 512.50) to make it 0 in the files, so Level 1 can stay at 0′.';
  updateRevitCard();
  revitSiteChanged();
  drawNorthIndicator();
  $('sum-place').textContent = !on ? 'State Plane coordinates'
    : [state.origin ? 'origin picked' : 'SW corner', align.rot ? `PN ${bearingText(align.rot, 1).replace('EAST', 'E').replace('WEST', 'W')}` : '', align.datum != null ? `datum ${align.datum.toFixed(2)}` : ''].filter(Boolean).join(' · ');
  $('step-place').classList.toggle('done', on && !!state.origin);
  const u = site ? site.units : units();
  if (!on) $('origin-hint').textContent = 'Off — X/Y are true State Plane coordinates.';
  else if (state.origin) {
    $('origin-hint').textContent = site
      ? `Origin: ${state.origin.label} — E ${fmt(site.base[0], 3)}, N ${fmt(site.base[1], 3)} ${u} (State Plane).`
      : `Origin: ${state.origin.label} (${state.origin.lat.toFixed(6)}, ${state.origin.lon.toFixed(6)}).`;
  } else {
    $('origin-hint').textContent = site
      ? `Origin: south-west corner, rounded — E ${fmt(site.base[0], 0)}, N ${fmt(site.base[1], 0)} ${u}.`
      : 'Origin: south-west corner of the site, rounded to 100.';
  }
  if (originMarker) { map.removeLayer(originMarker); originMarker = null; }
  if (on && (state.origin || site)) {
    let ll = state.origin ? [state.origin.lat, state.origin.lon] : null;
    if (!ll && site) { const [lon, lat] = projector(site.zone).inv(site.originNative); ll = [lat, lon]; }
    if (ll) {
      originMarker = L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'origin-icon', iconSize: [28, 28], iconAnchor: [14, 14],
        html: '<svg width="28" height="28" viewBox="0 0 28 28"><circle cx="14" cy="14" r="6" fill="none" stroke="#fff" stroke-width="3"/><circle cx="14" cy="14" r="6" fill="none" stroke="#e8913f" stroke-width="1.6"/><path d="M14 0v9M14 19v9M0 14h9M19 14h9" stroke="#e8913f" stroke-width="1.6"/></svg>' }) }).addTo(map);
    }
  }
  if (!$('preview').hidden) renderPreview();
}

// ---------- Revit coordinates card ----------
/** Values for Revit's Manage > Coordinates > Specify Coordinates at Point, picked at the local origin. */
function revitValues(site) {
  if (!site || !site.originNative) return null;
  const u = site.units === 'm' ? 'm' : 'ft';
  const toward = align.northRef === 'true' ? (site.convergence || 0) : 0; // "true north" Revit should use, as a grid bearing
  const ang = normDeg(toward - (site.rot || 0));                          // from project north to that north, clockwise +
  return {
    u, ns: site.base[1], ew: site.base[0],
    elev: datumOf(site),
    ang, angText: ang === 0 ? '0.00°' : `${Math.abs(ang).toFixed(2)}° ${ang > 0 ? 'East' : 'West'}`,
    ground: originGround(site),
    label: site.originPicked && state.origin ? state.origin.label : 'South-west corner of the site (not a building point — pick one on the map)',
  };
}

function revitSteps(rv) {
  return [
    `Model the building with this reference point at Revit's internal origin${rv.elev ? `, and Level 1 at 0′ (= ${rv.elev.toFixed(2)} real)` : ' — files keep real elevations, so set Level 1 to its real elevation'}.`,
    `Insert › Link CAD › the DXF: Positioning "Auto – Origin to Origin", Import units ${rv.u === 'm' ? 'Meters' : 'Feet'}.`,
    'Manage › Coordinates › Specify Coordinates at Point › click the reference point › enter the values above.',
    'When placement changes: update origin / north here, download into the project folder again, then Manage Links › Reload and repeat step 3.',
  ];
}

function updateRevitCard() {
  const body = $('revit-card-body');
  if (!body) return;
  const site = state.result;
  const rv = revitValues(site);
  $('revit-copy').hidden = !rv;
  $('revit-sum').textContent = rv ? `— elev. ${fmt(rv.elev, 2)}, ${rv.angText}` : '';
  if (!rv) {
    body.innerHTML = `<p class="hint">${site ? 'Turn on <strong>Use a local origin</strong> (and pick it on a building corner) to get the values for Revit.' : 'Survey the site to see the values.'}</p>`;
    return;
  }
  const n = (v, d = 3) => fmt(v, d);
  body.innerHTML = `
    <p class="rc-ref">At: <strong>${escapeHtml(rv.label)}</strong></p>
    <dl class="rc-vals">
      <div><dt>North/South</dt><dd>${n(rv.ns)} ${rv.u}</dd></div>
      <div><dt>East/West</dt><dd>${n(rv.ew)} ${rv.u}</dd></div>
      <div><dt>Elevation</dt><dd>${n(rv.elev, 2)} ${rv.u}</dd></div>
      <div><dt>Angle to ${align.northRef === 'true' ? 'true' : 'grid'} north</dt><dd>${rv.angText}</dd></div>
    </dl>
    <div class="rc-north seg" role="radiogroup" aria-label="North used in Revit">
      <label><input type="radio" name="north-ref" value="grid" ${align.northRef !== 'true' ? 'checked' : ''}><span>Grid north <small>(survey)</small></span></label>
      <label><input type="radio" name="north-ref" value="true" ${align.northRef === 'true' ? 'checked' : ''}><span>True north</span></label>
    </div>
    <p class="hint">${align.northRef === 'true'
      ? `True north is ${n(Math.abs(site.convergence), 2)}° ${site.convergence >= 0 ? 'east' : 'west'} of grid north here.`
      : 'Civil and survey drawings in State Plane use grid north.'}${Number.isFinite(rv.ground) ? ` Ground at the reference point: ${n(rv.ground, 2)} ${rv.u}.` : ''}</p>
    <ol class="rc-steps">${revitSteps(rv).map(t => `<li>${escapeHtml(t)}</li>`).join('')}</ol>`;
  body.querySelectorAll('input[name="north-ref"]').forEach(r => r.addEventListener('change', e => {
    align.northRef = e.target.value; saveAlign(); updateRevitCard();
  }));
}

function revitText(site) {
  const rv = revitValues(site);
  if (!rv) return '';
  return [
    'REVIT — Manage > Coordinates > Specify Coordinates at Point',
    `Reference point: ${rv.label}`,
    `  North/South: ${rv.ns.toFixed(3)} ${rv.u}`,
    `  East/West:   ${rv.ew.toFixed(3)} ${rv.u}`,
    `  Elevation:   ${rv.elev.toFixed(2)} ${rv.u}`,
    `  Angle from Project North to ${align.northRef === 'true' ? 'True' : 'Grid'} North: ${rv.angText}`,
    `  (NAD83 State Plane ${site.zone.name}, EPSG:${site.zone.code}; ${align.northRef === 'true' ? 'true north' : 'grid north — matches State Plane survey/civil drawings'})`,
    ...revitSteps(rv).map((t, i) => `${i + 1}. ${t}`),
  ].join('\r\n');
}

$('revit-copy').addEventListener('click', async () => {
  const t = revitText(state.result);
  if (!t) return;
  try { await navigator.clipboard.writeText(t); setStatus('Revit values copied.'); } catch { setStatus('Couldn\'t copy — select the values by hand.', true); }
});

// Project-north indicator on the map: an arrow from the origin in the building's "up" direction.
let northMarker = null;
function originLatLng() {
  if (state.origin) return L.latLng(state.origin.lat, state.origin.lon);
  const site = state.result;
  if (site?.originNative) { const [lon, lat] = projector(site.zone).inv(site.originNative); return L.latLng(lat, lon); }
  return null;
}
function drawNorthIndicator() {
  if (northMarker) { map.removeLayer(northMarker); northMarker = null; }
  const ll = originLatLng();
  if (!ll || !$('local-origin').checked || !align.rot) return;
  // Screen up is true north; true north is `conv` east of grid north, so the bearing on screen is rot - conv.
  const conv = state.result?.convergence || 0;
  const ang = align.rot - conv;
  northMarker = L.marker(ll, { interactive: false, keyboard: false, icon: L.divIcon({ className: 'pn-icon', iconSize: [120, 120], iconAnchor: [60, 60],
    html: `<svg width="120" height="120" viewBox="0 0 120 120" style="transform:rotate(${ang}deg)"><path d="M60 52V8" stroke="#fff" stroke-width="4"/><path d="M60 52V8" stroke="#38bdf8" stroke-width="2"/><path d="M52 18L60 4L68 18Z" fill="#38bdf8" stroke="#fff" stroke-width="1.2"/><text x="72" y="16" font-size="11" font-weight="700" fill="#38bdf8" stroke="#0b1215" stroke-width="3" paint-order="stroke">PN</text></svg>` }) }).addTo(map);
}

const pick = { active: false, mode: 'origin', corners: [], segs: [], hover: null, dot: null, guide: null };

/** Snap targets from the visible layers of the last result, in lat/lon. */
function buildSnapTargets() {
  pick.corners = []; pick.segs = [];
  const site = state.result;
  if (!site?.context) return;
  const p = projector(site.zone);
  const ll = ([x, y]) => { const [lon, lat] = p.inv([x, y]); return L.latLng(lat, lon); };
  const v = vis();
  const addRing = (ring, label, closed = true) => {
    const pts = ring.map(ll);
    pts.forEach(q => pick.corners.push({ ll: q, label: `Corner — ${label}` }));
    for (let i = 0; i < pts.length - (closed ? 0 : 1); i++) pick.segs.push({ a: pts[i], b: pts[(i + 1) % pts.length], label: `Edge — ${label}` });
  };
  for (const src of BUILDING_SOURCES) if (v[src.key]) for (const b of site.context[src.key] || []) addRing(b.ring, src.label);
  if (v.parcels) for (const pc of site.context.parcels || []) for (const r of pc.rings) addRing(r, `Parcel ${pc.id || ''}`.trim());
  if (v.parking) for (const a of site.context.parking || []) for (const r of a.rings) addRing(r, 'Parking lot (OSM)');
  if (v.streetAreas) for (const a of site.context.streetAreas || []) for (const r of a.rings) addRing(r, 'Street surface (OSM)');
  if (v.sidewalks) for (const sw of site.context.sidewalks || []) {
    const pts = sw.line.map(ll);
    for (let i = 0; i + 1 < pts.length; i++) pick.segs.push({ a: pts[i], b: pts[i + 1], label: 'Sidewalk (OSM)' });
  }
  if (v.roadEdges) for (const w of site.context.widths || []) for (const e of [...w.roadEdges, ...w.surfaceEdges]) {
    const pts = e.map(ll);
    for (let i = 0; i + 1 < pts.length; i++) pick.segs.push({ a: pts[i], b: pts[i + 1], label: `Road edge (ArDOT) — ${w.label}` });
  }
  if (v.roads) for (const r of site.context.roads) {
    const pts = r.center.map(ll);
    for (let i = 0; i + 1 < pts.length; i++) pick.segs.push({ a: pts[i], b: pts[i + 1], label: `Road centerline${r.name ? ' — ' + r.name : ''}` });
  }
}

function snapAt(cp) {
  const P = q => map.latLngToContainerPoint(q);
  let best = null, bd = 12;
  for (const c of pick.corners) { const d = P(c.ll).distanceTo(cp); if (d < bd) { bd = d; best = { ll: c.ll, label: c.label }; } }
  if (best) return best;
  bd = 8;
  for (const sg of pick.segs) {
    const a = P(sg.a), b = P(sg.b);
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, ((cp.x - a.x) * dx + (cp.y - a.y) * dy) / L2)) : 0;
    const q = L.point(a.x + t * dx, a.y + t * dy);
    const d = q.distanceTo(cp);
    if (d < bd) { bd = d; best = { ll: map.containerPointToLatLng(q), label: sg.label }; }
  }
  return best;
}

function startPick(mode = 'origin') {
  if (pick.active) { const same = pick.mode === mode; stopPick(); if (same) return; }
  if (mode === 'dir' && !(originLatLng() && $('local-origin').checked)) {
    setStatus('Set a local origin first (Pick on map) — project north is measured from it.', true);
    return;
  }
  if (curView() !== 'map') document.querySelector('.tab[data-view="map"]').click();
  pick.active = true;
  pick.mode = mode;
  buildSnapTargets();
  map.getContainer().classList.add('picking');
  $(mode === 'dir' ? 'pick-dir' : 'pick-origin').classList.add('active');
  const snaps = pick.corners.length || pick.segs.length;
  setStatus(mode === 'dir'
    ? 'Click a second point along the wall or grid line that should point UP in Revit (e.g. the next corner along the building). Esc to cancel.'
    : snaps
    ? 'Click the map to set the origin — snaps to corners and lines of the shown layers. Esc to cancel.'
    : 'Click the map to set the origin (generate first to snap to buildings, parcels and roads). Esc to cancel.');
}

function stopPick() {
  pick.active = false;
  map.getContainer().classList.remove('picking');
  $('pick-origin').classList.remove('active');
  $('pick-dir').classList.remove('active');
  if (pick.dot) { map.removeLayer(pick.dot); pick.dot = null; }
  if (pick.guide) { map.removeLayer(pick.guide); pick.guide = null; }
}

/** Grid bearing (° clockwise from grid north) from the origin to a lat/lon, in the site's zone. */
function gridBearingTo(ll) {
  const o = originLatLng();
  const c = state.rect?.getBounds().getCenter();
  const zone = state.result?.zone || selectedZone() || (c && fallbackZoneFor(c.lng, c.lat));
  if (!o || !zone) return null;
  const p = projector(zone);
  const a = p.fwd([o.lng, o.lat]), b = p.fwd([ll.lng, ll.lat]);
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-6) return null;
  return Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
}

map.on('mousemove', e => {
  if (!pick.active) return;
  const snap = snapAt(e.containerPoint);
  pick.hover = snap;
  const at = snap ? snap.ll : e.latlng;
  if (!pick.dot) pick.dot = L.circleMarker(at, { radius: 6, color: '#e8913f', weight: 2, fillColor: '#fff', fillOpacity: 0.9, interactive: false }).addTo(map);
  pick.dot.setLatLng(at);
  pick.dot.unbindTooltip();
  let tip = snap ? snap.label : '';
  if (pick.mode === 'dir') {
    const o = originLatLng();
    if (!pick.guide) pick.guide = L.polyline([o, at], { color: '#38bdf8', weight: 2, dashArray: '6 4', interactive: false }).addTo(map);
    pick.guide.setLatLngs([o, at]);
    const brg = gridBearingTo(at);
    if (brg != null) tip = `Project north ${bearingText(brg).toLowerCase()} of grid${tip ? ' · ' + tip : ''}`;
  }
  if (tip) pick.dot.bindTooltip(tip, { permanent: true, direction: 'right', offset: [8, 0], className: 'snap-tip' }).openTooltip();
});

map.on('click', e => {
  if (!pick.active) return;
  const snap = snapAt(e.containerPoint);
  const at = snap ? snap.ll : e.latlng;
  if (pick.mode === 'dir') {
    const brg = gridBearingTo(at);
    stopPick();
    if (brg == null) { setStatus('That point is on the origin — pick a point farther along the building.', true); return; }
    setRot(brg, `Project north set to ${bearingText(brg).toLowerCase()} of grid north. Downloads are turned so it points up.`);
    return;
  }
  state.origin = { lat: at.lat, lon: at.lng, label: snap ? snap.label : 'Picked point (no snap)' };
  session.set('origin', state.origin);
  $('local-origin').checked = true;
  saveSettings();
  stopPick();
  applyOrigin();
  setStatus('Origin set. Downloads now use it as (0,0) — no need to generate again.');
});

document.addEventListener('keydown', e => { if (e.key === 'Escape' && pick.active) { stopPick(); setStatus('Origin pick cancelled.'); } });
$('pick-origin').addEventListener('click', () => startPick('origin'));
$('pick-dir').addEventListener('click', () => startPick('dir'));
$('reset-origin').addEventListener('click', () => { state.origin = null; session.set('origin', null); applyOrigin(); setStatus('Origin reset to the south-west corner of the site.'); });

// =====================================================================================================
// ---------- Site design: sculpt a proposed surface, live contours, earthwork, new-construction export ----------
// =====================================================================================================
const SHAPES = ['slope', 'wall', 'pad', 'swale'];
const PATHS = ['slope', 'swale'];
const BRUSHES = ['raise', 'lower', 'flatten', 'smooth'];
const DEMO = ['trees', 'bldgs'];   // remove-brushes (trees, buildings)
const DZ_DEFAULTS = { amount: 2, size: 25, soft: 60, strength: 50, slope: 2, width: 20, wheight: 4, wthick: 1, shelf: 10, front: 5, wside: 'left', wmode: 'fill', welev: 'ground', ratio: 3, pshape: 'rect', psmooth: false, treeAuto: 'half', treeShow: true, showTrees: true, path: 'line', sslope: 1, swidth: 10, sdepth: 1, smode: 'exact' };
const dz = {
  mode: 'existing', tool: 'select', design: null, site: null,
  exist: null, prop: null, raster: null,
  lastContour: 0, raf: 0, contourVer: -1,
  cursor: null, stroking: false, last: null, spaceDown: false,
  params: (() => { try { return { ...DZ_DEFAULTS, ...JSON.parse(localStorage.getItem('c2r-dz') || '{}') }; } catch { return { ...DZ_DEFAULTS }; } })(),
  target: null, slopeStart: null, padElev: null, swaleStart: null,
  wallElev: { tw0: null, tw1: null, bw0: null, bw1: null },
  poly: null,           // polygon pad being clicked out: { pts }
  showExist: true, showCf: true, showLabels: true, showCursor: true,
  sel: null,            // selected feature id
  drawing: null,        // { kind, a, b } while dragging out a new shape
  edit: null,           // { id, handle, from, geom0, moved } while dragging a feature or its handle
  pan: null,            // middle-button pan
  fieldCheckpoint: false,
};
const saveDzParams = () => { try { localStorage.setItem('c2r-dz', JSON.stringify(dz.params)); } catch { /* ignore */ } };

// ----- Site aerial on the map: the generated (sharper, State Plane) imagery drawn inside the site box -----
// Leaflet image overlays must be lat/lng-aligned; the box is grid-aligned, so it is drawn on a canvas in its own
// pane (above the basemap, below the vector layers) with the same affine mapping the design canvas uses.
map.createPane('siteImg').style.zIndex = 250;
const siteImgCanvas = L.DomUtil.create('canvas', 'site-img-canvas', map.getPane('siteImg'));
siteImgCanvas.style.pointerEvents = 'none';
function siteImgDraw() {
  const site = state.result, ctx = siteImgCanvas.getContext('2d');
  const cont = map.getContainer(), dpr = window.devicePixelRatio || 1;
  const W = cont.clientWidth, H = cont.clientHeight;
  if (siteImgCanvas.width !== Math.round(W * dpr) || siteImgCanvas.height !== Math.round(H * dpr)) {
    siteImgCanvas.width = Math.round(W * dpr); siteImgCanvas.height = Math.round(H * dpr);
    siteImgCanvas.style.width = W + 'px'; siteImgCanvas.style.height = H + 'px';
  }
  L.DomUtil.setPosition(siteImgCanvas, map.containerPointToLayerPoint([0, 0]));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, siteImgCanvas.width, siteImgCanvas.height);
  slopeDraw();
  if (!site?.imagery || !visibility.siteImage) return;
  ctx.save();
  const M = dzAffine(site), b = site.box, img = site.imagery;
  if (site.mask) { // polygon boundary: only show the imagery inside it
    ctx.beginPath();
    site.mask.forEach(([x, y], i) => { const [sx, sy] = toScreen(M, x, y); ctx[i ? 'lineTo' : 'moveTo'](sx * dpr, sy * dpr); });
    ctx.closePath(); ctx.clip();
  }
  const sx = (b.xmax - b.xmin) / img.width, sy = (b.ymax - b.ymin) / img.height;
  // image pixel (i, j) -> native (xmin + i·sx, ymax − j·sy) -> screen
  ctx.setTransform(dpr * M.a * sx, dpr * M.b * sx, -dpr * M.c * sy, -dpr * M.d * sy,
    dpr * (M.a * b.xmin + M.c * b.ymax + M.e), dpr * (M.b * b.xmin + M.d * b.ymax + M.f));
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
// ----- Slope layer: the ground shaded by slope class, from the proposed grade wherever it is shown, else the existing.
// Class breaks: 2 % and 5 % (ADA 2010 Standards 403.3: cross slope 1:48, running slope 1:20), 8.33 % (405.2: ramp 1:12);
// 15 % and 25 % are drawing conventions. Drawn in the aerial's pane, so it sits under the design and the Sketch.
map.createPane('slopeImg').style.zIndex = 252;
const slopeCanvas = L.DomUtil.create('canvas', 'slope-canvas', map.getPane('slopeImg'));
slopeCanvas.style.pointerEvents = 'none';
const SLOPE_BREAKS = [0.02, 0.05, 1 / 12, 0.15, 0.25];
const SLOPE_COLS = [[61, 155, 87], [156, 197, 90], [230, 211, 76], [232, 137, 58], [214, 64, 47], [140, 30, 60]];
let slopeImg = null;
function slopeSurface() {
  const site = state.result; if (!site) return null;
  const des = dz.site === site ? dz.design : null, prop = des?.changed && (curView() === '3d' ? v3Surf() === 'prop' : dz.mode !== 'existing');
  return prop ? { z: des.z, ver: des.version, prop: true } : { z: site.grid.z, ver: -1, prop: false };
}
function slopeImage(site, S) {
  if (slopeImg?.site === site && slopeImg.z === S.z && slopeImg.ver === S.ver) return slopeImg.c;
  const g = site.grid, { nx, ny } = g, z = S.z, k = 1 / (site.toOut || 1), c = document.createElement('canvas');
  c.width = nx; c.height = ny;
  const cnt = new Array(SLOPE_COLS.length).fill(0);
  const cx = c.getContext('2d'), img = cx.createImageData(nx, ny), at = (i, j) => z[Math.max(0, Math.min(ny - 1, j)) * nx + Math.max(0, Math.min(nx - 1, i))];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const v = z[j * nx + i], o = ((ny - 1 - j) * nx + i) * 4;
    if (Number.isNaN(v)) { img.data[o + 3] = 0; continue; }
    const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * g.s) * k, gy = (at(i, j + 1) - at(i, j - 1)) / (2 * g.s) * k, sl = Math.hypot(gx, gy);
    let b = 0; while (b < SLOPE_BREAKS.length && sl >= SLOPE_BREAKS[b]) b++;
    if (Number.isFinite(sl) && siteInside(site, g.x0 + i * g.s, g.y0 + j * g.s)) cnt[b]++;
    const col = SLOPE_COLS[b]; img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = Number.isFinite(sl) ? 255 : 0;
  }
  cx.putImageData(img, 0, 0);
  slopeImg = { site, z: S.z, ver: S.ver, c };
  const tot = cnt.reduce((t, v) => t + v, 0) || 1, lab = i => i === 0 ? `under ${+(SLOPE_BREAKS[0] * 100).toFixed(2)} %` : i === SLOPE_BREAKS.length ? `over ${SLOPE_BREAKS[i - 1] * 100} %` : `${+(SLOPE_BREAKS[i - 1] * 100).toFixed(2)}–${+(SLOPE_BREAKS[i] * 100).toFixed(2)} %`;
  slopeLeg.querySelectorAll('span').forEach((el, i) => { el.dataset.tipText = `${lab(i)} slope: ${fmt(cnt[i] / tot * 100, 0)} % of the ${S.prop ? 'proposed' : 'existing'} ground`; el.dataset.share = (cnt[i] / tot).toFixed(4); });
  return c;
}
/** Slope (rise / run) of the surface shown at native (x, y): central differences on the grid cell under it. */
function slopeAt(xy) {
  const site = state.result, S = site && slopeSurface(); if (!S) return null;
  const g = site.grid, i = Math.round((xy[0] - g.x0) / g.s), j = Math.round((xy[1] - g.y0) / g.s);
  if (i < 1 || j < 1 || i >= g.nx - 1 || j >= g.ny - 1) return null;
  const z = S.z, k = 1 / (site.toOut || 1), at = (a, b) => z[b * g.nx + a];
  const v = Math.hypot((at(i + 1, j) - at(i - 1, j)) / (2 * g.s) * k, (at(i, j + 1) - at(i, j - 1)) / (2 * g.s) * k);
  return Number.isFinite(v) ? v : null;
}
// Legend beside the scale bar while the slope layer shows.
const slopeLeg = L.DomUtil.create('div', 'slope-legend', map.getContainer());
slopeLeg.dataset.tip = 'slope-layer'; slopeLeg.hidden = true;
slopeLeg.innerHTML = SLOPE_COLS.map((c, i) => `<span style="background:rgb(${c.join(',')})">${i ? `${+(SLOPE_BREAKS[i - 1] * 100).toFixed(1)}` : '0'}</span>`).join('') + '<b>%</b>';
L.DomEvent.disableClickPropagation(slopeLeg);
function slopeDraw() {
  const site = state.result, ctx = slopeCanvas.getContext('2d'), cont = map.getContainer(), dpr = window.devicePixelRatio || 1;
  slopeLeg.hidden = !(visibility.slope && site);
  const W = cont.clientWidth, H = cont.clientHeight;
  if (slopeCanvas.width !== Math.round(W * dpr) || slopeCanvas.height !== Math.round(H * dpr)) {
    slopeCanvas.width = Math.round(W * dpr); slopeCanvas.height = Math.round(H * dpr);
    slopeCanvas.style.width = W + 'px'; slopeCanvas.style.height = H + 'px';
  }
  L.DomUtil.setPosition(slopeCanvas, map.containerPointToLayerPoint([0, 0]));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, slopeCanvas.width, slopeCanvas.height);
  const S = visibility.slope && site ? slopeSurface() : null;
  if (!S) return;
  const g = site.grid, M = dzAffine(site), img = slopeImage(site, S);
  ctx.save();
  if (site.mask) { ctx.beginPath(); site.mask.forEach(([x, y], i) => { const [sx, sy] = toScreen(M, x, y); ctx[i ? 'lineTo' : 'moveTo'](sx * dpr, sy * dpr); }); ctx.closePath(); ctx.clip(); }
  // grid cell (i, j) centred on (x0 + i·s, y0 + j·s); image row 0 = top (j = ny − 1)
  const x0 = g.x0 - g.s / 2, yT = g.y0 + (g.ny - 0.5) * g.s;
  ctx.setTransform(dpr * M.a * g.s, dpr * M.b * g.s, -dpr * M.c * g.s, -dpr * M.d * g.s, dpr * (M.a * x0 + M.c * yT + M.e), dpr * (M.b * x0 + M.d * yT + M.f));
  ctx.globalAlpha = 0.5; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
/** Proposed grade changed: the slope layer follows (at most every 200 ms). */
let slopeT = 0;
function slopeTouch() { if (!visibility.slope || slopeT) return; slopeT = setTimeout(() => { slopeT = 0; const S = slopeSurface(); if (!slopeImg || !S || slopeImg.z !== S.z || slopeImg.ver !== S.ver) slopeDraw(); }, 200); }
map.on('zoomstart', () => { slopeCanvas.style.visibility = 'hidden'; });
map.on('zoomend', () => { slopeCanvas.style.visibility = ''; });

// A pan only slides the pane this canvas sits in, so the (large, smoothed) aerial is redrawn once the pan settles;
// a zoom or resize redraws it at once.
let siteImgTimer = 0, siteImgZoom = null;
map.on('moveend', () => {
  clearTimeout(siteImgTimer);
  if (map.getZoom() !== siteImgZoom) { siteImgZoom = map.getZoom(); siteImgDraw(); } else siteImgTimer = setTimeout(siteImgDraw, 140);
});
map.on('zoomend resize viewreset', () => { siteImgZoom = map.getZoom(); siteImgDraw(); });
map.on('zoomstart', () => { siteImgCanvas.style.visibility = 'hidden'; });
map.on('zoomend', () => { siteImgCanvas.style.visibility = ''; });

// ----- Canvas layer drawn straight onto the map (fast enough to redraw on every brush dab and pan) -----
const dzCanvas = document.createElement('canvas');
dzCanvas.className = 'design-canvas';
dzCanvas.hidden = true;
map.getContainer().appendChild(dzCanvas);
/** The grading (proposed contours, pads, ponds, walls) also shows under the Sketch once there is any. */
function dzShown() { return dz.mode === 'design' || (dz.mode === 'sketch' && !!dz.design?.changed && dz.site === state.result); }
function dzLayerSync() {
  if (dz.mode !== 'design' && dz.mode !== 'sketch') return;
  const on = dzShown();
  dzCanvas.hidden = !on;
  if (state.mapGroups?.contours) { if (on) map.removeLayer(state.mapGroups.contours); else if (visibility.contours && !map.hasLayer(state.mapGroups.contours)) state.mapGroups.contours.addTo(map); }
}

/** Affine native(State Plane) -> container pixels, from three projected corners of the site box. */
function dzAffine(site) {
  const p = projector(site.zone), b = site.box;
  const pt = (x, y) => { const [lon, lat] = p.inv([x, y]); return map.latLngToContainerPoint([lat, lon]); };
  const A = pt(b.xmin, b.ymax), B = pt(b.xmax, b.ymax), C = pt(b.xmin, b.ymin);
  const W = b.xmax - b.xmin, H = b.ymax - b.ymin;
  const a = (B.x - A.x) / W, bb = (B.y - A.y) / W, c = -(C.x - A.x) / H, d = -(C.y - A.y) / H;
  return { a, b: bb, c, d, e: A.x - a * b.xmin - c * b.ymax, f: A.y - bb * b.xmin - d * b.ymax, scale: Math.hypot(a, bb) };
}
const toScreen = (M, x, y) => [M.a * x + M.c * y + M.e, M.b * x + M.d * y + M.f];

// ----- Sketch tab (js/sketch.js): massing and parking brainstorming on the generated site -----
var sketchPending = null;           // a project's sketch, applied when its site has been generated
function siteGroundAt(site, x, y) {
  const g = site.grid, fx = (x - g.x0) / g.s, fy = (y - g.y0) / g.s;
  const i = Math.max(0, Math.min(g.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(g.ny - 2, Math.floor(fy)));
  const tx = Math.max(0, Math.min(1, fx - i)), ty = Math.max(0, Math.min(1, fy - j)), q = j * g.nx + i, z = g.z;
  const v = (z[q] * (1 - tx) + z[q + 1] * tx) * (1 - ty) + (z[q + g.nx] * (1 - tx) + z[q + g.nx + 1] * tx) * ty;
  return Number.isFinite(v) ? v : (site.stats?.min ?? 0);
}
// "Has the ground been graded?" reads the whole brush layer (over a million cells on a large site). The sketch asks
// for the ground height of every snap point on every mouse move, so the answer is kept for a moment (it froze the
// page: one arrow drawn in 3D asked tens of thousands of times).
var dzChg = { des: null, at: -1e9, v: false };
function designChanged() {
  const des = dz.design; if (!des) return false;
  const now = performance.now();
  if (dzChg.des !== des || now - dzChg.at > 60) dzChg = { des, at: now, v: des.changed };
  return dzChg.v;
}
// One undo order across Site design and Sketch: Ctrl+Z undoes the last change wherever it was made (switching to
// that mode), so the one toolbar has one history.
var UNDO = { order: [], redo: [] };
function undoHook(m) { UNDO.order.push(m); if (UNDO.order.length > 300) UNDO.order.shift(); UNDO.redo.length = 0; }
const sketch = createSketch({
  openTool: id => mtPick('sketch', id),
  // Select in the Sketch that lands on nothing sketched but on a site design feature (a pond, pad, wall…) picks that in Site design.
  pickOther(sx, sy) {
    if (!dz.design || dz.site !== state.result || !dz.design.features.length) return false;
    const h = dzHit({ x: sx, y: sy }); if (!h) return false;
    setMode('design'); dz.tool = 'select'; dzSelect(h.f.id); dz.fromSelect = true; dzApplyTool(); dzFeatureList(); dzPopBuild(); dzDraw();
    return true;
  },
  onBefore: () => undoHook('sk'),
  status: m => setStatus(m),
  onUnBefore: () => { if (UNDO.order.at(-1) === 'sk') UNDO.order.pop(); },
  // The incorporated city the site is in (US Census TIGERweb), for parking ratios from its code.
  jurisdiction: async site => { const b = state.rect?.getBounds(); if (!b || site !== state.result) return null; const c = b.getCenter(); return placeAt(c.lat, c.lng); },
  map, $, escapeHtml, toScreen, triangulate, idb,
  affine: site => dzAffine(site),
  // Ground draining to points (storm inlets, native XY within r): { area (output units²) } or null until worked out; and its Q.
  drainTo: (id, pts, r, type = 'pts') => (dz.design && dz.site === state.result ? catchOf({ type, id, pts, r }) : null),
  drainQ: a => catchQ(a),
  retint: () => requestAnimationFrame(() => dzDraw()),
  toNative: ll => projector(state.result.zone).fwd([ll.lng, ll.lat]),
  // The proposed ground (Site design) where it's been graded, else the existing ground.
  zAt: (x, y) => {
    const site = state.result; if (!site) return 0;
    if (dz.site === site && designChanged()) { const z = dz.design.proposedAt(x, y); if (Number.isFinite(z)) return z; }
    return siteGroundAt(site, x, y);
  },
  zExist: (x, y) => (state.result ? siteGroundAt(state.result, x, y) : NaN),
  /** Grading that follows a Sketch item, as built (null when it has none): { el, slope, z0, z1 }. */
  autoOut: id => (dz.site === state.result && dz.design?.autoOut.get(id)) || null,
  sideRatio: () => dz.params?.ratio || 3,
  groundVer: () => (dz.site === state.result && designChanged() ? dz.design.version : 0),
  siteBox: () => state.result?.box || null,
  unitsPerFt: site => zoneUnitsPerMeter(site.zone) * 0.3048,
  mode: () => dz.mode,
  onNumbers: () => optLater(),
  protTrees: () => treeProtInfo()?.list || [],
  viewTrees: () => { const site = state.result, T = site?.context?.trees; if (!T?.length || !visibility.trees) return []; const rm = dz.site === site && dz.design ? treesRemoved() : TREE_EMPTY; return T.filter(t => !rm.has(treeKey(t))).map(t => ({ x: t.x, y: t.y, r: t.r, top: t.z + t.h })); },
  onChange: () => { projTouch(); optLater(); syncWalkGrades(); syncAuto(); try { dzTreeSummary(); } catch { /* (before the design is set up) */ } v3Dirty(); if (sunS?.on) sunLater(); dgMapStyle(); if (windS?.on) windKick(); if (dz.mode === 'design') dzDraw(); },
  // Diagram paint bucket: keys for existing trees and buildings, and what's under a plan point.
  treeKey: t => treeKey(t),
  pickContext: (xy, kind) => pickContext(xy, kind),
  // While dragging in 3D: just the sketch geometry (the full rebuild waits for the drag to pause).
  onLive: () => { if (v3 && curView() === '3d' && state.result) { v3.setSketch(sketch.tris(v3.ex || 1), sketch.parking3d()); v3.setNotes(sketch.notes3d()); } },
  ex3d: () => v3?.ex || 1,
  // Site lines the sketch tools snap to: parcel lines, building footprints and road edges (cached per site).
  parcelRings: () => (state.result?.context?.parcels || []).flatMap(pc => pc.rings || []),
  contextSegs: () => {
    const site = state.result; if (!site?.context) return [];
    if (ctxSnap.site === site) return ctxSnap.list;
    const list = [];
    for (const pc of site.context.parcels || []) for (const l of pc.lines || []) list.push({ pts: l, t: 'parcel', closed: false });
    for (const b of site.context.buildings || []) if (b.ring?.length > 2) list.push({ pts: b.ring, t: 'building', closed: true });
    for (const r of site.context.roads || []) for (const e of r.edges || []) list.push({ pts: e, t: 'road edge', closed: false });
    ctxSnap.site = site; ctxSnap.list = list;
    return list;
  },
});
var ctxSnap = { site: null, list: [] };
sketch.wirePanel();

// ----- Diagram tab: the same sketch with annotation tools, a faded / white ground and image export -----
const dg = { fade: 0.75, treeFade: 0 };
try { const v = Number(localStorage.getItem('c2r-dgtrees')); if (v > 0 && v <= 0.9) dg.treeFade = v; } catch { /* ignore */ }
try { const v = Number(localStorage.getItem('c2r-dgfade')); if (v >= 0 && v <= 1 && localStorage.getItem('c2r-dgfade') !== null) dg.fade = v; } catch { /* ignore */ }
function dgFade() {
  map.getContainer().style.setProperty('--dg-fade', String(1 - dg.fade));
  if ($('dg-fade')) { $('dg-fade').value = String(Math.round(dg.fade * 100)); $('dg-fade-v').textContent = `${Math.round(dg.fade * 100)}%`; }
}
$('dg-fade').addEventListener('input', e => {
  dg.fade = Number(e.target.value) / 100; dgFade();
  try { localStorage.setItem('c2r-dgfade', String(dg.fade)); } catch { /* ignore */ }
  v3Dirty();
});
{ // Diagram: how see-through the trees are in 3D (existing and planted), so the ground and buildings read through them.
  const show = () => { $('dg-treefade').value = String(Math.round(dg.treeFade * 100)); $('dg-treefade-v').textContent = `${Math.round(dg.treeFade * 100)}%`; };
  show();
  $('dg-treefade').addEventListener('input', e => { dg.treeFade = Number(e.target.value) / 100; show(); try { localStorage.setItem('c2r-dgtrees', String(dg.treeFade)); } catch { /* ignore */ } if (v3 && dz.mode === 'diagram') v3.setTreeOpacity(1 - dg.treeFade); });
}
$('dg-labels').addEventListener('change', e => { sketch.setShowLabels(e.target.checked); });
/** The plan map as shown, on a canvas. */
function planCanvas() {
  const cont = map.getContainer(), dpr = window.devicePixelRatio || 1, r0 = cont.getBoundingClientRect();
  const W = Math.round(cont.clientWidth * dpr), H = Math.round(cont.clientHeight * dpr), out = document.createElement('canvas'); out.width = W; out.height = H;
  const g = out.getContext('2d');
  g.fillStyle = '#fafaf7'; g.fillRect(0, 0, W, H);
  // Our own canvases only (basemap tiles from other sites can't be copied into an image): site aerial, map layers
  // (contours, buildings, roads), then the sketch and annotations.
  const layers = [...cont.querySelectorAll('.leaflet-siteImg-pane canvas, .leaflet-overlay-pane canvas, .leaflet-sunImg-pane canvas')];
  for (const c of layers) {
    const r = c.getBoundingClientRect();
    try {
      g.globalAlpha = c.closest('.leaflet-siteImg-pane') && dz.mode === 'diagram' ? 1 - dg.fade : 1;     // the aerial fades in the Diagram only, as on screen
      g.drawImage(c, (r.left - r0.left) * dpr, (r.top - r0.top) * dpr, r.width * dpr, r.height * dpr);
    } catch { /* a tainted canvas — skip it */ }
  }
  g.globalAlpha = 1;
  if (!dzCanvas.hidden) { dzDraw(); g.drawImage(dzCanvas, 0, 0, W, H); }      // proposed contours, pads, ponds, walls
  g.drawImage(sketch.overlay(), 0, 0, W, H);
  return out;
}
/** Save the plan map as shown, as a PNG (Diagram › Export image, while the Plan view is up). */
async function dgExport() {
  const site = state.result; if (!site) return;
  const view = curView();
  let W, H, out;
  if (view === '3d' && v3) {
    const gl = v3.snapshot(); W = gl.width; H = gl.height;
    out = document.createElement('canvas'); out.width = W; out.height = H;
    const g = out.getContext('2d'); g.drawImage(gl, 0, 0);
    g.drawImage(sketch.overlay(), 0, 0, W, H);
  } else out = planCanvas();
  if (pres.legend) drawLegend(out, legendGroups(site, view === '3d'));
  const a = document.createElement('a');
  a.download = `${(PROJ.list.find(p => p.id === PROJ.current)?.name || 'site').replace(/[^\w-]+/g, '_')}_diagram.png`;
  a.href = out.toDataURL('image/png');
  a.click();
}

const FEAT_COLOR = { pad: '#f8fafc', wall: '#cbd5e1', slope: '#22d3ee' };
const SEL_COLOR = '#e8913f';

/** Handle points (native) of a feature, for drawing and dragging. */
function featHandles(f) {
  if (f.type === 'pad') {
    const g = f.geom;
    if (g.shape === 'poly') return g.pts;
    if (g.shape === 'circle') return [g.c, [g.c[0] + g.r, g.c[1]]];
    return Design.padCorners(g, f.p.rot);
  }
  if (f.geom.pts) return f.geom.pts;
  return [f.geom.a, f.geom.b];
}
/** Centre line of a wall / slope / swale (smoothed for curved paths). */
const featPath = f => (f.type === 'pad' ? Design.padOutline(f.geom, f.p.rot) : Design.pathPoints(f.geom));
const pathMid = pts => {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const half = cum.at(-1) / 2;
  for (let i = 1; i < pts.length; i++) if (cum[i] >= half) {
    const t = (half - cum[i - 1]) / ((cum[i] - cum[i - 1]) || 1);
    return { pt: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t], dir: [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]] };
  }
  return { pt: pts[0], dir: [1, 0] };
};
/** Rotate handle for a selected feature: pivot (native, centre of its extent) and the grip's screen position. */
function rotInfo(f, M) {
  if (f.type === 'pad' && f.geom.shape === 'circle') return null;
  const pts = featPath(f);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, top = Infinity;
  for (const q of pts) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); top = Math.min(top, toScreen(M, ...q)[1]); }
  const pivot = [(x0 + x1) / 2, (y0 + y1) / 2];
  const [sx] = toScreen(M, ...pivot);
  return { pivot, ax: sx, ay: top, hx: sx, hy: top - 34 };
}
/** Rotate geometry (and a rectangle pad's frame) clockwise by `deg` about `pivot`. */
function rotateFeature(geom0, p0, type, pivot, deg) {
  const th = deg * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const R = q => { const dx = q[0] - pivot[0], dy = q[1] - pivot[1]; return [pivot[0] + dx * c + dy * s, pivot[1] - dx * s + dy * c]; };
  const g = { ...geom0 };
  if (g.a) g.a = R(g.a);
  if (g.b) g.b = R(g.b);
  if (g.pts) g.pts = g.pts.map(R);
  if (g.c) g.c = R(g.c);
  const p = type === 'pad' && (geom0.shape || 'rect') === 'rect' ? { rot: ((p0.rot || 0) + deg) % 360 } : null;
  return { geom: g, p };
}
const bearingOf = (from, to) => Math.atan2(to[0] - from[0], to[1] - from[1]) * 180 / Math.PI;

/** Frame angle of the rectangle pad being drawn: project north plus any turn given with Shift while drawing. */
function dzDrawRot(d) { return dzShapeParams('pad').rot + (d.rot || 0); }
/**
 * Drag the shape being drawn to xy. Shift: lines and paths lock to the project axes; a rectangle pad keeps its size
 * and turns about its first corner to follow the cursor, then resizes in that turned frame once Shift is let go.
 */
function dzDrawTo(d, xy, shift) {
  if (d.kind === 'pad' && d.shape === 'rect') {
    if (!shift) { d.spin = null; d.b = xy; return; }
    if (!d.spin) d.spin = { b0: d.b, rot0: d.rot || 0, from: xy };
    if (Math.hypot(d.spin.from[0] - d.a[0], d.spin.from[1] - d.a[1]) < 1e-6) { d.spin.from = xy; return; }
    let deg = bearingOf(d.a, xy) - bearingOf(d.a, d.spin.from);
    deg = ((deg + 540) % 360) - 180;
    d.b = rotateFeature({ a: d.a, b: d.spin.b0 }, {}, 'slope', d.a, deg).geom.b;
    d.rot = d.spin.rot0 + deg;
    return;
  }
  d.b = shift && d.kind !== 'pad' ? orthoSnap(d.a, xy) : xy;
}
/** Geometry of the shape being dragged out. */
function drawingGeom(d) {
  if (d.kind === 'pad' && d.shape === 'circle') return { shape: 'circle', c: d.a, r: Math.max(Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), 1e-6) };
  if (d.kind === 'pad') return { shape: 'rect', a: d.a, b: d.b };
  return { a: d.a, b: d.b };
}
const centroidOf = pts => [pts.reduce((a, c) => a + c[0], 0) / pts.length, pts.reduce((a, c) => a + c[1], 0) / pts.length];

// ----- Plan view picture cache: the site cut into tiles of DZT × DZT grid cells. Each tile keeps its existing and
// proposed contours and its trees, drawn into its own small canvas at the current zoom. A brush stroke or a feature
// edit re-traces and redraws only the tiles it touched; panning, hovering and drawing just paste the tiles.
const DZT = 48;
const DZT_MAX_PX = 2048;              // tiles bigger than this on screen (zoomed far in) are drawn directly
const DZT_BUDGET = 40e6;              // cached pixels kept before tiles off screen are dropped
function dzTilesInit(site) {
  const g = site.grid, list = [];
  const lvE = dzLevels(g);
  for (let j0 = 0; j0 < g.ny - 1; j0 += DZT) for (let i0 = 0; i0 < g.nx - 1; i0 += DZT) {
    const i1 = Math.min(g.nx - 1, i0 + DZT), j1 = Math.min(g.ny - 1, j0 + DZT);
    const t = { i0, j0, i1, j1, x0: g.x0 + i0 * g.s, y0: g.y0 + j0 * g.s, x1: g.x0 + i1 * g.s, y1: g.y0 + j1 * g.s, trees: [], ver: 0, rmSig: 0, key: '', canvas: null };
    t.exist = contourSegments(g, lvE, L => isMajor(L, site.interval), t);
    t.prop = t.exist;
    list.push(t);
  }
  const nti = Math.ceil((g.nx - 1) / DZT), ntj = Math.ceil((g.ny - 1) / DZT);
  dz.tiles = { site, trees: null, list, nti, ntj, S: 0, rm: null, lv: lvE };
  dzTilesTreeIndex();
  dzConcatProp();
}
/** Which trees each tile shows (a crown across a tile edge is in both); redone if the site's tree list is replaced. */
function dzTilesTreeIndex() {
  const T = dz.tiles, g = T.site.grid, trees = T.site.context?.trees || [];
  for (const t of T.list) { t.trees = []; t.ver++; }
  trees.forEach((tr, n) => {
    const a = Math.max(0, Math.floor((tr.x - tr.r - g.x0) / g.s / DZT)), b = Math.min(T.nti - 1, Math.floor((tr.x + tr.r - g.x0) / g.s / DZT));
    const c = Math.max(0, Math.floor((tr.y - tr.r - g.y0) / g.s / DZT)), d = Math.min(T.ntj - 1, Math.floor((tr.y + tr.r - g.y0) / g.s / DZT));
    for (let tj = c; tj <= d; tj++) for (let ti = a; ti <= b; ti++) T.list[tj * T.nti + ti].trees.push(n);
  });
  T.trees = trees; T.keys = trees.map(treeKey); T.rm = null;
}
/** dz.prop as single arrays (contour labels, the 3D view): joined from the tiles. */
function dzConcatProp() {
  const T = dz.tiles; if (!T) return;
  const cache = {};
  const join = k => cache[k] || (cache[k] = T.list.flatMap(t => t.prop[k]));
  dz.prop = { get major() { return join('major'); }, get minor() { return join('minor'); }, get majorLv() { return join('majorLv'); }, get minorLv() { return join('minorLv'); } };
}
/** Re-trace the proposed contours in the tiles the design changed since last time (all of them if unknown). */
function dzContoursUpdate(all = false) {
  const T = dz.tiles, des = dz.design;
  if (!T || T.site !== dz.site) return;
  const box = des.takeContourDirty();
  const pg = des.grid(), lv = dzLevels(pg), isM = L => isMajor(L, dz.site.interval);
  for (const t of T.list) {
    // A node change touches the cells on both sides of it.
    if (!all && !(box && t.i0 <= box.i1 && t.i1 >= box.i0 - 1 && t.j0 <= box.j1 && t.j1 >= box.j0 - 1)) continue;
    const nw = des.changed ? contourSegments(pg, lv, isM, t) : t.exist;
    // Inside the changed box but not actually changed (between an old and a new pad spot): keep the picture.
    const same = (x, y) => x.length === y.length && x.every((v, q) => v === y[q]);
    if (nw !== t.prop && same(nw.major, t.prop.major) && same(nw.minor, t.prop.minor)) continue;
    t.prop = nw;
    t.ver++;
  }
  T.lv = lv;
  dzConcatProp();
}
/** Tiles whose trees changed between removed and kept get redrawn. */
function dzTilesTrees() {
  const T = dz.tiles; if (!T) return;
  if (T.trees !== (T.site.context?.trees || T.trees)) dzTilesTreeIndex();
  const gone = treesRemoved(), show = dz.params.treeShow !== false;
  if (T.rm === gone && T.rmShow === show) return;
  T.rm = gone; T.rmShow = show;
  const keys = T.keys;
  for (const t of T.list) {
    let h = 0;
    for (const n of t.trees) if (gone.has(keys[n])) h = (h * 31 + n + 1) | 0;
    if (h !== t.rmSig) { t.rmSig = h; t.ver++; }
  }
}
/** Draw one tile's contours and trees with the context already in native coordinates (px = native units per pixel). */
function dzTileContent(ctx, t, px) {
  const strokeSegs = (arr, color, width) => {
    if (!arr?.length) return;
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 4) { ctx.moveTo(arr[k], arr[k + 1]); ctx.lineTo(arr[k + 2], arr[k + 3]); }
    ctx.strokeStyle = color; ctx.lineWidth = width * px; ctx.stroke();
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (dz.showExist) {
    strokeSegs(t.exist.minor, 'rgba(200,205,210,0.35)', 0.8);
    strokeSegs(t.exist.major, 'rgba(200,205,210,0.6)', 1.3);
  }
  strokeSegs(t.prop.minor, 'rgba(255,255,255,0.85)', 1);
  strokeSegs(t.prop.major, '#ffb347', 2.2);
  if (!t.trees.length || !visibility.trees) return;
  const T = dz.tiles, keys = T.keys, gone = T.rm || TREE_EMPTY;
  // Trees are clipped to the tile so a crown across two tiles isn't painted twice.
  ctx.save(); ctx.beginPath(); ctx.rect(t.x0, t.y0, t.x1 - t.x0, t.y1 - t.y0); ctx.clip();
  if (dz.params.showTrees !== false || dz.tool === 'trees') {
    ctx.beginPath();
    for (const n of t.trees) { if (gone.has(keys[n])) continue; const tr = T.trees[n]; ctx.moveTo(tr.x + tr.r, tr.y); ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2); }
    ctx.fillStyle = 'rgba(22,163,74,0.32)'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2.6 * px; ctx.stroke();
    ctx.strokeStyle = '#4ade80'; ctx.lineWidth = 1.2 * px; ctx.stroke();
  }
  if (T.rmShow && gone.size) {
    ctx.beginPath(); let any = false;
    for (const n of t.trees) {
      if (!gone.has(keys[n])) continue;
      const tr = T.trees[n], xr = tr.r * 0.62; any = true;
      ctx.moveTo(tr.x + tr.r, tr.y); ctx.arc(tr.x, tr.y, tr.r, 0, Math.PI * 2);
      ctx.moveTo(tr.x - xr, tr.y - xr); ctx.lineTo(tr.x + xr, tr.y + xr); ctx.moveTo(tr.x - xr, tr.y + xr); ctx.lineTo(tr.x + xr, tr.y - xr);
    }
    if (any) {
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3 * px; ctx.setLineDash([]); ctx.stroke();
      ctx.strokeStyle = '#f05252'; ctx.lineWidth = 1.6 * px; ctx.setLineDash([5 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]);
    }
  }
  ctx.restore();
}
/** Paste the tiles that are on screen, (re)drawing any that are out of date. ctx is in screen pixels × dpr. */
function dzTilesDraw(ctx, M, dpr, W, H) {
  const T = dz.tiles;
  if (!T || T.site !== dz.site) return;
  dzTilesTrees();
  // Tiles are drawn already turned and scaled as on screen (the linear part of the map transform), so pasting one is
  // a whole-pixel move: thin lines stay crisp and don't shimmer when a tile is redrawn. A pan only moves them.
  const A = M.a * dpr, B = M.b * dpr, C = M.c * dpr, D = M.d * dpr;
  const near = (p, q) => Math.abs(p - q) <= 1e-5 * (Math.abs(A) + Math.abs(B));
  if (!T.L || !near(T.L[0], A) || !near(T.L[1], B) || !near(T.L[2], C) || !near(T.L[3], D)) { T.L = [A, B, C, D]; for (const t of T.list) t.key = ''; }
  const [a, b, c, d] = T.L;
  const style = `${dz.showExist ? 1 : 0}${dz.params.showTrees !== false || dz.tool === 'trees' ? 1 : 0}${visibility.trees ? 1 : 0}${T.rmShow ? 1 : 0}`;
  const Ex = M.e * dpr, Ey = M.f * dpr, Wd = W * dpr, Hd = H * dpr, px = 1 / M.scale;
  let cached = 0;
  for (const t of T.list) {
    // The tile's box in device pixels, before the pan offset.
    const xs = [a * t.x0 + c * t.y0, a * t.x1 + c * t.y0, a * t.x0 + c * t.y1, a * t.x1 + c * t.y1];
    const ys = [b * t.x0 + d * t.y0, b * t.x1 + d * t.y0, b * t.x0 + d * t.y1, b * t.x1 + d * t.y1];
    const u0 = Math.floor(Math.min(...xs)) - 2, v0 = Math.floor(Math.min(...ys)) - 2;
    const pw = Math.ceil(Math.max(...xs)) + 2 - u0, ph = Math.ceil(Math.max(...ys)) + 2 - v0;
    const ox = Math.round(u0 + Ex), oy = Math.round(v0 + Ey);
    t.vis = ox < Wd + 80 && ox + pw > -80 && oy < Hd + 80 && oy + ph > -80;
    if (!t.vis) continue;
    if (pw > DZT_MAX_PX || ph > DZT_MAX_PX) {
      t.canvas = null;
      ctx.setTransform(A, B, C, D, Ex, Ey);
      dzTileContent(ctx, t, px); continue;
    }
    const key = `${t.ver}|${style}`;
    if (!t.canvas || t.key !== key) {
      const cv = t.canvas && t.canvas.width === pw && t.canvas.height === ph ? t.canvas : document.createElement('canvas');
      cv.width = pw; cv.height = ph;                        // also clears it
      const g = cv.getContext('2d');
      g.setTransform(a, b, c, d, -u0, -v0);
      dzTileContent(g, t, px);
      t.canvas = cv; t.key = key;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(t.canvas, ox, oy);
  }
  ctx.setTransform(A, B, C, D, Ex, Ey);
  for (const t of T.list) if (t.canvas) cached += t.canvas.width * t.canvas.height;
  if (cached > DZT_BUDGET) for (const t of T.list) if (!t.vis && t.canvas) { cached -= t.canvas.width * t.canvas.height; t.canvas = null; t.key = ''; }
}

function dzDraw() {
  slopeTouch();
  if (dz.mode === 'sketch') { dzLayerSync(); if (dzCanvas.hidden) return; }
  if ((dz.sel || null) !== dzPopId) dzPopBuild(); else dzPopPlace();
  if (dzIn3d()) dzDraw3d();
  const site = dz.site, des = dz.design;
  const cont = map.getContainer();
  const dpr = window.devicePixelRatio || 1;
  const W = cont.clientWidth, H = cont.clientHeight;
  if (dzCanvas.width !== Math.round(W * dpr) || dzCanvas.height !== Math.round(H * dpr)) {
    dzCanvas.width = Math.round(W * dpr); dzCanvas.height = Math.round(H * dpr);
    dzCanvas.style.width = W + 'px'; dzCanvas.style.height = H + 'px';
  }
  const ctx = dzCanvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, dzCanvas.width, dzCanvas.height);
  if (!site || !des) return;
  const M = dzAffine(site);
  const native = () => ctx.setTransform(M.a * dpr, M.b * dpr, M.c * dpr, M.d * dpr, M.e * dpr, M.f * dpr);
  const screen = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const px = 1 / M.scale;
  const g = site.grid;
  native();
  if (dz.showCf && dz.raster && des.changed) {
    ctx.globalAlpha = 0.6;
    ctx.save();
    ctx.translate(g.x0 - g.s / 2, g.y0 + (g.ny - 1) * g.s + g.s / 2);
    ctx.scale(1, -1); // raster row 0 is north
    ctx.drawImage(dz.raster, 0, 0, g.nx * g.s, g.ny * g.s);
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  const strokeSegs = (arr, color, width) => {
    if (!arr?.length) return;
    ctx.beginPath();
    for (let k = 0; k < arr.length; k += 4) { ctx.moveTo(arr[k], arr[k + 1]); ctx.lineTo(arr[k + 2], arr[k + 3]); }
    ctx.strokeStyle = color; ctx.lineWidth = width * px; ctx.stroke();
  };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // Contours and trees: pictures per tile, drawn once at this zoom and redrawn only where they change.
  dzTilesDraw(ctx, M, dpr, W, H);
  native();
  ctx.strokeStyle = 'rgba(232,145,63,0.9)'; ctx.lineWidth = 1.5 * px; ctx.setLineDash([6 * px, 4 * px]);
  ctx.strokeRect(site.box.xmin, site.box.ymin, site.box.xmax - site.box.xmin, site.box.ymax - site.box.ymin);
  ctx.setLineDash([]);
  // Detention ponds: water up to the water surface — the bottom, grown by the side slope × depth (exact when convex).
  for (const f of des.features) {
    const q = pondOf(f); if (!q || !(q.h > 0)) continue;
    const P = Design.padOutline(f.geom, f.p.rot), off = (f.p.ratio || 3) * q.h / site.toOut;
    const ring = () => { ctx.beginPath(); P.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); };
    ctx.fillStyle = 'rgba(56,140,230,0.45)';
    ring(); ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.rect(site.box.xmin - 1e4, site.box.ymin - 1e4, site.box.xmax - site.box.xmin + 2e4, site.box.ymax - site.box.ymin + 2e4);
    P.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); ctx.clip('evenodd');
    ring(); ctx.lineJoin = 'round'; ctx.lineWidth = off * 2; ctx.strokeStyle = 'rgba(56,140,230,0.45)'; ctx.stroke();
    ctx.restore();
  }
  // Drainage areas layer: the ground draining to every pond, swale, rain garden and storm line's inlets, one colour each.
  if (visibility.drainAreas) {
    const T = [...des.features.filter(f => f.type === 'swale' || pondOf(f)), ...(sketch.drainTargets?.() || []).map(t => ({ type: 'pts', ...t }))];
    const C = T.map(t => catchOf(t)), ok = C.filter(Boolean), sig = `${catchC.key}|${T.map(t => t.id).join(',')}|${ok.length}`;
    if (ok.length && catchC.all?.sig !== sig) {
      const { nx, ny } = ok[0], c = document.createElement('canvas'); c.width = nx; c.height = ny;
      const cx = c.getContext('2d'), im = cx.createImageData(nx, ny), HUE = [[56, 150, 235], [43, 179, 163], [139, 124, 240], [232, 145, 63], [214, 88, 160], [120, 180, 60]];
      C.forEach((cf, n) => { if (!cf) return; const [r, g, b] = HUE[n % HUE.length];
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (!cf.hit[q]) continue; const edge = i === 0 || j === 0 || i === nx - 1 || j === ny - 1 || !cf.hit[q - 1] || !cf.hit[q + 1] || !cf.hit[q - nx] || !cf.hit[q + nx], o = ((ny - 1 - j) * nx + i) * 4; im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = b; im.data[o + 3] = edge ? 210 : 85; } });
      cx.putImageData(im, 0, 0); catchC.all = { ...ok[0], hit: null, sig, img: c };
    }
    const A = ok.length && catchC.all?.sig === sig ? catchC.all : null;
    if (A) { ctx.save(); ctx.translate(A.x0 - A.d / 2, A.y0 + (A.ny - 1) * A.d + A.d / 2); ctx.scale(1, -1); ctx.drawImage(A.img, 0, 0, A.nx * A.d, A.ny * A.d); ctx.restore(); }
  }
  // The ground draining to the selected pond or swale, tinted.
  const cf = dz.mode === 'design' && dz.sel ? catchOf(des.feature(dz.sel)) : dz.mode === 'sketch' ? (t => t && catchOf({ type: 'pts', ...t }))(sketch.selDrain?.()) : null;
  if (cf?.area > 0) {
    if (!cf.img) {
      const c = document.createElement('canvas'); c.width = cf.nx; c.height = cf.ny;
      const cx = c.getContext('2d'), im = cx.createImageData(cf.nx, cf.ny);
      for (let j = 0; j < cf.ny; j++) for (let i = 0; i < cf.nx; i++) if (cf.hit[j * cf.nx + i]) { const q = j * cf.nx + i, edge = i === 0 || j === 0 || i === cf.nx - 1 || j === cf.ny - 1 || !cf.hit[q - 1] || !cf.hit[q + 1] || !cf.hit[q - cf.nx] || !cf.hit[q + cf.nx], o = ((cf.ny - 1 - j) * cf.nx + i) * 4; im.data[o] = 56; im.data[o + 1] = 150; im.data[o + 2] = 235; im.data[o + 3] = edge ? 210 : 95; }
      cx.putImageData(im, 0, 0); cf.img = c;
    }
    ctx.save(); ctx.translate(cf.x0 - cf.d / 2, cf.y0 + (cf.ny - 1) * cf.d + cf.d / 2); ctx.scale(1, -1);
    ctx.drawImage(cf.img, 0, 0, cf.nx * cf.d, cf.ny * cf.d); ctx.restore();
  }
  const rmB = dz.params.treeShow !== false ? bldgsRemoved() : TREE_EMPTY;
  if (rmB.size) {
    ctx.beginPath();
    for (const b of shownBuildings(site)) if (rmB.has(bldgKey(b))) { b.ring.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); }
    ctx.fillStyle = 'rgba(240,82,82,0.12)'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 3.5 * px; ctx.stroke();
    ctx.strokeStyle = '#f05252'; ctx.lineWidth = 2 * px; ctx.setLineDash([7 * px, 4 * px]); ctx.stroke(); ctx.setLineDash([]);
  }
  // Remove tools: the item under the cursor — red = click removes it, green = click brings it back.
  const hov = DEMO.includes(dz.tool) && dz.cursor && !dz.spaceDown && !dz.pan ? dz.demoHover : null;
  if (hov?.keys.size) {
    ctx.beginPath();
    if (hov.kind === 'bldgs') { for (const b of shownBuildings(site)) if (hov.keys.has(bldgKey(b))) { b.ring.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.closePath(); } }
    else for (const t of site.context?.trees || []) if (hov.keys.has(treeKey(t))) { ctx.moveTo(t.x + t.r, t.y); ctx.arc(t.x, t.y, Math.max(t.r, 2 / site.toOut), 0, Math.PI * 2); }
    ctx.fillStyle = hov.restore ? 'rgba(74,222,128,0.25)' : 'rgba(239,68,68,0.3)'; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4 * px; ctx.stroke();
    ctx.strokeStyle = hov.restore ? '#4ade80' : '#ff6b6b'; ctx.lineWidth = 2 * px; ctx.stroke();
  }

  // Features, then the one being drawn.
  const labels = [];
  const drawFeature = (f, sel, preview) => {
    native();
    const col = sel ? SEL_COLOR : FEAT_COLOR[f.type];
    if (preview) ctx.setLineDash([6 * px, 4 * px]);
    if (f.type === 'pad') {
      const cs = Design.padOutline(f.geom, f.p.rot);
      ctx.beginPath(); cs.forEach((c, i) => (i ? ctx.lineTo(...c) : ctx.moveTo(...c))); ctx.closePath();
      ctx.fillStyle = sel ? 'rgba(232,145,63,0.12)' : 'rgba(248,250,252,0.08)'; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4 * px; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = 2 * px; ctx.stroke();
      const [cx, cy] = centroidOf(cs);
      const e = f.out?.elev ?? f.p.elev;
      labels.push([cx, cy, Number.isFinite(e) ? `${f.p.pond ? 'POND' : 'PAD'} ${e.toFixed(2)}` : 'PAD', col]);
    } else if (f.type === 'wall') {
      const [a, b] = [f.geom.a, f.geom.b];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, sg = f.p.side === 'right' ? -1 : 1;
      const nx = -uy * sg, ny = ux * sg;
      ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b);
      ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = Math.max(f.p.thick / site.toOut, 5 * px) + 3 * px; ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = Math.max(f.p.thick / site.toOut, 5 * px); ctx.stroke();
      // Ticks on the high side.
      const step = 14 * px, tk = 7 * px;
      ctx.beginPath();
      for (let t = step / 2; t < L; t += step) { const x = a[0] + ux * t, y = a[1] + uy * t; ctx.moveTo(x + nx * 3 * px, y + ny * 3 * px); ctx.lineTo(x + nx * tk, y + ny * tk); }
      ctx.strokeStyle = col; ctx.lineWidth = 1.5 * px; ctx.stroke();
      const m = f.out?.ends?.[1];
      const en = f.out?.ends;
      const rng = (k) => Math.abs(en[0][k] - en[2][k]) > 0.05 ? `${en[0][k].toFixed(1)}–${en[2][k].toFixed(1)}` : m[k].toFixed(1);
      labels.push([(a[0] + b[0]) / 2 - nx * 12 * px, (a[1] + b[1]) / 2 - ny * 12 * px, m ? `TW ${rng('tw')} / BW ${rng('bw')}` : `WALL ${f.p.height}`, col]);
    } else {
      // Slope run or swale along a path.
      const pts = Design.pathPoints(f.geom);
      const hw = f.p.width / 2 / site.toOut;
      const offset = sgn => pts.map((q, i) => {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        return [q[0] - (b[1] - a[1]) / L * hw * sgn, q[1] + (b[0] - a[0]) / L * hw * sgn];
      });
      const line = arr => { ctx.beginPath(); arr.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q))); };
      const swale = f.type === 'swale';
      const c = swale ? (sel ? SEL_COLOR : '#60a5fa') : col;
      for (const sgn of [1, -1]) { line(offset(sgn)); ctx.strokeStyle = c; ctx.globalAlpha = swale ? 0.85 : 0.5; ctx.lineWidth = (swale ? 1.4 : 1) * px; if (swale) ctx.setLineDash([5 * px, 3 * px]); ctx.stroke(); ctx.setLineDash(preview ? [6 * px, 4 * px] : []); ctx.globalAlpha = 1; }
      line(pts);
      const b = pts.at(-1), a = pts.at(-2) || pts[0];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, ah = 12 * px;
      ctx.moveTo(b[0] - ux * ah - uy * ah * 0.5, b[1] - uy * ah + ux * ah * 0.5); ctx.lineTo(...b); ctx.lineTo(b[0] - ux * ah + uy * ah * 0.5, b[1] - uy * ah - ux * ah * 0.5);
      ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4.5 * px; ctx.stroke();
      ctx.strokeStyle = c; ctx.lineWidth = 2.2 * px; ctx.stroke();
      const o = f.out, mid = pathMid(pts);
      const pct = `${swale ? '' : SMODE_SIGN[f.p.mode || 'exact']}${(f.p.slope * 100).toFixed(f.p.slope * 100 % 1 ? 2 : 1)}%`;
      labels.push([mid.pt[0], mid.pt[1], swale ? `SWALE ${pct}${o ? `  FL ${o.fA.toFixed(1)}→${o.fB.toFixed(1)}` : ''}` : `${pct}${o ? `  ${o.zA.toFixed(1)}→${o.zB.toFixed(1)}` : ''}`, c]);
    }
    ctx.setLineDash([]);
    if (sel && f.type !== 'pad') {
      screen();
      ctx.font = '700 11px "IBM Plex Sans", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const hp = featHandles(f);
      [['A', hp[0], hp[1]], ['B', hp.at(-1), hp.at(-2)]].forEach(([t, p0, p1]) => {
        const [sx, sy] = toScreen(M, ...p0), [ox, oy] = toScreen(M, ...p1);
        const L = Math.hypot(sx - ox, sy - oy) || 1, lx = sx + (sx - ox) / L * 16, ly = sy + (sy - oy) / L * 16;
        ctx.fillStyle = SEL_COLOR; ctx.beginPath(); ctx.arc(lx, ly, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(t, lx, ly + 0.5);
      });
    }
    if (sel) {
      screen();
      for (const h of featHandles(f)) {
        const [sx, sy] = toScreen(M, ...h);
        ctx.fillStyle = '#fff'; ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 2;
        ctx.fillRect(sx - 5, sy - 5, 10, 10); ctx.strokeRect(sx - 5, sy - 5, 10, 10);
      }
      const ri = !preview && rotInfo(f, M);
      if (ri) {
        const rot = dz.edit?.handle === 'rot' && dz.edit.id === f.id;
        const [px0, py0] = toScreen(M, ...(rot ? dz.edit.pivot : ri.pivot));
        if (rot) { ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(px0, py0); ctx.lineTo(dz.edit.cursorS[0], dz.edit.cursorS[1]); ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 1.2; ctx.stroke(); ctx.setLineDash([]); ctx.beginPath(); ctx.arc(px0, py0, 3, 0, Math.PI * 2); ctx.fillStyle = SEL_COLOR; ctx.fill(); }
        else { ctx.beginPath(); ctx.moveTo(ri.ax, ri.ay - 4); ctx.lineTo(ri.hx, ri.hy + 9); ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 1.5; ctx.stroke(); }
        const [gx, gy] = rot ? dz.edit.cursorS : [ri.hx, ri.hy];
        ctx.beginPath(); ctx.arc(gx, gy, 9, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 2; ctx.stroke();
        ctx.beginPath(); ctx.arc(gx, gy, 4.5, -Math.PI * 0.95, Math.PI * 0.45); ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 1.6; ctx.stroke();
        const ex = gx + 4.5 * Math.cos(Math.PI * 0.45), ey = gy + 4.5 * Math.sin(Math.PI * 0.45);
        ctx.beginPath(); ctx.moveTo(ex - 3.2, ey - 0.5); ctx.lineTo(ex, ey); ctx.lineTo(ex + 0.6, ey - 3.2); ctx.stroke();
      }
    }
  };
  for (const f of des.features) drawFeature(f, f.id === dz.sel, false);
  if (dz.drawing) {
    const d = dz.drawing;
    drawFeature({ type: d.kind, geom: drawingGeom(d), p: d.kind === 'pad' ? { ...dzShapeParams('pad'), rot: dzDrawRot(d) } : dzShapeParams(d.kind) }, false, true);
  }
  if (dz.poly?.pts.length) {
    native();
    const pts = dz.cursor ? [...dz.poly.pts, dz.cursor] : dz.poly.pts;
    const closed = dz.poly.kind === 'pad';
    const smooth = closed ? dz.params.psmooth : dz.params.path === 'curve';
    const shown = smooth && pts.length >= 3 ? (closed ? smoothClosed(pts, 10) : smoothOpen(pts, 10)) : pts;
    if (!closed && pts.length >= 2) {
      const tmp = { type: dz.poly.kind, geom: { pts, smooth }, p: dzShapeParams(dz.poly.kind) };
      drawFeature(tmp, false, true); native();
    }
    ctx.beginPath(); shown.forEach((c, i) => (i ? ctx.lineTo(...c) : ctx.moveTo(...c)));
    if (closed && pts.length >= 3) ctx.closePath();
    ctx.fillStyle = 'rgba(248,250,252,0.08)'; if (closed && pts.length >= 3) ctx.fill();
    ctx.setLineDash([6 * px, 4 * px]); ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 4 * px; ctx.stroke();
    ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 2 * px; ctx.stroke(); ctx.setLineDash([]);
    screen();
    dz.poly.pts.forEach((q, i) => {
      const [sx, sy] = toScreen(M, ...q);
      ctx.fillStyle = i === 0 ? SEL_COLOR : '#fff'; ctx.strokeStyle = SEL_COLOR; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(sx, sy, i === 0 ? 6 : 4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
  }
  // Labels in screen space.
  screen();
  ctx.font = '600 11px "IBM Plex Mono", ui-monospace, monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [x, y, t, col] of labels) {
    const [sx, sy] = toScreen(M, x, y);
    ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(11,18,21,0.85)'; ctx.strokeText(t, sx, sy);
    ctx.fillStyle = col; ctx.fillText(t, sx, sy);
  }
  // Contour labels on index contours. The map is divided into cells fixed to the ground (about 150 px at this zoom);
  // in each, every index contour gets one candidate — its piece nearest the cell's middle — and the three nearest are
  // labelled. A label moves only when its own contour moves, so labels hold still while panning or grading nearby.
  if (dz.showLabels && dz.tiles?.site === site) {
    screen();
    ctx.font = '600 10.5px "IBM Plex Mono", ui-monospace, monospace';
    const cellN = 150 / M.scale, best = new Map();
    for (const tile of dz.tiles.list) if (tile.vis) for (let k = 0, n = 0, seg = tile.prop.major, lv = tile.prop.majorLv; k < seg.length; k += 4, n++) {
      const mx = (seg[k] + seg[k + 2]) / 2, my = (seg[k + 1] + seg[k + 3]) / 2;
      const ci = Math.floor(mx / cellN), cj = Math.floor(my / cellN);
      const d = Math.hypot(mx - (ci + 0.5) * cellN, my - (cj + 0.5) * cellN);
      const key = `${ci},${cj},${lv[n]}`, cur = best.get(key);
      if (!cur || d < cur.d) best.set(key, { d, k, seg, L: lv[n], cell: `${ci},${cj}` });
    }
    const perCell = new Map();
    for (const c of best.values()) { const a = perCell.get(c.cell); if (a) a.push(c); else perCell.set(c.cell, [c]); }
    for (const list of perCell.values()) {
      list.sort((p, q) => p.d - q.d || p.L - q.L);
      for (const { k, seg, L } of list.slice(0, 3)) {
        const [x1, y1] = toScreen(M, seg[k], seg[k + 1]), [x2, y2] = toScreen(M, seg[k + 2], seg[k + 3]);
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        if (mx < 20 || my < 20 || mx > W - 20 || my > H - 20) continue;
        let ang = Math.atan2(y2 - y1, x2 - x1);
        if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
        const t = formatElev(L, dz.site.interval);
        ctx.save(); ctx.translate(mx, my); ctx.rotate(ang);
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(11,18,21,0.9)'; ctx.strokeText(t, 0, 0);
        ctx.fillStyle = '#ffd59a'; ctx.fillText(t, 0, 0);
        ctx.restore();
      }
    }
  }
  // Elevation at the cursor.
  if (dz.showCursor && dz.cursor && !dz.pan) {
    const ex = des.existingAt(...dz.cursor), pr = des.proposedAt(...dz.cursor);
    if (Number.isFinite(pr)) {
      screen();
      const [sx, sy] = toScreen(M, ...dz.cursor);
      const d = pr - ex;
      const main = pr.toFixed(2), sub = Math.abs(d) >= 0.01 ? ` ${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(2)}` : '';
      ctx.font = '600 12px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'left'; ctx.textBaseline = 'top';
      const w1 = ctx.measureText(main).width, w2 = sub ? ctx.measureText(sub).width : 0;
      const bxp = sx + 16, byp = sy + 14;
      ctx.fillStyle = 'rgba(11,18,21,0.82)';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(bxp - 5, byp - 3, w1 + w2 + 10, 20, 4) : ctx.rect(bxp - 5, byp - 3, w1 + w2 + 10, 20); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillText(main, bxp, byp);
      if (sub) { ctx.fillStyle = d > 0 ? '#4ade80' : '#f87171'; ctx.fillText(sub, bxp + w1, byp); }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    }
  }
  // Brush cursor
  native();
  if (dz.cursor && BRUSHES.includes(dz.tool) && !dz.spaceDown && !dz.pan) {
    const R = dz.params.size / site.toOut;
    const col = { raise: '#4ade80', lower: '#f87171', flatten: '#facc15', smooth: '#e5e7eb' }[dz.tool];
    ctx.beginPath(); ctx.arc(dz.cursor[0], dz.cursor[1], R, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 3.5 * px; ctx.stroke();
    ctx.strokeStyle = col; ctx.lineWidth = 1.8 * px; ctx.stroke();
    const hard = R * (1 - Math.max(0.02, dz.params.soft / 100));
    if (dz.tool !== 'smooth' && hard > 2 * px) {
      ctx.beginPath(); ctx.arc(dz.cursor[0], dz.cursor[1], hard, 0, Math.PI * 2);
      ctx.setLineDash([4 * px, 4 * px]); ctx.strokeStyle = col; ctx.lineWidth = 1 * px; ctx.stroke(); ctx.setLineDash([]);
    }
  }
}

// ----- On-map editor for the selected feature -----
const dzPop = document.createElement('div');
dzPop.className = 'dz-pop';
dzPop.hidden = true;
map.getContainer().appendChild(dzPop);
L.DomEvent.disableClickPropagation(dzPop);
L.DomEvent.disableScrollPropagation(dzPop);
dzPop.addEventListener('mousedown', e => e.stopPropagation());
let dzPopId = null;
// Where the user dragged the editor to (container px), kept for later openings; null = follow the feature.
let dzPopPin = (() => { try { return JSON.parse(localStorage.getItem('c2r-poppin') || 'null'); } catch { return null; } })();
const saveDzPopPin = () => { try { if (dzPopPin) localStorage.setItem('c2r-poppin', JSON.stringify(dzPopPin)); else localStorage.removeItem('c2r-poppin'); } catch { /* ignore */ } };

function popAnchor(f) {
  if (f.type === 'pad') return centroidOf(Design.padOutline(f.geom, f.p.rot));
  return pathMid(featPath(f)).pt;
}

/**
 * A pad used as a detention pond: storage between its bottom and the water surface (typed, else the existing ground
 * at the pond's centre). Exact for a convex basin with uniform side slopes r (H:V):
 *   V = A·h + P·r·h²/2 + π·r²·h³/3   (A, P = bottom area and perimeter, h = depth). Preliminary.
 */
function pondOf(f) {
  if (f?.type !== 'pad' || !f.p.pond || !f.out || !dz.site) return null;
  const site = dz.site, k = site.toOut, poly = Design.padOutline(f.geom, f.p.rot);
  let A = 0, P = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { A += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1]; P += Math.hypot(poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]); }
  A = Math.abs(A) / 2 * k * k; P *= k;
  const c = centroidOf(poly), ground = dz.design.existingAt(c[0], c[1]);
  const wse = Number.isFinite(f.p.wse) ? f.p.wse : ground;
  const h = Math.max(0, wse - f.out.elev), r = f.p.ratio || 3;
  const V = A * h + P * r * h * h / 2 + Math.PI * r * r * h * h * h / 3;
  return { wse, h, V, A, typed: Number.isFinite(f.p.wse) };
}
/** Ground inside the site that drains to the ponds (native area → acres by the caller): follows the proposed surface
 *  downhill, pits filling and spilling. Worked out when the page is idle after a change; null until then. */
var drainC = { key: '', area: null, t: 0, memo: new Map() };
function drainToPonds() {
  const des = dz.design, site = dz.site; if (!des || !site) return null;
  const ponds = des.features.filter(f => f.type === 'pad' && f.p.pond && f.out); if (!ponds.length) return null;
  const key = `${v3SiteId(site)}|${des.version}`; if (drainC.key === key) return drainC.area;
  // The same ground and ponds as before (an option switched back, an undo): the figure is known — no wait, no stale number.
  const g0 = des.g, st = Math.max(1, Math.ceil(Math.sqrt(g0.nx * g0.ny / 120000))), nx = Math.floor((g0.nx - 1) / st) + 1, ny = Math.floor((g0.ny - 1) / st) + 1, z = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = des.z[j * st * g0.nx + i * st];
  const Q = ponds.map(f => Design.padOutline(f.geom, f.p.rot));
  let h = 2166136261; const zi = new Int32Array(z.buffer); for (let k = 0; k < zi.length; k++) h = Math.imul(h ^ zi[k], 16777619);
  const sig = `${v3SiteId(site)}|${h >>> 0}|${JSON.stringify(Q.map(P => P.map(p => p.map(v => Math.round(v * 100)))))}`;
  if (drainC.memo.has(sig)) { drainC.key = key; drainC.area = drainC.memo.get(sig); return drainC.area; }
  clearTimeout(drainC.t);
  drainC.t = setTimeout(() => {
    if (dz.design !== des) return;
    if (`${v3SiteId(site)}|${des.version}` !== key) { drainToPonds(); return; }      // changed again meanwhile: wait for it to settle
    const F = new Flow({ x0: g0.x0, y0: g0.y0, s: g0.s * st, nx, ny }, z, site.toOut || 1), hit = new Uint8Array(nx * ny), inP = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    let n = 0;
    for (const q of F.order) {                             // downstream nodes come first
      if (z[q] !== z[q]) continue;
      const to = F.to[q]; hit[q] = (to >= 0 && hit[to]) || Q.some(P => inP(P, g0.x0 + (q % nx) * g0.s * st, g0.y0 + Math.floor(q / nx) * g0.s * st)) ? 1 : 0; n += hit[q];
    }
    drainC.key = key; drainC.area = n * (g0.s * st * (site.toOut || 1)) ** 2;
    drainC.memo.set(sig, drainC.area); if (drainC.memo.size > 40) drainC.memo.delete(drainC.memo.keys().next().value);
    optRenderNums(); pondNote();
  }, 350);
  return drainC.area;                                      // the last figure until the new one is ready
}
/** Ground draining to one pond or swale: the same fill-and-spill routing over the proposed surface as drainToPonds, worked
 *  out once per design version when the page is idle; each feature's share is then a single pass downstream-first.
 *  Returns { area (output units²), hit, nx, ny, x0, y0, d (native node spacing) } or null until ready. */
var catchC = { key: '', R: null, t: 0, memo: new Map() };
function catchOf(f) {
  const des = dz.design, site = dz.site; if (!des || !site || !f || !(f.type === 'swale' || f.type === 'pts' || f.type === 'poly' || pondOf(f))) return null;
  const key = `${v3SiteId(site)}|${des.version}`;
  if (catchC.key !== key) {
    catchC.key = key; catchC.R = null; catchC.memo.clear(); clearTimeout(catchC.t);
    catchC.t = setTimeout(function go() {
      if (dz.design !== des || catchC.key !== key) return;
      const g0 = des.g, st = Math.max(1, Math.ceil(Math.sqrt(g0.nx * g0.ny / 120000))), nx = Math.floor((g0.nx - 1) / st) + 1, ny = Math.floor((g0.ny - 1) / st) + 1, z = new Float32Array(nx * ny);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) z[j * nx + i] = des.z[j * st * g0.nx + i * st];
      const F = new Flow({ x0: g0.x0, y0: g0.y0, s: g0.s * st, nx, ny }, z, site.toOut || 1);
      catchC.R = { F, z, nx, ny, x0: g0.x0, y0: g0.y0, d: g0.s * st, k: site.toOut || 1 };
      dzDraw(); pondNote(); swaleNote(); if (dz.mode === 'sketch') sketch.redraw?.(); optRenderNums();
    }, 350);
    return null;
  }
  const R = catchC.R; if (!R) return null;
  if (catchC.memo.has(f.id)) return catchC.memo.get(f.id);
  let inF;
  if (f.type === 'pts') {
    const r = Math.max(f.r, R.d * 0.75);
    inF = (x, y) => f.pts.some(p => Math.hypot(x - p[0], y - p[1]) <= r);
  } else if (f.type === 'swale') {
    const pts = Design.pathPoints(f.geom), half = Math.max(f.p.width / 2 / R.k, R.d * 0.75);
    inF = (x, y) => { for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2)); if (Math.hypot(x - ax - t * vx, y - ay - t * vy) <= half) return true; } return false; };
  } else {
    const P = f.type === 'poly' ? f.pts : Design.padOutline(f.geom, f.p.rot);
    inF = (x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
  }
  const { F, z, nx, ny, x0, y0, d } = R, hit = new Uint8Array(nx * ny);
  let n = 0;
  for (const q of F.order) {
    if (z[q] !== z[q]) continue;
    const to = F.to[q]; hit[q] = (to >= 0 && hit[to]) || inF(x0 + (q % nx) * d, y0 + Math.floor(q / nx) * d) ? 1 : 0; n += hit[q];
  }
  const out = { area: n * (d * R.k) ** 2, hit, nx, ny, x0, y0, d, img: null };
  catchC.memo.set(f.id, out);
  return out;
}
/** Rational Method Q = C·i·A for a drainage area (ft sites, his C hard / C other / i, C weighted by the site's hard share). */
function catchQ(areaSf) {
  if (dz.site?.units === 'm' || !(areaSf > 0)) return null;
  const r = sketch.runoff, m = planMetrics();
  if (![r.ci, r.cp, r.i].every(Number.isFinite)) return null;
  const f = (m.impPct || 0) / 100;
  return (r.ci * f + r.cp * (1 - f)) * r.i * areaSf / SQFT_PER_ACRE;
}
/** Storage one pond needs for the ground draining to it: the same HEC-22 Eq. 10.4 as the site's (Vs = 0.5·ti·(qi − qo), ti = 2·tc),
 *  qi = C·i·A of that ground (C weighted by the site's hard share), qo = his C before × i × A of the same ground. Only with his
 *  C before and tc, and no typed release (a release is for the whole site). */
function pondNeed(areaSf) {
  const r = sketch.runoff; if (!(areaSf > 0) || !(r.tc > 0) || !Number.isFinite(r.c0) || Number.isFinite(r.qo)) return null;
  const qi = catchQ(areaSf); if (qi == null) return null;
  return Math.max(0, 0.5 * (2 * r.tc * 60) * (qi - r.c0 * r.i * areaSf / SQFT_PER_ACRE));
}
/** A new pond takes the depth below ground of the last pond whose bottom was typed (the user's own figure). */
function dzPondDepth(f) {
  if (!f?.p.pond || !(dz.pondDepth > 0) || Number.isFinite(f.p.elev)) return;
  const c = centroidOf(Design.padOutline(f.geom, f.p.rot)), g0 = dz.design.existingAt(c[0], c[1]);
  if (Number.isFinite(g0)) dz.design.updateFeature(f.id, { p: { elev: Math.round((g0 - dz.pondDepth) * 100) / 100 } });
}
function pondNote() {
  const el = $('pond-vol'), f = dz.sel && dz.design?.feature(dz.sel), q = pondOf(f);
  if (!el) return;
  const u = dz.site.units, only = dz.design.features.filter(x => x.type === 'pad' && x.p.pond).length === 1, A = only && drainC.key === `${v3SiteId(dz.site)}|${dz.design.version}` ? drainC.area : q ? catchOf(f)?.area || 0 : 0;     // (one pond: the ground draining to it is all its own; more: each its own catchment)
  const need = q && u !== 'm' ? pondNeed(A) : null, site = q && u !== 'm' ? planMetrics().vNeed : null, qa = q && A > 0 ? catchQ(A) : null;
  el.textContent = !q ? '' : [
    `Storage ${u === 'm' ? `${fmt(q.V, 0)} m³` : `${fmt(q.V, 0)} cf · ${fmt(q.V / 27, 0)} cy`} · ${fmt(q.h, 2)} ${u} deep${q.typed ? '' : ' (to existing ground)'}`,
    A > 0 ? (u === 'm' ? `Drains ${fmt(A / 10000, 2)} ha · holds ${fmt(q.V / A * 1000, 0)} mm` : `Drains ${fmt(A / SQFT_PER_ACRE, 1)} ac${qa != null ? ` · Q in ${fmt(qa, 1)} cfs` : ''} · holds ${fmt(q.V / A * 12, 1)} in`) : '',
    [need != null ? `Its ground needs ${fmt(need, 0)} cf` : '', site != null ? `site needs ${fmt(site, 0)} cf in all` : ''].filter(Boolean).join(' · '),
  ].filter(Boolean).join('\n');
  el.classList.toggle('ok', need != null && q.V >= need); el.classList.toggle('bad', need != null && q.V < need);
}
/**
 * A swale running full, by Manning's equation — HEC-22, Urban Drainage Design, 4th ed. (FHWA-HIF-24-006, 2024) §6.1.4 Eq. 6.5:
 * Q = (Ku / n) · A · R^(2/3) · S^(1/2), Ku = 1.486 (ft) or 1.0 (m). The section is the swale's own parabola (top width T, depth y):
 * A = 2/3 · T · y, wetted perimeter = its arc length (computed), R = A / P. n is his; nothing shows without it.
 */
function swaleCapacity(p, si) {
  const T = p.width, y = p.depth, S = p.slope, n = p.n;
  if (!(T > 0 && y > 0 && S > 0 && n > 0)) return null;
  const a = 4 * y / (T * T), m = 200; let P = 0;               // z = a·x², x from −T/2 to T/2
  for (let i = 0; i < m; i++) { const x = (i + 0.5) / m * T / 2; P += Math.sqrt(1 + (2 * a * x) ** 2) * (T / 2 / m); }
  P *= 2; const A = 2 / 3 * T * y, R = A / P, Q = (si ? 1 : 1.486) / n * A * R ** (2 / 3) * Math.sqrt(S);
  return { Q, v: Q / A, A, P, R };
}
function swaleNote() {
  const el = $('swale-cap'), f = dz.sel && dz.design?.feature(dz.sel); if (!el || f?.type !== 'swale') return;
  const si = dz.site.units === 'm', c = swaleCapacity(f.p, si), A = catchOf(f)?.area, qa = A != null ? catchQ(A) : null, q = si ? null : qa ?? planMetrics().qPeak;
  const ac = A != null ? si ? `Drains ${fmt(A / 10000, 2)} ha` : `Drains ${fmt(A / SQFT_PER_ACRE, 2)} ac${qa != null ? ` · Q ${fmt(qa, 1)} cfs` : ''}` : '';
  el.textContent = [ac, c ? `Full ${fmt(c.Q, 1)} ${si ? 'm³/s' : 'cfs'} · ${fmt(c.v, 1)} ${si ? 'm/s' : 'ft/s'}${q != null && qa == null ? ` · site peak Q ${fmt(q, 1)} cfs` : ''}` : ''].filter(Boolean).join(' · ');
  el.classList.toggle('bad', !!(c && q != null && c.Q < q)); el.classList.toggle('ok', !!(c && q != null && c.Q >= q));
}
function dzPopClose() { dz.sel = null; dzApplyTool(); dzFeatureList(); dzPopBuild(); dzDraw(); }

function dzPopBuild() {
  const f = dz.sel && dz.design?.feature(dz.sel);
  dzPopId = f ? f.id : null;
  dzOpts?.classList.toggle('sel-hidden', !!f && dz.mode === 'design');      // the selected feature's own editor stands in for the tool's options
  if (!f || dz.mode !== 'design') { dzPop.hidden = true; return; }
  const u = dz.site.units;
  const num = (k, label) => `<label>${label}<input type="number" step="0.01" data-k="${k}" inputmode="decimal"></label>`;
  let body = '';
  const ratioSel = `<label>Side slope<select data-k="ratio"><option value="2">2:1</option><option value="3">3:1</option><option value="4">4:1</option></select></label>`;
  if (f.type === 'wall') {
    body = `<div class="pop-grid"><span></span><b>A start</b><b>B end</b>
      <span>TW</span><input type="number" step="0.01" data-k="tw0" inputmode="decimal"><input type="number" step="0.01" data-k="tw1" inputmode="decimal">
      <span>BW</span><input type="number" step="0.01" data-k="bw0" inputmode="decimal"><input type="number" step="0.01" data-k="bw1" inputmode="decimal"></div>
      <div class="pop-row">${num('thick', `Thick (${u})`)}${num('shelf', `Level behind`)}${num('front', `Level front`)}</div>
      <div class="pop-row">${ratioSel}<label>High side<button type="button" class="pop-btn" data-act="flip">⇄ Flip</button></label></div>`;
  } else if (f.type === 'pad') {
    body = `<div class="pop-row">${num('elev', `${f.p.pond ? 'Bottom' : 'Elevation'} (${u})`)}${ratioSel}</div>
      ${(f.geom.shape || 'rect') === 'rect' ? `<div class="pop-row">${num('pw', `Width (${u})`)}${num('pd', `Depth (${u})`)}</div>` : f.geom.shape === 'circle' ? `<div class="pop-row">${num('pdia', `Diameter (${u})`)}</div>` : ''}
      ${f.geom.shape === 'poly' ? '<label class="pop-check"><input type="checkbox" data-k="smooth"> Curved through the points</label>' : ''}
      <label class="pop-check" data-tip="pond"><input type="checkbox" data-k="pond"> Detention pond</label>
      ${f.p.pond ? `<div class="pop-row">${num('wse', `Water surface (${u})`)}</div><p class="pop-note" id="pond-vol"></p>` : ''}`;
  } else if (f.type === 'swale') {
    body = `<div class="pop-row">${num('za', `Flowline A (${u})`)}${num('zb', `Flowline B (${u})`)}</div>
      <div class="pop-row">${num('pct', 'Slope %')}${num('width', `Top width`)}${num('depth', `Depth`)}</div>
      <div class="pop-row">${ratioSel}<label data-tip="swale-n">n<input type="number" step="0.001" data-k="sn" inputmode="decimal" placeholder="yours"></label></div>
      ${f.geom.pts?.length > 2 ? '<label class="pop-check"><input type="checkbox" data-k="smooth"> Curved through the points</label>' : ''}
      <p class="pop-note" id="swale-cap" data-tip="swale-n"></p>`;
  } else {
    body = `<div class="pop-row"><label>Slope is<select data-k="mode"><option value="exact">Exactly</option><option value="max">At most ≤</option><option value="min">At least ≥</option></select></label>${num('pct', 'Slope %')}</div>
      <div class="pop-row">${num('za', `Start A (${u})`)}${num('zb', `End B (${u})`)}${num('width', `Width`)}</div>
      ${f.p.mode && f.p.mode !== 'exact' && f.out ? `<p class="pop-note">${f.p.mode === 'max' ? `Steepest ${(f.out.steep * 100).toFixed(2)}%` : `Flattest fall ${(f.out.flat * 100).toFixed(2)}%`} · end B follows the ground</p>` : ''}
      ${f.geom.pts?.length > 2 ? '<label class="pop-check"><input type="checkbox" data-k="smooth"> Curved through the points</label>' : ''}`;
  }
  dzPop.innerHTML = `<div class="pop-head" title="Drag to move · double-click to keep it beside the feature"><span><i class="pop-grip" aria-hidden="true">⠿</i>${f.p.pond ? "Pond" : FEATURE_NAMES[f.type]}</span><button type="button" class="pop-x" title="Close (Esc)">×</button></div>${body}
    <div class="pop-foot"><button type="button" class="pop-btn pop-del" data-act="del">Delete</button></div>`;
  dzPop.querySelector('.pop-x').addEventListener('click', dzPopClose);
  const head = dzPop.querySelector('.pop-head');
  head.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest('.pop-x')) return;
    e.preventDefault();
    const box = map.getContainer().getBoundingClientRect(), r = dzPop.getBoundingClientRect();
    const off = [e.clientX - r.left, e.clientY - r.top];
    dzPop.classList.add('dragging');
    const move = ev => { dzPopPin = { x: ev.clientX - box.left - off[0], y: ev.clientY - box.top - off[1] }; dzPopPlace(); };
    const up = () => { document.removeEventListener('mousemove', move, true); document.removeEventListener('mouseup', up, true); dzPop.classList.remove('dragging'); saveDzPopPin(); };
    document.addEventListener('mousemove', move, true);
    document.addEventListener('mouseup', up, true);
  });
  head.addEventListener('dblclick', e => { if (e.target.closest('.pop-x')) return; dzPopPin = null; saveDzPopPin(); dzPopPlace(); });
  dzPop.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => {
    const ff = dz.sel && dz.design.feature(dz.sel);
    if (!ff) return;
    if (b.dataset.act === 'del') { dz.design.removeFeature(ff.id); dz.sel = null; dzApplyTool(); dzAfterChange(); dzPopBuild(); return; }
    if (b.dataset.act === 'flip') {
      dz.design.checkpoint();
      const side = ff.p.side === 'right' ? 'left' : 'right';
      dz.params.wside = side;
      dz.design.updateFeature(ff.id, { p: { side } });
      dzAfterChange(); dzSyncUi();
    }
  }));
  dzPop.querySelectorAll('[data-k]').forEach(el => {
    if (el.type === 'checkbox') { el.addEventListener('change', () => dzPopInput(el.dataset.k, el.checked)); return; }
    el.addEventListener(el.tagName === 'SELECT' ? 'change' : 'input', () => dzPopInput(el.dataset.k, el.value));
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter') { e.preventDefault(); el.blur(); }
      else if (e.key === 'Escape') { el.blur(); dzPopClose(); }
      e.stopPropagation();
    });
    el.addEventListener('blur', () => { dz.popCheckpoint = false; });
  });
  dzPop.hidden = false;
  dzPopRefresh();
  dzPopPlace();
}

/** Put current values into the editor's inputs (except the one being typed in). */
function dzPopRefresh() {
  const f = dz.sel && dz.design?.feature(dz.sel);
  if (!f || dzPop.hidden) return;
  const o = f.out || {};
  const v = {};
  if (f.type === 'wall' && o.ends) Object.assign(v, { tw0: o.ends[0].tw, tw1: o.ends[2].tw, bw0: o.ends[0].bw, bw1: o.ends[2].bw, thick: f.p.thick, shelf: f.p.shelf, front: f.p.front ?? 5, ratio: f.p.ratio });
  if (f.type === 'pad') Object.assign(v, { elev: o.elev, ratio: f.p.ratio, smooth: !!f.geom.smooth, pond: !!f.p.pond, wse: pondOf(f)?.wse, pw: o.w, pd: o.h, pdia: f.geom.r != null ? f.geom.r * 2 * dz.site.toOut : null });
  pondNote(); swaleNote();
  if (f.type === 'slope' && o.zA != null) Object.assign(v, { za: o.zA, zb: o.zB, pct: f.p.slope * 100, width: f.p.width, smooth: !!f.geom.smooth, mode: f.p.mode || 'exact' });
  if (f.type === 'swale' && o.fA != null) Object.assign(v, { za: o.fA, zb: o.fB, pct: f.p.slope * 100, width: f.p.width, depth: f.p.depth, ratio: f.p.ratio, smooth: !!f.geom.smooth, sn: f.p.n });
  dzPop.querySelectorAll('[data-k]').forEach(el => {
    const val = v[el.dataset.k];
    if (el.type === 'checkbox') { el.checked = !!val; return; }
    if (el.dataset.k === 'mode') { el.value = val || 'exact'; return; }
    if (el.dataset.k === 'sn' && val == null && document.activeElement !== el) { el.value = ''; return; }
    if (document.activeElement === el || val == null || !Number.isFinite(+val)) return;
    el.value = el.tagName === 'SELECT' ? String(val) : (+val).toFixed(el.dataset.k === 'sn' ? 3 : 2);
  });
}

/** Keep the editor beside its feature as the map moves. */
function dzPopPlace() {
  const f = dz.sel && dz.design?.feature(dz.sel);
  if (!f || dzPop.hidden) return;
  const [sx, sy] = dzScr(...popAnchor(f));
  const host = dzPop.parentElement || map.getContainer(), W = host.clientWidth, H = host.clientHeight;
  const pw = dzPop.offsetWidth || 220, ph = dzPop.offsetHeight || 120;
  let x = sx + 24, y = sy - ph / 2;
  if (x + pw > W - 8) x = sx - pw - 24;
  if (dzPopPin) { x = dzPopPin.x; y = dzPopPin.y; }
  x = Math.max(8, Math.min(W - pw - 8, x)); y = Math.max(8, Math.min(H - ph - 8, y));
  dzPop.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
}

/** A value typed in the editor: change the feature (one undo step per field). */
function dzPopInput(k, raw) {
  const f = dz.sel && dz.design?.feature(dz.sel);
  if (!f) return;
  if (k === 'mode') {
    dz.design.checkpoint();
    dz.params.smode = raw;
    dz.design.updateFeature(f.id, { p: { mode: raw } });
    dzAfterChange(); dzSyncUi(); dzPopBuild();
    return;
  }
  if (k === 'pond') {
    dz.design.checkpoint();
    dz.design.updateFeature(f.id, { p: { pond: !!raw } });
    dzAfterChange(); dzPopBuild();
    return;
  }
  if (k === 'wse') {
    const v = raw === '' ? null : Number(raw);
    if (v !== null && !Number.isFinite(v)) return;
    if (!dz.popCheckpoint) { dz.design.checkpoint(); dz.popCheckpoint = true; }
    dz.design.updateFeature(f.id, { p: { wse: v } });
    pondNote(); optLater();
    return;
  }
  if (k === 'sn') {                                          // his Manning's n for a swale: only the capacity readout uses it
    const v = raw === '' ? null : Number(raw);
    if (v !== null && !(v > 0)) return;
    if (!dz.popCheckpoint) { dz.design.checkpoint(); dz.popCheckpoint = true; }
    if (v == null) delete f.p.n; else f.p.n = v;
    swaleNote(); optLater();
    return;
  }
  if (k === 'smooth') {
    dz.design.checkpoint();
    if (f.type === 'pad') dz.params.psmooth = !!raw; else dz.params.path = raw ? 'curve' : 'poly';
    dz.design.updateFeature(f.id, { geom: { smooth: !!raw } });
    dzAfterChange(); dzSyncUi();
    return;
  }
  const val = Number(raw);
  if (raw === '' || !Number.isFinite(val)) return;
  if (!dz.popCheckpoint) { dz.design.checkpoint(); dz.popCheckpoint = true; }
  const o = f.out || {};
  let patch = null;
  if (f.type === 'wall') {
    if (k === 'thick') patch = { thick: Math.max(0.1, val) };
    else if (k === 'shelf' || k === 'front') { patch = { [k]: Math.max(0, val) }; dz.params[k] = patch[k]; }
    else if (k === 'ratio') { patch = { ratio: val }; dz.params.ratio = val; }
    else {
      // Any end value switches the wall to set elevations, keeping the others where they stand now.
      const en = o.ends || [{}, {}, {}];
      const keep = (pv, cur) => (Number.isFinite(pv) && f.p.elevMode === 'set' ? pv : cur);
      const cur = { tw0: keep(f.p.tw0, en[0].tw), tw1: keep(f.p.tw1, en[2].tw), bw0: keep(f.p.bw0, en[0].bw), bw1: keep(f.p.bw1, en[2].bw) };
      for (const kk in cur) cur[kk] = Math.round(cur[kk] * 100) / 100;
      cur[k] = val;
      patch = { elevMode: 'set', ...cur };
      dz.params.welev = 'set';
      dz.wallElev = { ...cur };
    }
  } else if (f.type === 'pad') {
    if (k === 'pw' || k === 'pd' || k === 'pdia') {
      // Exact size: keep the first corner (or the centre of a circle) and the turn; move the far corner.
      if (!(val > 0)) return;
      const n = val / dz.site.toOut;
      let geom;
      if (k === 'pdia') geom = { r: n / 2 };
      else {
        const r = (f.p.rot || 0) * Math.PI / 180, ex = [Math.cos(r), -Math.sin(r)], ey = [Math.sin(r), Math.cos(r)], a = f.geom.a, b = f.geom.b;
        let ub = (b[0] - a[0]) * ex[0] + (b[1] - a[1]) * ex[1], vb = (b[0] - a[0]) * ey[0] + (b[1] - a[1]) * ey[1];
        if (k === 'pw') ub = (ub < 0 ? -1 : 1) * n; else vb = (vb < 0 ? -1 : 1) * n;
        geom = { b: [a[0] + ub * ex[0] + vb * ey[0], a[1] + ub * ex[1] + vb * ey[1]] };
      }
      dz.design.updateFeature(f.id, { geom });
      dzAfterChange();
      return;
    }
    if (k === 'elev' && f.p.pond) {          // a pond remembers its depth below ground for the next pond (not the pad elevation)
      const c = centroidOf(Design.padOutline(f.geom, f.p.rot)), g0 = dz.design.existingAt(c[0], c[1]);
      if (Number.isFinite(g0) && Number.isFinite(val) && g0 - val > 0) dz.pondDepth = g0 - val;
      patch = { elev: val };
    } else if (k === 'elev') { patch = { elev: val }; dz.padElev = val; } else { patch = { ratio: val }; dz.params.ratio = val; }
  } else if (f.type === 'swale') {
    const len = o.len || 1, fa = Number.isFinite(f.p.startElev) ? f.p.startElev : o.fA;
    if (k === 'za') patch = { startElev: val };
    else if (k === 'zb') patch = { startElev: fa, slope: (fa - val) / len };
    else if (k === 'pct') patch = { startElev: fa, slope: val / 100 };
    else if (k === 'width') patch = { width: Math.max(1, val) };
    else if (k === 'depth') patch = { depth: Math.max(0.1, val) };
    else if (k === 'ratio') patch = { ratio: val };
    if (patch.slope != null) dz.params.sslope = +(patch.slope * 100).toFixed(3);
    if (patch.startElev != null) dz.swaleStart = patch.startElev;
    if (patch.width != null) dz.params.swidth = patch.width;
    if (patch.depth != null) dz.params.sdepth = patch.depth;
    if (patch.ratio != null) dz.params.ratio = patch.ratio;
  } else {
    const len = o.len || 1, za = Number.isFinite(f.p.startElev) ? f.p.startElev : o.zA;
    if (k === 'za') patch = { startElev: val };
    else if (k === 'zb') { patch = { startElev: za, slope: (za - val) / len, mode: 'exact' }; dz.params.smode = 'exact'; }
    else if (k === 'pct') patch = { startElev: za, slope: val / 100 };
    else patch = { width: Math.max(1, val) };
    if (patch.slope != null) dz.params.slope = +(patch.slope * 100).toFixed(3);
    if (patch.startElev != null) dz.slopeStart = patch.startElev;
    if (patch.width != null) dz.params.width = patch.width;
  }
  dz.design.updateFeature(f.id, { p: patch });
  dzAfterChange();
  dzSyncUi();
}

/** Colour scale for cut / fill: full colour at ±scale (output units). */
function dzScale() { return Math.max(dz.site?.units === 'm' ? 1.5 : 5, (dz.params.amount || 0)); }

function dzUpdateRaster(full) {
  const des = dz.design, g = dz.site.grid;
  if (!dz.raster || dz.raster.width !== g.nx || dz.raster.height !== g.ny) {
    dz.raster = document.createElement('canvas');
    dz.raster.width = g.nx; dz.raster.height = g.ny;
    full = true;
  }
  const box = full ? { i0: 0, j0: 0, i1: g.nx - 1, j1: g.ny - 1 } : des.dirty;
  des.dirty = null;
  if (!box) return;
  const ctx = dz.raster.getContext('2d');
  const w = box.i1 - box.i0 + 1, h = box.j1 - box.j0 + 1;
  const img = ctx.createImageData(w, h);
  const sc = dzScale(), D = des.delta;
  for (let j = box.j0; j <= box.j1; j++) {
    const row = box.j1 - j; // image rows count down from the north edge of the box
    for (let i = box.i0; i <= box.i1; i++) {
      const d = D[j * g.nx + i], o = (row * w + (i - box.i0)) * 4;
      if (!d || Math.abs(d) < 0.01) { img.data[o + 3] = 0; continue; }
      const t = Math.min(1, Math.abs(d) / sc);
      if (d < 0) { img.data[o] = 239; img.data[o + 1] = 68; img.data[o + 2] = 68; } else { img.data[o] = 34; img.data[o + 1] = 197; img.data[o + 2] = 94; }
      img.data[o + 3] = Math.round(70 + 185 * t);
    }
  }
  ctx.putImageData(img, box.i0, g.ny - 1 - box.j1);
}

function dzLevels(grid) {
  const st = gridStats(grid);
  return Number.isFinite(st.min) ? contourLevels(st.min, st.max, dz.site.interval) : [];
}

/** Recompute what changed and redraw; contours (and feature re-application) at most every ~120 ms mid-gesture. */
function dzRefresh(force = false) {
  if (dz.raf) return;
  dz.raf = requestAnimationFrame(() => {
    dz.raf = 0;
    if (!dz.design) { dzDraw(); return; }
    const busy = dz.stroking || !!dz.edit;
    const now = performance.now();
    // Mid-gesture the surface and contours catch up every frame when that's quick, else as often as they keep up.
    const due = force || !busy || now - dz.lastContour > 2 * (dz.contourCost || 0);
    if (dz.design.stale && due) dz.design.rebuild();
    dzUpdateRaster(false);
    if (dz.contourVer !== dz.design.version && due) {
      const t0 = performance.now();
      dzContoursUpdate(dz.contourVer === -1);
      dz.contourVer = dz.design.version;
      dz.lastContour = performance.now();
      dz.contourCost = dz.lastContour - t0;
    }
    dzDraw();
    if (busy || dz.contourVer !== dz.design.version || dz.design.stale) dzRefresh();
  });
}

// ----- Design lifecycle -----
async function dzEnsure() {
  const site = state.result;
  $('dz-empty').hidden = !!site;
  $('dz-body').hidden = !site;
  if (!site) { dz.design = null; dz.site = null; dz.sel = null; return; }
  if (dz.site === site && dz.design) return;
  dz.site = site;
  dz.sel = null;
  dz.design = new Design(site.grid);
  dzTilesInit(site);
  dz.contourVer = dz.design.version;
  dz.raster = null;
  try {
    const key = designKey(site.grid, site.zone.code);
    const saved = await idb.get(key);
    let ok = saved && dz.site === site && dz.design.load(saved);
    // A project's design saved on a slightly different grid (boundary or settings changed): fit it to this one.
    const pend = PROJ?.pending;
    if (!ok && pend && dz.site === site && pend.key !== key) {
      const og = parseDesignKey(pend.key);
      if (og && og.zone === site.zone.code && dz.design.loadResampled(pend.design, og)) ok = true;
    }
    if (pend) PROJ.pending = null;
    if (ok) { dz.contourVer = -1; setStatus('Restored your saved design for this site.'); }
  } catch { /* ignore */ }
  try { syncAuto(true); } catch { /* (before the sketch is set up) */ }
  dzUpdateRaster(true);
  dzSyncUi();
  dzAfterChange(false);
}

let dzSaveTimer = 0;
function dzSave() {
  clearTimeout(dzSaveTimer);
  dzSaveTimer = setTimeout(() => {
    const des = dz.design, site = dz.site;
    if (!des || !site) return;
    idb.set(designKey(site.grid, site.zone.code), des.edited ? des.serialize() : undefined).catch(() => {});
    projTouch();
  }, 600);
}

/** After any edit: earthwork, feature list, autosave, redraw. */
function dzAfterChange(save = true) {
  if (!dz.design) return;
  v3Dirty();
  dgMapStyle();
  if (sunS?.on) sunLater();
  if (windS?.on) windKick();
  try { sketch.redraw(); } catch { /* (before the sketch is set up) */ }
  if (dz.sel && !dz.design.feature(dz.sel)) dz.sel = null;
  setTimeout(dzPopRefresh, 0);
  dzEarthwork();
  dzFeatureList();
  if (save) dzSave();
  dzUpdateRaster(true);
  dzRefresh(true);
  revitSiteChanged();
}

// ----- Trees the site design removes: by hand (Trees tool) and wherever the grade changes under them -----
let treeRm = null;
/** { set: removed tree keys, auto: keys over changed grades } for the current design (cached), or null. */
function treesRemovedInfo() {
  const site = state.result, des = dz.design;
  if (!site || dz.site !== site || !des) return null;
  const trees = site.context?.trees || [], mode = dz.params.treeAuto || 'half';
  const key = `${des.version}|${des.treeVer || 0}|${mode}|${trees.length}|${des.features.length}|${sketch.version}`;
  if (treeRm?.key === key && treeRm.site === site && treeRm.des === des) return treeRm;
  const auto = new Set(), pave = new Set(), set = new Set(), g = site.grid, D = des.delta, thr = site.units === 'm' ? 0.03 : 0.1;
  if (mode !== 'off' && des.changed) for (const t of trees) {
    // Grade change (≥ 0.1 ft) within the tree's root zone: half the crown by default (setting).
    const rad = Math.max(g.s * 0.75, mode === 'trunk' ? 0 : t.r * (mode === 'crown' ? 1 : 0.5));
    const i0 = Math.max(0, Math.ceil((t.x - rad - g.x0) / g.s)), i1 = Math.min(g.nx - 1, Math.floor((t.x + rad - g.x0) / g.s));
    const j0 = Math.max(0, Math.ceil((t.y - rad - g.y0) / g.s)), j1 = Math.min(g.ny - 1, Math.floor((t.y + rad - g.y0) / g.s));
    let hit = false;
    for (let j = j0; j <= j1 && !hit; j++) for (let i = i0; i <= i1; i++) {
      const dx = g.x0 + i * g.s - t.x, dy = g.y0 + j * g.s - t.y;
      if (dx * dx + dy * dy <= rad * rad && Math.abs(D[j * g.nx + i]) >= thr) { hit = true; break; }
    }
    if (hit) auto.add(treeKey(t));
  }
  // Parking paving (lots, aisles, curb returns) takes the trees it reaches — not ones standing in islands or beds.
  if (mode !== 'off') {
    const { paved, keep } = sketch.pavedAreas(), bb = P => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of P) { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); } return [a, b, c, d]; };
    const PB = paved.filter(P => P?.length > 2).map(P => ({ P, b: bb(P) }));
    const segD = (x, y, P) => { let m = Infinity; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[j], [bx, by] = P[i], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)); m = Math.min(m, Math.hypot(ax + t * dx - x, ay + t * dy - y)); } return m; };
    if (PB.length) for (const t of trees) {
      const k = treeKey(t); if (auto.has(k)) continue;
      if (keep.some(P => P?.length > 2 && inRingXY(P, t.x, t.y))) continue;
      const rad = mode === 'trunk' ? 0 : t.r * (mode === 'crown' ? 1 : 0.5);
      if (PB.some(({ P, b }) => t.x >= b[0] - rad && t.x <= b[2] + rad && t.y >= b[1] - rad && t.y <= b[3] + rad && (inRingXY(P, t.x, t.y) || (rad > 0 && segD(t.x, t.y, P) <= rad)))) { auto.add(k); pave.add(k); }
    }
  }
  const prot = sketch.protKeys();
  for (const k of auto) if (!des.treesKeep.has(k) && !prot.has(k)) set.add(k);
  for (const k of des.treesOut) if (!prot.has(k)) set.add(k);
  treeRm = { key, site, des, set, auto, pave };
  return treeRm;
}
function treesRemoved() { return treesRemovedInfo()?.set || TREE_EMPTY; }
// ----- Protected trees: never removed by grading or paving; anything the plan builds inside the drip line turns them red -----
let treeProt = null;
/** { list: [{ x, y, r, k, hit, why }], n, reached, site, kept } for the trees on the site, or null. */
function treeProtInfo() {
  const site = state.result; if (!site) return null;
  const trees = site.context?.trees || [], des = dz.site === site ? dz.design : null;
  const key = `${sketch.version}|${des?.version}|${des?.treeVer || 0}|${trees.length}|${dz.params.treeAuto}`;
  if (treeProt?.key === key && treeProt.site === site) return treeProt;
  const prot = sketch.protKeys(), list = [], g = site.grid, D = des?.changed ? des.delta : null, thr = site.units === 'm' ? 0.03 : 0.1;
  if (prot.size) for (const t of trees) {
    const k = treeKey(t); if (!prot.has(k)) continue;
    const why = sketch.treeHits(t.x, t.y, t.r).map(h => h.label);
    if (D) {
      const rad = Math.max(g.s * 0.75, t.r);
      const i0 = Math.max(0, Math.ceil((t.x - rad - g.x0) / g.s)), i1 = Math.min(g.nx - 1, Math.floor((t.x + rad - g.x0) / g.s));
      const j0 = Math.max(0, Math.ceil((t.y - rad - g.y0) / g.s)), j1 = Math.min(g.ny - 1, Math.floor((t.y + rad - g.y0) / g.s));
      let hit = false;
      for (let j = j0; j <= j1 && !hit; j++) for (let i = i0; i <= i1; i++) { const dx = g.x0 + i * g.s - t.x, dy = g.y0 + j * g.s - t.y; if (dx * dx + dy * dy <= rad * rad && Math.abs(D[j * g.nx + i]) >= thr) { hit = true; break; } }
      if (hit) why.push('grade change');
    }
    list.push({ x: t.x, y: t.y, r: t.r, k, hit: why.length > 0, why: [...new Set(why)] });
  }
  const onSite = trees.filter(t => siteInside(site, t.x, t.y)), rm = des ? treesRemoved() : TREE_EMPTY;
  treeProt = { key, site, list, n: list.length, reached: list.filter(z => z.hit).length, site_n: onSite.length, kept: onSite.filter(t => !rm.has(treeKey(t))).length };
  return treeProt;
}
/** The design is what's on screen: Site design / Sketch / Diagram in plan, the proposed ground in 3D. */
function treesDesignShown() { return curView() === '3d' ? v3Surf() === 'prop' : dz.mode !== 'existing'; }
function treesRmKey() { try { return treesDesignShown() ? `${treesRemoved().size}:${treeRm?.key || ''}:${[...bldgsRemoved()].join(';')}` : '-'; } catch { return '-'; } }
function dzTreeAt([x, y]) {
  const minR = 3 / (dz.site.toOut || 1);
  let best = null;
  for (const t of dz.site.context?.trees || []) {
    const R = Math.max(t.r, minR), q = Math.hypot(t.x - x, t.y - y) / R;
    if (q < 1 && (!best || q < best.q)) best = { t, q };
  }
  return best?.t || null;
}
function dzTreeSet(k, remove) {
  const des = dz.design, auto = treesRemovedInfo()?.auto.has(k);
  if (remove) { des.treesKeep.delete(k); if (!auto) des.treesOut.add(k); }
  else { des.treesOut.delete(k); if (auto) des.treesKeep.add(k); }
  des.treeVer = (des.treeVer || 0) + 1;
}
// Existing buildings (of the layers shown) the design removes.
function bldgsRemoved() { const des = dz.design; return des && dz.site === state.result ? des.bldgOut : TREE_EMPTY; }
function shownBuildings(site) {
  const out = [];
  for (const src of BUILDING_SOURCES) if (visibility[src.key]) for (const b of (src.key === 'buildings' ? site.context?.buildings : site.context?.[src.key]) || []) if (b.ring?.length > 2) out.push(b);
  return out;
}
function dzBldgAt([x, y]) { for (const b of shownBuildings(dz.site)) if (inRingXY(b.ring, x, y)) return b; return null; }
/** The tree or building (by the tool) under the cursor in plan → [key] or []. */
function dzDemoKeysAt(xy, kind) {
  if (!xy || !dz.site) return [];
  if (kind === 'bldgs') { const b = dzBldgAt(xy); return b ? [bldgKey(b)] : []; }
  const t = dzTreeAt(xy); return t ? [treeKey(t)] : [];
}
function dzTreeDown(ev) {
  const kind = dz.tool;
  if (kind === 'trees' && !dz.site.context?.trees?.length) { setStatus('No trees on this site yet — turn on Trees (lidar) in Site and survey the site again.', true); return; }
  if (kind === 'bldgs' && !shownBuildings(dz.site).length) { setStatus('No buildings shown — turn on a building layer on the map first.', true); return; }
  // Click toggles the item under the cursor; dragging carries on the same way over each item it passes (Shift: bring back).
  const k0 = (dzIn3d() ? dzDemoKeys3d(ev, kind) : dzDemoKeysAt(ev.xy, kind))[0], gone = kind === 'bldgs' ? bldgsRemoved() : treesRemoved();
  // Alt: protect (or release) the trees clicked or dragged over — one undo step, on the plan's own history.
  if (kind === 'trees' && (ev.alt || $('dz-tree-prot')?.checked)) { dz.tstroke = { kind, prot: true, on: !(k0 && sketch.protKeys().has(k0)), keys: new Set(), n: 0 }; dzTreeMove(ev); return; }
  if (kind === 'trees' && k0 && sketch.protKeys().has(k0) && !ev.shift) { setStatus('Protected tree (Alt+click releases it).'); return; }
  dz.design.checkpoint();
  dz.tstroke = { kind, remove: ev.shift ? false : k0 ? !gone.has(k0) : true, n: 0 };
  dzTreeMove(ev);
}
/** Brush hover: highlight what the brush would remove (or bring back, with Shift); while dragging, do it. */
/** 3D: the tree or building you see under the cursor (one ray) → [key] or []. */
function dzDemoKeys3d(ev, kind) {
  const h = v3.pickPaint(ev.cp.x, ev.cp.y, true);
  if (kind === 'trees' && h?.kind === 'tree' && !h.tree.sketch) return [treeKey(h.tree)];
  if (kind === 'bldgs' && h?.kind === 'bldg') return [h.key];
  return [];
}
function dzTreeMove(ev) {
  const st = dz.tstroke, kind = st?.kind || dz.tool, in3 = dzIn3d(), keys = in3 ? dzDemoKeys3d(ev, kind) : dzDemoKeysAt(ev.xy, kind);
  const gone = kind === 'bldgs' ? bldgsRemoved() : treesRemoved(), restore = st ? !st.remove : !!ev.shift || (!!keys[0] && gone.has(keys[0]));
  dz.cp3 = in3 ? { x: ev.cp.x, y: ev.cp.y } : null;
  dz.demoHover = { kind, keys: new Set(keys), restore };
  if (st?.prot) {
    // Protecting: every tree whose crown comes within ~5 px of the cursor's path, so one sweep along a row takes the row.
    for (const k of keys) st.keys.add(k);
    if (ev.xy && !in3) {
      const tol = 5 / (dzAffine(state.result).scale || 1), a = st.last || ev.xy, b = ev.xy, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1;
      for (const t of dz.site.context?.trees || []) { const u = Math.max(0, Math.min(1, ((t.x - a[0]) * dx + (t.y - a[1]) * dy) / L2)); if (Math.hypot(a[0] + u * dx - t.x, a[1] + u * dy - t.y) < t.r + tol) st.keys.add(treeKey(t)); }
      st.last = b;
    }
    dz.demoHover = { kind, keys: new Set(st.keys), restore: true };
    dzDraw(); return;
  }
  if (st) {
    for (const k of keys) {
      if (kind === 'bldgs') {
        const des = dz.design;
        if (des.bldgOut.has(k) === st.remove) continue;
        if (st.remove) des.bldgOut.add(k); else des.bldgOut.delete(k);
        des.treeVer = (des.treeVer || 0) + 1;
      } else {
        if (treesRemoved().has(k) === st.remove) continue;
        dzTreeSet(k, st.remove);
      }
      st.n++;
    }
    if (st.n) dgMapStyle();
  }
  dzDraw();
}
function dzTreeUp() {
  const st = dz.tstroke; dz.tstroke = null;
  if (st?.prot) {
    const n = sketch.toggleProt([...st.keys], st.on); if (!n) return;
    treeRm = null; dgMapStyle(); dzTilesTrees(); dzDraw(); dzTreeSummary();
    const P = treeProtInfo(); setStatus(`${n} tree${n === 1 ? '' : 's'} ${st.on ? 'protected' : 'released'}${st.on && (P?.n || 0) === n ? '' : ` · ${P?.n || 0} protected in all`}${P?.reached ? `, ${P.reached} reached` : ''}.`);
    return;
  }
  if (!st.n) { dz.design.undo.pop(); return; }
  dzAfterChange();
  const what = st.kind === 'bldgs' ? 'building' : 'tree', all = st.kind === 'bldgs' ? bldgsRemoved().size : treesRemoved().size;
  setStatus(`${st.n} ${what}${st.n === 1 ? '' : 's'} ${st.remove ? 'removed' : 'kept'}. ${all} removed in all — Undo (Ctrl+Z) brings ${st.n === 1 ? 'it' : 'them'} back.`);
}
function dzTreeSummary() {
  const el = $('dz-tree-n'); if (!el) return;
  const info = treesRemovedInfo(), tot = dz.site?.context?.trees?.length || 0;
  if (!tot) el.textContent = 'No lidar trees on this site (Site › Trees).';
  else {
  const n = info?.set.size || 0, pv = info ? [...info.set].filter(k => info.pave.has(k)).length : 0, a = info ? [...info.set].filter(k => info.auto.has(k)).length - pv : 0, kept = dz.design?.treesKeep.size || 0;
  const why = [a ? `${a} where the grade changes` : '', pv ? `${pv} under parking paving` : ''].filter(Boolean).join(', ');
  el.textContent = `${n} of ${tot} trees removed${why ? ` — ${why}` : ''}${kept ? `; ${kept} kept by hand` : ''}.`;
  }
  const eb = $('dz-bldg-n'); if (eb && dz.site) { const nb = shownBuildings(dz.site).filter(b => bldgsRemoved().has(bldgKey(b))).length; eb.textContent = `${nb} of ${shownBuildings(dz.site).length} buildings removed (layers shown on the map).`; }
}
/** Roads and lots graded to a slope limit, and building pads: the Sketch's own list, applied on top of the site design. */
function syncAuto(quiet = false) {
  const site = state.result, des = dz.design;
  if (!site || dz.site !== site || !des) return;
  if (!des.setAuto(sketch.autoGrades(), site.toOut || 1)) return;
  dzChg.at = -1e9;
  if (!quiet) { dzUpdateRaster(true); dzAfterChange(false); }
}
/** Graded sidewalks (Sketch) are Slopes in the site design, kept in step with their walks. */
function syncWalkGrades() {
  const site = state.result, des = dz.design;
  if (!site || dz.site !== site || !des) return;
  const walks = new Map((sketch.model.walks || []).filter(w => w.grade && w.pts?.length >= 2).map(w => [w.id, w]));
  let n = 0;
  for (const f of des.features.slice()) if (f.p?.walkId && !walks.has(f.p.walkId)) { des.removeFeature(f.id); n++; }
  const k = site.toOut || 1, nPerFt = zoneUnitsPerMeter(site.zone) * 0.3048;
  for (const [id, w] of walks) {
    const geom = { pts: w.pts.map(p => p.slice()), smooth: false };
    const p = { slope: (w.grade.slope ?? 2) / 100, mode: w.grade.mode || 'exact', startElev: null, width: Math.round((w.w || 5) * nPerFt * k * 100) / 100, soft: 0.6, k, walkId: id };
    const f = des.features.find(q => q.p?.walkId === id);
    if (!f) { des.addFeature('slope', geom, p); n++; }
    else if (JSON.stringify(f.geom.pts) !== JSON.stringify(geom.pts) || ['slope', 'mode', 'width'].some(q => f.p[q] !== p[q])) { des.checkpoint(); des.updateFeature(f.id, { geom, p }); n++; }
  }
  if (n) { dzUpdateRaster(true); dzAfterChange(); }
}
function dzTreeChanged() { treeRm = null; dgMapStyle(); dzTreeSummary(); v3Dirty(); if (sunS?.on) sunLater(); if (windS?.on) windKick(); dzDraw(); dzSave(); }

function dzEarthwork() {
  const des = dz.design, site = dz.site;
  if (!des || !site) return;
  const u = site.units;
  const cell = (site.grid.s * site.toOut) ** 2;
  const ew = des.earthwork(cell);
  const vol = v => u === 'm' ? `${fmt(v, 0)} m³` : `${fmt(v / 27, 0)} yd³`;
  $('ew-cut').textContent = vol(ew.cut);
  $('ew-fill').textContent = vol(ew.fill);
  const net = ew.fill - ew.cut;
  $('ew-net').textContent = (net > 0 ? '+' : net < 0 ? '−' : '') + vol(Math.abs(net));
  $('ew-more').textContent = des.changed
    ? `${net > 0 ? `Import ${vol(net)} needed` : net < 0 ? `Export ${vol(-net)} needed` : 'Balanced'}. Deepest cut ${fmt(ew.maxCut, 1)} ${u}, highest fill ${fmt(ew.maxFill, 1)} ${u}, over ${u === 'm' ? `${fmt(ew.area, 0)} m²` : `${fmt(ew.area / SQFT_PER_ACRE, 2)} ac`}.`
    : 'No changes yet';
  optLater();
  $('sum-earth').textContent = des.changed ? `C ${vol(ew.cut)} · F ${vol(ew.fill)}` : 'no changes';
  $('dz-undo').disabled = !des.undo.length;
  $('dz-redo').disabled = !des.redo.length;
  $('dz-reset').disabled = !des.edited;
  dzTreeSummary();
}

function featSummary(f) {
  const u = dz.site.units, o = f.out;
  if (f.type === 'pad') {
    if (!o) return 'outside the site';
    const sh = f.geom.shape === 'circle' ? `⌀${fmt(f.geom.r * 2 * dz.site.toOut, 0)} ${u}` : f.geom.shape === 'poly' ? `${f.geom.smooth ? 'curved' : `${f.geom.pts.length}-sided`}, ${u === 'm' ? fmt(o.area, 0) + ' m²' : fmt(o.area, 0) + ' sf'}` : `${fmt(o.w, 0)} × ${fmt(o.h, 0)} ${u}`;
    return `${sh} at ${o.elev.toFixed(2)}${Number.isFinite(f.p.elev) ? '' : ' (ground)'} · ${f.p.ratio}:1`;
  }
  if (f.type === 'wall') {
    if (!o) return 'outside the site';
    const e = o.ends, r = k => Math.abs(e[0][k] - e[2][k]) > 0.05 ? `${e[0][k].toFixed(1)}–${e[2][k].toFixed(1)}` : e[1][k].toFixed(1);
    return f.p.elevMode === 'set' ? `TW ${r('tw')} / BW ${r('bw')} · ${fmt(o.len, 0)} ${u}` : `${f.p.height} ${u} ${f.p.mode === 'cut' ? 'cut' : 'fill'} · ${fmt(o.len, 0)} ${u} · TW ${r('tw')}`;
  }
  const pct = `${f.type === 'slope' ? SMODE_SIGN[f.p.mode || 'exact'] : ''}${(f.p.slope * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
  const shape = f.geom.pts ? (f.geom.smooth ? 'curved, ' : `${f.geom.pts.length} pts, `) : '';
  if (f.type === 'swale') return o ? `${pct} · ${shape}${fmt(o.len, 0)} ${u} · ${f.p.width}×${f.p.depth} ${u} · FL ${o.fA.toFixed(1)} → ${o.fB.toFixed(1)}` : 'outside the site';
  return o ? `${pct} · ${shape}${fmt(o.len, 0)} ${u} · ${o.zA.toFixed(1)} → ${o.zB.toFixed(1)}` : 'outside the site';
}

function dzFeatureList() {
  const ul = $('feat-list'), des = dz.design;
  const counts = {};
  ul.innerHTML = des.features.map(f => {
    counts[f.type] = (counts[f.type] || 0) + 1;
    return `<li class="feat${f.id === dz.sel ? ' sel' : ''}" data-id="${f.id}">
      <button type="button" class="feat-main"><span class="feat-dot ${f.type}"></span><b>${f.p.pond ? "Pond" : FEATURE_NAMES[f.type]} ${counts[f.type]}</b><span>${escapeHtml(featSummary(f))}</span></button>
      <button type="button" class="feat-del" title="Remove" aria-label="Remove">×</button></li>`;
  }).join('') || '<li class="feat-empty">None yet</li>';
  $('sum-feat').textContent = des.features.length ? `${des.features.length} feature${des.features.length === 1 ? '' : 's'}` : 'none';
  ul.querySelectorAll('.feat').forEach(li => {
    const id = Number(li.dataset.id);
    li.querySelector('.feat-main').addEventListener('click', () => dzSelect(id, true));
    li.querySelector('.feat-del').addEventListener('click', () => { if (des.removeFeature(id)) { if (dz.sel === id) dz.sel = null; dzAfterChange(); } });
  });
}

/** Select a feature: switch to its tool and show its numbers in the fields (edits then apply to it). */
function dzSelect(id, fromList = false) {
  dz.sel = id;
  dz.fieldCheckpoint = false;
  const f = id && dz.design.feature(id);
  if (f) {
    dz.tool = f.type; dz.pondTool = f.type === 'pad' && !!f.p.pond;
    if (f.type === 'pad') { dz.padElev = Number.isFinite(f.p.elev) ? f.p.elev : null; Object.assign(dz.params, { ratio: f.p.ratio, pshape: f.geom.shape || 'rect', psmooth: !!f.geom.smooth }); }
    if (f.type === 'wall') {
      Object.assign(dz.params, { wheight: f.p.height, wthick: f.p.thick, shelf: f.p.shelf, front: f.p.front ?? 5, wside: f.p.side, wmode: f.p.mode, ratio: f.p.ratio, welev: f.p.elevMode || 'ground' });
      const fin = v => (Number.isFinite(v) ? v : null);
      dz.wallElev = { tw0: fin(f.p.tw0), tw1: fin(f.p.tw1), bw0: fin(f.p.bw0), bw1: fin(f.p.bw1) };
    }
    if (f.type === 'slope') { Object.assign(dz.params, { slope: +(f.p.slope * 100).toFixed(3), width: f.p.width, smode: f.p.mode || 'exact' }); dz.slopeStart = Number.isFinite(f.p.startElev) ? f.p.startElev : null; }
    if (f.type === 'swale') { Object.assign(dz.params, { sslope: +(f.p.slope * 100).toFixed(3), swidth: f.p.width, sdepth: f.p.depth, ratio: f.p.ratio }); dz.swaleStart = Number.isFinite(f.p.startElev) ? f.p.startElev : null; }
    if (PATHS.includes(f.type)) dz.params.path = !f.geom.pts ? 'line' : f.geom.smooth ? 'curve' : 'poly';
    if (fromList) {
      const [lon, lat] = projector(dz.site.zone).inv(featHandles(f)[0]);
      if (!map.getBounds().contains([lat, lon])) map.panTo([lat, lon]);
    }
  }
  dzSyncUi(); dzApplyTool(); dzFeatureList(); dzDraw();
}

// ----- Mode switching -----
// Sketch and Planning are two toolsets over the same drawing: inside the app both are mode 'sketch', and dz.plan says
// which of the two tabs is showing (or was last, while another tab is open).
const skTab = () => (dz.plan ? 'planning' : 'sketch');
/** The Sketch / Planning tab: its name on the tabs and the panel, and its toolbar. */
function tabShow(tab) {
  document.body.dataset.mode = tab;
  document.querySelectorAll('.mode').forEach(b => { const on = b.dataset.mode === tab; b.classList.toggle('active', on); b.setAttribute('aria-selected', String(on)); });
  const st = $('step-sketch'); st.dataset.art = skTab();
  st.querySelector('summary').dataset.tip = skTab(); st.querySelector('.st-title').textContent = dz.plan ? 'Planning' : 'Sketch';
  if (sketch.plan !== !!dz.plan) sketch.setLayout(mtTabs[skTab()], !!dz.plan);
}
function setMode(tab) {
  if (pick.active) stopPick();
  const mode = tab === 'planning' ? 'sketch' : tab;
  if (mode === 'sketch') dz.plan = tab === 'planning';
  if (mode === 'sketch' && dz.mode === 'sketch') { projTouch(); tabShow(tab); return; }     // same drawing, other tools: the view stays as it is
  dz.mode = mode;
  if (mode !== 'diagram') presStop();                            // the highlighted zone tools live in Diagram
  if (pres) presUi();
  projTouch();
  $('panel').classList.toggle('mode-design', mode === 'design');
  $('panel').classList.toggle('mode-sketch', mode === 'sketch');
  $('panel').classList.toggle('mode-diagram', mode === 'diagram');
  tabShow(tab);
  const diagramOn = mode === 'diagram';
  const sketchOn = mode === 'sketch' || diagramOn;
  map.getContainer().classList.toggle('diagram-view', diagramOn);
  dgFade();
  dgMapStyle();
  try { dzTreeSummary(); } catch { /* (before the design is set up) */ }
  map.getContainer().classList.toggle('sketch-mode', sketchOn);
  const design = mode === 'design';
  if (design && !$('preview').hidden) document.querySelector('.tab[data-view="map"]').click();
  document.querySelector('.tab[data-view="preview"]').hidden = design;
  if (!design) { dz.sel = null; dz.drawing = null; dz.poly = null; dz.cursor = null; }
  dzCanvas.hidden = !dzShown();
  if (state.mapGroups?.contours) { if (dzShown()) map.removeLayer(state.mapGroups.contours); else if (visibility.contours) state.mapGroups.contours.addTo(map); }
  if (drawn) { if (design || sketchOn) map.removeLayer(drawn); else drawn.addTo(map); }
  map.getContainer().classList.toggle('design-mode', design);
  if (design || sketchOn) map.doubleClickZoom.disable(); else { map.doubleClickZoom.enable(); dz.poly = null; }
  sketch.setActive(sketchOn, diagramOn ? 'diagram' : 'sketch');
  dgMapStyle();
  if (design) dzEnsure().then(() => { dzApplyTool(); dzRefresh(true); v3Dirty(); dzAttach(); });
  else { map.dragging.enable(); map.getContainer().classList.remove('sculpting'); $('dz-readout').hidden = true; dzPop.hidden = true; dzPopId = null; v3Dirty(); if (dzShown()) dzDraw(); }
  dzAttach();
  flowKick();
}
document.querySelectorAll('.mode').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));

// ----- Tools & parameters -----
function dzShapeParams(kind) {
  const p = dz.params, k = dz.site?.toOut || 1;
  if (kind === 'pad') return { elev: dz.padElev, ratio: Number(p.ratio), rot: $('local-origin').checked ? align.rot : 0, k, ...(dz.pondTool ? { pond: true, elev: null } : {}) };
  if (kind === 'wall') return { height: Number(p.wheight), thick: Number(p.wthick), shelf: Number(p.shelf), front: Number(p.front), side: p.wside, mode: p.wmode, ratio: Number(p.ratio), k,
    elevMode: p.welev, ...dz.wallElev };
  if (kind === 'swale') return { slope: Number(p.sslope) / 100, startElev: dz.swaleStart, width: Number(p.swidth), depth: Number(p.sdepth), ratio: Number(p.ratio), k };
  return { slope: Number(p.slope) / 100, mode: p.smode || 'exact', startElev: dz.slopeStart, width: Number(p.width), soft: p.soft / 100, k };
}
const SMODE_SIGN = { exact: '', max: '≤ ', min: '≥ ' };

function dzSyncUi() {
  const u = dz.site?.units || units();
  const p = dz.params;
  const setv = (id, v) => { const el = $(id); if (document.activeElement !== el) el.value = v ?? ''; };
  setv('dz-amount', p.amount);
  document.querySelectorAll('#dz-amount-u, #dz-target-u, #dz-pelev-u, #dz-width-u').forEach(el => { el.textContent = u; });
  $('dz-size').max = u === 'm' ? 75 : 250;
  $('dz-size').min = u === 'm' ? 1 : 3;
  $('dz-size').value = p.size;
  $('dz-size-v').textContent = `${fmt(p.size, 0)} ${u}`;
  $('dz-soft').value = p.soft;
  $('dz-soft-v').textContent = `${p.soft}%`;
  $('dz-strength').value = p.strength;
  $('dz-strength-v').textContent = `${p.strength}%`;
  setv('dz-target', dz.target != null ? dz.target.toFixed(2) : '');
  setv('dz-slope', p.slope); setv('dz-width', p.width);
  setv('dz-start', dz.slopeStart != null ? dz.slopeStart.toFixed(2) : '');
  setv('dz-wheight', p.wheight); setv('dz-wthick', p.wthick); setv('dz-shelf', p.shelf); setv('dz-front', p.front);
  for (const kk of ['tw0', 'tw1', 'bw0', 'bw1']) setv(`dz-${kk}`, dz.wallElev[kk] != null ? dz.wallElev[kk].toFixed(2) : '');
  document.querySelectorAll('input[name="welev"]').forEach(r => { r.checked = r.value === p.welev; });
  $('f-wall-ground').hidden = p.welev === 'set';
  $('f-wall-set').hidden = p.welev !== 'set';
  $('f-front').hidden = p.welev !== 'set';
  document.querySelectorAll('input[name="pshape"]').forEach(r => { r.checked = r.value === p.pshape; });
  $('f-psmooth').hidden = p.pshape !== 'poly';
  $('dz-psmooth').checked = !!p.psmooth;
  $('pshape-hint').innerHTML = { rect: 'Drag from corner to corner.', poly: 'Click each corner. Double-click, press <kbd>Enter</kbd> or click the first point to close. <kbd>Backspace</kbd> removes the last point.', circle: 'Drag from the centre outward.' }[p.pshape];
  document.querySelectorAll('input[name="wside"]').forEach(r => { r.checked = r.value === p.wside; });
  document.querySelectorAll('input[name="wmode"]').forEach(r => { r.checked = r.value === p.wmode; });
  $('dz-ratio').value = String(p.ratio);
  setv('dz-pelev', dz.padElev != null ? dz.padElev.toFixed(2) : '');
  document.querySelectorAll('#slope-chips button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === Number(p.slope) && b.dataset.m === (p.smode || 'exact')));
  document.querySelectorAll('input[name="smode"]').forEach(r => { r.checked = r.value === (p.smode || 'exact'); });
  $('smode-hint').textContent = { exact: 'A uniform plane falling at exactly this slope.', max: 'Follows the ground but never steeper than this, uphill or down — for accessible routes.', min: 'Always falls at least this much; cuts where the ground is flatter — for drainage.' }[p.smode || 'exact'];
  document.querySelectorAll('#sslope-chips button').forEach(b => b.classList.toggle('on', Number(b.dataset.v) === Number(p.sslope)));
  setv('dz-sslope', p.sslope); setv('dz-swidth', p.swidth); setv('dz-sdepth', p.sdepth);
  setv('dz-sstart', dz.swaleStart != null ? dz.swaleStart.toFixed(2) : '');
  document.querySelectorAll('input[name="path"]').forEach(r => { r.checked = r.value === p.path; });
  $('path-hint').innerHTML = p.path === 'line' ? 'Drag from the start to the end.' : 'Click each point from the start. Double-click or press <kbd>Enter</kbd> to finish; <kbd>Backspace</kbd> or right-click removes the last point.';
  $('pad-hint').textContent = $('local-origin').checked && align.rot ? `Pads line up with your project north (${bearingText(align.rot).toLowerCase()} of grid).` : 'Pads line up with grid north (set a project north on the Existing site tab to rotate them).';
  $('cf-scale').textContent = `±${fmt(dzScale(), 1)} ${u}`;
  // Option how-to lives in hover tips, not on the panel.
  document.querySelectorAll('.dz-opts p.hint').forEach(h => { if (h.parentElement) h.parentElement.dataset.tipText = h.textContent; });
}

const TOOL_HINTS = {
  select: 'Click a pad, wall, slope or swale to edit it — drag it, or its handles, to move it. Click empty ground to let go.',
  raise: 'Drag to raise the ground — at most the height change per stroke.',
  lower: 'Drag to lower the ground — at most the height change per stroke.',
  flatten: 'Drag to flatten to the target elevation. First click (or Alt+click) samples it.',
  smooth: 'Drag to soften bumps and hard edges.',
  slope: 'Drag from the high end to the low end of the run. Click a run to edit it.',
  wall: 'Drag along the wall line. Ticks show the high side. Click a wall to edit it.',
  pad: 'Draw the pad (rectangle, polygon or circle), then type its elevation. Click a pad to edit it.',
  swale: 'Draw the swale from its high end. The flowline falls at the slope set here; blank start = ground less the depth.',
  bldgs: 'Click a building to remove it — the one under the cursor lights up red (green = a removed one; click brings it back). Drag across buildings to do several.',
  trees: 'Click a tree to remove it — the one under the cursor lights up red (green = a removed one; click brings it back, or keeps a tree removed by grading). Drag across trees to do several. Trees over changed grades are removed automatically.',
};

function dzApplyTool() {
  const t = dz.tool;
  const tt = BRUSHES.includes(t) ? 'brush' : t === 'pad' && dz.pondTool ? 'pond' : t;
  document.querySelectorAll('.dz-bar [data-tool]').forEach(b => { const on = b.dataset.tool === tt; b.classList.toggle('active', on); b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  if (BRUSHES.includes(t)) { const bb = mtDz.brush; bb.querySelector('span').textContent = t[0].toUpperCase() + t.slice(1); bb.querySelector('svg').outerHTML = mtDz[t].querySelector('svg').outerHTML; }
  $('f-bkind').hidden = !BRUSHES.includes(t);
  $('f-bkind').querySelectorAll('[data-bk]').forEach(b => b.classList.toggle('on', b.dataset.bk === t));
  const tOpt = document.getElementById('dz-opts-t'); if (tOpt) tOpt.textContent = { select: 'Select', raise: 'Raise', lower: 'Lower', flatten: 'Flatten', smooth: 'Smooth', slope: 'Slope', wall: 'Wall', pad: dz.pondTool ? 'Pond' : 'Pad', swale: 'Swale', trees: 'Trees', bldgs: 'Remove buildings' }[t] || '';
  const brush = BRUSHES.includes(t);
  $('f-amount').hidden = !(t === 'raise' || t === 'lower');
  $('f-target').hidden = t !== 'flatten';
  $('f-strength').hidden = t !== 'smooth';
  $('f-size').hidden = !brush;
  $('f-soft').hidden = !(brush || t === 'slope');
  $('f-slope').hidden = t !== 'slope';
  { const pe = $('dz-pelev')?.closest('.field'); if (pe) pe.hidden = t === 'pad' && dz.pondTool; }     // a pond's bottom is typed in its card (from the ground at its centre)
  $('f-swale').hidden = t !== 'swale';
  $('f-path').hidden = !PATHS.includes(t);
  $('f-wall').hidden = t !== 'wall';
  $('f-pad').hidden = t !== 'pad';
  $('f-trees').hidden = t !== 'trees';
  $('f-bldgs').hidden = t !== 'bldgs';
  $('f-ratio').hidden = !(t === 'wall' || t === 'pad' || t === 'swale');
  const selF = dz.sel && dz.design?.feature(dz.sel);
  dzOpts.classList.toggle('dz-opts-empty', t === 'select');
  $('tool-hint').innerHTML = selF && selF.type === t
    ? `<strong>Editing ${FEATURE_NAMES[t]} — changes apply to it.</strong> Drag its handles or body to move it. <kbd>Esc</kbd> to stop editing.`
    : TOOL_HINTS[t];
  const sculpt = dz.mode === 'design' && !dz.spaceDown && !!dz.design;
  if (sculpt) map.dragging.disable(); else map.dragging.enable();
  map.getContainer().classList.toggle('sculpting', sculpt);
  const u = dz.site?.units || 'ft';
  $('sum-tool').textContent = {
    raise: `raise ${dz.params.amount} ${u}`, lower: `lower ${dz.params.amount} ${u}`,
    flatten: dz.target != null ? `flatten to ${dz.target.toFixed(1)}` : 'flatten', smooth: 'smooth',
    trees: 'remove trees', bldgs: 'remove buildings', select: 'select',
    slope: `slope ${SMODE_SIGN[dz.params.smode || 'exact']}${dz.params.slope}%`, swale: `swale ${dz.params.sslope}% · ${dz.params.swidth} ${u} wide`, wall: `wall ${dz.params.wheight} ${u}`, pad: dz.padElev != null ? `pad at ${dz.padElev.toFixed(1)}` : 'pad',
  }[t];
  dzDraw();
  dzBarShow();
}
document.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => {
  dz.fromSelect = false; dz.pondTool = false;
  if (dz.sel && dz.design?.feature(dz.sel)?.type !== b.dataset.tool) dz.sel = null;
  dz.tool = b.dataset.tool;
  dzApplyTool(); dzFeatureList();
}));

// ----- Map toolbars grouped by purpose, one key map -----
// Site design's bar shows its own tools natively and the sketch tools as proxies that switch tab + tool in one click;
// Sketch and Planning show only their own (TAB_TOOLS). The four brushes share one Brush button (B cycles; the kind is picked in its options).
const DZ_KEYS = { select: 'V', brush: 'B', slope: 'G', wall: 'W', pad: 'P', pond: 'O', swale: 'S', trees: 'X', bldgs: 'C' };
const MAP_TOOLS = [
  { g: '', t: [['*', 'select'], ['sketch', 'dim']] },
  { g: 'Grade', t: [['design', 'brush'], ['design', 'slope'], ['design', 'wall'], ['design', 'pad']] },
  { g: 'Roads', t: [['sketch', 'drive'], ['sketch', 'radius'], ['sketch', 'walk']] },
  { g: 'Parking', t: [['sketch', 'lot'], ['sketch', 'island']] },
  { g: 'Buildings', t: [['sketch', 'home'], ['sketch', 'mass'], ['sketch', 'pen'], ['sketch', 'point'], ['sketch', 'push'], ['sketch', 'slope']] },
  { g: 'Landscape', t: [['sketch', 'plant'], ['sketch', 'tree'], ['design', 'trees'], ['sketch', 'view']] },
  { g: 'Water', t: [['design', 'pond'], ['design', 'swale']] },
  { g: 'Utilities', t: [['sketch', 'util']] },
  { g: 'Site', t: [['sketch', 'bound'], ['design', 'bldgs']] },
];
// Sketch and Planning each show only their own tools: a single building and its lot, or the whole site. A third item is
// the tool's name on that tab. Every other tool keeps its key, which goes to the tab that has it.
const TAB_TOOLS = {
  sketch: [
    { g: '', t: ['select', 'dim'] },
    { g: 'Building', t: ['mass', 'pen', 'push', 'slope', 'point', 'radius'] },
    { g: 'Parking', t: ['lot', 'island', ['drive', 'Drive']] },
    { g: 'Landscape', t: ['walk', 'plant', 'tree'] },
  ],
  planning: [
    { g: '', t: ['select', 'dim'] },
    { g: 'Site', t: ['bound', 'view'] },
    { g: 'Roads & lots', t: ['drive', 'radius', 'walk', 'lot'] },
    { g: 'Buildings', t: ['home', 'mass'] },
    { g: 'Landscape', t: ['plant', 'tree'] },
    { g: 'Utilities', t: ['util'] },
  ],
};
var mtTabs = {};   // the two tabs' layouts, built with the Site design one
var dzBar = document.createElement('div'); dzBar.className = 'sketch-bar dz-bar m-bar'; dzBar.hidden = true;
var dzOpts = document.createElement('div'); dzOpts.className = 'dz-opts'; dzOpts.hidden = true;
var mtDz = {};   // Site design tool buttons by id
{
  const grid = document.querySelector('.tool-grid');
  for (const b of grid.querySelectorAll('.tool')) {
    b.classList.remove('tool'); b.classList.add('sk-tool');
    const k = DZ_KEYS[b.dataset.tool];
    b.dataset.tipText = `${b.getAttribute('title')}${k ? ` (${k})` : ''}`; b.removeAttribute('title');
    if (k) b.insertAdjacentHTML('beforeend', `<kbd>${k}</kbd>`);
    mtDz[b.dataset.tool] = b;
  }
  const mk = (id, label, icon, tip) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'sk-tool'; b.dataset.tool = id;
    b.innerHTML = `<svg viewBox="0 0 24 24">${icon}</svg><span>${label}</span><kbd>${DZ_KEYS[id]}</kbd>`; b.dataset.tipText = `${tip} (${DZ_KEYS[id]})`;
    mtDz[id] = b; return b;
  };
  mk('brush', 'Brush', '<path d="M3 19c4 0 5-8 9-8s5 8 9 8"/><path d="M12 8V2M9 5l3-3 3 3"/>', 'Brush — Raise, Lower, Flatten or Smooth the ground; press B again for the next kind. [ ] or Ctrl+wheel brush size; Flatten: Alt+click samples the target elevation');
  mk('pond', 'Pond', '<ellipse cx="12" cy="12" rx="9" ry="6"/><path d="M7 11c1.5-1 3.5-1 5 0s3.5 1 5 0M8 14.5c1.3-.8 2.7-.8 4 0s2.7.8 4 0" opacity=".6"/>', 'Detention pond — drag a rectangle (polygon / circle in the options), then type its bottom and water surface in its card');
  grid.remove();
  dzOpts.innerHTML = '<div class="dz-opts-h"><b id="dz-opts-t"></b><button type="button" class="dz-opts-x" title="Hide or show the options">–</button></div><div class="dz-opts-b"></div>';
  const body = dzOpts.querySelector('.dz-opts-b');
  const bk = document.createElement('div'); bk.className = 'seg seg-dark dz-bkind'; bk.id = 'f-bkind';
  bk.innerHTML = BRUSHES.map(t => `<button type="button" data-bk="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('');
  bk.addEventListener('click', e => { const t = e.target.closest('[data-bk]')?.dataset.bk; if (t) mtPick('design', t); });
  body.appendChild(bk);
  for (const id of ['f-amount', 'f-target', 'f-strength', 'f-path', 'f-swale', 'f-slope', 'f-wall', 'f-pad', 'f-ratio', 'f-trees', 'f-bldgs', 'f-size', 'f-soft']) body.appendChild($(id));
  dzOpts.querySelector('.dz-opts-x').addEventListener('click', () => { dzOpts.classList.toggle('min'); dzOpts.querySelector('.dz-opts-x').textContent = dzOpts.classList.contains('min') ? '+' : '–'; });
  map.getContainer().append(dzBar, dzOpts);
  for (const el of [dzBar, dzOpts]) { L.DomEvent.disableClickPropagation(el); L.DomEvent.disableScrollPropagation(el); }
}
/** Proxy button for a tool of the other mode. */
function mtProxy(it) {
  const b = document.createElement('button'); b.type = 'button'; b.className = 'sk-tool xt';
  b.dataset.xmode = it.mode; b.dataset.xtool = it.id; if (it.tip) b.dataset.tip = it.tip; if (it.tipText) b.dataset.tipText = it.tipText;
  b.setAttribute('aria-label', `${it.label} (${it.key})`);
  b.innerHTML = `${it.icon}<kbd>${it.key}</kbd><span>${escapeHtml(it.label)}</span>`;
  return b;
}
var mtLayout = null;
/** Build the shared layout (needs the Sketch tool list) and lay both bars out with it. */
function mtBuild() {
  const SK = sketch.toolList();
  mtLayout = MAP_TOOLS.map(G => ({ g: G.g, items: G.t.map(([mode, id]) => {
    if (mode === 'sketch') { const t = SK.find(x => x.id === id); return { mode, id, key: t.key, label: t.label, icon: `<svg viewBox="0 0 24 24">${t.icon}</svg>`, tip: `sk-${id}` }; }
    if (mode === '*') return { mode, id, key: 'V', label: 'Select' };
    const b = mtDz[id]; return { mode, id, key: DZ_KEYS[id], label: b.querySelector('span').textContent, icon: b.querySelector('svg').outerHTML, tipText: b.dataset.tipText };
  }) }));
  dzBar.textContent = '';
  for (const G of mtLayout) {
    if (G.g) { const h = document.createElement('div'); h.className = 'sk-grp'; h.textContent = G.g; dzBar.appendChild(h); }
    for (const it of G.items) dzBar.appendChild(it.mode === 'sketch' ? mtProxy(it) : mtDz[it.id]);
  }
  const hid = document.createElement('div'); hid.hidden = true;   // the four brush buttons: picked through Brush
  for (const t of BRUSHES) hid.appendChild(mtDz[t]);
  dzBar.appendChild(hid);
  for (const [tab, L] of Object.entries(TAB_TOOLS)) mtTabs[tab] = L.map(G => ({ g: G.g, items: G.t.map(x => {
    const [id, label] = [].concat(x), t = SK.find(q => q.id === id); return { mode: 'sketch', id, key: t.key, label: label || t.label };
  }) }));
  sketch.setLayout(mtTabs[skTab()], !!dz.plan);
}
/** The tab a sketch tool is picked in: the current (or last) of Sketch / Planning if it has the tool, else the other. */
const mtTabOf = id => { const has = t => mtTabs[t].some(G => G.items.some(x => x.id === id)); return has(skTab()) ? skTab() : dz.plan ? 'sketch' : 'planning'; };
/** Pick a tool of either mode (switching mode when needed). */
function mtPick(mode, id) {
  if (mode === 'design') {
    if (id === 'brush') id = BRUSHES.includes(dz.tool) && dz.mode === 'design' ? BRUSHES[(BRUSHES.indexOf(dz.tool) + 1) % 4] : (dz.lastBrush || 'raise');
    dz.pondTool = id === 'pond';
    if (id === 'pond') id = 'pad';
    if (BRUSHES.includes(id)) dz.lastBrush = id;
    dz.fromSelect = false;
    if (dz.sel && dz.design?.feature(dz.sel)?.type !== id) dz.sel = null;
    dz.tool = id;
    if (dz.mode !== 'design') setMode('design'); else { dzApplyTool(); dzFeatureList(); }
  } else {
    const tab = mtTabOf(id);
    if (dz.mode !== 'sketch' || tab !== skTab()) setMode(tab);
    sketch.setTool(id);
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest?.('.m-bar .xt, .dz-bar [data-tool="brush"], .dz-bar [data-tool="pond"]'); if (!b) return;
  e.stopPropagation();
  if (b.dataset.xtool) mtPick(b.dataset.xmode, b.dataset.xtool); else mtPick('design', b.dataset.tool);
}, true);
mtBuild();
{
  const cp = Design.prototype.checkpoint;
  Design.prototype.checkpoint = function (...a) { if (this === dz.design) undoHook('dz'); return cp.apply(this, a); };
}
window.addEventListener('keydown', e => {
  if ((dz.mode !== 'design' && dz.mode !== 'sketch') || !(e.ctrlKey || e.metaKey) || e.altKey) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  const k = e.key.toLowerCase(), redo = k === 'y' || (k === 'z' && e.shiftKey);
  if (k !== 'z' && k !== 'y') return;
  const from = redo ? UNDO.redo : UNDO.order, to = redo ? UNDO.order : UNDO.redo;
  const can = m => (m === 'dz' ? !!dz.design && (redo ? dz.design.redo.length : dz.design.undo.length) > 0 : redo ? sketch.canRedo() : sketch.canUndo());
  const m = from.at(-1);
  if (!m || !can(m)) return;                                  // nothing recorded: the mode's own handler decides
  from.pop(); to.push(m);
  if (m === (dz.mode === 'design' ? 'dz' : 'sk')) return;    // same mode: its own handler does it
  e.preventDefault(); e.stopPropagation();
  if (m === 'dz') { setMode('design'); if (redo ? dz.design.doRedo() : dz.design.doUndo()) dzAfterChange(); }
  else { setMode(skTab()); redo ? sketch.redo() : sketch.undo(); }
}, true);
// One image export for every view: this view (the Diagram image path, plan or 3D) or the printable sheet.
$('img-toggle').addEventListener('click', e => { e.stopPropagation(); $('img-menu').hidden = !$('img-menu').hidden; });
$('img-menu').addEventListener('click', e => {
  const k = e.target.closest('[data-img]')?.dataset.img; if (!k) return;
  $('img-menu').hidden = true;
  if (k === 'summary') summarySheet(); else if (k === 'view') presSave(); else document.querySelector('.dl[data-out="png"]').click();
});
document.addEventListener('mousedown', e => { if (!e.target.closest('#img-menu, #img-toggle')) $('img-menu').hidden = true; });
// One key map: a letter picks its tool in whichever mode it lives (Site design and Sketch; not Diagram or Walk).
window.addEventListener('keydown', e => {
  if (!mtLayout || (dz.mode !== 'design' && dz.mode !== 'sketch') || !state.result || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable || walkOn() || document.body.classList.contains('presenting')) return;
  if (dz.mode === 'design' && (dz.poly || dz.drawing)) return;
  const K = e.key.length === 1 ? e.key.toUpperCase() : '';
  if (!K || K === 'V') return;
  const it = mtLayout.flatMap(G => G.items).find(x => x.key === K); if (!it) return;
  if (it.mode === 'sketch' && dz.mode === 'sketch') return;   // Sketch's own keys handle it
  e.preventDefault(); e.stopPropagation();
  mtPick(it.mode, it.id);
}, true);
/** Toolbar + options show in Site design once there's a site; the options sit beside the toolbar. */
function dzBarShow() {
  if (!dzBar || !dzOpts) return;
  const on = dz.mode === 'design' && !!dz.design;
  dzBar.hidden = dzOpts.hidden = !on;
  if (!on) return;
  const host = dzBar.parentElement;
  sketch.fitBar(dzBar);                                    // same columns rule as the Sketch's bar (clear of the numbers strip)
  const br = dzBar.getBoundingClientRect(), hr = host.getBoundingClientRect();
  dzOpts.style.left = `${Math.round(br.right - hr.left + 8)}px`;
  dzOpts.style.top = `${Math.round(Math.max(8, br.top - hr.top))}px`;
}
window.addEventListener('resize', () => requestAnimationFrame(dzBarShow));

// ----- The grading tools in the 3D view: same handlers, points picked on the ground, a light overlay -----
function dzIn3d() { return dz.mode === 'design' && !!dz.design && !!v3 && curView() === '3d' && !walkOn(); }
var dz3dCanvas = null;
/** Screen position of a native point (map, or the 3D view on the proposed ground). */
function dzScr(x, y) {
  if (dzIn3d()) {
    let z = dz.design.proposedAt(x, y); if (!Number.isFinite(z)) z = dz.design.existingAt(x, y);
    const q = Number.isFinite(z) ? v3.project(x, y, z + 0.2) : null;
    return q || [NaN, NaN];
  }
  return toScreen(dzAffine(dz.site), x, y);
}
/** Put the toolbar, options and feature editor where the user is working (map or 3D), and wire 3D once. */
function dzAttach() {
  if (!dzBar) return;
  const in3 = dzIn3d(), host = in3 ? $('view3d') : map.getContainer();
  for (const el of [dzBar, dzOpts, dzPop]) if (el.parentElement !== host) host.appendChild(el);
  if (v3) {
    if (!dz3dCanvas) { dz3dCanvas = document.createElement('canvas'); dz3dCanvas.className = 'dz3d-canvas'; dzWire3d(); }
    if (in3) { if (dz3dCanvas.parentElement !== v3.el) v3.el.appendChild(dz3dCanvas); v3.frames.dz = dzDraw3d; v3.sketchNav(true); v3.el.classList.add('dz-drawing'); }
    else { delete v3.frames.dz; dz3dCanvas.remove(); v3.el.classList.remove('dz-drawing'); if (dz.mode !== 'sketch' && dz.mode !== 'diagram') v3.sketchNav(false); }
  }
  dzBarShow();
}
function dzEv3(e) {
  const r = v3.el.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, p = v3.pickGround(sx, sy);
  return { xy: p ? [p[0], p[1]] : null, cp: { x: sx, y: sy }, shift: e.shiftKey, alt: e.altKey };
}
function dzWire3d() {
  const el = v3.el;
  el.addEventListener('pointerdown', e => {
    if (!dzIn3d() || e.button !== 0 || dz.spaceDown) return;
    const ev = dzEv3(e); if (!ev.xy) return;
    e.stopPropagation(); e.preventDefault(); dz.p3 = true; dzDown(ev);
  }, true);
  window.addEventListener('pointermove', e => {
    if (!dzIn3d() || (e.buttons & 6) || !(dz.p3 || el.contains(e.target))) return;
    const ev = dzEv3(e); if (ev.xy) dzMove(ev);
  });
  window.addEventListener('pointerup', e => { if (!dz.p3) return; dz.p3 = false; dzUp(dzEv3(e).xy, e.shiftKey); });
  el.addEventListener('dblclick', e => { if (dzIn3d() && dz.poly) { e.stopPropagation(); dzFinishPoly(); } }, true);
  el.addEventListener('pointerleave', () => { if (dzIn3d() && !dz.p3) { dz.cursor = null; dzDraw3d(); } });
}
/** While grading in 3D, rebuild the 3D surface every few frames so the ground follows the brush. */
function dz3dLive() {
  if (dz.v3t) return;
  dz.v3t = setTimeout(() => { dz.v3t = 0; if (dz.design.stale) dz.design.rebuild(); v3Build(); }, 180);
}
function dzDraw3d() {
  if (!dz3dCanvas || !dzIn3d()) return;
  const el = v3.el, dpr = window.devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
  if (dz3dCanvas.width !== Math.round(W * dpr) || dz3dCanvas.height !== Math.round(H * dpr)) { dz3dCanvas.width = Math.round(W * dpr); dz3dCanvas.height = Math.round(H * dpr); dz3dCanvas.style.width = `${W}px`; dz3dCanvas.style.height = `${H}px`; }
  const g = dz3dCanvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, dz3dCanvas.width, dz3dCanvas.height); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const path = (pts, close) => {
    const Q = pts.map(q => dzScr(q[0], q[1])); if (Q.length < 2 || Q.some(q => !Number.isFinite(q[0]))) return false;
    g.beginPath(); Q.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); if (close) g.closePath(); return true;
  };
  const circle = (c, r, n = 48) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(i / n * 2 * Math.PI), c[1] + r * Math.sin(i / n * 2 * Math.PI)]);
  const ORG = '#e8913f';
  const f = dz.sel && dz.design.feature(dz.sel);
  if (f) {
    if (path(f.type === 'pad' ? Design.padOutline(f.geom, f.p.rot) : featPath(f), f.type === 'pad')) { g.strokeStyle = ORG; g.lineWidth = 2.5; g.stroke(); }
    for (const h of featHandles(f)) { const [x, y] = dzScr(h[0], h[1]); if (!Number.isFinite(x)) continue; g.beginPath(); g.rect(x - 4.5, y - 4.5, 9, 9); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = ORG; g.lineWidth = 1.5; g.stroke(); }
  }
  g.setLineDash([6, 4]); g.strokeStyle = ORG; g.lineWidth = 2;
  const d = dz.drawing;
  if (d) {
    const pts = d.kind === 'pad' ? (d.shape === 'circle' ? circle(d.a, Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1])) : Design.padCorners({ a: d.a, b: d.b }, dzDrawRot(d))) : [d.a, d.b];
    if (path(pts, d.kind === 'pad')) g.stroke();
  }
  if (dz.poly && path([...dz.poly.pts, ...(dz.cursor ? [dz.cursor] : [])], false)) g.stroke();
  g.setLineDash([]);
  if (DEMO.includes(dz.tool) && dz.cp3) {
    // Remove brushes in 3D: outline what's picked where you see it, and the brush as a circle on screen.
    const hov = dz.demoHover, col = hov?.restore ? '#4ade80' : '#f87171', ex = v3.ex || 1, P = (x, y, z) => v3.project(x, y, z);
    if (hov?.keys.size) {
      g.lineWidth = 2.5; g.strokeStyle = col; g.fillStyle = hov.restore ? 'rgba(74,222,128,.22)' : 'rgba(239,68,68,.25)';
      if (hov.kind === 'trees') for (const t of dz.site.context?.trees || []) {
        if (!hov.keys.has(treeKey(t))) continue;
        const zc = t.z + t.h * 0.62 / ex, a = P(t.x, t.y, zc), b = P(t.x + t.r, t.y, zc), b2 = P(t.x, t.y + t.r, zc), top = P(t.x, t.y, t.z + t.h / ex);
        if (!a || !b) continue;
        const rx = Math.max(4, Math.hypot(b[0] - a[0], b[1] - a[1]), b2 ? Math.hypot(b2[0] - a[0], b2[1] - a[1]) : 0), ry = Math.max(4, top ? Math.abs(a[1] - top[1]) * 0.75 : rx);
        g.beginPath(); g.ellipse(a[0], a[1], rx, ry, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      } else for (const b of shownBuildings(dz.site)) {
        if (!hov.keys.has(bldgKey(b))) continue;
        const top = b.base + (b.top - b.base) / ex;
        for (const z of [b.base, top]) { const Q = b.ring.map(([x, y]) => P(x, y, z)); if (Q.some(q => !q)) continue; g.beginPath(); Q.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath(); if (z === top) g.fill(); g.stroke(); }
      }
    }
  } else if (dz.cursor && BRUSHES.includes(dz.tool) && !dz.edit) {
    const col = { raise: '#4ade80', lower: '#f87171', flatten: '#facc15', smooth: '#e5e7eb', trees: dz.demoHover?.restore ? '#4ade80' : '#f87171', bldgs: dz.demoHover?.restore ? '#4ade80' : '#f87171' }[dz.tool];
    if (path(circle(dz.cursor, dz.params.size / dz.site.toOut), true)) { g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = 4; g.stroke(); g.strokeStyle = col; g.lineWidth = 2; g.stroke(); }
  }
}

/** Field edits: update the selected feature live (one undo step per editing session), else set defaults. */
function dzFieldsChanged() {
  saveDzParams();
  const f = dz.sel && dz.design?.feature(dz.sel);
  if (f && f.type === dz.tool) {
    if (!dz.fieldCheckpoint) { dz.design.checkpoint(); dz.fieldCheckpoint = true; }
    const p = dzShapeParams(f.type);
    if (f.type === 'pad') p.rot = f.p.rot; // keep the pad's own orientation
    dz.design.updateFeature(f.id, { p });
    dzAfterChange();
  }
  dzSyncUi(); dzApplyTool();
}
const numParam = (id, key) => $(id).addEventListener('input', e => {
  const v = Number(e.target.value);
  if (e.target.value === '' || !Number.isFinite(v)) return;
  dz.params[key] = v; dzFieldsChanged();
});
numParam('dz-amount', 'amount'); numParam('dz-size', 'size'); numParam('dz-soft', 'soft'); numParam('dz-strength', 'strength');
numParam('dz-slope', 'slope'); numParam('dz-width', 'width'); numParam('dz-wheight', 'wheight'); numParam('dz-wthick', 'wthick'); numParam('dz-shelf', 'shelf');
const optNum = (id, key) => $(id).addEventListener('input', e => {
  const v = Number(e.target.value);
  dz[key] = e.target.value === '' || !Number.isFinite(v) ? null : v;
  dzFieldsChanged();
});
optNum('dz-target', 'target'); optNum('dz-start', 'slopeStart'); optNum('dz-pelev', 'padElev');
$('dz-ratio').addEventListener('change', e => { dz.params.ratio = Number(e.target.value); dzFieldsChanged(); });
document.querySelectorAll('input[name="wside"]').forEach(r => r.addEventListener('change', () => { dz.params.wside = r.value; dzFieldsChanged(); }));
document.querySelectorAll('input[name="wmode"]').forEach(r => r.addEventListener('change', () => { dz.params.wmode = r.value; dzFieldsChanged(); }));
numParam('dz-front', 'front');
numParam('dz-sslope', 'sslope'); numParam('dz-swidth', 'swidth'); numParam('dz-sdepth', 'sdepth');
$('dz-sstart').addEventListener('input', e => { const v = Number(e.target.value); dz.swaleStart = e.target.value === '' || !Number.isFinite(v) ? null : v; dzFieldsChanged(); });
document.querySelectorAll('#sslope-chips button').forEach(b => b.addEventListener('click', () => { dz.params.sslope = Number(b.dataset.v); dzFieldsChanged(); }));
document.querySelectorAll('input[name="path"]').forEach(r => r.addEventListener('change', () => {
  dz.params.path = r.value; dz.poly = null; dz.drawing = null;
  const f = dz.sel && dz.design?.feature(dz.sel);
  // On a selected polyline run, Polyline / Curved switches its curve; otherwise it applies to the next one.
  if (f && PATHS.includes(f.type) && f.geom.pts && r.value !== 'line') { dz.design.checkpoint(); dz.design.updateFeature(f.id, { geom: { smooth: r.value === 'curve' } }); dzAfterChange(); }
  else if (f && PATHS.includes(f.type)) { dz.sel = null; dzFeatureList(); }
  saveDzParams(); dzSyncUi(); dzApplyTool();
}));
/** Fill blank TW/BW values of the selected wall from where it currently stands, so editing one keeps the others. */
function dzPrefillWallElev() {
  const f = dz.sel && dz.design?.feature(dz.sel);
  const en = f?.type === 'wall' && f.out?.ends;
  if (!en) return;
  const r2 = v => Math.round(v * 100) / 100;
  const we = dz.wallElev;
  if (we.tw0 == null) we.tw0 = r2(en[0].tw);
  if (we.tw1 == null) we.tw1 = r2(en[2].tw);
  if (we.bw0 == null) we.bw0 = r2(en[0].bw);
  if (we.bw1 == null) we.bw1 = r2(en[2].bw);
}
document.querySelectorAll('input[name="welev"]').forEach(r => r.addEventListener('change', () => {
  dz.params.welev = r.value;
  if (r.value === 'set') dzPrefillWallElev();
  dzFieldsChanged();
}));
for (const kk of ['tw0', 'tw1', 'bw0', 'bw1']) $(`dz-${kk}`).addEventListener('input', e => {
  const v = Number(e.target.value);
  if (dz.sel) dzPrefillWallElev();
  dz.wallElev[kk] = e.target.value === '' || !Number.isFinite(v) ? null : v;
  dzFieldsChanged();
});
document.querySelectorAll('input[name="pshape"]').forEach(r => r.addEventListener('change', () => {
  dz.params.pshape = r.value; dz.poly = null; dz.drawing = null;
  const f = dz.sel && dz.design?.feature(dz.sel);
  if (f?.type === 'pad' && (f.geom.shape || 'rect') !== r.value) dz.sel = null; // shape applies to the next pad
  saveDzParams(); dzSyncUi(); dzApplyTool(); dzFeatureList();
}));
$('dz-psmooth').addEventListener('change', e => {
  dz.params.psmooth = e.target.checked; saveDzParams();
  const f = dz.sel && dz.design?.feature(dz.sel);
  if (f?.type === 'pad' && f.geom.shape === 'poly') { dz.design.checkpoint(); dz.design.updateFeature(f.id, { geom: { smooth: e.target.checked } }); dzAfterChange(); }
  dzSyncUi(); dzDraw();
});
$('dz-show-labels').addEventListener('change', e => { dz.showLabels = e.target.checked; dzDraw(); });
$('dz-show-cursor').addEventListener('change', e => { dz.showCursor = e.target.checked; dzDraw(); });
document.querySelectorAll('#slope-chips button').forEach(b => b.addEventListener('click', () => { dz.params.slope = Number(b.dataset.v); if (b.dataset.m) dz.params.smode = b.dataset.m; dzFieldsChanged(); }));
document.querySelectorAll('input[name="smode"]').forEach(r => r.addEventListener('change', () => { dz.params.smode = r.value; dzFieldsChanged(); }));
document.querySelectorAll('#dz-body input, #dz-body select').forEach(el => el.addEventListener('blur', () => { dz.fieldCheckpoint = false; }));
$('dz-show-exist').addEventListener('change', e => { dz.showExist = e.target.checked; dzDraw(); });
$('dz-show-trees').checked = dz.params.showTrees !== false;
$('dz-show-trees').addEventListener('change', e => { dz.params.showTrees = e.target.checked; saveDzParams(); dzDraw(); });
$('dz-tree-auto').value = dz.params.treeAuto || 'half';
$('dz-tree-auto').addEventListener('change', e => { dz.params.treeAuto = e.target.value; saveDzParams(); dzTreeChanged(); });
for (const id of ['dz-tree-show', 'dz-bldg-show', 'dz-show-demo']) {
  $(id).checked = dz.params.treeShow !== false;
  $(id).addEventListener('change', e => { dz.params.treeShow = e.target.checked; for (const j of ['dz-tree-show', 'dz-bldg-show', 'dz-show-demo']) $(j).checked = e.target.checked; saveDzParams(); dzTreeChanged(); });
}
$('dz-show-cf').addEventListener('change', e => { dz.showCf = e.target.checked; dzDraw(); });
$('dz-undo').addEventListener('click', () => { if (dz.design?.doUndo()) dzAfterChange(); });
$('dz-redo').addEventListener('click', () => { if (dz.design?.doRedo()) dzAfterChange(); });
$('dz-reset').addEventListener('click', () => { if (dz.design?.reset()) { dz.sel = null; dzAfterChange(); setStatus('Design reset — Undo brings it back.'); } });

// ----- Mouse on the map -----
function dzNative(e) {
  const ll = e.latlng || map.mouseEventToLatLng(e);
  return projector(dz.site.zone).fwd([ll.lng, ll.lat]);
}
function dzReadout(xy) {
  const el = $('dz-readout');
  const des = dz.design, u = dz.site.units;
  const ex = des.existingAt(xy[0], xy[1]), pr = des.proposedAt(xy[0], xy[1]);
  if (!Number.isFinite(ex)) { el.hidden = true; return; }
  const d = pr - ex;
  let extra = '';
  if (dz.drawing) {
    const L = Math.hypot(dz.drawing.b[0] - dz.drawing.a[0], dz.drawing.b[1] - dz.drawing.a[1]) * dz.site.toOut;
    extra = dz.drawing.kind === 'pad' && dz.drawing.shape === 'circle' ? ` · ⌀ ${fmt(L * 2, 0)} ${u}` : dz.drawing.kind === 'pad' ? (() => { const cs = Design.padCorners({ a: dz.drawing.a, b: dz.drawing.b }, dzDrawRot(dz.drawing)), turn = dz.drawing.rot ? ` · turned ${fmt(((dz.drawing.rot % 360) + 360) % 360, 1)}°` : ''; return ` · ${fmt(Math.hypot(cs[1][0] - cs[0][0], cs[1][1] - cs[0][1]) * dz.site.toOut, 0)} × ${fmt(Math.hypot(cs[3][0] - cs[0][0], cs[3][1] - cs[0][1]) * dz.site.toOut, 0)} ${u}${turn}`; })() : ` · ${fmt(L, 0)} ${u}`;
  }
  if (dz.edit?.handle === 'rot' && dz.edit.moved) extra = ` · rotated ${dz.edit.angle >= 0 ? '' : '−'}${Math.abs(dz.edit.angle).toFixed(1)}° ${dz.edit.angle >= 0 ? 'clockwise' : 'counter-clockwise'}${Math.abs(dz.edit.angle) % 15 === 0 ? '' : ' (Shift: 15° steps)'}`;
  else if (dz.poly && (dz.typed || dz.cursor)) {
    const last = dz.poly.pts.at(-1), h = dz.cursor || last, seg = Math.hypot(h[0] - last[0], h[1] - last[1]) * dz.site.toOut, ang = ((Math.atan2(h[1] - last[1], h[0] - last[0]) * 180 / Math.PI) + 360) % 360;
    extra = dz.typed ? ` · ⌨ ${escapeHtml(dz.typed)}` : ` · ${fmt(seg, 1)} ${u} at ${ang.toFixed(1)}°`;
  }
  else if (dz.poly) extra = dz.poly.kind === 'pad'
    ? ` · ${dz.poly.pts.length} corner${dz.poly.pts.length === 1 ? '' : 's'} — double-click or Enter to close`
    : ` · ${dz.poly.pts.length} point${dz.poly.pts.length === 1 ? '' : 's'}, ${fmt(dz.poly.pts.reduce((a, q, i, arr) => a + (i ? Math.hypot(q[0] - arr[i - 1][0], q[1] - arr[i - 1][1]) : 0), 0) * dz.site.toOut, 0)} ${u} — double-click or Enter to finish`;
  el.hidden = false;
  const sl = !extra ? slopeAt(xy) : null;
  el.innerHTML = `Existing <b>${ex.toFixed(2)}</b> · Proposed <b>${pr.toFixed(2)}</b> · ${Math.abs(d) < 0.01 ? 'no change' : `<span class="${d > 0 ? 'fill' : 'cut'}">${d > 0 ? 'Fill +' : 'Cut −'}${Math.abs(d).toFixed(2)}</span>`}${sl != null ? ` · <b>${fmt(sl * 100, 1)} %</b> slope` : ''}${extra}`;
}
function dzStrokeTo(xy) {
  const R = dz.params.size / dz.site.toOut;
  const step = Math.max(R / 5, dz.site.grid.s / 2);
  const [x0, y0] = dz.last || xy;
  const L = Math.hypot(xy[0] - x0, xy[1] - y0);
  const n = Math.max(1, Math.ceil(L / step));
  for (let k = dz.last ? 1 : 0; k <= n; k++) dz.design.dab(x0 + (xy[0] - x0) * k / n, y0 + (xy[1] - y0) * k / n);
  dz.last = xy;
}

/** Hit-test features near a container point: a handle of the selected feature first, then any feature body. */
function dzHit(cp) {
  const des = dz.design, M = dzAffine(dz.site), toScreen = (_, x, y) => dzScr(x, y);
  const sel = dz.sel && des.feature(dz.sel);
  if (sel) {
    const ri = dzIn3d() ? null : rotInfo(sel, M);
    if (ri && Math.hypot(ri.hx - cp.x, ri.hy - cp.y) < 11) return { f: sel, handle: 'rot', edge: true, pivot: ri.pivot };
    const hs = featHandles(sel);
    for (let i = 0; i < hs.length; i++) { const [sx, sy] = toScreen(M, ...hs[i]); if (Math.hypot(sx - cp.x, sy - cp.y) < 9) return { f: sel, handle: i, edge: true }; }
  }
  const segDist = ([ax, ay], [bx, by]) => {
    const L2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = L2 ? Math.max(0, Math.min(1, ((cp.x - ax) * (bx - ax) + (cp.y - ay) * (by - ay)) / L2)) : 0;
    return Math.hypot(ax + t * (bx - ax) - cp.x, ay + t * (by - ay) - cp.y);
  };
  for (let n = des.features.length - 1; n >= 0; n--) {
    const f = des.features[n];
    const pts = (f.type === 'pad' ? Design.padOutline(f.geom, f.p.rot) : []).map(q => toScreen(M, ...q));
    if (f.type === 'pad') {
      let inside = false, near = Infinity;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > cp.y) !== (yj > cp.y) && cp.x < (xj - xi) * (cp.y - yi) / (yj - yi) + xi) inside = !inside;
        near = Math.min(near, segDist(pts[j], pts[i]));
      }
      if (near < 7) return { f, handle: -1, edge: true };
      if (inside) return { f, handle: -1, edge: false };
    } else {
      const pp = featPath(f).map(q => toScreen(M, ...q));
      for (let i = 1; i < pp.length; i++) if (segDist(pp[i - 1], pp[i]) < 8) return { f, handle: -1, edge: true };
    }
  }
  return null;
}

// Right-click a feature (any tool, pad interiors too): select it and open its editor.
map.getContainer().addEventListener('contextmenu', e => {
  if (dz.mode !== 'design' || !dz.design || !dz.site) return;
  e.preventDefault();
  if (dz.poly) { dz.poly.pts.pop(); if (!dz.poly.pts.length) dz.poly = null; dzDraw(); return; }
  const hit = dz.design.features.length ? dzHit(map.mouseEventToContainerPoint(e)) : null;
  if (hit) { dzSelect(hit.f.id); setTimeout(() => dzPop.querySelector('input')?.focus(), 0); }
});

// Ctrl + wheel: brush size (brush tools) or corridor width (Slope tool), instead of zooming.
map.getContainer().addEventListener('wheel', e => {
  if (dz.mode !== 'design' || !e.ctrlKey || !dz.design || !(BRUSHES.includes(dz.tool) || PATHS.includes(dz.tool))) return;
  e.preventDefault(); e.stopPropagation();
  const k = Math.pow(1.1, -Math.sign(e.deltaY) * Math.min(3, Math.max(1, Math.abs(e.deltaY) / 100)));
  if (PATHS.includes(dz.tool)) {
    const key = dz.tool === 'swale' ? 'swidth' : 'width';
    dz.params[key] = Math.max(1, Math.min(500, Math.round(dz.params[key] * k * 10) / 10));
    dzFieldsChanged();
  } else {
    const mn = Number($('dz-size').min), mx = Number($('dz-size').max);
    dz.params.size = Math.max(mn, Math.min(mx, Math.round(dz.params.size * k * 10) / 10));
    saveDzParams(); dzSyncUi(); dzApplyTool();
  }
}, { passive: false, capture: true });

// Middle-button (wheel-click) drag pans the map in every tool.
map.getContainer().addEventListener('mousedown', e => {
  if (e.button !== 1) return;
  e.preventDefault();
  dz.pan = { x: e.clientX, y: e.clientY };
  map.getContainer().classList.add('panning');
}, true);
document.addEventListener('mousemove', e => {
  if (!dz.pan) return;
  map.panBy([dz.pan.x - e.clientX, dz.pan.y - e.clientY], { animate: false });
  dz.pan = { x: e.clientX, y: e.clientY };
});
document.addEventListener('mouseup', e => { if (e.button === 1 && dz.pan) { dz.pan = null; map.getContainer().classList.remove('panning'); } });
map.getContainer().addEventListener('auxclick', e => { if (e.button === 1) e.preventDefault(); });

/** Pointer events for the grading tools, from the map or the 3D view: { xy (native), cp: {x, y} (view px), shift, alt }. */
// The Sketch's grid (Z) also catches the points of pads, ponds, walls, slopes and swales (Alt skips it); brushes stay free.
const dzGridXY = (xy, alt) => (sketch.grid && !alt && xy && [...SHAPES, ...PATHS].includes(dz.tool) && !dz.edit ? sketch.gridPt(xy) : xy);
const dzEvMap = e => ({ xy: dzGridXY(dzNative(e), !!e.originalEvent?.altKey), cp: e.containerPoint, shift: !!e.originalEvent?.shiftKey, alt: !!e.originalEvent?.altKey });
map.on('mousedown', e => {
  if (dz.mode !== 'design' || !dz.design || dz.spaceDown || e.originalEvent.button !== 0 || dzIn3d()) return;
  dzDown(dzEvMap(e));
});
function dzDown(ev) {
  const xy = ev.xy;
  const shapeTool = SHAPES.includes(dz.tool);
  // Polygon pad in progress: each click adds a corner; clicking the first corner closes it.
  if (dz.poly) {
    const [fx, fy] = dzScr(...dz.poly.pts[0]);
    if (dz.poly.kind === 'pad' && dz.poly.pts.length >= 3 && Math.hypot(fx - ev.cp.x, fy - ev.cp.y) < 10) dzFinishPoly();
    else dz.poly.pts.push(ev.shift ? orthoSnap(dz.poly.pts.at(-1), xy) : xy);
    dzDraw();
    return;
  }
  if (dz.tool === 'trees' || dz.tool === 'bldgs') { dzTreeDown(ev); return; }
  // Select tool (and editing what it picked): pick / move features only — never draws or sculpts.
  if (dz.tool === 'select' || dz.fromSelect) {
    const h = dz.design.features.length ? dzHit(ev.cp) : null;
    if (h) {
      if (dz.sel !== h.f.id) dzSelect(h.f.id);
      dz.fromSelect = true;
      dz.edit = { id: h.f.id, handle: h.handle, from: xy, geom0: JSON.parse(JSON.stringify(h.f.geom)), p0: { ...h.f.p }, moved: false, pivot: h.pivot, cursorS: [ev.cp.x, ev.cp.y], angle: 0 };
      return;
    }
    dz.sel = null; dz.tool = 'select'; dz.fromSelect = false; dzApplyTool(); dzFeatureList();
    // Nothing of the site design here, but a sketched item: Select picks it in the Sketch (one Select for both).
    const sh = !dzIn3d() && sketch.pickAt(ev.cp.x, ev.cp.y, xy);
    if (sh) { setMode(skTab()); sketch.setTool('select'); sketch.select(sh); }
    return;
  }
  // Features: drag a handle of the selected one, or (with a shape tool) select / move one.
  const hit = dz.design.features.length ? dzHit(ev.cp) : null;
  if (hit && (shapeTool || hit.edge)) {
    if (dz.sel !== hit.f.id) dzSelect(hit.f.id);
    dz.edit = { id: hit.f.id, handle: hit.handle, from: xy, geom0: JSON.parse(JSON.stringify(hit.f.geom)), p0: { ...hit.f.p }, moved: false, pivot: hit.pivot, cursorS: [ev.cp.x, ev.cp.y], angle: 0 };
    return;
  }
  if (shapeTool) {
    if (dz.sel) { dz.sel = null; dzApplyTool(); dzFeatureList(); }
    if (dz.tool === 'pad' && dz.params.pshape === 'poly') { dz.poly = { kind: 'pad', pts: [xy] }; dzDraw(); return; }
    if (PATHS.includes(dz.tool) && dz.params.path !== 'line') { dz.poly = { kind: dz.tool, pts: [xy] }; dzDraw(); return; }
    dz.drawing = { kind: dz.tool, shape: dz.tool === 'pad' ? dz.params.pshape : null, a: xy, b: xy };
    dzDraw();
    return;
  }
  if (dz.sel) { dz.sel = null; dzApplyTool(); dzFeatureList(); }
  if (dz.tool === 'flatten' && (ev.alt || dz.target == null)) {
    const z = dz.design.proposedAt(xy[0], xy[1]);
    if (Number.isFinite(z)) { dz.target = Math.round(z * 100) / 100; dzSyncUi(); dzApplyTool(); setStatus(`Flatten target set to ${dz.target.toFixed(2)} ${dz.site.units}${ev.alt ? '' : ' (sampled here)'}`); }
    if (ev.alt) return;
  }
  dz.design.begin(dz.tool, { amount: dz.params.amount, target: dz.target, soft: dz.params.soft / 100, radius: dz.params.size / dz.site.toOut, strength: dz.params.strength / 100 });
  dz.stroking = true; dz.last = null;
  dzStrokeTo(xy);
  dzRefresh();
}

/** Shift held: lock the direction from `from` to `to` to the project axes (project north if set, else grid). */
function orthoSnap(from, to) {
  const r = ($('local-origin').checked ? align.rot : 0) * Math.PI / 180;
  const ex = [Math.cos(r), -Math.sin(r)], ey = [Math.sin(r), Math.cos(r)];
  const dx = to[0] - from[0], dy = to[1] - from[1];
  let u = dx * ex[0] + dy * ex[1], v = dx * ey[0] + dy * ey[1];
  if (Math.abs(u) >= Math.abs(v)) v = 0; else u = 0;
  return [from[0] + u * ex[0] + v * ey[0], from[1] + u * ex[1] + v * ey[1]];
}

/** Move the feature (or one of its handles) being dragged so the grabbed point follows xy (Shift = orthogonal). */
function dzEditMove(xy, shift = false) {
  const ed = dz.edit, f = dz.design.feature(ed.id);
  if (!f) return;
  if (ed.handle === 'rot') {
    const M = dzAffine(dz.site);
    ed.cursorS = toScreen(M, ...xy);
    let deg = bearingOf(ed.pivot, xy) - bearingOf(ed.pivot, ed.from);
    deg = ((deg + 540) % 360) - 180;
    if (shift) deg = Math.round(deg / 15) * 15;
    if (!ed.moved && Math.abs(deg) < 0.05) return;
    if (!ed.moved) { dz.design.checkpoint(); ed.moved = true; }
    ed.angle = deg;
    const r = rotateFeature(ed.geom0, ed.p0, f.type, ed.pivot, deg);
    f.geom = r.geom;
    if (r.p) f.p = { ...f.p, ...r.p };
    dz.design.stale = true;
    return;
  }
  if (shift) {
    const g = ed.geom0;
    if (ed.handle < 0) xy = orthoSnap(ed.from, xy);
    else if (f.type !== 'pad' && g.pts) xy = orthoSnap(g.pts[ed.handle === 0 ? 1 : ed.handle - 1], xy);
    else if (f.type !== 'pad') xy = orthoSnap(ed.handle === 0 ? g.b : g.a, xy);
    else if (g.shape === 'poly') xy = orthoSnap(g.pts[(ed.handle - 1 + g.pts.length) % g.pts.length], xy);
  }
  const dx = xy[0] - ed.from[0], dy = xy[1] - ed.from[1];
  if (!ed.moved && Math.hypot(dx, dy) < 1e-9) return;
  if (!ed.moved) { dz.design.checkpoint(); ed.moved = true; }
  const g0 = ed.geom0;
  let geom;
  const sh = f.type === 'pad' ? (g0.shape || 'rect') : g0.pts ? 'poly' : null;
  if (sh === 'poly') {
    geom = ed.handle < 0 ? { pts: g0.pts.map(q => [q[0] + dx, q[1] + dy]) } : { pts: g0.pts.map((q, i) => (i === ed.handle ? xy : q.slice())) };
  } else if (sh === 'circle') {
    if (ed.handle === 1) geom = { r: Math.max(Math.hypot(xy[0] - g0.c[0], xy[1] - g0.c[1]), dz.site.grid.s) };
    else geom = { c: [g0.c[0] + dx, g0.c[1] + dy] };
  } else if (ed.handle < 0) geom = { a: [g0.a[0] + dx, g0.a[1] + dy], b: [g0.b[0] + dx, g0.b[1] + dy] };
  else if (sh === 'rect') {
    const cs = Design.padCorners(g0, f.p.rot);
    geom = { a: cs[(ed.handle + 2) % 4], b: xy }; // opposite corner stays put
  } else geom = ed.handle === 0 ? { a: xy } : { b: xy };
  f.geom = { ...f.geom, ...geom };
  dz.design.stale = true;
}

map.on('mousemove', e => {
  if (dz.mode !== 'design' || !dz.design || dz.pan || dzIn3d()) return;
  dzMove(dzEvMap(e));
});
function dzMove(ev) {
  const xy = ev.xy, shift = ev.shift;
  dz.cursor = dz.poly && shift ? orthoSnap(dz.poly.pts.at(-1), xy) : xy;
  if (dz.tool === 'trees' || dz.tool === 'bldgs') { dzTreeMove(ev); dzReadout(xy); return; }
  if (dz.stroking) dzStrokeTo(xy);
  else if (dz.drawing) dzDrawTo(dz.drawing, xy, shift);
  else if (dz.edit) dzEditMove(xy, shift);
  else if (dz.design.features.length) {
    const hit = dzHit(ev.cp), el = dzIn3d() ? v3.el : map.getContainer();
    el.classList.toggle('over-handle', !!hit && hit.handle >= 0);
    el.classList.toggle('over-rotate', !!hit && hit.handle === 'rot');
    el.classList.toggle('over-feature', !!hit && hit.handle < 0 && (hit.edge || SHAPES.includes(dz.tool) || dz.tool === 'select' || dz.fromSelect));
  }
  dzReadout(xy);
  dzRefresh();
  if (dzIn3d() && (dz.stroking || dz.edit?.moved)) dz3dLive();
}
map.on('mouseout', () => { if (dz.mode === 'design') { dz.cursor = null; dzDraw(); } });

/** Close the polygon pad being clicked out (needs 3+ distinct corners). */
function dzFinishPoly() {
  const pts = [];
  for (const q of dz.poly?.pts || []) if (!pts.length || Math.hypot(q[0] - pts.at(-1)[0], q[1] - pts.at(-1)[1]) > dz.site.grid.s / 2) pts.push(q);
  const kind = dz.poly?.kind || 'pad';
  dz.poly = null;
  if (kind !== 'pad') {
    if (pts.length < 2) { setStatus(`A ${FEATURE_NAMES[kind].toLowerCase()} needs at least 2 points.`, true); dzDraw(); return; }
    const f = dz.design.addFeature(kind, { pts, smooth: dz.params.path === 'curve' && pts.length > 2 }, dzShapeParams(kind));
    dzSelect(f.id);
    dzAfterChange();
    return;
  }
  if (pts.length > 2 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < dz.site.grid.s / 2) pts.pop();
  if (pts.length < 3) { setStatus('A polygon pad needs at least 3 corners.', true); dzDraw(); return; }
  const f = dz.design.addFeature('pad', { shape: 'poly', pts, smooth: !!dz.params.psmooth }, dzShapeParams('pad'));
  dzPondDepth(f);
  dzSelect(f.id);
  dzAfterChange();
  if (!Number.isFinite(f.p.elev)) { setStatus(`Pad ${f.out?.elev?.toFixed(2)} (ground at its centre)`); { const el = dzPop.hidden ? $('dz-pelev') : dzPop.querySelector('[data-k="elev"]'); el?.focus(); el?.select?.(); } }
}
map.on('dblclick', () => { if (dz.mode === 'design' && dz.poly) dzFinishPoly(); });

document.addEventListener('mouseup', e => {
  if (e.button !== 0 || dzIn3d()) return;
  let xy = null;
  if ((dz.drawing || dz.edit) && dz.site) { try { xy = dz.drawing ? dzGridXY(dzNative(e), e.altKey) : dzNative(e); } catch { xy = null; } }
  dzUp(xy, e.shiftKey);
});
function dzUp(xy, shift) {
  if (dz.tstroke) { dzTreeUp(); return; }
  // Shapes end exactly where the button is released (not at the last mouse-move).
  if ((dz.drawing || dz.edit) && dz.site && xy?.every(Number.isFinite)) {
    if (dz.drawing) dzDrawTo(dz.drawing, xy, shift);
    else dzEditMove(xy, shift);
  }
  if (dz.stroking) {
    dz.stroking = false; dz.last = null;
    if (dz.design.end()) dzAfterChange();
  } else if (dz.drawing) {
    const d = dz.drawing;
    dz.drawing = null;
    const L = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
    if (L < dz.site.grid.s * 2) { dzDraw(); return; }
    if (d.kind === 'pad' && d.shape === 'rect') {
      const cs = Design.padCorners({ a: d.a, b: d.b }, dzDrawRot(d));
      if (Math.hypot(cs[1][0] - cs[0][0], cs[1][1] - cs[0][1]) < dz.site.grid.s || Math.hypot(cs[3][0] - cs[0][0], cs[3][1] - cs[0][1]) < dz.site.grid.s) { dzDraw(); return; }
    }
    const f = dz.design.addFeature(d.kind, drawingGeom(d), d.kind === 'pad' ? { ...dzShapeParams('pad'), rot: dzDrawRot(d) % 360 } : dzShapeParams(d.kind));
    if (d.kind === 'pad') dzPondDepth(f);
    dzSelect(f.id);
    dzAfterChange();
    if (d.kind === 'pad' && !Number.isFinite(f.p.elev)) { setStatus(`Pad ${f.out?.elev?.toFixed(2)} (ground at its centre)`); { const el = dzPop.hidden ? $('dz-pelev') : dzPop.querySelector('[data-k="elev"]'); el?.focus(); el?.select?.(); } }
  } else if (dz.edit) {
    const moved = dz.edit.moved;
    dz.edit = null;
    if (moved) { dz.design.rebuild(); dzAfterChange(); }
  }
}

map.on('move zoom resize viewreset', () => { if (dzShown()) dzDraw(); });
map.on('zoomstart', () => { if (dz.mode === 'design') dzCanvas.style.visibility = 'hidden'; });
map.on('zoomend', () => { dzCanvas.style.visibility = ''; if (dzShown()) dzDraw(); });
const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range' && e.target.type !== 'checkbox' && e.target.type !== 'radio';
/** A typed length (site units, or feet-inches) → native, or null. Same forms as Sketch: 24'6" · 24-6 · 24.5 · 6". */
function dzParseLen(t) {
  t = String(t).trim(); if (!t) return null;
  const fi = t.match(/^(\d+(?:\.\d+)?)\s*(?:'|ft)\s*(?:(\d+(?:\.\d+)?)\s*(?:"|in)?)?$/) || t.match(/^(\d+)-(\d+(?:\.\d+)?)"?$/), io = t.match(/^(\d+(?:\.\d+)?)\s*(?:"|in)$/);
  const out = v => v / dz.site.toOut;
  const ftToOut = ft => (dz.site.units === 'm' ? ft * 0.3048 : ft);
  if (fi) return out(ftToOut(Number(fi[1]) + (fi[2] ? Number(fi[2]) / 12 : 0)));
  if (io) return out(ftToOut(Number(io[1]) / 12));
  const v = Number(t); return Number.isFinite(v) ? out(v) : null;
}
/** Place the next point of a clicked line / outline from the typed length and optional ,angle (° CCW from east). */
function dzTypedPoint() {
  const raw = (dz.typed || '').trim(); dz.typed = '';
  if (!dz.poly?.pts.length || !raw) return;
  const [ls, as] = raw.split(/[<,]/), L = dzParseLen(ls);
  if (!L || L <= 0) return;
  const last = dz.poly.pts.at(-1);
  let ux, uy;
  if (as != null && as.trim() !== '' && Number.isFinite(Number(as))) { const a = Number(as) * Math.PI / 180; ux = Math.cos(a); uy = Math.sin(a); }
  else { const h = dz.cursor || last, Lh = Math.hypot(h[0] - last[0], h[1] - last[1]); if (Lh < 1e-9) return; ux = (h[0] - last[0]) / Lh; uy = (h[1] - last[1]) / Lh; }
  dz.poly.pts.push([last[0] + ux * L, last[1] + uy * L]);
}
document.addEventListener('keydown', e => {
  if (dz.mode !== 'design') return;
  if (dz.poly && !typing(e) && !e.ctrlKey && !e.metaKey && !e.altKey && (/^[0-9.'"<,-]$/.test(e.key) || (dz.typed && ['Backspace', 'Enter', 'Escape'].includes(e.key)))) {
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') dz.typed = '';
    else if (e.key === 'Backspace') dz.typed = dz.typed.slice(0, -1);
    else if (e.key === 'Enter') dzTypedPoint();
    else dz.typed = (dz.typed || '') + e.key;
    dzDraw(); if (dz.cursor) dzReadout(dz.cursor);
    return;
  }
  if (e.key === 'Escape') { if (dz.poly) { dz.poly = null; dzDraw(); } else if (dz.drawing) { dz.drawing = null; dzDraw(); } else if (dz.sel) { dz.sel = null; if (dz.fromSelect) { dz.tool = 'select'; dz.fromSelect = false; } dzApplyTool(); dzFeatureList(); } if (typing(e)) e.target.blur(); return; }
  if (typing(e)) { if (e.key === 'Enter') e.target.blur(); return; }
  if (e.code === 'Space' && !dz.spaceDown) { dz.spaceDown = true; dzApplyTool(); e.preventDefault(); return; }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !dz.poly && !dz.drawing) {
    if (e.key.toUpperCase() === 'V' && dz.design) { e.preventDefault(); mtDz.select.click(); return; }
    if (e.key.toLowerCase() === 'z' && dz.design) { e.preventDefault(); sketch.toggleGrid(); return; }
  }
  if (dz.poly && e.key === 'Enter') { e.preventDefault(); dzFinishPoly(); return; }
  if (dz.poly && e.key === 'Backspace') { e.preventDefault(); dz.poly.pts.pop(); if (!dz.poly.pts.length) dz.poly = null; dzDraw(); return; }
  if ((e.key === 'Delete' || e.key === 'Backspace') && dz.sel) { e.preventDefault(); if (dz.design.removeFeature(dz.sel)) { dz.sel = null; dzApplyTool(); dzAfterChange(); } return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey ? dz.design?.doRedo() : dz.design?.doUndo()) dzAfterChange(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); if (dz.design?.doRedo()) dzAfterChange(); return; }
  if (e.key === '[' || e.key === ']') {
    const p = dz.params, mn = Number($('dz-size').min), mx = Number($('dz-size').max);
    p.size = Math.max(mn, Math.min(mx, Math.round(p.size * (e.key === ']' ? 1.2 : 1 / 1.2)) || mn));
    saveDzParams(); dzSyncUi(); dzApplyTool();
  }
});
document.addEventListener('keyup', e => { if (e.code === 'Space' && dz.spaceDown) { dz.spaceDown = false; dzApplyTool(); } });

// ----- Design files: save / open (.json), into the project folder when one is chosen -----
function dzFileData() {
  const site = dz.site, des = dz.design, b = state.rect.getBounds();
  return JSON.stringify({
    app: 'contours-to-revit', kind: 'site-design', version: 2, saved: new Date().toISOString(), tool: VERSION,
    key: designKey(site.grid, site.zone.code),
    site: { rect: [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]], poly: sitePolyLL(), zone: site.zone.code, units: site.units, spacing: site.spacingOut, interval: site.interval },
    grid: { x0: site.grid.x0, y0: site.grid.y0, s: site.grid.s, nx: site.grid.nx, ny: site.grid.ny },
    features: des.serialize().features, brush: f32ToB64(des.brush), treesOut: [...des.treesOut], treesKeep: [...des.treesKeep],
  });
}
$('dz-save').addEventListener('click', async () => {
  if (!dz.design) { setStatus('No site design yet'); return; }
  let toFolder = false;
  try { toFolder = await folderReady(); } catch { toFolder = false; }
  const data = dzFileData();
  try {
    if (toFolder) { const name = await writeToFolder('design', data, 'application/json'); setStatus(`Design saved to “${folder.handle.name}”: ${name}.`); }
    else { saveBlob(`${baseName(dz.site)}_design.json`, data, 'application/json'); setStatus('Design file downloaded.'); }
  } catch (err) { setStatus(`Couldn't save the design: ${err.message}`, true); }
});
$('dz-open').addEventListener('click', () => $('dz-file').click());
$('dz-file').addEventListener('change', async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  let d;
  try { d = JSON.parse(await file.text()); } catch { setStatus('That file isn\'t a design file.', true); return; }
  if (d?.kind !== 'site-design' || !d.brush) { setStatus('That file isn\'t a Contours to Revit design.', true); return; }
  const saved = { v: 2, brush: b64ToF32(d.brush), features: d.features || [], treesOut: d.treesOut || [], treesKeep: d.treesKeep || [] };
  if (state.result) await dzEnsure();   // (now opened from the project menu, from any mode)
  if (dz.site && dz.design && d.key === designKey(dz.site.grid, dz.site.zone.code)) {
    dz.design.checkpoint();
    dz.design.load(saved);
    dz.sel = null;
    dzAfterChange();
    setStatus(`Opened “${file.name}”.`);
    return;
  }
  // Different (or no) site: keep the design for that site, put its boundary and settings back, and ask to generate.
  await idb.set(d.key, saved);
  const s = d.site || {};
  if (s.units) { const r = document.querySelector(`input[name="units"][value="${s.units}"]`); if (r) { r.checked = true; fillUnitOptions(); } }
  if (s.spacing != null) $('spacing').value = String(s.spacing);
  if (s.interval != null) $('interval').value = String(s.interval);
  if (s.zone) $('zone').value = String(s.zone);
  saveSettings();
  if (s.rect) {
    drawn.clearLayers();
    state.rect = boundaryLayer(s.rect, s.poly);
    drawn.addLayer(state.rect);
    saveRect();
    saveRect();
    map.fitBounds(state.rect.getBounds(), { padding: [30, 30] });
    onSiteChanged(true);
  }
  setMode('existing');
  setStatus(`“${file.name}” is for a different site — its boundary and settings are restored; the design opens in Site design after the survey.`);
});

// ----- New-construction exports -----
function dzDeltaAt(x, y) {
  const g = dz.site.grid, des = dz.design;
  const cx = Math.min(Math.max(x, g.x0), g.x0 + (g.nx - 1) * g.s - 1e-6), cy = Math.min(Math.max(y, g.y0), g.y0 + (g.ny - 1) * g.s - 1e-6);
  const v = des.sample(des.delta, cx, cy);
  return Number.isFinite(v) ? v : 0;
}

function makeNewDxf(site, v) {
  const des = dz.design;
  if (!des || dz.site !== site) throw new Error('open the Site design tab first');
  const d = new Dxf(site.units, datumOf(site));
  const pg = des.grid();
  const prop = contourLines(pg, dzLevels(pg));
  addContours(d, site, [], v.labels !== false, prop, { majr: 'C-TOPO-PROP-MAJR', minr: 'C-TOPO-PROP-MINR', text: 'C-TOPO-PROP-TEXT', cMaj: 30, cMin: 7, cTxt: 7 });
  if ($('dz-dxf-exist').checked) addContours(d, site, [], false, site.contours, { majr: 'C-TOPO-EXST-MAJR', minr: 'C-TOPO-EXST-MINR', text: 'C-TOPO-EXST-TEXT', cMaj: 252, cMin: 253, cTxt: 252 });
  const h = labelHeight(site), g = site.grid;
  const P = (x, y, z) => [...outXY(site, x, y), z];
  const zAt = (x, y) => { const z = des.proposedAt(x, y); return Number.isFinite(z) ? z : site.pStats.min; };
  // Trees the design removes: crown outline and × on a demolition layer, at the existing ground.
  const rmT = (site.context?.trees || []).filter(t => treesRemoved().has(treeKey(t)));
  const rmBl = shownBuildings(site).filter(b => bldgsRemoved().has(bldgKey(b)));
  if (rmBl.length) {
    d.layer('A-BLDG-DEMO', 1);
    for (const b of rmBl) d.polyline3d('A-BLDG-DEMO', b.ring.map(([x, y]) => P(x, y, b.base)), true);
  }
  if (rmT.length) {
    d.layer('L-PLNT-TREE-DEMO', 1);
    for (const t of rmT) {
      d.polyline3d('L-PLNT-TREE-DEMO', Array.from({ length: 16 }, (_, k) => P(t.x + t.r * Math.cos(k / 16 * 2 * Math.PI), t.y + t.r * Math.sin(k / 16 * 2 * Math.PI), t.z)), true);
      const xr = t.r * 0.62;
      d.polyline3d('L-PLNT-TREE-DEMO', [P(t.x - xr, t.y - xr, t.z), P(t.x + xr, t.y + xr, t.z)]);
      d.polyline3d('L-PLNT-TREE-DEMO', [P(t.x - xr, t.y + xr, t.z), P(t.x + xr, t.y - xr, t.z)]);
    }
  }
  if (des.changed) {
    // Limits of grading where the change is at least 0.05 (output units), draped on the proposed surface.
    const mag = { ...g, z: des.delta.map(Math.abs) };
    d.layer('C-GRAD-LIMT', 1);
    for (const c of contourLines(mag, [0.05])) for (const line of c.lines) d.polyline3d('C-GRAD-LIMT', line.map(([x, y]) => P(x, y, zAt(x, y))));
    let iMax = 0, iMin = 0;
    des.delta.forEach((dv, k) => { if (dv > des.delta[iMax]) iMax = k; if (dv < des.delta[iMin]) iMin = k; });
    d.layer('C-GRAD-TEXT', 1);
    for (const [k, word] of [[iMax, 'FILL'], [iMin, 'CUT']]) {
      const dv = des.delta[k];
      if (Math.abs(dv) < 0.05) continue;
      const x = g.x0 + (k % g.nx) * g.s, y = g.y0 + Math.floor(k / g.nx) * g.s;
      d.text('C-GRAD-TEXT', ...P(x, y, des.z[k]), h * 0.8, `MAX ${word} ${Math.abs(dv).toFixed(2)}`);
    }
  }
  // Features
  for (const f of des.features) {
    const o = f.out;
    if (!o) continue;
    if (f.type === 'pad') {
      d.layer('C-PAD', 4).layer('C-PAD-TEXT', 4);
      d.polyline3d('C-PAD', o.outline.map(([x, y]) => P(x, y, o.elev)), true);
      const [cx, cy] = centroidOf(o.outline);
      const q = pondOf(f), t = q ? `POND BTM EL ${o.elev.toFixed(2)}  WS EL ${q.wse.toFixed(2)}` : `PAD EL ${o.elev.toFixed(2)}`;
      d.text('C-PAD-TEXT', ...P(cx, cy, o.elev), h, t);
    } else if (f.type === 'wall') {
      d.layer('C-WALL', 7).layer('C-WALL-TEXT', 7);
      const [a, b] = [f.geom.a, f.geom.b];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, hw = f.p.thick / 2 / site.toOut;
      const [ta, tb] = [o.ends[0].tw, o.ends[2].tw];
      const ring = [[a[0] - uy * hw, a[1] + ux * hw, ta], [b[0] - uy * hw, b[1] + ux * hw, tb], [b[0] + uy * hw, b[1] - ux * hw, tb], [a[0] + uy * hw, a[1] - ux * hw, ta]];
      d.polyline3d('C-WALL', ring.map(([x, y, z]) => P(x, y, z)), true);
      const m = o.ends[1], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
      const ang = Math.atan2(...(() => { const [p1, p2] = [outXY(site, ...a), outXY(site, ...b)]; return [p2[1] - p1[1], p2[0] - p1[0]]; })()) * 180 / Math.PI;
      const up = ang > 90 || ang < -90 ? ang + 180 : ang;
      const e0 = o.ends[0], e2 = o.ends[2];
      const rg = k => Math.abs(e0[k] - e2[k]) > 0.005 ? `${e0[k].toFixed(2)}-${e2[k].toFixed(2)}` : m[k].toFixed(2);
      const what = f.p.elevMode === 'set' ? 'RETAINING WALL' : `${f.p.height}' ${f.p.mode === 'cut' ? 'CUT' : 'FILL'} WALL`;
      d.text('C-WALL-TEXT', ...P(mx, my, m.tw), h * 0.7, `TW ${rg('tw')} / BW ${rg('bw')}  (${what}, ${f.p.thick}' THK)`, up);
      // Top / bottom of wall at each end.
      for (const [pt, en] of [[a, e0], [b, e2]]) d.text('C-WALL-TEXT', ...P(pt[0], pt[1], en.tw), h * 0.55, `TW ${en.tw.toFixed(2)} BW ${en.bw.toFixed(2)}`, up);
    } else {
      // Slope runs and swales: 3D centre line along the path (flowline for swales), arrow at the low end, label.
      const swale = f.type === 'swale';
      const pts = Design.pathPoints(f.geom);
      const z0 = swale ? o.fA : o.zA, z1 = swale ? o.fB : o.zB;
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const tot = cum.at(-1) || 1, zAt = i => z0 + (z1 - z0) * cum[i] / tot;
      const [ly, lt] = swale ? ['C-SWAL-FLOW', 'C-SWAL-TEXT'] : ['C-GRAD-ARRW', 'C-GRAD-ARRW-TEXT'];
      d.layer(ly, swale ? 150 : 5).layer(lt, swale ? 150 : 5);
      d.polyline3d(ly, pts.map((q, i) => P(q[0], q[1], zAt(i))));
      const b = pts.at(-1), a = pts.at(-2), L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, ah = h * 1.5 / site.toOut;
      d.polyline3d(ly, [P(b[0] - ux * ah - uy * ah * 0.5, b[1] - uy * ah + ux * ah * 0.5, z1), P(...b, z1), P(b[0] - ux * ah + uy * ah * 0.5, b[1] - uy * ah - ux * ah * 0.5, z1)]);
      if (swale) {
        // Top of bank both sides, draped on the proposed surface.
        d.layer('C-SWAL-BANK', 150);
        const hw = f.p.width / 2 / site.toOut;
        for (const sgn of [1, -1]) d.polyline3d('C-SWAL-BANK', pts.map((q, i) => {
          const pa = pts[Math.max(0, i - 1)], pb = pts[Math.min(pts.length - 1, i + 1)];
          const LL = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]) || 1;
          const x = q[0] - (pb[1] - pa[1]) / LL * hw * sgn, y = q[1] + (pb[0] - pa[0]) / LL * hw * sgn;
          return P(x, y, zAt(i) + o.depth);
        }));
      }
      const mid = pathMid(pts);
      const [p1, p2] = [outXY(site, 0, 0), outXY(site, mid.dir[0], mid.dir[1])];
      let ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) * 180 / Math.PI;
      if (ang > 90 || ang < -90) ang += 180;
      const DL = Math.hypot(...mid.dir) || 1, nx = -mid.dir[1] / DL, ny = mid.dir[0] / DL;
      const pct = `${swale ? '' : { exact: '', max: 'MAX ', min: 'MIN ' }[f.p.mode || 'exact']}${(f.p.slope * 100).toFixed(2).replace(/\.?0+$/, '')}%`;
      const txt = swale ? `SWALE ${pct}  FL ${z0.toFixed(2)} TO ${z1.toFixed(2)}  (${f.p.width}' W x ${f.p.depth}' D)` : pct;
      d.text(lt, ...P(mid.pt[0] + nx * h / site.toOut, mid.pt[1] + ny * h / site.toOut, (z0 + z1) / 2), h * 0.7, txt, ang);
      if (swale) for (const [q, z] of [[pts[0], z0], [b, z1]]) d.text(lt, ...P(q[0], q[1], z), h * 0.55, `FL ${z.toFixed(2)}`, ang);
    }
  }
  // The Sketch (homes, blocks, roads, walks, lots, beds, trees, utilities) on its own layers, draped on the proposed grade.
  for (const it of sketch.dxfItems()) {
    d.layer(it.layer, it.color);
    if (it.text) {
      let [x, y] = it.pts[0], ang = 0;
      if (it.dir) { x -= it.dir[1] * h * 0.5 / site.toOut; y += it.dir[0] * h * 0.5 / site.toOut; const p = outXY(site, x, y), q = outXY(site, x + it.dir[0], y + it.dir[1]); ang = Math.atan2(q[1] - p[1], q[0] - p[0]) * 180 / Math.PI; if (ang > 90 || ang <= -90) ang += 180; }
      d.text(it.layer, ...P(x, y, zAt(x, y)), h * 0.6, it.text, ang); continue;
    }
    if (it.pts.length >= 2) d.polyline3d(it.layer, it.pts.map(([x, y]) => P(x, y, zAt(x, y))), it.closed);
  }
  return d.toString();
}

function makeNewCsv(site) {
  if (!dz.design || dz.site !== site) throw new Error('open the Site design tab first');
  const { pts } = site;
  const rows = [];
  for (let j = 0; j < pts.ny; j++) for (let i = 0; i < pts.nx; i++) {
    const zv = pts.z[j * pts.nx + i];
    if (Number.isNaN(zv)) continue;
    const x = pts.x0 + i * pts.s, y = pts.y0 + j * pts.s;
    const [ox, oy] = outXY(site, x, y);
    rows.push(`${ox.toFixed(3)},${oy.toFixed(3)},${(zv + dzDeltaAt(x, y) - datumOf(site)).toFixed(3)}`);
  }
  return rows.join('\r\n') + '\r\n';
}
MAKERS.newDxf = (s, v) => ({ name: `${baseName(s)}_new.dxf`, data: makeNewDxf(s, v), type: 'application/dxf' });
MAKERS.newCsv = (s, v) => ({ name: `${baseName(s)}_new_points.csv`, data: makeNewCsv(s), type: 'text/csv' });

// =====================================================================================================
// ---------- Projects: named, saved work sessions kept in this browser (IndexedDB) ----------
// =====================================================================================================
// Saving is manual: Save overwrites the open project, Save as new makes another. Changes since the last save are
// flagged in the bar. Opening another project first offers to save the current work, then zooms to the project.
/** Refresh the options strip soon (safe to call before it exists). */
var optQ = 0, optSiteKey = null;
function optLater() { if (!optQ) optQ = requestAnimationFrame(() => { optQ = 0; try { optRender(); } catch { /* (not set up yet) */ } }); }
var PROJ = { current: null, list: [], dirty: false, opening: false, savedAt: null, confirmDel: null, renaming: null, pending: null, recover: null };

async function projLoadList() {
  try { PROJ.list = (await idb.get('projects')) || []; } catch { PROJ.list = []; }
  PROJ.list.sort((a, b) => (b.updated || '').localeCompare(a.updated || ''));
  return PROJ.list;
}
async function projStoreList() { try { await idb.set('projects', PROJ.list); } catch { /* ignore */ } }
const projDataKey = id => `project:${id}`;

/** Everything needed to put the work back. */
function projSnapshot() {
  const b = state.rect?.getBounds();
  const c = map.getCenter();
  const site = state.result;
  const des = dz.design && dz.site === site ? dz.design : null;
  return {
    rect: b ? [[b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]] : null,
    poly: sitePolyLL(),
    settings: store.get(),
    origin: state.origin ? { ...state.origin } : null,
    align: { ...align },
    layers: { ...visibility },
    prefix: folder.prefix,
    mode: dz.mode === 'sketch' ? skTab() : dz.mode,
    view: { lat: c.lat, lng: c.lng, zoom: map.getZoom() },
    designKey: des ? designKey(site.grid, site.zone.code) : null,
    design: des && des.edited ? des.serialize() : null,
    summary: des ? { features: des.features.length } : null,
    sketch: JSON.parse(JSON.stringify(sketch.model)),
    options: OPTS.exportAll(),
    present: pres.zone || north.on ? { zone: pres.zone ? JSON.parse(JSON.stringify(pres.zone)) : null, north: { on: north.on, at: north.at, epsg: north.epsg, color: north.color, lift: north.lift } } : null,
  };
}

/** Something changed since the last save or open. */
function projTouch() {
  if (!PROJ || PROJ.opening) return;
  if (!PROJ.dirty) { PROJ.dirty = true; projRender(); }
}

/** Write the current work into project `id` (manual save / overwrite). */
async function projWrite(id) {
  const meta = PROJ.list.find(p => p.id === id);
  if (!meta) return;
  const snap = projSnapshot();
  // A design not yet loaded in this session (site not generated since opening): keep the saved one.
  if (!snap.designKey && PROJ.current === id) {
    const old = await idb.get(projDataKey(id)).catch(() => null);
    if (old?.designKey && JSON.stringify(old.rect) === JSON.stringify(snap.rect)) { snap.designKey = old.designKey; snap.design = old.design; snap.summary = old.summary; }
  }
  await idb.set(projDataKey(id), snap).catch(() => {});
  meta.updated = new Date().toISOString();
  meta.place = state.rect ? fmtLatLon(state.rect.getBounds().getCenter().lat, state.rect.getBounds().getCenter().lng) : '';
  meta.rect = snap.rect;
  meta.features = snap.summary?.features ?? meta.features ?? 0;
  await projStoreList();
  PROJ.current = id;
  try { localStorage.setItem('c2r-project', id); } catch { /* ignore */ }
  PROJ.dirty = false;
  PROJ.savedAt = new Date();
  projRender();
}

async function projSaveAs(name) {
  name = (name || '').trim() || `Site ${new Date().toLocaleDateString()}`;
  await projLoadList();
  const id = `p${Date.now().toString(36)}`;
  PROJ.list.unshift({ id, name, created: new Date().toISOString(), updated: new Date().toISOString(), place: '', features: 0 });
  await projWrite(id);
  setStatus(`Saved as project “${name}”.`);
}

async function projSave() {
  const meta = PROJ.list.find(p => p.id === PROJ.current);
  if (!meta) return;
  await projWrite(meta.id);
  setStatus(`Saved “${meta.name}”.`);
}

/** Ask what to do with unsaved work before leaving it. Resolves to true to continue, false to cancel. */
function projAskSave(nextLabel) {
  if (!PROJ.dirty || !state.rect) return Promise.resolve(true);
  const meta = PROJ.list.find(p => p.id === PROJ.current);
  const box = $('proj-ask');
  box.innerHTML = `<div class="pa-title">Save your current work first?</div>
    <p class="pa-text">You have unsaved changes${meta ? ` to “${escapeHtml(meta.name)}”` : ''}. ${escapeHtml(nextLabel)}</p>
    <div class="proj-save-row"><input type="text" class="pa-name" placeholder="New project name" spellcheck="false"><button type="button" class="btn" data-a="new">Save as new</button></div>
    <div class="pa-btns">${meta ? `<button type="button" class="btn" data-a="over">Overwrite “${escapeHtml(meta.name)}”</button>` : ''}<button type="button" class="btn btn-quiet" data-a="skip">Don't save</button><button type="button" class="btn btn-quiet" data-a="cancel">Cancel</button></div>`;
  box.hidden = false;
  box.querySelector('.pa-name').focus();
  return new Promise(resolve => {
    const done = async a => {
      if (a === 'new') await projSaveAs(box.querySelector('.pa-name').value);
      if (a === 'over' && meta) await projWrite(meta.id);
      box.hidden = true;
      resolve(a !== 'cancel');
    };
    box.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => done(b.dataset.a)));
    box.querySelector('.pa-name').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done('new'); if (e.key === 'Escape') done('cancel'); });
  });
}

async function projOpen(id) {
  const meta = PROJ.list.find(p => p.id === id);
  const snap = await idb.get(projDataKey(id)).catch(() => null);
  if (!meta || !snap) { setStatus('That project could not be opened.', true); return; }
  PROJ.opening = true;
  PROJ.current = id;
  try { localStorage.setItem('c2r-project', id); } catch { /* ignore */ }
  try {
    if (pick.active) stopPick();
    if (dz.mode === 'design' || dz.mode === 'sketch' || dz.mode === 'diagram') setMode('existing');
    sketchPending = snap.sketch || null;
    if (snap.present?.north) { Object.assign(north, { on: !!snap.present.north.on, at: snap.present.north.at || null, epsg: snap.present.north.epsg || null, color: snap.present.north.color || '#ffffff', lift: Number(snap.present.north.lift) || 0 }); northStore(); northUi(); }
    pres.trace = null; pres.edit = null; pres.pick = null; pres.zone = snap.present?.zone || null; presZoneStore(); presUi();
    // Design: stored under its key, and kept as "pending" so it can be fitted to a slightly different grid.
    PROJ.pending = snap.designKey && snap.design ? { key: snap.designKey, design: snap.design } : null;
    if (PROJ.pending) await idb.set(snap.designKey, snap.design);
    store.set(snap.settings || {});
    restoreSettings();
    state.origin = snap.origin || null; session.set('origin', state.origin);
    Object.assign(align, { rot: 0, datum: null, northRef: 'grid' }, snap.align || {}); saveAlign();
    $('rot-deg').value = String(align.rot || 0); $('datum').value = align.datum != null ? String(align.datum) : '';
    if (snap.layers) {
      Object.assign(visibility, snap.layers);
      state.keepLayers = true;
      try { localStorage.setItem('c2r-layers', JSON.stringify(visibility)); } catch { /* ignore */ }
      document.querySelectorAll('.layers-panel .lp-row').forEach(row => { row.querySelector('input').checked = !!visibility[row.dataset.key]; });
      lpSync();
    }
    if (snap.prefix) { folder.prefix = snap.prefix; $('folder-prefix').value = snap.prefix; try { localStorage.setItem('c2r-prefix', snap.prefix); } catch { /* ignore */ } updateFolderUi(); }
    drawn.clearLayers();
    state.result = null;
    sketch.onSite(null);
    for (const g of Object.values(state.mapGroups || {})) map.removeLayer(g);
    state.mapGroups = {};
    $('step-results').hidden = true;
    if (snap.rect) { state.rect = boundaryLayer(snap.rect, snap.poly); drawn.addLayer(state.rect); saveRect(); }
    else state.rect = null;
    saveRect();
    // Zoom to the project's extents.
    if (state.rect) map.fitBounds(state.rect.getBounds(), { padding: [30, 30], animate: false });
    else if (snap.view) map.setView([snap.view.lat, snap.view.lng], snap.view.zoom, { animate: false });
    await onSiteChanged(true);
    applyOrigin();
    PROJ.dirty = false;
    projRender();
    if (state.rect) {
      setStatus(`Opening “${meta.name}” — generating the site…`);
      $('generate').disabled = true;
      try { await generate(); } catch (err) { console.error(err); setStatus(`Opened “${meta.name}”, but generating failed: ${err.message || err}.`, true); }
      finally { $('generate').disabled = !state.rect; }
      if (state.result && snap.mode === 'design') { setMode('design'); await dzEnsure(); }
      if (state.result && ['sketch', 'planning', 'diagram'].includes(snap.mode)) setMode(snap.mode);
      if (state.result) setStatus(`Opened “${meta.name}”.`);
      OPTS.importAll(state.result ? snap.options : null);
    } else { OPTS.importAll(null); setStatus(`Opened “${meta.name}” (no site boundary yet).`); }
  } finally {
    PROJ.opening = false;
    PROJ.dirty = false;
    projRender();
  }
}

/** Click on a project: offer to save the current work, then open it (zooming to its extents). */
async function projRequestOpen(id) {
  const meta = PROJ.list.find(p => p.id === id);
  if (!meta) return;
  $('proj-menu').hidden = true;
  if (!(await projAskSave(`Opening “${meta.name}” replaces what's on the map.`))) return;
  await projOpen(id);
}

async function projDelete(id) {
  const meta = PROJ.list.find(p => p.id === id);
  PROJ.list = PROJ.list.filter(p => p.id !== id);
  await idb.set(projDataKey(id), undefined).catch(() => {});
  await projStoreList();
  if (PROJ.current === id) { PROJ.current = null; try { localStorage.removeItem('c2r-project'); } catch { /* ignore */ } }
  PROJ.confirmDel = null;
  projRender();
  if (meta) setStatus(`Deleted project “${meta.name}”. Your current work on the map is unchanged.`);
}

async function projRename(id, name) {
  const meta = PROJ.list.find(p => p.id === id);
  name = (name || '').trim();
  PROJ.renaming = null;
  if (meta && name) { meta.name = name; await projStoreList(); }
  projRender();
}

/** Leave the open project without saving (it stays as last saved); work continues as unsaved. */
function projDetach() {
  PROJ.current = null;
  try { localStorage.removeItem('c2r-project'); } catch { /* ignore */ }
  projRender();
}


// =====================================================================================================
// ---------- Options (iterations) and the live numbers strip on the map ----------
// =====================================================================================================
/** The take-off: every sketched item, plus the site design's earthwork, ponds, walls and swales (their components on or off
 *  for the whole plan, kept with the sketch). Quantities in ft / sf / cy whatever the site's units. */
function dzItems() {
  const site = state.result, out = [];
  if (site && dz.design && dz.site === site && designChanged()) {
    const m3 = site.units === 'm', toFt = m3 ? 1 / 0.3048 : 1, cy = v => (m3 ? v * 1.307951 : v / 27), comp = sketch.dzComp;      // earthwork comes in cf (ft sites) or m³
    const ew = dz.design.earthwork((site.grid.s * site.toOut) ** 2);
    if (ew.cut > 0 || ew.fill > 0) out.push({ cat: 'earth', o: { comp: comp.earth }, m: { cut: cy(ew.cut), fill: cy(ew.fill) } });
    for (const f of dz.design.features) {
      if (!f.out) continue;
      if (f.type === 'pad' && f.p.pond) { const q = pondOf(f); if (!q) continue; const poly = Design.padOutline(f.geom, f.p.rot); let P = 0; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) P += Math.hypot(poly[i][0] - poly[j][0], poly[i][1] - poly[j][1]); out.push({ cat: 'pond', o: { comp: comp.pond }, m: { sf: q.A * toFt * toFt, lf: P * site.toOut * toFt } }); }
      else if (f.type === 'wall' && f.out.ends && f.out.len > 0) { const h = f.out.ends.map(e => Math.max(0, e.tw - e.bw)), L = f.out.len * toFt; out.push({ cat: 'dwall', o: { comp: comp.dwall }, m: { lf: L, face: L * (h[0] + 4 * h[1] + h[2]) / 6 * toFt } }); }
      else if (f.type === 'swale' && f.out.len > 0) out.push({ cat: 'swale', o: { comp: comp.swale }, m: { lf: f.out.len * toFt } });
    }
  }
  return out;
}
function takeoffAll() { return sketch.quantities(dzItems()); }
/** Site design components turned off (so the cost table can offer them): [{ key, cat, id, label, unit, qty }]. */
function dzOffRows() {
  const m = new Map();
  for (const it of dzItems()) for (const c of componentsOf(it.cat, it.o)) {
    if (c.checked) continue; const q = Number(c.qty(it.m)) || 0; if (!q) continue;
    const key = `${it.cat}.${c.id}`, r = m.get(key) || { key, cat: it.cat, id: c.id, label: c.label, unit: c.unit, qty: 0 }; r.qty += q; m.set(key, r);
  }
  return [...m.values()];
}
/** Live numbers for the plan on the map. Quantities only — no costs until a cost table exists. */
function planMetrics() {
  const site = state.result, m = { u: site?.units || 'ft' };   // m.units is the home count
  if (!site) return m;
  // Site area: typed, else inside the property lines, else the surveyed area.
  const typedAc = sketch.runoff?.siteAc, propAc = (sketch.boundSf?.() || 0) / SQFT_PER_ACRE; m.acres = typedAc > 0 ? typedAc : propAc > 0 ? propAc : state.siteAcres || null; m.acTyped = typedAc > 0 || propAc > 0;
  if (dz.design && dz.site === site) {
    const ew = dz.design.earthwork((site.grid.s * site.toOut) ** 2);
    m.cut = ew.cut; m.fill = ew.fill; m.graded = dz.design.changed;
    m.features = dz.design.features.length;
    const ponds = dz.design.features.map(pondOf).filter(Boolean);
    if (ponds.length) { m.storage = ponds.reduce((a, q) => a + q.V, 0); const a = drainToPonds(); if (a != null) m.drain = a; }
  }
  try {
    const st = sketch.stats();
    const b = budget(takeoffAll(), sketch.costs, sketch.contingency);
    m.cost = b.priced ? b.total : null; m.unpriced = b.unpriced;
    m.tooClose = st.sepSet ? st.tooClose : null;
    m.fhOut = st.fhSet ? st.fhOut : null;
    m.sbOut = st.sbSet ? st.sbOut : null;
    // Hard surface and a Rational Method peak flow Q = C·i·A (cfs; A in acres) from the user's C and i — preliminary.
    const imp = sketch.imperviousSf();
    if (imp > 0 && m.acres) {
      m.impPct = Math.min(100, imp / (m.acres * SQFT_PER_ACRE) * 100);
      const r = sketch.runoff;
      if (site.units !== 'm' && [r.ci, r.cp, r.i].every(Number.isFinite)) { const f = m.impPct / 100; m.qPeak = (r.ci * f + r.cp * (1 - f)) * r.i * m.acres; }
      // Storage needed, preliminary: HEC-22 (FHWA-HIF-24-006, 4th ed., 2024) §10.3.1.3 Eq. 10.4, Vs = 0.5·ti·(qi − qo), ti = 2·tc.
      // qi = the peak Q above; qo = his allowed release, else C before × i × A. Every input is his.
      // Conveyance: each swale and storm line (with his n, a storm line also with inlets) against the Rational Q of the ground
      // draining to it — carried / checked. Drainage areas are worked out when the page is idle; until then the cell waits.
      if (m.qPeak != null && dz.design && dz.site === site) {
        const Cw = r.ci * (m.impPct / 100) + r.cp * (1 - m.impPct / 100), k = [];
        for (const f of dz.design.features) if (f.type === 'swale' && f.p.n > 0) { const c = swaleCapacity(f.p, false), A = c && catchOf(f); if (A) k.push([c.Q, Cw * r.i * A.area / SQFT_PER_ACRE, `Swale ${dz.design.features.filter(x => x.type === 'swale').indexOf(f) + 1}`]); }
        for (const t of sketch.drainChecks?.() || []) { const A = catchOf({ type: 'pts', ...t }); if (A) k.push([t.full, Cw * r.i * A.area / SQFT_PER_ACRE, t.name]); }
        if (k.length) m.conv = { n: k.length, ok: k.filter(([c, q]) => c >= q).length, short: k.filter(([c, q]) => c < q).map(x => x[2]) };
      }
      if (m.qPeak != null && r.tc > 0) { const qo = Number.isFinite(r.qo) ? r.qo : Number.isFinite(r.c0) ? r.c0 * r.i * m.acres : null; if (qo != null) { m.qOut = qo; m.vNeed = Math.max(0, 0.5 * (2 * r.tc * 60) * (m.qPeak - qo)); } }
    }
    const os = sketch.openSf?.() || 0; if (os > 0 && m.acres) m.openPct = Math.min(100, os / (m.acres * SQFT_PER_ACRE) * 100);
    const P = sketch.phases(); if (P.length > 1) m.phHomes = P.map(p => sketch.model.masses.filter(o => o.home && sketch.phaseOf(o) === p).length);
    { const c = new Map(); for (const q of sketch.model.masses) if (q.home) c.set(q.home, (c.get(q.home) || 0) + 1); if (c.size > 1) m.mix = [...c].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([t, n]) => `${t} ${n}`).join(' · '); }   // homes by type
    { const V = sketch.viewStats(); if (V.length) m.views = V; }
    { const W = sketch.walkStats?.(); if (W) m.walk = W; }
    { const T = sketch.timeline(), P = sketch.phases(); if (T.y != null || P.length > 1 || sketch.model.trees.some(t => t.d0 > 0 && t.g > 0) || Object.keys(sketch.lives).length) { m.year = T.y; m.built = sketch.builtHomes(); if (T.y != null) { const a = replacements().by.get(Math.round(T.y)) || []; if (a.length) { const c = a.reduce((t, x) => t + (x.cost || 0), 0); m.repl = `${a.length} replaced${c ? ` (${money(c)})` : ''}`; } } } }
    { const T = treeProtInfo(); if (T?.site_n) { m.treesN = T.site_n; m.treesKept = T.kept; m.protN = T.n; m.protReached = T.reached; m.plantedN = sketch.plantedCount();
      const hit = T.list.filter(z => z.hit), why = new Map(); for (const z of hit) for (const w of z.why) why.set(w, (why.get(w) || 0) + 1);
      m.treeTip = `Existing trees kept / on the site${m.plantedN ? ` · ${fmt(m.plantedN, 0)} new` : ''}${T.n ? ` · ${fmt(T.n, 0)} protected${hit.length ? `, ${fmt(hit.length, 0)} reached: ${[...why].slice(0, 4).map(([w, n]) => n > 1 ? `${w} ×${n}` : w).join(', ')}` : ', all clear'}` : ''}`; } }
    Object.assign(m, { units: st.units, beds: st.beds, gfa: st.gfa, prov: st.prov, pkStreet: st.street || 0, pkDrive: st.dwN || 0, req: st.req, acc: st.acc, accReq: st.accReq, blocks: sketch.model.masses.length });
  } catch { /* (before the sketch is set up) */ }
  return m;
}
const OPTS = createOptions({
  capture() {
    const site = state.result;
    const des = dz.design && dz.site === site && dz.design.edited ? dz.design.serialize() : null;
    return { design: des ? { ...des, brush: f32ToB64(des.brush) } : null, sketch: sketch.getPlan() };
  },
  apply(plan) {
    const site = state.result;
    if (dz.design && dz.site === site) {
      const d = plan?.design;
      let ok = false;
      if (d) { dz.design.checkpoint(); ok = dz.design.load({ ...d, brush: typeof d.brush === 'string' ? b64ToF32(d.brush) : d.brush }); }
      if (!ok) { dz.design.reset(); }
      dz.sel = null; dz.contourVer = -1;
      dzAfterChange();
    }
    sketch.setPlan(plan?.sketch || null);
  },
  metrics: planMetrics,
  /** The plan as it looks on the map now (grading + sketch overlays), 220 px wide, for Compare. */
  thumb() {
    let a = dzShown() && !dzCanvas.hidden ? dzCanvas : null; const b = sketch.overlayClean(), W = b.width, H = b.height; if (!W || !H) return null;
    // Cropped to what's drawn (sketch extent and the site design's features), on the overlays' own pixel grid.
    if (a && dz.sel) { const keep = dz.sel; dz.sel = null; dzDraw(); const c2 = document.createElement('canvas'); c2.width = a.width; c2.height = a.height; c2.getContext('2d').drawImage(a, 0, 0); dz.sel = keep; dzDraw(); a = c2; }   // no selection handles in the picture
    const P = [], e = sketch.extent?.(), cw = map.getContainer().clientWidth || W, k = W / cw, S = (x, y) => { try { const q = dzScr(x, y); return q.every(Number.isFinite) ? q : null; } catch { return null; } };
    if (e) P.push(S(e[0], e[1]), S(e[2], e[3]));
    if (dz.design && dz.site === state.result) for (const f of dz.design.features) for (const q of f.type === 'pad' ? Design.padOutline(f.geom, f.p.rot) : f.geom.pts || []) P.push(S(q[0], q[1]));
    const xs = P.filter(Boolean).map(q => q[0] * k), ys = P.filter(Boolean).map(q => q[1] * k); if (!xs.length) return null;
    const m = 20 * k, x0 = Math.max(0, Math.min(...xs) - m), y0 = Math.max(0, Math.min(...ys) - m), x1 = Math.min(W, Math.max(...xs) + m), y1 = Math.min(H, Math.max(...ys) + m), sw = x1 - x0, sh = y1 - y0; if (!(sw > 4 && sh > 4)) return null;
    const c = document.createElement('canvas'), w = 220, h = Math.max(60, Math.min(220, Math.round(w * sh / sw))); c.width = w; c.height = h;
    const g = c.getContext('2d'), sc = Math.min(w / sw, h / sh), ox = (w - sw * sc) / 2, oy = (h - sh * sc) / 2;
    g.fillStyle = '#20262b'; g.fillRect(0, 0, w, h); if (a) g.drawImage(a, x0, y0, sw, sh, ox, oy, sw * sc, sh * sc); g.drawImage(b, x0, y0, sw, sh, ox, oy, sw * sc, sh * sc);
    return c.toDataURL('image/jpeg', 0.8);
  },
  changed() { projTouch(); optRender(); },
});

const optEl = document.createElement('div');
optEl.className = 'mstrip';
optEl.id = 'mstrip';
optEl.hidden = true;
optEl.innerHTML = `<div class="opt-chips" id="opt-chips"></div>
  <button type="button" class="opt-add" id="opt-add" data-tip="opt-add" aria-label="New option">+</button>
  <button type="button" class="opt-more" id="opt-more" data-tip="opt-more" aria-label="Option menu">▾</button>
  <div class="ms-nums" id="ms-nums" data-tip="metrics"></div>
  <button type="button" class="opt-cost" id="opt-cost" data-tip="opt-cost" aria-label="Quantities and costs">$</button>
  <button type="button" class="opt-cmp" id="opt-cmp" data-tip="opt-compare" aria-label="Compare options"><svg viewBox="0 0 24 24"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg></button>
  <div class="opt-menu" id="opt-menu" hidden>
    <button type="button" data-oa="dup">Duplicate</button><button type="button" data-oa="blank">New blank</button>
    <button type="button" data-oa="ren">Rename</button><button type="button" data-oa="del">Delete</button>
  </div>
  <div class="opt-cmp-pop" id="opt-cmp-pop" hidden></div>
  <div class="opt-cmp-pop cost-pop" id="cost-pop" hidden></div>
  <div class="opt-cmp-pop q-pop" id="q-pop" hidden></div>
  <div class="opt-cmp-pop q-pop ms-pick" id="ms-pick" hidden></div>`;
(document.querySelector('.stage') || map.getContainer()).appendChild(optEl);
L.DomEvent.disableClickPropagation(optEl); L.DomEvent.disableScrollPropagation(optEl);
optEl.addEventListener('contextmenu', e => e.stopPropagation());
// Right-click the numbers: tick which ones the strip shows (this browser only; Compare and the sheet keep them all).
const MS_HIDE = (() => { try { return new Set(JSON.parse(localStorage.getItem('c2r-ms-hide') || '[]')); } catch { return new Set(); } })();
// Numbers that start off the strip (still in Compare and the sheet) until ticked in the right-click list.
const MS_DEF_OFF = new Set(['walkP', 'walkC']), MS_SHOW = (() => { try { return new Set(JSON.parse(localStorage.getItem('c2r-ms-show') || '[]')); } catch { return new Set(); } })();
const msHidden = k => MS_HIDE.has(k) || (MS_DEF_OFF.has(k) && !MS_SHOW.has(k));
$('ms-nums').addEventListener('contextmenu', e => {
  e.preventDefault();
  const p = $('ms-pick'), cells = metricCells(planMetrics()).filter(([k]) => k !== 'mix');
  ['q-pop', 'cost-pop', 'opt-cmp-pop', 'opt-menu'].forEach(id => { $(id).hidden = true; });
  p.innerHTML = cells.filter(([k]) => k !== 'none').map(([k, l]) => `<label class="skc-chk"><input type="checkbox" data-msk="${k}"${msHidden(k) ? '' : ' checked'}> ${escapeHtml(l)}</label>`).join('');
  p.hidden = false;
});
$('ms-pick').addEventListener('change', e => {
  const k = e.target.dataset?.msk; if (!k) return;
  if (e.target.checked) { MS_HIDE.delete(k); MS_SHOW.add(k); } else { MS_HIDE.add(k); MS_SHOW.delete(k); }
  try { localStorage.setItem('c2r-ms-hide', JSON.stringify([...MS_HIDE])); localStorage.setItem('c2r-ms-show', JSON.stringify([...MS_SHOW])); } catch { /* private mode */ }
  $('ms-nums').dataset.html = ''; optRenderNums();
});

const optVol = (v, u) => v == null ? '—' : u === 'm' ? `${fmt(v, 0)} m³` : `${fmt(v / 27, 0)} cy`;
const optArea = (v, u) => v == null ? '—' : `${fmt(v, 0)} ${u === 'm' ? 'm²' : 'sf'}`;
/** Each number: [key, label, text, state ('ok' | 'warn' | 'bad' | '')]. */
function metricCells(m) {
  const u = m.u || state.result?.units || 'ft', cells = [];   // (m.units = homes)
  if (m.treesN) cells.push(['trees', 'Trees', `${fmt(m.treesKept, 0)} / ${fmt(m.treesN, 0)}${m.protReached ? ` · ${fmt(m.protReached, 0)} hit` : ''}`, m.protReached ? 'bad' : m.protN ? 'ok' : '', m.treeTip || '']);
  if (m.openPct != null) cells.push(['open', 'Open space', `${fmt(m.openPct, m.openPct < 10 ? 1 : 0)}%`, '', 'Landscape areas drawn (beds, lawn, patios, playgrounds, dog parks, gardens, rain gardens, meadow, woodland edge, gathering spaces) ÷ site area — not a code definition']);
  if (m.year !== undefined) cells.push(['year', 'Year', m.year == null ? 'now' : `+${fmt(m.year, 0)}`, m.year == null ? '' : 'on', m.year == null ? '' : `Homes built by then: ${fmt(m.built?.built || 0, 0)} of ${fmt(m.built?.all || 0, 0)}${m.repl ? ` · that year: ${m.repl}` : ''}`]);
  if (m.views?.length) cells.push(['views', 'Views', `${fmt(m.views.reduce((t, v) => t + v.open, 0) / m.views.length * 100, 0)}%`, '', `Open share of ${m.views.length === 1 ? 'the view' : `the ${m.views.length} views (average)`}: ${m.views.map(v => v.read).join(' | ')}`]);
  if (m.units) {
    cells.push(['units', 'Homes', fmt(m.units, 0), '', m.mix ? `by type: ${m.mix}` : '']);
    if (m.mix) cells.push(['mix', 'Home mix', m.mix, '']);       // Compare and the sheet (on the strip: the Homes hover)
    if (m.acres) cells.push(['dens', m.acTyped ? `Homes / ac (${fmt(m.acres, m.acres < 10 ? 2 : 1)})` : 'Homes / ac', fmt(m.units / m.acres, 1), '']);
    if (m.tooClose != null) cells.push(['sep', 'Spacing', m.tooClose ? `${fmt(m.tooClose, 0)} close` : 'ok', m.tooClose ? 'bad' : 'ok']);
    if (m.sbOut != null) cells.push(['sb', 'Setbacks', m.sbOut ? `${fmt(m.sbOut, 0)} over` : 'ok', m.sbOut ? 'bad' : 'ok']);
    if (m.fhOut != null) cells.push(['fh', 'Hydrants', m.fhOut ? `${fmt(m.fhOut, 0)} out` : 'ok', m.fhOut ? 'bad' : 'ok']);
  }
  if (m.walk) { const U = u === 'm' ? 'm' : 'ft', f = v => v == null ? '—' : `${fmt(u === 'm' ? v * 0.3048 : v, 0)} ${U}`, tip = 'Farthest walk from a home (along the paths and roads where there are any), ';
    if (m.walk.park != null) cells.push(['walkP', 'To parking', f(m.walk.park), '', `${tip}to parking: a lot, a bay along a road, or its own drive · average ${f(m.walk.parkAvg)} · click: that home`]);
    if (m.walk.com != null) cells.push(['walkC', 'To commons', f(m.walk.com), '', `${tip}to the commons: community building, pavilion, gathering space, playground, garden, dog park · average ${f(m.walk.comAvg)} · click: that home`]); }
  if (m.phHomes) cells.push(['ph', 'Homes by phase', m.phHomes.join(' · '), sketch.phaseView ? 'on' : '']);
  if (m.blocks > (m.units || 0)) cells.push(['blocks', 'Other bldgs', fmt(m.blocks - (m.units || 0), 0), '']);
  if (m.gfa) cells.push(['gfa', 'Floor area', optArea(u === 'm' ? m.gfa * 0.092903 : m.gfa, u), '']);      // (kept in sf)
  if (m.gfa && m.acres) cells.push(['far', 'FAR', fmt(m.gfa / (m.acres * SQFT_PER_ACRE), 2), '']);
  const pk = m.prov != null ? `${fmt(m.prov, 0)} / ${fmt(m.req || 0, 0)}` : '—';
  if (m.prov || m.req) cells.push(['park', 'Parking', pk, m.prov == null || (!m.prov && !m.req) ? '' : m.prov >= m.req ? 'ok' : m.prov >= m.req * 0.9 ? 'warn' : 'bad', m.prov ? `Provided ${fmt(m.prov, 0)}: lots ${fmt(m.prov - (m.pkStreet || 0) - (m.pkDrive || 0), 0)} · along roads ${fmt(m.pkStreet || 0, 0)} · driveways ${fmt(m.pkDrive || 0, 0)} — required ${fmt(m.req || 0, 0)}` : '']);
  if (m.prov) cells.push(['ada', 'ADA', `${fmt(m.acc || 0, 0)} / ${fmt(m.accReq || 0, 0)}`, (m.acc || 0) >= (m.accReq || 0) ? 'ok' : 'bad']);
  if (m.graded) { cells.push(['cut', 'Cut', optVol(m.cut, u), '']); cells.push(['fill', 'Fill', optVol(m.fill, u), '']); }
  if (m.graded) { const n = m.fill - m.cut; cells.push(['net', 'Net', `${n > 0 ? '+' : n < 0 ? '−' : ''}${optVol(Math.abs(n), u)}`, '']); }
  if (m.impPct != null) cells.push(['imp', 'Impervious', `${fmt(m.impPct, 0)}%`, '']);
  if (m.qPeak != null) cells.push(['q', 'Peak Q', `${fmt(m.qPeak, 1)} cfs`, '']);
  if (m.vNeed != null) { const v = m.storage || 0, ok = v >= m.vNeed; cells.push(['store', 'Detention', `${fmt(v, 0)} / ${fmt(m.vNeed, 0)} cf`, ok ? 'ok' : v >= m.vNeed * 0.9 ? 'warn' : 'bad', `Provided ${fmt(v, 0)} cf in ponds / needed ${fmt(m.vNeed, 0)} cf — preliminary: HEC-22 (FHWA-HIF-24-006, 2024) Eq. 10.4, Vs = 0.5·ti·(qi − qo), ti = 2·tc; qi ${fmt(m.qPeak, 1)} cfs, qo ${fmt(m.qOut, 1)} cfs, from your C, i, tc`]); }
  else if (m.storage != null) cells.push(['store', 'Detention', u === 'm' ? `${fmt(m.storage, 0)} m³` : `${fmt(m.storage, 0)} cf`, '']);
  if (m.conv) cells.push(['conv', 'Carried', `${m.conv.ok} / ${m.conv.n}`, m.conv.ok === m.conv.n ? 'ok' : 'bad', `Swales and storm lines that carry the flow from the ground draining to them (Rational Q = C·i·A, your C and i) running full (Manning, your n) — preliminary${m.conv.short.length ? ` · short: ${m.conv.short.join(', ')}` : ''}`]);
  if (m.storage != null && m.drain != null) cells.push(['drain', 'To pond', u === 'm' ? `${fmt(m.drain / 10000, 2)} ha` : `${fmt(m.drain / SQFT_PER_ACRE, 1)} ac`, '']);
  if (m.cost != null) cells.push(['cost', 'Cost', `$${fmt(m.cost, 0)}`, m.unpriced ? 'warn' : '']);
  if (!cells.length) cells.push(['none', 'Plan', '—', '']);
  if (m.cost != null && m.units) cells.push(['cpu', '$ / home', `$${fmt(m.cost / m.units, 0)}`, m.unpriced ? 'warn' : '']);
  return cells;
}
const optPrev = new Map();
function optRenderNums() {
  if (optEl.hidden) return;
  const all = metricCells(planMetrics()), cells = all.filter(([k]) => !msHidden(k) && k !== 'mix');
  if (!cells.length) cells.push(['none', 'Plan', '—', '']);
  const box = $('ms-nums');
  // squeeze: the unit moves up into the label and long labels shorten (the full label stays on hover).
  // Last squeeze before a second row: pairs share a cell (Cut / fill, Floor / FAR), the worse state of the two shown.
  const PAIRS = [['cut', 'fill'], ['gfa', 'far'], ['park', 'ada'], ['store', 'drain']], SEV = { '': 0, ok: 1, warn: 2, bad: 3 };
  const paired = () => {
    const out = [], SH = { 'Floor area': 'Floor', Detention: 'Det.', 'To pond': 'pond', Fill: 'fill' }, U = /^(.+?) (cy|sf|cf|ac|ha|m³|m²|cfs)$/;
    for (const c of cells) {
      const P = PAIRS.find(q => q[1] === c[0]), A = P && out.find(x => x[0] === P[0] && !x.pair);
      if (!A) { out.push(c.slice()); continue; }
      const a = U.exec(A[2]) || [, A[2], ''], b = U.exec(c[2]) || [, c[2], ''], la = SH[A[1]] || A[1], lb = SH[c[1]] || c[1];
      const L = a[2] && a[2] === b[2] ? `${la} · ${lb} ${a[2]}` : `${la}${a[2] ? ' ' + a[2] : ''} · ${lb}${b[2] ? ' ' + b[2] : ''}`;
      Object.assign(A, [A[0], L, `${a[1]} · ${b[1]}`, (SEV[c[3] || ''] || 0) > (SEV[A[3] || ''] || 0) ? c[3] : A[3], [A[4], c[4]].filter(Boolean).join(' · '), c[0]]); A.pair = 1; A.full = `${A[1]} · ${c[1]}`;
    }
    return out;
  };
  const cellHtml = (sq, pr) => (pr ? paired() : cells).map(([k, l, t, st, hint, k2]) => {
    let L = l, T = t; const full = l;
    if (sq) { const u = /^([−+]?[$\d.,]+(?: · [−+]?[$\d.,]+)?) (cy|sf|cf|ac|ha|m³|m²|cfs)$/.exec(T); if (u) { T = u[1]; L = `${L} ${u[2]}`; } L = L.replace(/^Homes \/ ac \(.*\)$/, 'Homes / ac').replace(/^Floor area/, 'Floor').replace(/^Impervious/, 'Imperv.').replace(/^Open space/, 'Open').replace(/^Detention/, 'Det.').replace(/^Setbacks/, 'Setback').replace(/^Homes \/ ac$/, 'Homes/ac').replace(/^Other bldgs/, 'Bldgs'); }
    const ttl = [sq && L !== full ? full : '', hint || ''].filter(Boolean).join(' — ');
    return `<span class="ms-c${st ? ' ' + st : ''}" data-k="${k}"${k2 ? ` data-k2="${k2}"` : ''}${k === 'ph' ? ' data-tip="phase-view"' : ''}${ttl ? ` title="${escapeHtml(ttl)}"` : ''}><small>${L}</small><b>${k === 'ph' ? T.split(' · ').map((x, i) => `<i style="color:${PH_COL[i % PH_COL.length]};font-style:normal">${escapeHtml(x)}</i>`).join(' · ') : escapeHtml(T)}</b></span>`;
  }).join('');
  const html = cellHtml(false);
  if (box.dataset.html === html && box.dataset.w === String(box.clientWidth)) return;
  box.dataset.html = html; box.dataset.w = String(box.clientWidth);
  box.dataset.text = cells.map(([, l, t]) => `${l.toUpperCase()} ${t}`).join(' ');   // the numbers in full, whatever the squeeze
  box.innerHTML = html;
  // Too many numbers for the width: tighter cells, then units in the labels, then a second row — never a number cut off.
  box.classList.remove('tight', 'wrap'); optEl.classList.remove('slim', 'xs');
  if (box.scrollWidth > box.clientWidth + 1) box.classList.add('tight');
  if (box.scrollWidth > box.clientWidth + 1) box.innerHTML = cellHtml(true);
  if (box.scrollWidth > box.clientWidth + 1) optEl.classList.add('slim');      // narrower option chips and buttons
  if (box.scrollWidth > box.clientWidth + 1) box.innerHTML = cellHtml(true, true);
  if (box.scrollWidth > box.clientWidth + 1) optEl.classList.add('xs');        // smaller type
  if (box.scrollWidth > box.clientWidth + 1) box.classList.add('wrap');
  const sh = $('mstrip')?.offsetHeight; if (sh !== optRenderNums.h) { optRenderNums.h = sh; sketch.fitBar(); if (!dzBar.hidden) dzBarShow(); }     // the toolbar keeps clear of a taller strip
  for (const [k, , t] of cells) {               // a brief flash on each number that changed
    if (optPrev.has(k) && optPrev.get(k) !== t) { const c = box.querySelector(`[data-k="${k}"]`); c?.classList.add('flash'); }
    optPrev.set(k, t);
  }
}
function optRender() {
  optEl.hidden = !state.result;
  if (optEl.hidden) return;
  OPTS.ensure();
  // Rebuild the chips only when the list changes (keeps a double-click on a chip working across the switch).
  const sig = OPTS.list.map(o => o.id + '\u0001' + o.name).join('\u0002'), box = $('opt-chips');
  if (box.dataset.sig !== sig || !box.querySelector('.opt-chip')) {
    box.dataset.sig = sig;
    box.innerHTML = OPTS.list.map(o => `<button type="button" class="opt-chip" data-oid="${o.id}" data-tip="opt-chip">${escapeHtml(o.name.replace(/^Option /, ''))}</button>`).join('');
  }
  box.querySelectorAll('.opt-chip').forEach(b => b.classList.toggle('on', b.dataset.oid === OPTS.cur)); box.classList.toggle('many', OPTS.list.length > 2);
  optRenderNums();
  if (!$('opt-cmp-pop').hidden) optCompare();
  costRender();
}
function optCompare() {
  const rows = OPTS.compare();
  const keys = [], labels = new Map(), vals = rows.map(r => { const m = new Map(); for (const [k, l, t, st] of metricCells({ units: state.result?.units, ...r.m }).filter(([k]) => k !== 'year')) { if (!labels.has(k)) { labels.set(k, l); keys.push(k); } m.set(k, [t, st]); } return m; });
  // Each other option's change from the one on screen, under its figure; rows where every option is the same are dimmed.
  const num = t => { const q = String(t).replace(/,/g, '').replace(/\u2212/g, '-').match(/-?\d+(\.\d+)?/); return q ? { v: Number(q[0]), dp: (q[1] || '').length - (q[1] ? 1 : 0) } : null; };
  const ci = Math.max(0, rows.findIndex(r => r.cur));
  const delta = (k, i) => {
    if (i === ci) return '';
    const none = '<i class="cmp-d"></i>';         // keeps the figures in a column lined up
    if (k === 'mix') return none;
    const a = num(vals[i].get(k)?.[0] ?? ''), b = num(vals[ci].get(k)?.[0] ?? '');
    if (!a || !b) return none;
    const d = a.v - b.v, dp = Math.max(a.dp, b.dp);
    if (Math.abs(d) < 0.5 * 10 ** -dp) return none;
    return `<i class="cmp-d">${d > 0 ? '+' : '\u2212'}${fmt(Math.abs(d), dp)}</i>`;
  };
  const same = k => vals.every(v => (v.get(k)?.[0] ?? '—') === (vals[0].get(k)?.[0] ?? '—'));
  $('opt-cmp-pop').innerHTML = `<table><thead><tr><th></th>${rows.map(r => `<th class="${r.cur ? 'on' : ''}" data-oid="${r.id}">${escapeHtml(r.name)}</th>`).join('')}</tr>${rows.some(r => r.thumb) ? `<tr class="cmp-thumbs"><td></td>${rows.map(r => `<td data-oid="${r.id}">${r.thumb ? `<img src="${r.thumb}" alt="">` : ''}</td>`).join('')}</tr>` : ''}</thead><tbody>${keys.map(k => `<tr class="${rows.length > 1 && same(k) ? 'same' : ''}"><td>${labels.get(k)}</td>${vals.map((v, i) => { const [t, st] = v.get(k) || ['—', '']; return `<td class="${st}">${escapeHtml(t)}${delta(k, i)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
  if (!rows.length) $('opt-cmp-pop').hidden = true;
}
function optRenameInline(id) {
  const chip = $('opt-chips').querySelector(`[data-oid="${id}"]`);
  const o = OPTS.list.find(x => x.id === id);
  if (!chip || !o) return;
  const inp = document.createElement('input');
  inp.className = 'opt-ren'; inp.value = o.name; inp.spellcheck = false;
  chip.replaceWith(inp); inp.focus(); inp.select();
  let fin = false;
  const done = ok => { if (fin) return; fin = true; $('opt-chips').dataset.sig = ''; if (ok && inp.value.trim() && inp.value.trim() !== o.name) OPTS.rename(id, inp.value); else optRender(); };
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
  inp.addEventListener('blur', () => done(true));
}
optEl.addEventListener('click', async e => {
  const b = e.target.closest('button, th[data-oid], .cmp-thumbs td[data-oid]'); if (!b) return;
  if (b.dataset.oid) { OPTS.switchTo(b.dataset.oid); return; }
  if (b.id === 'opt-add') { OPTS.duplicate(); return; }
  if (b.id === 'opt-more') { $('opt-menu').hidden = !$('opt-menu').hidden; $('opt-cmp-pop').hidden = true; return; }
  if (b.id === 'opt-cmp') { const p = $('opt-cmp-pop'); p.hidden = !p.hidden; $('opt-menu').hidden = true; $('cost-pop').hidden = true; if (!p.hidden) optCompare(); return; }
  if (b.id === 'opt-cost') { const p = $('cost-pop'); p.hidden = !p.hidden; $('opt-menu').hidden = true; $('opt-cmp-pop').hidden = true; if (!p.hidden) costRender(); return; }
  if (b.dataset.cost === 'export') { const b2 = budget(takeoffAll(), sketch.costs, sketch.contingency); saveBlob(`${state.result ? baseName(state.result) : 'site'}_budget.csv`, budgetCsv(b2, sketch.contingency, sketch.lives), 'text/csv'); return; }
  if (b.dataset.cost === 'import') { costImport(); return; }
  const a = b.dataset.oa; if (!a) return;
  $('opt-menu').hidden = true;
  if (a === 'dup') OPTS.duplicate();
  if (a === 'blank') OPTS.blank();
  if (a === 'ren') optRenameInline(OPTS.cur);
  if (a === 'del') { const o = OPTS.current(); if (o && OPTS.list.length > 1) { OPTS.remove(o.id); setStatus(`Deleted ${o.name}.`); } }
});
optEl.addEventListener('dblclick', e => { const b = e.target.closest('.opt-chip'); if (b) optRenameInline(b.dataset.oid); });
document.addEventListener('mousedown', e => { if (!e.target.closest('#mstrip')) { $('opt-menu').hidden = true; $('opt-cmp-pop').hidden = true; $('cost-pop').hidden = true; $('q-pop').hidden = true; $('ms-pick').hidden = true; } });
// Click Impervious / Peak Q on the strip: the Rational Method inputs (the user's own C and i; nothing built in).
$('ms-nums').addEventListener('click', e => {
  { const w = e.target.closest('[data-k="walkP"], [data-k="walkC"]');           // the home with the farthest walk: selected and brought into view
    if (w) { const k = w.dataset.k === 'walkP' ? 'park' : 'com'; let id = null, far = -1; for (const [hid, v] of sketch.walks()) if (v[k] && v[k].d > far) { far = v[k].d; id = hid; }
      if (id) { if (dz.mode !== 'sketch') setMode('planning'); sketch.select({ kind: 'mass', id }); const c = sketch.walks().get(id)?.c, site = state.result;
        if (c && site) { const q = toScreen(dzAffine(site), c[0], c[1]), sz = map.getSize(); if (q[0] < 60 || q[1] < 60 || q[0] > sz.x - 60 || q[1] > sz.y - 120) map.panBy([q[0] - sz.x / 2, q[1] - sz.y / 2], { animate: false }); } }
      return; } }
  if (e.target.closest('[data-k="ph"]')) { sketch.phaseView = !sketch.phaseView; optRenderNums(); return; }
  if (e.target.closest('[data-k="year"]')) {          // the year shown: slider, and the year each phase is built
    const p = $('q-pop'); p.hidden = !p.hidden; $('cost-pop').hidden = true; $('opt-cmp-pop').hidden = true; if (p.hidden) return; p.style.right = ''; p.style.left = '';
    const T = sketch.timeline(), y = T.y ?? 0, P = sketch.phases();
    p.innerHTML = `<table class="yr-pop"><tbody><tr><td style="text-align:left" data-tip="year-shown">Year</td><td><input type="range" min="0" max="60" step="1" value="${y}" data-yr="r" style="width:150px"></td><td><input type="text" inputmode="decimal" value="${T.y ?? ''}" placeholder="now" data-yr="n" style="width:44px"></td><td><button type="button" class="btn-small" data-yr="now">now</button></td></tr>`
      + P.map(ph => `<tr><td style="text-align:left" data-tip="phase-year">Phase ${ph}</td><td colspan="2"><input type="text" inputmode="decimal" data-phy="${ph}" value="${Number.isFinite(T.ph?.[ph]) ? T.ph[ph] : ''}" placeholder="${ph === 1 ? '0' : '—'}" style="width:44px"> yr</td><td></td></tr>`).join('') + '</tbody><tbody class="yr-repl"></tbody></table>';
    yearPopRepl(); return;
  }
  if (e.target.closest('[data-k="dens"], [data-k="far"], [data-k2="far"]')) {          // the site area behind density, FAR, impervious and Q: measured, or his own
    const p = $('q-pop'); p.hidden = !p.hidden; $('cost-pop').hidden = true; $('opt-cmp-pop').hidden = true; if (p.hidden) return; p.style.right = ''; p.style.left = '';
    const r = sketch.runoff;
    p.innerHTML = `<table><tbody><tr><td style="text-align:left" data-tip="site-area">Site area (ac)</td><td><input type="text" inputmode="decimal" data-q="siteAc" value="${Number.isFinite(r.siteAc) ? r.siteAc : ''}" placeholder="${(sketch.boundSf?.() || 0) > 0 ? fmt(sketch.boundSf() / SQFT_PER_ACRE, 2) : state.siteAcres ? fmt(state.siteAcres, 2) : 'ac'}"></td></tr></tbody></table>`;
    p.querySelector('input')?.focus(); return;
  }
  const c = e.target.closest('[data-k="imp"], [data-k="q"], [data-k="store"]'); if (!c) return;
  const p = $('q-pop'); p.hidden = !p.hidden; $('cost-pop').hidden = true; $('opt-cmp-pop').hidden = true;
  if (p.hidden) return;
  const r = sketch.runoff, v = x => (Number.isFinite(x) ? x : '');
  p.innerHTML = `<table><tbody>
    <tr><td style="text-align:left" data-tip-text="Runoff coefficient C for roofs and paving — your figure">C hard surface</td><td><input type="text" inputmode="decimal" data-q="ci" value="${v(r.ci)}" placeholder="C"></td></tr>
    <tr><td style="text-align:left" data-tip-text="Runoff coefficient C for everything else on the site — your figure">C other</td><td><input type="text" inputmode="decimal" data-q="cp" value="${v(r.cp)}" placeholder="C"></td></tr>
    <tr><td style="text-align:left" data-tip-text="Rainfall intensity for the storm and time of concentration you design for, in/hr — your figure (e.g. from NOAA Atlas 14)">i (in/hr)</td><td><input type="text" inputmode="decimal" data-q="i" value="${v(r.i)}" placeholder="i"></td></tr>
    <tr><td style="text-align:left" data-tip="det-need">C before</td><td><input type="text" inputmode="decimal" data-q="c0" value="${v(r.c0)}" placeholder="C"></td></tr>
    <tr><td style="text-align:left" data-tip="det-need">tc (min)</td><td><input type="text" inputmode="decimal" data-q="tc" value="${v(r.tc)}" placeholder="min"></td></tr>
    <tr><td style="text-align:left" data-tip="det-need">Release (cfs)</td><td><input type="text" inputmode="decimal" data-q="qo" value="${v(r.qo)}" placeholder="${Number.isFinite(r.c0) && Number.isFinite(r.i) && planMetrics().acres ? fmt(r.c0 * r.i * planMetrics().acres, 1) : 'cfs'}"></td></tr>
    <tr><td style="text-align:left" data-tip="det-need">Storage needed</td><td class="q-need">${(() => { const m = planMetrics(); return m.vNeed != null ? `${fmt(m.vNeed, 0)} cf` : '—'; })()}</td></tr>
  </tbody></table>`;
  // keep clear of an open pond / swale card, so its storage line stays readable beside these figures
  p.style.right = ''; p.style.left = ''; if (!dzPop.hidden) { const a = p.getBoundingClientRect(), b = dzPop.getBoundingClientRect(); if (a.right > b.left - 8 && a.left < b.right) { p.style.left = '0'; p.style.right = 'auto'; } }
  p.querySelector('input')?.focus();
});
$('q-pop').addEventListener('input', e => {
  const k = e.target.dataset?.yr; if (k !== 'r') return;
  const v = Number(e.target.value); sketch.setYear(v); const n = $('q-pop').querySelector('[data-yr="n"]'); if (n) n.value = String(v); yearPopRepl();
});
$('q-pop').addEventListener('click', e => {
  if (e.target.dataset?.act === 'replCsv') { saveBlob(`${(PROJ.list.find(p => p.id === PROJ.current)?.name || 'site').replace(/[^\w-]+/g, '_')}_replacements.csv`, new Blob([replCsv()], { type: 'text/csv' }), 'text/csv'); return; }
  const ry = e.target.closest?.('[data-ry]'); if (ry) { const v = Number(ry.dataset.ry); sketch.setYear(v); const p = $('q-pop'); p.querySelector('[data-yr="n"]').value = String(v); p.querySelector('[data-yr="r"]').value = String(v); yearPopRepl(); return; }
  if (e.target.dataset?.yr === 'now') { sketch.setYear(null); const p = $('q-pop'); p.querySelector('[data-yr="n"]').value = ''; p.querySelector('[data-yr="r"]').value = '0';  yearPopRepl(); } });
$('q-pop').addEventListener('change', e => {
  if (e.target.dataset?.yr === 'n') { const v = e.target.value.trim() === '' ? null : Number(e.target.value); sketch.setYear(Number.isFinite(v) ? v : null); const r = $('q-pop').querySelector('[data-yr="r"]'); if (r) r.value = String(v ?? 0); yearPopRepl(); return; }
  if (e.target.dataset?.phy) { const v = e.target.value.trim() === '' ? NaN : Number(e.target.value); sketch.setPhYear(Number(e.target.dataset.phy), v); yearPopRepl(); return; }
  const t = e.target; if (!t.dataset.q) return;
  const r = { ...sketch.runoff }, n = costNum(t.value);
  if (n == null) delete r[t.dataset.q]; else r[t.dataset.q] = n;
  sketch.setRunoff(r); optRenderNums(); if ($('pond-vol') && dz.site) pondNote();
  { const c = $('q-pop').querySelector('.q-need'); if (c) { const m = planMetrics(); c.textContent = m.vNeed != null ? `${fmt(m.vNeed, 0)} cf` : '—'; }
    const q = $('q-pop').querySelector('[data-q="qo"]'); if (q) { const a = planMetrics().acres; q.placeholder = Number.isFinite(r.c0) && Number.isFinite(r.i) && a ? fmt(r.c0 * r.i * a, 1) : 'cfs'; } }
});
$('q-pop').addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') e.target.blur?.(); });

// ----- Lifespans: each take-off line with his service life is replaced every n years after its phase is built -----
/** { by: Map(year → [{ key, label, cat, q, unit, cost }]), any } over 0…horizon years from now. Phase years from the timeline (none = year 0). */
function replacements(horizon = 60) {
  const L = sketch.lives, by = new Map(); if (!Object.keys(L).length) return { by, any: false };
  const b = budget(takeoffAll(), sketch.costs, null), ph = sketch.timeline().ph || {};
  for (const l of b.lines) {
    const life = L[l.key]; if (!(life > 0)) continue;
    for (const [p, q] of Object.entries(l.ph && Object.keys(l.ph).length ? l.ph : { 1: l.qty })) {
      const y0 = Number.isFinite(ph[p]) ? ph[p] : 0;
      for (let y = y0 + life; y <= horizon + 1e-9; y += life) { const Y = Math.round(y); const a = by.get(Y) || []; a.push({ key: l.key, label: l.label, cat: l.cat, q, unit: l.unit, cost: l.unitCost != null ? q * l.unitCost : null }); by.set(Y, a); }
    }
  }
  return { by, any: by.size > 0 };
}
/** Replacements by year as a row of bars (cost where priced, else item count); the year shown is marked. Click a bar: that year. */
function replBars(R, Y) {
  const W = 300, H = 46, n = 61, bw = W / n, val = a => { const c = a.reduce((t, x) => t + (x.cost || 0), 0); return c > 0 ? c : a.length; };
  const priced = [...R.by.values()].some(a => a.some(x => x.cost)), mx = Math.max(1, ...[...R.by.values()].map(val));
  let bars = '';
  for (let y = 0; y < n; y++) { const a = R.by.get(y); if (!a) continue; const v = val(a), h = Math.max(2, v / mx * (H - 4)), tip = `Year ${y}: ${a.length} item${a.length === 1 ? '' : 's'}${priced ? ` · ${money(a.reduce((t, x) => t + (x.cost || 0), 0))}` : ''}`;
    bars += `<rect data-ry="${y}" x="${(y * bw + 1).toFixed(1)}" y="${(H - h).toFixed(1)}" width="${Math.max(1, bw - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${y === Y ? '#f59e0b' : '#60a5fa'}"><title>${escapeHtml(tip)}</title></rect><rect data-ry="${y}" x="${(y * bw).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${H}" fill="transparent"><title>${escapeHtml(tip)}</title></rect>`; }
  const mk = Y != null ? `<line x1="${(Y * bw + bw / 2).toFixed(1)}" x2="${(Y * bw + bw / 2).toFixed(1)}" y1="0" y2="${H}" stroke="rgba(245,158,11,.6)" stroke-dasharray="2 2"/>` : '';
  return `<svg class="repl-bars" viewBox="0 0 ${W} ${H + 10}" width="${W}" height="${H + 10}">${mk}${bars}<text x="0" y="${H + 9}" font-size="8" fill="#8b93a7">0</text><text x="${W / 2}" y="${H + 9}" font-size="8" fill="#8b93a7" text-anchor="middle">30</text><text x="${W}" y="${H + 9}" font-size="8" fill="#8b93a7" text-anchor="end">60 yr</text></svg>`;
}
function replRows(R, Y) {
  const a = Y != null ? R.by.get(Y) || [] : []; if (!a.length) return '';
  return a.slice(0, 5).map(x => `<tr><td style="text-align:left" colspan="3">${escapeHtml(KIND_LABEL[x.cat] || x.cat)} — ${escapeHtml(x.label)}</td><td class="cq">${x.cost != null ? money(x.cost) : `${fmt(x.q, x.q >= 100 ? 0 : 1)} ${x.unit}`}</td></tr>`).join('') + (a.length > 5 ? `<tr><td colspan="4" style="text-align:left">+${a.length - 5}</td></tr>` : '');
}
function yearPopRepl() {
  const el = $('q-pop').querySelector('.yr-repl'); if (!el) return;
  const R = replacements(), Y = sketch.timeline().y;
  el.innerHTML = R.any ? `<tr><td style="text-align:left" data-tip="replacements">Replaced<br><button type="button" class="repl-csv" data-act="replCsv" data-tip="repl-csv">CSV</button></td><td colspan="3">${replBars(R, Y)}</td></tr>${replRows(R, Y)}` : '';
}
/** Replacements by year as CSV: year, key, item, quantity, unit, cost (blank where not priced). */
function replCsv(horizon = 60) {
  const R = replacements(horizon), q = v => { const t = String(v ?? ''); return /[",\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
  const rows = [['year', 'key', 'item', 'quantity', 'unit', 'cost']];
  for (const y of [...R.by.keys()].sort((a, b) => a - b)) for (const x of R.by.get(y)) rows.push([y, x.key, `${KIND_LABEL[x.cat] || x.cat} — ${x.label}`, Math.round(x.q * 100) / 100, x.unit, x.cost != null ? Math.round(x.cost * 100) / 100 : '']);
  return rows.map(r => r.map(q).join(',')).join('\r\n') + '\r\n';
}
// ----- Quantities and costs: the take-off from every item's components, priced only from the user's own table -----
const money = v => v == null ? '' : `$${fmt(v, v < 100 ? 2 : 0)}`;
function costRender() {
  const pop = $('cost-pop'); if (pop.hidden) return;
  const b = budget(takeoffAll(), sketch.costs, sketch.contingency);
  const focus = document.activeElement?.dataset?.ck || (document.activeElement?.dataset?.lk ? `lk:${document.activeElement.dataset.lk}` : null) || (document.activeElement?.id === 'cost-cont' ? '#cont' : null);
  const P = Object.keys(b.byPh).sort((x, y) => x - y), multi = P.length > 1, phC = l => multi ? P.map(p => `<td class="cq cph">${l.ph?.[p] ? l.unitCost != null ? money(l.ph[p] * l.unitCost) : `${fmt(l.ph[p], l.ph[p] >= 100 || Number.isInteger(Math.round(l.ph[p] * 1000) / 1000) ? 0 : 1)} ${l.unit}` : ''}</td>`).join('') : '', phF = k => multi ? P.map(p => `<td class="cq cph">${money(b.byPh[p][k])}</td>`).join('') : '';
  { const order = new Map(); for (const l of b.lines) if (!order.has(KIND_LABEL[l.cat] || l.cat)) order.set(KIND_LABEL[l.cat] || l.cat, order.size); b.lines.sort((x, y) => order.get(KIND_LABEL[x.cat] || x.cat) - order.get(KIND_LABEL[y.cat] || y.cat)); }
  // A heading row per kind of item, with its subtotal (and each phase's) once anything in it is priced.
  const catOf = l => KIND_LABEL[l.cat] || l.cat, catSum = (c, f) => b.lines.filter(x => catOf(x) === c && x.unitCost != null).reduce((t, x) => t + f(x), 0);
  const catHead = (l, i) => { const c = catOf(l); if (i && catOf(b.lines[i - 1]) === c) return ''; const any = b.lines.some(x => catOf(x) === c && x.unitCost != null);
    return `<tr class="cost-cat"><td style="text-align:left">${escapeHtml(c)}</td><td></td><td></td><td class="cq">${any ? money(catSum(c, x => x.total)) : ''}</td>${multi ? P.map(p => `<td class="cq cph">${any ? money(catSum(c, x => (x.ph?.[p] || 0) * x.unitCost)) : ''}</td>`).join('') : ''}</tr>`; };
  const html = `<table><thead><tr><th style="text-align:left">Item</th><th>Qty</th><th>$ / unit <span data-tip="life">· life</span></th><th>Total</th>${multi ? P.map(p => `<th class="cph" data-tip="phase">Ph ${p}</th>`).join('') : ''}</tr></thead><tbody>${b.lines.map((l, i) => `${catHead(l, i)}<tr><td style="text-align:left">${DZC.includes(l.cat) ? `<input type="checkbox" class="cost-on" data-dzc="${l.key}" checked>` : ''}${escapeHtml(l.label)}</td><td class="cq">${fmt(l.qty, Number.isInteger(Math.round(l.qty * 1000) / 1000) || l.qty >= 100 ? 0 : 1)} ${l.unit}</td><td><input type="text" inputmode="decimal" data-ck="${l.key}" value="${l.unitCost ?? ''}" placeholder="no source"><input type="text" inputmode="decimal" class="cost-life" data-lk="${l.key}" value="${sketch.lives[l.key] ?? ''}" placeholder="yr"></td><td class="cq">${money(l.total) || '—'}</td>${phC(l)}</tr>`).join('')}${dzOffRows().map(l => `<tr class="cost-off"><td style="text-align:left"><input type="checkbox" class="cost-on" data-dzc="${l.key}">${escapeHtml(KIND_LABEL[l.cat] || l.cat)} — ${escapeHtml(l.label)}</td><td class="cq">${fmt(l.qty, l.qty >= 100 ? 0 : 1)} ${l.unit}</td><td></td><td></td>${multi ? P.map(() => '<td></td>').join('') : ''}</tr>`).join('') || (b.lines.length ? '' : '<tr><td colspan="4" style="text-align:left">—</td></tr>')}</tbody>
    <tfoot><tr><td style="text-align:left">Subtotal <span class="src">${b.priced} of ${b.lines.length} priced</span></td><td></td><td></td><td class="cq">${money(b.subtotal)}</td>${phF('subtotal')}</tr>
    <tr><td style="text-align:left">Contingency</td><td></td><td><input type="text" inputmode="decimal" id="cost-cont" value="${sketch.contingency ?? ''}" placeholder="%"></td><td class="cq">${money(b.contingency)}</td>${phF('contingency')}</tr>
    <tr><td style="text-align:left">Total</td><td></td><td></td><td class="cq">${money(b.total)}</td>${phF('total')}</tr></tfoot></table>
    <div class="cost-acts"><button type="button" data-cost="import" data-tip="cost-import">Import costs…</button><button type="button" data-cost="export" data-tip="cost-export">Export CSV</button></div>`;
  if (pop.dataset.html === html) return;
  pop.dataset.html = html; pop.innerHTML = html;
  if (focus) { const el = focus === '#cont' ? $('cost-cont') : focus.startsWith('lk:') ? pop.querySelector(`[data-lk="${focus.slice(3)}"]`) : pop.querySelector(`[data-ck="${focus}"]`); el?.focus(); }
}
function costNum(v) { const n = Number(String(v).replace(/[$,%\s]/g, '')); return String(v).trim() === '' || !Number.isFinite(n) ? null : n; }
const DZC = ['earth', 'pond', 'dwall', 'swale'];
optEl.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset?.dzc) { const [c, id] = t.dataset.dzc.split('.'); sketch.setDzComp(c, id, t.checked); costRender(); optRenderNums(); return; }
  if (t.dataset?.lk) { const L = { ...sketch.lives }, n = costNum(t.value); if (n == null || n <= 0) delete L[t.dataset.lk]; else L[t.dataset.lk] = n; sketch.setLives(L); costRender(); optRenderNums(); return; }
  if (t.dataset?.ck) { const c = { ...sketch.costs }; const n = costNum(t.value); if (n == null) delete c[t.dataset.ck]; else c[t.dataset.ck] = n; sketch.setCosts(c); costRender(); optRenderNums(); }
  if (t.id === 'cost-cont') { sketch.setCosts({ ...sketch.costs }, costNum(t.value)); costRender(); optRenderNums(); }
});
optEl.addEventListener('keydown', e => { if (e.target.matches?.('#cost-pop input')) { e.stopPropagation(); if (e.key === 'Enter') e.target.blur(); } });
function costImport() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.csv,text/csv';
  inp.addEventListener('change', async () => {
    const f = inp.files?.[0]; if (!f) return;
    try { const c = parseCostCsv(await f.text()), L = c.lives || {}; sketch.setCosts({ ...sketch.costs, ...c }); if (Object.keys(L).length) sketch.setLives({ ...sketch.lives, ...L }); setStatus(`Imported ${Object.keys(c).length} unit costs${Object.keys(L).length ? ` and ${Object.keys(L).length} service lives` : ''} from ${f.name}.`); costRender(); optRenderNums(); }
    catch (err) { setStatus(`Couldn't read that cost table: ${err.message}.`, true); }
  });
  inp.click();
}

// ----- Presentation: the plan (or 3D) full screen with only the views, options and numbers -----
function setPresenting(on) {
  const c = map.getCenter();
  document.body.classList.toggle('presenting', on);
  $('present-toggle').setAttribute('aria-pressed', String(on));
  setTimeout(() => { map.invalidateSize(); map.setView(c, map.getZoom(), { animate: false }); window.dispatchEvent(new Event('resize')); if (on && (sketch.extent() || dz.design?.features.length)) fitPlan(); }, 30);     // presenting: the plan framed on the whole screen
}
$('present-toggle').addEventListener('click', () => setPresenting(!document.body.classList.contains('presenting')));
document.addEventListener('keydown', e => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '`') { e.preventDefault(); setPresenting(!document.body.classList.contains('presenting')); }
  else if (e.key === 'Escape' && document.body.classList.contains('presenting')) setPresenting(false);
});
// ----- Fold the side panel away (\\ or the tab at the map's left edge); remembered in this browser -----
{
  const b = document.createElement('button'); b.type = 'button'; b.className = 'panel-fold'; b.id = 'panel-fold'; b.dataset.tip = 'panel-fold'; b.setAttribute('aria-label', 'Fold the side panel');
  (document.querySelector('.stage') || map.getContainer()).appendChild(b);
  const setFold = on => {
    const c = map.getCenter();
    document.body.classList.toggle('panel-folded', on); b.textContent = on ? '\u203a' : '\u2039'; b.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem('c2r-fold', on ? '1' : ''); } catch { /* private mode */ }
    setTimeout(() => { map.invalidateSize(); map.setView(c, map.getZoom(), { animate: false }); window.dispatchEvent(new Event('resize')); }, 30);
  };
  let f0 = false; try { f0 = localStorage.getItem('c2r-fold') === '1'; } catch { /* private mode */ }
  b.textContent = '\u2039'; if (f0) setFold(true);
  b.addEventListener('click', () => setFold(!document.body.classList.contains('panel-folded')));
  document.addEventListener('keydown', e => { if (e.key !== '\\' || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); setFold(!document.body.classList.contains('panel-folded')); });
}
// ----- Fit the plan: zoom the map to everything drawn (else the surveyed site) — button under the zoom, or Home -----
function fitPlan() {
  const site = state.result; if (!site) return;
  if (document.querySelector('.tab[data-view].active')?.dataset.view === '3d') { v3?.aim?.(planFrame().c, planFrame().r * 1.25, -20, 35); return; }
  // Everything drawn: the Sketch, its property lines and the Site design's pads, ponds, walls and swales.
  const P = []; const e0 = sketch.extent(); if (e0) P.push([e0[0], e0[1]], [e0[2], e0[3]]);
  for (const o of sketch.model.bounds || []) P.push(...(o.pts || []));
  if (dz.design && dz.site === site) for (const f of dz.design.features) { try { P.push(...featPath(f)); } catch { /* a feature without a path */ } }
  const b = P.length ? [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))] : [site.box.xmin, site.box.ymin, site.box.xmax, site.box.ymax], M = dzAffine(site);
  const ll = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]].map(([x, y]) => map.containerPointToLatLng(toScreen(M, x, y)));
  const snap0 = map.options.zoomSnap; map.options.zoomSnap = 0.25;      // a quarter step: the plan fills the map rather than half of it
  const pr = document.body.classList.contains('presenting');
  try { map.fitBounds(L.latLngBounds(ll), pr ? { paddingTopLeft: [50, 50], paddingBottomRight: [50, 110], animate: false } : { paddingTopLeft: [180, 90], paddingBottomRight: [60, 110], animate: false }); } finally { map.options.zoomSnap = snap0; }
}
{
  const zc = map.getContainer().querySelector('.leaflet-control-zoom');
  if (zc) { const a = document.createElement('a'); a.href = '#'; a.className = 'leaflet-control-zoom-fit'; a.setAttribute('role', 'button'); a.setAttribute('aria-label', 'Fit the plan'); a.dataset.tip = 'fit-plan'; a.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>'; a.addEventListener('click', e => { e.preventDefault(); fitPlan(); }); zc.appendChild(a); }
}
document.addEventListener('keydown', e => {
  if (e.key !== 'Home' || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
  e.preventDefault(); fitPlan();
});
// ----- Fly: a slow turn around the plan in 3D -----
/** What the 3D camera frames: the drawn plan, else the whole site. { c: [x, y, z], r } native, z in output units. */
function planFrame() {
  const site = state.result, b = sketch.extent() || [site.box.xmin, site.box.ymin, site.box.xmax, site.box.ymax], x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2;
  const z = dz.design && dz.site === site ? dz.design.proposedAt(x, y) : siteGroundAt(site, x, y);
  return { c: [x, y, Number.isFinite(z) ? z : siteGroundAt(site, x, y)], r: Math.max(60 * zoneUnitsPerMeter(site.zone), Math.hypot(b[2] - b[0], b[3] - b[1]) / 2) };
}
function flyUi() {
  const b = $('fly-toggle'), on = document.querySelector('.tab[data-view].active')?.dataset.view === '3d';
  b.hidden = !on; if (!on && v3?.fly) v3.setFly(null);
  b.setAttribute('aria-pressed', String(!!v3?.fly));
}
$('fly-toggle').addEventListener('click', () => { if (!v3 || !state.result) return; if (v3.fly) v3.setFly(null); else v3.setFly(planFrame(), flyUi); flyUi(); });
document.querySelectorAll('.tab[data-view]').forEach(t => t.addEventListener('click', () => flyUi()));

// ----- Summary sheet: plan, 3D, numbers, options and budget on one 11 × 17 page -----
async function summarySheet() {
  const site = state.result; if (!site) return;
  const wait = ms => new Promise(r => setTimeout(r, ms)), was = document.querySelector('.tab[data-view].active')?.dataset.view || 'map', go = v => document.querySelector(`.tab[data-view="${v}"]`).click();
  setStatus('Making the summary sheet…');
  // Plan: fitted to the site, cropped to it, then the map goes back where it was.
  const c0 = map.getCenter(), z0 = map.getZoom(); if (was !== 'map') { go('map'); await wait(60); }
  const dpr0 = window.devicePixelRatio || 1, snap0 = map.options.zoomSnap;
  let plan, planFt;
  try {
    if (dz.mode === 'design') setMode(skTab());
    sketch.select(null);
    // As large as the window holds, drawn at twice the pixels so lines and text print crisp.
    // Framed on what's drawn (and the property lines), with a margin, inside the surveyed box; the whole box when nothing is drawn.
    const sb = site.box, ex = sketch.extent(), pl = (sketch.model.bounds || []).flatMap(o => o.pts || []);
    let F = [sb.xmin, sb.ymin, sb.xmax, sb.ymax];
    if (ex) {
      const E = [...[[ex[0], ex[1]], [ex[2], ex[3]]], ...pl], fx0 = Math.min(...E.map(p => p[0])), fy0 = Math.min(...E.map(p => p[1])), fx1 = Math.max(...E.map(p => p[0])), fy1 = Math.max(...E.map(p => p[1]));
      const mg = Math.max(0.08 * Math.max(fx1 - fx0, fy1 - fy0), 60 * zoneUnitsPerMeter(site.zone) * 0.3048);
      F = [Math.max(sb.xmin, fx0 - mg), Math.max(sb.ymin, fy0 - mg), Math.min(sb.xmax, fx1 + mg), Math.min(sb.ymax, fy1 + mg)];
      if (!(F[2] > F[0] && F[3] > F[1])) F = [sb.xmin, sb.ymin, sb.xmax, sb.ymax];
    }
    const M0 = dzAffine(site), rb = state.rect ? L.latLngBounds([[F[0], F[1]], [F[2], F[1]], [F[2], F[3]], [F[0], F[3]]].map(([x, y]) => map.containerPointToLatLng(toScreen(M0, x, y)))) : null, size = map.getSize();
    map.options.zoomSnap = 0;
    if (rb) { const a = map.project(rb.getNorthWest(), z0), b = map.project(rb.getSouthEast(), z0); map.setView(rb.getCenter(), z0 + Math.log2(Math.min(size.x / Math.abs(b.x - a.x), size.y / Math.abs(b.y - a.y)) * 0.98), { animate: false }); }
    await wait(450);
    Object.defineProperty(window, 'devicePixelRatio', { value: Math.max(2, dpr0), configurable: true });
    const full = planCanvas(), dpr = window.devicePixelRatio || 1, M = dzAffine(site), Q = [[F[0], F[1]], [F[2], F[1]], [F[2], F[3]], [F[0], F[3]]].map(p => toScreen(M, ...p));
    const x0 = Math.max(0, Math.min(...Q.map(q => q[0])) * dpr), y0 = Math.max(0, Math.min(...Q.map(q => q[1])) * dpr), x1 = Math.min(full.width, Math.max(...Q.map(q => q[0])) * dpr), y1 = Math.min(full.height, Math.max(...Q.map(q => q[1])) * dpr);
    plan = document.createElement('canvas'); plan.width = Math.round(x1 - x0); plan.height = Math.round(y1 - y0); plan.getContext('2d').drawImage(full, -x0, -y0);
    planFt = plan.width / dpr / M.scale * site.toOut;
  } finally { delete window.devicePixelRatio; map.options.zoomSnap = snap0; map.setView(c0, z0, { animate: false }); dzDraw(); sketch.redraw(); }
  let view = null;
  try {
    go('3d'); for (let i = 0; i < 60 && !(v3?.visible && v3.g); i++) await wait(50);
    await wait(500);
    const cam = v3.camState(), F = planFrame(); v3.setBackdrop('#dfe7ef'); v3.aim(F.c, F.r * 0.92);
    try { view = v3.renderImage(1410); } finally { v3.setBackdrop(null); v3.setCam(cam); }
  } catch (e) { console.warn('summary sheet: no 3D view', e); }
  if (was !== '3d') go(was);
  const cells = metricCells(planMetrics()).filter(([k]) => k !== 'year').map(([, l, t, st]) => [l, t, st]), rows = OPTS.compare();
  let options = null;
  if (rows.length > 1) {
    const keys = [], label = new Map(), vals = rows.map(r => new Map(metricCells({ units: site.units, ...r.m }).filter(([k]) => k !== 'year').map(([k, l, t]) => { if (!label.has(k)) { label.set(k, l); keys.push(k); } return [k, t]; })));
    options = { names: rows.map(r => r.name), cur: rows.findIndex(r => r.cur), rows: keys.filter(k => k !== 'none').map(k => [label.get(k), vals.map(v => v.get(k) ?? '—')]) };
  }
  const B = budget(takeoffAll(), sketch.costs, sketch.contingency); let cost = null;
  if (B.priced) {
    const by = new Map(); for (const l of B.lines) if (l.total != null) by.set(l.cat, (by.get(l.cat) || 0) + l.total);
    cost = { rows: [...by].map(([k, v]) => [KIND_LABEL[k] || k, money(v)]), total: money(B.total), note: B.priced < B.lines.length ? `${B.priced} of ${B.lines.length} items priced` : '' };
    if (B.contingency) cost.rows.push(['Contingency', money(B.contingency)]);
    const P = Object.keys(B.byPh).sort((a, b) => a - b); if (P.length > 1) cost.phases = P.map(p => [`  Phase ${p}`, money(B.byPh[p].total)]);
  }
  const siteSf = (planMetrics().acres || 0) * SQFT_PER_ACRE, land = sketch.openByType().map(([l, a]) => [l, `${fmt(site.units === 'm' ? a * 0.09290304 : a, 0)} ${site.units === 'm' ? 'm²' : 'sf'}`, siteSf ? `${fmt(a / siteSf * 100, a / siteSf < 0.1 ? 1 : 0)}%` : '']);
  { const nt = sketch.plantedCount(); if (nt) land.push(['New trees', `${fmt(nt, 0)}`, '']); }
  const name = PROJ.list.find(p => p.id === PROJ.current)?.name || 'Site plan';
  const yr = sketch.timeline().y, img = drawSheet({ land, title: name, option: `${OPTS.current()?.name || ''}${yr != null ? ` · year +${yr}` : ''}`, date: new Date().toLocaleDateString(), plan, planFt, unit: site.units === 'm' ? 'm' : 'ft', view, cells, options, cost,
    credit: 'Preliminary — not survey data. Elevations: USGS 3DEP. Quantities as drawn; unit costs from the project cost table.' });
  img.toBlob(b => { saveBlob(`${name.replace(/[^\w-]+/g, '_')}_${(OPTS.current()?.name || 'plan').replace(/[^\w-]+/g, '_')}_summary.png`, b, 'image/png'); setStatus('Summary sheet saved.'); }, 'image/png');
}
// Test harness hook (tools/harness): only with ?harness in the address.
if (new URLSearchParams(location.search).has('harness')) window.__c2r = { replCsv, sketch, OPTS, dz, state, map, planMetrics, catchOf, drainToPonds, dzDraw, v3: () => v3, toScreen: p => toScreen(dzAffine(state.result), p[0], p[1]), fitPlan };
$('proj-file-save').addEventListener('click', async () => { $('proj-menu').hidden = true; await projFileSave(); });
$('proj-file-open').addEventListener('click', async () => { $('proj-menu').hidden = true; await projFileOpen(); });
// ----- Project file (download / open). Storage goes through one interface (fileStore) so a shared drive can be added. -----
const PROJECT_STORE = fileStore;
async function projFileSave() {
  const meta = PROJ.list.find(p => p.id === PROJ.current);
  const snap = projSnapshot();
  if (snap.design?.brush instanceof Float32Array) snap.design = { ...snap.design, brush: f32ToB64(snap.design.brush) };
  const name = meta?.name || `Site ${new Date().toLocaleDateString()}`;
  await PROJECT_STORE.save(name, snap);
  setStatus(`Project file saved: ${name}.`);
}
async function projFileOpen() {
  const got = await PROJECT_STORE.open();
  if (!got) return;
  if (got.error) { setStatus(`Couldn't open that file: ${got.error}.`, true); return; }
  if (!(await projAskSave(`Opening “${got.name}” replaces what's on the map.`))) return;
  const snap = got.data;
  if (snap.design && typeof snap.design.brush === 'string') snap.design = { ...snap.design, brush: b64ToF32(snap.design.brush) };
  await projLoadList();
  const id = `p${Date.now().toString(36)}`;
  PROJ.list.unshift({ id, name: got.name, created: new Date().toISOString(), updated: new Date().toISOString(), place: '', rect: snap.rect || null, features: snap.summary?.features || 0 });
  await idb.set(projDataKey(id), snap).catch(() => {});
  await projStoreList();
  await projOpen(id);
}

// ----- Recovering autosaved designs that aren't in a saved project -----
async function projFindOrphans() {
  const keys = (await idb.keys().catch(() => [])).filter(k => typeof k === 'string' && k.startsWith('design:'));
  const used = new Set();
  for (const p of PROJ.list) { const snap = await idb.get(projDataKey(p.id)).catch(() => null); if (snap?.designKey) used.add(snap.designKey); }
  const out = [];
  for (const key of keys) {
    if (used.has(key)) continue;
    const g = parseDesignKey(key), zone = g && zoneByCode(g.zone);
    if (!zone) continue;
    const saved = await idb.get(key).catch(() => null);
    if (!saved) continue;
    const pr = projector(zone);
    const corners = [[g.x0, g.y0], [g.x0 + (g.nx - 1) * g.s, g.y0], [g.x0 + (g.nx - 1) * g.s, g.y0 + (g.ny - 1) * g.s], [g.x0, g.y0 + (g.ny - 1) * g.s]].map(q => pr.inv(q));
    const lons = corners.map(q => q[0]), lats = corners.map(q => q[1]);
    const pad = 0.00002;
    const rect = [[Math.min(...lats) - pad, Math.min(...lons) - pad], [Math.max(...lats) + pad, Math.max(...lons) + pad]];
    const feats = saved.features?.length || 0, brushed = (saved.brush || []).some?.(v => v !== 0);
    if (!feats && !brushed) continue;
    out.push({ key, g, zone, rect, feats, brushed, saved });
  }
  return out;
}

async function projRecover(o) {
  const name = `Recovered ${fmtLatLon((o.rect[0][0] + o.rect[1][0]) / 2, (o.rect[0][1] + o.rect[1][1]) / 2)}`;
  const id = `p${Date.now().toString(36)}`;
  const k = o.saved.features?.find(f => f.p?.k)?.p.k;
  const settings = { ...store.get(), zone: String(o.zone.code), units: k && Math.abs(k - 1) > 1e-6 ? 'm' : 'ft' };
  const snap = { rect: o.rect, settings, origin: null, align: { ...align }, layers: { ...visibility }, prefix: folder.prefix, mode: 'design', view: null, designKey: o.key, design: o.saved, summary: { features: o.feats } };
  await idb.set(projDataKey(id), snap);
  PROJ.list.unshift({ id, name, created: new Date().toISOString(), updated: new Date().toISOString(), place: fmtLatLon((o.rect[0][0] + o.rect[1][0]) / 2, (o.rect[0][1] + o.rect[1][1]) / 2), rect: o.rect, features: o.feats });
  await projStoreList();
  PROJ.recover = null;
  projRender();
  setStatus(`Made “${name}” from an autosaved design.`);
}

// ----- Bar / menu -----
let projOutline = null;
function projShowOutline(rect) {
  if (projOutline) { map.removeLayer(projOutline); projOutline = null; }
  if (rect) projOutline = L.rectangle(rect, { color: '#38bdf8', weight: 2, dashArray: '6 4', fill: false, interactive: false }).addTo(map);
}

function projRender() {
  if (!$('proj-name')) return;
  const meta = PROJ.list.find(p => p.id === PROJ.current);
  $('proj-name').textContent = meta ? meta.name : 'Unsaved work';
  $('proj-bar').classList.toggle('has-project', !!meta);
  $('proj-bar').classList.toggle('dirty', !!PROJ.dirty && !!state.rect);
  $('proj-state').textContent = meta
    ? (PROJ.dirty ? '● unsaved changes' : PROJ.savedAt ? `saved ${PROJ.savedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : 'saved')
    : (state.rect ? 'not saved' : '');
  $('proj-save').hidden = !meta;
  $('proj-save').textContent = meta ? `Save “${meta.name}”` : 'Save';
  const ul = $('proj-list');
  const when = iso => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
  ul.innerHTML = PROJ.list.length ? PROJ.list.map(p => {
    const cur = p.id === PROJ.current;
    const name = PROJ.renaming === p.id
      ? `<input class="proj-rename" value="${escapeHtml(p.name)}" data-id="${p.id}">`
      : `<button type="button" class="proj-open" data-id="${p.id}" title="Open and zoom to this project"><b>${escapeHtml(p.name)}${cur ? ' <i class="proj-cur">open</i>' : ''}</b><span>${escapeHtml([p.place, p.features ? `${p.features} feature${p.features === 1 ? '' : 's'}` : '', when(p.updated)].filter(Boolean).join(' · '))}</span></button>`;
    return `<li class="proj-item${cur ? ' cur' : ''}" data-id="${p.id}">${name}
      <button type="button" class="proj-act" data-act="rename" data-id="${p.id}" title="Rename">✎</button>
      <button type="button" class="proj-act proj-del${PROJ.confirmDel === p.id ? ' confirm' : ''}" data-act="delete" data-id="${p.id}" title="Delete">${PROJ.confirmDel === p.id ? 'Delete?' : '🗑'}</button></li>`;
  }).join('') : '<li class="proj-empty">No saved projects yet.</li>';
  ul.querySelectorAll('.proj-open').forEach(b => b.addEventListener('click', () => projRequestOpen(b.dataset.id)));
  ul.querySelectorAll('.proj-item').forEach(li => {
    const p = PROJ.list.find(q => q.id === li.dataset.id);
    li.addEventListener('mouseenter', () => projShowOutline(p?.rect));
    li.addEventListener('mouseleave', () => projShowOutline(null));
  });
  ul.querySelectorAll('.proj-act').forEach(b => b.addEventListener('click', () => {
    const id = b.dataset.id;
    if (b.dataset.act === 'rename') { PROJ.renaming = id; PROJ.confirmDel = null; projRender(); const i = ul.querySelector('.proj-rename'); i?.focus(); i?.select(); return; }
    if (PROJ.confirmDel === id) projDelete(id); else { PROJ.confirmDel = id; projRender(); setTimeout(() => { if (PROJ.confirmDel === id) { PROJ.confirmDel = null; projRender(); } }, 4000); }
  }));
  const ri = ul.querySelector('.proj-rename');
  if (ri) {
    ri.addEventListener('keydown', e => { if (e.key === 'Enter') projRename(ri.dataset.id, ri.value); else if (e.key === 'Escape') { PROJ.renaming = null; projRender(); } e.stopPropagation(); });
    ri.addEventListener('blur', () => projRename(ri.dataset.id, ri.value));
  }
  // Recovery list
  const rl = $('proj-recover-list');
  if (PROJ.recover) {
    rl.hidden = false;
    rl.innerHTML = PROJ.recover.length ? PROJ.recover.map((o, i) => `<li class="proj-item"><button type="button" class="proj-open" data-i="${i}" title="Make this into a project"><b>${escapeHtml(fmtLatLon((o.rect[0][0] + o.rect[1][0]) / 2, (o.rect[0][1] + o.rect[1][1]) / 2))}</b><span>${o.feats} feature${o.feats === 1 ? '' : 's'}${o.brushed ? ' + brush grading' : ''} · ${escapeHtml(o.zone.name)}</span></button><button type="button" class="proj-act" data-i="${i}" title="Make project">＋</button></li>`).join('')
      : '<li class="proj-empty">Nothing to recover — every autosaved design is in a project.</li>';
    rl.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => projRecover(PROJ.recover[+b.dataset.i])));
    rl.querySelectorAll('.proj-item').forEach((li, i) => {
      li.addEventListener('mouseenter', () => projShowOutline(PROJ.recover[i]?.rect));
      li.addEventListener('mouseleave', () => projShowOutline(null));
    });
  } else rl.hidden = true;
}

$('proj-toggle').addEventListener('click', async () => {
  const menu = $('proj-menu');
  if (menu.hidden) { await projLoadList(); PROJ.recover = null; projRender(); }
  menu.hidden = !menu.hidden;
  if (menu.hidden) projShowOutline(null);
});
document.addEventListener('mousedown', e => { if (!$('proj-menu').hidden && !e.target.closest('#proj-bar')) { $('proj-menu').hidden = true; projShowOutline(null); } });
$('proj-save').addEventListener('click', async () => { await projSave(); $('proj-menu').hidden = true; });
$('proj-save-as').addEventListener('click', async () => {
  const meta = PROJ.list.find(p => p.id === PROJ.current);
  const name = $('proj-new-name').value || (meta ? `${meta.name} copy` : '');
  $('proj-new-name').value = '';
  await projSaveAs(name);
  $('proj-menu').hidden = true;
});
$('proj-new-name').addEventListener('keydown', e => { if (e.key === 'Enter') $('proj-save-as').click(); e.stopPropagation(); });
$('proj-new').addEventListener('click', async () => {
  $('proj-menu').hidden = true;
  if (!(await projAskSave('Starting a new project clears the map.'))) return;
  projDetach();
  if (dz.mode === 'design' || dz.mode === 'sketch' || dz.mode === 'diagram') setMode('existing');
  clearAll();
  OPTS.reset();
  pres.trace = null; pres.edit = null; pres.pick = null; pres.zone = null; presZoneStore(); presUi();
  PROJ.dirty = false; projRender();
  setStatus('Started a new blank project. Draw a site boundary to begin.');
});
$('proj-recover').addEventListener('click', async () => {
  $('proj-recover').disabled = true;
  try { PROJ.recover = await projFindOrphans(); } finally { $('proj-recover').disabled = false; }
  projRender();
});

(async () => {
  await projLoadList();
  try { const id = localStorage.getItem('c2r-project'); if (id && PROJ.list.some(p => p.id === id)) PROJ.current = id; } catch { /* ignore */ }
  // Older saves didn't keep the boundary in the index; fill it in for the hover outline.
  for (const p of PROJ.list) if (!p.rect) { const snap = await idb.get(projDataKey(p.id)).catch(() => null); if (snap?.rect) p.rect = snap.rect; }
  PROJ.dirty = false;
  projRender();
})();

// ---------- Utils ----------
function fmt(v, dec = 0) {
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}
function fmtLatLon(lat, lon) {
  return `${Math.abs(lat).toFixed(5)}°${lat >= 0 ? 'N' : 'S'}, ${Math.abs(lon).toFixed(5)}°${lon >= 0 ? 'E' : 'W'}`;
}
function dateRange(a, b) { return a && b && a !== b ? `${a} to ${b}` : (a || b); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

// ---------- Init ----------
fillZones();
restoreSettings();
// ---------- Clear all (map control) ----------
function clearAll() {
  if (pick.active) stopPick();
  drawn.clearLayers();
  state.rect = null;
  saveRect();
  for (const g of Object.values(state.mapGroups || {})) map.removeLayer(g);
  state.mapGroups = {};
  state.origin = null;
  session.set('origin', null);
  align.rot = 0; align.datum = null; saveAlign();
  $('rot-deg').value = '0'; $('datum').value = '';
  state.result = null;
  sketch.onSite(null);
  $('step-results').hidden = true;
  if (curView() !== 'map') document.querySelector('.tab[data-view="map"]').click();
  document.querySelector('.tab[data-view="preview"]').disabled = true;
  document.querySelector('.tab[data-view="3d"]').disabled = true;
  document.querySelector('.tab[data-view="walk"]').disabled = true;
  flowSet(false); $('flow-toggle').disabled = true; $('img-toggle').disabled = true;
  sunSet(false); $('sun-toggle').disabled = true;
  windSet(false); $('wind-toggle').disabled = true;
  updateLayerCounts(null);
  siteImgDraw();
  onSiteChanged(false);
  applyOrigin();
  if (dz.mode === 'design') { dzEnsure(); dzDraw(); }
  setStatus('Cleared');
}
const ClearControl = L.Control.extend({
  options: { position: 'topleft' },
  onAdd() {
    const el = L.DomUtil.create('div', 'leaflet-bar clear-control');
    el.innerHTML = '<a href="#" role="button" title="Clear site, layers and origin" aria-label="Clear all">Clear</a>';
    L.DomEvent.disableClickPropagation(el);
    el.querySelector('a').addEventListener('click', e => { e.preventDefault(); clearAll(); if (PROJ.current) { const n = PROJ.list.find(p => p.id === PROJ.current)?.name; projDetach(); setStatus(`Cleared. “${n}” is unchanged — open it from Projects.`); } });
    return el;
  },
});
map.addControl(new ClearControl());

// ---------- Hosted map data (settings) ----------
async function refreshHostedList() {
  const idx = await hostedContextIndex();
  const ul = $('hosted-states');
  if (!idx?.states?.length) { ul.innerHTML = '<li><span>No hosted data yet — the public OpenStreetMap servers are used everywhere.</span></li>'; return; }
  const title = id => id.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  ul.innerHTML = idx.states.map(st => `<li><span><strong>${escapeHtml(title(st.id))}</strong> — ${fmt(st.n.p, 0)} lots, ${fmt(st.n.w, 0)} sidewalks${st.n.m ? `, ${fmt(st.n.m, 0)} Microsoft buildings (${fmt(st.n.mh, 0)} with heights)` : ''}</span><span>OSM ${escapeHtml(st.src)} · ${st.mb} MB</span></li>`).join('');
}
refreshHostedList();

// ---------- Data refresh status + "Update data" (GitHub Actions) ----------
const GH = { repo: 'AMRJacob/Contours-to-Revit', wf: 'site.yml' };
const ghPage = `https://github.com/${GH.repo}/actions/workflows/${GH.wf}`;
const ghToken = () => { try { return localStorage.getItem('c2r-gh') || ''; } catch { return ''; } };
async function gh(path, opts = {}) {
  const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const t = ghToken();
  if (t) headers.Authorization = `Bearer ${t}`;
  const r = await fetch(`https://api.github.com/repos/${GH.repo}${path}`, { ...opts, headers: { ...headers, ...(opts.headers || {}) } });
  if (!r.ok && r.status !== 204) throw new Error(`GitHub ${r.status}${r.status === 401 || r.status === 403 ? ' (token missing permission?)' : ''}`);
  return r.status === 204 ? null : r.json();
}

async function checkDataStatus() {
  const el = $('data-status'), btn = $('update-data');
  const problems = [];
  let info = '';
  try {
    const idx = await hostedContextIndex();
    const built = idx?.states?.[0]?.built;
    if (built) {
      const age = Math.floor((Date.now() - Date.parse(built)) / 864e5);
      info = `Data built ${built} (${age === 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`}).`;
      if (age > 9) problems.push(`Data is ${age} days old.`);
    } else problems.push('No hosted data yet.');
  } catch { /* index missing */ }
  try {
    const wf = await gh(`/actions/workflows/${GH.wf}`);
    if (wf.state !== 'active') problems.push('The weekly refresh is paused (GitHub pauses it after 60 days without repository activity).');
    const runs = await gh(`/actions/workflows/${GH.wf}/runs?per_page=1`);
    const last = runs.workflow_runs?.[0];
    if (last?.status && last.status !== 'completed') info += ' An update is running now.';
    else if (last?.conclusion && last.conclusion !== 'success') problems.push(`The last update ${last.conclusion}.`);
  } catch (err) { info += ' (Couldn\'t reach GitHub to check the refresh job.)'; }
  el.className = 'data-status ' + (problems.length ? 'stale' : 'ok');
  el.textContent = problems.length ? `${problems.join(' ')} ${info}` : `${info} Weekly refresh is on.`;
  btn.classList.toggle('attention', problems.length > 0);
}

async function updateData() {
  const btn = $('update-data'), el = $('data-status');
  if (!ghToken()) { window.open(ghPage, '_blank', 'noopener'); el.textContent = 'Opened the job on GitHub — click "Run workflow" (and "Enable workflow" if shown). Data refreshes in about 3 minutes.'; return; }
  btn.disabled = true;
  try {
    const wf = await gh(`/actions/workflows/${GH.wf}`);
    if (wf.state !== 'active') await gh(`/actions/workflows/${GH.wf}/enable`, { method: 'PUT' });
    const started = Date.now();
    await gh(`/actions/workflows/${GH.wf}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
    el.className = 'data-status'; el.textContent = 'Update started on GitHub — this takes about 3 minutes…';
    for (let i = 0; i < 60; i++) {
      await new Promise(r => setTimeout(r, 10000));
      const runs = await gh(`/actions/workflows/${GH.wf}/runs?per_page=1&event=workflow_dispatch`);
      const run = runs.workflow_runs?.[0];
      if (!run || Date.parse(run.created_at) < started - 60000) continue;
      el.textContent = `Update ${run.status === 'completed' ? run.conclusion : run.status.replace('_', ' ')}…`;
      if (run.status === 'completed') {
        if (run.conclusion !== 'success') throw new Error(`the update ${run.conclusion} — see ${run.html_url}`);
        await new Promise(r => setTimeout(r, 20000)); // let Pages finish publishing
        ctxIndexReset();
        break;
      }
    }
  } catch (err) {
    el.className = 'data-status stale'; el.textContent = `Couldn't update: ${err.message}`;
    btn.disabled = false;
    return;
  }
  btn.disabled = false;
  await refreshHostedList();
  await checkDataStatus();
}

$('update-data').addEventListener('click', updateData);
$('gh-token').value = ghToken() ? '••••••••' : '';
$('gh-save').addEventListener('click', () => {
  const v = $('gh-token').value.trim();
  if (!v || v.startsWith('•')) return;
  try { localStorage.setItem('c2r-gh', v); } catch { /* ignore */ }
  $('gh-token').value = '••••••••';
  checkDataStatus();
});
$('gh-forget').addEventListener('click', () => { try { localStorage.removeItem('c2r-gh'); } catch { /* ignore */ } $('gh-token').value = ''; checkDataStatus(); });
// Admin tools (data status, Update data, state list) only with ?admin in the address.
const isAdmin = new URLSearchParams(location.search).has('admin');
document.querySelectorAll('.admin-only').forEach(el => { el.hidden = !isAdmin; });
if (isAdmin) checkDataStatus();

// Restore the last site boundary and picked origin (map view is restored when the map is created).
state.origin = session.get('origin');
const savedRect = session.get('rect');
if (savedRect) {
  const r = boundaryLayer(savedRect, session.get('poly'));
  drawn.addLayer(r);
  state.rect = r;
  onSiteChanged(true);
}
$('rot-deg').value = String(align.rot || 0);
$('datum').value = align.datum != null ? String(align.datum) : '';
updateTopoSummary();
applyOrigin();
updateZoneHint();
// ---------- Aerial imagery source (Settings) ----------
function imgDetailNote(site) {
  const r = imgRow(site);
  return r?.effIn ? ` — about ${fmtIn(r.effIn)} per pixel of real detail${r.year ? `, flown ${r.year}` : ''}` : '';
}
/** README: which sources were checked at this site and why the one used was picked. */
function imgReadmeLines(site) {
  const p = site.imageryProbe;
  if (!p?.results?.length) return [];
  const lab = r => `${r.src.label}${r.how === 'tiles' && r.src.kind !== 'tiles' ? ' (tiles)' : ''}`;
  const lines = ['Imagery sources checked at this site (detail measured from sample pixels; blank or patchy sources are not used):'];
  for (const r of p.results) {
    const used = site.imagerySrc && r.src.id === site.imagerySrc.id && r.how === site.imageryHow;
    lines.push(`  ${used ? '*' : '-'} ${lab(r)}${r.year ? ` (${r.year})` : ''}: ${r.status === 'ok' ? `about ${fmtIn(r.effIn)} per pixel` : r.why}${used ? '  <- used' : ''}`);
  }
  lines.push(`  Rule: ${imgChoice.prefer === 'new' ? 'newest source that is at most 1.5x coarser than the sharpest' : 'sharpest source (within 10 %, the newer one)'}${imgChoice.id !== 'auto' ? '; a source was chosen by hand in Settings' : ''}.`);
  return lines;
}
function imgUsedText(site) {
  if (!site) return 'Survey a site to see which sources cover it.';
  if (!site.imagerySrc) return `No imagery service returned photos for this site — hillshade shown.${site.imageryNotes?.length ? ` (${escapeHtml(site.imageryNotes.join('; '))})` : ''}`;
  const s = site.imagerySrc, r = imgRow(site);
  const asked = imgChoice.id === 'auto' ? '' : imgChoice.id === 'custom' ? (s.id === 'custom' ? '' : ' — the custom service failed, so the next best was used')
    : s.id === imgChoice.id ? '' : ' — your chosen source failed or has no photos here, so the next best was used';
  return `${escapeHtml(s.label)}${site.imageryHow === 'tiles' && s.kind !== 'tiles' ? ' (map tiles)' : ''}${r?.effIn ? ` · about ${fmtIn(r.effIn)}/px` : ''}${r?.year ? ` · ${r.year}` : ''}${asked}.`;
}
function imgUi() {
  const sel = $('img-src');
  const site = state.result;
  const flights = (site?.imageryProbe?.results || []).map(r => r.src).filter((s, i, a) => s.parent && a.findIndex(q => q.id === s.id) === i);
  const opt = s => `<option value="${s.id}">${escapeHtml(s.label)}${s.auto === false ? ' — not picked automatically' : ''}</option>`;
  const html = '<option value="auto">Automatic — best photos here</option>'
    + (flights.length ? `<optgroup label="Found at this site">${flights.map(opt).join('')}</optgroup>` : '')
    + STATE_LIST.map(st => `<optgroup label="${escapeHtml(st.name)}">${IMAGERY_SOURCES.filter(s => imgStateOf(s) === st.code && !s.flights).map(opt).join('')}</optgroup>`).join('')
    + `<optgroup label="National">${IMAGERY_SOURCES.filter(s => !imgStateOf(s)).map(opt).join('')}</optgroup>`
    + '<option value="custom">Custom ArcGIS service…</option>';
  if (sel.dataset.html !== html) { sel.innerHTML = html; sel.dataset.html = html; }
  sel.value = [...sel.options].some(o => o.value === imgChoice.id) ? imgChoice.id : 'auto';
  $('img-custom-row').hidden = imgChoice.id !== 'custom';
  if (document.activeElement !== $('img-custom')) $('img-custom').value = imgChoice.custom;
  for (const r of document.querySelectorAll('input[name="img-prefer"]')) r.checked = r.value === imgChoice.prefer;
  const box = $('img-states');
  if (!box.childElementCount) {
    box.innerHTML = STATE_LIST.map(st => `<label class="check"><input type="checkbox" value="${st.code}"> ${escapeHtml(st.name)} <span class="img-muted">(${st.count} services)</span></label>`).join('');
  }
  for (const c of box.querySelectorAll('input')) c.checked = imgChoice.states.includes(c.value);
  $('img-used').innerHTML = `This site: ${imgUsedText(site)}`;
  // Every source checked at this site, best first.
  const p = site?.imageryProbe, tb = $('img-table');
  if (!p?.results?.length) { tb.hidden = true; $('img-recheck').hidden = !site; }
  else {
    const order = imgRank(p.results, imgChoice.prefer).map(([q, h]) => `${q.id}:${h}`);
    const rows = p.results.slice().sort((a, b) => {
      const ia = order.indexOf(`${a.src.id}:${a.how}`), ib = order.indexOf(`${b.src.id}:${b.how}`);
      return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib);
    });
    tb.innerHTML = '<thead><tr><th>Source</th><th>Year</th><th title="Real detail measured from sample pixels">Detail</th><th></th></tr></thead><tbody>'
      + rows.map(r => {
        const used = site.imagerySrc && r.src.id === site.imagerySrc.id && r.how === site.imageryHow;
        const tl = r.how === 'tiles' && r.src.kind !== 'tiles' ? ' (tiles)' : '';
        const st = r.status === 'ok' ? `${fmtIn(r.effIn)}${r.nativeIn && r.measuredIn && r.measuredIn > r.nativeIn * 1.15 ? `<span class="img-muted" title="Published pixel size ${fmtIn(r.nativeIn)}"> (pub. ${fmtIn(r.nativeIn)})</span>` : ''}`
          : `<span class="img-muted">${escapeHtml(r.why)}</span>`;
        return `<tr class="${used ? 'used' : ''} ${r.status === 'ok' ? '' : 'bad'}" title="${escapeHtml(r.src.publisher || '')}"><td>${used ? '✓ ' : ''}${escapeHtml(r.src.label + tl)}</td><td>${r.year || '—'}</td><td>${st}</td>`
          + `<td>${r.status === 'ok' && !used ? `<button type="button" class="img-link" data-imguse="${escapeHtml(r.src.id)}">Use</button>` : ''}</td></tr>`;
      }).join('') + '</tbody>';
    tb.hidden = false;
    $('img-recheck').hidden = false;
  }
  $('img-checked').textContent = p?.checked ? `Checked ${new Date(p.checked).toLocaleString()}${p.notes?.length ? ` · ${p.notes.join('; ')}` : ''}.` : '';
  const si = $('src-imagery'); if (si) si.innerHTML = imgUsedText(site);
}
const imgStateOf = s => s.state || null;
let imgBusy = 0;
async function refreshImagery() {
  imgUi();
  const site = state.result;
  if (!site) return;
  const seq = ++imgBusy;
  $('img-used').textContent = 'This site: loading…';
  const r = await fetchImagery(site.zone, site.box);
  if (seq !== imgBusy || state.result !== site) return;
  Object.assign(site, { imagery: r.bitmap, imageryCredit: r.credit, imagerySrc: r.src, imageryHow: r.how, imageryNotes: r.notes, imageryProbe: r.probe });
  site._aerial = null;
  site.meta = buildMeta(site);
  drawUnderlayThumb();
  renderPreview();
  v3Dirty();
  imgUi();
  siteImgDraw();
  updateLayerCounts(site);
  setStatus(r.src ? `Aerial imagery: ${r.src.label}${imgDetailNote(site)}.` : 'No imagery service returned photos for this site.', !r.src);
}
function imgSetChoice(id) {
  imgChoice.id = id;
  try { localStorage.setItem('c2r-imgsrc', imgChoice.id); } catch { /* ignore */ }
  imgUi();
  if (imgChoice.id !== 'custom' || customSource(imgChoice.custom)) refreshImagery();
}
$('img-src').addEventListener('change', e => imgSetChoice(e.target.value));
$('img-table').addEventListener('click', e => { const b = e.target.closest('[data-imguse]'); if (b) imgSetChoice(b.dataset.imguse); });
for (const r of document.querySelectorAll('input[name="img-prefer"]')) {
  r.addEventListener('change', () => {
    imgChoice.prefer = r.value === 'new' ? 'new' : 'sharp';
    try { localStorage.setItem('c2r-imgprefer', imgChoice.prefer); } catch { /* ignore */ }
    refreshImagery();
  });
}
$('img-states').addEventListener('change', () => {
  imgChoice.states = [...$('img-states').querySelectorAll('input:checked')].map(c => c.value);
  try { localStorage.setItem('c2r-imgstates', JSON.stringify(imgChoice.states)); } catch { /* ignore */ }
  refreshImagery();
});
$('img-recheck').addEventListener('click', () => {
  const site = state.result;
  if (!site) return;
  probeForget(site.zone, site.box);
  refreshImagery();
});
$('img-custom').addEventListener('change', e => {
  const v = e.target.value.trim();
  if (v && !customSource(v)) { $('img-custom-msg').textContent = 'Paste an ArcGIS address ending in /MapServer or /ImageServer (https).'; return; }
  $('img-custom-msg').textContent = '';
  imgChoice.custom = v;
  try { localStorage.setItem('c2r-imgcustom', v); } catch { /* ignore */ }
  refreshImagery();
});
imgUi();

// ---------- Info on hover (map and 3D): the parcel's county record, the zoning district and the FEMA flood zone under the cursor ----------
var parcelTip = document.createElement('div');
parcelTip.className = 'parcel-tip'; parcelTip.hidden = true;
document.body.appendChild(parcelTip);
var parcelHov = { pc: null, hi: null, raf: 0 };
// Each of the three has its own "info on hover" switch under its layer; the card shows whichever apply at the cursor.
const hovOn = () => {
  const c = state.result?.context, v = visibility; if (!c) return null;
  const o = { parcel: !!(c.parcels?.length && v.parcels && v.parcelInfo), zoning: !!((c.zoning || []).length && v.zoning && v.zoningInfo), flood: !!(c.floodZones?.length && v.flood && v.floodInfo),
    util: !!((c.utilities || []).length && v.utilInfo && (v.utilWater || v.utilSewer || v.utilStorm)) };
  return o.parcel || o.zoning || o.flood || o.util ? o : null;
};
/** The parcel containing native (x, y): the smallest one when they overlap. */
function parcelAt(site, x, y) {
  let best = null;
  for (const pc of site.context.parcels) {
    let inside = false;
    for (const R of pc.rings) for (let a = 0, k = R.length - 1; a < R.length; k = a++) {
      const [ax, ay] = R[a], [bx, by] = R[k];
      if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
    }
    if (inside && (!best || (pc.acres ?? Infinity) < (best.acres ?? Infinity))) best = pc;
  }
  return best;
}
/** The card: parcel record, zoning district and flood zone — whichever were found at the cursor. */
function hoverHtml(h) {
  const c = state.result.context, zsrc = c.zoningSrc, parts = [], notes = [];
  const row = (k, v) => (v ? `<div><dt>${k}</dt><dd>${escapeHtml(String(v))}</dd></div>` : '');
  const pc = h.pc;
  // Zoning: the parcel's own district when there is one (and the one at the cursor if the parcel spans two).
  const zone = h.on.zoning ? (pc?.zone || h.zone) : null, split = zone && h.zone && h.zone.zone !== zone.zone ? h.zone : null;
  const zoneRow = !h.on.zoning ? '' : zone
    ? `<div><dt>Zoning</dt><dd><i class="pt-sw" style="background:${zone.color}"></i>${escapeHtml(zone.zone)}${h.over ? ` + ${escapeHtml(h.over.zone)}` : ''}${split ? ` <span class="pt-na">(${escapeHtml(split.zone)} at the cursor)</span>` : ''}</dd></div>${zone.name ? `<div class="pt-zn">${escapeHtml(zone.name)}${h.over?.name ? ` · ${escapeHtml(h.over.name)}` : ''}</div>` : ''}`
    : h.over ? `<div><dt>Zoning</dt><dd>${escapeHtml(h.over.zone)}</dd></div>${h.over.name ? `<div class="pt-zn">${escapeHtml(h.over.name)}</div>` : ''}`
      : pc ? '<div><dt>Zoning</dt><dd class="pt-na">none mapped here</dd></div>' : '';
  if (zone || h.over) notes.push(`Zoning: ${escapeHtml(zsrc.city)} zoning map, ${escapeHtml(zsrc.asOf)}.`);
  // Flood: the FEMA zone at the cursor.
  const fz = h.fz;
  let floodRows = '';
  if (fz) {
    const kind = fz.floodway ? 'Regulatory floodway' : fz.sfha ? '1% annual chance (SFHA)' : fz.shadedX ? '0.2% annual chance' : /^X$/i.test(fz.zone) ? 'Minimal flood hazard' : /^D$/i.test(fz.zone) ? 'Undetermined' : '';
    floodRows = `<div><dt>Flood zone</dt><dd><i class="pt-sw" style="background:${fz.sfha ? '#3b82f6' : fz.shadedX ? '#93c5fd' : '#e5e7eb'}"></i>${escapeHtml(fz.shadedX ? 'X (shaded)' : fz.zone)}</dd></div>${kind ? `<div class="pt-zn">${kind}</div>` : ''}`
      + (fz.bfe !== null && fz.bfe !== undefined ? row('Base flood elev.', `${fz.bfe}${fz.bfeUnit ? ` ${String(fz.bfeUnit).toLowerCase() === 'feet' ? 'ft' : fz.bfeUnit}` : ''}${fz.datum ? ` ${fz.datum}` : ''}`) : '');
    notes.push('Flood: FEMA National Flood Hazard Layer.');
  }
  // Utility: the pipe or structure under the cursor, shown first.
  if (h.ut) {
    const u = h.ut, U = UTIL[u.kind];
    const bits = [utilSize(u), u.material, u.year ? `built ${u.year}` : '', u.priv ? 'private' : ''].filter(Boolean).join(' · ');
    parts.push(`<div class="pt-ut"><i class="pt-sw" style="background:${U.color}"></i><strong>${escapeHtml(u.what)}</strong>${bits ? `<span>${escapeHtml(bits)}</span>` : ''}${u.id ? `<span class="pt-na">ID ${escapeHtml(u.id)}</span>` : ''}</div>`);
    notes.push(`Utilities: ${escapeHtml(c.utilSrc?.area || '')} records, approximate — not a locate.`);
  }
  if (pc) {
    const i = pc.info || {}, money = v => (v === null || v === undefined ? '' : `$${fmt(v, 0)}`);
    const date = i.dataDate > 1e11 ? new Date(i.dataDate).toLocaleDateString(undefined, { year: 'numeric', month: 'short' }) : '';
    parts.push(`<strong>${escapeHtml(pc.owner || 'Owner not listed')}</strong>
      ${i.address ? `<span class="pt-addr">${escapeHtml(i.address)}${i.city ? `, ${escapeHtml(i.city)}` : ''}</span>` : ''}
      <dl>${row('Parcel', pc.id)}${row('Area', Number.isFinite(pc.acres) ? `${fmt(pc.acres, pc.acres < 10 ? 2 : 1)} ac` : '')}
      ${row('Total value', money(i.total))}${row('Land', money(i.land))}${row('Improvements', money(i.imp))}${row('Assessed', money(i.assessed))}
      ${row('Type', i.type)}${row('Subdivision', i.subdivision)}${row('S-T-R', i.str)}
      ${zoneRow}${floodRows}</dl>`);
    notes.unshift(`County assessor data${i.county ? ` · ${escapeHtml(i.county)} County` : ''}${date ? ` · ${date}` : ''}, via the Arkansas GIS Office.`);
  } else if (zoneRow || floodRows) parts.push(`<dl class="pt-only">${zoneRow}${floodRows}</dl>`);
  return `${parts.join('')}<small>${notes.join(' ')}</small>`;
}
/** The mapped flood hazard zone containing native (x, y), or null (plain zone X counts as none). */
function floodAt(c, x, y) {
  let best = null;
  for (const z of c.floodZones || []) {
    let inside = false;
    for (const R of z.rings) for (let a = 0, k = R.length - 1; a < R.length; k = a++) {
      const [ax, ay] = R[a], [bx, by] = R[k];
      if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
    }
    if (!inside) continue;
    // Plain zone X is FEMA's "nothing mapped here" and covers most ground: no card for it.
    if (!z.sfha && !z.shadedX && !z.floodway && /^X$/i.test(String(z.zone).trim())) continue;
    const rank = z.floodway ? 3 : z.sfha ? 2 : z.shadedX ? 1 : 0;
    if (!best || rank > best.rank) best = { z, rank };
  }
  return best?.z || null;
}
/** The zoning district containing native (x, y), or null. */
function zoneAt(c, x, y, overlay = false) {
  for (const z of c.zoning || []) {
    if (!!z.overlay !== overlay) continue;
    let inside = false;
    for (const R of z.rings) for (let a = 0, k = R.length - 1; a < R.length; k = a++) {
      const [ax, ay] = R[a], [bx, by] = R[k];
      if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
    }
    if (inside) return z;
  }
  return null;
}
/** The shown utility line or point nearest native (x, y) within `tol` (native units), or null. */
function utilAt(c, x, y, tol) {
  let best = null, bd = tol;
  for (const u of c.utilities || []) {                          // a hydrant or manhole under the cursor beats the pipe it sits on
    if (u.geom !== 'point' || !visibility[UTIL[u.kind].key]) continue;
    const d = Math.hypot(u.pt[0] - x, u.pt[1] - y); if (d < bd) { bd = d; best = u; }
  }
  if (best) return best;
  for (const u of c.utilities || []) {
    if (u.geom !== 'line' || !visibility[UTIL[u.kind].key]) continue;
    for (const l of u.lines) for (let i = 1; i < l.length; i++) {
      const a = l[i - 1], b = l[i], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
      if (d < bd) { bd = d; best = u; }
    }
  }
  return best;
}
function parcelTipHide() {
  if (!parcelHov.key && parcelTip.hidden) return;
  parcelHov.pc = null; parcelHov.key = null; parcelTip.hidden = true;
  if (parcelHov.hi) { map.removeLayer(parcelHov.hi); parcelHov.hi = null; }
}
/** Show the record for the parcel at native (x, y) beside the cursor (page px); null hides it. */
function parcelTipAt(xy, cx, cy, onMap, tol = 8) {
  const site = state.result, on = site && xy ? hovOn() : null;
  if (!on) { parcelTipHide(); return; }
  const c = site.context;
  const h = {
    on,
    pc: on.parcel ? parcelAt(site, xy[0], xy[1]) : null,
    zone: on.zoning ? zoneAt(c, xy[0], xy[1]) : null,
    over: on.zoning ? zoneAt(c, xy[0], xy[1], true) : null,
    fz: on.flood ? floodAt(c, xy[0], xy[1]) : null,
    ut: on.util ? utilAt(c, xy[0], xy[1], tol) : null,
  };
  if (!h.pc && !h.zone && !h.over && !h.fz && !h.ut) { parcelTipHide(); return; }
  const key = [h.pc, h.zone, h.over, h.fz, h.ut];
  if (!parcelHov.key || key.some((k, i) => k !== parcelHov.key[i])) { parcelHov.key = key; parcelTip.innerHTML = hoverHtml(h); }
  if (h.pc !== parcelHov.pc) {
    parcelHov.pc = h.pc;
    if (parcelHov.hi) { map.removeLayer(parcelHov.hi); parcelHov.hi = null; }
    if (onMap && h.pc) {
      const p = projector(site.zone);
      parcelHov.hi = L.polygon(h.pc.rings.map(R => R.map(([x, y]) => { const [lon, lat] = p.inv([x, y]); return [lat, lon]; })), { color: '#ffffff', weight: 2.5, fillColor: '#ff4fd8', fillOpacity: 0.14, interactive: false }).addTo(map);
    }
  }
  parcelTip.hidden = false;
  const w = parcelTip.offsetWidth, hh = parcelTip.offsetHeight, m = 14;
  parcelTip.style.left = `${Math.max(6, cx + m + w > innerWidth - 6 ? cx - m - w : cx + m)}px`;
  parcelTip.style.top = `${Math.max(6, Math.min(innerHeight - hh - 6, cy + m))}px`;
}
{
  const later = fn => { cancelAnimationFrame(parcelHov.raf); parcelHov.raf = requestAnimationFrame(fn); };
  const mapEv = e => {
    const site = state.result, oe = e.originalEvent;
    if (!site || !hovOn() || oe?.buttons || oe?.target?.closest?.('.leaflet-control, .leaflet-top, .leaflet-bottom')) { parcelTipHide(); return; }
    const pj = projector(site.zone), xy = pj.fwd([e.latlng.lng, e.latlng.lat]);
    const q = map.containerPointToLatLng(e.containerPoint.add([9, 0])), xq = pj.fwd([q.lng, q.lat]);   // 9 px on the map, in native units
    const tol = Math.hypot(xq[0] - xy[0], xq[1] - xy[1]);
    later(() => parcelTipAt(xy, oe.clientX, oe.clientY, true, tol));
  };
  map.on('mousemove', mapEv);
  map.on('click', e => { if (e.originalEvent?.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches) mapEv(e); });   // phones: tap a parcel
  map.on('mouseout movestart zoomstart', parcelTipHide);
  const stage = $('v3-stage');
  stage.addEventListener('pointermove', e => {
    if (!v3 || !hovOn() || e.buttons || pres.trace || pres.edit || pres.pick || e.target.tagName !== 'CANVAS') { parcelTipHide(); return; }
    const r = stage.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, cx = e.clientX, cy = e.clientY;
    later(() => { const p = v3.pickGround(sx, sy); parcelTipAt(p, cx, cy, false); });
  });
  stage.addEventListener('pointerleave', parcelTipHide);
  document.querySelectorAll('.tab[data-view]').forEach(t => t.addEventListener('click', parcelTipHide));
}

// ---------- Presentation image: the 3D view saved as a picture, with a background choice, a ground fade and a
// highlighted zone (traced, or made from picked parcels) that keeps its own fade level ----------
var pres = { bg: 'transparent', color: '#ffffff', size: '1', fmt: 'png', fade: 0, zoneFade: 0, line: true, lineColor: '#e8913f', legend: false, zone: null, trace: null, edit: null, pick: null };
try { const o = JSON.parse(localStorage.getItem('c2r-present') || 'null'); if (o) for (const k of ['bg', 'color', 'size', 'fmt', 'fade', 'zoneFade', 'line', 'lineColor', 'legend']) if (typeof o[k] === typeof pres[k]) pres[k] = o[k]; } catch { /* ignore */ }
try { const z = JSON.parse(localStorage.getItem('c2r-preszone') || 'null'); if (z?.pts?.length >= 3) pres.zone = z; } catch { /* ignore */ }   // the last border, for work not saved as a project
/** The border changed (traced, edited, removed, or a project brought its own): keep it for this browser too. */
function presZoneStore() { try { if (pres.zone) localStorage.setItem('c2r-preszone', JSON.stringify(pres.zone)); else localStorage.removeItem('c2r-preszone'); } catch { /* ignore */ } }
function presStore() { try { const { bg, color, size, fmt, fade, zoneFade, line, lineColor, legend } = pres; localStorage.setItem('c2r-present', JSON.stringify({ bg, color, size, fmt, fade, zoneFade, line, lineColor, legend })); } catch { /* ignore */ } }
const presBg = () => (pres.bg === 'transparent' ? 'transparent' : pres.bg === 'white' ? '#ffffff' : pres.bg === 'custom' ? pres.color : null);
/** The zone's corners for this site (native XY), or null: it belongs to the coordinate system it was traced in. */
const presZone = site => {
  const z = pres.zone, b = site.box;
  if (!z || !(z.pts?.length >= 3) || String(z.epsg) !== String(site.zone.code)) return null;
  const all = z.rings?.length ? z.rings : [z.pts];
  return all.some(R => R.some(([x, y]) => x >= b.xmin && x <= b.xmax && y >= b.ymin && y <= b.ymax)) ? z.pts : null;   // a border from another site is left alone
};
/** Every outline of the highlighted zone: one traced border, or the outlines (and holes) of the picked parcels. */
const presRings = site => (presZone(site) ? (pres.zone.rings?.length ? pres.zone.rings : [pres.zone.pts]) : null);
/** How the 3D ground is shown in Diagram: the aerial fade, and the highlighted zone with its own fade and outline. */
function presLook(site) {
  const dgm = dz.mode === 'diagram';
  const zone = dgm ? presRings(site) : null;
  return { fade: dgm ? dg.fade : 0, zone, zoneFade: zone ? pres.zoneFade : 0, line: zone && pres.line ? pres.lineColor : null };
}
function presSizePx() {
  const el = v3?.renderer.domElement; if (!el?.width) return null;
  const w = pres.size === '4k' ? 3840 : el.width * (Number(pres.size) || 1);
  return [Math.round(w), Math.round(w * el.height / el.width)];
}
function presUi() {
  if (!$('pres-save')) return;
  $('pres-bg').value = pres.bg; $('pres-color').value = pres.color; $('pres-color').hidden = pres.bg !== 'custom';
  $('pres-size').value = pres.size; $('pres-fmt').value = pres.fmt;
  $('pres-zfade').value = String(Math.round(pres.zoneFade * 100)); $('pres-zfade-v').textContent = `${Math.round(pres.zoneFade * 100)}%`;
  $('pres-legend').checked = pres.legend;
  $('pres-line').checked = pres.line; $('pres-linec').value = pres.lineColor; $('pres-linec').hidden = !pres.line;
  const site = state.result, has = !!(site && presZone(site)), tr = !!pres.trace, ed = !!pres.edit, pk = !!pres.pick;
  const multi = has && pres.zone.rings?.length > 1, nPar = site?.context?.parcels?.length || 0;
  $('pres-zone-opts').hidden = !has || tr; $('pres-clear').hidden = !has || tr || ed || pk;
  $('pres-trace').hidden = ed || pk;
  $('pres-trace').textContent = tr ? 'Cancel' : has ? 'Redraw' : 'Create a highlighted zone';
  $('pres-trace').title = tr ? '' : 'Trace the zone on the ground, point by point';
  $('pres-trace').setAttribute('aria-pressed', String(tr));
  $('pres-pick').hidden = tr || ed || !nPar;
  $('pres-pick').textContent = pk ? 'Done' : 'From parcels';
  $('pres-pick').setAttribute('aria-pressed', String(pk));
  $('pres-edit').hidden = !has || tr || pk || multi;
  $('pres-edit').textContent = ed ? 'Done' : 'Edit border';
  $('pres-edit').setAttribute('aria-pressed', String(ed));
  $('pres-delpt').hidden = !ed;
  $('pres-delpt').disabled = !ed || pres.edit.sel == null || pres.zone.pts.length <= 3;
  $('pres-hint').textContent = tr ? (pres.trace.pts.length < 3 ? 'Click points around the project on the ground. Right-drag orbits, wheel-drag pans.' : 'Double-click, press Enter or click the first point to finish. Backspace removes the last point.')
    : ed ? 'Drag a point to move it. Right-click to add a point there (or drag a small dot on an edge). Click a point, then Delete (or double-click it) to remove it. Right-drag orbits.'
    : pk ? `Click parcels to add or remove them${pres.pick.sel.size ? ` — ${pres.pick.sel.size} picked` : ''}; the zone follows their lot lines. Enter or Done to finish.${vis().parcels ? '' : ' Turn on Parcels in the Layers panel to see the lot lines.'}`
    : has ? (multi ? 'Made from parcels in more than one piece: use From parcels to change it.' : '')
    : `Trace a zone on the ground${nPar ? ', or pick parcels and the zone follows their lot lines' : ''}. Inside it the ground keeps its own fade level.`;
  const in3d = curView() === '3d', px = in3d ? presSizePx() : null, jpgClear = pres.fmt === 'jpg' && pres.bg === 'transparent';
  $('pres-px').textContent = in3d ? (px ? `${px[0].toLocaleString()} × ${px[1].toLocaleString()} px` : '') + (jpgClear ? ' · JPG has no transparency: white is used' : '')
    : 'Saves the 3D view with these settings. While the Plan view is up, the plan map is saved as shown (PNG; background and size don\'t apply, and basemap tiles are left out).';
  $('dg-zone-sum').textContent = has ? (pres.zone.pids?.length ? `${pres.zone.pids.length} parcel${pres.zone.pids.length === 1 ? '' : 's'}` : 'traced') : 'none';
  $('dg-export-sum').textContent = in3d ? `3D · ${pres.fmt.toUpperCase()}` : 'plan · PNG';
}
/** End whichever zone tool is running (tracing, editing, picking parcels). */
function presStop() { if (pres.trace) presTraceEnd(false); if (pres.edit) presEditEnd(); if (pres.pick) presPickEnd(); }
/** The zone tools work on the 3D ground: bring the 3D view up first (it loads the first time), then run fn. */
function presIn3d(fn) {
  if (!state.result) return;
  if (v3 && curView() === '3d') { fn(); return; }
  document.querySelector('.tab[data-view="3d"]').click();
  let n = 0; const t = setInterval(() => { if (v3 && curView() === '3d' && v3.mesh) { clearInterval(t); fn(); } else if (++n > 80) clearInterval(t); }, 150);
}
function presChanged(rebuild = true) { presStore(); presUi(); if (rebuild) v3Dirty(); }

// Tracing: left clicks on the 3D ground add corners (left-drag stops orbiting meanwhile; right-drag orbits).
function presTraceStart() {
  if (!v3 || !state.result) return;
  if (pres.edit) presEditEnd();
  if (pres.pick) presPickEnd();
  pres.trace = { pts: [], down: null, hover: null, nav: v3.controls.mouseButtons.LEFT === -1 };
  v3.sketchNav(true);
  $('v3-stage').classList.add('pres-tracing');
  presUi();
}
function presTraceEnd(keep) {
  const tr = pres.trace; if (!tr) return;
  pres.trace = null;
  v3?.setDraft(null);
  v3?.sketchNav(tr.nav);
  $('v3-stage').classList.remove('pres-tracing');
  if (keep && tr.pts.length >= 3 && state.result) {
    const first = !pres.zone;
    pres.zone = { epsg: state.result.zone.code, pts: tr.pts.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]) };
    presZoneStore();
    // A zone with the same fade inside and out shows nothing but its outline: start with the surroundings faded.
    projTouch();
  }
  presUi(); v3Dirty();
}
// Picking parcels: each click on the 3D ground adds or removes the parcel there, and the zone becomes the outline of
// the picked parcels (neighbours merged along their shared lot lines; parcels apart from each other stay separate pieces).
const pcKey = pc => `${pc.id || ''}|${pc.rings[0]?.[0]?.map(v => Math.round(v)).join(',')}`;
function presPickStart() {
  const site = state.result; if (!v3 || !site?.context?.parcels?.length) return;
  if (pres.trace) presTraceEnd(false);
  if (pres.edit) presEditEnd();
  const had = new Set(presZone(site) ? pres.zone.pids || [] : []);
  pres.pick = { sel: new Set(site.context.parcels.filter(pc => had.has(pcKey(pc)))), down: null, run: 0, first: !presZone(site), nav: v3.controls.mouseButtons.LEFT === -1 };
  v3.sketchNav(true);
  $('v3-stage').classList.add('pres-tracing');
  parcelTipHide();
  presUi();
}
function presPickEnd() {
  const pk = pres.pick; if (!pk) return;
  pres.pick = null;
  v3?.sketchNav(pk.nav);
  $('v3-stage').classList.remove('pres-tracing');
  presUi();
}
/** The picked set changed: merge the parcels' outlines and make that the zone. */
async function presPickApply() {
  const pk = pres.pick, site = state.result; if (!pk || !site) return;
  const run = ++pk.run, list = [...pk.sel];
  let pieces = [];
  if (list.length) {
    try {
      const { unionPolygons } = await import('./bool.js' + new URL(import.meta.url).search);
      pieces = await unionPolygons(list.map(pc => pc.rings), 0.15 * zoneUnitsPerMeter(site.zone));
    } catch (err) {                                              // no geometry kernel: each parcel keeps its own outline
      console.warn('parcel outlines not merged:', err);
      pieces = list.map(pc => pc.rings);
    }
  }
  if (pres.pick !== pk || run !== pk.run) return;               // a later click, or the mode ended, while merging
  const r2 = R => R.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
  const rings = pieces.flat().map(r2).filter(R => R.length > 2);
  if (rings.length) {
    const area = R => { let t = 0; for (let i = 0, k = R.length - 1; i < R.length; k = i++) t += (R[k][0] + R[i][0]) * (R[k][1] - R[i][1]); return Math.abs(t); };
    const pts = rings.reduce((a, R) => (area(R) > area(a) ? R : a));
    pres.zone = { epsg: site.zone.code, pts, rings, pids: list.map(pcKey) };
    pk.first = false;
  } else pres.zone = null;
  presZoneStore(); projTouch(); presUi(); v3Dirty();
}
function presPickClick(e) {
  const pk = pres.pick, site = state.result, { p } = presTracePick(e); if (!pk || !site || !p) return;
  const pc = parcelAt(site, p[0], p[1]);
  if (!pc) { setStatus('No parcel there — click inside a lot.'); return; }
  if (pk.sel.has(pc)) pk.sel.delete(pc); else pk.sel.add(pc);
  presUi();
  presPickApply();
}
{
  const stage = $('v3-stage'), onCanvas = e => e.target.tagName === 'CANVAS';
  stage.addEventListener('pointerdown', e => { if (pres.pick && e.button === 0 && onCanvas(e)) { e.stopPropagation(); pres.pick.down = [e.clientX, e.clientY]; } }, true);
  stage.addEventListener('pointerup', e => {
    const pk = pres.pick; if (!pk || e.button !== 0 || !pk.down) return;
    e.stopPropagation();
    const moved = Math.hypot(e.clientX - pk.down[0], e.clientY - pk.down[1]); pk.down = null;
    if (moved <= 6 && onCanvas(e)) presPickClick(e);
  }, true);
  for (const ev of ['click', 'mousedown', 'mouseup', 'dblclick']) stage.addEventListener(ev, e => { if (pres.pick && e.button === 0 && onCanvas(e)) e.stopPropagation(); }, true);
  window.addEventListener('keydown', e => {
    if (!pres.pick || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || (e.key !== 'Escape' && e.key !== 'Enter')) return;
    presPickEnd(); e.stopPropagation(); e.preventDefault();
  }, true);
}
function presTraceDraw() {
  const tr = pres.trace; if (!tr || !v3) return;
  const pts = tr.hover ? [...tr.pts, tr.hover] : tr.pts;
  v3.setDraft(pts.length ? pts : null, pts.length >= 3);
}
function presTracePick(e) {
  const r = $('v3-stage').getBoundingClientRect();
  return { sx: e.clientX - r.left, sy: e.clientY - r.top, p: v3.pickGround(e.clientX - r.left, e.clientY - r.top) };
}

// Editing the saved border: drag a corner, drag an edge's middle dot to add a corner, Delete / double-click removes one.
const presEdit3 = () => pres.zone.pts.map(([x, y]) => [x, y, v3.groundAt(x, y)]);
const presEditMids = P => P.map((a, i) => { const b = P[(i + 1) % P.length], x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2; return [x, y, v3.groundAt(x, y)]; });
function presEditStart() {
  const site = state.result; if (!v3 || !site || !presZone(site)) return;
  if (pres.trace) presTraceEnd(false);
  if (pres.pick) presPickEnd();
  if (pres.zone.rings) { delete pres.zone.rings; delete pres.zone.pids; }   // from here on it is a hand-edited border
  pres.edit = { sel: null, drag: null, changed: false, nav: v3.controls.mouseButtons.LEFT === -1 };
  v3.sketchNav(true);
  presEditDraw(); presUi();
}
function presEditEnd() {
  const ed = pres.edit; if (!ed) return;
  pres.edit = null;
  v3?.setDraft(null);
  v3?.sketchNav(ed.nav);
  $('v3-stage').classList.remove('pres-grab');
  presUi(); v3Dirty();
}
function presEditDraw() {
  if (!pres.edit || !v3 || !pres.zone) return;
  const P = presEdit3();
  v3.setDraft(P, true, { mids: pres.edit.drag ? [] : presEditMids(P), sel: pres.edit.sel });
}
/** The border changed: keep it, flag the project, redraw the ground (after a pause while dragging). */
function presEditChanged() { presZoneStore(); projTouch(); v3Dirty(); }
/** What is under the cursor: { i } a corner, { mid: i } the dot after corner i, or null. */
function presEditHit(sx, sy) {
  const P = presEdit3(), near = (p, r) => { const q = v3.project(...p); return q && Math.hypot(q[0] - sx, q[1] - sy) <= r; };
  const touch = matchMedia('(pointer: coarse)').matches ? 8 : 0;
  for (let i = 0; i < P.length; i++) if (near(P[i], 11 + touch)) return { i };
  const M = presEditMids(P);
  for (let i = 0; i < M.length; i++) if (near(M[i], 9 + touch)) return { mid: i };
  return null;
}
function presEditRemove(i) {
  const pts = pres.zone?.pts; if (!pres.edit || i == null || !pts || pts.length <= 3) return;
  pts.splice(i, 1); pres.edit.sel = null;
  presEditDraw(); presUi(); presEditChanged();
}
{
  const stage = $('v3-stage'), onCanvas = e => e.target.tagName === 'CANVAS';
  stage.addEventListener('pointerdown', e => {
    if ((!pres.trace && !pres.edit) || e.button !== 0 || !onCanvas(e)) return;
    e.stopPropagation();                                          // not the sketch / grading tools, not the orbit
    if (pres.trace) { pres.trace.down = [e.clientX, e.clientY]; return; }
    const ed = pres.edit, { sx, sy } = presTracePick(e), hit = presEditHit(sx, sy);
    if (!hit) { ed.sel = null; presEditDraw(); presUi(); return; }
    let i = hit.i;
    if (hit.mid != null) {                                        // a new corner, dragged straight away
      const P = pres.zone.pts, a = P[hit.mid], b = P[(hit.mid + 1) % P.length];
      i = hit.mid + 1; P.splice(i, 0, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]); ed.changed = true;
    }
    ed.sel = i; ed.drag = { i, at: [e.clientX, e.clientY], moved: hit.mid != null };
    try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    stage.classList.add('pres-grab');
    presEditDraw(); presUi();
  }, true);
  stage.addEventListener('pointermove', e => {
    if (pres.edit) {
      const ed = pres.edit, d = ed.drag;
      if (!d) { if (onCanvas(e) && !(e.buttons & 7)) { const { sx, sy } = presTracePick(e); stage.classList.toggle('pres-grab', !!presEditHit(sx, sy)); } return; }
      if (!d.moved && Math.hypot(e.clientX - d.at[0], e.clientY - d.at[1]) < 4) return;
      const { p } = presTracePick(e); if (!p) return;
      d.moved = true; ed.changed = true;
      pres.zone.pts[d.i] = [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100];
      presEditDraw(); v3Dirty();
      return;
    }
    const tr = pres.trace; if (!tr || !onCanvas(e) || e.buttons & 6) return;
    tr.hover = presTracePick(e).p; presTraceDraw();
  }, true);
  /** Right-click while editing: a new corner there, on the nearest edge of the border. */
  const editAddAt = e => {
    const { p } = presTracePick(e), P = pres.zone?.pts; if (!p || !P) return;
    let best = 0, bd = Infinity;
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
      if (d < bd) { bd = d; best = i; }
    }
    P.splice(best + 1, 0, [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]);
    pres.edit.sel = best + 1;
    presEditDraw(); presUi(); presEditChanged();
  };
  stage.addEventListener('pointerdown', e => { if (pres.edit && e.button === 2 && onCanvas(e)) pres.edit.rdown = [e.clientX, e.clientY]; }, true);
  stage.addEventListener('pointerup', e => {
    const ed = pres.edit; if (!ed || e.button !== 2 || !ed.rdown) return;
    const still = Math.hypot(e.clientX - ed.rdown[0], e.clientY - ed.rdown[1]) < 5; ed.rdown = null;
    if (still && onCanvas(e)) editAddAt(e);                       // a right-drag still orbits
  }, true);
  stage.addEventListener('contextmenu', e => { if (pres.edit) e.preventDefault(); }, true);
  const editUp = e => {
    const ed = pres.edit; if (!ed?.drag) return;
    try { stage.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    ed.drag = null;
    presEditDraw(); presUi();
    if (ed.changed) { ed.changed = false; presEditChanged(); }
  };
  stage.addEventListener('pointercancel', editUp, true);
  stage.addEventListener('pointerup', e => {
    if (pres.edit) { if (e.button === 0) { e.stopPropagation(); editUp(e); } return; }
    const tr = pres.trace; if (!tr || e.button !== 0 || !tr.down) return;
    e.stopPropagation();
    const moved = Math.hypot(e.clientX - tr.down[0], e.clientY - tr.down[1]); tr.down = null;
    if (moved > 6) return;
    const { sx, sy, p } = presTracePick(e); if (!p) return;
    if (tr.pts.length >= 3) {                                     // clicking the first point closes the zone
      const f = v3.project(...tr.pts[0]);
      if (f && Math.hypot(f[0] - sx, f[1] - sy) < 12) { presTraceEnd(true); return; }
    }
    const last = tr.pts.at(-1), q = last && v3.project(...last);
    if (q && Math.hypot(q[0] - sx, q[1] - sy) < 4) return;        // the second click of a double-click
    tr.pts.push(p); tr.hover = null; presTraceDraw(); presUi();
  }, true);
  for (const ev of ['click', 'mousedown', 'mouseup']) stage.addEventListener(ev, e => { if ((pres.trace || pres.edit) && e.button === 0 && onCanvas(e)) e.stopPropagation(); }, true);
  stage.addEventListener('dblclick', e => {
    if (!pres.trace && !pres.edit) return;
    e.stopPropagation(); e.preventDefault();
    if (pres.trace) { if (pres.trace.pts.length >= 3) presTraceEnd(true); return; }
    const { sx, sy } = presTracePick(e), hit = presEditHit(sx, sy);
    if (hit?.i != null) presEditRemove(hit.i);
  }, true);
  window.addEventListener('keydown', e => {
    if ((!pres.trace && !pres.edit) || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const tr = pres.trace;
    if (tr) {
      if (e.key === 'Escape') presTraceEnd(false);
      else if (e.key === 'Enter') { if (tr.pts.length >= 3) presTraceEnd(true); }
      else if (e.key === 'Backspace') { tr.pts.pop(); presTraceDraw(); presUi(); }
      else return;
    } else if (e.key === 'Escape' || e.key === 'Enter') presEditEnd();
    else if (e.key === 'Delete' || e.key === 'Backspace') presEditRemove(pres.edit.sel);
    else return;
    e.stopPropagation(); e.preventDefault();
  }, true);
}

/** What the picture shows, for the legend: [{ title, items: [{ label, color, kind: 'fill' | 'line' | 'dash' | 'hatch' }] }]. */
function legendGroups(site, in3d) {
  const v = vis(), c = site.context, groups = [];
  if (c && v.zoning && (c.zoning || []).length) {
    const src = c.zoningSrc, base = c.zoning.filter(z => !z.overlay), items = [];
    const coloured = v.zoningFill || v.zoningParcels;
    // Districts actually coloured: all on the site, or only those some parcel carries when colouring by parcel.
    const codes = v.zoningFill ? new Set(base.map(z => z.zone)) : v.zoningParcels ? new Set(c.parcels.map(pc => pc.zone?.zone).filter(Boolean)) : new Set();
    for (const code of [...codes].sort()) { const z = base.find(q => q.zone === code); items.push({ label: z.name ? `${code}  ${z.name}` : code, color: z.color, kind: 'fill' }); }
    if (!coloured) items.push({ label: 'Zoning district boundary', color: '#b794f6', kind: 'line' });
    for (const z of c.zoning.filter(q => q.overlay).filter((q, i, a) => a.findIndex(w => w.zone === q.zone) === i)) items.push({ label: z.name ? `${z.zone}  ${z.name}` : z.zone, color: z.color, kind: 'dash' });
    groups.push({ title: `Zoning${src?.city ? ` — ${src.city}, ${src.asOf}` : ''}`, items });
  }
  const sk = sketch.legendItems().map(i => ({ ...i, kind: 'fill' }));
  if (sk.length) groups.push({ title: 'Proposed', items: sk });
  const site_ = [];
  const zone = presZone(site);
  if (in3d && zone && pres.line && dz.mode === 'diagram') site_.push({ label: 'Highlighted zone', color: pres.lineColor, kind: 'line' });
  if (c && v.parcels && c.parcels.length) site_.push({ label: 'Property lines (county assessor)', color: '#ff4fd8', kind: 'line' });
  const ut = Object.entries(UTIL).filter(([k, U]) => v[U.key] && (c?.utilities || []).some(u => u.kind === k)).map(([k, U]) => ({ label: { water: 'Water main / hydrant', sewer: 'Sanitary sewer / manhole', storm: 'Storm drain' }[k], color: U.color, kind: 'line' }));
  if (ut.length) groups.push({ title: `Utilities — ${c.utilSrc?.area || ''} (approximate)`, items: ut });
  if (c && v.flood && c.floodZones.some(z => z.sfha || z.shadedX)) site_.push({ label: 'FEMA flood zone', color: '#8ec5ff', kind: 'hatch' });
  if (v.contours && site.contours?.length) site_.push({ label: `Contours${in3d ? ' (index)' : ''}`, color: '#ffb347', kind: 'line' });
  if (c && v.roads && c.roads?.length) site_.push({ label: 'Road centerlines', color: '#ffe066', kind: 'dash' });
  if (dz.mode === 'diagram') {
    const d = sketch.dgColors();
    if (BUILDING_SOURCES.some(b => v[b.key] && (c?.[b.key] || []).length) && /^#/.test(d.bldg || '')) site_.push({ label: 'Existing buildings', color: d.bldg, kind: 'fill' });
    if (v.trees && c?.trees?.length && /^#/.test(d.tree || '')) site_.push({ label: 'Existing trees', color: d.tree, kind: 'fill' });
  }
  if (site_.length) groups.push({ title: 'Site', items: site_ });
  return groups;
}
/** Draw the legend as a panel in the bottom-left corner of an image canvas (sized to the image). */
function drawLegend(canvas, groups) {
  if (!groups.length) return;
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, u = Math.max(0.7, Math.min(W, H * 1.6) / 1400);
  const row = 19 * u, pad = 12 * u, sw = 22 * u, gap = 8 * u, head = 22 * u;
  const fItem = `${Math.round(12.5 * u)}px "IBM Plex Sans", system-ui, sans-serif`, fHead = `600 ${Math.round(12.5 * u)}px "IBM Plex Sans", system-ui, sans-serif`;
  let w = 0, h = pad * 2 - 4 * u;
  for (const G of groups) {
    g.font = fHead; w = Math.max(w, g.measureText(G.title).width);
    g.font = fItem; for (const it of G.items) w = Math.max(w, sw + gap + g.measureText(it.label).width);
    h += head + G.items.length * row + 4 * u;
  }
  w += pad * 2;
  const x0 = 16 * u, y0 = H - h - 16 * u;
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowBlur = 10 * u; g.shadowOffsetY = 2 * u;
  g.fillStyle = 'rgba(255,255,255,0.94)'; g.beginPath(); g.roundRect(x0, y0, w, h, 6 * u); g.fill();
  g.shadowColor = 'transparent'; g.strokeStyle = 'rgba(31,41,55,0.35)'; g.lineWidth = u; g.stroke();
  let y = y0 + pad;
  g.textBaseline = 'middle';
  for (const G of groups) {
    g.font = fHead; g.fillStyle = '#111827'; g.fillText(G.title, x0 + pad, y + head / 2 - 2 * u); y += head;
    g.font = fItem;
    for (const it of G.items) {
      const cy = y + row / 2, sx = x0 + pad;
      if (it.kind === 'fill') {
        g.fillStyle = it.color; g.fillRect(sx, cy - 6.5 * u, sw, 13 * u);
        g.strokeStyle = 'rgba(31,41,55,0.55)'; g.lineWidth = 0.8 * u; g.strokeRect(sx, cy - 6.5 * u, sw, 13 * u);
      } else if (it.kind === 'hatch') {
        g.save(); g.beginPath(); g.rect(sx, cy - 6.5 * u, sw, 13 * u); g.clip();
        g.strokeStyle = '#1d4ed8'; g.lineWidth = u;
        for (let k = -2; k < 6; k++) { g.beginPath(); g.moveTo(sx + k * 5 * u, cy + 7 * u); g.lineTo(sx + k * 5 * u + 13 * u, cy - 7 * u); g.stroke(); }
        g.restore(); g.strokeStyle = '#1d4ed8'; g.lineWidth = 1.2 * u; g.strokeRect(sx, cy - 6.5 * u, sw, 13 * u);
      } else {
        // Light line colours are made for the aerial; give them a dark casing so they read on the white panel.
        g.setLineDash(it.kind === 'dash' ? [6 * u, 4 * u] : []);
        g.strokeStyle = 'rgba(31,41,55,0.7)'; g.lineWidth = 4.2 * u; g.beginPath(); g.moveTo(sx, cy); g.lineTo(sx + sw, cy); g.stroke();
        g.strokeStyle = it.color; g.lineWidth = 2.4 * u; g.beginPath(); g.moveTo(sx, cy); g.lineTo(sx + sw, cy); g.stroke();
        g.setLineDash([]);
      }
      g.fillStyle = '#1f2937'; g.fillText(it.label, sx + sw + gap, cy + 0.5 * u);
      y += row;
    }
    y += 4 * u;
  }
  g.restore();
}

/** Save the 3D view as shown, at the chosen size, background and file type. */
async function presSave() {
  const site = state.result; if (!site) return;
  presStop();
  if (curView() !== '3d' || !v3) { dgExport(); return; }
  const btn = $('pres-save'); btn.disabled = true; btn.textContent = 'Rendering…';
  await tick();
  try {
    const jpg = pres.fmt === 'jpg', px = presSizePx();
    v3.setBackdrop(presBg());
    let img;
    try { img = v3.renderImage(px?.[0]); } finally { v3.setBackdrop(null); }
    if (dz.mode === 'diagram') img.getContext('2d').drawImage(sketch.overlay(), 0, 0, img.width, img.height);   // block and parking labels
    if (pres.legend) drawLegend(img, legendGroups(site, true));
    if (jpg && pres.bg === 'transparent') {
      const flat = document.createElement('canvas'); flat.width = img.width; flat.height = img.height;
      const g = flat.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, flat.width, flat.height); g.drawImage(img, 0, 0);
      img = flat;
    }
    const type = jpg ? 'image/jpeg' : 'image/png';
    const blob = await new Promise(res => img.toBlob(res, type, 0.92));
    if (!blob) throw new Error('image too large for this browser');
    const name = (PROJ.list.find(p => p.id === PROJ.current)?.name || folder.prefix || 'site').replace(/[^\w-]+/g, '_');
    saveBlob(`${name}_3d.${jpg ? 'jpg' : 'png'}`, blob, type);
    setStatus(`Saved the 3D view — ${img.width.toLocaleString()} × ${img.height.toLocaleString()} px${!jpg && pres.bg === 'transparent' ? ', transparent background' : ''}.`);
  } catch (e) {
    console.error(e);
    setStatus(`The image could not be made: ${e.message}`, true);
  } finally { btn.disabled = false; btn.textContent = 'Save image'; }
}
$('pres-save').addEventListener('click', presSave);
$('pres-bg').addEventListener('change', e => { pres.bg = e.target.value; presChanged(false); });
$('pres-color').addEventListener('input', e => { pres.color = e.target.value; presChanged(false); });
$('pres-size').addEventListener('change', e => { pres.size = e.target.value; presChanged(false); });
$('pres-fmt').addEventListener('change', e => { pres.fmt = e.target.value; presChanged(false); });
$('pres-zfade').addEventListener('input', e => { pres.zoneFade = Number(e.target.value) / 100; presChanged(); });
$('pres-legend').addEventListener('change', e => { pres.legend = e.target.checked; presChanged(false); });
$('pres-line').addEventListener('change', e => { pres.line = e.target.checked; presChanged(); });
$('pres-linec').addEventListener('input', e => { pres.lineColor = e.target.value; presChanged(); });
$('pres-trace').addEventListener('click', () => (pres.trace ? presTraceEnd(false) : presIn3d(presTraceStart)));
$('pres-pick').addEventListener('click', () => (pres.pick ? presPickEnd() : presIn3d(presPickStart)));
$('pres-clear').addEventListener('click', () => { pres.zone = null; presZoneStore(); projTouch(); presUi(); v3Dirty(); });
$('pres-edit').addEventListener('click', () => (pres.edit ? presEditEnd() : presIn3d(presEditStart)));
$('pres-delpt').addEventListener('click', () => presEditRemove(pres.edit?.sel));
window.addEventListener('resize', () => presUi());
presUi();

// ---------- Diagram: a north arrow lying on the 3D ground (white, true north), dragged to where it reads best ----------
var north = { on: false, at: null, epsg: null, color: '#ffffff', lift: 0, drag: null };
try { const o = JSON.parse(localStorage.getItem('c2r-north') || 'null'); if (o) { north.on = !!o.on; north.at = Array.isArray(o.at) ? o.at : null; north.epsg = o.epsg || null; if (/^#[0-9a-f]{6}$/i.test(o.color || '')) north.color = o.color; if (o.lift > 0) north.lift = Number(o.lift); } } catch { /* ignore */ }
function northStore() { try { localStorage.setItem('c2r-north', JSON.stringify({ on: north.on, at: north.at, epsg: north.epsg, color: north.color, lift: north.lift })); } catch { /* ignore */ } }
/** Where the arrow sits (native XY, its middle) and how long it is: its saved spot on this site, else near the north-east corner. */
function northSpot(site) {
  const b = site.box, S = Math.max(b.xmax - b.xmin, b.ymax - b.ymin) * 0.075;
  let at = north.at && String(north.epsg) === String(site.zone.code) && north.at[0] >= b.xmin && north.at[0] <= b.xmax && north.at[1] >= b.ymin && north.at[1] <= b.ymax ? north.at : null;
  if (!at) {                                                    // the first spot with ground under it, from the NE corner inward
    for (const [fx, fy] of [[0.88, 0.84], [0.12, 0.84], [0.88, 0.14], [0.12, 0.14], [0.5, 0.5]]) { const q = [b.xmin + (b.xmax - b.xmin) * fx, b.ymin + (b.ymax - b.ymin) * fy]; if (siteInside(site, q[0], q[1])) { at = q; break; } }
  }
  return { at: at || [(b.xmin + b.xmax) / 2, (b.ymin + b.ymax) / 2], S };
}
/** The arrow as triangles and outline segments draped on the ground (a dart with an N beyond its tip). */
function northGeom(site) {
  const { at, S } = northSpot(site);
  let cv = 0; try { const [lon, lat] = projector(site.zone).inv(at); cv = convergence(site.zone, lon, lat) * Math.PI / 180; } catch { /* grid north */ }
  const fx = Math.sin(cv), fy = Math.cos(cv), rx = fy, ry = -fx;   // forward = true north, right = east of it
  const lift = Math.max(S * 0.03, 0.4 * zoneUnitsPerMeter(site.zone) * 0.3048);
  // On the ground it follows the slope; raised (north.lift, output units above the ground at its middle) it floats level.
  const zc = v3.groundAt(at[0], at[1]), up = north.lift > 0;
  const P = (u, v) => { const x = at[0] + (rx * u + fx * (v - 0.5)) * S, y = at[1] + (ry * u + fy * (v - 0.5)) * S; let z = up ? zc : v3.groundAt(x, y); if (!Number.isFinite(z)) z = zc; return [x, y, z + lift + (up ? north.lift / (v3.ex || 1) : 0)]; };   // true height, like the trees and buildings
  const tris = [], edges = [];
  const poly = pts => { const Q = pts.map(([u, v]) => P(u, v)); for (let i = 1; i + 1 < Q.length; i++) tris.push(...Q[0], ...Q[i], ...Q[i + 1]); for (let i = 0; i < Q.length; i++) edges.push(...Q[i], ...Q[(i + 1) % Q.length]); };
  poly([[0, 0.78], [-0.3, 0], [0, 0.17]]); poly([[0, 0.78], [0, 0.17], [0.3, 0]]);                     // the dart, two halves
  const w = 0.045, n0 = 0.86, n1 = 1.12, nx = 0.1;                                                    // the N
  poly([[-nx - w, n0], [-nx + w, n0], [-nx + w, n1], [-nx - w, n1]]);
  poly([[nx - w, n0], [nx + w, n0], [nx + w, n1], [nx - w, n1]]);
  poly([[-nx - w, n1], [-nx + w, n1], [nx + w, n0], [nx - w, n0]]);
  const c = north.color, lum = (parseInt(c.slice(1, 3), 16) * 299 + parseInt(c.slice(3, 5), 16) * 587 + parseInt(c.slice(5, 7), 16) * 114) / 1000;
  return { tris, edges, at, S, color: c, edgeColor: lum > 140 ? '#2b3338' : '#f4f4f1' };
}
function northDraw() {
  if (!v3) return;
  const site = state.result, on = north.on && dz.mode === 'diagram' && site && v3.mesh;
  v3.setNorth(on ? northGeom(site) : null);
}
/** Is screen point (stage px) on the arrow? */
function northHit(sx, sy) {
  const site = state.result; if (!north.on || dz.mode !== 'diagram' || !site || !v3?.north) return false;
  const { at, S } = northSpot(site), z = v3.groundAt(at[0], at[1]) + (north.lift > 0 ? north.lift / (v3.ex || 1) : 0), c = v3.project(at[0], at[1], z), e = v3.project(at[0] + S * 0.5, at[1], z);
  return !!c && Math.hypot(c[0] - sx, c[1] - sy) <= Math.max(16, e ? Math.hypot(e[0] - c[0], e[1] - c[1]) : 0);
}
{
  const stage = $('v3-stage'), onCanvas = e => e.target.tagName === 'CANVAS', busy = () => pres.trace || pres.edit || pres.pick;
  const at = e => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  stage.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !onCanvas(e) || busy() || !northHit(...at(e))) return;
    e.stopPropagation(); e.preventDefault();
    north.drag = { ctl: v3.controls.enabled }; v3.controls.enabled = false;
    try { stage.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    stage.classList.add('pres-grab'); parcelTipHide();
  }, true);
  stage.addEventListener('pointermove', e => {
    if (!north.drag) { if (north.on && dz.mode === 'diagram' && onCanvas(e) && !(e.buttons & 7) && !busy()) stage.classList.toggle('pres-grab', northHit(...at(e))); return; }
    e.stopPropagation();
    const p = v3.pickGround(...at(e)), site = state.result; if (!p || !site || !siteInside(site, p[0], p[1])) return;
    north.at = [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100]; north.epsg = site.zone.code;
    northDraw();
  }, true);
  const up = e => {
    if (!north.drag) return;
    e.stopPropagation();
    v3.controls.enabled = north.drag.ctl; north.drag = null;
    try { stage.releasePointerCapture(e.pointerId); } catch { /* ignore */ }
    stage.classList.remove('pres-grab');
    northStore(); projTouch();
  };
  stage.addEventListener('pointerup', up, true); stage.addEventListener('pointercancel', up, true);
  for (const ev of ['click', 'mousedown', 'mouseup']) stage.addEventListener(ev, e => { if (north.drag && onCanvas(e)) e.stopPropagation(); }, true);
}
function northUi() {
  $('dg-north').checked = north.on; $('dg-north-opts').hidden = !north.on;
  $('dg-north-color').value = north.color; $('dg-north-lift').value = String(north.lift);
  $('dg-north-unit').textContent = units() === 'ft' ? 'ft' : 'm';
}
northUi();
$('dg-north-color').addEventListener('input', e => { north.color = e.target.value; northStore(); projTouch(); northDraw(); });
$('dg-north-lift').addEventListener('input', e => { north.lift = Math.max(0, Math.min(500, Number(e.target.value) || 0)); northStore(); projTouch(); northDraw(); });
$('dg-north').addEventListener('change', e => { north.on = e.target.checked; northUi(); northStore(); projTouch(); if (north.on && state.result && curView() !== '3d') document.querySelector('.tab[data-view="3d"]').click(); else northDraw(); });

// ---------- 3D view ----------
// three.js is only downloaded the first time the 3D tab is opened.
var v3 = null, v3Loading = null, v3Timer = 0, v3ExistSegs = null;
const v3Design = () => { const site = state.result; return site && dz.site === site && dz.design?.edited ? dz.design : null; };
const v3Surf = () => (document.querySelector('input[name="v3s"]:checked')?.value === 'exist' || !v3Design() ? 'exist' : 'prop');
/** 3D "Both": the proposed ground with the original ghosted over it where it changes. */
const v3Both = () => v3Surf() === 'prop' && document.querySelector('input[name="v3s"]:checked')?.value === 'both';

async function v3Open() {
  if (!state.result) return;
  if (!v3) {
    const msg = $('v3-msg');
    msg.hidden = false; msg.textContent = 'Loading the 3D viewer…';
    try {
      v3Loading = v3Loading || import(`./view3d.js?v=${VERSION}`);
      const m = await v3Loading;
      if (!v3) { v3 = new m.SiteView3D($('v3-stage')); v3.setExaggeration(Number($('v3-ex').value)); v3.setSpeed(Number($('v3-speed').value)); v3.setAerial(Number($('v3-aerial').value) / 100); }
      msg.hidden = true;
    } catch (e) {
      console.error(e);
      msg.textContent = 'The 3D view could not start — this browser may have WebGL turned off.';
      return;
    }
  }
  if (curView() !== '3d') return;
  v3.show(true);
  const ex = walkOn() ? 1 : Number($('v3-ex').value);   // walking is at true scale
  if (v3.ex !== ex) v3.setExaggeration(ex);
  v3Build();
  v3.setWalk(walkOn(), walkOpts());
  sketch.attach3d(walkOn() ? null : v3);   // the sketch toolbar and tools carry on in 3D (not while walking: drags look)
  dzAttach();                   // and so do the grading tools
  flowKick();
}

function v3Dirty() {
  if (!v3 || curView() !== '3d') return;
  clearTimeout(v3Timer);
  v3Timer = setTimeout(() => { v3Build(); flowKick(); }, 120);
}

const v3SiteIds = new WeakMap(); let v3SiteN = 0;
function v3SiteId(site) { if (!v3SiteIds.has(site)) v3SiteIds.set(site, ++v3SiteN); return v3SiteIds.get(site); }
function v3Build(resetView = false) {
  const site = state.result;
  if (!v3 || !site) return;
  const des = v3Design();
  const seg = $('v3-surf');
  seg.hidden = !des; // nothing to compare until the site design has changes
  const prop = v3Surf() === 'prop';
  const both = v3Both();
  if ((!prop || both) && (!v3ExistSegs || v3ExistSegs.site !== site)) {
    v3ExistSegs = { site, ...contourSegments(site.grid, contourLevels(site.stats.min, site.stats.max, site.interval), L => isMajor(L, site.interval)) };
  }
  let segs = prop ? dz.prop : v3ExistSegs;
  if (prop && dz.contourVer !== des.version) {
    const pg = des.grid();
    segs = contourSegments(pg, dzLevels(pg), L => isMajor(L, site.interval));
  }
  const fresh = v3.site !== site;
  v3.setSurface({
    g: site.grid, z: prop ? des.z : site.grid.z, delta: prop && dz.showCf ? des.delta : null, box: site.box, k: site.toOut,
    image: v3Texture(site), cutFillScale: dz.site === site ? dzScale() : 5, major: visibility.contours ? segs?.major : null, majorLv: segs?.majorLv,
    minor: visibility.contours ? segs?.minor : null, minorLv: segs?.minorLv,
    resetZ: fresh, resetView: fresh || resetView,
  });
  v3.site = site;
  v3.setGhost?.(both ? { z: site.grid.z, delta: des.delta, seg: v3ExistSegs } : null);
  v3.setFeatures(prop ? v3Features(des, site) : []);
  // Buildings and trees don't follow the grading: while the ground is being shaped they are rebuilt only when
  // something they show changes (rebuilding ~thousands of trees every live update was most of a 3D frame).
  const bSig = [v3SiteId(site), v3.ex, v3.z0, JSON.stringify(vis()), [...(treesDesignShown() ? bldgsRemoved() : TREE_EMPTY)].join(';'), treesDesignShown(), curView(), v3Both(), dz.params.treeShow, sketch.diagram, sketch.version].join('|');
  if (v3.bSig !== bSig) {
    const vb = v3Buildings(site);
    v3.setBuildings(vb, { keys: vb.keys, colors: vb.colors });
    v3.setBuildingCuts?.(vb.caps);
    v3.setDemoBuildings?.(vb.demo);
    v3.bSig = bSig;
  }
  northDraw();
  v3.setTreeOpacity(dz.mode === 'diagram' ? 1 - dg.treeFade : 1);
  v3.setSketch(sketch.tris(v3.ex || 1), sketch.parking3d());
  v3.setDiagram(dz.mode === 'diagram');
  presUi();
  const dgC = sketch.dgColors();
  // Lidar trees (the ones the design removes: gone in Proposed, ghosted red in Both) + trees planted in Sketch.
  const lid = (visibility.trees ? site.context?.trees || [] : []).filter(t => siteInside(site, t.x, t.y)), rm = prop ? treesRemoved() : TREE_EMPTY, ghost = both && dz.params.treeShow !== false;
  const allTrees = [...(rm.size ? lid.flatMap(t => (!rm.has(treeKey(t)) ? [t] : ghost ? [{ ...t, ghost: true }] : [])) : lid), ...sketch.trees3d()];
  // Diagram: trees standing inside the highlighted zone keep their natural greens (the rest take the diagram tint).
  const hz = dz.mode === 'diagram' ? presRings(site) : null;
  const inHz = hz && (t => { let inside = false; for (const R of hz) for (let a = 0, k = R.length - 1; a < R.length; k = a++) { const [ax, ay] = R[a], [bx, by] = R[k]; if ((ay > t.y) !== (by > t.y) && t.x < ax + (t.y - ay) / (by - ay) * (bx - ax)) inside = !inside; } return inside; });
  let h = allTrees.length;
  for (const t of allTrees) h = (h * 31 + Math.round(t.x * 8) * 7 + Math.round(t.y * 8) + (t.ghost ? 1 : 0)) | 0;
  const tSig = [v3SiteId(site), h, v3.ex, v3.z0, dz.mode, sketch.version, String(dgC.tree), hz ? JSON.stringify(hz) : ''].join('|');
  if (v3.tSig !== tSig) {
    v3.setTrees(allTrees.length ? allTrees : null, { base: dgC.tree, paint: t => dgC.painted('t', treeKey(t)), natural: inHz || null });
    v3.tSig = tSig;
  }
  v3.setNotes(sketch.notes3d());
  v3.setRevit(sketch.revit3d());
  sunApply3d();
  if (windS.on) { try { windFlowEnsure(site); windFaces(); } catch (e) { console.warn('wind faces', e); } }
}

/** Ground image for the 3D view: the aerial plus the map layers that are switched on (cached per site + layers). */
let v3Tex = null, v3TexBase = null;
function v3Texture(site) {
  if (!site.imagery) return null;
  const look = presLook(site);
  const wImg = windS.on && $('wind-ground').checked && windS.flow && windS.site === site ? windGroundImage() : null;
  const bkey = JSON.stringify(vis());
  const sS = visibility.slope ? slopeSurface() : null, sImg = sS ? slopeImage(site, sS) : null;
  const key = JSON.stringify([bkey, look, wImg ? windS.gKey : '', sS ? `${sS.prop}|${sS.ver}` : '']);
  if (v3Tex && v3Tex.site === site && v3Tex.key === key) return v3Tex.canvas;
  // The aerial and map layers are drawn once per layer set; fades, the highlighted zone and the wind map go on a copy.
  if (!v3TexBase || v3TexBase.site !== site || v3TexBase.key !== bkey) {
    const bc = document.createElement('canvas');
    bc.width = site.imagery.width; bc.height = site.imagery.height;
    drawMap(bc, { ...site, tinted: false, vis: vis() }, 'texture');
    v3TexBase = { site, key: bkey, canvas: bc };
  }
  const plain = !look.fade && !look.zone && !wImg && !sImg;
  const c = plain ? v3TexBase.canvas : document.createElement('canvas');
  if (!plain) {
    c.width = v3TexBase.canvas.width; c.height = v3TexBase.canvas.height;
    const g = c.getContext('2d'), b = site.box, sx = c.width / (b.xmax - b.xmin), sy = c.height / (b.ymax - b.ymin);
    g.drawImage(v3TexBase.canvas, 0, 0);
    const white = a => `rgba(250,250,247,${a})`;
    if (look.zone) {                                              // one fade outside the highlighted zone, another inside
      const ring = new Path2D();
      for (const R of look.zone) {
        R.forEach(([x, y], i) => { const px = (x - b.xmin) * sx, py = (b.ymax - y) * sy; if (i) ring.lineTo(px, py); else ring.moveTo(px, py); });
        ring.closePath();
      }
      if (look.fade) { const out = new Path2D(); out.rect(0, 0, c.width, c.height); out.addPath(ring); g.fillStyle = white(look.fade); g.fill(out, 'evenodd'); }
      if (look.zoneFade) { g.fillStyle = white(look.zoneFade); g.fill(ring, 'evenodd'); }
      if (look.line) { g.strokeStyle = look.line; g.lineWidth = Math.max(3, Math.max(c.width, c.height) / 500); g.lineJoin = 'round'; g.stroke(ring); }
    } else if (look.fade) { g.fillStyle = white(look.fade); g.fillRect(0, 0, c.width, c.height); }   // fade toward white
    if (sImg) {                                                   // slope classes on the 3D ground
      const G = site.grid;
      g.save(); g.globalAlpha = 0.5; g.imageSmoothingEnabled = false;
      g.drawImage(sImg, (G.x0 - G.s / 2 - b.xmin) * sx, (b.ymax - (G.y0 + (G.ny - 0.5) * G.s)) * sy, G.nx * G.s * sx, G.ny * G.s * sy);
      g.restore();
    }
    if (wImg) {                                                   // ground wind map on the 3D ground
      const F = windS.flow;
      g.save(); g.globalAlpha = 0.62; g.imageSmoothingEnabled = true;
      g.drawImage(wImg, (F.x0 - b.xmin) * sx, (b.ymax - (F.y0 + F.ny * F.c)) * sy, F.nx * F.c * sx, F.ny * F.c * sy);
      g.restore();
    }
  }
  v3Tex = { site, key, canvas: c, wind: !!wImg };
  return c;
}

/** Is native (x, y) inside the surveyed boundary? Always true for a rectangle (no polygon mask). */
function siteInside(site, x, y) {
  const R = site.mask; if (!R) return true;
  let inside = false;
  for (let a = 0, k = R.length - 1; a < R.length; k = a++) {
    const [ax, ay] = R[a], [bx, by] = R[k];
    if ((ay > y) !== (by > y) && x < ax + (y - ay) / (by - ay) * (bx - ax)) inside = !inside;
  }
  return inside;
}
/** A building belongs to the 3D model when the middle of its footprint is inside the surveyed boundary. */
function bldgInside(site, b) {
  if (!site.mask) return true;
  const R = b.wall?.ring || b.ring || b.mass?.v; if (!R?.length) return true;
  let x = 0, y = 0; for (const p of R) { x += p[0]; y += p[1]; }
  return siteInside(site, x / R.length, y / R.length);
}

/**
 * The edge the 3D model is cut on, as inward half-planes [nx, ny, d] (inside: nx·x + ny·y ≥ d): the site box, or a
 * drawn boundary when it has no inward corners. null for a boundary with inward corners (buildings there are kept or
 * left out whole, by the middle of their footprint).
 */
function siteCutPlanes(site) {
  if (site._cut !== undefined) return site._cut;
  const b = site.box;
  let R = site.mask || [[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmax, b.ymax], [b.xmin, b.ymax]];
  let area = 0; for (let i = 0, k = R.length - 1; i < R.length; k = i++) area += (R[k][0] * R[i][1] - R[i][0] * R[k][1]);
  if (area < 0) R = R.slice().reverse();                        // counter-clockwise
  const planes = [];
  for (let i = 0; i < R.length; i++) {
    const a = R[i], c = R[(i + 1) % R.length], dx = c[0] - a[0], dy = c[1] - a[1], L = Math.hypot(dx, dy); if (L < 1e-9) continue;
    const nx = -dy / L, ny = dx / L, d = nx * a[0] + ny * a[1];
    if (R.some(q => nx * q[0] + ny * q[1] - d < -1e-6 * (L + 1))) return (site._cut = null);   // an inward corner
    planes.push([nx, ny, d]);
  }
  return (site._cut = planes);
}
/**
 * Cut a building's triangles (flat x,y,z…) at the model's edge. Returns { tris, caps }: what is left of the building,
 * and the cut faces — from each cut line through a roof or wall straight down to the building's base.
 */
function cutBuilding(tri, planes, base) {
  let T = tri, caps = [];
  const clip = (src, [nx, ny, d], cut) => {
    const out = [];
    for (let i = 0; i < src.length; i += 9) {
      const P = [[src[i], src[i + 1], src[i + 2]], [src[i + 3], src[i + 4], src[i + 5]], [src[i + 6], src[i + 7], src[i + 8]]];
      const D = P.map(q => nx * q[0] + ny * q[1] - d);
      if (D[0] >= 0 && D[1] >= 0 && D[2] >= 0) { for (let k = 0; k < 9; k++) out.push(src[i + k]); continue; }
      if (D[0] < 0 && D[1] < 0 && D[2] < 0) continue;
      const poly = [], on = [];
      for (let k = 0; k < 3; k++) {
        const a = P[k], c = P[(k + 1) % 3], da = D[k], dc = D[(k + 1) % 3];
        if (da >= 0) poly.push(a);
        if ((da >= 0) !== (dc >= 0)) { const t = da / (da - dc), m = [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t]; poly.push(m); on.push(m); }
      }
      for (let k = 1; k + 1 < poly.length; k++) out.push(...poly[0], ...poly[k], ...poly[k + 1]);
      if (cut && on.length === 2) cut.push(on);
    }
    return out;
  };
  for (const pl of planes) {
    const cut = [];
    T = clip(T, pl, cut);
    caps = clip(caps, pl, null);                               // a cut face made at one edge stops at the next
    for (const [p, q] of cut) {
      if (p[2] - base < 1e-6 && q[2] - base < 1e-6) continue;  // along the base: nothing above it
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-6) continue;   // a wall crossing the edge end-on
      caps.push(...p, ...q, q[0], q[1], base, ...p, q[0], q[1], base, p[0], p[1], base);
    }
  }
  return { tris: T, caps };
}

/** Massing of the building layers shown on the map, as triangles (lidar roofs where measured). Heights are kept at
 *  true scale on the exaggerated ground, so the vertical exaggeration doesn't stretch the buildings. */
function v3Buildings(site, exOverride) {
  const ex = exOverride || v3?.ex || 1;
  const out = [], keys = [], cols = [], capsAll = [], dgOn = sketch.diagram, C = dgOn && sketch.dgColors();
  const planes = siteCutPlanes(site);
  // Proposed: removed buildings left out entirely; "Both" ghosts them (demolition).
  const rm = treesDesignShown() ? bldgsRemoved() : TREE_EMPTY, demo = [], showDemo = curView() === '3d' && v3Both() && dz.params.treeShow !== false;
  for (const src of BUILDING_SOURCES) {
    if (!visibility[src.key]) continue;
    const list = src.key === 'buildings' ? site.context?.buildings : site.context?.[src.key];
    for (const b of list || []) {
      if (!planes && !bldgInside(site, b)) continue;         // a boundary with inward corners: whole buildings, by their middle
      const n0 = out.length;
      if (b.mass) {
        for (const fc of b.mass.f) for (let t = 1; t + 1 < fc.length; t++) out.push(...b.mass.v[fc[0]], ...b.mass.v[fc[t]], ...b.mass.v[fc[t + 1]]);
      } else {
        const R = b.wall?.ring || b.ring, n = R?.length;
        if (!R || n < 3) continue;
        const tz = i => (b.wall ? b.wall.top[i] : b.ringTop ? b.ringTop[i] : b.top);
        for (let i = 0; i < n; i++) {
          const i2 = (i + 1) % n, [x0, y0] = R[i], [x1, y1] = R[i2];
          out.push(x0, y0, b.base, x1, y1, b.base, x1, y1, tz(i2), x0, y0, b.base, x1, y1, tz(i2), x0, y0, tz(i));
        }
        if (b.roof) for (const t of b.roof.tris) for (const q of t) out.push(...b.roof.pts[q]);
        else for (const t of triangulate(R)) for (const q of t) out.push(R[q][0], R[q][1], b.top);
      }
      // Cut at the edge of the model; the cut faces are kept apart (drawn dark grey).
      let caps = null;
      if (planes) {
        let outside = false;
        for (let i = n0; i < out.length && !outside; i += 3) for (const [nx, ny, d] of planes) if (nx * out[i] + ny * out[i + 1] < d) { outside = true; break; }
        if (outside) {
          const c = cutBuilding(out.slice(n0), planes, b.base);
          out.length = n0;
          if (!c.tris.length) continue;                        // wholly beyond the edge
          for (const v of c.tris) out.push(v);
          caps = c.caps;
        }
      }
      // True-scale height above this building's base (the view multiplies every height by the exaggeration).
      if (ex !== 1) {
        for (let i = n0 + 2; i < out.length; i += 3) out[i] = b.base + (out[i] - b.base) / ex;
        if (caps) for (let i = 2; i < caps.length; i += 3) caps[i] = b.base + (caps[i] - b.base) / ex;
      }
      const key = bldgKey(b);
      if (!(rm.size && rm.has(key)) && caps) for (const v of caps) capsAll.push(v);
      if (rm.size && rm.has(key)) {                         // removed by the site design: left out, or ghosted
        if (showDemo) for (let i = n0; i < out.length; i++) demo.push(out[i]);
        out.length = n0; continue;
      }
      const fill = dgOn ? C.fill('b', key) : null;
      for (let i = n0; i < out.length; i += 9) { keys.push(key); if (dgOn) cols.push(fill); }
    }
  }
  out.keys = keys; out.colors = dgOn ? cols : null; out.demo = demo; out.caps = capsAll;
  return out;
}

/** Design features for the 3D view: walls as panels, everything else as lines draped on the proposed grade. */
function v3Features(des, site) {
  const g = site.grid, k = site.toOut;
  const zAt = (x, y) => {
    const fx = (x - g.x0) / g.s, fy = (y - g.y0) / g.s, i = Math.max(0, Math.min(g.nx - 2, Math.floor(fx))), j = Math.max(0, Math.min(g.ny - 2, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - i)), ty = Math.max(0, Math.min(1, fy - j)), q = j * g.nx + i, z = des.z;
    return (z[q] * (1 - tx) + z[q + 1] * tx) * (1 - ty) + (z[q + g.nx] * (1 - tx) + z[q + g.nx + 1] * tx) * ty;
  };
  const dense = (pts, step) => {
    const out = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let t = 1; t <= n; t++) out.push([ax + (bx - ax) * t / n, ay + (by - ay) * t / n]);
    }
    return out;
  };
  const items = [];
  for (const f of des.features) {
    const path = featPath(f);
    if (!path?.length) continue;
    if (f.type === 'wall') {
      const pts = dense(path, g.s), half = (Number(f.p.thick) || 1) / 2 / k + g.s;
      const bot = [], top = [];
      for (let i = 0; i < pts.length; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
        const zs = [zAt(pts[i][0], pts[i][1]), zAt(pts[i][0] + nx * half, pts[i][1] + ny * half), zAt(pts[i][0] - nx * half, pts[i][1] - ny * half)].filter(Number.isFinite);
        if (!zs.length) continue;
        bot.push([pts[i][0], pts[i][1], Math.min(...zs)]);
        top.push([pts[i][0], pts[i][1], Math.max(...zs)]);
      }
      if (bot.length > 1) items.push({ kind: 'wall', pts: bot, top });
    } else if (f.type === 'pad') {
      const el = f.out?.elev;
      items.push({ kind: 'line', closed: true, color: 0xffffff, pts: dense(path, g.s * 2).map(([x, y]) => [x, y, Number.isFinite(el) ? el : zAt(x, y)]) });
    } else {
      items.push({ kind: 'line', color: f.type === 'swale' ? 0x60a5fa : 0x22d3ee, pts: dense(path, g.s).map(([x, y]) => [x, y, zAt(x, y)]).filter(p => Number.isFinite(p[2])) });
    }
  }
  return items;
}

try { const ex = parseFloat(localStorage.getItem('c2r-v3ex')); if (ex >= 1 && ex <= 5) { $('v3-ex').value = String(ex); $('v3-ex-v').textContent = `${ex}×`; } } catch { /* ignore */ }
$('v3-ex').addEventListener('input', e => {
  $('v3-ex-v').textContent = `${e.target.value}×`;
  try { localStorage.setItem('c2r-v3ex', e.target.value); } catch { /* ignore */ }
  if (v3 && !walkOn()) { v3.setExaggeration(Number(e.target.value)); v3Build(); }
});
document.querySelectorAll('input[name="v3s"]').forEach(r => r.addEventListener('change', () => { v3Build(); flowKick(); }));
$('v3-reset').addEventListener('click', () => v3?.resetView());

// ---------- Walkthrough (the Walk tab) ----------
function walkOpts() {
  const ft = (state.result?.units || units()) !== 'm', u = ft ? 'ft' : 'm';
  return {
    eye: ft ? 5.5 : 1.7, speed: ft ? 12 : 3.5,
    onInfo: ({ h, speed, ground }) => {
      $('v3-walk-info').textContent = ` · eye ${h.toFixed(1)} ${u} above ground (el. ${ground.toFixed(1)}) · ${Math.round(speed)} ${u}/s`;
    },
  };
}
// U / I move the sun earlier / later in the day while walking (held = continuous; turns the sun on if it's off).
const walkSun = { keys: new Set(), t: 0 };
function walkSunStep() {
  const dir = (walkSun.keys.has('KeyI') ? 1 : 0) - (walkSun.keys.has('KeyU') ? 1 : 0);
  if (!dir || !walkOn() || !state.result) { clearInterval(walkSun.t); walkSun.t = 0; return; }
  if (!sunS.on) sunSet(true);
  if (sunS.mode !== 'time') { const r = document.querySelector('input[name="sun-mode"][value="time"]'); r.checked = true; r.dispatchEvent(new Event('change')); }
  sunStop();
  const el = $('sun-time'), v = Math.max(Number(el.min), Math.min(Number(el.max), Number(el.value) + dir * 5));
  if (String(v) === el.value) return;
  el.value = String(v);
  sunReadout(); sunLater();
}
window.addEventListener('keydown', e => {
  if (!walkOn() || (e.code !== 'KeyU' && e.code !== 'KeyI') || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  e.preventDefault(); e.stopPropagation();
  if (walkSun.keys.has(e.code)) return;
  walkSun.keys.add(e.code);
  walkSunStep();
  if (!walkSun.t) walkSun.t = setInterval(walkSunStep, 100);
}, true);
window.addEventListener('keyup', e => { walkSun.keys.delete(e.code); });
window.addEventListener('blur', () => walkSun.keys.clear());
// Aerial strength on the 3D ground (live; at 0 the ground is plain with dark contours, minor ones included).
const v3AerialShow = v => { $('v3-aerial-v').textContent = `${v}%`; };
try { const a = localStorage.getItem('c2r-v3aerial'); if (a !== null && Number(a) >= 0 && Number(a) <= 100) { $('v3-aerial').value = a; v3AerialShow(a); } } catch { /* ignore */ }
$('v3-aerial').addEventListener('input', e => {
  v3AerialShow(e.target.value);
  try { localStorage.setItem('c2r-v3aerial', e.target.value); } catch { /* ignore */ }
  v3?.setAerial(Number(e.target.value) / 100);
});
try { const sp = parseFloat(localStorage.getItem('c2r-v3speed')); if (sp >= 0.2 && sp <= 2) { $('v3-speed').value = String(sp); $('v3-speed-v').textContent = `${sp}×`; } } catch { /* ignore */ }
$('v3-speed').addEventListener('input', e => {
  $('v3-speed-v').textContent = `${e.target.value}×`;
  v3?.setSpeed(Number(e.target.value));
  try { localStorage.setItem('c2r-v3speed', e.target.value); } catch { /* ignore */ }
});

// ---------- Water flow ----------
// Particles follow the steepest-descent direction of the surface (the proposed grade wherever the design is shown —
// Site design, Sketch, Diagram, 3D Proposed — otherwise existing), leaving short fading streaks. Underneath: where
// runoff collects into streams, and the areas that fill with water before they spill (js/flow.js routing).
var flow = { on: false, f: null, site: null, z: null, ver: -1, t: 0, raf: 0, M: null };
var flowCanvas = document.createElement('canvas');
flowCanvas.className = 'flow-canvas';
flowCanvas.hidden = true;
map.getContainer().appendChild(flowCanvas);
var flowUnder = document.createElement('canvas');   // streams and ponding, redrawn only when the view or the surface changes
flowUnder.className = 'flow-canvas flow-under';
flowUnder.hidden = true;
map.getContainer().insertBefore(flowUnder, flowCanvas);

function flowSurface() {
  const site = state.result, des = site && dz.site === site ? dz.design : null;
  const useProp = curView() === '3d' ? v3Surf() === 'prop' : dz.mode !== 'existing' && des?.changed;
  return useProp && des ? { z: des.z, ver: des.version, prop: true } : { z: site.grid.z, ver: -1, prop: false };
}

/** Keep the Flow object in step with the site and the surface being shown. */
function flowSync() {
  const site = state.result;
  if (!site) { flow.f = null; return null; }
  const s = flowSurface(), now = performance.now();
  if (!flow.f || flow.site !== site) {
    flow.f = new Flow(site.grid, s.z, site.toOut);
    flow.f.speed = flowSpeed();
    flow.f.seed(Math.round(Math.max(600, Math.min(5000, site.grid.nx * site.grid.ny / 18))));
    flow.site = site; flow.z = s.z; flow.ver = s.ver; flow.t = now; flow.prop = s.prop; flow.over = true;
    flowNote();
  } else if (flow.z !== s.z || (flow.ver !== s.ver && now - flow.t > 250)) {
    flow.f.setSurface(s.z);
    flow.z = s.z; flow.ver = s.ver; flow.t = now; flow.prop = s.prop; flow.over = true;
    flowNote();
    if (v3 && curView() === '3d') v3.setFlowWater(flowWater());
  }
  return flow.f;
}
const flowPondMin = () => (flow.site?.units === 'm' ? 0.05 : 0.15);
const flowPonds = () => flow.f?.ponds(flowPondMin()) || { list: [], mask: null };
/** What the 3D view draws besides the particles. */
const flowWater = () => (flow.f ? { ponds: flowPonds(), streams: flow.f.streams() } : null);
function flowNote() {
  const n = flowPonds().list.length;
  $('flow-note').textContent = `${flow.prop ? 'Proposed' : 'Existing'} grade · ${n ? `${n} ponding area${n === 1 ? '' : 's'}` : 'no ponding'}`;
}
/** Streams and ponding under the particles (plan). */
function flowUnderDraw(M) {
  const site = state.result, f = flow.f, cont = map.getContainer(), dpr = window.devicePixelRatio || 1;
  const W = Math.round(cont.clientWidth * dpr), H = Math.round(cont.clientHeight * dpr);
  if (flowUnder.width !== W || flowUnder.height !== H) { flowUnder.width = W; flowUnder.height = H; flowUnder.style.width = cont.clientWidth + 'px'; flowUnder.style.height = cont.clientHeight + 'px'; }
  const g = flowUnder.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  if (!f || !site) return;
  const G = site.grid, b = site.box, P = flowPonds();
  g.save();
  g.beginPath(); const clip = site.mask || [[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmax, b.ymax], [b.xmin, b.ymax]];
  clip.forEach(([x, y], i) => { const [sx, sy] = toScreen(M, x, y); g[i ? 'lineTo' : 'moveTo'](sx * dpr, sy * dpr); }); g.closePath(); g.clip();
  // Ponding: one pixel per grid node, deeper = stronger blue.
  if (P.list.length) {
    if (flow.pondImg?.f !== f || flow.pondImg.ver !== flow.ver || flow.pondImg.z !== flow.z) {
      const c = document.createElement('canvas'); c.width = G.nx; c.height = G.ny;
      const cg = c.getContext('2d'), im = cg.createImageData(G.nx, G.ny), full = 6 * flowPondMin();
      for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) {
        const q = j * G.nx + i; if (!P.mask[q]) continue;
        const o = ((G.ny - 1 - j) * G.nx + i) * 4, t = Math.min(1, f.dp[q] / full);
        im.data[o] = 37; im.data[o + 1] = 99 + 40 * (1 - t); im.data[o + 2] = 235; im.data[o + 3] = 110 + 110 * t;
      }
      cg.putImageData(im, 0, 0);
      flow.pondImg = { c, f, ver: flow.ver, z: flow.z };
    }
    g.save();
    const x0 = G.x0 - G.s / 2, yTop = G.y0 + (G.ny - 0.5) * G.s;
    g.setTransform(dpr * M.a * G.s, dpr * M.b * G.s, -dpr * M.c * G.s, -dpr * M.d * G.s, dpr * (M.a * x0 + M.c * yTop + M.e), dpr * (M.b * x0 + M.d * yTop + M.f));
    g.imageSmoothingEnabled = true; g.drawImage(flow.pondImg.c, 0, 0);
    g.restore();
  }
  // Streams: wider and brighter the more ground drains through.
  const S = f.streams();
  g.lineCap = 'round';
  for (let band = 0; band < 4; band++) {
    g.beginPath();
    for (let k = 0; k < S.n; k++) {
      if (Math.min(3, Math.floor(S.w[k] * 4)) !== band) continue;
      const [ax, ay] = toScreen(M, S.seg[k * 4], S.seg[k * 4 + 1]), [bx, by] = toScreen(M, S.seg[k * 4 + 2], S.seg[k * 4 + 3]);
      g.moveTo(ax * dpr, ay * dpr); g.lineTo(bx * dpr, by * dpr);
    }
    g.strokeStyle = `rgba(56,150,255,${0.45 + band * 0.15})`; g.lineWidth = (1.2 + band * 1.3) * dpr; g.stroke();
  }
  g.restore();
}

function flowSet(on) {
  flow.on = on;
  $('flow-toggle').setAttribute('aria-pressed', String(on));
  $('flow-legend').hidden = !on;
  $('set-flow').checked = on;
  try { localStorage.setItem('c2r-flow', on ? '1' : ''); } catch { /* ignore */ }
  flowKick();
}
$('flow-toggle').addEventListener('click', () => { if (state.result) flowSet(!flow.on); });

/** Start / stop whichever animation fits the current view. */
function flowKick() {
  const view = curView();
  const map2d = flow.on && !!state.result && view === 'map';
  flowCanvas.hidden = flowUnder.hidden = !map2d;
  if (!map2d) { cancelAnimationFrame(flow.raf); flow.raf = 0; flowClear(); }
  else if (!flow.raf) { flow.M = null; flow.raf = requestAnimationFrame(flowFrame); }
  if (v3) {
    const f = flow.on && view === '3d' && state.result ? flowSync() : null;
    v3.setFlow(f, f ? flowWater() : null);
  }
  sunKick();
  windKick();
}
function flowClear() { flowCanvas.getContext('2d').clearRect(0, 0, flowCanvas.width, flowCanvas.height); }

function flowFrame() {
  flow.raf = 0;
  const site = state.result;
  if (!flow.on || !site || curView() !== 'map') { flowClear(); return; }
  const f = flowSync();
  const cont = map.getContainer(), dpr = window.devicePixelRatio || 1;
  const W = Math.round(cont.clientWidth * dpr), H = Math.round(cont.clientHeight * dpr);
  if (flowCanvas.width !== W || flowCanvas.height !== H) {
    flowCanvas.width = W; flowCanvas.height = H;
    flowCanvas.style.width = cont.clientWidth + 'px'; flowCanvas.style.height = cont.clientHeight + 'px';
  }
  if (!flow.M) { flow.M = dzAffine(site); flow.over = true; }
  const M = flow.M, ctx = flowCanvas.getContext('2d');
  if (flow.over) { flow.over = false; flowUnderDraw(M); }
  // Fade the previous frame so each particle leaves a short tapering streak.
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.045)'; // slow fade = long trails
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  f.step();
  ctx.strokeStyle = 'rgba(125,211,252,0.95)';
  ctx.lineWidth = 1.7 * dpr;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let p = 0; p < f.n; p++) {
    if (f.age[p] < 2) continue;
    const [ax, ay] = toScreen(M, f.ox[p], f.oy[p]), [bx, by] = toScreen(M, f.px[p], f.py[p]);
    ctx.moveTo(ax * dpr, ay * dpr); ctx.lineTo(bx * dpr, by * dpr);
  }
  ctx.stroke();
  flow.raf = requestAnimationFrame(flowFrame);
}
map.on('move zoom resize viewreset', () => { if (flow.on) { flow.M = null; flowClear(); flowUnder.getContext('2d').clearRect(0, 0, flowUnder.width, flowUnder.height); } });
try { if (localStorage.getItem('c2r-flow')) flow.on = true; } catch { /* ignore */ }
if (flow.on) { $('flow-toggle').setAttribute('aria-pressed', 'true'); $('flow-legend').hidden = false; $('set-flow').checked = true; }
$('set-flow').addEventListener('change', e => flowSet(e.target.checked));
function flowSpeed() { return Number($('flow-speed').value) || 1; }
try { const v = parseFloat(localStorage.getItem('c2r-flowspeed')); if (v >= 0.25 && v <= 3) $('flow-speed').value = String(v); } catch { /* ignore */ }
$('flow-speed-v').textContent = `${flowSpeed()}×`;
$('flow-speed').addEventListener('input', e => {
  $('flow-speed-v').textContent = `${e.target.value}×`;
  if (flow.f) flow.f.speed = flowSpeed();
  try { localStorage.setItem('c2r-flowspeed', e.target.value); } catch { /* ignore */ }
});


// ---------- Sun (view only) ----------
// Shadows at a chosen moment (3D: real cast shadows; map: shade drawn over the site) or hours of direct sun over the
// chosen day (3D: ground and buildings coloured; map: heat over the site). Ground and building masses only.
// Height raster for shadows: up to this many cells per side (~3 ft cells up to ~1 mile across).
const SUN_RASTER = 1800;
var sunS = { on: false, mode: 'time', R: null, Rkey: '', hours: null, hKey: '', busy: 0, play: 0, msg: '' };
map.createPane('sunImg').style.zIndex = 255;
const sunCanvas = L.DomUtil.create('canvas', 'sun-canvas', map.getPane('sunImg'));
sunCanvas.style.pointerEvents = 'none';
const pad2 = n => String(n).padStart(2, '0');
const dateStr = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const fmtClock = d => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
$('sun-date').value = dateStr(new Date());
function sunWhen() {
  const [y, m, d] = ($('sun-date').value || dateStr(new Date())).split('-').map(Number), min = Number($('sun-time').value);
  return new Date(y, m - 1, d, Math.floor(min / 60), min % 60);
}
function sunBuildings(site) {
  const out = [...sketch.buildings()];
  // Trees as solid crowns (a dome from the crown base up to the top) — real canopies let some light through.
  const rm = treesDesignShown() ? treesRemoved() : TREE_EMPTY;
  if (visibility.trees) for (const t of site.context?.trees || []) {
    if (rm.size && rm.has(treeKey(t))) continue;          // removed by the site design
    const base = t.z + t.h * 0.38, half = t.h * 0.62;
    out.push({ ring: [[t.x - t.r, t.y - t.r], [t.x + t.r, t.y - t.r], [t.x + t.r, t.y + t.r], [t.x - t.r, t.y + t.r]], base: t.z, top: t.z + t.h, tree: true,
      roofAt: (x, y) => { const d2 = ((x - t.x) ** 2 + (y - t.y) ** 2) / (t.r * t.r); return d2 > 1 ? NaN : base + half * Math.sqrt(1 - d2); } });
  }
  const rmB = treesDesignShown() ? bldgsRemoved() : TREE_EMPTY;
  for (const src of BUILDING_SOURCES) {
    if (!visibility[src.key]) continue;
    for (const b of (src.key === 'buildings' ? site.context?.buildings : site.context?.[src.key]) || []) if (!rmB.size || !rmB.has(bldgKey(b))) out.push(b);
  }
  return out;
}
/** Height raster of ground + visible buildings for the current site (cached per site, layers and size). */
function sunRaster(site, maxSide) {
  const key = `${maxSide}|${BUILDING_SOURCES.map(b => (visibility[b.key] ? 1 : 0)).join('')}|${visibility.trees ? 1 : 0}|${site.generated?.getTime()}|${sketch.version}|${treesRmKey()}`;
  if (sunS.R && sunS.Rsite === site && sunS.Rkey === key) return sunS.R;
  sunS.R = heightRaster(site, sunBuildings(site), maxSide); sunS.Rsite = site; sunS.Rkey = key;
  return sunS.R;
}
function sunSet(on) {
  sunS.on = on;
  $('sun-toggle').setAttribute('aria-pressed', String(on));
  $('sun-panel').hidden = !on;
  if (!on) sunStop();
  sunKick();
}
$('sun-toggle').addEventListener('click', () => { if (state.result) sunSet(!sunS.on); });
function sunStop() { clearInterval(sunS.play); sunS.play = 0; $('sun-play').textContent = '▶'; }
function sunReadout() {
  const site = state.result;
  if (!site) return;
  const when = sunWhen(), { lat, lng } = site.center;
  const p = sunPosition(when, lat, lng), t = sunTimes(when, lat, lng);
  $('sun-time-v').textContent = fmtClock(when);
  const rs = t.rise && t.set ? `sunrise ${fmtClock(t.rise)}, sunset ${fmtClock(t.set)}` : '';
  $('sun-read').textContent = sunS.mode === 'hours' ? rs
    : p.alt > 0 ? `${Math.round(p.alt)}° up, from the ${compass(p.az)} (${Math.round(p.az)}°) · ${rs}` : `below the horizon · ${rs}`;
}
/** Image for the map: shade (time) or sun-hour heat (hours), one pixel per evaluated cell (grid nx × ny). */
function sunImage(gr, vals, mode, max) {
  const c = document.createElement('canvas'); c.width = gr.nx; c.height = gr.ny;
  const g = c.getContext('2d'), img = g.createImageData(gr.nx, gr.ny), d = img.data;
  for (let j = 0; j < gr.ny; j++) for (let i = 0; i < gr.nx; i++) {
    const q = j * gr.nx + i, o = ((gr.ny - 1 - j) * gr.nx + i) * 4;
    if (mode === 'time') { if (!vals[q]) { d[o] = 12; d[o + 1] = 18; d[o + 2] = 38; d[o + 3] = 125; } }
    else { const [r, gg, b] = hoursColor(vals[q] / (max || 1)); d[o] = r * 255; d[o + 1] = gg * 255; d[o + 2] = b * 255; d[o + 3] = 170; }
  }
  g.putImageData(img, 0, 0);
  return c;
}
function sunMapDraw() {
  const site = state.result, ctx = sunCanvas.getContext('2d');
  const cont = map.getContainer(), dpr = window.devicePixelRatio || 1, W = cont.clientWidth, H = cont.clientHeight;
  if (sunCanvas.width !== Math.round(W * dpr) || sunCanvas.height !== Math.round(H * dpr)) {
    sunCanvas.width = Math.round(W * dpr); sunCanvas.height = Math.round(H * dpr);
    sunCanvas.style.width = W + 'px'; sunCanvas.style.height = H + 'px';
  }
  L.DomUtil.setPosition(sunCanvas, map.containerPointToLayerPoint([0, 0]));
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, sunCanvas.width, sunCanvas.height);
  const im = sunS.img;
  if (!sunS.on || !site || !im || im.site !== site || curView() !== 'map') return;
  const M = dzAffine(site), R = im.R, s2 = R.s * (im.stride || 1), rows = im.canvas.height;
  ctx.save();
  if (site.mask) { ctx.beginPath(); site.mask.forEach(([x, y], i) => { const [sx, sy] = toScreen(M, x, y); ctx[i ? 'lineTo' : 'moveTo'](sx * dpr, sy * dpr); }); ctx.closePath(); ctx.clip(); }
  const x0 = R.x0 - s2 / 2, y1 = R.y0 + (rows - 1) * s2 + s2 / 2;
  ctx.setTransform(dpr * M.a * s2, dpr * M.b * s2, -dpr * M.c * s2, -dpr * M.d * s2, dpr * (M.a * x0 + M.c * y1 + M.e), dpr * (M.b * x0 + M.d * y1 + M.f));
  ctx.imageSmoothingEnabled = im.mode === 'hours';
  ctx.drawImage(im.canvas, 0, 0);
  ctx.restore();
}
map.on('moveend zoomend resize viewreset', () => { if (sunS.on) sunMapDraw(); });
map.on('zoomstart', () => { sunCanvas.style.visibility = 'hidden'; });
map.on('zoomend', () => { sunCanvas.style.visibility = ''; });

/** Scene direction toward the sun (x east, y up, z −north, grid axes) for the 3D view. */
function sunDir3d(site, p) {
  const a = (p.az + (site.convergence || 0)) * Math.PI / 180, h = Math.max(0.5, p.alt) * Math.PI / 180;
  return [Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)];
}
function sunApply3d() {
  if (!v3) return;
  const site = state.result;
  if (!sunS.on || !site || curView() !== '3d') { if (v3.sunMode && v3.sunMode !== 'off') { const was = v3.sunMode; v3.setSun('off'); if (was === 'hours' && site) setTimeout(() => v3Build(), 0); } return; }
  if (sunS.mode === 'time') {
    const was = v3.sunMode;
    const p = sunPosition(sunWhen(), site.center.lat, site.center.lng);
    v3.setSun('time', { dir: sunDir3d(site, p), alt: p.alt });
    if (was === 'hours') setTimeout(() => v3Build(), 0);            // put the aerial colours back on the ground and buildings
  } else if (sunS.hours && sunS.hours.site === site && sunS.hours.key === sunHoursKey(site)) {
    const H = sunS.hours, R = H.R, res = H.res, st = res.stride, max = res.hoursMax || 1;
    const colorAt = (x, y) => {
      const i = Math.round((x - R.x0) / (R.s * st)), j = Math.round((y - R.y0) / (R.s * st));
      return hoursColor(i < 0 || j < 0 || i >= res.nx || j >= res.ny ? 0 : res.cells[j * res.nx + i] / max);
    };
    const col = new Float32Array(res.pts.length * 3);
    res.pts.forEach((h, v) => { const c = hoursColor(h / max); col[v * 3] = c[0]; col[v * 3 + 1] = c[1]; col[v * 3 + 2] = c[2]; });
    v3.setSun('hours', { colorAt, surf: { S: H.surf.S, idx: H.surf.idx, col } });
  } else v3.setSun('off');
}
const sunHoursKey = site => `${$('sun-date').value}|${BUILDING_SOURCES.map(b => (visibility[b.key] ? 1 : 0)).join('')}|${visibility.trees ? 1 : 0}|${site.generated?.getTime()}|${v3?.ex || 1}|${sketch.version}|${treesRmKey()}`;
async function sunComputeHours(site) {
  const key = sunHoursKey(site);
  if (sunS.hours && sunS.hours.site === site && sunS.hours.key === key) return true;
  const seq = ++sunS.busy;
  const R = sunRaster(site, SUN_RASTER);
  const skT = sketch.tris(1).tris, skS = sketch.tris(v3?.ex || 1).tris;
  const surf = surfaceSamples([...v3Buildings(site, 1), ...skT], [...v3Buildings(site), ...skS], site.toOut);
  const t0 = performance.now();
  $('sun-msg').textContent = 'Working out the sun hours…';
  const res = await sunHours(R, surf, sunWhen(), site, {
    stepMin: 20, stride: strideFor(R, 90000), isStale: () => seq !== sunS.busy || !sunS.on || sunS.mode !== 'hours' || state.result !== site,
    onProgress: f => { $('sun-msg').textContent = `Working out the sun hours… ${Math.round(f * 100)} %`; },
  });
  if (!res) return false;
  sunS.hours = { site, key, R, res, surf };
  $('sun-msg').textContent = `${res.steps} sun positions, every 20 min from sunrise to sunset · ${surf.n.toLocaleString()} points on roofs and walls, about ${surf.d.toFixed(1)} ${site.zone.unit === 'm' ? 'm' : 'ft'} apart · ${((performance.now() - t0) / 1000).toFixed(1)} s.`;
  return true;
}
async function sunKick() {
  const site = state.result;
  $('sun-time-row').hidden = sunS.mode === 'hours';
  $('sun-legend').hidden = sunS.mode !== 'hours';
  if (!sunS.on || !site) { sunS.img = null; sunMapDraw(); sunApply3d(); return; }
  sunReadout();
  const view = curView();
  if (sunS.mode === 'time') {
    $('sun-msg').textContent = '';
    if (view === 'map') {
      const p = sunPosition(sunWhen(), site.center.lat, site.center.lng);
      const R = sunRaster(site, SUN_RASTER);
      const gr = shadeRaster(R, sunVector(p, site.convergence || 0, site.toOut), strideFor(R, 160000));
      sunS.img = { site, R, mode: 'time', stride: gr.stride, canvas: sunImage(gr, gr.lit, 'time') };
      sunMapDraw();
    } else sunMapDraw();
    sunApply3d();
  } else {
    const seq = sunS.busy;
    const ok = await sunComputeHours(site);
    if (!ok || state.result !== site || !sunS.on || sunS.mode !== 'hours' || (seq !== sunS.busy && sunS.hours?.key !== sunHoursKey(site))) return;
    const H = sunS.hours, max = H.res.hoursMax || 1;
    $('sun-legend-max').textContent = `${max.toFixed(1)} h (sunrise to sunset)`;
    sunS.img = { site, R: H.R, mode: 'hours', stride: H.res.stride, canvas: sunImage(H.res, H.res.cells, 'hours', max) };
    sunMapDraw();
    sunApply3d();
  }
}
let sunT = 0;
const sunLater = () => { clearTimeout(sunT); sunT = setTimeout(sunKick, 60); };
$('sun-time').addEventListener('input', () => { sunReadout(); sunLater(); });
$('sun-date').addEventListener('change', sunLater);
document.querySelectorAll('[data-sd]').forEach(b => b.addEventListener('click', () => { $('sun-date').value = `${sunWhen().getFullYear()}-${b.dataset.sd}`; sunLater(); }));
document.querySelectorAll('input[name="sun-mode"]').forEach(r => r.addEventListener('change', () => { sunS.mode = r.value; sunStop(); sunKick(); }));
$('sun-play').addEventListener('click', () => {
  if (sunS.play) { sunStop(); return; }
  const site = state.result;
  if (!site) return;
  $('sun-play').textContent = '❚❚';
  sunS.play = setInterval(() => {
    const t = sunTimes(sunWhen(), site.center.lat, site.center.lng), el = $('sun-time');
    const lo = t.rise ? t.rise.getHours() * 60 + t.rise.getMinutes() - 20 : 300, hi = t.set ? t.set.getHours() * 60 + t.set.getMinutes() + 20 : 1200;
    let v = Number(el.value) + 10;
    if (v > hi || v < lo) v = Math.max(Number(el.min), lo);
    el.value = String(v);
    sunReadout();
    sunKick();
  }, curView() === '3d' ? 120 : 220);
});

document.querySelectorAll('.env-title').forEach(b => b.addEventListener('click', () => b.closest('.env-panel').classList.toggle('collapsed')));

// ---------- Wind (view only) ----------
// A wind rose from the nearest NOAA station's last five years of hourly observations, and streaks that drift
// across the site with directions and speeds drawn from it.
var windS = { on: false, rose: null, site: null, err: '', loading: false, field: null, raf: 0, M: null };
var windCanvas = document.createElement('canvas');
windCanvas.className = 'wind-canvas';
windCanvas.hidden = true;
map.getContainer().appendChild(windCanvas);
function windSet(on) {
  windS.on = on;
  $('wind-toggle').setAttribute('aria-pressed', String(on));
  $('wind-panel').hidden = !on;
  windKick();
}
$('wind-toggle').addEventListener('click', () => { if (state.result) windSet(!windS.on); });
const windCtl = () => { $('wind-hour').disabled = $('wind-allday').checked; $('wind-thr-row').hidden = windShow() !== 'thr'; windRefresh(); };
const windShow = () => document.querySelector('input[name="wind-show"]:checked')?.value || 'prev';
const windHour = () => ($('wind-allday').checked ? null : Number($('wind-hour').value));
const fmtHour = h => `${(h % 12) || 12} ${h < 12 ? 'am' : 'pm'}`;
$('wind-season').addEventListener('change', windCtl);
$('wind-allday').addEventListener('change', windCtl);
$('wind-hour').addEventListener('input', windCtl);
$('wind-thr').addEventListener('input', windCtl);
document.querySelectorAll('input[name="wind-show"]').forEach(r => r.addEventListener('change', windCtl));
/** Colour for a direction's share of hours between the cutoff and the most common direction (light blue → orange). */
function windRamp(t) {
  const st = [[0, [0.576, 0.773, 0.992]], [0.5, [0.992, 0.878, 0.278]], [1, [0.976, 0.451, 0.086]]];
  t = Math.max(0, Math.min(1, t));
  const i = t <= 0.5 ? 1 : 2, [a, ca] = st[i - 1], [b, cb] = st[i], u = (t - a) / (b - a);
  return [ca[0] + (cb[0] - ca[0]) * u, ca[1] + (cb[1] - ca[1]) * u, ca[2] + (cb[2] - ca[2]) * u];
}
const rgbCss = c => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;
/** What to draw for the current season / hour / mode: the summary and the flows for the streaks. */
function windState() {
  const r = windS.rose;
  if (!r) return null;
  const s = r.seasons[$('wind-season').value] || r.seasons.all, sum = roseSummary(s, windHour());
  const mx = Math.max(...sum.frac), thr = Number($('wind-thr').value) / 100;
  const cols = sum.frac.map(f => (windShow() === 'prev' ? null : f >= thr ? windRamp(mx > thr ? (f - thr) / (mx - thr) : 1) : null));
  const flows = windShow() === 'prev'
    ? (sum.frac[sum.prevailing] > 0 ? [{ from: sum.prevailing * 22.5, w: 1, v: sum.spd[sum.prevailing], color: [0.95, 0.97, 1] }] : [])
    : sum.frac.map((f, i) => (cols[i] ? { from: i * 22.5, w: f, v: sum.spd[i], color: cols[i] } : null)).filter(Boolean);
  return { sum, mx, thr, cols, flows };
}
function windRefresh() {
  const ws = windState();
  if (windS.field && ws) { windS.field.setFlows(ws.flows); windFlowHook(); }
  windPanel();
  windOverlays();
}
const windMph = site => (site?.outUnit || 'ft') !== 'm';
const spd = (v, site) => windMph(site) ? `${Math.round(v * 2.23694)} mph` : `${v.toFixed(1)} m/s`;
function windPanel() {
  const site = state.result, r = windS.rose;
  const cv = $('wind-rose'), dpr = window.devicePixelRatio || 1;
  cv.width = 200 * dpr; cv.height = 200 * dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, 200, 200);
  $('wind-hour-v').textContent = windHour() == null ? 'all day' : fmtHour(windHour());
  $('wind-thr-v').textContent = `${$('wind-thr').value} %`;
  if (windS.loading || windS.err || !r) {
    $('wind-read').textContent = windS.err ? `Wind data not available: ${windS.err}` : windS.msg || 'Loading…';
    $('wind-src').textContent = ''; $('wind-key').innerHTML = '';
    return;
  }
  const { sum, mx, thr, cols } = windState();
  const cx = 100, cy = 102, R0 = 82, top = Math.max(mx, 0.01);
  const ring = top > 0.16 ? 0.05 : top > 0.08 ? 0.04 : 0.02;
  g.strokeStyle = 'rgba(255,255,255,0.14)'; g.fillStyle = '#9aa3a9'; g.font = '9px sans-serif'; g.lineWidth = 1;
  for (let f = ring; f <= top + 1e-9; f += ring) { g.beginPath(); g.arc(cx, cy, R0 * f / top, 0, Math.PI * 2); g.stroke(); g.fillText(`${Math.round(f * 100)}%`, cx + 2, cy - R0 * f / top + 9); }
  if (windShow() === 'thr' && thr < top) { g.setLineDash([3, 3]); g.strokeStyle = 'rgba(253,224,71,0.6)'; g.beginPath(); g.arc(cx, cy, R0 * thr / top, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
  g.fillStyle = '#e7e4dd'; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [['N', 0], ['E', 90], ['S', 180], ['W', 270]].forEach(([t, a]) => { const q = a * Math.PI / 180; g.fillText(t, cx + Math.sin(q) * (R0 + 10), cy - Math.cos(q) * (R0 + 10)); });
  const w = Math.PI * 2 / 16 * 0.42;
  sum.frac.forEach((f, i) => {
    if (!f) return;
    const a = i * Math.PI / 8 - Math.PI / 2;
    g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, f / top * R0, a - w, a + w); g.closePath();
    g.fillStyle = windShow() === 'prev' ? (i === sum.prevailing ? '#f1f5f9' : 'rgba(148,163,184,0.35)') : cols[i] ? rgbCss(cols[i]) : 'rgba(148,163,184,0.22)';
    g.fill();
  });
  const when = `${$('wind-season').selectedOptions[0].textContent.replace(/ \(.*\)/, '').toLowerCase()}${windHour() == null ? '' : `, around ${fmtHour(windHour())}`}`;
  if (windShow() === 'thr') {
    const shown = sum.frac.filter(f => f >= thr).length;
    $('wind-key').innerHTML = `<span>${$('wind-thr').value} %</span><i></i><span>${Math.round(mx * 100)} %</span>`;
    $('wind-read').textContent = shown
      ? `${shown} direction${shown === 1 ? '' : 's'} with at least ${$('wind-thr').value} % of hours (${when}) — colour shows how often. Calm ${Math.round(sum.calm * 100)} %.`
      : `No direction reaches ${$('wind-thr').value} % of hours (${when}). Lower the cutoff.`;
  } else {
    $('wind-key').innerHTML = '';
    $('wind-read').textContent = sum.frac[sum.prevailing] > 0
      ? `Prevailing from the ${sectorName(sum.prevailing)} — ${Math.round(sum.frac[sum.prevailing] * 100)} % of hours (${when}), averaging ${spd(sum.spd[sum.prevailing], site)} from there. Calm ${Math.round(sum.calm * 100)} %.`
      : `Calm (${when}).`;
  }
  const st = r.station;
  $('wind-src').textContent = `Petals point where the wind comes from; N is true north. ${st.name}${st.icao ? ` (${st.icao})` : ''}, ${st.km.toFixed(0)} km away · ${r.years[0]}–${r.years[1]}, ${r.n.toLocaleString()} hourly reports · ${WIND_CREDIT}. Hours in this computer's time zone. Station winds, ~10 m above open ground — buildings and trees change them locally.`;
}
async function windLoad(site) {
  windS.loading = true; windS.err = ''; windS.msg = 'Finding the nearest weather station…'; windPanel();
  try {
    const rose = await windRose(site.center.lat, site.center.lng, { onStatus: m => { windS.msg = m; windPanel(); } });
    if (state.result !== site) return;
    windS.rose = rose; windS.site = site; windS.field = null;
  } catch (e) { windS.err = e.message || String(e); windS.site = site; }
  windS.loading = false;
  windPanel();
  windKick();
}
function windKick() {
  const site = state.result, view = curView();
  const on = windS.on && !!site;
  if (on && windS.site !== site && !windS.loading) { windS.rose = null; windS.field = null; windLoad(site); }
  const ready = on && windS.rose && windS.site === site;
  if (ready && !windS.field) { windS.field = new WindField(site.box, site.convergence || 0, 900); windS.field.setFlows(windState().flows); }
  if (ready) windFlowEnsure(site);
  const map2d = ready && view === 'map';
  windCanvas.hidden = !map2d;
  if (!map2d) { cancelAnimationFrame(windS.raf); windS.raf = 0; windCanvas.getContext('2d').clearRect(0, 0, windCanvas.width, windCanvas.height); }
  else if (!windS.raf) { windS.M = null; windS.raf = requestAnimationFrame(windFrame); }
  if (v3) {
    if (ready && view === '3d') {
      const g2 = site.grid, z = g2.z;
      const zAt = (x, y) => { const i = Math.round((x - g2.x0) / g2.s), j = Math.round((y - g2.y0) / g2.s); return i < 0 || j < 0 || i >= g2.nx || j >= g2.ny ? NaN : z[j * g2.nx + i]; };
      if (v3._windField !== windS.field) { v3.setWind(windS.field, zAt); v3._windField = windS.field; }
    } else if (v3._windField) { v3.setWind(null); v3._windField = null; }
  }
  if (on) windPanel();
  windOverlays();
}
function windFrame() {
  windS.raf = 0;
  const site = state.result, f = windS.field;
  if (!windS.on || !site || !f || curView() !== 'map') return;
  const cont = map.getContainer(), dpr = window.devicePixelRatio || 1;
  const W = Math.round(cont.clientWidth * dpr), H = Math.round(cont.clientHeight * dpr);
  if (windCanvas.width !== W || windCanvas.height !== H) {
    windCanvas.width = W; windCanvas.height = H;
    windCanvas.style.width = cont.clientWidth + 'px'; windCanvas.style.height = cont.clientHeight + 'px';
  }
  if (!windS.M) windS.M = dzAffine(site);
  const M = windS.M, ctx = windCanvas.getContext('2d');
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  f.step();
  ctx.lineCap = 'round';
  f.flows.forEach((fl, fi) => {
    ctx.beginPath();
    for (let p = 0; p < f.n; p++) {
      if (f.fi[p] !== fi || f.age[p] < 2 || !f.inBox(p)) continue;
      const [ax, ay] = toScreen(M, f.ox[p], f.oy[p]), [bx, by] = toScreen(M, f.px[p], f.py[p]);
      ctx.moveTo(ax * dpr, ay * dpr); ctx.lineTo(bx * dpr, by * dpr);
    }
    // A dark edge under each streak so it reads over light roofs and pavement.
    ctx.strokeStyle = 'rgba(15,23,42,0.55)'; ctx.lineWidth = 3.4 * dpr; ctx.stroke();
    ctx.strokeStyle = rgbCss(fl.color); ctx.lineWidth = 1.8 * dpr; ctx.stroke();
  });
  windS.raf = requestAnimationFrame(windFrame);
}
map.on('move zoom resize viewreset', () => { if (windS.on) { windS.M = null; windCanvas.getContext('2d').clearRect(0, 0, windCanvas.width, windCanvas.height); windMapDraw(); } });

// ----- Wind around buildings and trees (js/wind.js WindFlow): bending streaks, ground wind map, pressure on faces -----
var windMapCanvas = document.createElement('canvas');
windMapCanvas.className = 'wind-map-canvas'; windMapCanvas.hidden = true;
map.getContainer().appendChild(windMapCanvas);
const windWinter = () => $('wind-season').value === 'winter';
/** Buildings and trees that block the wind now (the design's removals applied where the design is shown). */
function windObstacles(site) {
  const per = 1 / (site.toOut || 1);       // native per output unit
  const blds = sunBuildings(site).filter(b => !b.tree).map(b => ({ ring: b.ring, base: b.base, top: b.top, roofAt: b.roofAt, hScale: per }));
  const rm = treesDesignShown() ? treesRemoved() : TREE_EMPTY;
  const lid = (visibility.trees ? site.context?.trees || [] : []).filter(t => !rm.size || !rm.has(treeKey(t)));
  const trees = [...lid, ...sketch.trees3d()].map(t => ({ x: t.x, y: t.y, r: t.r, h: t.h * per, ev: t.ev >= 0.6 || t.form === 'pine' || t.form === 'cedar' }));
  return { blds, trees };
}
function windFlowKey(site) { return `${site.generated?.getTime()}|${sketch.version}|${treesRmKey()}|${BUILDING_SOURCES.map(b => (visibility[b.key] ? 1 : 0)).join('')}|${visibility.trees ? 1 : 0}|${windWinter() ? 'w' : ''}|${curView()}|${dz.mode}`; }
function windFlowEnsure(site) {
  const key = windFlowKey(site);
  if (windS.flow && windS.flowKey === key) return windS.flow;
  const { blds, trees } = windObstacles(site);
  windS.flow = new WindFlow(site.box, blds, trees, { winter: windWinter() }); windS.flowKey = key; windS.gKey = '';
  windFlowHook();
  return windS.flow;
}
/** Streaks follow the flow (or straight lines when "Flow around" is off). */
function windFlowHook() {
  const f = windS.field, W = windS.flow, site = state.result; if (!f) return;
  if (!W || !$('wind-around').checked) { f.flowAt = null; return; }
  const conv = site?.convergence || 0;
  f.flowAt = (fi, x, y) => { const fl = f.flows[fi]; if (!fl) return null; return W.vel(W.dir(fl.from + conv), x, y); };
}
/** Flows of the current season / hour / mode, weighted by share of hours × speed, in grid azimuths. */
function windWeights() { const ws = windState(), conv = state.result?.convergence || 0; return (ws?.flows || []).map(f => ({ from: f.from + conv, w: f.w * Math.max(0.5, f.v || 1), w2: f.w * Math.max(0.5, f.v || 1) ** 2 })); }
const WG_STOPS = [[0, [30, 58, 138]], [0.25, [37, 99, 235]], [0.5, [56, 189, 248]], [0.8, [167, 243, 208]], [1, [254, 249, 195]], [1.25, [251, 146, 60]], [1.6, [220, 38, 38]]];
function windGroundColor(r) {
  if (!(r >= 0)) return null;
  for (let i = 1; i < WG_STOPS.length; i++) if (r <= WG_STOPS[i][0]) { const [a, ca] = WG_STOPS[i - 1], [b, cb] = WG_STOPS[i], t = (r - a) / (b - a); return ca.map((v, k) => Math.round(v + (cb[k] - v) * t)); }
  return WG_STOPS.at(-1)[1];
}
/** The ground wind raster as an image (cached per flow + flows). */
function windGroundImage() {
  const W = windS.flow; if (!W) return null;
  const fl = windWeights(), key = `${windS.flowKey}|${JSON.stringify(fl)}`;
  if (windS.gImg && windS.gKey === key) return windS.gImg;
  const ratio = W.groundRatio(fl.map(f => ({ from: f.from, w: f.w })));
  const c = document.createElement('canvas'); c.width = W.nx; c.height = W.ny;
  const g = c.getContext('2d'), im = g.createImageData(W.nx, W.ny);
  for (let j = 0; j < W.ny; j++) for (let i = 0; i < W.nx; i++) {
    const col = windGroundColor(ratio[j * W.nx + i]), o = ((W.ny - 1 - j) * W.nx + i) * 4;       // row 0 = north
    if (col) { im.data[o] = col[0]; im.data[o + 1] = col[1]; im.data[o + 2] = col[2]; im.data[o + 3] = 255; }
  }
  g.putImageData(im, 0, 0);
  windS.gImg = c; windS.gKey = key;
  return c;
}
function windMapDraw() {
  const site = state.result, on = windS.on && $('wind-ground').checked && curView() === 'map' && !!windS.flow && windS.site === site;
  windMapCanvas.hidden = !on;
  if (!on) return;
  const cont = map.getContainer(), dpr = window.devicePixelRatio || 1, Wd = Math.round(cont.clientWidth * dpr), Hd = Math.round(cont.clientHeight * dpr);
  if (windMapCanvas.width !== Wd || windMapCanvas.height !== Hd) { windMapCanvas.width = Wd; windMapCanvas.height = Hd; windMapCanvas.style.width = cont.clientWidth + 'px'; windMapCanvas.style.height = cont.clientHeight + 'px'; }
  const g = windMapCanvas.getContext('2d'), img = windGroundImage(), F = windS.flow, M = dzAffine(site), b = site.box;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, Wd, Hd);
  if (!img) return;
  g.save();
  g.beginPath(); const clip = site.mask || [[b.xmin, b.ymin], [b.xmax, b.ymin], [b.xmax, b.ymax], [b.xmin, b.ymax]];
  clip.forEach(([x, y], i) => { const [sx, sy] = toScreen(M, x, y); g[i ? 'lineTo' : 'moveTo'](sx * dpr, sy * dpr); }); g.closePath(); g.clip();
  const yTop = F.y0 + F.ny * F.c;
  g.setTransform(dpr * M.a * F.c, dpr * M.b * F.c, -dpr * M.c * F.c, -dpr * M.d * F.c, dpr * (M.a * F.x0 + M.c * yTop + M.e), dpr * (M.b * F.x0 + M.d * yTop + M.f));
  g.globalAlpha = 0.62; g.imageSmoothingEnabled = true; g.drawImage(img, 0, 0);
  g.restore();
}
/** Face colour for the pressure map: diverging, −0.8 (suction, blue) … +0.8 (pressure, red). */
function windFaceColor(v) {
  const t = Math.max(-1, Math.min(1, v / 0.8)), a = Math.sqrt(Math.abs(t));        // square-root ramp: small values still show
  const W = [0.93, 0.93, 0.91], R = [0.86, 0.15, 0.12], B = [0.15, 0.39, 0.92], e = t >= 0 ? R : B;
  return [0, 1, 2].map(k => (W[k] + (e[k] - W[k]) * a) ** 2.2);                    // sRGB → linear for three.js
}
/** 3D: building faces coloured by wind pressure (wall Cp × height factor × shelter², weighted over the flows). */
function windFaces() {
  if (!v3) return;
  const site = state.result, on = windS.on && $('wind-faces').checked && curView() === '3d' && !!windS.flow && windS.site === site;
  if (!on) { v3.paintFaces?.(null); return; }
  const F = windS.flow, fl = windWeights(), tot = fl.reduce((a, f) => a + f.w2, 0) || 1, dirs = fl.map(f => ({ d: F.dir(f.from), w: f.w2 / tot, a: f.from * Math.PI / 180 }));
  const ftPer = site.units === 'm' ? 3.28084 : 1, g2 = site.grid;
  const groundAt = (x, y) => { const i = Math.round((x - g2.x0) / g2.s), j = Math.round((y - g2.y0) / g2.s); return i < 0 || j < 0 || i >= g2.nx || j >= g2.ny ? NaN : g2.z[j * g2.nx + i]; };
  v3.paintFaces((x, y, hAbove, nx, ny, up) => {
    if (Math.abs(up) > 0.7) return [0.62, 0.64, 0.66];           // roofs and floors: not computed
    const L = Math.hypot(nx, ny) || 1, kz = kzRel(Math.max(0, hAbove) * ftPer), off = F.c * 1.2;
    let v = 0;
    for (const { d, w, a } of dirs) {
      const tx = Math.sin(a), ty = Math.cos(a);                    // toward where the wind comes from
      const deg = Math.acos(Math.max(-1, Math.min(1, (nx * tx + ny * ty) / L))) * 180 / Math.PI;
      const S = F.shelterAtPoint(d, x + nx / L * off, y + ny / L * off, true);
      v += w * wallCp(deg) * kz * S * S;
    }
    return windFaceColor(v);
  }, groundAt);
}
function windLegend() {
  const el = $('wind-legend'); if (!el) return;
  const g = $('wind-ground').checked, f = $('wind-faces').checked, a = $('wind-around').checked;
  el.hidden = !(windS.on && (g || f || a));
  if (el.hidden) return;
  const pct = v => `${Math.round(v * 100)}%`;
  const rows = Object.values(SHELTER).map(t => `<tr><td>${escapeHtml(t.label)}</td>${t.s.map(v => `<td>${pct(v)}</td>`).join('')}</tr>`).join('');
  let h = '';
  if (g) h += `<h5>Ground wind map — speed vs open wind</h5><div class="wl-bar" style="background:linear-gradient(90deg,${WG_STOPS.map(([v, c]) => `rgb(${c}) ${Math.round(v / 1.6 * 100)}%`).join(',')})"></div><div class="wl-ticks"><span>0</span><span>50%</span><span>100%</span><span>160%+</span></div>`;
  if (f) h += `<h5>Building faces — wind pressure (3D)</h5><div class="wl-bar" style="background:linear-gradient(90deg,rgb(38,99,235),rgb(150,175,240) 25%,rgb(237,237,232) 50%,rgb(240,160,150) 75%,rgb(219,38,31))"></div><div class="wl-ticks"><span>−0.8 suction</span><span>−0.2</span><span>0</span><span>+0.2</span><span>+0.8 pressure</span></div>
    <div>Wall pressure coefficients (ASCE 7): windward <b>+0.8</b> · side walls <b>−0.7</b> · leeward <b>−0.5</b> (L/B ≤ 1), blended between; × height factor K<sub>z</sub> (exposure B, 2.01·(z/1200 ft)<sup>2/7</sup>, z ≥ 15 ft, relative to 33 ft) × shelter². Roofs grey (not computed).</div>`;
  if (g || a) h += `<details class="wl-more"><summary>Shelter values and source</summary><h5>Shelter behind obstacles — share of open wind at distance × height H</h5><table><tr><th></th><th>5H</th><th>10H</th><th>15H</th><th>20H</th><th>30H</th></tr>${rows}</table>
    <div>From <a href="${SHELTER_URL}" target="_blank" rel="noopener">${escapeHtml(SHELTER_SRC)}</a>. Buildings use the solid row, evergreens the conifer row, deciduous trees the deciduous row in winter and the conifer row otherwise.</div></details>`;
  h += `<div class="wl-disc">⚠ Preliminary approximation for early design — not a wind study or CFD. Flow turns around buildings as 2D potential flow (no vortices or downdrafts). The windbreak figures are for long windbreaks across the wind; lone trees and short buildings are scaled by how much of the crosswind they block — a rule of thumb, not from the source.${f ? ' The ASCE 7 values above are quoted from memory and have not been checked against the standard.' : ''}</div>`;
  el.innerHTML = h;
}
function windOverlays() {
  const site = state.result;
  if (windS.on && site && windS.rose && windS.site === site) windFlowEnsure(site);
  windMapDraw(); windFaces(); windLegend();
  if (v3 && curView() === '3d' && $('wind-ground').checked !== !!v3Tex?.wind) v3Dirty();
}
for (const id of ['wind-around', 'wind-ground', 'wind-faces']) $(id).addEventListener('change', () => { windFlowHook(); if (windS.field) windS.field.setFlows(windState()?.flows || []); windOverlays(); v3Dirty(); });

// ---------- Revit plugin bridge (js/revit.js): only what it needs from here ----------
/** A site/design snapshot from a Revit model opened as a local project (one mirror project per model). */
async function projImport(snap, name, key) {
  if (!(await projAskSave('Then the site saved in the Revit model opens.'))) return false;
  await projLoadList();
  let meta = key ? PROJ.list.find(p => p.revitKey === key) : null;
  const now = new Date().toISOString();
  if (!meta) {
    meta = { id: `p${Date.now().toString(36)}`, name, created: now, updated: now, place: '', features: 0, revitKey: key || null };
    PROJ.list.unshift(meta);
  }
  meta.updated = now; meta.rect = snap.rect || null; meta.features = snap.summary?.features ?? 0;
  if (snap.rect) { const c = L.latLngBounds(snap.rect).getCenter(); meta.place = fmtLatLon(c.lat, c.lng); }
  const clean = { ...snap }; delete clean.savedAt; delete clean.app;
  // The brush layer travels as base64 text in the model (JSON can't hold a Float32Array).
  if (clean.design && typeof clean.design.brush === 'string') clean.design = { ...clean.design, brush: b64ToF32(clean.design.brush) };
  await idb.set(projDataKey(meta.id), clean).catch(() => {});
  await projStoreList();
  PROJ.dirty = false;
  await projOpen(meta.id);
  return true;
}

function originLL(site) {
  if (!site) return null;
  if (state.origin && $('local-origin').checked) return { ...state.origin };
  if (!site.originNative) return null;
  const [lon, lat] = projector(site.zone).inv(site.originNative);
  return { lat, lon, label: 'South-west corner of the site' };
}

let revitDesignLoading = null;
initRevit({
  version: VERSION,
  align,
  site: () => state.result,
  setStatus,
  outXY,
  inXY,
  datum: datumOf,
  /** What Sketch has drawn (blocks by use, paving, islands, sidewalks, planting) and the trees (planted + lidar). */
  sketchShapes: () => sketch.exportShapes(),
  trees: site => ({ planted: sketch.trees3d(), lidar: visibility.trees ? (site?.context?.trees || []) : [], removed: site && dz.site === site ? new Set(treesRemoved()) : new Set(), key: treeKey }),
  /** A building sent from Revit (already in native XY / output Z). */
  setRevitBuilding: o => { sketch.setRevitBuilding(o); if (dz.mode !== 'sketch' && dz.mode !== 'diagram') setMode('sketch'); },
  nativePerOut: site => 1 / site.toOut,
  revitValues,
  /** Aerial for Revit: at most 0.5 ft/px (finer images make Revit views slow); a coarser chosen resolution is kept. */
  aerial: async site => {
    const prev = aerialRes;
    if (!aerialRes || aerialRes < 0.5) aerialRes = 0.5;
    try { return await fetchAerialExport(site); } finally { aerialRes = prev; }
  },
  aerialExtent,
  makeDxf: site => makeDxf(site, vis()),
  makeNewDxf: site => makeNewDxf(site, vis()),
  prefix: () => (folder.prefix || 'site').replace(/[\\/:*?"<>|]+/g, '-'),
  snapshot: () => {
    const snap = projSnapshot();
    if (snap.sketch?.rvbs) snap.sketch = { ...snap.sketch, rvbs: [] };       // the building lives in the Revit model already
    if (snap.design?.brush instanceof Float32Array) snap.design = { ...snap.design, brush: f32ToB64(snap.design.brush) };
    return snap;
  },
  openSnapshot: projImport,
  /** The site's design when it has changes (loads the saved design for this site the first time). */
  design: site => {
    if (!site) return null;
    if (dz.site !== site && !revitDesignLoading) revitDesignLoading = dzEnsure().finally(() => { revitDesignLoading = null; revitSiteChanged(); });
    return dz.site === site && dz.design?.changed ? dz.design : null;
  },
  /** The local origin as a point: picked origin, else the south-west corner (null when the local origin is off). */
  origin: site => (site && $('local-origin').checked ? originLL(site) : null),
  /** Turn the local origin on and make it a fixed point (so it can't move when the boundary changes). */
  fixOrigin: site => {
    if (!$('local-origin').checked) { $('local-origin').checked = true; saveSettings(); applyOrigin(); }
    if (!state.origin) { const o = originLL(site); if (o) { state.origin = o; session.set('origin', o); } }
    applyOrigin();
  },
  setPlacement: ({ origin, rot, datum, northRef }) => {
    if (origin) { state.origin = { lat: origin.lat, lon: origin.lon, label: origin.label || 'Origin from the Revit model' }; session.set('origin', state.origin); }
    $('local-origin').checked = true; saveSettings();
    align.rot = Math.round(normDeg(Number(rot) || 0) * 1e4) / 1e4;
    align.datum = datum ?? null; align.zeroAtOrigin = false; align.northRef = northRef || 'grid';
    saveAlign();
    $('rot-deg').value = String(align.rot); $('datum').value = align.datum != null ? String(align.datum) : '';
    applyOrigin();
    projTouch();
  },
  toNative: (site, ll) => projector(site.zone).fwd([ll.lon, ll.lat]),
  fromNative: (site, xy) => { const [lon, lat] = projector(site.zone).inv(xy); return { lat, lon }; },
  distanceToSite: (site, ll) => {
    const p = projector(site.zone), [x, y] = p.fwd([ll.lon, ll.lat]);
    const cx = (site.box.xmin + site.box.xmax) / 2, cy = (site.box.ymin + site.box.ymax) / 2;
    return Math.hypot(x - cx, y - cy) / (zoneUnitsPerMeter(site.zone) * 0.3048);
  },
  /** Buildings of the layers shown on the map: [{ b, src, tag }]. */
  buildings: site => BUILDING_SOURCES.filter(src => visibility[src.key]).flatMap(src =>
    ((src.key === 'buildings' ? site?.context?.buildings : site?.context?.[src.key]) || []).map(b => ({ b, src: src.short, tag: src.tag, removed: site === dz.site && bldgsRemoved().has(bldgKey(b)) }))),
  triangulate,
  revealPlace: () => { const d = $('step-place'); d.open = true; d.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
}).catch(err => console.error('Revit bridge:', err));

window.c2r = { state, map, makers: MAKERS, dz, get v3() { return v3; }, flow }; // for debugging in the console


// ---------- Interface: task colours, hover help, tool notes, settings drawer ----------
document.body.dataset.mode = dz.mode || 'existing';
initTips();
for (const [id, m] of [['sk-hint', ['sketch', 'planning']], ['dg-hint', 'diagram'], ['tool-hint', 'design']]) coachFrom($(id), m);
{
  const pref = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : v === '1'; } catch { return d; } };
  const setPref = (k, v) => { try { localStorage.setItem(k, v ? '1' : '0'); } catch { /* ignore */ } };
  const apply = () => { document.body.classList.toggle('no-tips', !$('set-tips').checked); document.body.classList.toggle('no-coach', !$('set-coach').checked); };
  $('set-tips').checked = pref('c2r-tips', true); $('set-coach').checked = pref('c2r-coach', false); apply();
  $('set-tips').addEventListener('change', e => { setPref('c2r-tips', e.target.checked); apply(); });
  $('set-coach').addEventListener('change', e => { setPref('c2r-coach', e.target.checked); apply(); });
  // Interface style: 'legend' (painted backdrops, framed menus) or 'classic'.
  { let ui = 'legend'; try { ui = localStorage.getItem('c2r-ui') || 'legend'; } catch { /* ignore */ }
    $('set-ui').value = ui;
    $('set-ui').addEventListener('change', e => { document.body.classList.toggle('theme-legend', e.target.value === 'legend'); try { localStorage.setItem('c2r-ui', e.target.value); } catch { /* ignore */ } }); }
  const delay = v => { setTipDelay(v * 1000); $('set-tipdelay-v').textContent = `${v} s`; };
  { let v = 2; try { const x = Number(localStorage.getItem('c2r-tipdelay')); if (x >= 0.5 && x <= 6) v = x; } catch { /* ignore */ } $('set-tipdelay').value = String(v); delay(v); }
  $('set-tipdelay').addEventListener('input', e => { const v = Number(e.target.value); delay(v); try { localStorage.setItem('c2r-tipdelay', String(v)); } catch { /* ignore */ } });
  const drawer = $('settings');
  const showSec = sec => {
    drawer.querySelectorAll('.set-tab').forEach(t => t.classList.toggle('on', t.dataset.sec === sec));
    drawer.querySelectorAll('.set-sec').forEach(x => { x.hidden = x.dataset.sec !== sec; });
    try { localStorage.setItem('c2r-setsec', sec); } catch { /* ignore */ }
  };
  const modeSec = { existing: 'topo', design: 'design', sketch: 'sketch', diagram: 'sketch' };
  const openSettings = (sec, focus) => {
    drawer.hidden = false;
    let last = null; try { last = localStorage.getItem('c2r-setsec'); } catch { /* ignore */ }
    showSec(sec || last || modeSec[dz.mode] || 'general');
    if (focus) $(focus)?.scrollIntoView({ block: 'center' });
  };
  $('settings-open').addEventListener('click', () => (drawer.hidden ? openSettings() : (drawer.hidden = true)));
  $('settings-close').addEventListener('click', () => { drawer.hidden = true; });
  drawer.querySelector('.set-tabs').addEventListener('click', e => { const t = e.target.closest('.set-tab'); if (t) showSec(t.dataset.sec); });
  document.addEventListener('click', e => { const b = e.target.closest('[data-settings]'); if (b) openSettings(b.dataset.settings, b.dataset.focus); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !drawer.hidden && !e.defaultPrevented) drawer.hidden = true; });
}

// ---------- Refresh prompt: an open tab checks version.json and offers to reload when a newer version is live ----------
{
  const newer = (a, b) => { const A = String(a).split('.').map(Number), B = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((A[i] || 0) !== (B[i] || 0)) return (A[i] || 0) > (B[i] || 0); } return false; };
  let shown = null, later = null, busy = false;
  const pop = document.createElement('div');
  pop.className = 'update-pop'; pop.hidden = true; pop.setAttribute('role', 'status');
  document.body.appendChild(pop);
  const show = v => {
    shown = v;
    pop.innerHTML = `<div class="up-txt"><strong>Contours to Revit v${escapeHtml(v)} is ready</strong><span>You are on v${VERSION}. ${PROJ.dirty ? 'Save your project first — unsaved changes are lost on refresh.' : 'Refresh to get the update.'}</span></div>
      <button type="button" class="up-go">Refresh</button><button type="button" class="up-later" title="Ask again on the next check">Later</button>`;
    pop.hidden = false;
    pop.querySelector('.up-go').addEventListener('click', () => {
      // The page itself can sit in the host's cache for ~10 minutes; a changed address fetches the new one.
      const u = new URL(location.href); u.searchParams.set('r', v); location.replace(u.href);
    });
    pop.querySelector('.up-later').addEventListener('click', () => { later = v; pop.hidden = true; });
  };
  const check = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
      const v = r.ok ? (await r.json()).version : null;
      if (v && newer(v, VERSION) && v !== later && (pop.hidden || v !== shown)) show(v);
    } catch { /* offline or blocked: try again later */ } finally { busy = false; }
  };
  setInterval(check, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  window.addEventListener('focus', check);
  setTimeout(check, 20 * 1000);
  window.c2rCheckUpdate = check;
}

