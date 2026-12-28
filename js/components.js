// What each sketched item is built from, and how much of each (quantities only).
// Unit costs are never built in: every cost comes from the user's own table (typed or imported as CSV).
//
// A measure object m for one item: { sf: area (sf), lf: perimeter or length (lf), ea: 1, stalls, acc, gfa }.
// Each component: { id, label, unit: 'SF' | 'LF' | 'EA' | 'CY', qty: m => number, on: default checked }.

const C = (id, label, unit, qty, on = true) => ({ id, label, unit, qty, on });

export const CATALOG = {
  home: [
    C('unit', 'Home (each)', 'EA', m => 1),
    C('slab', 'Slab / foundation', 'SF', m => m.sf),
    C('pad', 'Building pad', 'SF', m => m.pad || 0),
    C('rwall', 'Retaining wall at pad edge (face)', 'SF', m => m.rwSf || 0),
    C('rwlf', 'Retaining wall at pad edge', 'LF', m => m.rwLf || 0),
    C('porch', 'Porch / stoop', 'EA', m => 1, false),
    C('water', 'Water service + meter', 'EA', m => 1),
    C('sewer', 'Sewer service', 'EA', m => 1),
    C('power', 'Electric service', 'EA', m => 1),
    C('wsvc', 'Water service line', 'LF', m => m.svcW || 0),
    C('ssvc', 'Sewer service line', 'LF', m => m.svcS || 0),
    C('sco', 'Sewer cleanout (on a drawn service)', 'EA', m => (m.svcS > 0 ? 1 : 0)),
    C('esvc', 'Electric service line', 'LF', m => m.svcE || 0),
    C('gsvc', 'Gas service line', 'LF', m => m.svcG || 0),
    C('tsvc', 'Telecom service line', 'LF', m => m.svcT || 0),
    C('walkup', 'Walk to door', 'EA', m => 1, false),
    C('drive', 'Driveway (curb to house, along a road)', 'LF', m => m.drv || 0, false),
    C('curbcut', 'Curb cut (along a road)', 'EA', m => (m.drv ? 1 : 0), false),
    C('dwsf', 'Driveway paving', 'SF', m => m.dwSf || 0),
    C('porchsf', 'Porch (from the type)', 'SF', m => m.porchSf || 0),
    C('decksf', 'Deck (from the type)', 'SF', m => m.deckSf || 0),
  ],
  mass: [
    C('gfa', 'Building floor area', 'SF', m => m.gfa),
    C('slab', 'Slab / foundation', 'SF', m => m.sf),
    C('pad', 'Building pad', 'SF', m => m.pad || 0),
    C('rwall', 'Retaining wall at pad edge (face)', 'SF', m => m.rwSf || 0),
    C('rwlf', 'Retaining wall at pad edge', 'LF', m => m.rwLf || 0),
  ],
  ...Object.fromEntries(['community', 'laundry', 'mail', 'dumpster', 'shed', 'pavilion'].map(id => [id, [
    C('each', 'Complete (each)', 'EA', () => 1),
    C('slab', 'Slab / foundation', 'SF', m => m.sf),
    C('pad', 'Building pad', 'SF', m => m.pad || 0),
    C('rwall', 'Retaining wall at pad edge (face)', 'SF', m => m.rwSf || 0),
    C('rwlf', 'Retaining wall at pad edge', 'LF', m => m.rwLf || 0),
    C('water', 'Water service', 'EA', () => 1, false),
    C('sewer', 'Sewer service', 'EA', () => 1, false),
    C('power', 'Electric service', 'EA', () => 1, false),
    C('wsvc', 'Water service line', 'LF', m => m.svcW || 0),
    C('ssvc', 'Sewer service line', 'LF', m => m.svcS || 0),
    C('esvc', 'Electric service line', 'LF', m => m.svcE || 0),
    C('gsvc', 'Gas service line', 'LF', m => m.svcG || 0),
    C('tsvc', 'Telecom service line', 'LF', m => m.svcT || 0),
  ]])),
  lot: [
    C('surface', 'Asphalt surface', 'SF', m => m.sf),
    C('base', 'Aggregate base', 'SF', m => m.sf),
    C('curb', 'Curb & gutter (perimeter)', 'LF', m => m.lf),
    C('stripe', 'Striping (per stall)', 'EA', m => m.stalls),
    C('stops', 'Wheel stops', 'EA', m => m.stalls, false),
    C('adasign', 'Accessible signs', 'EA', m => m.acc),
  ],
  drive: [
    C('surface', 'Asphalt surface', 'SF', m => m.sf),
    C('base', 'Aggregate base', 'SF', m => m.sf),
    C('curb', 'Curb & gutter', 'LF', m => m.cg ?? m.lf * 2),
    C('rollcurb', 'Rollover curb', 'LF', m => m.roll || 0),
    C('ribbon', 'Ribbon curb', 'LF', m => m.ribbon || 0),
    C('walk', 'Sidewalk along', 'SF', m => m.walkSf || 0),
    C('ramp', 'Curb ramps (walk crossings)', 'EA', m => m.ramps || 0),
    C('stripe', 'Centerline striping', 'LF', m => m.lf, false),
    C('stalls', 'Striping, parking along (per stall)', 'EA', m => m.stalls || 0),
    C('adasign', 'Accessible signs, parking along', 'EA', m => m.acc || 0),
    C('trees', 'Street trees', 'EA', m => m.trees || 0),
  ],
  walk: [
    C('surface', 'Concrete walk', 'SF', m => m.sf),
    C('base', 'Aggregate base', 'SF', m => m.sf, false),
    C('ramps', 'Curb ramps', 'EA', m => 2, false),
  ],
  asphaltpath: [C('surface', 'Asphalt path', 'SF', m => m.sf), C('base', 'Aggregate base', 'SF', m => m.sf, false), C('edge', 'Edging', 'LF', m => m.lf * 2, false)],
  paverpath: [C('surface', 'Paver path', 'SF', m => m.sf), C('base', 'Aggregate base / setting bed', 'SF', m => m.sf), C('edge', 'Edge restraint', 'LF', m => m.lf * 2)],
  gravelpath: [C('surface', 'Gravel path', 'SF', m => m.sf), C('fabric', 'Filter fabric', 'SF', m => m.sf, false), C('edge', 'Edging', 'LF', m => m.lf * 2, false)],
  mulchpath: [C('surface', 'Mulch path', 'SF', m => m.sf), C('fabric', 'Filter fabric', 'SF', m => m.sf, false), C('edge', 'Edging', 'LF', m => m.lf * 2, false)],
  boardwalk: [C('surface', 'Boardwalk', 'SF', m => m.sf), C('rail', 'Railing', 'LF', m => m.lf * 2, false)],
  mownpath: [C('surface', 'Mown path', 'SF', m => m.sf)],
  island: [
    C('curb', 'Curb', 'LF', m => m.lf),
    C('planting', 'Planting', 'SF', m => m.sf),
  ],
  plant: [
    C('fabric', 'Filter fabric', 'SF', m => m.sf),
    C('mix', 'Planting mix', 'CY', m => m.mixIn ? m.sf * m.mixIn / 12 / 27 : 0),
    C('mixsf', 'Planting mix (no depth set)', 'SF', m => m.mixIn ? 0 : m.sf),
    C('edging', 'Perimeter edging', 'LF', m => m.lf),
    C('mulch', 'Mulch', 'SF', m => m.sf),
    C('irrigation', 'Irrigation', 'SF', m => m.sf, false),
    C('plants', 'Plants', 'EA', m => m.plants || 0),
  ],
  lawn: [
    C('turf', 'Seed or sod', 'SF', m => m.sf),
    C('topsoil', 'Topsoil', 'SF', m => m.sf, false),
    C('irrigation', 'Irrigation', 'SF', m => m.sf, false),
  ],
  pavers: [
    C('pavers', 'Pavers', 'SF', m => m.sf),
    C('base', 'Aggregate base', 'SF', m => m.sf),
    C('edge', 'Edge restraint', 'LF', m => m.lf),
  ],
  play: [
    C('surface', 'Safety surfacing', 'SF', m => m.sf),
    C('equip', 'Play equipment', 'EA', m => 1),
    C('border', 'Border / curb', 'LF', m => m.lf),
  ],
  dogpark: [
    C('fence', 'Fence', 'LF', m => m.lf),
    C('gate', 'Gates', 'EA', m => 1),
    C('surface', 'Surface', 'SF', m => m.sf),
    C('station', 'Waste station', 'EA', m => 1, false),
  ],
  garden: [
    C('beds', 'Garden beds', 'SF', m => m.sf),
    C('fence', 'Fence', 'LF', m => m.lf, false),
    C('spigot', 'Water spigot', 'EA', m => 1, false),
  ],
  meadow: [
    C('seed', 'Meadow seed mix', 'SF', m => m.sf),
    C('blanket', 'Erosion control blanket', 'SF', m => m.sf, false),
    C('mowpath', 'Mown edge', 'LF', m => m.lf, false),
  ],
  woodland: [
    C('trees', 'Trees', 'EA', m => m.plants || 0),
    C('mulch', 'Mulch', 'SF', m => m.sf),
    C('seed', 'Native groundcover seed', 'SF', m => m.sf, false),
  ],
  gather: [
    C('paving', 'Paving', 'SF', m => m.sf),
    C('base', 'Aggregate base', 'SF', m => m.sf),
    C('seat', 'Seating', 'EA', m => 1),
    C('shade', 'Shade structure', 'EA', m => 1, false),
    C('light', 'Lighting', 'EA', m => 0, false),
  ],
  rain: [
    C('media', 'Bioretention soil media', 'CY', m => m.mixIn ? m.sf * m.mixIn / 12 / 27 : 0),
    C('mediasf', 'Bioretention soil media (no depth set)', 'SF', m => m.mixIn ? 0 : m.sf),
    C('fabric', 'Filter fabric', 'SF', m => m.sf, false),
    C('mulch', 'Mulch', 'SF', m => m.sf),
    C('plants', 'Plants', 'EA', m => m.plants || 0),
    C('overflow', 'Overflow structure', 'EA', () => 1),
    C('underdrain', 'Underdrain pipe', 'LF', () => 0, false),
  ],
  tree: [
    C('tree', 'Tree (each)', 'EA', m => 1),
  ],
  bound: [
    C('fence', 'Perimeter fence', 'LF', m => m.lf, false),
    C('gate', 'Entry gate', 'EA', () => 1, false),
    C('sign', 'Entry sign / monument', 'EA', () => 1, false),
    C('survey', 'Boundary survey', 'EA', () => 1, false),
  ],
  // From the site design (grading): earthwork as computed (grid-based, no shrink / swell), ponds, walls, swales.
  earth: [
    C('cut', 'Excavation (cut)', 'CY', m => m.cut),
    C('fill', 'Embankment (fill)', 'CY', m => m.fill),
    C('export', 'Haul off (cut beyond fill)', 'CY', m => Math.max(0, m.cut - m.fill), false),
    C('import', 'Import (fill beyond cut)', 'CY', m => Math.max(0, m.fill - m.cut), false),
  ],
  pond: [
    C('each', 'Detention pond (each)', 'EA', () => 1),
    C('outlet', 'Outlet structure', 'EA', () => 1),
    C('seed', 'Bottom seeding / stabilization', 'SF', m => m.sf),
    C('fence', 'Perimeter fence', 'LF', m => m.lf, false),
  ],
  dwall: [
    C('face', 'Retaining wall (face)', 'SF', m => m.face),
    C('lf', 'Retaining wall', 'LF', m => m.lf),
  ],
  swale: [C('lf', 'Swale', 'LF', m => m.lf)],
  water: [C('line', 'Water line', 'LF', m => m.lf)],
  sewer: [C('line', 'Sanitary sewer line', 'LF', m => m.lf)],
  storm: [C('line', 'Storm drain pipe', 'LF', m => m.lf)],
  power: [C('line', 'Electric (underground)', 'LF', m => m.lf)],
  gas: [C('line', 'Gas line', 'LF', m => m.lf)],
  telecom: [C('line', 'Telecom conduit', 'LF', m => m.lf)],
  hydrant: [C('each', 'Fire hydrant assembly', 'EA', m => 1)],
  valve: [C('each', 'Water valve', 'EA', m => 1)],
  meter: [C('each', 'Water meter', 'EA', m => 1)],
  manhole: [C('each', 'Sanitary manhole', 'EA', m => 1)],
  cleanout: [C('each', 'Cleanout', 'EA', m => 1)],
  inlet: [C('each', 'Storm inlet', 'EA', m => 1)],
  stormmh: [C('each', 'Storm manhole', 'EA', m => 1)],
  transformer: [C('each', 'Transformer pad', 'EA', m => 1)],
  light: [C('each', 'Site light pole', 'EA', m => 1)],
  headwall: [C('each', 'Headwall', 'EA', m => 1)],
};

export const KIND_LABEL = { meadow: 'Meadow', woodland: 'Woodland edge', gather: 'Gathering space', home: 'Homes', community: 'Community building', laundry: 'Laundry', mail: 'Mail kiosk', dumpster: 'Dumpster enclosure', shed: 'Maintenance shed', pavilion: 'Pavilion', mass: 'Buildings', lot: 'Parking lots', drive: 'Roads / drives', walk: 'Sidewalks', asphaltpath: 'Asphalt paths', paverpath: 'Paver paths', gravelpath: 'Gravel paths', mulchpath: 'Mulch paths', boardwalk: 'Boardwalks', mownpath: 'Mown paths', island: 'Islands', plant: 'Planting beds', lawn: 'Lawn', pavers: 'Patios / pavers', play: 'Playgrounds', dogpark: 'Dog parks', garden: 'Community gardens', tree: 'Trees', bound: 'Property', water: 'Water', sewer: 'Sanitary sewer', storm: 'Storm drain', power: 'Electric', gas: 'Gas', telecom: 'Telecom', hydrant: 'Water', valve: 'Water', meter: 'Water', manhole: 'Sanitary sewer', cleanout: 'Sanitary sewer', inlet: 'Storm drain', stormmh: 'Storm drain', transformer: 'Electric', light: 'Site lighting', headwall: 'Storm drain', rain: 'Rain gardens', earth: 'Earthwork', pond: 'Ponds', dwall: 'Walls (site design)', swale: 'Swales' };

/** Components of one item, with its on/off choices (o.comp overrides the defaults). */
/** Systems named on a home type (roof, HVAC, water heater…): one line per system, one each per home of the type, under 'sys:<type>'.
 *  Names only — service life and cost come from his cost table, like every other line. */
export function setSystems(types) {
  for (const k of Object.keys(CATALOG)) if (k.startsWith('sys:')) { delete CATALOG[k]; delete KIND_LABEL[k]; }
  for (const T of types || []) {
    const L = (T.sys || []).map(n => [n, String(n).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')]).filter(([, id]) => id);
    if (!L.length) continue;
    CATALOG[`sys:${T.id}`] = L.filter(([, id], i) => L.findIndex(x => x[1] === id) === i).map(([n, id]) => C(id, n, 'EA', () => 1));
    KIND_LABEL[`sys:${T.id}`] = `${T.name || `Type ${T.id}`} systems`;
  }
}
export function componentsOf(cat, o) {
  // A typed quantity (o.qtyOv) replaces the measured one; `auto` keeps the measured value for display.
  return (CATALOG[cat] || []).map(c => {
    const ov = o.qtyOv?.[c.id];
    return { ...c, auto: c.qty, typed: Number.isFinite(ov), qty: Number.isFinite(ov) ? () => ov : c.qty, checked: o.comp?.[c.id] ?? c.on };
  });
}

/** Totals by cost key `${cat}.${id}` over items [{ cat, o, m }]: { key → { cat, id, label, unit, qty } }. */
export function takeoff(items) {
  const out = new Map();
  for (const { cat, o, m, ph = 1 } of items) {
    for (const c of componentsOf(cat, o)) {
      if (!c.checked) continue;
      const q = Number(c.qty(m)) || 0;
      if (!q) continue;
      const key = `${cat}.${c.id}`;
      const row = out.get(key) || { key, cat, id: c.id, label: c.label, unit: c.unit, qty: 0, ph: {} };
      row.qty += q; row.ph[ph] = (row.ph[ph] || 0) + q;
      out.set(key, row);
    }
  }
  return [...out.values()];
}

/** Budget from a takeoff and the user's cost table { key → $/unit }. Lines without a cost are listed, not priced. */
export function budget(rows, costs = {}, contingencyPct = null) {
  let sub = 0, priced = 0;
  const lines = rows.map(r => {
    const u = costs[r.key];
    const has = Number.isFinite(u);
    const total = has ? r.qty * u : null;
    if (has) { sub += total; priced++; }
    return { ...r, unitCost: has ? u : null, total };
  });
  const cont = Number.isFinite(contingencyPct) ? sub * contingencyPct / 100 : 0;
  // By phase: each priced line split by the quantity in each phase; contingency at the same % of each phase.
  const byPh = {};
  for (const l of lines) for (const [p, q] of Object.entries(l.ph || {})) { const t = byPh[p] ||= { qty: 0, subtotal: 0 }; if (l.unitCost != null) t.subtotal += q * l.unitCost; }
  for (const t of Object.values(byPh)) { t.contingency = Number.isFinite(contingencyPct) ? t.subtotal * contingencyPct / 100 : 0; t.total = t.subtotal + t.contingency; delete t.qty; }
  return { lines, subtotal: sub, contingency: cont, total: sub + cont, priced, unpriced: lines.length - priced, byPh };
}

const csvCell = v => { const s = v == null ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** Takeoff + budget as CSV (key, item, quantity, unit, unit cost, total, source). */
export function budgetCsv(b, contingencyPct, lives = {}) {
  const rows = [['key', 'item', 'quantity', 'unit', 'unit_cost', 'total', 'cost_source', 'life_years']];
  for (const l of b.lines) rows.push([l.key, `${KIND_LABEL[l.cat] || l.cat} — ${l.label}`, Math.round(l.qty * 100) / 100, l.unit, l.unitCost ?? '', l.total != null ? Math.round(l.total * 100) / 100 : '', l.unitCost != null ? 'yours' : 'no source - enter yours', lives[l.key] ?? '']);
  rows.push(['subtotal', '', '', '', '', Math.round(b.subtotal * 100) / 100, '']);
  if (Number.isFinite(contingencyPct)) rows.push(['contingency', `Contingency ${contingencyPct}%`, '', '', '', Math.round(b.contingency * 100) / 100, 'yours']);
  rows.push(['total', '', '', '', '', Math.round(b.total * 100) / 100, '']);
  const P = Object.keys(b.byPh || {}).sort((x, y) => x - y);
  if (P.length > 1) for (const p of P) rows.push([`phase.${p}`, `Phase ${p} total${Number.isFinite(contingencyPct) ? ' with contingency' : ''}`, '', '', '', Math.round(b.byPh[p].total * 100) / 100, '']);
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** A cost table from CSV: a `key` column and a `unit_cost` column (header names, any order). Returns { key → $ }. */
export function parseCostCsv(text) {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
  const split = l => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(s => s.trim()); };
  const head = split(lines.shift() || '').map(h => h.toLowerCase());
  const ki = head.indexOf('key'), ci = head.findIndex(h => h === 'unit_cost' || h === 'unit cost' || h === 'cost'), li = head.findIndex(h => h === 'life_years' || h === 'life');
  if (ki < 0 || (ci < 0 && li < 0)) throw new Error('the file needs "key" and "unit_cost" (or "life_years") columns');
  const out = {}, lives = {};
  Object.defineProperty(out, 'lives', { value: lives, enumerable: false });
  for (const l of lines) {
    const c = split(l), k = c[ki], v = ci < 0 ? NaN : Number(String(c[ci] || '').replace(/[$,\s]/g, '')), y = li < 0 ? NaN : Number(String(c[li] || '').trim());
    if (k && /^(?:[a-z]+|sys:[A-Z])\.[a-z0-9-]+$/.test(k) && Number.isFinite(v) && String(c[ci]).trim() !== '') out[k] = v;
    if (k && /^(?:[a-z]+|sys:[A-Z])\.[a-z0-9-]+$/.test(k) && y > 0 && String(c[li]).trim() !== '') lives[k] = y;
  }
  return out;
}
