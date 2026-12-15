// Site context: building footprints (FEMA/ORNL USA Structures) and roads (OpenStreetMap via Overpass).
// Geometry is projected into the State Plane zone and draped on the terrain by the caller.

export const STRUCTURES = 'https://services2.arcgis.com/FiaPA4ga0iQKduv3/ArcGIS/rest/services/USA_Structures_View/FeatureServer/0';
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];

const DEFAULT_HEIGHT_M = 3.5;

/** Building footprints intersecting a lon/lat box. Returns [{rings:[[[lon,lat],...]], heightM, heightKnown, use, address, imageDate}]. */
export async function fetchBuildings([w, s, e, n]) {
  const out = [];
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      geometry: `${w},${s},${e},${n}`,
      geometryType: 'esriGeometryEnvelope',
      inSR: '4326',
      outSR: '4326',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'BUILD_ID,HEIGHT,OCC_CLS,PRIM_OCC,PROP_ADDR,IMAGE_DATE,SOURCE',
      returnGeometry: 'true',
      geometryPrecision: '8',
      resultOffset: String(offset),
      resultRecordCount: '1000',
      f: 'json',
    });
    const j = await getJson(`${STRUCTURES}/query?${params}`);
    if (j.error) throw new Error(`USA Structures: ${j.error.message}`);
    for (const f of j.features || []) {
      if (!f.geometry?.rings?.length) continue;
      const a = f.attributes;
      const h = Number(a.HEIGHT);
      out.push({
        id: a.BUILD_ID,
        rings: f.geometry.rings,
        heightM: h > 0 ? h : DEFAULT_HEIGHT_M,
        heightKnown: h > 0,
        use: a.PRIM_OCC || a.OCC_CLS || '',
        address: a.PROP_ADDR || '',
        imageDate: a.IMAGE_DATE ? new Date(a.IMAGE_DATE).toISOString().slice(0, 10) : '',
        source: a.SOURCE || '',
      });
    }
    if (!j.exceededTransferLimit) break;
    offset += (j.features || []).length;
  }
  return out;
}

// Typical curb-to-curb widths (meters) by OSM highway type, used when the way has no width/lanes tag.
const ROAD_WIDTH_M = {
  motorway: 15, trunk: 13, primary: 12, secondary: 10, tertiary: 9, unclassified: 7, residential: 8,
  living_street: 6, service: 5, motorway_link: 6, trunk_link: 6, primary_link: 6, secondary_link: 6, tertiary_link: 6,
};
const PATH_TYPES = new Set(['footway', 'path', 'cycleway', 'pedestrian', 'steps', 'bridleway', 'track']);
const SKIP_TYPES = new Set(['proposed', 'construction', 'abandoned', 'raceway', 'corridor', 'elevator', 'platform', 'bus_stop']);

function parseWidthM(v) {
  if (!v) return null;
  const s = String(v).trim();
  const ft = s.match(/^([\d.]+)\s*(ft|')$/i);
  if (ft) return parseFloat(ft[1]) * 0.3048;
  const m = parseFloat(s);
  return Number.isFinite(m) && m > 0 ? m : null;
}

/** OSM highways intersecting a lon/lat box. Returns [{kind:'road'|'path', type, name, widthM, widthKnown, coords:[[lon,lat],...]}]. */
export async function fetchRoads([w, s, e, n]) {
  const q = `[out:json][timeout:25];way["highway"](${s},${w},${n},${e});out tags geom;`;
  // Ask both public Overpass servers at once and use whichever answers first (they are often overloaded).
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 20000);
  let j;
  try {
    j = await Promise.any(OVERPASS.map(async url => {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ac.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }));
  } catch (err) {
    const why = err.errors ? err.errors.map(x => x.name === 'AbortError' ? 'timed out' : x.message).join('; ') : err.message;
    throw new Error(`OpenStreetMap roads unavailable (${why}). Try again in a minute.`);
  } finally {
    clearTimeout(timer);
    ac.abort();
  }
  return (j.elements || [])
    .filter(el => el.type === 'way' && el.geometry?.length > 1 && !SKIP_TYPES.has(el.tags.highway))
    .map(el => osmRoad(el.tags, el.geometry.map(g => [g.lon, g.lat])));
}

// ---------- geometry helpers (native State Plane units) ----------

/** Clip a polyline to an axis-aligned box; returns a list of polylines. */
export function clipPolyline(pts, box) {
  const out = [];
  let cur = [];
  for (let i = 1; i < pts.length; i++) {
    const seg = clipSegment(pts[i - 1], pts[i], box);
    if (!seg) { if (cur.length > 1) out.push(cur); cur = []; continue; }
    const [a, b, aClipped, bClipped] = seg;
    if (!cur.length || aClipped) {
      if (cur.length > 1) out.push(cur);
      cur = [a];
    }
    cur.push(b);
    if (bClipped) { out.push(cur); cur = []; }
  }
  if (cur.length > 1) out.push(cur);
  return out;
}

function clipSegment([x0, y0], [x1, y1], { xmin, ymin, xmax, ymax }) {
  // Liang–Barsky
  const dx = x1 - x0, dy = y1 - y0;
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dy, dy], q = [x0 - xmin, xmax - x0, y0 - ymin, ymax - y0];
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const t = q[i] / p[i];
    if (p[i] < 0) { if (t > t1) return null; if (t > t0) t0 = t; } else { if (t < t0) return null; if (t < t1) t1 = t; }
  }
  return [[x0 + t0 * dx, y0 + t0 * dy], [x0 + t1 * dx, y0 + t1 * dy], t0 > 0, t1 < 1];
}

/** Insert vertices so no segment is longer than `step`. */
export function densify(pts, step) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n]);
  }
  return out;
}

/** Offset an open polyline by d (positive = left). Mitred joins, limited. */
export function offsetPolyline(pts, d) {
  const n = pts.length;
  const normals = [];
  for (let i = 1; i < n; i++) {
    const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1];
    const L = Math.hypot(dx, dy) || 1;
    normals.push([-dy / L, dx / L]);
  }
  if (!normals.length) return [];
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = normals[Math.max(0, i - 1)], b = normals[Math.min(normals.length - 1, i)];
    let mx = a[0] + b[0], my = a[1] + b[1];
    const ml = Math.hypot(mx, my);
    if (ml < 1e-9) { mx = b[0]; my = b[1]; } else { mx /= ml; my /= ml; }
    const cos = mx * b[0] + my * b[1];
    const scale = d / Math.max(cos, 0.5);
    out.push([pts[i][0] + mx * scale, pts[i][1] + my * scale]);
  }
  return out;
}

/** Remove a duplicated closing vertex. */
export function openRing(r) {
  const a = r[0], b = r[r.length - 1];
  return (a[0] === b[0] && a[1] === b[1]) ? r.slice(0, -1) : r.slice();
}

/** Ear-clipping triangulation of a simple polygon (no holes). Returns index triples. */
export function triangulate(poly) {
  const n = poly.length;
  if (n < 3) return [];
  // Signed area (shoelace, y-up): > 0 means counter-clockwise.
  let area = 0;
  for (let i = 0; i < n; i++) { const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % n]; area += x0 * y1 - x1 * y0; }
  const idx = [...Array(n).keys()];
  if (area < 0) idx.reverse();
  const tris = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (cross(a, b, c) <= 1e-12) continue; // reflex or degenerate
      let ear = true;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        if (inside(poly[j], a, b, c)) { ear = false; break; }
      }
      if (!ear) continue;
      tris.push([ia, ib, ic]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) break; // self-intersecting or degenerate: stop
  }
  if (idx.length === 3) tris.push([idx[0], idx[1], idx[2]]);
  return tris;
}

/**
 * Project context into the State Plane zone and drape it on the terrain.
 * opts: { fwd([lon,lat]) -> [x,y] native, box (native), zAt(x,y) -> output Z, nativePerM, zPerM }
 * Returns { buildings: [{ring:[[x,y]...], base, top, heightKnown, use, address, imageDate}],
 *           roads: [{kind, type, name, widthNative, widthKnown, center:[[x,y,z]], edges:[[[x,y,z]]...]}] }
 */
export function prepareContext({ buildings = [], roads = [] }, { fwd, box, zAt, nativePerM, zPerM }) {
  const inBox = ([x, y]) => x >= box.xmin && x <= box.xmax && y >= box.ymin && y <= box.ymax;
  const step = 1.5 * nativePerM; // drape vertices every ~1.5 m (~5 ft)
  const outB = [];
  for (const b of buildings) {
    for (const ringLL of b.rings) {
      const ring = openRing(ringLL.map(c => fwd(c)));
      if (ring.length < 3 || !ring.some(inBox)) continue;
      const perim = densify([...ring, ring[0]], step);
      let base = Infinity;
      for (const [x, y] of perim) { const z = zAt(x, y); if (z < base) base = z; }
      if (!Number.isFinite(base)) continue;
      outB.push({ ring, base, top: base + b.heightM * zPerM, heightKnown: b.heightKnown, use: b.use, address: b.address, imageDate: b.imageDate, source: b.source });
      break; // outer ring only (USA Structures footprints are simple polygons)
    }
  }
  const outR = [];
  for (const r of roads) {
    const line = r.coords.map(c => fwd(c));
    const half = (r.widthM * nativePerM) / 2;
    for (const piece of clipPolyline(line, box)) {
      const center = densify(piece, step);
      const drape = pts => pts.map(([x, y]) => [x, y, zAt(x, y)]).filter(q => Number.isFinite(q[2]));
      // Only real geometry: none of the sources publish pavement edges, so no edge lines are invented.
      outR.push({ kind: r.kind, type: r.type, name: r.name, widthNative: half * 2, widthKnown: r.widthKnown, bridge: r.bridge, tunnel: r.tunnel, center: drape(center), edges: [] });
    }
  }
  return { buildings: outB, roads: outR };
}

// ---------- Census TIGER roads (fallback when Overpass is down) ----------
const TIGER = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Transportation/MapServer';
// MTFCC -> [kind, OSM-like type]
const MTFCC = {
  S1100: ['road', 'primary'], S1200: ['road', 'secondary'], S1400: ['road', 'residential'], S1500: ['road', 'track'],
  S1630: ['road', 'primary_link'], S1640: ['road', 'service'], S1730: ['road', 'service'], S1740: ['road', 'service'],
  S1710: ['path', 'footway'], S1720: ['path', 'steps'], S1820: ['path', 'cycleway'], S1830: ['path', 'bridleway'],
};

export async function fetchRoadsTiger([w, s, e, n]) {
  const params = new URLSearchParams({
    geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
    spatialRel: 'esriSpatialRelIntersects', outFields: 'NAME,MTFCC', returnGeometry: 'true', f: 'json',
  });
  const layers = [2, 6, 8]; // primary, secondary (large scale), local roads
  const res = await Promise.all(layers.map(id => fetch(`${TIGER}/${id}/query?${params}`, { signal: AbortSignal.timeout(20000) }).then(r => r.json())));
  const out = [];
  const seen = new Set();
  for (const j of res) {
    if (j.error) throw new Error(`TIGER: ${j.error.message}`);
    for (const f of j.features || []) {
      const [kind, type] = MTFCC[f.attributes.MTFCC] || ['road', 'unclassified'];
      for (const path of f.geometry?.paths || []) {
        // The same street can appear in more than one TIGER layer; keep one copy.
        const a = path[0], b = path[path.length - 1];
        const key = [a, b].map(c => c.map(v => v.toFixed(6)).join(',')).sort().join('|') + '|' + path.length;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push({ kind, type, name: f.attributes.NAME || '', widthM: kind === 'path' ? 2 : (ROAD_WIDTH_M[type] || 6), widthKnown: false, coords: path });
      }
    }
  }
  return out;
}

// ---------- OpenStreetMap roads hosted by Esri (OSM North America, updated continuously) ----------
const ESRI_OSM_HWY = 'https://services6.arcgis.com/Do88DoK2xjTUCXd1/arcgis/rest/services/OSM_NA_Highways/FeatureServer/0';

export async function fetchRoadsEsriOsm([w, s, e, n]) {
  const out = [];
  let offset = 0;
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({
      geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
      spatialRel: 'esriSpatialRelIntersects', outFields: 'highway,service,name,ref,lanes,width,bridge,tunnel',
      returnGeometry: 'true', geometryPrecision: '8', resultOffset: String(offset), resultRecordCount: '2000', f: 'json',
    });
    const j = await getJson(`${ESRI_OSM_HWY}/query?${params}`, 2);
    if (j.error) throw new Error(`OSM (Esri): ${j.error.message}`);
    for (const f of j.features || []) {
      const t = f.attributes;
      if (!t.highway || SKIP_TYPES.has(t.highway)) continue;
      for (const path of f.geometry?.paths || []) {
        if (path.length > 1) out.push(osmRoad(t, path));
      }
    }
    if (!j.exceededTransferLimit) break;
    offset += (j.features || []).length;
  }
  return out;
}

function osmRoad(t, coords) {
  const kind = PATH_TYPES.has(t.highway) ? 'path' : 'road';
  let widthM = parseWidthM(t.width);
  const known = widthM !== null;
  if (!known && t.lanes && kind === 'road') widthM = parseFloat(t.lanes) * 3.6;
  if (!widthM) widthM = kind === 'path' ? 2 : (t.service === 'driveway' ? 3.5 : t.service === 'parking_aisle' ? 7 : (ROAD_WIDTH_M[t.highway] || 6));
  return {
    kind, type: t.highway + (t.service ? `/${t.service}` : ''), name: t.name || t.ref || '', widthM, widthKnown: known || !!t.lanes,
    bridge: !!t.bridge && t.bridge !== 'no', tunnel: !!t.tunnel && t.tunnel !== 'no', coords,
  };
}

/**
 * Roads: OpenStreetMap via Esri's hosted copy (fast), then the public Overpass API, then Census TIGER.
 * Returns {roads, source, note}.
 */
export async function fetchRoadsAny(bbox) {
  const fails = [];
  try {
    return { roads: await fetchRoadsEsriOsm(bbox), source: 'osm' };
  } catch (err) { fails.push(err.message); }
  try {
    return { roads: await fetchRoads(bbox), source: 'osm' };
  } catch (err) { fails.push(err.message); }
  const roads = await fetchRoadsTiger(bbox);
  return { roads, source: 'tiger', note: `OpenStreetMap roads unavailable (${fails.join('; ')}). Used US Census TIGER roads instead (street centerlines only, less precise).` };
}

// ---------- Parcels (Arkansas GIS Office, statewide CAMP parcels) ----------
const AR_PARCELS = 'https://gis.arkansas.gov/arcgis/rest/services/FEATURESERVICES/Planning_Cadastre/FeatureServer/6';

/** GET JSON with retries: public GIS servers fail intermittently (often without CORS headers). */
async function getJson(url, tries = 3, waitMs = 25000) {
  let last;
  for (let k = 0; k < tries; k++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(waitMs) });
      if (r.status >= 500) throw new Error(`HTTP ${r.status}`);
      return await r.json();
    } catch (err) {
      last = err;
      await new Promise(res => setTimeout(res, 800 * (k + 1)));
    }
  }
  throw last;
}

async function arcgisQueryAll(url, [w, s, e, n], outFields, pageSize = 1000, { tries = 3, waitMs = 25000 } = {}) {
  const out = [];
  let offset = 0;
  for (let page = 0; page < 20; page++) {
    const params = new URLSearchParams({
      geometry: `${w},${s},${e},${n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', outSR: '4326',
      spatialRel: 'esriSpatialRelIntersects', outFields, returnGeometry: 'true', geometryPrecision: '8',
      resultOffset: String(offset), resultRecordCount: String(pageSize), f: 'json',
    });
    const j = await getJson(`${url}/query?${params}`, tries, waitMs);
    if (j.error) throw new Error(j.error.message || 'query failed');
    out.push(...(j.features || []));
    if (!j.exceededTransferLimit || !(j.features || []).length) break;
    offset += j.features.length;
  }
  return out;
}

const pick = (a, re) => {
  const k = Object.keys(a).find(key => re.test(key) && a[key] !== null && a[key] !== '');
  return k ? a[k] : '';
};

const PARCEL_FIELDS = 'parcelid,ownername,adrlabel,adrcity,county,totalvalue,landvalue,impvalue,assessvalue,parceltype,subdivision,str,parcellgl,camadate,pubdate';
const str = v => (v === null || v === undefined ? '' : String(v).trim());
const num = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/** Arkansas parcels. Returns [{rings, id, owner, acres, info}]. */
export async function fetchParcels(bbox) {
  let feats;
  try {
    // Only the fields the app uses (a smaller, quicker answer), 200 a page (the server's own limit), and a longer
    // wait: the state server can take well over 25 s. If it rejects the field list, ask for everything as before.
    const patient = { tries: 2, waitMs: 60000 };
    try { feats = await arcgisQueryAll(AR_PARCELS, bbox, PARCEL_FIELDS, 200, patient); }
    catch (err) { if (/field|parameter|invalid/i.test(err.message || '')) feats = await arcgisQueryAll(AR_PARCELS, bbox, '*', 200, patient); else throw err; }
  } catch (err) {
    throw new Error(`Arkansas parcel service (gis.arkansas.gov) unavailable: ${err.message === 'Failed to fetch' ? 'no response' : err.message}`);
  }
  return feats.filter(f => f.geometry?.rings?.length).map(f => {
    const a = f.attributes;
    const acres = parseFloat(pick(a, /acre/i));
    return {
      rings: f.geometry.rings,
      id: String(pick(a, /^(parcel_?id|parcelid|parcel_?num|pin|parcelno)$/i) || pick(a, /parcel/i) || ''),
      owner: String(pick(a, /owner/i) || ''),
      acres: Number.isFinite(acres) ? acres : null,
      // County assessor (CAMA) data as published in the state parcel layer, for the hover card.
      info: {
        address: str(pick(a, /^adrlabel$/i)), city: str(pick(a, /^adrcity$/i)), county: str(pick(a, /^county$/i)),
        total: num(pick(a, /^totalvalue$/i)), land: num(pick(a, /^landvalue$/i)), imp: num(pick(a, /^impvalue$/i)), assessed: num(pick(a, /^assessvalue$/i)),
        type: str(pick(a, /^parceltype$/i)), subdivision: str(pick(a, /^subdivision$/i)), str: str(pick(a, /^str$/i)), legal: str(pick(a, /^parcellgl$/i)),
        dataDate: num(pick(a, /^camadate$/i)) || num(pick(a, /^pubdate$/i)),
      },
    };
  });
}

// ---------- Zoning (city layers, only where one is published as a map service) ----------
// extent: [w, s, e, n] lon/lat. colors: the layer's own map colours per district. asOf: when the data was last
// edited on the server — a city's official map may be newer.
export const ZONING_SOURCES = [
  {
    // Traced from the city's official zoning map PDF (tools/build_zoning_searcy.py) and hosted with the app.
    key: 'searcy', city: 'Searcy', extent: [-91.802, 35.194, -91.660, 35.271], asOf: 'rev. Mar 27, 2025',
    file: '../data/zoning-searcy.json',
    credit: 'City of Searcy Engineering Dept, Zoning Map 2024 rev 19 (revised per Ord. 2024-35, 3/27/25), traced from the city\'s PDF. The signed map at City Hall governs.',
    colors: { 'R-AH': '#3f3f46' },
  },
  {
    // The city's own layer on ArcGIS Online ("Zoning Codes as of 2024 Zoning update"), read live. It is drawn parcel by
    // parcel (about 20,700 shapes city-wide), so neighbours in the same district are merged (`merge`) into district areas.
    key: 'hotsprings', city: 'Hot Springs', extent: [-93.131, 34.425, -92.984, 34.561], asOf: 'city GIS layer, read live',
    url: 'https://services1.arcgis.com/lCwVhIwyitVebu0v/arcgis/rest/services/Zoning_/FeatureServer/100',
    field: 'Zoning_Code', nameField: 'Zoning_Description', outFields: 'Zoning_Code,Zoning_Description', pageSize: 2000, merge: true,
    overlays: [{ url: 'https://services1.arcgis.com/lCwVhIwyitVebu0v/arcgis/rest/services/Planned_Development_District/FeatureServer/97', zone: 'PD', name: 'Planned Development' }],
    credit: 'City of Hot Springs GIS zoning layer (2024 zoning code update) and Planned Developments layer, read from the city\'s ArcGIS Online account when the site was surveyed. The official zoning map on file with the City Clerk governs.',
    colors: {
      AFC: '#8acc66', 'C-G': '#e60000', 'C-MU': '#ffbee8', 'C-N': '#cd6666', 'C-R': '#ff8080', 'C-TR': '#ff5500', CBD: '#a60000',
      'I-H': '#004da8', 'I-L': '#bed2ff', 'I-MU': '#73b2ff', INST: '#267300', 'R-R': '#cca866', 'R-S': '#f5ca7a',
      'RN-1': '#a6a600', 'RN-2': '#e6e600', 'RN-3': '#ffff00', 'RN-4': '#ffff75', 'RN-5': '#ffffbf', 'RN-6': '#d6d69f', PD: '#c500ff',
    },
  },
];
const ZONE_FALLBACK = ['#8dd3c7', '#fb8072', '#80b1d3', '#fdb462', '#b3de69', '#fccde5', '#bc80bd', '#ffed6f', '#bebada', '#ccebc5'];
/** Colour of a district: the source's own, else a steady pick from a spare palette. */
export function zoneColor(src, zone) {
  if (src?.colors?.[zone]) return src.colors[zone];
  let h = 0; for (const ch of String(zone)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return ZONE_FALLBACK[h % ZONE_FALLBACK.length];
}
export const zoningSourceFor = ([w, s_, e, n]) => ZONING_SOURCES.find(z => w < z.extent[2] && e > z.extent[0] && s_ < z.extent[3] && n > z.extent[1]) || null;
/** Zoning districts touching the box, or null where no city layer covers it. → { src, zones: [{ rings, zone, ord, old }] } */
export async function fetchZoning(bbox) {
  const src = zoningSourceFor(bbox);
  if (!src) return null;
  if (src.file) {                                               // a data file hosted with the app (lon/lat rings)
    try {
      const u = new URL(src.file, import.meta.url);
      src._doc ??= await fetch(u.href + new URL(import.meta.url).search).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    } catch (err) { throw new Error(`${src.city} zoning data unavailable: ${err.message}`); }
    const doc = src._doc, [w, s_, e, n] = bbox;
    src.colors = { ...doc.colors, ...src.colors }; src.names = doc.names || {};
    return {
      src,
      zones: doc.features.filter(f => f.bbox[0] < e && f.bbox[2] > w && f.bbox[1] < n && f.bbox[3] > s_)
        .map(f => ({ rings: f.rings, zone: f.zone, overlay: !!f.overlay, name: src.names[f.zone] || '', ord: '', old: '' })),
    };
  }
  let feats;
  try { feats = await arcgisQueryAll(src.url, bbox, src.outFields || '*', src.pageSize || 1000, { tries: 2, waitMs: 40000 }); } catch (err) {
    throw new Error(`${src.city} zoning layer unavailable: ${err.message === 'Failed to fetch' ? 'no response' : err.message}`);
  }
  src.names = { ...src.names };
  let zones = feats.filter(f => f.geometry?.rings?.length).map(f => {
    const a = f.attributes, zone = str(a[src.field] ?? pick(a, /^zon/i)) || '?';
    const name = src.nameField ? str(a[src.nameField]) : '';
    if (name) src.names[zone] = name;
    return { rings: f.geometry.rings, zone, name, ord: str(pick(a, /^ord_text$/i)), old: str(pick(a, /^old_zone$/i)) };
  });
  if (src.merge) zones = await mergeZones(zones, bbox);
  // Overlay districts kept as their own layers by the city (drawn as a dashed outline over the base district).
  for (const o of src.overlays || []) {
    try {
      const of_ = await arcgisQueryAll(o.url, bbox, '*', 1000, { tries: 2, waitMs: 40000 });
      src.names[o.zone] = o.name;
      for (const f of of_) if (f.geometry?.rings?.length) zones.push({ rings: f.geometry.rings, zone: o.zone, overlay: true, name: o.name, ord: str(pick(f.attributes, /^ordinance$/i)), old: '' });
    } catch { /* the base districts still show */ }
  }
  return { src, zones };
}
/**
 * A layer drawn parcel by parcel → one area per district: shapes with the same code that touch (or sit within about a
 * foot of each other) become one outline. Rings are lon/lat; the merge is done in local metres. If the geometry
 * kernel can't load, the parcel shapes are returned as they are.
 */
async function mergeZones(zones, [w, s_, e, n]) {
  if (zones.length < 2) return zones;
  const lon0 = (w + e) / 2, lat0 = (s_ + n) / 2, kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110574;
  const to = ([x, y]) => [(x - lon0) * kx, (y - lat0) * ky], back = ([x, y]) => [x / kx + lon0, y / ky + lat0];
  // Esri rings: each clockwise ring starts a new polygon, counter-clockwise rings are its holes.
  const cw = R => { let t = 0; for (let i = 0, k = R.length - 1; i < R.length; k = i++) t += (R[i][0] - R[k][0]) * (R[i][1] + R[k][1]); return t > 0; };
  const by = new Map();
  for (const z of zones) {
    const list = by.get(z.zone) || by.set(z.zone, { z, polys: [] }).get(z.zone);
    let cur = null;
    for (const R of z.rings) { if (cw(R) || !cur) { cur = [R.map(to)]; list.polys.push(cur); } else cur.push(R.map(to)); }
  }
  try {
    const { unionPolygons } = await import('./bool.js' + new URL(import.meta.url).search);
    const out = [];
    for (const { z, polys } of by.values()) {
      for (const piece of await unionPolygons(polys, 0.3)) out.push({ rings: piece.map(R => R.map(back)), zone: z.zone, name: z.name, ord: '', old: '' });
    }
    return out;
  } catch (err) { console.warn('zoning districts not merged:', err); return zones; }
}

// ---------- Utilities (water, sanitary sewer, storm) where a city or county publishes them as a map service ----------
// kind: water | sewer | storm.  geom: line | point.  These are the utility's own schematic records: positions are
// approximate and nothing here replaces a locate (Arkansas 811) or the utility's as-builts.
const PAGIS_WW = 'https://www.pagis.org/arcgis/rest/services/MAPS/Water_Wastewater/MapServer';
const FAY = 'https://maps.fayetteville-ar.gov/server/rest/services';
export const UTILITY_SOURCES = [
  {
    key: 'pagis', area: 'Pulaski County', extent: [-92.905, 34.466, -91.985, 35.027],
    credit: 'PAgis (Pulaski Area GIS) Water / Wastewater map: Central Arkansas Water mains and hydrants, sanitary sewer lines and manholes.',
    layers: [
      { url: `${PAGIS_WW}/15`, kind: 'water', geom: 'line', what: 'Water main' },
      { url: `${PAGIS_WW}/16`, kind: 'water', geom: 'line', what: 'Raw water line' },
      { url: `${PAGIS_WW}/10`, kind: 'water', geom: 'point', what: 'Hydrant' },
      { url: `${PAGIS_WW}/8`, kind: 'sewer', geom: 'line', what: 'Sewer line' },
      { url: `${PAGIS_WW}/7`, kind: 'sewer', geom: 'point', what: 'Sewer manhole' },
    ],
  },
  {
    key: 'fayetteville', area: 'Fayetteville', extent: [-94.31, 35.95, -94.02, 36.17],
    credit: 'City of Fayetteville, AR — Water, Sewer and Stormwater utility map services.',
    layers: [
      { url: `${FAY}/Water_Utilities/MapServer/14`, kind: 'water', geom: 'line', what: 'Water main' },
      { url: `${FAY}/Water_Utilities/MapServer/2`, kind: 'water', geom: 'point', what: 'Hydrant' },
      { url: `${FAY}/Sewer_Utilities/MapServer/8`, kind: 'sewer', geom: 'line', what: 'Sewer gravity main' },
      { url: `${FAY}/Sewer_Utilities/MapServer/7`, kind: 'sewer', geom: 'line', what: 'Sewer force main' },
      { url: `${FAY}/Sewer_Utilities/MapServer/2`, kind: 'sewer', geom: 'point', what: 'Sewer structure' },
      { url: `${FAY}/Stormwater_Utilities/MapServer/4`, kind: 'storm', geom: 'line', what: 'Storm pipe' },
      { url: `${FAY}/Stormwater_Utilities/MapServer/3`, kind: 'storm', geom: 'line', what: 'Storm box culvert' },
      { url: `${FAY}/Stormwater_Utilities/MapServer/0`, kind: 'storm', geom: 'point', what: 'Storm structure' },
    ],
  },
  {
    key: 'conway', area: 'Conway', extent: [-92.604, 34.973, -92.293, 35.177],
    credit: 'City of Conway / Conway Corp — sewer manholes map service.',
    layers: [{ url: 'https://data.conwayarkansas.gov/arcgis/rest/services/conwaycorp/sewermanholes/MapServer/1', kind: 'sewer', geom: 'point', what: 'Sewer manhole' }],
  },
];
export const utilitySourceFor = ([w, s_, e, n]) => UTILITY_SOURCES.find(u => w < u.extent[2] && e > u.extent[0] && s_ < u.extent[3] && n > u.extent[1]) || null;
/** Utilities touching the box, or null where no source covers it. → { src, items: [{ kind, geom, what, paths | pt, size, material, year, depth }], failed: [what] } */
export async function fetchUtilities(bbox) {
  const src = utilitySourceFor(bbox);
  if (!src) return null;
  const res = await Promise.allSettled(src.layers.map(l => arcgisQueryAll(l.url, bbox, '*', 1000, { tries: 2, waitMs: 40000 })));
  const items = [], failed = [];
  res.forEach((r, i) => {
    const L = src.layers[i];
    if (r.status === 'rejected') { failed.push(L.what); return; }
    for (const f of r.value) {
      const a = f.attributes || {}, g = f.geometry; if (!g) continue;
      const size = num(pick(a, /^(diameter|pipdia|pipe_?dia\w*|diam\w*|pipe_?size|main_?size|size|width)$/i));
      const yr = pick(a, /^(main_year|install_?year|year_?installed|yearbuilt)$/i), inst = num(pick(a, /^(instdate|install_?date|installdate|date_?installed)$/i));
      const it = {
        kind: L.kind, geom: L.geom, what: L.what,
        size: size > 0 && size < 400 ? size : null,
        material: str(pick(a, /^(material|pipetype|pipe_?mat\w*|pipe_?type|mainmaterial)$/i)),
        year: /^\d{4}$/.test(str(yr)) ? Number(yr) : inst > 1e11 ? new Date(inst).getUTCFullYear() : null,
        depth: num(pick(a, /^(upsdpth|depth|rim_?to_?invert)$/i)),
        id: str(pick(a, /^(facilityid|facility_id|mh_?id|manhole_?id|hydrant_?id|ups_mh|assetid|asset_id)$/i)),
        priv: /^y/i.test(str(pick(a, /^private$/i))),
      };
      if (L.geom === 'line' && g.paths?.length) items.push({ ...it, paths: g.paths });
      else if (L.geom === 'point' && Number.isFinite(g.x)) items.push({ ...it, pt: [g.x, g.y] });
    }
  });
  if (failed.length === src.layers.length) throw new Error(`${src.area} utility map service unavailable`);
  return { src, items, failed };
}

// ---------- FEMA National Flood Hazard Layer ----------
const NFHL = 'https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer';

/** Flood hazard zones (layer 28) and base flood elevation lines (layer 16). */
export async function fetchFlood(bbox) {
  let zones, bfes;
  try {
    [zones, bfes] = await Promise.all([
      arcgisQueryAll(`${NFHL}/28`, bbox, 'FLD_ZONE,ZONE_SUBTY,SFHA_TF,STATIC_BFE,LEN_UNIT,V_DATUM,DFIRM_ID', 1000, { tries: 2, waitMs: 60000 }),
      arcgisQueryAll(`${NFHL}/16`, bbox, 'ELEV,LEN_UNIT,V_DATUM,DFIRM_ID', 1000, { tries: 2, waitMs: 60000 }),
    ]);
  } catch (err) {
    throw new Error(`FEMA flood map service unavailable: ${err.message === 'Failed to fetch' ? 'no response' : err.message}`);
  }
  return {
    zones: zones.filter(f => f.geometry?.rings?.length).map(f => {
      const a = f.attributes;
      return {
        rings: f.geometry.rings, zone: a.FLD_ZONE || '', subtype: a.ZONE_SUBTY || '', sfha: a.SFHA_TF === 'T',
        bfe: a.STATIC_BFE > -9000 ? a.STATIC_BFE : null, unit: a.LEN_UNIT || '', datum: a.V_DATUM || '', dfirm: a.DFIRM_ID || '',
      };
    }),
    bfes: bfes.filter(f => f.geometry?.paths?.length).map(f => ({
      paths: f.geometry.paths, elev: f.attributes.ELEV, unit: f.attributes.LEN_UNIT || 'Feet', datum: f.attributes.V_DATUM || '',
    })),
  };
}

export function floodLabel(z) {
  let s = `ZONE ${z.zone}`;
  if (/floodway/i.test(z.subtype)) s += ' FLOODWAY';
  else if (/0\.2/.test(z.subtype)) s = 'SHADED X (0.2% ANNUAL CHANCE)';
  if (z.bfe !== null) s += ` (EL ${z.bfe})`;
  return s;
}

// ---------- polygon helpers ----------

/** Sutherland–Hodgman clip of a ring to an axis-aligned box. */
export function clipRing(ring, { xmin, ymin, xmax, ymax }) {
  let pts = ring;
  const edges = [
    [p => p[0] >= xmin, (a, b) => { const t = (xmin - a[0]) / (b[0] - a[0]); return [xmin, a[1] + t * (b[1] - a[1])]; }],
    [p => p[0] <= xmax, (a, b) => { const t = (xmax - a[0]) / (b[0] - a[0]); return [xmax, a[1] + t * (b[1] - a[1])]; }],
    [p => p[1] >= ymin, (a, b) => { const t = (ymin - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), ymin]; }],
    [p => p[1] <= ymax, (a, b) => { const t = (ymax - a[1]) / (b[1] - a[1]); return [a[0] + t * (b[0] - a[0]), ymax]; }],
  ];
  for (const [inside, cut] of edges) {
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      const cur = pts[i], prev = pts[(i + pts.length - 1) % pts.length];
      const ci = inside(cur), pi = inside(prev);
      if (ci) { if (!pi) out.push(cut(prev, cur)); out.push(cur); } else if (pi) out.push(cut(prev, cur));
    }
    pts = out;
    if (!pts.length) break;
  }
  return pts;
}

export function pointInRing([x, y], ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function ringArea2(r) {
  let a = 0;
  for (let i = 0; i < r.length; i++) { const [x0, y0] = r[i], [x1, y1] = r[(i + 1) % r.length]; a += x0 * y1 - x1 * y0; }
  return a / 2;
}

/** A label point inside the part of a polygon that falls within the box (or null). */
export function labelPoint(rings, box) {
  let best = null;
  for (const r of rings) {
    const c = clipRing(r, box);
    if (c.length < 3) continue;
    const A = Math.abs(ringArea2(c));
    if (!best || A > best.A) best = { c, A };
  }
  if (!best || best.A <= 0) return null;
  const { c } = best;
  let cx = 0, cy = 0, a = 0;
  for (let i = 0; i < c.length; i++) {
    const [x0, y0] = c[i], [x1, y1] = c[(i + 1) % c.length];
    const k = x0 * y1 - x1 * y0;
    a += k; cx += (x0 + x1) * k; cy += (y0 + y1) * k;
  }
  let p = [cx / (3 * a), cy / (3 * a)];
  const inAll = q => { let n = 0; for (const r of rings) if (pointInRing(q, r)) n++; return n % 2 === 1; };
  if (!inAll(p)) {
    // Scan a few horizontal lines through the clipped piece for an interior point.
    const ys = c.map(q => q[1]); const y0 = Math.min(...ys), y1 = Math.max(...ys);
    const xs = c.map(q => q[0]); const x0 = Math.min(...xs), x1 = Math.max(...xs);
    p = null;
    for (let k = 1; k < 10 && !p; k++) for (let m = 1; m < 20 && !p; m++) {
      const q = [x0 + (x1 - x0) * m / 20, y0 + (y1 - y0) * k / 10];
      if (inAll(q) && pointInRing(q, c)) p = q;
    }
  }
  return p ? { x: p[0], y: p[1], area: best.A } : null;
}

/**
 * Project parcels and flood data into the zone; boundary lines are clipped to the site and draped.
 * Returns { parcels: [{lines, label, rings}], floodZones: [{lines, rings, label, zone, sfha, floodway}], bfes: [{lines, elev}] }.
 */
export function prepareOverlays({ parcels = [], flood = null, zoning = null, utilities = null }, { fwd, box, zAt, nativePerM, bfeToOut }) {
  const step = 1.5 * nativePerM;
  const drape = pts => pts.map(([x, y]) => [x, y, zAt(x, y)]).filter(q => Number.isFinite(q[2]));
  const outline = rings => rings.flatMap(r => clipPolyline(densify([...r, r[0]], step), box).map(drape)).filter(l => l.length > 1);
  const proj = rings => rings.map(r => openRing(r.map(c => fwd(c)))).filter(r => r.length > 2);
  const outP = [];
  for (const p of parcels) {
    const rings = proj(p.rings);
    const lines = outline(rings);
    if (!lines.length && !rings.some(r => r.some(([x, y]) => x >= box.xmin && x <= box.xmax && y >= box.ymin && y <= box.ymax))) continue;
    const lp = labelPoint(rings, box);
    // Acres from the shape when the layer has no acreage (whole parcel, not just the part on the site).
    let acres = p.acres;
    if (acres == null && rings.length) {
      const area = R => { let t = 0; for (let i = 0, k = R.length - 1; i < R.length; k = i++) t += (R[k][0] + R[i][0]) * (R[k][1] - R[i][1]); return Math.abs(t) / 2; };
      const sorted = rings.map(area).sort((u, w) => w - u);
      acres = Math.max(0, sorted[0] - sorted.slice(1).reduce((u, w) => u + w, 0)) / (nativePerM * nativePerM) / 4046.8564;
    }
    outP.push({ rings, lines, id: p.id, owner: p.owner, acres, info: p.info || null, label: lp && { ...lp, z: zAt(lp.x, lp.y) } });
  }
  const outZ = [], outBfe = [];
  if (flood) {
    for (const z of flood.zones) {
      const rings = proj(z.rings);
      const lp = labelPoint(rings, box);
      if (!lp) continue; // zone does not reach into the site
      outZ.push({ rings, lines: outline(rings), zone: z.zone, sfha: z.sfha, floodway: /floodway/i.test(z.subtype), shadedX: /0\.2/.test(z.subtype),
        text: floodLabel(z), bfe: z.bfe ?? null, bfeUnit: z.unit || '', datum: z.datum || '', subtype: z.subtype || '', dfirm: z.dfirm, label: { ...lp, z: zAt(lp.x, lp.y) } });
    }
    for (const b of flood.bfes) {
      for (const path of b.paths) {
        for (const piece of clipPolyline(path.map(c => fwd(c)), box)) {
          const elevOut = bfeToOut(b.elev, b.unit);
          // BFE lines are drawn AT the base flood elevation, not on the ground.
          outBfe.push({ line: densify(piece, step).map(([x, y]) => [x, y, elevOut]), elev: b.elev, elevOut, unit: b.unit, datum: b.datum });
        }
      }
    }
  }
  // Zoning districts: outline draped on the ground, the part inside the site for colour fills, a label point.
  const outZon = [];
  for (const z of zoning?.zones || []) {
    const rings = proj(z.rings);
    const lp = labelPoint(rings, box);
    if (!lp) continue;
    const fill = rings.map(r => clipRing(r, box)).filter(r => r.length > 2);
    outZon.push({ rings, fill, lines: outline(rings), zone: z.zone, overlay: !!z.overlay, name: z.name || '', ord: z.ord, old: z.old, color: zoneColor(zoning.src, z.zone), label: { ...lp, z: zAt(lp.x, lp.y) } });
  }
  // Utilities: lines clipped to the site and draped on the ground (the records carry no usable depth), points inside it.
  const outU = [];
  for (const u of utilities?.items || []) {
    const info = { kind: u.kind, geom: u.geom, what: u.what, size: u.size, material: u.material, year: u.year, depth: u.depth, id: u.id, priv: u.priv };
    if (u.geom === 'line') {
      const lines = u.paths.flatMap(pth => clipPolyline(densify(pth.map(c => fwd(c)), step), box).map(drape)).filter(l => l.length > 1);
      if (lines.length) outU.push({ ...info, lines });
    } else {
      const [x, y] = fwd(u.pt);
      if (x < box.xmin || x > box.xmax || y < box.ymin || y > box.ymax) continue;
      const z = zAt(x, y);
      if (Number.isFinite(z)) outU.push({ ...info, pt: [x, y, z] });
    }
  }
  return { parcels: outP, floodZones: outZ, bfes: outBfe, zoning: outZon, utilities: outU };
}

/**
 * Hatch lines for a polygon (even-odd fill rule), at angleDeg, `spacing` apart, clipped to the box.
 * Returns 2D segments [[x0,y0],[x1,y1]].
 */
export function hatchPolygon(rings, angleDeg, spacing, box) {
  const a = angleDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const rot = ([x, y]) => [x * c + y * s, -x * s + y * c];      // into hatch space (lines are horizontal)
  const unrot = ([u, v]) => [u * c - v * s, u * s + v * c];
  const rr = rings.map(r => r.map(rot));
  let vmin = Infinity, vmax = -Infinity;
  for (const r of rr) for (const [, v] of r) { if (v < vmin) vmin = v; if (v > vmax) vmax = v; }
  const out = [];
  for (let v = Math.ceil(vmin / spacing) * spacing; v <= vmax; v += spacing) {
    const xs = [];
    for (const r of rr) {
      for (let i = 0; i < r.length; i++) {
        const [u0, v0] = r[i], [u1, v1] = r[(i + 1) % r.length];
        if ((v0 > v) !== (v1 > v)) xs.push(u0 + (v - v0) * (u1 - u0) / (v1 - v0));
      }
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (const piece of clipPolyline([unrot([xs[k], v]), unrot([xs[k + 1], v])], box)) out.push(piece);
    }
  }
  return out;
}

// ---------- Additional building footprint sources ----------
/** Footprint sources shown as separate toggles. `key` is both the visibility key and the context property. */
export const BUILDING_SOURCES = [
  { key: 'bldgBest', label: 'Buildings · Combined', short: 'Combined footprints (OpenStreetMap, then Microsoft; FEMA/ORNL only where neither has any)', color: '#f5f5f4', tag: 'BEST' },
  { key: 'buildings', label: 'Buildings · FEMA/ORNL', short: 'FEMA/ORNL USA Structures', color: '#4fd1ff', tag: 'FEMA' },
  { key: 'bldgMs', label: 'Buildings · Microsoft', short: 'Microsoft Building Footprints', color: '#a3e635', tag: 'MSFT' },
  { key: 'bldgOsm', label: 'Buildings · OpenStreetMap', short: 'OpenStreetMap buildings', color: '#c084fc', tag: 'OSM' },
];

const MS_BFP = 'https://services.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/MSBFP2/FeatureServer/0';
const ESRI_OSM_BLDG = 'https://services6.arcgis.com/Do88DoK2xjTUCXd1/arcgis/rest/services/OSM_NA_Buildings/FeatureServer/0';

/**
 * Microsoft footprints with height estimates, from this site's hosted tiles (Global ML Building Footprints, built
 * weekly for the states in context-states.txt). Null when the site isn't inside a hosted state.
 */
async function fetchBuildingsMsLocal([w, s, e, n]) {
  if (typeof DecompressionStream === 'undefined') return null;
  const idx = await hostedContextIndex();
  const hit = (idx?.states || []).filter(st => st.n?.m && !(e < st.ext[0] || w > st.ext[2] || n < st.ext[1] || s > st.ext[3]));
  if (!hit.length) return null;
  const T = idx.tile, seen = new Set(), out = [];
  const jobs = [];
  for (const st of hit) for (let tx = Math.floor(w / T); tx <= Math.floor(e / T); tx++) for (let ty = Math.floor(s / T); ty <= Math.floor(n / T); ty++) {
    jobs.push(gunzipJson(`${CTX_DIR}/${st.id}/m/${tx}_${ty}.bin`).catch(() => ({ b: [] })));
  }
  for (const t of await Promise.all(jobs)) {
    for (const [hd, ring] of t.b || []) {
      const key = ring.slice(0, 4).join(',') + ':' + ring.length;
      if (seen.has(key)) continue;
      seen.add(key);
      const pts = dec(ring, idx.scale);
      if (!pts.some(([x, y]) => x >= w && x <= e && y >= s && y <= n)) continue;
      const known = hd > 0;
      out.push({ rings: [[...pts, pts[0]]], heightM: known ? hd / 10 : DEFAULT_HEIGHT_M, heightKnown: known, use: '', address: '', imageDate: '', source: 'Microsoft' });
    }
  }
  out.dataDate = hit.map(h => h.ms).filter(Boolean).join(', ');
  return out;
}

/** Microsoft Building Footprints: hosted tiles with height estimates when available, else Esri-hosted (no heights). */
export async function fetchBuildingsMs(bbox) {
  const local = await fetchBuildingsMsLocal(bbox).catch(() => null);
  if (local) return local;
  let feats;
  try { feats = await arcgisQueryAll(MS_BFP, bbox, 'OBJECTID', 2000); } catch (err) {
    throw new Error(`Microsoft footprints unavailable: ${err.message === 'Failed to fetch' ? 'no response' : err.message}`);
  }
  return feats.filter(f => f.geometry?.rings?.length).map(f => ({
    rings: f.geometry.rings, heightM: DEFAULT_HEIGHT_M, heightKnown: false, use: '', address: '', imageDate: '', source: 'Microsoft',
  }));
}

function parseHeightM(v) {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v).trim();
  const ft = s.match(/^([\d.]+)\s*(ft|')/i);
  if (ft) return parseFloat(ft[1]) * 0.3048;
  const m = parseFloat(s);
  return Number.isFinite(m) && m > 0 ? m : null;
}

/** OpenStreetMap buildings (Esri-hosted OSM North America). Height from height=*, else building:levels × 3.2 m. */
export async function fetchBuildingsOsm(bbox) {
  let feats;
  try { feats = await arcgisQueryAll(ESRI_OSM_BLDG, bbox, 'building,height,building_levels,name,osm_timestamp', 2000); } catch (err) {
    throw new Error(`OpenStreetMap buildings unavailable: ${err.message === 'Failed to fetch' ? 'no response' : err.message}`);
  }
  return feats.filter(f => f.geometry?.rings?.length && f.attributes.building).map(f => {
    const a = f.attributes;
    let h = parseHeightM(a.height);
    if (h === null && parseFloat(a.building_levels) > 0) h = parseFloat(a.building_levels) * 3.2;
    return {
      rings: f.geometry.rings, heightM: h ?? DEFAULT_HEIGHT_M, heightKnown: h !== null, use: a.building !== 'yes' ? a.building : '',
      address: a.name || '', imageDate: a.osm_timestamp ? String(a.osm_timestamp).slice(0, 10) : '', source: 'OpenStreetMap',
    };
  });
}

// ---------- ArDOT road inventory: recorded lanes / widths (Arkansas only) ----------
const ARDOT_LIVE = 'https://gis.ardot.gov/referenced/rest/services/SIR_TIS/Road_Inventory_OnSystem/FeatureServer/0';
const ARDOT_2019 = 'https://services3.arcgis.com/aHoBXMRQeEIJbBUA/arcgis/rest/services/ROAD_INVENTORY_ARDOT/FeatureServer/0';

/**
 * Road segments with a recorded roadway width (feet). Live ArDOT data covers the state highway system;
 * the 2019 full-inventory copy (republished by ADEM) adds city/county streets where a width was recorded.
 * Returns [{paths, label, route, state, lanes, laneW, roadwayW, surfaceW, shL, shR, medianW, source}]
 */
export async function fetchArdotWidths(bbox) {
  const live = await arcgisQueryAll(ARDOT_LIVE, bbox,
    'AH_Route,GovernmentCode,Travel_Lanes,LaneWidth,RoadwayWidth,SurfaceWidth,RightShoulderWidth,LeftShoulderWidth,MedianWidth', 1000)
    .catch(() => null);
  const old = await arcgisQueryAll(ARDOT_2019, bbox,
    'AH_Route,Government,Travel_Lan,LaneWidth,RoadwayWid,SurfaceWid,RightSho00,LeftShou00,MedianWidt', 1000)
    .catch(() => null);
  if (live === null && old === null) throw new Error('ArDOT road inventory unavailable: no response');
  const out = [];
  const label = (route, state) => (state ? `HWY ${route}` : String(route || '').replace(/(AVE|ST|RD|DR|LN|BLVD|HWY|CIR|CT|PL|PKWY|WAY)$/, ' $1').trim());
  for (const f of live || []) {
    const a = f.attributes;
    if (!(a.RoadwayWidth > 0) || !f.geometry?.paths) continue;
    out.push({ paths: f.geometry.paths, route: a.AH_Route, state: a.GovernmentCode === 1, label: label(a.AH_Route, a.GovernmentCode === 1),
      lanes: a.Travel_Lanes, laneW: a.LaneWidth, roadwayW: a.RoadwayWidth, surfaceW: a.SurfaceWidth,
      shL: a.LeftShoulderWidth, shR: a.RightShoulderWidth, medianW: a.MedianWidth, source: 'ArDOT Road Inventory (live)' });
  }
  const haveLiveState = (live || []).length > 0;
  for (const f of old || []) {
    const a = f.attributes;
    if (!(a.RoadwayWid > 0) || !f.geometry?.paths) continue;
    if (haveLiveState && a.Government === 1) continue; // state highways: prefer the live record
    out.push({ paths: f.geometry.paths, route: a.AH_Route, state: a.Government === 1, label: label(a.AH_Route, a.Government === 1),
      lanes: a.Travel_Lan, laneW: a.LaneWidth, roadwayW: a.RoadwayWid, surfaceW: a.SurfaceWid,
      shL: a.LeftShou00, shR: a.RightSho00, medianW: a.MedianWidt, source: 'ArDOT Road Inventory 2019 (ADEM copy)' });
  }
  return out;
}

export function widthText(r) {
  const parts = [r.label];
  if (r.lanes) parts.push(`${r.lanes} LANES${r.laneW ? ` @ ${r.laneW}'` : ''}`);
  parts.push(`${r.roadwayW}' ROADWAY`);
  if (r.surfaceW > r.roadwayW) parts.push(`${r.surfaceW}' PAVED`);
  if (r.shL || r.shR) parts.push(r.shL === r.shR ? `${r.shL}' SHLDRS` : `${r.shL}'/${r.shR}' SHLDRS`);
  if (r.medianW > 0) parts.push(`${r.medianW}' MEDIAN`);
  return parts.join(' · ');
}

/** Project, clip, drape ArDOT segments; edges offset by half the recorded widths (feet -> native via ftToNative). */
export function prepareWidths(records, { fwd, box, zAt, nativePerM, ftToNative }) {
  const step = 1.5 * nativePerM;
  const drape = pts => pts.map(([x, y]) => [x, y, zAt(x, y)]).filter(q => Number.isFinite(q[2]));
  const out = [];
  for (const r of records) {
    for (const path of r.paths) {
      for (const piece of clipPolyline(path.map(c => fwd(c)), box)) {
        const center = densify(piece, step);
        if (center.length < 2) continue;
        const edge = w => [w / 2, -w / 2].flatMap(d => clipPolyline(offsetPolyline(center, d * ftToNative), box).map(drape)).filter(l => l.length > 1);
        out.push({ ...r, paths: undefined, center: drape(center), text: widthText(r),
          roadEdges: edge(r.roadwayW), surfaceEdges: r.surfaceW > r.roadwayW ? edge(r.surfaceW) : [] });
      }
    }
  }
  return out;
}

// ---------- OpenStreetMap areas: parking lots, street surface areas, sidewalks (via Overpass) ----------
const OVERPASS_GET = ['https://overpass.kumi.systems/api/interpreter', 'https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];

// Compact OSM tiles built weekly by the site's GitHub Action (tools/build_data.py), served next to the app.
const CTX_DIR = 'c9';
let ctxIndex; // promise of the hosted-data index

async function gunzipJson(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const stream = r.body.pipeThrough(new DecompressionStream('gzip'));
  return JSON.parse(await new Response(stream).text());
}

function dec(arr, scale) {
  const out = [];
  let x = 0, y = 0;
  for (let i = 0; i < arr.length; i += 2) { x += arr[i]; y += arr[i + 1]; out.push([x / scale, y / scale]); }
  return out;
}

/** Forget the cached index so the next read fetches the freshly published one. */
export function ctxIndexReset() { ctxIndex = undefined; }

/** Index of hosted states ({states:[{id, ext, src, built, n, mb}], tile, scale}) or null. */
export function hostedContextIndex() {
  ctxIndex ??= gunzipJson(`${CTX_DIR}/i.bin`).catch(() => null);
  return ctxIndex;
}

/** Site-hosted tiles; returns null when unavailable or the site isn't inside a hosted state's data. */
async function fetchOsmAreasLocal([w, s, e, n]) {
  if (typeof DecompressionStream === 'undefined') return null;
  const idx = await hostedContextIndex();
  if (!idx?.states?.length) return null;
  const hit = idx.states.filter(st => !(e < st.ext[0] || w > st.ext[2] || n < st.ext[1] || s > st.ext[3]));
  if (!hit.length) return null; // no hosted state here: use Overpass
  const T = idx.tile, out = { parking: [], streetAreas: [], sidewalks: [], source: 'site', dataDate: hit.map(h => h.src).join(', '), states: hit.map(h => h.id) };
  const seen = new Set();
  const jobs = [];
  for (const st of hit) {
    for (let tx = Math.floor(w / T); tx <= Math.floor(e / T); tx++) {
      for (let ty = Math.floor(s / T); ty <= Math.floor(n / T); ty++) {
        jobs.push(gunzipJson(`${CTX_DIR}/${st.id}/${tx}_${ty}.bin`).catch(() => ({ p: [], s: [], w: [] })));
      }
    }
  }
  for (const t of await Promise.all(jobs)) {
    for (const [id, type, rings] of t.p || []) if (!seen.has('p' + id)) { seen.add('p' + id); out.parking.push({ rings: rings.map(r => dec(r, idx.scale)), type }); }
    for (const [id, kind, rings] of t.s || []) if (!seen.has('s' + id)) { seen.add('s' + id); out.streetAreas.push({ rings: rings.map(r => dec(r, idx.scale)), kind }); }
    for (const [id, line] of t.w || []) if (!seen.has('w' + id)) { seen.add('w' + id); out.sidewalks.push({ coords: dec(line, idx.scale) }); }
  }
  return out;
}

/** Returns { parking:[{rings,type}], streetAreas:[{rings,kind}], sidewalks:[{coords}], source, dataDate } in lon/lat. */
export async function fetchOsmAreas(bbox) {
  const local = await fetchOsmAreasLocal(bbox).catch(() => null);
  if (local) return local;
  return fetchOsmAreasOverpass(bbox);
}

async function fetchOsmAreasOverpass([w, s, e, n]) {
  const bb = `${s},${w},${n},${e}`;
  const q = `[out:json][timeout:25];(way["amenity"="parking"](${bb});way["area:highway"](${bb});way["highway"]["area"="yes"](${bb});way["footway"="sidewalk"](${bb}););out tags geom;`;
  const ac = new AbortController();
  let j;
  try {
    j = await Promise.any(OVERPASS_GET.map(async url => {
      const r = await fetch(`${url}?data=${encodeURIComponent(q)}`, { signal: AbortSignal.any ? AbortSignal.any([ac.signal, AbortSignal.timeout(25000)]) : ac.signal });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }));
  } catch {
    throw new Error('OpenStreetMap parking / sidewalk data unavailable (Overpass servers busy) — generate again to retry.');
  } finally { ac.abort(); }
  const out = { parking: [], streetAreas: [], sidewalks: [], source: 'overpass', dataDate: 'live' };
  for (const el of j.elements || []) {
    if (el.type !== 'way' || !el.geometry?.length) continue;
    const coords = el.geometry.map(g => [g.lon, g.lat]);
    const t = el.tags || {};
    if (t.amenity === 'parking') out.parking.push({ rings: [coords], type: t.parking || '' });
    else if (t['area:highway'] || (t.highway && t.area === 'yes')) out.streetAreas.push({ rings: [coords], kind: t['area:highway'] || t.highway });
    else if (t.footway === 'sidewalk') out.sidewalks.push({ coords });
  }
  return out;
}

/** Project / clip / drape OSM areas. Rings are kept whole (native) for fills; outlines are clipped and draped. */
export function prepareOsmAreas(data, { fwd, box, zAt, nativePerM }) {
  const step = 1.5 * nativePerM;
  const drape = pts => pts.map(([x, y]) => [x, y, zAt(x, y)]).filter(q => Number.isFinite(q[2]));
  const inBox = ([x, y]) => x >= box.xmin && x <= box.xmax && y >= box.ymin && y <= box.ymax;
  const area = list => list.map(a => {
    const rings = a.rings.map(r => openRing(r.map(c => fwd(c)))).filter(r => r.length > 2);
    const lines = rings.flatMap(r => clipPolyline(densify([...r, r[0]], step), box).map(drape)).filter(l => l.length > 1);
    return { ...a, rings, lines };
  }).filter(a => a.lines.length || a.rings.some(r => r.some(inBox)));
  return {
    parking: area(data?.parking || []),
    streetAreas: area(data?.streetAreas || []),
    sidewalks: (data?.sidewalks || []).flatMap(sw => clipPolyline(sw.coords.map(c => fwd(c)), box).map(p => ({ line: drape(densify(p, step)) }))).filter(sw => sw.line.length > 1),
  };
}
