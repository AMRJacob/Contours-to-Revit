// Sketch tab: a light brainstorming and massing tool on the real site — solids you can push and pull like SketchUp,
// quick massing shapes, parking lots with planter islands and drive aisles. Everything updates live: floor area,
// parking provided vs required, accessible spaces, and the 3D / sun views. Works on the map and in the 3D view.
// Colours come from an editable scheme that travels with the project.
//
// Hotkeys: V select · M massing shapes (1–5) · L draw (ground or any face) · U push/pull · S slope · P parking ·
// I island · D drive aisle · Esc cancel / select · Del delete · Ctrl+Z / Ctrl+Y undo / redo · ↑ ↓ floors or slide
// rows · R roof form (shape presets) · [ ] turn parking rows · Enter / double-click finish · Alt+drag duplicate ·
// Alt+click a corner removes it · Ctrl+drag (Select tool) moves a point, edge or face; add Shift to move it up/down ·
// Shift: square corners, snap rotation, free (unsnapped) push/pull.
import { layoutLot, PARK_DEFAULTS, longestEdgeAngle, lanePoly, roundPoly, roundEach, driveJoins } from './parking.js?v=0.104.0';
import { snap as snapTo, snapMove, frameAngles } from './snap.js?v=0.104.0';
import { BUILTIN_SCHEMES, allSchemes, schemeById, saveScheme, deleteScheme, duplicateScheme, colorOf } from './schemes.js?v=0.104.0';
import { presetShape, area, inPoly, ROOFS } from './sketchmass.js?v=0.104.0';
import * as SO from './solid.js?v=0.104.0';
import { noteGeom, WIDTHS } from './notes.js?v=0.104.0';
import { booleanSolids } from './bool.js?v=0.104.0';
import { CODES, codeFor, spacesFor } from './parking-codes.js?v=0.51.1';
import { componentsOf, takeoff, setSystems, budget } from './components.js?v=0.104.0';

const TOOLS = [
  { id: 'select', key: 'V', label: 'Select', icon: '<path d="M5 3l14 8-6 1.5L10 19z"/>' },
  { id: 'mass', key: 'M', group: 'Building', label: 'Shapes', icon: '<path d="M4 9l8-4 8 4v9l-8 4-8-4z"/><path d="M4 9l8 4 8-4M12 13v9" opacity=".6"/>' },
  { id: 'home', key: 'H', label: 'Home', icon: '<path d="M4 11l8-6 8 6v9H4z"/><path d="M10 20v-5h4v5" opacity=".6"/>' },
  { id: 'point', key: 'A', label: 'Add point', icon: '<path d="M3 17L21 7" opacity=".6"/><rect x="9" y="9" width="6" height="6" fill="currentColor"/>' },
  { id: 'pen', key: 'L', label: 'Draw', icon: '<path d="M4 20l4-1L19 8l-3-3L5 16z"/><path d="M14 7l3 3" opacity=".6"/>' },
  { id: 'push', key: 'U', label: 'Push/Pull', icon: '<path d="M5 14h14v6H5z"/><path d="M12 12V3M8.5 6.5L12 3l3.5 3.5"/>' },
  { id: 'slope', key: 'Q', label: 'Pitch', icon: '<path d="M3 19L21 9v10z"/><path d="M6 15l9-5M12 9.5l3 .5-1 3" opacity=".8"/>' },
  { id: 'lot', key: 'K', group: 'Parking', label: 'Lot', icon: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v6M11 4v6M15 4v6M7 20v-6M11 20v-6M15 20v-6" opacity=".7"/>' },
  { id: 'island', key: 'I', label: 'Island', icon: '<rect x="3" y="8" width="18" height="8" rx="4"/><path d="M9 12h6" opacity=".7"/>' },
  { id: 'drive', key: 'D', label: 'Road', icon: '<path d="M5 21L10 3M19 21L14 3"/><path d="M12 5v3M12 11v3M12 17v3" opacity=".7"/>' },
  { id: 'radius', key: 'F', label: 'Radius', icon: '<path d="M4 20V12a8 8 0 0 1 8-8h8"/><path d="M4 20h4M20 4v4" opacity=".5"/>' },
  { id: 'walk', key: 'E', group: 'Site', label: 'Sidewalk', icon: '<path d="M4 20C9 16 10 9 20 4" stroke-width="4" opacity=".35"/><path d="M4 20C9 16 10 9 20 4"/>' },
  { id: 'plant', key: 'J', label: 'Planting', icon: '<path d="M4 15c2-6 6-9 9-8s6 4 7 8c-2 4-5 5-8 5s-7-1-8-5z" fill="currentColor" fill-opacity=".25"/><path d="M8 15c1-2 2-3 3-3M13 15c1-2 2-3 3-3" opacity=".7"/>' },
  { id: 'tree', key: 'T', label: 'Tree', icon: '<circle cx="12" cy="10" r="7"/><path d="M12 17v4M9 10a3 3 0 0 1 3-3" opacity=".7"/>' },
  { id: 'dim', key: 'R', group: 'Annotate', label: 'Dimension', icon: '<path d="M3 8v8M21 8v8M3 12h18"/><path d="M5 14l-4-4M23 14l-4-4" opacity=".7"/>' },
  { id: 'bound', key: 'Y', label: 'Property', icon: '<path d="M4 5h16v14H4z" stroke-dasharray="6 2 1.5 2"/><path d="M8 9h8v6H8z" opacity=".55" stroke-dasharray="2 2"/>' },
  { id: 'view', key: '', label: 'View', icon: '<path d="M4 18L20 6M4 18l16 4" opacity=".55"/><path d="M4 18l15-6" stroke-dasharray="2 2"/><circle cx="4" cy="18" r="1.8" fill="currentColor"/>' },
  { id: 'util', key: 'N', label: 'Utility', icon: '<path d="M3 17h6l3-8 3 8h6" stroke-dasharray="3 2"/><circle cx="12" cy="9" r="1.6" fill="currentColor"/>' },
];
// Utility lines (schematic). Colours: APWA Uniform Color Code for marking underground utilities.
// Phase colours (phase view and the strip's Homes by phase).
export const PH_COL = ['#60a5fa', '#f472b6', '#34d399', '#f59e0b', '#a78bfa', '#f87171', '#2dd4bf', '#facc15', '#c084fc'];
export const UTILS = [
  { id: 'water', label: 'Water', code: 'W', color: '#2f6fe0' },
  { id: 'sewer', label: 'Sanitary sewer', code: 'SS', color: '#1f9d55' },
  { id: 'storm', label: 'Storm drain', code: 'SD', color: '#15803d' },
  { id: 'power', label: 'Electric', code: 'E', color: '#e11d2e' },
  { id: 'gas', label: 'Gas', code: 'G', color: '#eab308' },
  { id: 'telecom', label: 'Telecom', code: 'T', color: '#f97316' },
];
const utilOf = id => UTILS.find(u => u.id === id) || UTILS[0];
// Utility structures (points), coloured by their utility (same APWA colours as the lines).
export const STRUCTS = [
  { id: 'hydrant', code: 'FH', label: 'Fire hydrant', ut: 'water' },
  { id: 'valve', code: 'WV', label: 'Water valve', ut: 'water' },
  { id: 'meter', code: 'WM', label: 'Water meter', ut: 'water' },
  { id: 'manhole', code: 'MH', label: 'Sanitary manhole', ut: 'sewer' },
  { id: 'cleanout', code: 'CO', label: 'Cleanout', ut: 'sewer' },
  { id: 'inlet', code: 'CI', label: 'Storm inlet', ut: 'storm' },
  { id: 'stormmh', code: 'SMH', label: 'Storm manhole', ut: 'storm' },
  { id: 'headwall', code: 'HW', label: 'Headwall', ut: 'storm' },
  { id: 'transformer', code: 'TX', label: 'Transformer', ut: 'power' },
  { id: 'light', code: 'LP', label: 'Light pole', ut: 'power' },
];
const structOf = id => STRUCTS.find(x => x.id === id) || STRUCTS[0];
// Landscape / hardscape areas drawn with the Planting tool: what the area is (components and colour follow it).
export const LSCAPE = [
  { id: 'bed', code: 'Bed', label: 'Planting bed', cat: 'plant' },
  { id: 'lawn', code: 'Lawn', label: 'Lawn', cat: 'lawn', color: '#86b86a' },
  { id: 'pavers', code: 'Patio', label: 'Patio / pavers', cat: 'pavers', color: '#d6cfc2' },
  { id: 'play', code: 'Play', label: 'Playground', cat: 'play', color: '#dcae6e' },
  { id: 'dog', code: 'Dog', label: 'Dog park', cat: 'dogpark', color: '#bfcf86', fence: true },
  { id: 'garden', code: 'Garden', label: 'Community garden', cat: 'garden', color: '#6f9a4a', fence: true },
  { id: 'rain', code: 'Rain', label: 'Rain garden / bioretention', cat: 'rain', color: '#5fa8a0' },
  { id: 'meadow', code: 'Meadow', label: 'Meadow', cat: 'meadow', color: '#c7c27a' },
  { id: 'wood', code: 'Woods', label: 'Woodland edge', cat: 'woodland', color: '#4f7d4a' },
  { id: 'gather', code: 'Gather', label: 'Gathering space', cat: 'gather', color: '#e0c9a6', hard: true },
];
const lsOf = o => LSCAPE.find(x => x.id === (o?.ls || 'bed')) || LSCAPE[0];
// Walk / path surfaces: concrete is the plain sidewalk; the others are trails and paths (own take-off lines and colour).
export const SURFS = [
  { id: 'concrete', label: 'Concrete', cat: 'walk' },
  { id: 'asphalt', label: 'Asphalt', cat: 'asphaltpath', color: '#6d6f72' },
  { id: 'pavers', label: 'Pavers', cat: 'paverpath', color: '#c9b9a2' },
  { id: 'gravel', label: 'Gravel', cat: 'gravelpath', color: '#bfb39a' },
  { id: 'mulch', label: 'Mulch', cat: 'mulchpath', color: '#8a6a4a', soft: true },
  { id: 'board', label: 'Boardwalk', cat: 'boardwalk', color: '#a9814f' },
  { id: 'mown', label: 'Mown path', cat: 'mownpath', color: '#9cc27a', soft: true },
];
const surfOf = w => SURFS.find(x => x.id === (w?.surf || 'concrete')) || SURFS[0];
// Diagram tab tools (same model; annotations instead of modelling).
const DTOOLS = [
  { id: 'select', key: 'V', label: 'Select', icon: '<path d="M5 3l14 8-6 1.5L10 19z"/>' },
  { id: 'arrow', key: 'A', label: 'Arrow', icon: '<path d="M4 18C8 8 13 7 18 7"/><path d="M14 4l5 3-4 4"/>' },
  { id: 'line', key: 'L', label: 'Line', icon: '<path d="M4 19L20 5"/>' },
  { id: 'region', key: 'R', label: 'Region', icon: '<path d="M5 7l9-3 6 7-4 9-10-3z" fill="currentColor" fill-opacity=".3"/>' },
  { id: 'label', key: 'T', label: 'Label', icon: '<path d="M5 6h14M12 6v13"/>' },
  { id: 'paint', key: 'B', label: 'Paint', icon: '<path d="M5 11l6-6 7 7-6 6z"/><path d="M5 11h13" opacity=".6"/><path d="M19.5 15.5c1 1.4 1.5 2.4 1.5 3a1.5 1.5 0 01-3 0c0-.6.5-1.6 1.5-3z" fill="currentColor"/><path d="M9 7L6.5 4.5"/>' },
];
const DHINTS = {
  select: 'Click an annotation to style it · drag to move · drag its points · F stands it up / lays it down.',
  arrow: 'Drag a straight arrow, or click points (it curves through them) and double-click to finish — on the ground or on any building face.',
  line: 'Drag a straight line, or click points and double-click — on the ground or a face. Stand it up (F) for a fence or screen.',
  region: 'Drag a rectangle or click an outline — on the ground or a face. Stand it up (F) for a volume.',
  label: 'Click where the label goes, then type its text in the card.',
  paint: 'Click a building, tree, block, parking area or annotation to paint it the chosen colour · Alt+click picks up a colour · Shift+click puts it back to the default.',
};
// Diagram colours for whole categories (quick selectors in the Diagram panel); 'use' = colour blocks by their use.
const DG0 = { bldg: '#f1f0ec', tree: '#cfe0c8', mass: 'use' };
const DG_PRESETS = {
  bldg: ['#ffffff', '#f1f0ec', '#d9d4ca', '#a8a29e', '#57534e', '#1f2937'],
  tree: ['#e3ece0', '#cfe0c8', '#a9c29a', '#6f9e66', '#3f6e47', '#ffffff'],
  mass: ['use', '#ffffff', '#f1f0ec', '#e8913f', '#cbd5e1', '#374151'],
};
const DG_ROWS = [['bldg', 'Existing buildings'], ['tree', 'Trees'], ['mass', 'New blocks']];
const SIZES = ['S', 'M', 'L'];
// Home types: starting footprints only (feet) — not from any code or product; set them to the real plans.
export const HOME_TYPES0 = [
  { id: 'A', name: 'Type A', w: 16, d: 24, floors: 1, beds: 1 },
  { id: 'B', name: 'Type B', w: 20, d: 28, floors: 1, beds: 2 },
  { id: 'C', name: 'Type C', w: 24, d: 32, floors: 1, beds: 2 },
];
// Buildings the homes share, placed with the Home tool: starting footprints only (feet), not from any plan or product.
// gfa: counts as floor area (parking, FAR).
export const SHARED0 = [
  { id: 'community', code: 'CB', name: 'Community building', w: 40, d: 60, floors: 1, gfa: true },
  { id: 'laundry', code: 'LN', name: 'Laundry', w: 20, d: 30, floors: 1, gfa: true },
  { id: 'mail', code: 'MK', name: 'Mail kiosk', w: 8, d: 14, floors: 1 },
  { id: 'dumpster', code: 'DE', name: 'Dumpster enclosure', w: 12, d: 24, floors: 1, ftf: 6, roof: 'flat' },
  { id: 'shed', code: 'MS', name: 'Maintenance shed', w: 24, d: 30, floors: 1 },
  { id: 'pavilion', code: 'PV', name: 'Pavilion', w: 24, d: 36, floors: 1 },
];
const SHAPES = [
  { id: 'box', key: '1', label: 'Box or outline', icon: '<rect x="5" y="6" width="14" height="12"/>' },
  { id: 'circle', key: '2', label: 'Round (drag from the centre)', icon: '<circle cx="12" cy="12" r="7.5"/>' },
  { id: 'L', key: '3', label: 'L-shape', icon: '<path d="M5 4h6v10h8v6H5z"/>' },
  { id: 'U', key: '4', label: 'U-shape', icon: '<path d="M4 5h5v9h6V5h5v15H4z"/>' },
  { id: 'court', key: '5', label: 'Courtyard', icon: '<rect x="4" y="4" width="16" height="16"/><rect x="9" y="9" width="6" height="6"/>' },
];
const HINTS = {
  select: 'Click to select · drag to move · drag a corner or an edge of the selection to reshape it (Shift = free direction) · ⟳ rotate, ⤡ scale · Ctrl+drag any point, edge or face (add Shift for up / down) · Alt+drag duplicates · Alt+click a corner removes it.',
  point: 'Click an edge to add a corner there — then drag it with Select.',
  radius: 'Click a corner of a lot, island or planting bed — or a curb return where an aisle meets the lot or the street — to round it; a box opens there to type the radius (0 = sharp).',
  mass: 'Drag a quick block (1–5: box, round, L, U, courtyard), or click corners and double-click. ↑ ↓ floors · Shift+R roof.',
  dim: 'Click two points, then where the dimension goes.',
  pen: 'On the ground: drag a rectangle or click an outline — it becomes a flat shape to pull up. On a face: drag or click from edge to edge to split it (lines stop at the edges; the new faces pull separately), or drag a rectangle inside it.',
  push: 'Drag a face in or out. Tops snap to whole floors (Shift = free). Ctrl = always make new sides. Type an exact distance in the box.',
  slope: 'Drag across a face toward its high side to tilt it at the pitch in the box (walls lean out). The back edge stays put.',
  lot: 'Drag a rectangle, or click corners and double-click to finish. [ ] turn the rows, ↑ ↓ slide them. With Select, drag the blue accessible spaces to move them.',
  island: 'Drag or click out a planter island — it snaps to stall lines, aisles and the lot edge; the stalls under it go away.',
  walk: 'Drag a straight sidewalk, or click points and double-click. Set the width in the box. It snaps to lots, blocks and the site lines.',
  plant: 'Drag a rectangle or click an outline and double-click: a planting bed or lawn.',
  view: 'Drag from a spot toward what it should look at: the fan shows what stays open — buildings, trees (new and existing) and the ground that rise above the line of sight block it. Angle, length, bearing and eye height in its card.',
  tree: 'Click to plant a tree (the crown size in the box), or drag out its crown. Click a street tree to leave a gap; click the ring to bring it back. Alt+drag a tree with Select to copy it.',
  drive: 'Drag a straight drive aisle, or click points and double-click. It snaps to aisle centres and lot edges; stalls it crosses are cleared; an end off the paving gets a curb cut.',
};
const DEFAULT_RATIOS = {   // examples only — every jurisdiction sets its own
  residential: { mode: 'unit', r: 1.5, unitSf: 900 }, office: { mode: 'ksf', r: 3 }, retail: { mode: 'ksf', r: 4 },
  civic: { mode: 'ksf', r: 2.5 }, hospitality: { mode: 'unit', r: 1, unitSf: 450 }, mixed: { mode: 'ksf', r: 3 },
  industrial: { mode: 'ksf', r: 1 }, parking: { mode: 'ksf', r: 0 },
};
const LISTS = { bound: 'bounds', dim: 'dims', upt: 'upts', util: 'utils', mass: 'masses', lot: 'lots', island: 'islands', drive: 'drives', note: 'notes', walk: 'walks', plant: 'plants', tree: 'trees', revit: 'rvbs', view: 'views' };
const svg = i => `<svg viewBox="0 0 24 24">${i}</svg>`;
const ORANGE = '#e8913f';

export function createSketch(ctx) {
  const { map, $, escapeHtml } = ctx;
  const COARSE = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();     // a touch screen first: the Select tool shows its Group toggle
  const sk = {
    model: blank(), tool: 'select', shape: 'box', sel: null, drag: null, draw: null, op: null, hov: null, undo: [], redo: [], ver: 0,
    site: null, key: null, layouts: new Map(), infos: new Map(), ngeo: new Map(), active: false, v3: null, pitch: 6,
    radius: 10, walkW: 5, treeD: 25, homeType: 'A', homeRot: 0, homeAt: null, set: 'sketch', style: { color: 'arrow', size: 1, stand: false, curve: true }, showLabels: false, grid: false, gridS: 10,
  };
  const homeTypes = () => (sk.model.homeTypes ||= JSON.parse(JSON.stringify(HOME_TYPES0)));
  const homeTypeOf = id => homeTypes().find(t => t.id === id) || homeTypes()[0];
  /** First floor above the average grade (ft): the home's own, else its type's (copies that follow the type), else 0. */
  const ffOf = m => Number.isFinite(m.ff) ? m.ff : m.home && !m.apart && Number.isFinite(homeTypeOf(m.home)?.ff) ? homeTypeOf(m.home).ff : 0;
  const sharedTypes = () => (sk.model.sharedTypes ||= JSON.parse(JSON.stringify(SHARED0)));
  const sharedOf = id => sharedTypes().find(t => t.id === id) || SHARED0.find(t => t.id === id);
  /** What the Home tool places: the chosen shared building, else the home type. */
  const placeT = () => (sk.shared && sharedOf(sk.shared)) || homeTypeOf(sk.homeType);
  function blank() {
    return { v: 3, masses: [], lots: [], islands: [], drives: [], notes: [], walks: [], plants: [], trees: [], rvbs: [], utils: [], upts: [], dims: [], bounds: [], tprot: [], views: [], dg: { ...DG0 }, paint: {}, scheme: JSON.parse(JSON.stringify(BUILTIN_SCHEMES[0])), ratios: JSON.parse(JSON.stringify(DEFAULT_RATIOS)) };
  }
  const scheme = () => sk.model.scheme;
  const uid = () => Math.random().toString(36).slice(2, 9);
  const perFt = () => (sk.site ? ctx.unitsPerFt(sk.site) : 1);           // native units per foot
  const sfPerNative2 = () => 1 / perFt() ** 2;
  const metric = () => sk.site?.outUnit === 'm';
  const outPerFt = () => (metric() ? 0.3048 : 1);
  const kz = () => perFt() / outPerFt();                                   // native units per output unit
  const uLen = () => (metric() ? 'm' : 'ft');
  const fmtLen = n => `${(n / kz()).toFixed(Math.abs(n / kz()) < 10 ? 1 : 0)} ${uLen()}`;   // native length → text
  const fmtArea = sf => (metric() ? `${Math.round(sf * 0.092903).toLocaleString()} m²` : `${Math.round(sf).toLocaleString()} sf`);
  const fmt2 = v => v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const centroid = P => { let x = 0, y = 0; for (const p of P) { x += p[0]; y += p[1]; } return [x / P.length, y / P.length]; };
  const bbox = P => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return [x0, y0, x1, y1]; };
  const overlap = (a, b) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
  const list = kind => (LISTS[kind] === 'bounds' ? (sk.model.bounds ??= []) : sk.model[LISTS[kind]]);
  const ex3 = () => (sk.v3 ? ctx.ex3d?.() || 1 : 1);
  /** The two curb lines of a sidewalk, per segment: [[a, b], …]. */
  function walkEdges(w) {
    const out = [], hw = (w.w || 5) * perFt() / 2;
    for (let i = 0; i < w.pts.length - 1; i++) {
      const a = w.pts[i], b = w.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L * hw, ny = (b[0] - a[0]) / L * hw;
      out.push([[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny]], [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny]]);
    }
    return out;
  }
  /** A drive aisle starting on a sidewalk's edge leaves it square: the edge's normal (pointing away from the walk), or null. */
  function walkEdgeNormal(p) {
    const tol = 3 * perFt();
    let best = null;
    for (const w of sk.model.walks) {
      const hw = (w.w || 5) * perFt() / 2;
      for (let i = 0; i < w.pts.length - 1; i++) {
        const a = w.pts[i], b = w.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
        const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (L * L); if (t < -0.02 || t > 1.02) continue;
        const side = ((p[0] - a[0]) * -dy + (p[1] - a[1]) * dx) / L;          // signed distance from the centre line
        if (Math.abs(side) > hw + tol) continue;                                 // on the walk or just off its edge
        const sg = Math.sign(side) || 1, n = [-dy / L * sg, dx / L * sg], d = Math.abs(Math.abs(side) - hw);
        const q = [a[0] + dx * t + n[0] * hw, a[1] + dy * t + n[1] * hw];          // the point on that edge
        if (!best || d < best.d) best = { n, p: q, d };
      }
    }
    return best;
  }
  /** Point c held to the line through a along n (Alt lets go). */
  const alongN = (a, n, c) => { const k = (c[0] - a[0]) * n[0] + (c[1] - a[1]) * n[1]; return [a[0] + n[0] * k, a[1] + n[1] * k]; };
  function perpSnap(d, c, ev) {
    if (!d.perpN || ev.alt || !c) return c;
    const a = d.pts ? d.pts[0] : d.a, p = alongN(a, d.perpN, c);
    sk.snap = { p, t: 'lock', label: '⟂ sidewalk', guides: [[a, p]] };
    return p;
  }
  /** One-way arrows along an aisle (native polylines): a shaft and a head every ~40 ft. */
  function driveArrows(d) {
    const out = [], ft = perFt(), step = 40 * ft, len = 9 * ft, hw = 2.6 * ft;
    for (let i = 0; i < d.pts.length - 1; i++) {
      const a = d.pts[i], b = d.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < len * 1.5) continue;
      const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, n = Math.max(1, Math.floor(L / step));
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) * L / n, cx = a[0] + ux * t, cy = a[1] + uy * t, tip = [cx + ux * len / 2, cy + uy * len / 2], tail = [cx - ux * len / 2, cy - uy * len / 2];
        out.push([tail, tip], [[tip[0] - ux * hw * 1.4 - uy * hw, tip[1] - uy * hw * 1.4 + ux * hw], tip, [tip[0] - ux * hw * 1.4 + uy * hw, tip[1] - uy * hw * 1.4 - ux * hw]]);
      }
    }
    return out;
  }
  /** Curb cuts at an aisle's [start, end] (older saves: one boolean for both). */
  const cutsOf = d => { const c = Array.isArray(d.cut) ? d.cut.slice(0, 2) : [d.cut !== false, d.cut !== false]; if (d.culR > 0) c[1] = false; return c; };   // (a cul-de-sac end has no street apron)
  const zGround = p => { const z = ctx.zAt(p[0], p[1]); return Number.isFinite(z) ? z : 0; };
  const isLine = kind => kind === 'drive' || kind === 'walk' || kind === 'util';
  /** A cul-de-sac bulb at the end of a road / drive (pavement radius o.culR ft): polygon or null. */
  function culBulb(d) {
    if (!(d.culR > 0) || d.pts.length < 2) return null;
    const c = d.pts.at(-1), r = d.culR * perFt(), n = 40;
    return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(i / n * Math.PI * 2), c[1] + r * Math.sin(i / n * Math.PI * 2)]);
  }
  /** Points of a polyline with every bend rounded by a circular curve of radius R (native units). A bend whose
   *  tangents don't fit takes the largest radius that does (half of each inner segment, all of an end segment). */
  function filletPath(P, R, eff) {
    const Rf = typeof R === 'function' ? R : () => R;     // radius per bend (index of the corner point)
    if (P.length < 3) return P.map(p => [...p]);
    const out = [[...P[0]]], n = P.length;
    for (let i = 1; i < n - 1; i++) {
      const A = P[i - 1], B = P[i], C = P[i + 1];
      const l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(C[0] - B[0], C[1] - B[1]);
      if (l1 < 1e-9 || l2 < 1e-9) continue;
      const u1 = [(B[0] - A[0]) / l1, (B[1] - A[1]) / l1], u2 = [(C[0] - B[0]) / l2, (C[1] - B[1]) / l2];
      const cr = u1[0] * u2[1] - u1[1] * u2[0], th = Math.acos(Math.max(-1, Math.min(1, u1[0] * u2[0] + u1[1] * u2[1])));
      const R = Rf(i);
      if (!(R > 0) || th < 1e-3 || th > Math.PI - 1e-3) { out.push([...B]); continue; }
      const tan = Math.tan(th / 2), t = Math.min(R * tan, i === 1 ? l1 : l1 / 2, i === n - 2 ? l2 : l2 / 2), r = t / tan;
      if (eff) eff[i] = r;
      const T1 = [B[0] - u1[0] * t, B[1] - u1[1] * t], sg = cr > 0 ? 1 : -1;
      const O = [T1[0] - u1[1] * r * sg, T1[1] + u1[0] * r * sg];
      const a0 = Math.atan2(T1[1] - O[1], T1[0] - O[0]), k = Math.max(2, Math.ceil(th / (Math.PI / 36)));
      for (let j = 0; j <= k; j++) { const a = a0 + sg * th * j / k; out.push([O[0] + r * Math.cos(a), O[1] + r * Math.sin(a)]); }
    }
    out.push([...P[n - 1]]);
    return out;
  }
  const ptsSig = P => `${P.length}:${P.map(p => `${p[0].toFixed(2)},${p[1].toFixed(2)}`).filter((_, i) => i === 0 || i === P.length - 1 || i === P.length >> 1).join(';')}`;
  /** A road's bend radius, while its points are still the rounded ones made from its control points. */
  const rounded = d => !!d.ctl && d.ctlSig === ptsSig(d.pts);
  const bendOf = d => (rounded(d) && d.bendR > 0 ? d.bendR : null);
  /** Re-round a road from its corner points: each bend at its own radius (bendRs), else the road's (bendR). */
  function regenBends(o) {
    const any = o.bendR > 0 || Object.values(o.bendRs || {}).some(r => r > 0);
    if (!any) { if (o.ctl) o.pts = o.ctl.map(p => [...p]); delete o.ctl; delete o.ctlSig; delete o.bendR; delete o.bendRs; delete o.bendEff; return; }
    const eff = {};
    o.pts = filletPath(o.ctl, i => (o.bendRs?.[i] ?? o.bendR ?? 0) * perFt(), eff);
    o.bendEff = Object.fromEntries(Object.entries(eff).map(([i, r]) => [i, Math.round(r / perFt() * 10) / 10]));
    o.ctlSig = ptsSig(o.pts);
  }
  /** Sidewalks along a road / drive: [a, b, width] strips (native), each side offset past the curb; at a cul-de-sac
   *  each side's walk carries on around its half of the bulb. */
  function roadWalks(d) {
    if (!(d.walkL > 0) && !(d.walkR > 0)) return [];
    const C = sk.rwC?.ver === sk.ver ? sk.rwC : (sk.rwC = { ver: sk.ver, m: new Map() });
    const key = `${d.id}:${d.walkL || 0}:${d.walkR || 0}`; let r = C.m.get(key);
    if (!r) C.m.set(key, r = walkGaps(d, roadWalks0(d)));
    return r;
  }
  /** Walk strips broken where they cross another road or a lot. .ramps: a curb ramp each side of every crossing. */
  function walkGaps(d, S) {
    const ft = perFt(), near = sk.model.drives.filter(q => q !== d && q.id !== d.id).flatMap(q => q.pts.slice(1).map((p, i) => [q.pts[i], p, (q.w || 24) * ft / 2])), lots = sk.model.lots.map(l => shapeOf(l));
    const on = p => near.some(([a, b, h]) => distSeg(p, a, b) < h) || lots.some(P => inPoly(P, ...p));
    const out = []; let ramps = 0, was = null, end = null;
    for (const [a, b, ww] of S) {
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / (2 * ft))), at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      if (!end || Math.hypot(end[0] - a[0], end[1] - a[1]) > 3 * ww + 10 * ft) was = null;      // the other side's walk starts: not a crossing
      let from = null;
      for (let i = 0; i <= n; i++) {
        const c = i < n ? on(at((i + 0.5) / n)) : true;
        if (!c && from == null) from = i / n;
        if (c && from != null) { out.push([at(from), at(i / n), ww]); from = null; }
        if (i < n) { if (was != null && was !== c) ramps++; was = c; }
      }
      end = b;
    }
    out.ramps = ramps;
    return out;
  }
  function roadWalks0(d) {
    const out = [], w = (d.w || 24) * perFt(), c = d.pts.at(-1), pv = d.pts.at(-2), R = d.culR > 0 ? d.culR * perFt() : 0;
    for (const [k, sgn] of [['walkL', 1], ['walkR', -1]]) {
      const ww = (d[k] || 0) * perFt(); if (!ww) continue;
      const off = w / 2 + pkExt(d, k.slice(4)) + 0.5 * perFt() + ww / 2;           // behind any parking; half a foot of curb between pavement and walk
      const Rb = R ? R + 0.5 * perFt() + ww / 2 : 0;
      for (let i = 0; i < d.pts.length - 1; i++) {
        const a = d.pts[i], b = d.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L * sgn * off, ny = (b[0] - a[0]) / L * sgn * off;
        let p = [a[0] + nx, a[1] + ny], q = [b[0] + nx, b[1] + ny];
        if (Rb > off) {                                     // stop where the walk meets its ring around the bulb
          const dp = Math.hypot(p[0] - c[0], p[1] - c[1]), dq = Math.hypot(q[0] - c[0], q[1] - c[1]);
          if (dp <= Rb && dq <= Rb) continue;
          if (dq < Rb) { const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, t = (p[0] - c[0]) * ux + (p[1] - c[1]) * uy, h2 = dp * dp - t * t, s = -t - Math.sqrt(Math.max(0, Rb * Rb - h2)); q = [p[0] + ux * s, p[1] + uy * s]; }
        }
        out.push([p, q, ww]);
      }
      if (Rb > off) {
        const f = Math.atan2(c[1] - pv[1], c[0] - pv[0]), a0 = f + sgn * (Math.PI - Math.asin(off / Rb)), n = Math.max(6, Math.ceil(Math.abs(a0 - f) / (Math.PI / 24)));
        const at = i => { const t = a0 + (f - a0) * i / n; return [c[0] + Rb * Math.cos(t), c[1] + Rb * Math.sin(t)]; };
        for (let i = 0; i < n; i++) out.push([at(i), at(i + 1), ww]);
      }
    }
    return out;
  }
  const closed = kind => !isLine(kind);
  const massById = id => sk.model.masses.find(m => m.id === id);

  // ---------------------------------------------------------------- solids
  const ftfN = m => m.ftf * kz();
  /** Rebuild a preset block's solid from its parameters. */
  function regen(m) { if (!m.prm) return; const S = SO.fromParams(m.prm, perFt(), ftfN(m)); m.v = S.v; m.f = S.f; }
  /** Hand edits turn a preset block into a free solid (its roof / courtyard / step settings are baked in). */
  const freeze = m => { delete m.prm; };
  /** Everything derived from a solid (cached): triangles, floor plates, area, top surface, outline, base elevation. */
  // Within one draw nothing in the model changes: each solid's info is worked out once per frame (sk.fm), not per vertex.
  function info(m) { const fm = sk.fm; if (!fm) return info0(m); let I = fm.get(m); if (!I) { I = info0(m); fm.set(m, I); } return I; }
  function info0(m) {
    const key = JSON.stringify([m.v, m.f, m.ftf, kz(), ffOf(m), m.pad || 0, ctx.groundVer?.() || 0]);
    const c = sk.infos.get(m.id);
    if (c && c.key === key && !(sk.baseLock?.id === m.id)) return c.I;
    const tris = SO.solidTris(m), P0 = SO.plates(m, ftfN(m), tris);
    // A preset block has the floors it was given; its roof (an attic) isn't counted as more.
    const P = m.prm ? P0.slice(0, m.prm.floors) : P0;
    const xy = m.v.map(p => [p[0], p[1]]), foot = m.v.filter(p => p[2] < 1e-6).map(p => [p[0], p[1]]);
    const F = foot.length >= 3 ? foot : xy;
    let base;
    if (sk.baseLock?.id === m.id) base = sk.baseLock.base;
    else base = groundUnder(m, F) + ffOf(m) * outPerFt();      // sits at the average grade under it, ± the first-floor slider
    const I = { tris, P, floors: P.length, gfa: P.reduce((a, p) => a + p.area, 0), zmax: SO.zMax(m), top: SO.topAt(m, tris), edges: SO.edgesOf(m),
      c: centroid(xy), bb: bbox(xy), base, sheet: SO.isSheet(m), foot: F };
    sk.infos.set(m.id, { key, I });
    return I;
  }
  /** Level a building stands on: its pad when it has one, else the average grade under it. */
  function groundUnder(m, F) { const p = m.pad && ctx.autoOut?.(m.id); return p ? p.el : avgGrade(F); }
  /** Side slopes (H:V) of an item's grading: typed, else the Pad tool's. */
  const sideR = o => (o > 0 ? o : ctx.sideRatio?.() || 3);
  /** An outline pushed out by d (native) all round. */
  function outset(P, d) {
    if (!(d > 0)) return P.map(p => p.slice(0, 2));
    const s = P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) > 0 ? -d : d, Q = offsetLine([P.at(-1), ...P, P[0]], s);
    return Q.slice(1, -1);
  }
  const padPoly = m => outset(m.prm?.pts || info(m).foot, (m.pad?.out || 0) * perFt());
  /** Grading that follows the sketch, for the site design (see Design.setAuto). */
  function autoGrades() {
    const out = [], f = perFt(), r4 = P => P.map(p => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]);
    for (const l of sk.model.lots) if (l.gr?.max > 0) out.push({ id: l.id, type: 'lot', poly: r4(shapeOf(l)), max: l.gr.max / 100, ratio: sideR(l.gr.ratio) });
    for (const d of sk.model.drives) if (d.gr?.max > 0) { const w = Math.max(...['L', 'R'].map(q => (d['walk' + q] || 0) + (pkOf(d, q)?.dep || 0))); out.push({ id: d.id, type: 'road', pts: r4(d.pts), half: ((d.w || 24) / 2 + 0.5 + w) * f, bulb: d.culR > 0 ? (d.culR + 0.5 + w) * f : 0, max: d.gr.max / 100, ease: 20 * f, ratio: sideR(d.gr.ratio), el0: Number.isFinite(d.gr.el0) ? d.gr.el0 : null, el1: Number.isFinite(d.gr.el1) ? d.gr.el1 : null, kc: d.gr.kc > 0 ? d.gr.kc : null, ks: d.gr.ks > 0 ? d.gr.ks : null, elMid: Object.entries(d.gr.elB || {}).map(([i, v]) => { const C = rounded(d) ? d.ctl : d.pts, q = C[Number(i)]; return q && Number.isFinite(v) ? [...r4([q])[0], v] : null; }).filter(Boolean) }); }
    for (const m of sk.model.masses) if (m.pad && (m.prm || info(m).foot.length >= 3)) out.push({ id: m.id, type: 'pad', poly: r4(padPoly(m)), el: Number.isFinite(m.pad.el) ? m.pad.el : null, ratio: m.pad.ratio === 0 ? 0.02 : sideR(m.pad.ratio) });     // 0 : 1 = a retaining wall at the pad's edge
    return out;
  }
  /** Steepest ground along a line, sampled every 10 ft (%). */
  function steepest(P) {
    let L = 0, prev = null, best = 0; const st = 10 * perFt();
    for (let i = 1; i < P.length; i++) { const a = P[i - 1], b = P[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = i === 1 ? 0 : st - (L % st); t <= l; t += st) { const z = ctx.zAt(a[0] + (b[0] - a[0]) * t / l, a[1] + (b[1] - a[1]) * t / l); if (prev != null && Number.isFinite(z)) best = Math.max(best, Math.abs(z - prev) / (st / kz())); prev = z; } L += l; }
    return best * 100;
  }
  /** A sewer or storm line's profile from what's typed (start invert, and its slope % or end invert), or null:
   *  { i0, i1, slope (%), cov: [least, most] (ground to top of pipe), low, shallow } — checked against the user's own minimums. */
  function gravity(u) {
    if (!['sewer', 'storm'].includes(utilOf(u.ut).id) || !Number.isFinite(u.inv0)) return null;
    const L = lenOf(u.pts) / kz(); if (!(L > 0)) return null;
    const i1 = Number.isFinite(u.sl) ? u.inv0 - u.sl / 100 * L : u.inv1; if (!Number.isFinite(i1)) return null;
    const slope = (u.inv0 - i1) / L * 100, dia = (u.size || 0) / 12 * outPerFt(); let lo = Infinity, hi = -Infinity, run = 0;
    for (let i = 1; i < u.pts.length; i++) {
      const a = u.pts[i - 1], b = u.pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(l / (10 * perFt())));
      for (let k = 0; k <= n; k++) { const z = ctx.zAt(a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n), c = z - (u.inv0 - slope / 100 * (run + l * k / n) / kz()) - dia; if (Number.isFinite(c)) { lo = Math.min(lo, c); hi = Math.max(hi, c); } }
      run += l;
    }
    const M = sk.model;
    return { i0: u.inv0, i1, slope, cov: [lo, hi], low: M.minSlope > 0 ? slope < M.minSlope - 1e-9 : slope <= 0, shallow: M.minCover > 0 ? lo < M.minCover - 1e-9 : lo < 0 };
  }
  /** Storm inlets on a storm line: inlet structures within 5 ft of it (native XY). */
  function stormInlets(u) {
    const lim = 5 * perFt(), out = [];
    for (const s of sk.model.upts || []) {
      if (s.st !== 'inlet') continue; const [x, y] = s.pts[0];
      for (let i = 1; i < u.pts.length; i++) { const [ax, ay] = u.pts[i - 1], [bx, by] = u.pts[i], vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy || 1, t = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2)); if (Math.hypot(x - ax - t * vx, y - ay - t * vy) <= lim) { out.push([x, y]); break; } }
    }
    return out;
  }
  /** The inlets of a storm line as a drainage target: { id (changes with the inlets), pts, r } or null. */
  function inletTarget(u) {
    if (!u || utilOf(u.ut).id !== 'storm') return null;
    const I = stormInlets(u); if (!I.length) return null;
    return { id: `in:${u.id}:${I.map(p => p.map(v => Math.round(v)).join(',')).join(';')}`, pts: I, r: 5 * perFt() };
  }
  /** What the selected item takes water into, as a drainage target: a storm line's inlets, or a rain garden's outline. */
  function drainTarget(kind, o) {
    if (!o) return null;
    if (kind === 'util') return inletTarget(o);
    if (kind === 'plant' && lsOf(o).id === 'rain' && o.pts?.length > 2) return { type: 'poly', id: `rg:${o.id}:${o.pts.map(p => p.map(v => Math.round(v)).join(',')).join(';')}`, pts: o.pts };
    return null;
  }
  /** A gravity pipe flowing full, by Manning's equation — HEC-22, Urban Drainage Design, 4th ed. (FHWA-HIF-24-006, 2024) §6.1.4
   *  Eq. 6.5, Q = (Ku / n) · A · R^(2/3) · S^(1/2), Ku = 1.486 (ft) or 1.0 (m); circle full: A = π D² / 4, R = D / 4. n is his. */
  function pipeFull(u, G) {
    const n = u.pn, D = (u.size || 0) / 12 * outPerFt(), S = (G?.slope || 0) / 100;
    if (!(n > 0 && D > 0 && S > 0)) return null;
    const A = Math.PI * D * D / 4, Q = (metric() ? 1 : 1.486) / n * A * (D / 4) ** (2 / 3) * Math.sqrt(S);
    return { Q, v: Q / A };
  }
  /** Average ground elevation under an outline (a grid of samples inside it; corners + centre for slivers). */
  function avgGrade(F) {
    const [x0, y0, x1, y1] = bbox(F), n = 14; let sum = 0, cnt = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + (i + 0.5) / n * (x1 - x0), y = y0 + (j + 0.5) / n * (y1 - y0);
      if (!inPoly(F, x, y)) continue;
      const z = ctx.zAt(x, y); if (Number.isFinite(z)) { sum += z; cnt++; }
    }
    if (!cnt) for (const p of [...F, centroid(F)]) { const z = ctx.zAt(...p); if (Number.isFinite(z)) { sum += z; cnt++; } }
    return cnt ? sum / cnt : 0;
  }
  const massGfa = m => (m.shared && !sharedOf(m.shared)?.gfa ? 0 : info(m).gfa * sfPerNative2());
  const massBase = m => info(m).base;
  const massTop = m => massBase(m) + info(m).zmax / kz();
  /** Output elevation (as drawn in the current view) of a solid-space point. */
  const zOut = (m, z) => massBase(m) + z / kz() / ex3() + (info(m).sheet ? 0.15 : 0);
  const P3 = (m, p) => scr([p[0], p[1]], zOut(m, p[2]));
  const outline = o => o.pts || o.prm?.pts || info(o).foot;

  // ---------------------------------------------------------------- lots
  function lotOpts(l) {
    const bb = bbox(l.pts);
    const islands = sk.model.islands.filter(i => overlap(bbox(i.pts), bb)).map(i => i.pts);
    const drives = [];
    for (const d of sk.model.drives) {
      if (!overlap(bbox(d.pts), bb)) continue;
      for (let i = 0; i < d.pts.length - 1; i++) drives.push({ a: d.pts[i], b: d.pts[i + 1], w: d.w });
    }
    return { stall: l.stall, shift: l.shift, angle: l.angle ?? longestEdgeAngle(l.pts), k: perFt(), accNear: nearestMass(l), accAt: l.accAt || null,
      ...(l.dim || {}), setback: l.setback || 0, endIslands: !!l.endIslands, islandEvery: l.islandEvery || 0, islands, drives };
  }
  function lotLayout(l) {
    const opts = lotOpts(l);
    const key = JSON.stringify([l.pts, l.rad, opts]);
    const c = sk.layouts.get(l.id);
    if (c && c.key === key) return c.res;
    const res = layoutLot(shapeOf(l), opts);
    sk.layouts.set(l.id, { key, res });
    return res;
  }
  /** Curb returns and curb cuts of the drive aisles (cached per sketch version). */
  function joins() {
    if (sk.joins?.ver === sk.ver) return sk.joins.J;
    const rAt = d => p => { for (const [k, r] of Object.entries(d.rj || {})) { const [x, y] = k.split(',').map(Number); if (Math.hypot(x - p[0], y - p[1]) < 3 * perFt()) return r * perFt(); } return (d.r ?? 15) * perFt(); };
    const J = driveJoins(sk.model.drives.map(d => ({ pts: d.pts, w: (d.w || 24) * perFt(), r: (d.r ?? 15) * perFt(), rAt: rAt(d), cut: cutsOf(d) })), sk.model.lots.map(l => shapeOf(l)));
    sk.joins = { ver: sk.ver, J };
    return J;
  }
  /** Parking along a road: stall size for a side, or null. d.pk = { L: 90 | 0 (parallel), R, W, D } — W × D typed, else the usual 9 × 18 (90°) or 8 × 22 (parallel). */
  function pkOf(d, side) {
    const a = d.pk?.[side]; if (![90, 60, 45, 0].includes(a)) return null;
    const W = d.pk.W > 0 ? d.pk.W : a ? PARK_DEFAULTS.stallW : 8, D = d.pk.D > 0 ? d.pk.D : a ? PARK_DEFAULTS.stallL : 22;
    if (a === 45 || a === 60) {          // angled: a W × D stall turned to the curb; depth from the curb D·sin a + W·cos a, W / sin a along it
      const r = a * Math.PI / 180, dep = D * Math.sin(r) + W * Math.cos(r);
      return { a, dep, pitch: W / Math.sin(r), lean: dep / Math.tan(r) };
    }
    return { a, dep: a ? D : W, pitch: a ? W : D, lean: 0 };
  }
  /** Width the parking adds on a side (native). */
  const pkExt = (d, side) => (pkOf(d, side)?.dep || 0) * perFt();
  /**
   * Driveway of a home in a road's row, when the road has driveways (d.dw = spaces side by side): front wall to back of curb,
   * dw × stall width wide. { poly, n: spaces it holds, len (ft), short: too short for a stall, side } or null. Spaces count only
   * where the drive is at least a stall long and that side has no parking along the road (the drive would cross the stalls).
   */
  function drivewayOf(m) {
    if (!(m.home && m.prm?.pts?.length === 4 && (m.rd ? m.drv > 0 : m.dw > 0))) return null;
    const C = sk.dwC?.ver === sk.ver ? sk.dwC : (sk.dwC = { ver: sk.ver, m: new Map() });
    if (C.m.has(m.id)) return C.m.get(m.id);
    let R = null;
    // A home placed on its own (m.dw = spaces) takes its drive to the nearest road within 200 ft.
    const near = q => { const c = centroid(m.prm.pts); let v = Infinity; for (let i = 0; i < q.pts.length - 1; i++) { const a = q.pts[i], b = q.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2)); v = Math.min(v, Math.hypot(a[0] + dx * t - c[0], a[1] + dy * t - c[1])); } return v; };
    const d = m.rd ? sk.model.drives.find(q => q.id === m.rd) : sk.model.drives.filter(q => q.pts.length > 1).map(q => [q, near(q)]).filter(x => x[1] < 200 * perFt()).sort((x, y) => x[1] - y[1])[0]?.[0];
    const nSp = m.rd ? d?.dw : m.dw;
    if (nSp > 0 && d?.pts.length > 1) {
      const P = m.prm.pts, c = centroid(P), ft = perFt();
      // The road segment nearest the home, and which side of it the home stands on (left = looking from S).
      let best = Infinity, side = 'L';
      for (let i = 0; i < d.pts.length - 1; i++) {
        const a = d.pts[i], b = d.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2));
        const dd = Math.hypot(a[0] + dx * t - c[0], a[1] + dy * t - c[1]); if (dd < best) { best = dd; side = dx * (c[1] - a[1]) - dy * (c[0] - a[0]) > 0 ? 'L' : 'R'; }
      }
      // Front wall: of the front and back walls (0–1, 2–3), the one nearer the road.
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], dTo = p => { let v = Infinity; for (let i = 0; i < d.pts.length - 1; i++) { const a = d.pts[i], b = d.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); v = Math.min(v, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])); } return v; };
      const [p, q] = m.rd ? (dTo(mid(P[0], P[1])) <= dTo(mid(P[2], P[3])) ? [P[0], P[1]] : [P[2], P[3]]) : [0, 1, 2, 3].map(i => [P[i], P[(i + 1) % 4]]).sort((x, y) => dTo(mid(...x)) - dTo(mid(...y)))[0], f = mid(p, q);      // on its own: whichever wall faces the road
      const tl = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, tx = (q[0] - p[0]) / tl, ty = (q[1] - p[1]) / tl;
      let ux = f[0] - c[0], uy = f[1] - c[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
      const sk0 = !m.rd && m.dwA ? m.dwA * Math.PI / 180 : 0, ca = Math.cos(sk0), sa = Math.sin(sk0);      // a home on its own: the drive turned off square (its sides run at the angle; it still meets the road)
      // On its own: front wall to the back of the curb (or of the stalls along that side), straight out from the wall.
      const drv = m.rd ? m.drv : Math.round((dTo(f) - (d.w || 24) * ft / 2 - pkExt(d, side)) / ft * 10) / 10;
      if (!(drv > 0)) { C.m.set(m.id, null); return null; }
      const sw = Number.isFinite(homeTypeOf(m.home)?.dwW) ? homeTypeOf(m.home).dwW : PARK_DEFAULTS.stallW, W = nSp * sw * ft / 2, Ln = drv * ft;      // width per space: the type's, else the usual 9 ft
      const vx = ux * ca - uy * sa, vy = ux * sa + uy * ca, Ls = Ln / Math.max(0.5, ca);
      const poly = [[f[0] - tx * W, f[1] - ty * W], [f[0] + tx * W, f[1] + ty * W], [f[0] + tx * W + vx * Ls, f[1] + ty * W + vy * Ls], [f[0] - tx * W + vx * Ls, f[1] - ty * W + vy * Ls]];
      const short = drv < PARK_DEFAULTS.stallL - 1e-6, blocked = !!pkOf(d, side) && !!m.rd;     // on its own the drive meets the stalls' back edge
      R = { poly, len: drv, side, short, blocked, n: short || blocked ? 0 : nSp, sf: nSp * sw * drv, rd: d.id };
    }
    C.m.set(m.id, R);
    return R;
  }
  /**
   * Porch (front) and deck (back) of a home from its type: full width, the type's depth (ft). Front = the width wall nearer the
   * nearest road (its own road for a home in a row), else wall 0–1. [{ kind: 'porch' | 'deck', poly, sf }] (cached per sketch version).
   */
  function porchesOf(m) {
    if (!(m.home && m.prm?.pts?.length === 4)) return [];
    const T = homeTypeOf(m.home); if (!(T?.porch > 0 || T?.deck > 0)) return [];
    const C = sk.pcC?.ver === sk.ver ? sk.pcC : (sk.pcC = { ver: sk.ver, m: new Map() });
    if (C.m.has(m.id)) return C.m.get(m.id);
    const P = m.prm.pts, c = centroid(P), ft = perFt(), mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const segD = (q, p) => { let v = Infinity; for (let i = 0; i < q.pts.length - 1; i++) { const a = q.pts[i], b = q.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); v = Math.min(v, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])); } return v; };
    const d = m.rd ? sk.model.drives.find(q => q.id === m.rd) : sk.model.drives.filter(q => q.pts.length > 1).map(q => [q, segD(q, c)]).filter(x => x[1] < 400 * ft).sort((x, y) => x[1] - y[1])[0]?.[0];
    let fr = [P[0], P[1]], bk = [P[2], P[3]];
    const cm = T.front === 'com' ? commonsNear(c) : null;                 // the type's porch faces the nearest commons
    if (cm) { const q = cm, d0 = Math.hypot(...[0, 1].map(k => mid(P[0], P[1])[k] - q[k])), d1 = Math.hypot(...[0, 1].map(k => mid(P[2], P[3])[k] - q[k])); if (d1 < d0) [fr, bk] = [bk, fr]; }
    else if (d?.pts.length > 1 && segD(d, mid(P[2], P[3])) < segD(d, mid(P[0], P[1]))) [fr, bk] = [bk, fr];
    const R = [];
    for (const [kind, w, dep] of [['porch', fr, T.porch], ['deck', bk, T.deck]]) {
      if (!(dep > 0)) continue;
      const f = mid(...w); let ux = f[0] - c[0], uy = f[1] - c[1]; const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul; const L = dep * ft;
      R.push({ kind, poly: [w[0], w[1], [w[1][0] + ux * L, w[1][1] + uy * L], [w[0][0] + ux * L, w[0][1] + uy * L]], sf: Math.hypot(w[1][0] - w[0][0], w[1][1] - w[0][1]) / ft * dep });
    }
    C.m.set(m.id, R);
    return R;
  }
  /** Stalls along the straight runs of a road, clear of its ends, cul-de-sac, other roads (and their turn radius) and lots: { bays, stalls, n: { L, R }, nb } (cached per sketch version). */
  function roadStalls(d) {
    const C = sk.rsC?.ver === sk.ver ? sk.rsC : (sk.rsC = { ver: sk.ver, m: new Map() });
    if (C.m.has(d.id)) return C.m.get(d.id);
    const R = { bays: [], stalls: [], n: { L: 0, R: 0 }, nb: { L: 0, R: 0 } }; C.m.set(d.id, R);
    if (!pkOf(d, 'L') && !pkOf(d, 'R')) return R;
    const ft = perFt(), hw = (d.w || 24) * ft / 2, cut = cutsOf(d), n = d.pts.length, bulb = d.culR > 0 ? d.culR * ft : 0, end = d.pts.at(-1);
    const others = sk.model.drives.filter(q => q !== d).map(q => ({ q, h: ((q.w || 24) / 2 + (q.r ?? 15)) * ft })), lots = sk.model.lots.map(l => shapeOf(l));
    const bad = P => others.some(({ q, h }) => P.some(p => q.pts.some((a, i) => { if (!i) return false; const o = q.pts[i - 1], dx = a[0] - o[0], dy = a[1] - o[1], l = Math.hypot(dx, dy) || 1, t = ((p[0] - o[0]) * dx + (p[1] - o[1]) * dy) / l; return t > 0 && t < l && Math.abs((p[0] - o[0]) * dy - (p[1] - o[1]) * dx) / l < h; }) || (q.culR > 0 && Math.hypot(p[0] - q.pts.at(-1)[0], p[1] - q.pts.at(-1)[1]) < q.culR * ft)))
      || lots.some(L => P.some(p => inPoly(L, ...p)) || L.some(p => inPoly(P, ...p))) || (bulb && P.some(p => Math.hypot(p[0] - end[0], p[1] - end[1]) < bulb + 2 * ft));
    for (const [side, sg] of [['L', 1], ['R', -1]]) {
      const K = pkOf(d, side); if (!K) continue;
      const pit = K.pitch * ft, dep = K.dep * ft, ln = K.lean * ft * (side === 'R' || d.oneWay ? 1 : -1);    // angled stalls lean with the traffic on their side
      for (let i = 0; i < n - 1; i++) {
        const a = d.pts[i], b = d.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / (L || 1), uy = (b[1] - a[1]) / (L || 1), nx = -uy * sg, ny = ux * sg;
        const m0 = i === 0 ? (cut[0] ? (d.r ?? 15) * ft : 0) : dep, m1 = i === n - 2 ? (cut[1] ? (d.r ?? 15) * ft : 0) : dep;      // clear of aprons and corners
        const cnt = Math.floor((L - m0 - m1 - Math.abs(ln)) / pit + 1e-6); if (cnt < 2) continue;
        const t0 = m0 + (L - m0 - m1 - Math.abs(ln) - cnt * pit) / 2 + Math.max(0, -ln), P = (t, o) => [a[0] + ux * t + nx * o, a[1] + uy * t + ny * o];
        let run = null; const close = () => { if (run && run.n > 1) { R.bays.push([P(run.t, hw - 0.05 * ft), P(run.t + run.n * pit, hw - 0.05 * ft), P(run.t + run.n * pit + ln, hw + dep), P(run.t + ln, hw + dep)]); R.stalls.push(...run.S); R.n[side] += run.n; R.nb[side]++; } run = null; };
        for (let k = 0; k < cnt; k++) {
          const t = t0 + k * pit, S = [P(t, hw), P(t + pit, hw), P(t + pit + ln, hw + dep), P(t + ln, hw + dep)];
          if (bad(S)) { close(); continue; }
          run ||= { t, n: 0, S: [] }; run.n++; run.S.push(S);
        }
        close();
      }
    }
    // Accessible spaces (ticked on the road): the count from PROWAG Table R211 over this road's stalls, spread along them.
    if (d.pkAda && R.stalls.length) { const N = R.stalls.length, q = r211(N); R.accReq = q; R.acc = new Set(Array.from({ length: q }, (_, i) => Math.floor((i + 0.5) * N / q))); }
    return R;
  }
  /** Minimum accessible on-street spaces, PROWAG (36 CFR 1190, 2023) Table R211, for n metered / designated spaces. */
  const r211 = n => n <= 0 ? 0 : n <= 25 ? 1 : n <= 50 ? 2 : n <= 75 ? 3 : n <= 100 ? 4 : n <= 150 ? 5 : n <= 200 ? 6 : Math.ceil(n * 0.04);
  /** Curbs as drawn (cached per sketch version): [{ d, type, pts }] — centrelines of the 6 in curb just outside each
   *  road's pavement, open where another road, a lot or a curb return takes over; the returns' own curbs follow their arc. */
  function curbRuns() {
    if (sk.curbC?.ver === sk.ver) return sk.curbC.R;
    const R = [], ft = perFt(), J = joins(), step = 4 * ft, lots = sk.model.lots.map(l => shapeOf(l)).map(P => ({ P, b: bbox(P) }));
    const inb = (b, p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];
    const bays = sk.model.drives.flatMap(d => roadStalls(d).bays), B = bays.map(P => ({ P, b: bbox(P) })), W = J.wedges.map(P => ({ P, b: bbox(P) })), D = sk.model.drives.map(d => { const b = bbox(d.pts), w = (d.w || 24) * ft / 2; return { d, w, b: [b[0] - w, b[1] - w, b[2] + w, b[3] + w], bulb: d.culR > 0 ? { c: d.pts.at(-1), r: d.culR * ft } : null }; });
    const open = (p, own, bulbOwn, ret) => (!ret && W.some(w => inb(w.b, p) && inPoly(w.P, ...p))) || lots.some(l => inb(l.b, p) && inPoly(l.P, ...p)) || B.some(l => inb(l.b, p) && inPoly(l.P, ...p))
      || D.some(q => (q.bulb && !(q.d === own && bulbOwn) && Math.hypot(p[0] - q.bulb.c[0], p[1] - q.bulb.c[1]) < q.bulb.r) || ((q.d !== own || bulbOwn) && inb(q.b, p) && q.d.pts.some((a, i) => i && distSeg(p, q.d.pts[i - 1], a) < q.w)));
    const lay = (P, d, type, bulbOwn, ret) => {
      let run = null;
      for (let i = 1; i < P.length; i++) {
        const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-9) continue;
        const n = Math.max(1, Math.ceil(L / step));
        for (let k = 0; k < n; k++) {
          const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n], q = [a[0] + (b[0] - a[0]) * (k + 1) / n, a[1] + (b[1] - a[1]) * (k + 1) / n];
          if (open([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], d, bulbOwn, ret)) { run = null; continue; }
          if (run) run.pts.push(q); else R.push(run = { d, type, pts: [p, q] });
        }
      }
    };
    for (const d of sk.model.drives) {
      const w = (d.w || 24) * ft / 2 + 0.25 * ft;
      for (const [k, sg] of [['curbL', 1], ['curbR', -1]]) if ((d[k] || 'cg') !== 'none') lay(offsetLine(d.pts, w * sg), d, d[k] || 'cg', false);
      for (const P of roadStalls(d).bays) { const [a, b, c, e] = P, o = offsetLine([a, e, c, b], (area2(P) > 0 ? 1 : -1) * 0.25 * ft); lay(o, d, 'cg', true); }
      if (d.culR > 0 && (d.curbL || 'cg') !== 'none') { const c = d.pts.at(-1), r = d.culR * ft + 0.25 * ft; lay(Array.from({ length: 73 }, (_, i) => [c[0] + r * Math.cos(i * Math.PI / 36), c[1] + r * Math.sin(i * Math.PI / 36)]), d, d.curbL || 'cg', true); }
    }
    if (sk.model.drives.some(d => (d.curbL || 'cg') !== 'none' || (d.curbR || 'cg') !== 'none')) for (const P of J.wedges) if (P.length > 3) lay(P.slice(1), null, 'cg', false, true);
    sk.curbC = { ver: sk.ver, R };
    return R;
  }
  const area2 = P => P.reduce((a, p, i) => { const q = P[(i + 1) % P.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const islandShape = (P, r) => roundPoly(P, (r ?? 3) * perFt());
  /** An outline with its rounded corners (o.rad: { corner index: radius }). Free islands round every corner by o.r (3) unless set. */
  function shapeOf(o, kind) {
    const def = kind === 'island' ? (o.r ?? 3) : 0;
    if (!def && !(o.rad && Object.keys(o.rad).length)) return o.pts;
    return roundEach(o.pts, i => (o.rad?.[i] ?? def) * perFt());
  }
  function nearestMass(l) {
    const c = centroid(l.pts);
    let best = null, bd = Infinity;
    for (const m of sk.model.masses) { if (info(m).sheet) continue; const mc = info(m).c, d = Math.hypot(mc[0] - c[0], mc[1] - c[1]); if (d < bd) { bd = d; best = mc; } }
    return best;
  }
  /** Property line's setback line: each edge moved inward by its own setback (ft; blank = the line's). null if it collapses. */
  /** The setback line inside a property line: its own setbacks per edge, or S ft on every edge (a building type's own setback). */
  function sbLine(o, S) {
    const P = o.pts, n = P.length; if (n < 3) return null;
    const dOf = i => (S != null ? S : o.sbE?.[i] ?? o.sb ?? 0) * perFt();
    if (![...Array(n).keys()].some(i => dOf(i) > 0)) return P;
    let a2 = 0; for (let i = 0, j = n - 1; i < n; j = i++) a2 += P[j][0] * P[i][1] - P[i][0] * P[j][1];
    const sg = a2 > 0 ? 1 : -1, out = [];
    const Ln = i => { const p = P[i], q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy) || 1, d = dOf(i); return { p: [p[0] - dy / len * sg * d, p[1] + dx / len * sg * d], dx, dy }; };
    for (let i = 0; i < n; i++) {
      const A = Ln((i - 1 + n) % n), B = Ln(i), den = A.dx * B.dy - A.dy * B.dx;
      if (Math.abs(den) < 1e-9) { out.push(B.p); continue; }
      const t = ((B.p[0] - A.p[0]) * B.dy - (B.p[1] - A.p[1]) * B.dx) / den;
      out.push([A.p[0] + A.dx * t, A.p[1] + A.dy * t]);
    }
    let b2 = 0; for (let i = 0, j = n - 1; i < n; j = i++) b2 += out[j][0] * out[i][1] - out[i][0] * out[j][1];
    return Math.sign(b2) === Math.sign(a2) && Math.abs(b2) > 1e-6 ? out : null;
  }
  /** Buildings (homes, shared buildings, blocks) not wholly inside a property line's setback line: Set of ids. Off with no property line. */
  function overSetback() {
    const B = sk.model.bounds || [];
    if (!B.length) return new Set();
    if (sk.sbC?.ver === sk.ver) return sk.sbC.set;
    const L = B.map(o => ({ o, s: sbLine(o), by: new Map() })), out = new Set();
    for (const m of sk.model.masses) {
      const F = info(m).sheet ? null : outline(m); if (!F?.length) continue;
      const c = centroid(F), q = L.find(x => inPoly(x.o.pts, ...c)), S = typeSb(m);
      const s2 = q && (S == null ? q.s : q.by.has(S) ? q.by.get(S) : (q.by.set(S, sbLine(q.o, S)), q.by.get(S)));
      if (!q || !s2 || F.some(p => !inPoly(s2, ...p))) out.add(m.id);
    }
    sk.sbC = { ver: sk.ver, set: out };
    return out;
  }
  /** A building type's own setback from the property line (ft), if it has one: it stands in for the property's setbacks. */
  const typeSb = m => { const T = m.home ? homeTypeOf(m.home) : m.shared ? sharedOf(m.shared) : null; return Number.isFinite(T?.sb) ? T.sb : null; };
  /** Area inside the property lines (sf), or 0 with none. */
  const boundSf = () => (sk.model.bounds || []).reduce((a, o) => a + area(o.pts) * sfPerNative2(), 0);
  /** Homes whose centre is farther than the set hydrant reach (ft, straight line) from every hydrant: Set of ids. Off when no reach is set. */
  function homesOutOfReach() {
    const R = sk.model.fhReach;
    if (!(R > 0)) return new Set();
    const F = (sk.model.upts || []).filter(u => u.st === 'hydrant').map(u => u.pts[0]), lim = R * perFt(), out = new Set();
    for (const m of sk.model.masses) {
      if (!m.home || !m.prm?.pts) continue;
      const P = m.prm.pts, c = [P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length];
      if (!F.some(f => Math.hypot(f[0] - c[0], f[1] - c[1]) <= lim)) out.add(m.id);
    }
    return out;
  }
  /** Homes closer than the set separation (ft, edge to edge) to another home: Set of ids. Off when no separation is set. */
  function homesTooClose() {
    const sep = sk.model.homeSep;
    if (!(sep > 0)) return new Set();
    if (sk.sepC?.ver === sk.ver && sk.sepC.sep === sep) return sk.sepC.set;
    const H = sk.model.masses.filter(m => m.home && m.prm?.pts), lim = sep * perFt(), out = new Set();
    const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]); };
    const polyD = (P, Q) => { let d = Infinity; for (const p of P) for (let i = 0; i < Q.length; i++) d = Math.min(d, segD(p, Q[i], Q[(i + 1) % Q.length])); for (const q of Q) for (let i = 0; i < P.length; i++) d = Math.min(d, segD(q, P[i], P[(i + 1) % P.length])); return d; };
    const bb = P => [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))];
    const B = H.map(m => bb(m.prm.pts));
    for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) {
      const a = B[i], b = B[j];
      if (a[0] - lim > b[2] || b[0] - lim > a[2] || a[1] - lim > b[3] || b[1] - lim > a[3]) continue;
      if (polyD(H[i].prm.pts, H[j].prm.pts) < lim - 1e-6) { out.add(H[i].id); out.add(H[j].id); }
    }
    sk.sepC = { ver: sk.ver, sep, set: out };
    return out;
  }
  /** Spaces one home needs: its type's own figure if set, else a per-unit ratio counts it as one unit. */
  function homeSpaces(m, r) {
    const T = homeTypeOf(m.home);
    if (Number.isFinite(T?.park)) return T.park;
    return r.mode === 'unit' ? (r.r || 0) : spacesFor(r, massGfa(m));
  }
  function stats() {
    const byUse = new Map();
    for (const m of sk.model.masses) byUse.set(m.use, (byUse.get(m.use) || 0) + massGfa(m));
    for (const o of sk.model.rvbs) if (o.gfa) byUse.set(o.use || 'office', (byUse.get(o.use || 'office') || 0) + o.gfa);
    let req = 0;
    const reqBy = [];
    // Per block, so a code's step-downs for large buildings apply to each building.
    const per = new Map();
    // A home is one dwelling unit: per-unit ratios count homes, not floor area ÷ average unit size.
    for (const m of sk.model.masses) { const r = sk.model.ratios[m.use]; if (!r) continue; per.set(m.use, (per.get(m.use) || 0) + (m.home ? homeSpaces(m, r) : spacesFor(r, massGfa(m)))); }
    for (const o of sk.model.rvbs) { const r = sk.model.ratios[o.use || 'office']; if (r && o.gfa) per.set(o.use || 'office', (per.get(o.use || 'office') || 0) + spacesFor(r, o.gfa)); }
    for (const [use, n] of per) { req += n; reqBy.push([use, n]); }
    let prov = 0, acc = 0, van = 0, accReq = 0, short = 0;
    for (const l of sk.model.lots) { const L = lotLayout(l); prov += L.total; acc += L.acc; van += L.van; accReq += L.required.acc; short += L.short; }
    let street = 0; for (const d of sk.model.drives) { const S = roadStalls(d), n = S.n; street += n.L + n.R; if (S.acc) { acc += S.acc.size; accReq += S.accReq; } } prov += street;
    let dwN = 0, dwShort = 0; for (const m of sk.model.masses) { const D = drivewayOf(m); if (D) { dwN += D.n; if (!D.n) dwShort++; } } prov += dwN;
    const down = sk.model.ratioSrc?.round === 'down';
    const homes = {}; let units = 0, beds = 0; const tooClose = homesTooClose().size;
    for (const m of sk.model.masses) if (m.home) { homes[m.home] = (homes[m.home] || 0) + 1; units++; beds += homeTypeOf(m.home)?.beds || 0; }
    return { street, dwN, dwShort, units, homes, beds, tooClose, sepSet: sk.model.homeSep > 0, fhOut: homesOutOfReach().size, fhSet: sk.model.fhReach > 0, sbOut: overSetback().size, sbSet: (sk.model.bounds || []).length > 0, boundSf: boundSf(), byUse, gfa: [...byUse.values()].reduce((a, v) => a + v, 0), req: down ? Math.floor(req + 1e-9) : Math.ceil(req - 1e-9), reqBy, prov, acc, van, accReq, short };
  }

  // ---------------------------------------------------------------- undo / change
  const SAVED = ['masses', 'lots', 'islands', 'drives', 'notes', 'walks', 'plants', 'trees', 'rvbs', 'utils', 'upts', 'dims', 'bounds', 'tprot', 'views'];
  const SAVEDO = ['dg', 'paint'];                    // diagram colours: undoable too
  function snapshot() { return JSON.stringify(Object.fromEntries([...SAVED, ...SAVEDO, 'homeTypes', 'sharedTypes', 'tl', 'species'].map(k => [k, sk.model[k]]))); }
  /** Take back a before() that led to no change. */
  function unBefore() { sk.undo.pop(); ctx.onUnBefore?.(); }
  function before() { ctx.onBefore?.(); sk.undo.push(snapshot()); if (sk.undo.length > 80) sk.undo.shift(); sk.redo.length = 0; }
  function restore(s) { const o = JSON.parse(s); for (const k of SAVED) sk.model[k] = o[k] || []; sk.model.dg = o.dg || { ...DG0 }; sk.model.paint = o.paint || {}; if (o.homeTypes) sk.model.homeTypes = o.homeTypes; if (o.tl) sk.model.tl = o.tl; sk.model.species = o.species || []; if (o.sharedTypes) sk.model.sharedTypes = o.sharedTypes; if (sk.sel && !findSel()) sk.sel = null; changed(); }
  function changed(soft = false) {
    sk.ver++;
    follow();
    for (const d of sk.model.dims || []) if (d.refs?.some(Boolean)) d.pts = dimPts(d).map(p => [...p]);
    draw(); panel(); card(); live();
    ctx.onNumbers?.();                             // the numbers strip: right away, not after the soft delay
    clearTimeout(sk.saveT);
    sk.saveT = setTimeout(save, 400);
    if (!soft) ctx.onChange?.();
    else { clearTimeout(sk.softT); sk.softT = setTimeout(() => ctx.onChange?.(), 150); }
  }
  /** Quick refresh of the 3D blocks while dragging (the full rebuild waits until the drag pauses). */
  function live() { if (!sk.v3 || sk.liveQ) return; sk.liveQ = requestAnimationFrame(() => { sk.liveQ = 0; ctx.onLive?.(); }); }
  function dragged() { sk.ver++; follow(); draw(); panel(); live(); clearTimeout(sk.softT); sk.softT = setTimeout(() => ctx.onChange?.(), 160); }
  async function save() { if (sk.key) await ctx.idb.set(sk.key, sk.model).catch(() => {}); }
  const findSel = () => (sk.sel ? list(sk.sel.kind)?.find(o => o.id === sk.sel.id) : null);

  // ---------------------------------------------------------------- site
  /** Older saves: blocks were outlines with floors → preset solids. */
  function migrate(m) {
    for (const k of SAVED) if (!m[k]) m[k] = [];
    for (const b of m.masses) {
      if (b.v) continue;
      b.prm = { pts: b.pts, floors: b.floors || 3, court: b.court || 0, step: b.step || null, roof: b.roof || null };
      for (const k of ['pts', 'floors', 'court', 'step', 'roof']) delete b[k];
      regen(b);
    }
    m.v = 3;
  }
  async function onSite(site, pending) {
    sk.site = site; sk.sel = null; sk.draw = null; sk.op = null; bar.hidden = !sk.active || !site; sk.layouts.clear(); sk.infos.clear(); sk.undo = []; sk.redo = [];
    if (!site) { sk.key = null; sk.model = blank(); draw(); panel(); return; }
    const b = site.box;
    sk.key = `sketch:${site.zone.code}:${[b.xmin, b.ymin, b.xmax, b.ymax].map(v => Math.round(v / 10)).join(',')}`;
    let m = pending || await ctx.idb.get(sk.key).catch(() => null);
    if (!m || !m.masses) m = blank();
    if (!m.scheme) m.scheme = JSON.parse(JSON.stringify(BUILTIN_SCHEMES[0]));
    if (!m.ratios) m.ratios = JSON.parse(JSON.stringify(DEFAULT_RATIOS));
    m.dg = { ...DG0, ...m.dg }; if (!m.paint) m.paint = {};
    migrate(m);
    sk.model = m;
    if (pending) save();
    jurisdiction(site);
    sk.ver++;
    draw(); panel(); ctx.onChange?.();
  }

  // ---------------------------------------------------------------- parking ratios from the site's jurisdiction
  /** Look up the city the site is in; use its code's ratios unless this project's ratios were edited by hand. */
  async function jurisdiction(site) {
    sk.jur = { loading: true };
    let place = null, err = null;
    try { place = await ctx.jurisdiction?.(site); } catch (e) { err = e; }
    if (sk.site !== site) return;
    const code = place ? codeFor(place) : null;
    sk.jur = { place, code, err };
    const src = sk.model.ratioSrc;
    if (code && !src?.edited && src?.id !== code.id) applyCode(code);
    else if (!code && !src) sk.model.ratioSrc = { id: null };
    panel();
  }
  function applyCode(code) {
    for (const [use, R] of Object.entries(code.uses)) {
      const cur = sk.model.ratios[use] || {};
      sk.model.ratios[use] = { mode: R.mode, r: R.r ?? 0, unitSf: cur.unitSf || (use === 'hospitality' ? 450 : 900), ...(R.tiers ? { tiers: R.tiers } : {}), ...(R.r == null ? { need: true } : {}) };
    }
    sk.model.ratioSrc = { id: code.id, round: code.round, checked: code.checked };
    $('sk-ratios') && ($('sk-ratios').dataset.html = '');
    changed(true);
  }
  const ST = { '05': 'AR', Arkansas: 'AR' };
  const jurName = () => { const p = sk.jur?.place; const st = p && (ST[p.stateFips] || ST[p.stateName]); return p?.name ? `${p.name}${st ? `, ${st}` : ''}` : null; };

  // ---------------------------------------------------------------- views: the map, or the 3D view
  const canvas = document.createElement('canvas');
  canvas.className = 'sketch-canvas'; canvas.hidden = true;
  map.getContainer().appendChild(canvas);
  const toS = (M, p) => ctx.toScreen(M, p[0], p[1]);
  /** Screen position of a native point at output elevation z (map: z ignored). null = behind the 3D camera. */
  function scr(p, z) {
    if (sk.v3) return sk.v3.project(p[0], p[1], z ?? zGround(p));
    return toS(sk.fm ? (sk.fa ||= ctx.affine(sk.site)) : ctx.affine(sk.site), p);     // one affine per frame
  }
  const host = () => (sk.v3 ? sk.v3.el : map.getContainer());
  const visible = () => (sk.v3 ? sk.active : showOnMap());
  /** Blocks and lots show on the map in the Sketch tab and on the Existing site tab, and under the grading tools in Site design. */
  function showOnMap() { return sk.active || ctx.mode() === 'existing' || ctx.mode() === 'design'; }
  /** Elevation at which a selection's handles sit. */
  function handleZ(kind, o) {
    if (!sk.v3) return () => 0;
    if (kind === 'mass') {
      const st = o.prm?.step, h = o.prm ? (st?.at > 0 ? st.at : o.prm.floors) * o.ftf : 0, z = massBase(o) + h / ex3() + 0.2;
      return () => z;
    }
    return p => zGround(p) + 0.2;
  }

  function draw() { sk.fm = new Map(); sk.fa = null; try { return draw0(); } finally { sk.fm = null; sk.fa = null; } }
  function draw0() {
    const el = host(), dpr = window.devicePixelRatio || 1;
    const W = el.clientWidth, H = el.clientHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    }
    const g = canvas.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, canvas.width, canvas.height);
    if (!sk.site || !visible()) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (sk.v3) drawLabels3d(g); else { drawGrid(g); drawPlan(g); }
    drawDims(g);
    canvas.classList.toggle('under', !sk.v3 && !sk.active && ctx.mode() === 'design');
    if (!sk.active) return;                       // the plan only: nothing to pick or edit from here
    if (diagramOn()) { drawNotes(g); drawNoteSel(g); drawNoteDraft(g); drawSnap(g); return; }
    drawSelection(g);
    drawGroup(g);
    drawEdgeDims(g);
    drawEdgeHover(g);
    drawRadiusHover(g);
    drawHover(g);
    drawInProgress(g);
    drawHomeGhost(g);
    drawDimDraft(g);
    drawOp(g);
    drawSnap(g);
    if (sk.lastMove?.at && sk.typed && !sk.draw) tag(g, [sk.lastMove.at[0] + 16, sk.lastMove.at[1] + 22], `⌨ ${sk.typed}`);
  }
  /** Screen path of a ring (null if any corner is behind the camera). */
  function sPath(g, P, zf, close = true, begin = true) {
    const Q = P.map(p => scr(p, zf ? zf(p) : undefined));
    if (Q.some(q => !q)) return false;
    if (begin) g.beginPath();
    Q.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    if (close) g.closePath();
    return true;
  }
  /** Screen path of a solid's face (outline + holes). */
  function facePath(g, m, fi) {
    g.beginPath();
    for (const L of SO.faceLoops(m, fi)) {
      const Q = L.map(i => P3(m, m.v[i]));
      if (Q.some(q => !q)) return false;
      Q.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.closePath();
    }
    return true;
  }
  // ---------------------------------------------------------------- a building brought in from Revit
  // { id, name, at, how, gfa, floors, use, origin: [x, y, z] (native XY, output Z), buckets: [{ mat, pos (base64 Float32
  //   offsets from origin, 9 per triangle) }], materials: [{ name, rgb, render, opacity, shine, tex, mime, sx, sy (native) }] }
  const b64f32 = b64 => { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return new Float32Array(u8.buffer); };
  /** Decoded triangles (absolute), up-facing ones for plan / picking, a height raster for shadows. Cached. */
  function rvInfo(o) {
    const c = sk.rvCache?.get(o.id); if (c && c.o === o) return c.I;
    const [ox, oy, oz] = o.origin, buckets = o.buckets.map(b => { const a = b64f32(b.pos); for (let i = 0; i < a.length; i += 3) { a[i] += ox; a[i + 1] += oy; a[i + 2] += oz; } return { mat: b.mat, pos: a }; });
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    const up = [];
    for (const b of buckets) {
      const a = b.pos;
      for (let i = 0; i < a.length; i += 9) {
        for (let k = 0; k < 9; k += 3) { const x = a[i + k], y = a[i + k + 1], z = a[i + k + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
        // Up-facing (plan): normal z of the triangle in native XY / output Z (scaled to native).
        const ux = a[i + 3] - a[i], uy = a[i + 4] - a[i + 1], uz = (a[i + 5] - a[i + 2]) * kz(), vx = a[i + 6] - a[i], vy = a[i + 7] - a[i + 1], vz = (a[i + 8] - a[i + 2]) * kz();
        const nz = ux * vy - uy * vx, nl = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, nz);
        if (nl > 0 && nz / nl > 0.25) up.push({ mat: b.mat, p: [a[i], a[i + 1], a[i + 3], a[i + 4], a[i + 6], a[i + 7]], z: (a[i + 2] + a[i + 5] + a[i + 8]) / 3, za: [a[i + 2], a[i + 5], a[i + 8]] });
      }
    }
    up.sort((p, q) => p.z - q.z);
    // Height raster (top surface), 2 ft cells, for sun / shadow.
    const cs = 2 * perFt(), nx = Math.max(1, Math.ceil((x1 - x0) / cs) + 1), ny = Math.max(1, Math.ceil((y1 - y0) / cs) + 1), H = new Float32Array(nx * ny).fill(NaN);
    if (nx * ny < 4e6) for (const t of up) {
      const [ax, ay, bx, by, cx, cy] = t.p, den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-12) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / cs)), i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx, cx) - x0) / cs));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - y0) / cs)), j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by, cy) - y0) / cs));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + i * cs, py = y0 + j * cs, w1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den, w2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den, w3 = 1 - w1 - w2;
        if (w1 < -0.02 || w2 < -0.02 || w3 < -0.02) continue;
        const z = w1 * t.za[0] + w2 * t.za[1] + w3 * t.za[2], q = j * nx + i; if (!(H[q] >= z)) H[q] = z;
      }
    }
    const roofAt = (x, y) => { const i = Math.round((x - x0) / cs), j = Math.round((y - y0) / cs); return i < 0 || j < 0 || i >= nx || j >= ny ? NaN : H[j * nx + i]; };
    const I = { buckets, up, bb: [x0, y0, x1, y1], zmin: z0, zmax: z1, roofAt };
    (sk.rvCache ||= new Map()).set(o.id, { o, I });
    return I;
  }
  /** Where a Revit building landed relative to the site: off the site or off the ground → a note and a fix button. */
  function rvWhere(o) {
    const I = rvInfo(o), [x0, y0, x1, y1] = I.bb, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, box = ctx.siteBox?.(), out = [];
    if (box && (cx < box.xmin || cx > box.xmax || cy < box.ymin || cy > box.ymax)) {
      const bx = (box.xmin + box.xmax) / 2, by = (box.ymin + box.ymax) / 2, d = Math.hypot(cx - bx, cy - by) / perFt();
      const dir = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((Math.atan2(cx - bx, cy - by) * 180 / Math.PI + 360) % 360) / 45) % 8];
      out.push(`<div class="skc-row skc-warn">It landed ${Math.round(d).toLocaleString()} ft ${dir} of the site — the building isn't where the site sits in that Revit model (check the Project Base Point / placement there).<button type="button" data-k="rv-fit">Move it onto the site</button></div>`);
    }
    const g = Math.min(...[[cx, cy], [x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => zGround(p))), dz = (I.zmin - g) / outPerFt();
    if (Number.isFinite(dz) && Math.abs(dz) > 10) out.push(`<div class="skc-row skc-warn">Its lowest point is ${Math.round(Math.abs(dz)).toLocaleString()} ft ${dz > 0 ? 'above' : 'below'} the ground there${dz < 0 ? ' (hidden underground)' : ''} — the model's levels don't match the site's elevations.<button type="button" data-k="rv-ground">Set it on the ground</button></div>`);
    return out.join('');
  }
  const rvMatColor = (o, mi) => { const m = o.materials[mi] || {}, c = m.render || m.rgb || [200, 200, 200]; return `rgb(${c[0]},${c[1]},${c[2]})`; };
  function drawRevit(g) {
    for (const o of sk.model.rvbs) {
      const I = rvInfo(o), sel = sk.sel?.id === o.id, dg = diagramOn(), dcol = dg ? paintOr(`r:${o.id}`) : null;
      for (const t of I.up) {
        const a = scr([t.p[0], t.p[1]]), b = scr([t.p[2], t.p[3]]), c = scr([t.p[4], t.p[5]]); if (!a || !b || !c) continue;
        g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(...c); g.closePath();
        g.fillStyle = dcol || rvMatColor(o, t.mat); g.fill(); g.strokeStyle = g.fillStyle; g.lineWidth = 0.6; g.stroke();
      }
      const [x0, y0, x1, y1] = I.bb;
      if (sel) { sPath(g, [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); g.setLineDash([6, 4]); g.strokeStyle = ORANGE; g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
    }
  }
  const rvHit = xy => sk.model.rvbs.find(o => { const I = rvInfo(o), [x0, y0, x1, y1] = I.bb; if (xy[0] < x0 || xy[0] > x1 || xy[1] < y0 || xy[1] > y1) return false; return I.up.some(t => inPoly([[t.p[0], t.p[1]], [t.p[2], t.p[3]], [t.p[4], t.p[5]]], ...xy)); });
  /** Triangles by material for the 3D view (absolute native XY, output Z). */
  function revit3d() {
    return sk.model.rvbs.map(o => { const I = rvInfo(o); return { id: o.id, buckets: I.buckets, materials: o.materials, zmin: I.zmin, paint: diagramOn() ? paintOr(`r:${o.id}`) : null }; });
  }
  function drawPlan(g) {
    const M = ctx.affine(sk.site), px = M.scale;                 // screen px per native unit
    const path = (P, close = true) => sPath(g, P, null, close);
    const green = colorOf(scheme(), 'green');
    // Property lines (phantom line) and their setback lines.
    for (const o of sk.model.bounds || []) {
      const sel = sk.sel?.id === o.id, S = sbLine(o);
      if (S && S !== o.pts && path(S)) { g.setLineDash([6, 4]); g.lineWidth = 1.5; g.strokeStyle = 'rgba(244,63,94,0.75)'; g.stroke(); g.setLineDash([]); }
      if (!path(o.pts)) continue;
      g.lineWidth = 5; g.strokeStyle = 'rgba(255,255,255,0.55)'; g.stroke();
      g.setLineDash([18, 4, 3, 4, 3, 4]); g.lineWidth = sel ? 3 : 2.2; g.strokeStyle = sel ? ORANGE : '#e11d48'; g.stroke(); g.setLineDash([]);
    }
    // Planting beds and sidewalks sit under everything else.
    for (const pl of sk.model.plants) {
      const plS = shapeOf(pl);
      if (!path(plS)) continue;
      const LS = lsOf(pl), lsCol = LS.color && !(diagramOn() && sk.model.paint?.[`g:${pl.id}`]) ? LS.color : siteColor(`g:${pl.id}`, 'green');
      g.fillStyle = lsCol; g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
      if (LS.id !== 'bed') {
        if (LS.fence) { path(plS); g.setLineDash([2, 3]); g.lineWidth = 2.5; g.strokeStyle = 'rgba(60,50,40,0.9)'; g.stroke(); g.setLineDash([]); }
        path(plS); g.strokeStyle = sk.sel?.id === pl.id ? ORANGE : 'rgba(40,40,40,0.6)'; g.lineWidth = sk.sel?.id === pl.id ? 2.5 : 1; g.stroke();
        if (showTags()) { const q = scr(centroid(plS)); if (q) { g.font = 'bold 10px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.8)'; g.strokeText(LS.label, q[0], q[1]); g.lineJoin = 'miter'; g.fillStyle = '#1f2937'; g.fillText(LS.label, q[0], q[1]); } }
        continue;
      }
      g.save(); g.clip(); g.strokeStyle = 'rgba(20,83,45,0.35)'; g.lineWidth = 1;          // a light stipple of shrubs
      const bb = bbox(pl.pts), st = Math.max(6 / px, 6 * perFt());
      for (let x = bb[0]; x < bb[2]; x += st) for (let y = bb[1] + ((x / st) % 2) * st / 2; y < bb[3]; y += st) { const q = scr([x, y]); if (q) { g.beginPath(); g.arc(q[0], q[1], Math.max(1.2, st * px * 0.18), 0, Math.PI * 2); g.stroke(); } }
      g.restore();
      path(plS); g.strokeStyle = sk.sel?.id === pl.id ? ORANGE : 'rgba(20,83,45,0.85)'; g.lineWidth = sk.sel?.id === pl.id ? 2.5 : 1.2; g.stroke();
    }
    for (const w of sk.model.walks) {
      if (!path(w.pts, false)) continue;
      g.lineJoin = 'round'; g.lineCap = 'butt';
      g.lineWidth = (w.w || 5) * perFt() * px + 2; g.strokeStyle = sk.sel?.id === w.id ? ORANGE : 'rgba(90,84,74,0.9)'; g.stroke();
      path(w.pts, false); g.lineWidth = (w.w || 5) * perFt() * px; g.strokeStyle = surfOf(w).color && !(diagramOn() && sk.model.paint?.[`w:${w.id}`]) ? surfOf(w).color : siteColor(`w:${w.id}`, 'plaza'); g.stroke();
      g.lineJoin = 'miter';
      if (w.grade) {          // graded walk: an arrow down the slope at its middle, with the slope
        const i = Math.floor((w.pts.length - 1) / 2), a = w.pts[i], b = w.pts[i + 1], q0 = scr(a), q1 = scr(b);
        if (q0 && q1) { const mx = (q0[0] + q1[0]) / 2, my = (q0[1] + q1[1]) / 2, L = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1, ux = (q1[0] - q0[0]) / L, uy = (q1[1] - q0[1]) / L;
          g.beginPath(); g.moveTo(mx - ux * 14, my - uy * 14); g.lineTo(mx + ux * 14, my + uy * 14); g.moveTo(mx + ux * 14 - ux * 6 - uy * 5, my + uy * 14 - uy * 6 + ux * 5); g.lineTo(mx + ux * 14, my + uy * 14); g.lineTo(mx + ux * 14 - ux * 6 + uy * 5, my + uy * 14 - uy * 6 - ux * 5);
          g.strokeStyle = '#1f2937'; g.lineWidth = 2; g.stroke();
          label(g, [mx, my - 12], `${{ max: '≤ ', min: '≥ ' }[w.grade.mode] || ''}${w.grade.slope ?? 2}%`, ''); }
      }
      if (sk.sel?.id === w.id) { const q = scr(w.pts[0]); if (q) { g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(15,23,42,.85)'; g.beginPath(); g.arc(q[0], q[1] - 14, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillText('S', q[0], q[1] - 14); } }
    }
    for (const l of sk.model.lots) {
      const L = lotLayout(l), sel = sk.sel?.id === l.id;
      const lc = siteColor(`l:${l.id}`, 'lot');
      const lS = shapeOf(l);
      path(lS); g.fillStyle = lc; g.fill();                       // solid paving: hides the aerial under the lot
      if (l.setback > 0 && L.inner?.length > 2) { path(lS); g.save(); g.clip(); g.fillStyle = green; g.globalAlpha = 0.55; g.fill(); g.restore(); path(L.inner); g.fillStyle = lc; g.globalAlpha = 0.9; g.fill(); g.globalAlpha = 1; }
      for (const dp of L.drives || []) { path(dp); g.fillStyle = lc; g.fill(); }
      if (px * 9 * perFt() > 2.2) {   // stalls only when they're big enough to see
        g.lineWidth = 1; g.strokeStyle = colorOf(scheme(), 'stripe');
        for (const st of L.stalls) {
          if (st.acc) { path(st.pts); g.fillStyle = colorOf(scheme(), 'accessible'); g.fill(); g.strokeStyle = colorOf(scheme(), 'stripe'); g.stroke(); continue; }
          if (st.aisle) { path(st.pts); g.save(); g.clip(); g.strokeStyle = colorOf(scheme(), 'accessible'); g.lineWidth = 1; const [a] = st.pts.map(p => toS(M, p)); for (let d = -60; d < 60; d += 5) { g.beginPath(); g.moveTo(a[0] + d, a[1] - 40); g.lineTo(a[0] + d + 40, a[1] + 40); g.stroke(); } g.restore(); continue; }
          const q = st.pts.map(p => toS(M, p));        // two side lines and the back line, like striping
          g.beginPath(); g.moveTo(...q[0]); g.lineTo(...q[3]); g.lineTo(...q[2]); g.lineTo(...q[1]); g.stroke();
        }
      }
      for (const isl of L.islands || []) { path(islandShape(isl, l.islandR)); g.fillStyle = green; g.fill(); g.strokeStyle = 'rgba(20,83,45,0.6)'; g.lineWidth = 1; g.stroke(); }
      path(lS); g.lineWidth = sel ? 2.5 : 1.5; g.strokeStyle = sel ? ORANGE : 'rgba(30,41,59,0.85)'; g.stroke();
    }
    const J = joins();
    for (const d of sk.model.drives) {
      const w = (d.w || 24) * perFt();
      // Opaque, so the overlaps of short segments along a rounded bend don't show as seams.
      for (let i = 0; i < d.pts.length - 1; i++) { path(lanePoly(d.pts[i], d.pts[i + 1], w)); g.fillStyle = siteColor(`d:${d.id}`, 'lot'); g.fill(); }
      // Small bends (a rounded curve's chords): a disc at the joint closes the sliver on the outside.
      for (let i = 1; i < d.pts.length - 1; i++) {
        const A = d.pts[i - 1], B = d.pts[i], C = d.pts[i + 1], t = Math.abs(Math.atan2((B[0] - A[0]) * (C[1] - B[1]) - (B[1] - A[1]) * (C[0] - B[0]), (B[0] - A[0]) * (C[0] - B[0]) + (B[1] - A[1]) * (C[1] - B[1])));
        if (t > 0.3) continue;
        if (path(Array.from({ length: 16 }, (_, j) => [B[0] + w / 2 * Math.cos(j * Math.PI / 8), B[1] + w / 2 * Math.sin(j * Math.PI / 8)]))) { g.fillStyle = siteColor(`d:${d.id}`, 'lot'); g.fill(); }
      }
      const bulb = culBulb(d); if (bulb && path(bulb)) { g.fillStyle = siteColor(`d:${d.id}`, 'lot'); g.globalAlpha = 0.9; g.fill(); g.globalAlpha = 1; }
    }
    for (const d of sk.model.drives) {                    // stroked as runs, so the pieces of a curve join without gaps
      let run = null; const runs = [];
      for (const [a, b, ww] of roadWalks(d)) { if (run && Math.hypot(run.P.at(-1)[0] - a[0], run.P.at(-1)[1] - a[1]) < 1.5 * perFt()) run.P.push(b); else runs.push(run = { P: [a, b], ww }); }
      g.lineJoin = 'round'; for (const r of runs) if (path(r.P, false)) { g.lineWidth = r.ww * px; g.strokeStyle = colorOf(scheme(), 'plaza'); g.stroke(); }
      g.lineJoin = 'miter';
    }
    for (const m of sk.model.masses) for (const Q of porchesOf(m)) { if (!path(Q.poly)) continue; g.fillStyle = Q.kind === 'porch' ? '#d9c7a3' : '#b08a5a'; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(40,30,20,0.6)'; g.stroke(); }
    for (const m of sk.model.masses) { const D = drivewayOf(m); if (!D || !path(D.poly)) continue; g.fillStyle = siteColor(`d:${D.rd}`, 'lot'); g.fill(); if (!D.n) { g.lineWidth = 1.5; g.strokeStyle = '#ffb15c'; g.stroke(); } }
    for (const d of sk.model.drives) {
      const S = roadStalls(d); if (!S.bays.length) continue;
      for (const P of S.bays) { path(P); g.fillStyle = siteColor(`d:${d.id}`, 'lot'); g.fill(); }
      if (S.acc) for (const i of S.acc) { if (path(S.stalls[i])) { g.fillStyle = 'rgba(37,99,235,0.85)'; g.fill(); } }
      if (px * 8 * perFt() > 2) { g.lineWidth = 1; g.strokeStyle = colorOf(scheme(), 'stripe'); for (const st of S.stalls) { const q = st.map(p => toS(M, p)); g.beginPath(); g.moveTo(...q[0]); g.lineTo(...q[3]); g.moveTo(...q[1]); g.lineTo(...q[2]); g.stroke(); } }
    }
    for (const W of J.wedges) { path(W); g.fillStyle = colorOf(scheme(), 'lot'); g.globalAlpha = 0.9; g.fill(); g.globalAlpha = 1; }
    if (sk.model.drives.length) {
      g.lineWidth = Math.max(1.1, 0.5 * perFt() * px); g.lineJoin = 'round';
      for (const r of curbRuns()) if (path(r.pts, false)) { g.strokeStyle = r.type === 'ribbon' ? '#b9b4a8' : '#f1efe9'; g.stroke(); }
      g.lineJoin = 'miter';
    }
    for (const d of sk.model.drives) {
      if (!d.oneWay) { path(d.pts, false); g.setLineDash([8, 6]); g.strokeStyle = '#fde047'; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]); }
      else for (const ar of driveArrows(d)) { path(ar, false); g.strokeStyle = '#ffffff'; g.lineWidth = 2.2; g.stroke(); }
      if (sk.sel?.id === d.id) for (const [p, t] of [[d.pts[0], 'S'], [d.pts[d.pts.length - 1], 'E']]) { const q = scr(p); if (!q) continue; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(15,23,42,.85)'; g.beginPath(); g.arc(q[0], q[1] - 14, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillText(t, q[0], q[1] - 14); }
    }
    for (const [a, b] of J.cuts) { path([a, b], false); g.strokeStyle = '#ffffff'; g.lineWidth = 3; g.setLineDash([4, 3]); g.stroke(); g.setLineDash([]); }
    for (const isl of sk.model.islands) { path(shapeOf(isl, 'island')); g.fillStyle = siteColor(`i:${isl.id}`, 'green'); g.fill(); g.strokeStyle = sk.sel?.id === isl.id ? ORANGE : 'rgba(20,83,45,0.8)'; g.lineWidth = sk.sel?.id === isl.id ? 2.5 : 1.2; g.stroke(); }
    // Schematic utilities over the paving, so a main under a road still reads.
    for (const u of sk.model.utils || []) {
      if (!path(u.pts, false)) continue;
      const U = utilOf(u.ut), sel = sk.sel?.id === u.id;
      g.lineJoin = 'round'; g.lineCap = 'round';
      if (sel) { g.lineWidth = 7; g.strokeStyle = ORANGE; g.stroke(); path(u.pts, false); }
      g.setLineDash([10, 5]); g.lineWidth = 3; g.strokeStyle = U.color; g.stroke(); g.setLineDash([]);
      g.lineJoin = 'miter'; g.lineCap = 'butt';
      if (sel) for (const [p, m] of [[u.pts[0], 'S'], [u.pts.at(-1), 'E']]) { const e = scr(p); if (!e) continue; g.font = 'bold 11px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = 'rgba(15,23,42,.85)'; g.beginPath(); g.arc(e[0], e[1] - 14, 8, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.fillText(m, e[0], e[1] - 14); }
      const i = Math.floor((u.pts.length - 1) / 2), a = u.pts[i], b = u.pts[i + 1], q = a && b && scr([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      if (q && !sel) { g.font = 'bold 10px system-ui, sans-serif'; const G = gravity(u), t = `${U.code}${u.size ? ` ${u.size}"` : ''}${G ? ` ${G.slope.toFixed(2)}%` : ''}`, w = g.measureText(t).width + 8; g.fillStyle = G && (G.low || G.shallow) ? 'rgba(153,27,27,.95)' : 'rgba(15,23,42,.85)'; g.beginPath(); g.roundRect(q[0] - w / 2, q[1] - 8, w, 16, 4); g.fill(); g.fillStyle = G && (G.low || G.shallow) ? '#fff' : U.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, q[0], q[1] + 0.5); }
    }
    for (const r of services().runs) { if (!path([r.a, r.b], false)) continue; g.lineWidth = 1.4; g.strokeStyle = utilOf(r.ut).color; g.globalAlpha = 0.9; g.stroke(); g.globalAlpha = 1; }
    for (const st of sk.model.upts || []) {
      const q = scr(st.pts[0]); if (!q) continue;
      const S = structOf(st.st), col = utilOf(S.ut).color, sel = sk.sel?.id === st.id;
      g.beginPath(); g.arc(q[0], q[1], 7, 0, Math.PI * 2); g.fillStyle = '#ffffff'; g.fill(); g.lineWidth = sel ? 3.5 : 2.5; g.strokeStyle = sel ? ORANGE : col; g.stroke();
      g.beginPath(); g.arc(q[0], q[1], 2.5, 0, Math.PI * 2); g.fillStyle = col; g.fill();
      if (showTags()) { g.font = 'bold 9px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 3; g.lineJoin = 'round'; g.strokeStyle = 'rgba(15,23,42,.85)'; g.strokeText(S.code, q[0] + 9, q[1]); g.fillStyle = '#fff'; g.fillText(S.code, q[0] + 9, q[1]); g.lineJoin = 'miter'; }
    }
    for (const l of sk.model.lots) {
      if (!showTags()) break;
      const L = lotLayout(l), b = bbox(l.pts), a = scr([b[0], b[1]]), c = scr([b[2], b[3]]), small = a && c && Math.min(Math.abs(c[0] - a[0]), Math.abs(c[1] - a[1])) < 70;
      if (small && sk.sel?.id !== l.id) { const q = scr(centroid(l.pts)); if (q) { const t = String(L.total); g.font = 'bold 10px system-ui, sans-serif'; const w = g.measureText(t).width + 8; g.fillStyle = 'rgba(15,23,42,.85)'; g.beginPath(); g.roundRect(q[0] - w / 2, q[1] - 8, w, 16, 4); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, q[0], q[1] + 0.5); } continue; }   // small on screen: just the count
      label(g, scr(centroid(l.pts)), `${L.total} spaces`, L.acc ? `${L.acc} accessible${L.van ? ` (${L.van} van)` : ''}${L.short ? ` · ${L.short} short` : ''}` : '');
    }
    drawRevit(g);
    // Solids from above: their upward faces, lowest first, shaded a little by slope; roof and step lines show.
    const ms = sk.model.masses.slice().sort((a, b) => massTop(a) - massTop(b));
    const close = homesTooClose();
    for (const m of ms) if (close.has(m.id) && path(m.prm.pts)) { g.lineWidth = 6; g.strokeStyle = 'rgba(255,80,80,0.85)'; g.stroke(); }
    const over = overSetback();
    for (const m of ms) if (over.has(m.id) && path(outline(m))) { g.lineWidth = 5; g.strokeStyle = 'rgba(225,29,72,0.9)'; g.stroke(); }
    const far = homesOutOfReach();
    for (const m of ms) if (far.has(m.id) && path(m.prm.pts)) { g.lineWidth = 4; g.setLineDash([4, 3]); g.strokeStyle = 'rgba(255,80,80,0.95)'; g.stroke(); g.setLineDash([]); }
    if (sk.model.fhReach > 0) for (const st of sk.model.upts || []) {
      if (st.st !== 'hydrant') continue;
      const c = st.pts[0], r = sk.model.fhReach * perFt();
      if (path(Array.from({ length: 64 }, (_, j) => [c[0] + r * Math.cos(j * Math.PI / 32), c[1] + r * Math.sin(j * Math.PI / 32)]))) { g.setLineDash([6, 5]); g.lineWidth = 1.5; g.strokeStyle = 'rgba(47,111,224,0.9)'; g.stroke(); g.setLineDash([]); g.fillStyle = 'rgba(47,111,224,0.06)'; g.fill(); }
    }
    for (const m of ms) {
      const I = info(m), sel = sk.sel?.id === m.id, col = massColor(m);
      const up = m.f.map((_, fi) => ({ fi, n: SO.faceNormal(m, fi), z: SO.faceVerts(m, fi).reduce((a, i) => a + m.v[i][2], 0) / SO.faceVerts(m, fi).length }))
        .filter(o => o.n[2] > 0.05).sort((a, b) => a.z - b.z);
      for (const o of up) {
        if (!facePath(g, m, o.fi)) continue;
        g.fillStyle = col; g.globalAlpha = I.sheet ? 0.5 : 0.9; g.fill('evenodd');
        if (o.n[2] < 0.97) { g.fillStyle = o.n[1] > 0 || o.n[0] < 0 ? '#ffffff' : '#000000'; g.globalAlpha = 0.12; g.fill('evenodd'); }
        g.globalAlpha = 1; g.lineWidth = 1; g.strokeStyle = 'rgba(17,24,39,0.5)'; g.stroke();
      }
      const F = I.foot;
      if (F.length >= 3) {
        const P = m.prm?.pts || null;
        if (P) { path(P); g.lineWidth = sel ? 2.5 : 1.25; g.strokeStyle = sel ? ORANGE : 'rgba(17,24,39,0.85)'; if (I.sheet) g.setLineDash([6, 4]); g.stroke(); g.setLineDash([]); }
        else if (sel) for (const [a, b] of I.edges) if (m.v[a][2] < 1e-6 && m.v[b][2] < 1e-6) { g.beginPath(); g.moveTo(...scr(m.v[a])); g.lineTo(...scr(m.v[b])); g.lineWidth = 2.5; g.strokeStyle = ORANGE; g.stroke(); }
      }
    }
    for (const m of sk.model.masses) if (m.pad?.ratio === 0 && path(padPoly(m))) { g.lineWidth = 3; g.strokeStyle = 'rgba(63,63,70,0.95)'; g.stroke(); g.lineWidth = 1; g.strokeStyle = '#d4d4d8'; g.stroke(); }
    // Phase view: every item washed in its phase's colour (strip › Homes by phase).
    if (sk.phView && phases().length > 1) {
      g.save(); g.lineJoin = 'round'; g.lineCap = 'round';
      const col = o => PH_COL[(phaseOf(o) - 1) % PH_COL.length];
      for (const m of sk.model.masses) { const P = m.prm?.pts || info(m).foot; if (!P || P.length < 3 || !path(P)) continue; g.fillStyle = col(m); g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1; g.lineWidth = 2; g.strokeStyle = col(m); g.stroke(); }
      for (const [k, arr] of [['lot', sk.model.lots], ['island', sk.model.islands], ['plant', sk.model.plants]]) for (const o of arr) { if (!path(shapeOf(o, k))) continue; g.fillStyle = col(o); g.globalAlpha = 0.3; g.fill(); g.globalAlpha = 1; g.lineWidth = 2.5; g.strokeStyle = col(o); g.stroke(); }
      for (const o of [...sk.model.drives, ...sk.model.walks, ...(sk.model.utils || [])]) { if (!path(o.pts, false)) continue; g.lineWidth = sk.model.drives.includes(o) ? 9 : 4; g.globalAlpha = 0.6; g.strokeStyle = col(o); g.stroke(); g.globalAlpha = 1; }
      g.restore();
    }
    // The year shown: what isn't built yet is veiled, with a dashed outline.
    if (tl().y != null) {
      g.save(); g.setLineDash([4, 4]); g.lineJoin = 'round'; g.lineCap = 'round';
      const veil = () => { g.fillStyle = 'rgba(16,18,24,0.72)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,0.45)'; g.stroke(); };
      for (const m of sk.model.masses) { if (builtAt(m)) continue; const P = m.prm?.pts || info(m).foot; if (P?.length > 2 && path(P)) veil(); for (const Q of porchesOf(m)) if (path(Q.poly)) veil(); }
      for (const [k, arr] of [['lot', sk.model.lots], ['island', sk.model.islands], ['plant', sk.model.plants]]) for (const o of arr) if (!builtAt(o) && path(shapeOf(o, k))) veil();
      for (const o of [...sk.model.drives, ...sk.model.walks, ...(sk.model.utils || [])]) { if (builtAt(o) || !path(o.pts, false)) continue; g.setLineDash([]); g.lineWidth = sk.model.drives.includes(o) ? 14 : 6; g.strokeStyle = 'rgba(16,18,24,0.72)'; g.stroke(); g.setLineDash([4, 4]); }
      g.restore();
    }
    // Woodland edge trees: lighter crowns, no strokes (many of them).
    { const W = allWoodTrees(); if (W.length) { g.save(); for (const t of W) { const q = scr(t.c), e = scr([t.c[0] + t.d / 2 * perFt(), t.c[1]]); if (!q || !e) continue; const rr = Math.max(2.5, Math.hypot(e[0] - q[0], e[1] - q[1]));
      g.beginPath(); g.arc(q[0], q[1], rr, 0, Math.PI * 2); g.fillStyle = diagramOn() ? paintOr(`g:${t.pl.id}`) : '#2c5a30'; g.globalAlpha = 0.8; g.fill(); g.globalAlpha = 1; g.strokeStyle = 'rgba(225,240,215,0.6)'; g.lineWidth = 0.8; g.stroke(); } g.restore(); } }
    // A selected home (or the Home tool's ghost): dashed walks to the nearest parking and commons, with their lengths.
    { const m = sk.sel?.kind === 'mass' && !sk.v3 ? massById(sk.sel.id) : null, ghost = sk.tool === 'home' && !sk.v3 && !sk.draw && sk.homeAt && !sk.shared;
      const w = ghost ? (walks(), sk.walkF?.(sk.homeAt)) : m?.home ? walks().get(m.id) : null;
      if (w) { g.save(); g.setLineDash([5, 4]); g.lineWidth = 1.6;
        for (const [k, col] of [['park', '#9ec5ff'], ['com', '#ffd38a']]) { const r = w[k]; if (!r || r.own || !(r.d > 0)) continue; const S = (r.route || [w.c, r.p]).map(scr); if (S.some(q => !q)) continue; const b = S.at(-1);
          g.beginPath(); S.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]))); g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3.2; g.stroke(); g.strokeStyle = col; g.lineWidth = 1.6; g.stroke();
          g.setLineDash([]); g.beginPath(); g.arc(b[0], b[1], 3.5, 0, Math.PI * 2); g.fillStyle = col; g.fill(); g.setLineDash([5, 4]);
          let L = 0; for (let i = 1; i < S.length; i++) L += Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]); let acc = 0, mid = S[0]; for (let i = 1; i < S.length; i++) { const l = Math.hypot(S[i][0] - S[i - 1][0], S[i][1] - S[i - 1][1]); if (acc + l >= L / 2) { const t = (L / 2 - acc) / (l || 1); mid = [S[i - 1][0] + (S[i][0] - S[i - 1][0]) * t, S[i - 1][1] + (S[i][1] - S[i - 1][1]) * t]; break; } acc += l; }
          label(g, mid, `${k === 'park' ? 'P' : '⌂'} ${metric() ? `${Math.round(r.d * 0.3048)} m` : `${Math.round(r.d)} ft`}`); }
        g.restore(); } }
    // Tree tool: the gaps left in rows of street trees, as faint dashed rings to click back.
    if (sk.tool === 'tree' && !sk.v3) { g.save(); g.setLineDash([3, 3]); g.lineWidth = 1.2; for (const d of sk.model.drives) for (const t of streetTrees(d, false, true)) { const q = scr(t.c), e = scr([t.c[0] + t.d / 2 * perFt(), t.c[1]]); if (!q || !e) continue; g.beginPath(); g.arc(q[0], q[1], Math.max(4, Math.hypot(e[0] - q[0], e[1] - q[1])), 0, Math.PI * 2); g.strokeStyle = t.why === 'gap' ? 'rgba(235,245,225,0.75)' : 'rgba(120,200,255,0.7)'; g.stroke(); } g.restore(); }
    // Trees on top: crown, a few branch strokes, trunk dot.
    for (const t of sk.model.trees) {
      if (!builtAt(t)) continue;
      const q = scr(t.pts[0]), e = scr([t.pts[0][0] + treeDia(t) / 2 * perFt(), t.pts[0][1]]); if (!q || !e) continue;
      const rr = Math.hypot(e[0] - q[0], e[1] - q[1]), col = diagramOn() ? paintOr(`t:${treeKeyOf(t)}`) : '#3f8a4a', sel = sk.sel?.id === t.id;
      g.beginPath(); for (let k = 0; k <= 20; k++) { const a = k / 20 * Math.PI * 2, w = rr * (1 + 0.06 * Math.sin(5 * a + t.pts[0][0])); const x = q[0] + w * Math.cos(a), y = q[1] + w * Math.sin(a); k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.fillStyle = col; g.globalAlpha = 0.72; g.fill(); g.globalAlpha = 1; g.strokeStyle = sel ? ORANGE : 'rgba(20,60,30,0.9)'; g.lineWidth = sel ? 2.5 : 1; g.stroke();
      g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 + 0.4; g.moveTo(q[0], q[1]); g.lineTo(q[0] + rr * 0.6 * Math.cos(a), q[1] + rr * 0.6 * Math.sin(a)); } g.strokeStyle = 'rgba(20,60,30,0.45)'; g.lineWidth = 1; g.stroke();
      g.beginPath(); g.arc(q[0], q[1], 2, 0, Math.PI * 2); g.fillStyle = '#3b2a1a'; g.fill();
    }
    // Protected existing trees: the zone (drip line) dashed, green while clear, red where the plan reaches it.
    for (const z of ctx.protTrees?.() || []) {
      const q = scr([z.x, z.y]), e = scr([z.x + z.r, z.y]); if (!q || !e) continue;
      const rr = Math.max(4, Math.hypot(e[0] - q[0], e[1] - q[1]));
      g.beginPath(); g.arc(q[0], q[1], rr, 0, Math.PI * 2);
      if (z.hit) { g.fillStyle = 'rgba(240,82,82,0.18)'; g.fill(); }
      g.setLineDash([]); g.lineWidth = 3.5; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.stroke();
      g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeStyle = z.hit ? '#f05252' : '#4ade80'; g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(q[0], q[1], 3, 0, Math.PI * 2); g.fillStyle = z.hit ? '#f05252' : '#4ade80'; g.fill(); g.lineWidth = 1; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.stroke();
    }
    for (const v of sk.model.views || []) drawView(g, v, sk.sel?.id === v.id);
    if (showTags()) for (const m of ms) {
      if ((m.home || m.shared) && (!homeBig(m) || sk.sel?.id === m.id)) continue;          // a home too small on screen for its tag: the footprint says enough
      if (sharedSmall(g, m)) { label(g, scr(labelPt(m)), sharedOf(m.shared)?.code || massTitle(m)); continue; }
      label(g, scr(labelPt(m)), massTitle(m), massSub(m));
    }
  }
  /** A home's footprint is big enough on screen to carry its type tag. */
  /** A shared building narrower on screen than its name (CB, LN… stand in, so the label doesn't cover its neighbours). */
  function sharedSmall(g, m) {
    if (!m.shared) return false;
    const P = (m.prm?.pts || []).map(p => scr(p)).filter(Boolean); if (P.length < 3) return false;
    g.font = '600 12px system-ui, sans-serif';
    return Math.max(...P.map(p => p[0])) - Math.min(...P.map(p => p[0])) < g.measureText(massTitle(m)).width + 12;
  }
  function homeBig(m) {
    const P = m.prm?.pts; if (!P) return true;
    const a = scr(P[0]), b = scr(P[2]); return !!(a && b) && Math.hypot(b[0] - a[0], b[1] - a[1]) > 44;
  }
  const treeKeyOf = t => `${Math.round(t.pts[0][0])},${Math.round(t.pts[0][1])}`;
  const showTags = () => !diagramOn() || sk.showLabels;
  const useLabel = m => scheme().uses.find(x => x.key === m.use)?.label || m.use;
  const massTitle = m => m.home ? m.home : m.shared ? sharedOf(m.shared)?.name || m.shared : (info(m).sheet ? `${useLabel(m)} · flat shape` : `${useLabel(m)} · ${info(m).floors} fl`);
  const massSub = m => m.home || (m.shared && !sharedOf(m.shared)?.gfa) ? '' : (info(m).sheet ? 'pull it up (U)' : fmtArea(massGfa(m)));
  /** A label spot on top of the block (not over a courtyard). */
  function labelPt(m) {
    const I = info(m);
    if (I.top(...I.c)) return I.c;
    let best = null, ba = -1;
    m.f.forEach((f, fi) => { if (SO.faceNormal(m, fi)[2] <= 0.05) return; const P = f.o.map(i => m.v[i]); const a = Math.abs(area(P)); if (a > ba) { ba = a; best = centroid(P); } });
    return best || I.c;
  }
  function drawLabels3d(g) {
    // Protected trees' zones on the ground: dashed, green while clear, red where the plan reaches them.
    for (const z of ctx.protTrees?.() || []) {
      const Q = Array.from({ length: 33 }, (_, k) => { const a = k / 32 * Math.PI * 2, p = [z.x + z.r * Math.cos(a), z.y + z.r * Math.sin(a)]; return scr(p, zGround(p) + 0.3 * outPerFt()); });
      if (Q.some(q => !q)) continue;
      g.beginPath(); Q.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]));
      g.setLineDash([]); g.lineWidth = 3.5; g.strokeStyle = 'rgba(0,0,0,0.45)'; g.stroke();
      g.setLineDash([6, 4]); g.lineWidth = 2; g.strokeStyle = z.hit ? '#f05252' : '#4ade80'; g.stroke(); g.setLineDash([]);
    }
    if (!showTags()) return;
    for (const l of sk.model.lots) {
      const L = lotLayout(l), c = centroid(l.pts);
      label(g, scr(c, zGround(c) + 1), `${L.total} spaces`, L.acc ? `${L.acc} accessible${L.van ? ` (${L.van} van)` : ''}` : '');
    }
    for (const m of sk.model.masses) {
      if ((m.home || m.shared) && (!homeBig(m) || sk.sel?.id === m.id)) continue;
      const c = labelPt(m), I = info(m), t = I.top(...c), q = scr(c, zOut(m, (t ? t.z : I.zmax)) + 3 / ex3());
      // A shared building smaller on screen than its name: just its code (CB, LN…), so it doesn't cover its neighbours; selected, the full label.
      if (q && sk.sel?.id !== m.id && sharedSmall(g, m)) { label(g, q, sharedOf(m.shared)?.code || massTitle(m)); continue; }
      label(g, q, massTitle(m), massSub(m));
    }
  }
  function label(g, q, a, b) {
    if (!q) return;
    const [x, y] = q;
    g.font = '600 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const w = Math.max(g.measureText(a).width, b ? g.measureText(b).width * 0.92 : 0) + 12, h = b ? 32 : 18;
    g.fillStyle = 'rgba(255,255,255,0.88)'; g.strokeStyle = 'rgba(15,23,42,0.25)'; g.lineWidth = 1;
    g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 4); g.fill(); g.stroke();
    g.fillStyle = '#111827'; g.fillText(a, x, b ? y - 7 : y);
    if (b) { g.font = '11px system-ui, sans-serif'; g.fillStyle = '#374151'; g.fillText(b, x, y + 8); }
  }
  function tag(g, q, text) {
    if (!q) return;
    g.font = '600 12px system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'middle';
    const w = g.measureText(text).width + 10;
    g.fillStyle = 'rgba(28,34,38,0.92)'; g.beginPath(); g.roundRect(q[0] + 12, q[1] - 22, w, 20, 4); g.fill();
    g.fillStyle = '#fde7cf'; g.fillText(text, q[0] + 17, q[1] - 12);
  }

  // ---------------------------------------------------------------- selection handles
  /** Handles of the selection: corners (v), edge midpoints (m), rotate (r), scale (s). Free solids: rotate and scale. */
  function handles(kind, o) {
    if (kind === 'tree' || kind === 'upt' || kind === 'revit' || kind === 'dim' || kind === 'view') return [];
    const zf = handleZ(kind, o), out = [];
    const editable = kind !== 'mass' || o.prm;
    const P = edgePts(kind, o), n = P.length, cl = closed(kind);
    if (editable) {
      P.forEach((p, i) => out.push({ t: 'v', i, p, z: zf(p) }));
    }
    if (cl) {
      const c = centroid(P), bb = bbox(P), r = Math.max(...P.map(p => Math.hypot(p[0] - c[0], p[1] - c[1])));
      const rp = [c[0], c[1] + r * 1.18 + 6 * perFt()], sp = [bb[2] + 8 * perFt(), bb[1] - 8 * perFt()];   // scale sits off the corner
      out.push({ t: 'r', p: rp, z: zf(rp), c }, { t: 's', p: sp, z: zf(sp), c });
    }
    return out;
  }
  function drawSelection(g) {
    const o = findSel(); if (!o || sk.sel.kind === 'note') return;
    const o2 = sk.sel2 && sk.sel.kind === 'mass' ? massById(sk.sel2.id) : null;
    if (o2) {                                  // the second block for join / intersect / cut
      g.save(); g.setLineDash([6, 4]); g.lineWidth = 2.5; g.strokeStyle = '#22d3ee';
      for (const [a, b] of info(o2).edges) { const p = P3(o2, o2.v[a]), q = P3(o2, o2.v[b]); if (!p || !q) continue; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); }
      g.restore();
    }
    const kind = sk.sel.kind;
    if (kind === 'revit' || kind === 'dim') return;     // drawn with the item itself
    const zf = handleZ(kind, o);
    if (sk.v3) {
      if (kind === 'mass') { g.lineWidth = 2; g.strokeStyle = ORANGE; for (const [a, b] of info(o).edges) { const p = P3(o, o.v[a]), q = P3(o, o.v[b]); if (!p || !q) continue; g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.stroke(); } }
      else if (sPath(g, o.pts, zf, closed(kind))) { g.lineWidth = 2.5; g.strokeStyle = ORANGE; g.stroke(); }
    }
    for (const h of handles(kind, o)) {
      const q = scr(h.p, h.z); if (!q) continue;
      const [x, y] = q;
      g.beginPath();
      if (h.t === 'v') { g.rect(x - 4, y - 4, 8, 8); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = ORANGE; g.lineWidth = 1.5; g.stroke(); }
      else if (h.t === 'm') { g.arc(x, y, 3.2, 0, Math.PI * 2); g.fillStyle = 'rgba(232,145,63,0.85)'; g.fill(); }
      else {
        const cq = scr(h.c, h.z);
        if (h.t === 'r' && cq) { g.save(); g.setLineDash([3, 3]); g.strokeStyle = 'rgba(232,145,63,0.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(...cq); g.lineTo(x, y); g.stroke(); g.restore(); g.beginPath(); }
        g.arc(x, y, 8, 0, Math.PI * 2); g.fillStyle = '#1c2226'; g.fill(); g.strokeStyle = ORANGE; g.lineWidth = 1.5; g.stroke();
        g.fillStyle = ORANGE; g.font = '700 11px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(h.t === 'r' ? '⟳' : '⤡', x, y + 0.5);
      }
    }
  }
  /** Highlight of the face / edge / point under the cursor for the face tools and Ctrl-move. */
  function drawHover(g) {
    const h = sk.hov; if (!h || sk.op) return;
    const m = massById(h.id); if (!m) return;
    g.save();
    if (h.t === 'f') { if (facePath(g, m, h.fi)) { g.fillStyle = 'rgba(232,145,63,0.28)'; g.fill('evenodd'); g.strokeStyle = ORANGE; g.lineWidth = 2; g.stroke(); } }
    else if (h.t === 'e') { const p = P3(m, m.v[h.a]), q = P3(m, m.v[h.b]); if (p && q) { g.beginPath(); g.moveTo(...p); g.lineTo(...q); g.strokeStyle = ORANGE; g.lineWidth = 4; g.stroke(); } }
    else if (h.t === 'v') { const p = P3(m, m.v[h.i]); if (p) { g.beginPath(); g.arc(p[0], p[1], 6, 0, Math.PI * 2); g.fillStyle = ORANGE; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 1.5; g.stroke(); } }
    g.restore();
  }
  function drawInProgress(g) {
    const d = sk.draw; if (!d) return;
    if (d.viewDraw) { if (d.e) { drawView(g, { pts: [d.c, d.e], fov: sk.viewFov || 60 }, true); const a = scr(d.c); if (a) tag(g, a, fmtLen(Math.hypot(d.e[0] - d.c[0], d.e[1] - d.c[1]))); } return; }
    if (d.treeDraw) {
      const q = scr(d.c), e = scr([d.c[0] + d.r, d.c[1]]); if (!q || !e) return;
      const rr = Math.hypot(e[0] - q[0], e[1] - q[1]);
      g.beginPath(); g.arc(q[0], q[1], rr, 0, Math.PI * 2); g.fillStyle = 'rgba(74,140,70,0.35)'; g.fill(); g.setLineDash([5, 4]); g.strokeStyle = ORANGE; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
      tag(g, q, `⌀ ${fmtLen(d.r * 2)}`); return;
    }
    if (d.face) return drawPenFace(g, d);
    if (d.pts?.length) {                              // live dimension of the segment being drawn, and any typed value
      const last = d.pts.at(-1), h = d.hover, q = scr(h || last);
      if (q) {
        const seg = h ? Math.hypot(h[0] - last[0], h[1] - last[1]) : 0, ang = h ? ((Math.atan2(h[1] - last[1], h[0] - last[0]) * 180 / Math.PI) + 360) % 360 : 0;
        if (sk.typed) tag(g, [q[0] + 16, q[1] + 22], `⌨ ${sk.typed}`);
        else if (seg > 0) tag(g, [q[0] + 16, q[1] + 22], `${fmtDim(seg)} · ${ang.toFixed(1)}°`);
      }
    }
    const P = drawPts();
    if (d.rect && !isLine(d.kind)) {
      const F = rectFrame(d.a, d.b, d.frame || 0, d.square && d.shape !== 'circle'), q = scr(d.b);
      if (q) tag(g, [q[0] + 16, q[1] + 22], sk.typed ? `⌨ ${sk.typed}` : d.shape === 'circle' && d.kind === 'mass' ? `⌀ ${fmtDim(2 * Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]))}` : `${fmtDim(Math.abs(F.du))} × ${fmtDim(Math.abs(F.dv))}`);
    }
    if (P.length > 1) {
      const cl = !isLine(d.kind) && (d.rect || P.length > 2);
      const zf = sk.v3 ? (p => zGround(p) + 0.3) : null;
      if (sPath(g, P, zf, cl)) {
        if (cl) { g.fillStyle = d.kind === 'mass' || d.kind === 'sheet' ? colorOf(scheme(), sk.last?.use || scheme().uses[0].key) : d.kind === 'island' || d.kind === 'plant' ? colorOf(scheme(), 'green') : colorOf(scheme(), 'lot'); g.globalAlpha = 0.45; g.fill(); g.globalAlpha = 1; }
        g.setLineDash([6, 4]); g.strokeStyle = ORANGE; g.lineWidth = isLine(d.kind) ? 3 : 2; g.stroke(); g.setLineDash([]);
      }
      if (cl) {
        const ar = area(P) * sfPerNative2(), c = centroid(P);
        if (ar > 1) label(g, scr(c, zf ? zf(c) : undefined), fmtArea(ar), d.kind === 'mass' ? `${sk.last?.floors || 3} floors → ${fmtArea(ar * (sk.last?.floors || 3))}` : d.kind === 'sheet' ? 'then pull it up (U)' : '');
      } else {
        let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
        const c = P[P.length - 1];
        label(g, scr(c, zf ? zf(c) : undefined), fmtLen(L), '');
      }
    }
    for (const p of d.pts || []) { const q = scr(p, sk.v3 ? zGround(p) + 0.3 : undefined); if (!q) continue; g.beginPath(); g.arc(q[0], q[1], 3.5, 0, Math.PI * 2); g.fillStyle = ORANGE; g.fill(); }
  }
  const rectPts = (a, b) => [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
  function drawPts() {
    const d = sk.draw;
    if (d.rect) {
      if (isLine(d.kind)) return [d.a, d.b];
      const F = rectFrame(d.a, d.b, d.frame || 0, d.square && d.shape !== 'circle');
      if (d.kind === 'mass' && d.shape !== 'box' && d.shape !== 'court') {
        // Preset drawn in the frame's own coordinates, then turned to match it.
        const loc = d.shape === 'circle' ? presetShape('circle', [0, 0], [Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), 0]) : presetShape(d.shape, [0, 0], [F.du, F.dv]);
        return loc.map(([x, y]) => F.P(x, y));
      }
      return F.pts;
    }
    return [...(d.pts || []), ...(d.hover ? [d.hover] : [])];
  }

  // ---------------------------------------------------------------- dimensions and the grid
  /** A length as drawn on a dimension: feet and inches to the nearest 1/8", metres to the centimetre on a metric site. */
  function fmtDim(n) {
    if (metric()) return `${(n / kz()).toFixed(2)} m`;
    let e = Math.round(Math.abs(n) / perFt() * 96); const ft = Math.floor(e / 96); e -= ft * 96;
    const inch = Math.floor(e / 8); let f = e % 8, den = 8; while (f && f % 2 === 0) { f /= 2; den /= 2; }
    return `${ft}'-${inch}${f ? ` ${f}/${den}` : ''}"`;
  }
  /** The points an item's edges are dimensioned between: a rounded road by its corner points, else its outline. */
  const dimBase = (kind, o) => (kind === 'drive' && rounded(o) ? o.ctl : kind === 'mass' && !o.prm ? null : outline(o));
  /** Corner points an item is reshaped by: a rounded road's own corners (its curves are laid out from them), else its outline. */
  const edgePts = (kind, o) => dimBase(kind, o) || outline(o);
  /** Edges of the selected item to dimension: [{ kind, id, i, a, b, L }] — a rectangle shows its two sides once. */
  function selDims() {
    const o = findSel(); if (!o || sk.set !== 'sketch') return [];
    const kind = sk.sel.kind; if (['tree', 'upt', 'revit', 'note', 'dim', 'view'].includes(kind)) return [];
    const P = dimBase(kind, o), cl = closed(kind); if (!P || P.length < 2 || P.length > 40) return [];
    const n = isRect(P) && cl ? 2 : cl ? P.length : P.length - 1;
    return Array.from({ length: n }, (_, i) => { const a = P[i], b = P[(i + 1) % P.length]; return { kind, id: o.id, i, a, b, L: Math.hypot(b[0] - a[0], b[1] - a[1]) }; });
  }
  /** Editable dimensions beside the edges of the selection (click one to type a new length; Tab from the keyboard). */
  function drawEdgeDims(g) {
    sk.edgeDims = [];
    if (sk.drag?.accLot || sk.op || sk.draw || document.body.classList.contains('presenting')) return;
    const o = findSel(), L = selDims(); if (!L.length) return;
    const zf = handleZ(sk.sel.kind, o), P = dimBase(sk.sel.kind, o), c = scr(centroid(P), zf(centroid(P))), cl = closed(sk.sel.kind);
    for (const d of L) {
      const p = scr(d.a, zf(d.a)), q = scr(d.b, zf(d.b)); if (!p || !q) continue;
      const len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len < (L.length <= 2 ? 6 : 30)) continue;
      const m = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let nx = -(q[1] - p[1]) / len, ny = (q[0] - p[0]) / len;
      if (cl && c ? (m[0] - c[0]) * nx + (m[1] - c[1]) * ny < 0 : ny > 0) { nx = -nx; ny = -ny; }
      g.font = '600 11.5px system-ui, sans-serif';
      const t = fmtDim(d.L), w = g.measureText(t).width + 12, h = 18, off = 12 + Math.abs(nx) * w / 2 + Math.abs(ny) * h / 2 + (cl ? 0 : ((o.w || 0) * perFt() / 2) * (len / d.L));
      const x = m[0] + nx * off, y = m[1] + ny * off, hot = sk.hovD === d.i;
      g.beginPath(); g.roundRect(x - w / 2, y - h / 2, w, h, 5); g.fillStyle = hot ? ORANGE : 'rgba(14,18,28,.9)'; g.fill(); g.lineWidth = 1; g.strokeStyle = ORANGE; g.stroke();
      g.fillStyle = hot ? '#111827' : '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 0.5);
      sk.edgeDims.push({ ...d, x, y, w, h });
    }
  }
  const edgeDimAt = ev => (sk.edgeDims || []).find(d => Math.abs(ev.sx - d.x) <= d.w / 2 + 2 && Math.abs(ev.sy - d.y) <= d.h / 2 + 2) || null;
  /**
   * Set the length (native) of edge i of an item, its first point fixed. A line: everything past the edge moves with
   * its end (the other lengths and angles stay). An outline: a side that meets a parallel one slides whole, so a
   * rectangle or an L stays square. ang (radians): also turn the edge (lines only).
   */
  function setEdgeLen(kind, o, i, L, ang = null) {
    const P = dimBase(kind, o), n = P.length, j = (i + 1) % n, cl = closed(kind), a = P[i], b = P[j];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = ang != null && !cl ? [Math.cos(ang), Math.sin(ang)] : [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    const dx = a[0] + u[0] * L - b[0], dy = a[1] + u[1] * L - b[1], mv = k => { P[k] = [P[k][0] + dx, P[k][1] + dy]; };
    if (!cl) for (let k = j; k < n; k++) mv(k);
    else {
      const k = (j + 1) % n, m = (k + 1) % n, vx = P[m][0] - P[k][0], vy = P[m][1] - P[k][1], vl = Math.hypot(vx, vy) || 1;
      mv(j); if (n > 3 && Math.abs(vx / vl * u[1] - vy / vl * u[0]) < 1e-3) mv(k);
    }
    if (P === o.ctl) regenBends(o);
    else if (o.prm) regen(o);
  }
  const dpop = document.createElement('div');
  dpop.className = 'sk-rpop sk-dpop'; dpop.hidden = true;
  dpop.innerHTML = '<input type="text" inputmode="text" spellcheck="false">';
  L.DomEvent.disableClickPropagation(dpop); L.DomEvent.disableScrollPropagation(dpop);
  /** Type a new length on an edge dimension. */
  function openDim(d) {
    const s0 = (sk.edgeDims || []).find(x => x.i === d.i) || { ...d, x: null };
    (sk.v3 ? sk.v3.el.parentElement : map.getContainer()).appendChild(dpop);
    const q = s0.x != null ? [s0.x, s0.y] : scr([(d.a[0] + d.b[0]) / 2, (d.a[1] + d.b[1]) / 2]); if (!q) return;
    dpop.style.left = `${Math.round(q[0] - 46)}px`; dpop.style.top = `${Math.round(q[1] - 15)}px`;
    const inp = dpop.firstElementChild; inp.value = fmtDim(d.L).replace(/ m$/, ''); dpop.D = { ...d, was: inp.value };
    dpop.hidden = false; setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }
  /** Apply what was typed; next: go on to the next edge (Tab). */
  function commitDim(next) {
    const D = dpop.D, raw = dpop.firstElementChild.value.trim(); dpop.hidden = true; dpop.D = null;
    if (!D) return;
    const o = list(D.kind)?.find(x => x.id === D.id);
    if (o && raw && raw !== D.was) {
      const [ls, as] = raw.split(/[<,]/), len = ls.trim() ? parseLen(ls) : D.L, ang = as != null && as.trim() !== '' && Number.isFinite(Number(as)) ? Number(as) * Math.PI / 180 : null;
      if (len > 0) { before(); setEdgeLen(D.kind, o, D.i, len, ang); cardEl.dataset.sig = ''; changed(); }
      else flash('Type a length, e.g. 24\'6" or 24.5');
    }
    if (next) { const L = selDims(); if (L.length > 1) openDim(L[(D.i + 1) % L.length]); }
  }
  dpop.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); commitDim(); }
    if (e.key === 'Tab') { e.preventDefault(); commitDim(true); }
    if (e.key === 'Escape') { dpop.hidden = true; dpop.D = null; }
  });
  dpop.addEventListener('focusout', () => { if (!dpop.hidden) commitDim(); });
  map.on('movestart zoomstart', () => { dpop.hidden = true; dpop.D = null; });

  // Placed dimensions: { id, pts: [a, b], refs: [{ k, id, i, t } | null × 2], off } — an end on a sketch item's edge
  // or corner stays with it. off: the dimension line's distance from a–b (native, + = left looking a → b).
  function refAt(p) {
    let best = null; const tol = 0.02 * perFt();
    for (const kind of ['mass', 'lot', 'drive', 'walk', 'island', 'plant', 'util']) for (const o of list(kind) || []) {
      const P = dimBase(kind, o); if (!P) continue;
      for (let i = 0; i < (closed(kind) ? P.length : P.length - 1); i++) {
        const a = P[i], b = P[(i + 1) % P.length], t = segT(p, a, b), d = Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]);
        if (d < tol && (!best || d < best.d - 1e-9)) best = { d, r: { k: kind, id: o.id, i, t: t < 1e-6 ? 0 : t > 1 - 1e-6 ? 1 : t } };
      }
    }
    for (const u of sk.model.upts || []) if (Math.hypot(u.pts[0][0] - p[0], u.pts[0][1] - p[1]) < tol) return { k: 'upt', id: u.id, i: 0, t: 0 };
    return best?.r || null;
  }
  function dimPts(o) {
    return o.pts.map((p, n) => {
      const r = o.refs?.[n], q = r && list(r.k)?.find(x => x.id === r.id); if (!q) return p;
      if (r.k === 'upt') return q.pts[0];
      const P = dimBase(r.k, q), a = P?.[r.i], b = P && (P[r.i + 1] || (closed(r.k) ? P[0] : null)); if (!a || !b) return p;
      return [a[0] + (b[0] - a[0]) * r.t, a[1] + (b[1] - a[1]) * r.t];
    });
  }
  const dimOffOf = (a, b, c) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return ((c[0] - a[0]) * -(b[1] - a[1]) + (c[1] - a[1]) * (b[0] - a[0])) / L; };
  /** Lines of a dimension (native): extension lines, dimension line, ticks. */
  function dimGeom(o) {
    const [a, b] = dimPts(o), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > 1e-6)) return null;
    const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = [-u[1], u[0]], f = perFt(), s = Math.sign(o.off) || 1, A = (p, x, y) => [p[0] + u[0] * x + n[0] * y, p[1] + u[1] * x + n[1] * y];
    const gap = Math.min(Math.abs(o.off), 1 * f) * s, over = 1.5 * f * s, a1 = A(a, 0, o.off), b1 = A(b, 0, o.off), k = 1.2 * f;
    return { L, dir: u, a1, b1, mid: A(a, L / 2, o.off), line: [a1, b1], e1: [A(a, 0, gap), A(a, 0, o.off + over)], e2: [A(b, 0, gap), A(b, 0, o.off + over)], ticks: [a1, b1].map(p => [A(p, -k, -k), A(p, k, k)]) };
  }
  function drawDim(g, o, sel, ghost) {
    const G = dimGeom(o); if (!G) return;
    const S = p => scr(p, sk.v3 ? zGround(p) + 0.5 : undefined), seg = l => { const p = S(l[0]), q = S(l[1]); if (p && q) { g.moveTo(...p); g.lineTo(...q); } };
    const a = S(G.a1), b = S(G.b1); if (!a || !b) return;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]); if (len < 8) return;
    const ux = (b[0] - a[0]) / len, uy = (b[1] - a[1]) / len;
    g.save(); g.globalAlpha = ghost ? 0.75 : 1;
    for (const [w, c] of [[3.5, 'rgba(255,255,255,.75)'], [1.4, sel ? ORANGE : '#111827']]) {
      g.beginPath(); for (const l of [G.e1, G.e2, G.line]) seg(l);
      for (const p of [a, b]) { g.moveTo(p[0] - ux * 5 + uy * 5, p[1] - uy * 5 - ux * 5); g.lineTo(p[0] + ux * 5 - uy * 5, p[1] + uy * 5 + ux * 5); }
      g.lineWidth = w; g.strokeStyle = c; g.stroke();
    }
    let ang = Math.atan2(uy, ux); if (ang > Math.PI / 2 + 1e-6 || ang <= -Math.PI / 2 - 1e-6) ang += Math.PI;
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); g.rotate(ang);
    g.font = '700 12px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'bottom';
    const t = fmtDim(G.L); g.lineWidth = 4; g.lineJoin = 'round'; g.strokeStyle = 'rgba(255,255,255,.9)'; g.strokeText(t, 0, -3); g.fillStyle = sel ? '#b45309' : '#111827'; g.fillText(t, 0, -3);
    g.restore();
  }
  const dimsOn = () => !sk.model.dimHide && (sk.model.dims || []).length > 0;
  function drawDims(g) { if (dimsOn()) for (const o of sk.model.dims) drawDim(g, o, sk.sel?.id === o.id); }
  function hitDim(ev) {
    if (!dimsOn()) return null;
    for (const o of sk.model.dims) { const G = dimGeom(o), S = p => scr(p, sk.v3 ? zGround(p) + 0.5 : undefined), a = G && S(G.a1), b = G && S(G.b1); if (a && b && distSeg([ev.sx, ev.sy], a, b) < 8) return o; }
    return null;
  }
  // Dimension tool: click (or drag between) two points, then click where the line goes.
  function dimDown(ev) {
    const d = sk.draw;
    if (d?.dimDraw && d.b) {                               // third click: where it goes
      before(); const o = { id: uid(), pts: [d.a, d.b], refs: [refAt(d.a), refAt(d.b)], off: d.off };
      (sk.model.dims ||= []).push(o); if (sk.model.dimHide) { sk.model.dimHide = false; const c = bar.querySelector('[data-fly="dimShow"]'); if (c) c.checked = true; }
      sk.draw = null; sk.sel = null; changed(true); return;
    }
    const xy = groundSnap(ev, d?.a || null); if (!xy) return;
    if (d?.dimDraw) { if (Math.hypot(xy[0] - d.a[0], xy[1] - d.a[1]) > 0.01 * perFt()) { d.b = xy; d.off = 0; } }
    else sk.draw = { dimDraw: true, a: xy, h: xy, cp: [ev.sx, ev.sy] };
    draw();
  }
  function dimMove(ev) {
    const d = sk.draw;
    if (d?.dimDraw && d.b) { sk.snap = null; if (ev.xy) d.off = dimOffOf(d.a, d.b, ev.xy); }
    else { const xy = groundSnap(ev, d?.a || null); if (d?.dimDraw && xy) d.h = xy; }
    draw();
  }
  function dimUp(ev) {                                     // a drag from point to point sets both ends
    const d = sk.draw; if (d.b || !d.cp || ev?.sx == null || Math.hypot(ev.sx - d.cp[0], ev.sy - d.cp[1]) < 8) { if (d) d.cp = null; return; }
    d.b = d.h; d.off = 0; d.cp = null; draw();
  }
  function drawDimDraft(g) {
    const d = sk.draw; if (!d?.dimDraw) return;
    drawDim(g, { pts: [d.a, d.b || d.h], off: d.b ? d.off : 0 }, true, true);
  }
  function dimCard(o) {
    const [a, b] = dimPts(o), L = Math.hypot(b[0] - a[0], b[1] - a[1]), tied = o.refs?.some(Boolean);
    return `<div class="skc-row"><span>Dimension</span><input type="text" data-k="dimL" value="${fmtDim(L).replace(/"/g, '&quot;')}" style="width:92px"${tied ? '' : ' disabled'} title="Type a new distance: the item at its second end moves (an edge measured end to end changes length)"><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>`;
  }
  /** Make a placed dimension read L: an edge measured end to end is resized; otherwise the item at an end moves. */
  function setDimLen(o, L) {
    const [a, b] = dimPts(o), l = Math.hypot(b[0] - a[0], b[1] - a[1]), [r0, r1] = o.refs || [], get = r => r && list(r.k)?.find(x => x.id === r.id);
    const o0 = get(r0), o1 = get(r1); if (!(l > 1e-9) || (!o0 && !o1)) return;
    if (o0 && o0 === o1) {
      const P = dimBase(r0.k, o0), n = P.length, v = r => (r.t === 0 ? r.i : r.t === 1 ? (r.i + 1) % n : -1), i0 = v(r0), i1 = v(r1);
      if (i0 < 0 || i1 < 0) { flash('That measures inside one item'); return; }
      const i = (i0 + 1) % n === i1 ? i0 : (i1 + 1) % n === i0 ? i1 : -1;
      if (i < 0) { flash('That measures inside one item'); return; }
      before(); setEdgeLen(r0.k, o0, i, L); changed(); return;
    }
    before();
    const m = o1 || o0, s = o1 ? 1 : -1, dx = (b[0] - a[0]) / l * (L - l) * s, dy = (b[1] - a[1]) / l * (L - l) * s;
    mapObj(m, p => [p[0] + dx, p[1] + dy, ...p.slice(2)]);
    changed();
  }

  // Grid: drawn on plan, and points that aren't on something else land on it.
  const gridStep = () => Math.max(0.5, sk.gridS || 10) * kz();
  const gridOrg = () => { const b = ctx.siteBox?.(); return b ? [b.xmin, b.ymin] : [0, 0]; };
  function gridPt(p) { const s = gridStep(), o = gridOrg(), q = [o[0] + Math.round((p[0] - o[0]) / s) * s, o[1] + Math.round((p[1] - o[1]) / s) * s]; return q; }
  function setGrid(on) { sk.grid = on; for (const [k, v] of [['gridOn', on]]) { const c = bar.querySelector(`[data-fly="${k}"]`); if (c) c.checked = v; } flash(on ? `Grid ${sk.gridS} ${uLen()}` : 'Grid off'); draw(); }
  function drawGrid(g) {
    if (!sk.grid || sk.set !== 'sketch' || !(sk.active || ctx.mode() === 'design')) return;
    const b = ctx.siteBox?.(); if (!b) return;
    const px = ctx.affine(sk.site).scale; let s = gridStep(); if (s * px < 5) return;
    for (let maj = 0; maj < 2; maj++) {
      g.beginPath();
      for (let i = 0, x = b.xmin; x <= b.xmax + 1e-6; x += s, i++) if ((i % 5 === 0) === !!maj) { g.moveTo(...scr([x, b.ymin])); g.lineTo(...scr([x, b.ymax])); }
      for (let i = 0, y = b.ymin; y <= b.ymax + 1e-6; y += s, i++) if ((i % 5 === 0) === !!maj) { g.moveTo(...scr([b.xmin, y])); g.lineTo(...scr([b.xmax, y])); }
      g.lineWidth = maj ? 1 : 0.6; g.strokeStyle = maj ? 'rgba(255,255,255,.38)' : 'rgba(255,255,255,.2)'; g.stroke();
    }
  }

  // Copies: a typed count and distance along a direction; lines also offset sideways, as the same or another line.
  function copyHtml(kind, o) {
    if (sk.set !== 'sketch' || ['note', 'dim', 'revit'].includes(kind) || sk.sel2) return '';
    const c = sk.copy ||= {}, line = isLine(kind), P = dimBase(kind, o), e = kind === 'mass' && o.prm && P.length === 4 ? Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI : 0;
    return more('copy', `<div class="skc-row"><span title="Copies spaced this far apart, on centre">Copy</span><input type="number" data-cp="n" min="1" max="200" value="${c.n || 1}" style="width:40px"><span>@</span><input type="text" data-cp="d" value="${escapeHtml(c.d || '')}" placeholder="30'" style="width:52px"><input type="number" data-cp="a" value="${c.a ?? ''}" placeholder="${((Math.round(e * 10) / 10) % 360)}" step="15" style="width:52px" title="Direction, degrees counter-clockwise from east (blank = along a building's first side)"><span>°</span><button type="button" data-k="cpGo" title="Make the copies">+</button></div>`
      + (line ? `<div class="skc-row"><span title="A parallel line this far from this one's centre, on its left (L) or right (R) looking from the start. For a structure (FH, LP…): one every @ spacing along this line, or beside it at this offset (blank = on the line); the first at half a spacing from the start">Offset</span><input type="text" data-cp="o" value="${escapeHtml(c.o || '')}" placeholder="10'" style="width:52px"><select data-cp="as">${[['', 'same'], ['walk', 'Sidewalk'], ['drive', 'Road'], ...UTILS.map(u => [`u:${u.id}`, u.label]), ...STRUCTS.map(x => [`s:${x.id}`, `${x.code} every @`])].map(([v, l]) => `<option value="${v}"${(c.as || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select><button type="button" data-k="offL">L</button><button type="button" data-k="offR">R</button></div>` : ''))
      .replace('<summary>More</summary>', `<summary>Copy${line ? ' · offset' : ''}</summary>`);
  }
  const cpVal = k => cardEl.querySelector(`[data-cp="${k}"]`)?.value ?? '';
  /** A copy stands on its own: no row, no source line; a copied road lays out its own rows. */
  function freeCopy(o) { delete o.rd; delete o.from; if (o.rows) for (const r of Object.values(o.rows)) Object.assign(r, { gaps: [], ids: [], ts: [], cs: [], sig: '' }); }
  function arrayCopy() {
    const o = findSel(), kind = sk.sel?.kind; if (!o) return;
    const n = Math.max(1, Math.min(200, Math.round(Number(cpVal('n'))) || 1)), dist = parseLen(cpVal('d')), P = dimBase(kind, o);
    if (!(dist > 0)) { flash('Type the copy distance, e.g. 30\''); return; }
    const a = cpVal('a') !== '' ? Number(cpVal('a')) * Math.PI / 180 : kind === 'mass' && o.prm && P.length === 4 ? Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) : 0;
    before();
    for (let i = 1; i <= n; i++) {
      const q = JSON.parse(JSON.stringify(o)), dx = Math.cos(a) * dist * i, dy = Math.sin(a) * dist * i; q.id = uid(); freeCopy(q);
      mapObj(q, p => [p[0] + dx, p[1] + dy, ...p.slice(2)]); list(kind).push(q);
    }
    cardEl.dataset.sig = ''; flash(`${n} cop${n > 1 ? 'ies' : 'y'}`); changed();
  }
  /** Lay line o parallel to src, d ft to its left (− = right). A road beside a road keeps true curves, concentric with the first. */
  function layOffset(o, kind, src, d) {
    for (const x of ['ctl', 'ctlSig', 'bendR', 'bendRs', 'bendEff']) delete o[x];
    o.pts = offsetLine(src.pts, d * perFt());
    if (kind === 'drive' && src.ctl && rounded(src)) {
      o.ctl = offsetLine(src.ctl, d * perFt()); o.bendRs = {};
      for (let i = 1; i < src.ctl.length - 1; i++) {
        const [A, B, C] = [src.ctl[i - 1], src.ctl[i], src.ctl[i + 1]], turn = Math.sign((B[0] - A[0]) * (C[1] - B[1]) - (B[1] - A[1]) * (C[0] - B[0]));
        if (src.bendEff?.[i] > 0) o.bendRs[i] = Math.max(0, Math.round((src.bendEff[i] - turn * d) * 100) / 100);
      }
      regenBends(o);
    }
    o.from = { id: src.id, d, src: lineSig(src.pts), mine: lineSig(o.pts) };
  }
  function offsetCopy(side) {
    const o = findSel(), kind = sk.sel?.kind, d = parseLen(cpVal('o')), as = cpVal('as'); if (!o || !isLine(kind)) return;
    if (as.startsWith('s:')) {           // structures along the line (or beside it at the offset), one every "@" spacing, the first at half a spacing
      const sp = parseLen(cpVal('d')); if (!(sp > 0)) { flash('Type the spacing in @, e.g. 300\''); return; }
      const P = d > 0 ? offsetLine(o.pts, d * side) : o.pts.map(p => [...p]), L = lenOf(P), step = sp;
      if (!(L > 0)) return;
      before();
      let n = 0; for (let t = step / 2; t <= L + 1e-6; t += step) { const q = [pointAlong(P, t)]; (sk.model.upts ||= []).push({ id: uid(), st: as.slice(2), pts: q, on: { id: o.id, t, d: d > 0 ? d * side : 0, src: lineSig(o.pts), mine: lineSig(q) } }); n++; }
      if (!n) { unBefore(); return; }
      sk.utilPt0 = as.slice(2); changed(); flash(`${n} placed`); return;
    }
    if (!(d > 0)) { flash('Type the offset, e.g. 10\''); return; }
    const k = as === '' ? kind : as.startsWith('u:') ? 'util' : as;
    before();
    const q = as === '' ? { ...JSON.parse(JSON.stringify(o)), id: uid() } : { id: uid() };
    for (const x of ['rj', 'rows']) delete q[x];
    if (k === 'util' && as) { q.ut = as.slice(2); if (sk.utilSize) q.size = sk.utilSize; } else if (as === 'walk') q.w = sk.walkW; else if (as === 'drive') q.w = 24;
    layOffset(q, k, o, d / perFt() * side);
    list(k).push(q); sk.sel = { kind: k, id: q.id }; changed();
  }

  // ---------------------------------------------------------------- toolbar
  const bar = document.createElement('div');
  bar.className = 'sketch-bar'; bar.hidden = true;
  const tools = () => (sk.set === 'diagram' ? DTOOLS : TOOLS);
  const hints = () => (sk.set === 'diagram' ? DHINTS : HINTS);
  const hintEl = () => $(sk.set === 'diagram' ? 'dg-hint' : 'sk-hint');
  const swatchKeys = () => [...scheme().site.filter(u => !['lot', 'stripe', 'accessible'].includes(u.key)), ...scheme().uses];
  const swatchHtml = cur => swatchKeys().map(u => `<button type="button" class="dg-sw${cur === u.key ? ' on' : ''}" data-col="${u.key}" title="${escapeHtml(u.label)}" style="background:${u.color}"></button>`).join('')
    + `<label class="dg-sw dg-custom${cur?.startsWith?.('#') ? ' on' : ''}" title="Any colour"><input type="color" data-col="custom" value="${cur?.startsWith?.('#') ? cur : '#e8913f'}"></label>`;
  /** Plant species (his palette: name, form, mature crown ⌀ / height, planted ⌀, growth ft / yr — none ship). A tree or a woodland
   *  edge set to a species takes every figure the species has; its own fill in the rest. */
  const species = () => (sk.model.species ||= []);
  const spOf = id => (id ? species().find(x => x.id === id) : null);
  function tv(t) { const S = spOf(t.sp); if (!S) return t; return { ...t, d: S.d > 0 ? S.d : t.d, h: S.h > 0 ? S.h : t.h, form: S.form || t.form, d0: S.d0 > 0 ? S.d0 : t.d0, g: S.g > 0 ? S.g : t.g }; }
  const trees = () => sk.model.trees.map(tv);
  function homeFly() {
    const T = placeT(), sh = !!sk.shared;
    return `<span class="hm-types">${homeTypes().map(t => `<button type="button" class="hm-t${t.id === T.id ? ' on' : ''}" data-ht="${t.id}" title="${t.name} · ${t.w} × ${t.d} ft">${t.id}</button>`).join('')}<button type="button" class="hm-t" data-act="homeAdd" title="Another home type, starting from this size">+</button></span>`
      + `<select data-fly="shared" title="Buildings the homes share"><option value="">Other…</option>${sharedTypes().map(t => `<option value="${t.id}"${t.id === sk.shared ? ' selected' : ''}>${t.name}</option>`).join('')}</select>`
      + `<span class="fly-more"><input type="number" step="1" min="8" max="80" value="${T.w}" data-fly="homeW" title="Width"><span>×</span><input type="number" step="1" min="8" max="120" value="${T.d}" data-fly="homeD" title="Depth"><span>ft</span></span>`
      + `<span class="fly-more"><span>@</span><input type="number" step="1" min="6" max="200" value="${sk.homeOC || ''}" placeholder="${T.w + 10}" data-fly="homeOC" title="Row spacing on centre (ft)"><span>o.c.</span></span><button type="button" class="hm-t${sk.homeAlong ? ' on' : ''}" data-act="homeAlong" data-tip="home-along">≈</button><button type="button" class="hm-t" data-act="homeMore" title="Parking per home, separation check, turn">▾</button>`
      + (!sk.homeMore ? '' : `<span class="fly-more"${sh ? ' hidden' : ''}><span title="Parking spaces per home of this type (blank = the residential ratio)">P</span><input type="number" step="0.25" min="0" max="10" value="${Number.isFinite(T.park) ? T.park : ''}" placeholder="ratio" data-fly="homePark" title="Spaces per home of this type"><span title="Minimum separation between homes, edge to edge (blank = no check)">↔</span><input type="number" step="1" min="0" max="100" value="${sk.model.homeSep || ''}" placeholder="sep." data-fly="homeSep" title="Minimum separation between homes (ft)"><span>ft</span><span>⟳</span><input type="number" step="15" value="${Math.round(sk.homeRot * 10) / 10}" data-fly="homeRot" title="Turn (°) — [ and ] while placing"><span>°</span></span>`) + (!sk.homeMore ? '' : `<span class="fly-more"${sh ? ' hidden' : ''}><span data-tip="type-dw">Drive</span><input type="number" step="0.5" min="6" max="20" value="${Number.isFinite(T.dwW) ? T.dwW : ''}" placeholder="${PARK_DEFAULTS.stallW}" data-fly="typeDw" data-tip="type-dw"><span>ft / car</span></span>${sh ? '' : `<span class="fly-more" data-tip="type-form"><span>Fl</span><input type="number" step="1" min="1" max="6" value="${T.floors || 1}" data-fly="typeFl"><select data-fly="typeRoof">${ROOFS.map(([k, l]) => `<option value="${k}"${(T.roof?.type || 'gable') === k ? ' selected' : ''}>${l}</option>`).join('')}</select><input type="number" step="1" min="1" max="24" value="${T.roof?.pitch ?? 6}" data-fly="typePitch" title="Roof pitch (in 12)"><span>:12</span></span>`}${sh ? '' : `<span class="fly-more" data-tip="type-name"><span>Name</span><input type="text" value="${escapeHtml(T.name || '')}" placeholder="Type ${T.id}" data-fly="typeName" style="width:110px"></span>`}${sh ? '' : `<span class="fly-more" data-tip="type-ff"><span>FF</span><input type="number" step="0.5" min="-20" max="20" value="${Number.isFinite(T.ff) ? T.ff : ''}" placeholder="0" data-fly="typeFf"><span>ft</span></span><span class="fly-more" data-tip="type-porch"><span>Porch</span><input type="number" step="1" min="0" max="30" value="${T.porch > 0 ? T.porch : ''}" placeholder="0" data-fly="typePorch"><span>Deck</span><input type="number" step="1" min="0" max="30" value="${T.deck > 0 ? T.deck : ''}" placeholder="0" data-fly="typeDeck"><span>ft</span><select data-fly="typeFront" data-tip="type-front"><option value="">→ road</option><option value="com"${T.front === 'com' ? ' selected' : ''}>→ commons</option></select></span><span class="fly-more" data-tip="type-sys"><span>Systems</span><input type="text" value="${escapeHtml((T.sys || []).join(', '))}" placeholder="roof, HVAC…" data-fly="typeSys" style="width:150px"></span>`}<span class="fly-more"><span data-tip="type-sb">SB</span><input type="number" step="1" min="0" max="500" value="${Number.isFinite(T.sb) ? T.sb : ''}" placeholder="site" data-fly="typeSb" data-tip="type-sb"><span>ft</span></span>`);
  }
  /** Tree tool options: crown ⌀ for a click, the species the next trees take (his palette), and the selected species' figures. */
  function treeFly() {
    const S = spOf(sk.treeSp), L = species(), n = (k, v, mn, mx, st, w, ph, tip) => `<input type="number" step="${st}" min="${mn}" max="${mx}" value="${v ?? ''}" placeholder="${ph}" data-fly="${k}" title="${tip}" style="width:${w}px">`;
    return `<span class="${S ? 'sk-dim' : ''}">Crown ⌀</span><input type="number" step="1" min="3" max="120" value="${sk.treeD}" data-fly="treeD" title="Crown diameter for a click (drag to size it instead)"${S?.d > 0 ? ' disabled' : ''}><span class="sk-u">${uLen()}</span>`
      + `<span class="hm-types" data-tip="species"><button type="button" class="hm-t${S ? '' : ' on'}" data-sp="" title="No species">—</button>${L.map(x => `<button type="button" class="hm-t${S?.id === x.id ? ' on' : ''}" data-sp="${x.id}" title="${escapeHtml(x.name)}">${escapeHtml(x.name.slice(0, 10))}</button>`).join('')}<button type="button" class="hm-t" data-act="spAdd" title="Another species">+</button></span>`
      + `<span class="fly-more" data-tip="species-csv">${L.length ? '<button type="button" class="hm-t" data-act="spCsv">CSV</button>' : ''}<label class="hm-t" style="cursor:pointer">⇪<input type="file" accept=".csv,text/csv" data-fly="spCsvIn" hidden></label></span>`
      + (!S ? '' : `<span class="fly-more" data-tip="species"><input type="text" value="${escapeHtml(S.name)}" data-fly="spName" title="Species name" style="width:110px"><select data-fly="spForm" title="Form">${[['broadleaf', 'Broadleaf'], ['pine', 'Pine'], ['cedar', 'Cedar']].map(([k, l]) => `<option value="${k}"${(S.form || 'broadleaf') === k ? ' selected' : ''}>${l}</option>`).join('')}</select></span>`
        + `<span class="fly-more" data-tip="species"><span>⌀</span>${n('spD', S.d, 3, 120, 1, 42, '—', 'Mature crown ⌀')}<span>h</span>${n('spH', S.h, 5, 150, 1, 42, '—', 'Mature height')}<span>${uLen()}</span></span>`
        + `<span class="fly-more" data-tip="tree-growth"><span>planted ⌀</span>${n('spD0', S.d0, 0, 120, 0.5, 42, '—', 'Crown ⌀ when planted')}<span>+</span>${n('spG', S.g, 0, 20, 0.1, 42, '—', 'Growth per year')}<span>${uLen()} / yr</span><span class="sk-read">${sk.model.trees.filter(t => t.sp === S.id).length + sk.model.plants.filter(p => p.sp === S.id).length} used</span><button type="button" class="hm-t" data-act="spDel" title="Delete the species (its trees keep their own sizes)">🗑</button></span>`);
  }
  /** Species picker for a tree's / woodland's card (only once there is a palette). */
  const spSel = o => (species().length ? `<div class="skc-row" data-tip="species"><span>Species</span><select data-k="sp"><option value="">—</option>${species().map(x => `<option value="${x.id}"${o.sp === x.id ? ' selected' : ''}>${escapeHtml(x.name)}</option>`).join('')}</select></div>` : '');
  /** His species table as CSV: name, form, crown_ft, height_ft, planted_ft, growth_ft_yr (blank = none). A name already in the
   *  palette is updated; a new one is added. Returns how many rows were read. */
  function importSpecies(text) {
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter(l => l.trim());
    const split = l => { const out = []; let cur = '', q = false; for (let i = 0; i < l.length; i++) { const ch = l[i]; if (q) { if (ch === '"' && l[i + 1] === '"') { cur += '"'; i++; } else if (ch === '"') q = false; else cur += ch; } else if (ch === '"') q = true; else if (ch === ',') { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map(x => x.trim()); };
    const H = split(lines.shift() || '').map(h => h.toLowerCase()), col = (...n) => H.findIndex(h => n.includes(h)), ni = col('name', 'species');
    if (ni < 0) return 0;
    const C = { form: col('form'), d: col('crown_ft', 'crown', 'mature_ft'), h: col('height_ft', 'height'), d0: col('planted_ft', 'planted'), g: col('growth_ft_yr', 'growth', 'ft_yr') };
    let n = 0; before();
    for (const l of lines) {
      const c = split(l), name = (c[ni] || '').slice(0, 40); if (!name) continue;
      let S = species().find(x => x.name.toLowerCase() === name.toLowerCase());
      if (!S) { S = { id: `s${Date.now().toString(36)}${n}`, name }; species().push(S); }
      if (C.form >= 0 && ['broadleaf', 'pine', 'cedar'].includes((c[C.form] || '').toLowerCase())) S.form = c[C.form].toLowerCase();
      for (const k of ['d', 'h', 'd0', 'g']) { if (C[k] < 0) continue; const v = Number(c[C[k]]); if (c[C[k]] === '' || !(v > 0)) delete S[k]; else S[k] = Math.min(k === 'g' ? 20 : 150, v); }
      n++;
    }
    if (!n) unBefore(); else { changed(true); treeFlyRefresh(); }
    return n;
  }
  function treeFlyRefresh() { const f = bar.querySelector('[data-for="tree"]'); if (f) f.innerHTML = treeFly(); }
  function homeFlyRefresh() { const f = bar.querySelector('[data-for="home"]'); if (f) f.innerHTML = homeFly(); }
  /** Corners of a home footprint centred at c (native units), turned by the tool's angle. */
  function homeRing(c, T) {
    const a = sk.homeRot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    const hw = T.w * perFt() / 2, hd = T.d * perFt() / 2;
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => [c[0] + x * ca - y * sa, c[1] + x * sa + y * ca]);
  }
  /** Turn (degrees) that lays a home's width along the contours at c: across the fall line (null on flat ground). */
  function contourRot(c) {
    const h = 10 * perFt(), gx = zGround([c[0] + h, c[1]]) - zGround([c[0] - h, c[1]]), gy = zGround([c[0], c[1] + h]) - zGround([c[0], c[1] - h]);
    if (Math.hypot(gx, gy) < 1e-6) return null;
    const r0 = ((Math.atan2(gx, -gy) * 180 / Math.PI) + 360) % 360;
    // The gradient at the centre is a first guess; on curved ground, the turn within ±45° that levels the footprint's width wins.
    const T = placeT(), keep = sk.homeRot; let best = r0, bv = Infinity;
    try { for (let d = -45; d <= 45; d += 1.5) { sk.homeRot = r0 + d; const v = siteFall(homeRing(c, T)).sw + Math.abs(d) * 1e-4; if (v < bv) { bv = v; best = r0 + d; } } } finally { sk.homeRot = keep; }
    return (best + 360) % 360;
  }
  /** The ground under a footprint: fall (output units, highest corner − lowest) and the slope along its width and depth (%). */
  function siteFall(P) {
    const z = P.map(zGround), fall = Math.max(...z) - Math.min(...z), W = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / perFt() * outPerFt(), D = Math.hypot(P[3][0] - P[0][0], P[3][1] - P[0][1]) / perFt() * outPerFt();
    const sw = Math.abs((z[1] + z[2]) - (z[0] + z[3])) / 2 / (W || 1) * 100, sd = Math.abs((z[3] + z[2]) - (z[0] + z[1])) / 2 / (D || 1) * 100;
    return { fall, sw, sd };
  }
  const fallTag = F => `${fmtLen(F.fall / outPerFt() * perFt())} fall · ${F.sw.toFixed(0)}% ↔ ${F.sd.toFixed(0)}% ↕`;
  /** On-centre spacing along a row (feet): typed, else the type's width + 10 ft (a placeholder gap). */
  const homeOC = T => Math.max(T.w + 2, sk.homeOC || T.w + 10);
  /** Centres of a row from a to b (native), one every on-centre spacing. */
  function homeRow(a, b, T) {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), s = homeOC(T) * perFt(), n = Math.max(1, Math.floor(L / s + 1e-6) + 1);
    const ux = L ? (b[0] - a[0]) / L : 1, uy = L ? (b[1] - a[1]) / L : 0;
    return Array.from({ length: n }, (_, i) => [a[0] + ux * s * i, a[1] + uy * s * i]);
  }
  function placeHomes(cs, opts) {
    const T = placeT();
    if (!cs.length) return;
    before();
    const uses = scheme().uses, use = uses.some(u => u.key === 'residential') ? 'residential' : uses[0].key;
    let o;
    const keep = sk.homeRot;
    for (const c of cs) {
      if (c.rot != null) sk.homeRot = c.rot;              // a home with its own turn (along a road)
      const at = c.c || c;
      o = { id: uid(), use, ftf: metric() ? 3 : 10, home: T.id, prm: { pts: homeRing(at, T), floors: T.floors || 1, court: 0, step: null, roof: T.roof ? { ...T.roof } : { type: 'gable', pitch: 6 } } };
      if (sk.shared) { delete o.home; o.shared = T.id; if (uses.some(u => u.key === 'civic')) o.use = 'civic'; if (T.ftf) o.ftf = T.ftf * outPerFt(); if (T.roof === 'flat') o.prm.roof = null; }
      if (c.drv > 0) o.drv = Math.round(c.drv * 10) / 10;   // placed along a road: curb to front wall (ft)
      if (sk.phView && sk.lastPh > 1) o.ph = sk.lastPh;
      regen(o);
      sk.model.masses.push(o);
    }
    sk.homeRot = keep;
    if (!opts?.keepSel) sk.sel = null;            // carry on placing: no card in the way when the tool goes back to Select
    changed();
  }
  /**
   * Homes along both or one side of a road / drive: type and on-centre spacing from the Home tool, set back
   * from the back of the walk (or the curb) by `setback` ft, width along the road. Skips spots that hit a home
   * already there or the cul-de-sac bulb.
   */
  /** The types a row lays out, in order (row.mix = ['A', 'A', 'B'] repeats along the row), and the envelope it is spaced by:
   *  the widest and deepest of them, so any type fits any place. A single-type row is spaced by its own type. */
  const rowTypes = row => row.mix?.length > 1 ? row.mix.filter(t => t === '-' || homeTypes().some(q => q.id === t)) : [row.t];      // '-': an open lot
  function rowEnv(row) {
    const ts = rowTypes(row); if (ts.length < 2) return homeTypeOf(row.t);
    const Q = ts.filter(t => t !== '-').map(homeTypeOf); return { ...homeTypeOf(row.t), w: Math.max(...Q.map(q => q.w)), d: Math.max(...Q.map(q => q.d)) };
  }
  function homesAlong(d, sides, row) {
    const T = rowEnv(row), oc = Math.max(T.w + 2, row.oc || T.w + 10) * perFt(), w = (d.w || 24) * perFt(), out = [], setback = row.sb || 0;
    const mine = new Set(row.ids || []), gaps = row.gaps || [];
    const bulb = culBulb(d), taken = sk.model.masses.filter(m => m.home && m.prm?.pts && !mine.has(m.id)).map(m => m.prm.pts);
    // Other roads (with their walks) and lots are taken too.
    const ways = sk.model.drives.filter(q => q !== d).flatMap(q => { const W = ((q.w || 24) + 1) * perFt() + 2 * Math.max(q.walkL || 0, q.walkR || 0) * perFt(), L = q.pts.slice(1).map((p, i) => lanePoly(q.pts[i], p, W)), b = culBulb(q); return b ? [...L, b] : L; }).concat(sk.model.lots.map(l => l.pts), d.pts.slice(1).map((p, i) => lanePoly(d.pts[i], p, ((d.w || 24) + 0.8) * perFt())), roadStalls(d).bays);      // and this road itself, round a bend
    const hits = (P, Q) => overlap(bbox(P), bbox(Q)) && (P.some(p => inPoly(Q, ...p)) || Q.some(p => inPoly(P, ...p)) || P.some((a, i) => { const b = P[(i + 1) % P.length]; return Q.some((c, j) => { const e = Q[(j + 1) % Q.length], o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) !== o(a, b, e) && o(c, e, a) !== o(c, e, b); }); }));
    // Property lines (unless one lets rows run past it): a home stays inside the setback line of the property it stands in.
    const rSb = rowTypes(row).filter(t => t !== '-').map(t => homeTypeOf(t).sb).filter(Number.isFinite), BL = (sk.model.bounds || []).map(o => ({ o, s: sbLine(o, rSb.length ? Math.max(...rSb) : null) })), keepIn = BL.length && !BL.every(q => q.o.rowsOut);
    const outside = ring => { if (!keepIn) return false; const c = centroid(ring), q = BL.find(x => inPoly(x.o.pts, ...c)); return q ? !q.o.rowsOut && (!q.s || ring.some(p => !inPoly(q.s, ...p))) : true; };
    const clash = ring => ways.some(Q => hits(ring, Q)) || taken.some(P => hits(ring, P)) || (bulb && ring.some(p => inPoly(bulb, ...p))) || outside(ring);
    for (const [side, sgn] of [['L', 1], ['R', -1]]) {
      if (!sides.includes(side)) continue;
      const walk = (d['walk' + side] || 0) * perFt();
      const off = w / 2 + pkExt(d, side) + (walk ? walk + 0.5 * perFt() : 0.5 * perFt()) + (setback || 0) * perFt() + T.d * perFt() / 2;
      const drv = (walk ? walk + 0.5 * perFt() : 0.5 * perFt()) / perFt() + (setback || 0);   // back of curb → front wall
      const put = (a, ux, uy, t, st) => {
        if (gaps.some(q => Math.abs(q - st) < oc / 2 / perFt())) return;      // a home taken out or moved away by hand
        const nx = -uy * sgn, ny = ux * sgn, rot = Math.atan2(uy, ux) * 180 / Math.PI, c = [a[0] + ux * t + nx * off, a[1] + uy * t + ny * off];
        const keep = sk.homeRot; sk.homeRot = rot; const ring = homeRing(c, T); sk.homeRot = keep;
        if (clash(ring)) return;
        taken.push(ring); out.push({ c, rot, drv, t: st });
      };
      if (d.ctl && rounded(d)) {
        // A rounded road: each home square to the road where it stands, spaced so the closer of its front and back
        // walls keeps the on-centre distance from its neighbour (the back wall inside a bend, the front outside it).
        const seg = []; let Lt = 0;
        for (let i = 0; i < d.pts.length - 1; i++) { const a = d.pts[i], b = d.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > 1e-9) { seg.push({ a, L, s: Lt, ux: (b[0] - a[0]) / L, uy: (b[1] - a[1]) / L }); Lt += L; } }
        const hd = T.d * perFt() / 2, hw = T.w * perFt() / 2;
        const at = t => {                                 // position and direction at station t (chords blended, so a curve reads as one)
          const k = Math.max(0, seg.findIndex(q => t <= q.s + q.L + 1e-9)), S = t > seg.at(-1).s + seg.at(-1).L ? seg.at(-1) : seg[k], f = (t - S.s) / S.L, N = f < 0.5 ? seg[k - 1] : seg[k + 1];
          let ux = S.ux, uy = S.uy;
          if (N && S.ux * N.ux + S.uy * N.uy > 0.97) { const w = Math.abs(f - 0.5); ux = S.ux * (1 - w) + N.ux * w; uy = S.uy * (1 - w) + N.uy * w; const l = Math.hypot(ux, uy); ux /= l; uy /= l; }
          const p = [S.a[0] + S.ux * (t - S.s), S.a[1] + S.uy * (t - S.s)], nx = -uy * sgn, ny = ux * sgn;
          return { p, ux, uy, F: [p[0] + nx * (off - hd), p[1] + ny * (off - hd)], B: [p[0] + nx * (off + hd), p[1] + ny * (off + hd)] };
        };
        const gap = (A, B) => ((B.F[0] - A.F[0]) * A.ux + (B.F[1] - A.F[1]) * A.uy < 0 || (B.B[0] - A.B[0]) * A.ux + (B.B[1] - A.B[1]) * A.uy < 0 ? 0 : Math.min(Math.hypot(A.F[0] - B.F[0], A.F[1] - B.F[1]), Math.hypot(A.B[0] - B.B[0], A.B[1] - B.B[1])));
        const run = t0 => {
          const ts = [t0]; let A = at(t0); const st = perFt();
          for (let t = t0 + st; t <= Lt - hw + 1e-6; t += st) {
            if (gap(A, at(t)) < oc) continue;
            let lo = t - st, hi = t; for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; if (gap(A, at(m)) < oc) lo = m; else hi = m; }
            ts.push(hi); t = hi; A = at(hi);
          }
          return ts;
        };
        if (Lt >= 2 * hw) {
          const r0 = run(hw), r1 = run(hw + Math.max(0, Lt - hw - r0.at(-1)) / 2);       // centred on the road where that fits as many
          for (const t of r1.length >= r0.length ? r1 : r0) { const q = at(t); put(q.p, q.ux, q.uy, 0, t / perFt()); }
        }
        continue;
      }
      for (let i = 0, run = 0; i < d.pts.length - 1; run += Math.hypot(d.pts[i + 1][0] - d.pts[i][0], d.pts[i + 1][1] - d.pts[i][1]), i++) {
        const a = d.pts[i], b = d.pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < oc) continue;
        const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L;
        const n = Math.floor((L - T.w * perFt()) / oc) + 1, start = (L - (n - 1) * oc) / 2;
        for (let k = 0; k < n; k++) put(a, ux, uy, start + k * oc, (run + start + k * oc) / perFt());
      }
    }
    return out;
  }
  // Rows of homes belong to their road (d.rows.L / .R = { t: type, oc, sb, gaps, ids, ts, cs, sig }): change the road, the
  // type, the spacing or the setback and the row is laid out again, each home keeping its own type, components, pad and
  // floor. A home moved, reshaped or deleted by hand leaves the row and its place stays open.
  // Lines made with Offset (o.from = { id, d }) stay parallel to their source until they are edited themselves.
  function follow() {
    const M = sk.model;
    for (const kind of ['walk', 'drive', 'util']) for (const o of list(kind) || []) {
      if (!o.from) continue;
      const src = ['drive', 'walk', 'util'].map(k => list(k)?.find(q => q.id === o.from.id)).find(Boolean);
      if (!src || lineSig(o.pts) !== o.from.mine) { delete o.from; continue; }
      if (lineSig(src.pts) === o.from.src) continue;
      layOffset(o, kind, src, o.from.d);
    }
    // Structures placed along a line (hydrants on a main, poles along a road) keep their distance along it, until moved by hand.
    for (const st of M.upts || []) {
      if (!st.on) continue;
      const src = ['drive', 'walk', 'util'].map(k => list(k)?.find(q => q.id === st.on.id)).find(Boolean);
      if (!src || lineSig(st.pts) !== st.on.mine) { delete st.on; continue; }
      if (lineSig(src.pts) === st.on.src) continue;
      st.pts = [pointAlong(st.on.d ? offsetLine(src.pts, st.on.d) : src.pts, st.on.t)]; st.on.src = lineSig(src.pts); st.on.mine = lineSig(st.pts);
    }
    const byId = new Map(M.masses.map(m => [m.id, m])), free = m => m.home && !m.rd && m.prm?.pts;
    for (const d of M.drives) for (const side of ['L', 'R']) {
      const row = d.rows?.[side]; if (!row) continue;
      const mid = m => { const P = m.prm.pts; return [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; };
      const ids = [], drop = [];
      row.ids.forEach((id, i) => {
        const m = byId.get(id), c = m?.prm?.pts?.length === 4 && m.rd === d.id ? mid(m) : null;
        if (c && Math.hypot(c[0] - row.cs[i][0], c[1] - row.cs[i][1]) < 0.02 * perFt()) { ids.push(id); return; }
        if (m) delete m.rd; row.gaps.push(row.ts[i]); drop.push(i);
      });
      const T = rowEnv(row), mixT = rowTypes(row), mixK = mixT.length > 1 ? mixT.join('') : '', near = sk.model.drives.filter(q => q !== d).map(q => [lineSig(q.pts), q.w, q.walkL, q.walkR, q.culR]);
      const sig = JSON.stringify([lineSig(d.pts), d.w, d.pk || 0, d.walkL || 0, d.walkR || 0, d.culR || 0, row.t, mixK, row.oc || 0, row.sb || 0, row.gaps.length, T.w, T.d, mixT.map(t => homeTypeOf(t)?.sb ?? ''), near, M.lots.map(l => lineSig(l.pts)), M.masses.filter(free).map(m => lineSig(m.prm.pts)), (M.bounds || []).map(b => [lineSig(b.pts), b.sb || 0, b.sbE || 0, !!b.rowsOut])]);
      if (sig === row.sig && !drop.length) continue;
      const old = row.ids.filter((_, i) => !drop.includes(i)).map(id => byId.get(id));
      row.ids = old.map(m => m.id);
      const spots = homesAlong(d, side, row).map((q, j) => ({ ...q, j })).filter(q => !(mixK && mixT[q.j % mixT.length] === '-')), keep = sk.homeRot, uses = scheme().uses, use = uses.some(u => u.key === 'residential') ? 'residential' : uses[0].key;
      const made = spots.map((q, i) => {
        let m = old[i]; const like = m || old.at(-1);
        if (!m) { m = { id: uid(), use: like?.use || use, ftf: like?.ftf || (metric() ? 3 : 10), home: mixK ? mixT[q.j % mixT.length] : row.t, prm: { floors: T.floors || 1, court: 0, step: null, roof: { type: 'gable', pitch: 6 } } }; { const Th = homeTypeOf(m.home); if (Th.roof) m.prm.roof = { ...Th.roof }; } if (like) for (const k of ['comp', 'pad', 'ff', 'qtyOv']) if (like[k] != null) m[k] = JSON.parse(JSON.stringify(like[k])); if (like?.prm.roof) m.prm.roof = { ...like.prm.roof }; M.masses.push(m); }
        if (mixK && row.mixOn !== mixK) m.home = mixT[q.j % mixT.length];      // a new pattern retypes the row once; a home retyped by hand afterwards keeps its type
        const Tm = homeTypeOf(m.home); sk.homeRot = q.rot;
        // A home of another type in the row keeps its front wall on the setback line.
        const sh = (Tm.d - T.d) / 2 * perFt() * (side === 'L' ? 1 : -1), a = (q.rot + 90) * Math.PI / 180, c = [q.c[0] + Math.cos(a) * sh, q.c[1] + Math.sin(a) * sh];
        m.prm.pts = homeRing(c, Tm); m.rd = d.id; if (q.drv > 0) m.drv = Math.round(q.drv * 10) / 10; else delete m.drv;
        regen(m); return { m, c };
      });
      sk.homeRot = keep;
      const gone = new Set(old.slice(spots.length).map(m => m.id)); if (gone.size) { M.masses = M.masses.filter(m => !gone.has(m.id)); if (sk.sel && gone.has(sk.sel.id)) sk.sel = null; }
      Object.assign(row, { ids: made.map(q => q.m.id), ts: spots.map(q => q.t), cs: made.map(q => q.c), sig }); if (mixK) row.mixOn = mixK; else delete row.mixOn;
    }
  }
  /** The point a distance t (native) along a polyline; past the end, its last point. */
  const pointAlong = (P, t) => { for (let i = 1; i < P.length; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (t <= l || i === P.length - 1) { const f = l ? Math.min(1, t / l) : 0; return [P[i - 1][0] + (P[i][0] - P[i - 1][0]) * f, P[i - 1][1] + (P[i][1] - P[i - 1][1]) * f]; } t -= l; } return P.at(-1); };
  const lineSig = P => { let h = P.length; for (const p of P) h = (h * 31 + Math.round(p[0] * 200) * 7 + Math.round(p[1] * 200)) % 9007199254740; return h; };
  /** Rows on one or both sides of a road on (with the Home tool's type and spacing) or off. */
  function toggleRows(d, sides) {
    before();
    const on = [...sides].every(q => d.rows?.[q]);
    for (const q of sides) {
      if (on) { const gone = new Set(d.rows[q].ids); sk.model.masses = sk.model.masses.filter(m => !gone.has(m.id)); delete d.rows[q]; }
      else if (!d.rows?.[q]) { const o = Object.values(d.rows || {})[0]; (d.rows ||= {})[q] = { t: o?.t || sk.homeType, oc: o ? o.oc : sk.homeOC || null, sb: o ? o.sb : sk.homeSetback || 0, gaps: [], ids: [], ts: [], cs: [], sig: '' }; }
    }
    if (d.rows && !Object.keys(d.rows).length) delete d.rows;
    cardEl.dataset.sig = ''; changed();
    const n = Object.values(d.rows || {}).reduce((a, r) => a + r.ids.length, 0);
    flash(on ? 'Homes removed' : n ? `${n} homes along the road` : 'No room for homes there');
  }
  /** Set a row's pattern of types (one type: a plain row). The homes take the new pattern at the next layout. */
  function setMix(r, cur) {
    if (!cur.some(c => c !== '-')) cur = [r.t];
    if (new Set(cur).size > 1) { r.mix = cur.slice(0, 24); r.t = cur.find(c => c !== '-'); delete r.mixOn; }
    else { r.t = cur[0] || r.t; delete r.mix; delete r.mixOn; for (const id of r.ids) { const m = massById(id); if (m) m.home = r.t; } }
  }
  const placeHome = c => { if (sk.homeAlong) { const r = contourRot(c); if (r != null) sk.homeRot = Math.round(r); } placeHomes([c]); };
  function drawHomeGhost(g) {
    if (sk.tool !== 'home' || sk.drag || sk.op) return;
    const T = placeT(), d = sk.draw?.homeDraw ? sk.draw : null;
    const cs = d?.row ? homeRow(d.a, d.b, T) : sk.homeAt && !d ? [sk.homeAt] : d ? [d.a] : [];
    const zf = sk.v3 ? (p => zGround(p) + 0.3) : null;
    for (const c of cs) {
      const P = homeRing(c, T);
      if (sPath(g, P, zf, true)) { g.fillStyle = colorOf(scheme(), 'residential'); g.globalAlpha = 0.5; g.fill(); g.globalAlpha = 1; g.setLineDash([5, 3]); g.strokeStyle = ORANGE; g.lineWidth = 2; g.stroke(); g.setLineDash([]); }
    }
    if (d?.row) { const q = scr(d.b); if (q) tag(g, q, `${cs.length} × ${T.code || T.id} @ ${fmtLen(homeOC(T) * perFt())}`); }
    else if (cs.length === 1 && !sk.v3) { const P = homeRing(cs[0], T), q = scr(P[2]); if (q) tag(g, [q[0] + 6, q[1] + 14], fallTag(siteFall(P))); }
  }
  function buildBar() {
    const T = tools();
    bar.dataset.set = sk.set;
    // Tools in groups (Building / Parking), each with its hotkey. Undo / redo are Ctrl+Z / Ctrl+Y.
    const btn = t => `<button type="button" class="sk-tool" data-tool="${t.id}" data-tip="${sk.set === 'diagram' ? 'dg' : 'sk'}-${t.id}" aria-label="${t.label}${t.key ? ` (${t.key})` : ''}">${svg(t.icon)}${t.key ? `<kbd>${t.key}</kbd>` : ''}<span>${t.label}</span></button>`;
    // The Sketch or Planning tab's own tools, in groups (app.js gives the layout).
    const lay = sk.set === 'sketch' && sk.layout;
    bar.classList.toggle('m-bar', !!lay);
    bar.innerHTML = (lay ? lay.map(G => `${G.g ? `<div class="sk-grp">${G.g}</div>` : ''}` + G.items.map(it => {
      const t = T.find(x => x.id === it.id); return t ? btn({ ...t, label: it.label || t.label }) : '';
    }).join('')).join('') : T.map(t => `${t.group ? `<div class="sk-grp">${t.group}</div>` : ''}${btn(t)}`).join(''))
      + (sk.set === 'diagram'
        ? `<div class="sk-fly dg-style" data-for="style" hidden><div class="dg-sws">${swatchHtml(sk.style.color)}</div>
            <div class="dg-row"><span class="seg seg-dark">${SIZES.map((z, i) => `<label><input type="radio" name="dg-size" value="${i}"${sk.style.size === i ? ' checked' : ''}><span>${z}</span></label>`).join('')}</span>
            <label class="skc-chk" title="Stand it up from the surface (F)"><input type="checkbox" data-st="stand"${sk.style.stand ? ' checked' : ''}> Upright</label>
            <label class="skc-chk" title="Curve arrows and lines through their points"><input type="checkbox" data-st="curve"${sk.style.curve ? ' checked' : ''}> Curved</label></div></div>`
        : `<div class="sk-fly" data-for="mass" hidden>${SHAPES.map(sh => `<button type="button" class="sk-tool sk-mini" data-shape="${sh.id}" title="${sh.label} (${sh.key})" aria-label="${sh.label}">${svg(sh.icon)}<kbd>${sh.key}</kbd></button>`).join('')}</div>`
          + '<div class="sk-fly sk-num" data-for="push" hidden><span>Distance</span><input type="number" step="0.5" data-fly="dist" title="Type an exact distance for the last push/pull"><span class="sk-u"></span></div>'
          + `<div class="sk-fly sk-num" data-for="walk" hidden><select data-fly="walkSurf" data-tip="walk-surf">${SURFS.map(x => `<option value="${x.id}"${(sk.walkSurf || 'concrete') === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}</select><span>Width</span><input type="number" step="0.5" min="2" max="40" value="${sk.walkW}" data-fly="walkW" title="Sidewalk width"><span class="sk-u"></span></div>`
          + `<div class="sk-fly sk-num sk-home" data-for="home" hidden>${homeFly()}</div>`
          + `<div class="sk-fly sk-num sk-home" data-for="util" hidden><span class="hm-types">${UTILS.map(u => `<button type="button" class="hm-t${(sk.utilType || 'water') === u.id ? ' on' : ''}" data-utl="${u.id}" title="${u.label}" style="color:${u.color}">${u.code}</button>`).join('')}</span><input type="number" min="0" max="96" step="1" value="${sk.utilSize || ''}" placeholder="size" data-fly="utilSize" title="Pipe or conduit size (in)"><span>in</span><span class="hm-types sk-upts">${STRUCTS.map(x => `<button type="button" class="hm-t${sk.utilPt === x.id ? ' on' : ''}" data-upt="${x.id}" title="${x.label} — click to place" style="color:${utilOf(x.ut).color}">${x.code}</button>`).join('')}</span><span title="Hydrant reach: homes whose centre is farther than this (straight line) from every hydrant show red. Blank = no check">FH reach</span><input type="number" min="0" max="2000" step="5" value="${sk.model.fhReach || ''}" placeholder="reach" data-fly="fhReach"><span class="sk-u"></span></div>`
          + `<div class="sk-fly sk-num sk-home" data-for="plant" hidden><span class="hm-types">${LSCAPE.map(x => `<button type="button" class="hm-t${(sk.lsType || 'bed') === x.id ? ' on' : ''}" data-ls="${x.id}" title="${x.label}">${x.code}</button>`).join('')}</span></div>`
          + `<div class="sk-fly sk-num" data-for="dim" hidden><label class="skc-chk" title="Show the placed dimensions on the plan, in 3D, in images and in the proposed DXF"><input type="checkbox" data-fly="dimShow"${sk.model.dimHide ? '' : ' checked'}> Shown</label><label class="skc-chk" title="Snap to a grid (Z)"><input type="checkbox" data-fly="gridOn"${sk.grid ? ' checked' : ''}> Grid</label><input type="number" step="1" min="0.5" max="500" value="${sk.gridS}" data-fly="gridS" title="Grid spacing"><span class="sk-u"></span></div>`
          + `<div class="sk-fly sk-num sk-home" data-for="bound" hidden><button type="button" class="hm-t${sk.parcelPick ? ' on' : ''}" data-act="parcelPick" data-tip="parcel-pick">Parcel</button><span>Setback</span><input type="number" step="1" min="0" max="500" value="${sk.lastSb || ''}" placeholder="0" data-fly="sbDef" title="Setback for the next property line"><span class="sk-u"></span></div>`
          + `<div class="sk-fly sk-num sk-home" data-for="tree" hidden>${treeFly()}</div>`
          + `<div class="sk-fly sk-num sk-home" data-for="select" hidden><button type="button" class="hm-t${sk.gTouch ? ' on' : ''}" data-act="gTouch" data-tip="group-touch">Group</button></div>`
          + `<div class="sk-fly sk-num" data-for="radius" hidden><span>Radius</span><input type="number" step="1" min="0" max="500" value="${sk.radius}" data-fly="radius" title="Radius for the next corner you click"><span class="sk-u"></span></div>`
          + `<div class="sk-fly sk-num" data-for="slope" hidden><span>Pitch</span><input type="number" step="0.5" min="0" max="48" value="${sk.pitch}" data-fly="pitch" title="Rise per 12 of run"><span>: 12</span></div>`);
  }
  buildBar();
  map.getContainer().appendChild(bar);
  L.DomEvent.disableClickPropagation(bar); L.DomEvent.disableScrollPropagation(bar);
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    if (b.dataset.shape) setShape(b.dataset.shape);
    if (b.dataset.ht) { sk.homeType = b.dataset.ht; sk.shared = null; homeFlyRefresh(); draw(); }
    if (b.dataset.act === 'homeAdd') { const L2 = homeTypes(), id = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').find(c => !L2.some(t => t.id === c)); if (id) { const T = homeTypeOf(sk.homeType); L2.push({ ...T, id, name: `Type ${id}` }); sk.homeType = id; sk.shared = null; homeFlyRefresh(); changed(true); } }
    if (b.dataset.utl) { sk.utilType = b.dataset.utl; sk.utilPt = null; }
    if (b.dataset.ls) { sk.lsType = b.dataset.ls; bar.querySelectorAll('[data-ls]').forEach(x => x.classList.toggle('on', x.dataset.ls === sk.lsType)); }
    if (b.dataset.upt) { sk.utilPt = sk.utilPt === b.dataset.upt ? null : b.dataset.upt; sk.draw = null; draw(); }
    if (b.dataset.utl || b.dataset.upt) { bar.querySelectorAll('[data-utl]').forEach(x => x.classList.toggle('on', !sk.utilPt && x.dataset.utl === sk.utilType)); bar.querySelectorAll('[data-upt]').forEach(x => x.classList.toggle('on', x.dataset.upt === sk.utilPt)); }
    if (b.dataset.sp != null) { sk.treeSp = b.dataset.sp || null; treeFlyRefresh(); }
    if (b.dataset.act === 'spAdd') { before(); const id = `s${Date.now().toString(36)}`, base = spOf(sk.treeSp); species().push({ id, name: `Species ${species().length + 1}`, form: base?.form || sk.treeForm || 'broadleaf' }); sk.treeSp = id; changed(true); treeFlyRefresh(); bar.querySelector('[data-fly="spName"]')?.select(); }
    if (b.dataset.act === 'spDel' && spOf(sk.treeSp)) { before(); const S = spOf(sk.treeSp); for (const t of [...sk.model.trees, ...sk.model.plants]) if (t.sp === S.id) { const v = tv(t); if (t.pts.length === 1) { t.d = v.d; t.h = v.h; t.form = v.form; } delete t.sp; } sk.model.species = species().filter(x => x !== S); sk.treeSp = null; changed(); treeFlyRefresh(); }
    if (b.dataset.act === 'spCsv') {
      const q = v => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ''));
      const csv = ['name,form,crown_ft,height_ft,planted_ft,growth_ft_yr', ...species().map(x => [x.name, x.form || 'broadleaf', x.d ?? '', x.h ?? '', x.d0 ?? '', x.g ?? ''].map(q).join(','))].join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'plant-species.csv'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
    if (b.dataset.act === 'homeMore') { sk.homeMore = !sk.homeMore; homeFlyRefresh(); }
    if (b.dataset.act === 'homeAlong') { sk.homeAlong = !sk.homeAlong; if (sk.homeAlong && sk.homeAt) { const r = contourRot(sk.homeAt); if (r != null) sk.homeRot = Math.round(r); } homeFlyRefresh(); draw(); }
    if (b.dataset.act === 'gTouch') { sk.gTouch = !sk.gTouch; b.classList.toggle('on', sk.gTouch); if (!sk.gTouch && grouped().length) { gSet([]); } }
    if (b.dataset.act === 'parcelPick') { sk.parcelPick = !sk.parcelPick; b.classList.toggle('on', sk.parcelPick); sk.draw = null; draw(); }
    if (b.dataset.act === 'undo') doUndo();
    if (b.dataset.act === 'redo') doRedo();
    if (b.dataset.col) setStyle({ color: b.dataset.col });
  });
  bar.addEventListener('change', e => {
    const t = e.target, v = Number(t.value);
    if (t.dataset.fly === 'dimShow') { sk.model.dimHide = !t.checked; changed(true); }
    if (t.dataset.fly === 'shared') { sk.shared = t.value || null; t.blur(); homeFlyRefresh(); draw(); }
    if (t.dataset.fly === 'gridOn') setGrid(t.checked);
    if (t.dataset.fly === 'gridS') { sk.gridS = v > 0 ? v : 10; setGrid(true); }
    if (t.dataset.fly === 'spCsvIn' && t.files?.[0]) { t.files[0].text().then(txt => { const n = importSpecies(txt); ctx.status?.(n ? `${n} species read` : 'No species in that file (needs a "name" column)'); t.value = ''; }); }
    if (t.dataset.fly === 'walkSurf') { sk.walkSurf = t.value; t.blur(); }
    if (t.dataset.fly === 'walkW') sk.walkW = Math.max(2, Number.isFinite(v) ? v : 5);
    if (t.dataset.fly === 'utilSize') sk.utilSize = Number.isFinite(v) && v > 0 ? v : null;
    if (t.dataset.fly === 'homePark') { const T = homeTypeOf(sk.homeType); if (t.value === '') delete T.park; else if (Number.isFinite(v) && v >= 0) T.park = v; changed(true); }
    if (t.dataset.fly === 'fhReach') { if (t.value === '' || !(v > 0)) delete sk.model.fhReach; else sk.model.fhReach = v; changed(true); }
    if (t.dataset.fly === 'typeDw') { const T = placeT(); if (t.value === '' || !(v >= 6)) delete T.dwW; else T.dwW = Math.min(20, v); changed(true); }
    if (['typeFl', 'typeRoof', 'typePitch'].includes(t.dataset.fly) && !sk.shared) {
      const T = placeT(), was = JSON.stringify([T.floors, T.roof]); before();
      if (t.dataset.fly === 'typeFl') T.floors = Math.max(1, Math.min(6, Math.round(v) || 1));
      else T.roof = { type: t.dataset.fly === 'typeRoof' ? t.value : (T.roof?.type || 'gable'), pitch: t.dataset.fly === 'typePitch' ? Math.max(1, Math.min(24, v || 6)) : (T.roof?.pitch ?? 6) };
      if (JSON.stringify([T.floors, T.roof]) === was) unBefore(); else { typeFollow(T, false); changed(true); }
    }
    if (t.dataset.fly === 'typeFf' && !sk.shared) {
      const T = placeT(), nv = t.value === '' || !Number.isFinite(v) ? null : Math.max(-20, Math.min(20, v));
      if (nv !== (Number.isFinite(T.ff) ? T.ff : null)) { before(); if (nv == null) delete T.ff; else T.ff = nv; for (const m of sk.model.masses) if (m.home === T.id && !m.apart) delete m.ff; changed(true); }
    }
    if (t.dataset.fly === 'typeName' && !sk.shared) { const T = placeT(), nm = t.value.trim().slice(0, 40) || `Type ${T.id}`; if (nm !== T.name) { before(); T.name = nm; changed(true); homeFlyRefresh(); } }
    if (t.dataset.fly === 'typeSys' && !sk.shared) {
      const T = placeT(), L = [...new Set(t.value.split(/[,;\n]/).map(x => x.trim()).filter(Boolean))].slice(0, 24);
      if (JSON.stringify(L) !== JSON.stringify(T.sys || [])) { before(); if (L.length) T.sys = L; else delete T.sys; changed(true); }
    }
    if ((t.dataset.fly === 'typePorch' || t.dataset.fly === 'typeDeck') && !sk.shared) {
      const T = placeT(), k = t.dataset.fly === 'typePorch' ? 'porch' : 'deck', nv = v > 0 ? Math.min(30, v) : 0;
      if ((T[k] || 0) !== nv) { before(); if (nv) T[k] = nv; else delete T[k]; changed(true); }
    }
    if (t.dataset.fly === 'typeFront' && !sk.shared) { const T = placeT(); before(); if (t.value) T.front = t.value; else delete T.front; changed(true); t.blur(); }
    if (t.dataset.fly === 'typeSb') { const T = placeT(); if (t.value === '' || !(v >= 0)) delete T.sb; else T.sb = v; changed(true); }
    if (t.dataset.fly === 'homeSep') { if (t.value === '' || !(v > 0)) delete sk.model.homeSep; else sk.model.homeSep = v; changed(true); }
    if (t.dataset.fly === 'homeOC') { sk.homeOC = Number.isFinite(v) && v > 0 ? v : null; draw(); }
    if (t.dataset.fly === 'homeRot') { sk.homeRot = Number.isFinite(v) ? ((v % 360) + 360) % 360 : 0; draw(); }
    if (t.dataset.fly === 'homeW' || t.dataset.fly === 'homeD') { const T = placeT(), k = t.dataset.fly === 'homeW' ? 'w' : 'd'; if (Number.isFinite(v) && v >= 4 && T[k] !== v) { before(); T[k] = v; typeFollow(T, !!sk.shared); changed(true); } homeFlyRefresh(); }
    if (t.dataset.fly === 'sbDef') sk.lastSb = Number.isFinite(v) && v > 0 ? v : 0;
    if (/^sp(Name|Form|D|H|D0|G)$/.test(t.dataset.fly || '') && spOf(sk.treeSp)) {
      const S = spOf(sk.treeSp), was = JSON.stringify(S), k = { spName: 'name', spForm: 'form', spD: 'd', spH: 'h', spD0: 'd0', spG: 'g' }[t.dataset.fly]; before();
      if (k === 'name') S.name = t.value.trim().slice(0, 40) || S.name; else if (k === 'form') S.form = t.value; else if (t.value === '' || !(v > 0)) delete S[k]; else S[k] = Math.min(k === 'g' ? 20 : 150, v);
      if (JSON.stringify(S) === was) unBefore(); else { changed(true); if (k === 'name' || k === 'd') treeFlyRefresh(); }
    }
    if (t.dataset.fly === 'treeD') sk.treeD = Math.max(3, Number.isFinite(v) ? v : 25);
    if (t.dataset.fly === 'radius') sk.radius = Math.max(0, Number.isFinite(v) ? v : 10);
    if (t.dataset.fly === 'pitch') { sk.pitch = Math.max(0, Math.min(48, Number.isFinite(v) ? v : 6)); redoLast('slope'); }
    if (t.dataset.fly === 'dist' && Number.isFinite(v)) redoLast('push', v * kz());
    if (t.name === 'dg-size') setStyle({ size: v });
    if (t.dataset.st) setStyle({ [t.dataset.st]: t.checked });
    if (t.dataset.col === 'custom') setStyle({ color: t.value });
  });
  /** Diagram style for new annotations (and the selected one). */
  function setStyle(ch) {
    Object.assign(sk.style, ch);
    bar.querySelectorAll('[data-col]').forEach(x => x.classList.toggle('on', x.dataset.col === sk.style.color || (x.dataset.col === 'custom' && sk.style.color.startsWith('#'))));
    const o = sk.sel?.kind === 'note' ? findSel() : null;
    if (o) { before(); applyStyle(o, ch); cardEl.dataset.sig = ''; changed(true); }
  }
  function applyStyle(o, ch) {
    if ('color' in ch) o.color = ch.color;
    if ('size' in ch) { if (WIDTHS[o.type]) o.w = WIDTHS[o.type][ch.size]; o.size = ch.size; }
    if ('stand' in ch && o.type !== 'label') o.stand = ch.stand;
    if ('curve' in ch) o.curve = ch.curve;
  }
  /** Two columns when the toolbar is taller than the view. */
  /** Columns for a grouped toolbar (this one, or Site design's): as few as fit between its top and the numbers strip. */
  function fitBar(el = bar) {
    if (!el || el.hidden) return;
    if (el.classList.contains('m-bar') && !el.querySelector(':scope > .mt-fold')) {   // fold to icons / unfold (|), remembered per browser
      const f = document.createElement('button'); f.type = 'button'; f.className = 'mt-fold'; f.dataset.tipText = 'Toolbar: icons only / names (|)'; f.setAttribute('aria-label', 'Fold the toolbar'); f.textContent = '\u2039';
      el.appendChild(f);
    }
    el.classList.remove('two', 'four');
    const strip = document.getElementById('mstrip'), sh = strip && !strip.hidden ? strip.offsetHeight + 24 : 46;
    const H = (el.parentElement?.clientHeight || 0) - (el.classList.contains('m-bar') ? Math.max(78, el.offsetTop) + sh + 8 : 16);   // grouped bar: under the zoom (lower in 3D), above the numbers strip
    if (H > 0 && el.offsetHeight > H) el.classList.add('two');
    if (H > 0 && el.offsetHeight > H && el.classList.contains('m-bar')) el.classList.add('four');     // a short screen: four columns, nothing hidden under the strip
  }
  window.addEventListener('resize', () => requestAnimationFrame(() => fitBar()));
  function foldBars(on = !document.body.classList.contains('mt-compact')) {
    document.body.classList.toggle('mt-compact', on);
    try { localStorage.setItem('c2r-mt-compact', on ? '1' : ''); } catch { /* storage off: this session only */ }
    document.querySelectorAll('.sketch-bar.m-bar').forEach(b => { b.querySelector(':scope > .mt-fold') && (b.querySelector(':scope > .mt-fold').textContent = on ? '\u203a' : '\u2039'); fitBar(b); });
  }
  try { if (localStorage.getItem('c2r-mt-compact') === '1') document.body.classList.add('mt-compact'); } catch { /* none */ }
  document.addEventListener('click', e => { if (e.target.closest?.('.mt-fold')) { e.preventDefault(); e.stopPropagation(); foldBars(); } }, true);
  document.addEventListener('keydown', e => { if (e.key !== '|' || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return; e.preventDefault(); foldBars(); });
  /** The tool is on the tab's toolbar (Sketch and Planning each have their own; Diagram has one list). */
  const inBar = t => sk.set !== 'sketch' || !sk.layout || sk.layout.some(G => G.items.some(x => x.id === t));
  // The first touch anywhere brings the Select tool's Group toggle out (mouse and keyboard have Shift).
  document.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !sk.touchSeen) { sk.touchSeen = true; if (sk.tool === 'select') { const f = bar.querySelector('.sk-fly[data-for="select"]'); if (f) f.hidden = false; } } }, true);
  function setTool(t) {
    if (!tools().some(x => x.id === t)) t = 'select';
    if (!inBar(t)) { if (sk.active && ctx.openTool) { ctx.openTool(t); return; } t = 'select'; }      // a tool of the other tab (Sketch / Planning): go there
    if (t !== 'radius') sk.rpopClose?.();
    sk.tool = t; sk.draw = null; sk.hov = null;
    card();
    bar.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === t));
    fitBar();
    bar.querySelectorAll('.sk-fly').forEach(f => {
      f.hidden = f.dataset.for === 'style' ? t === 'select' : f.dataset.for === 'select' ? t !== 'select' || !(sk.touchSeen || sk.gTouch || COARSE) : f.dataset.for !== t;
      f.querySelector('.dg-row')?.toggleAttribute('hidden', t === 'paint');
      if (!f.hidden) { f.style.top = "0px"; const hb = host().getBoundingClientRect(), fr = f.getBoundingClientRect(), lp = document.querySelector('.layers-panel:not([hidden])')?.getBoundingClientRect(), R = lp?.width && lp.left > fr.left + 300 ? lp.left : hb.right; f.style.maxWidth = `${Math.max(240, Math.round(R - fr.left - 10))}px`; }      // wraps inside the map instead of running off its edge
    });
    bar.querySelectorAll('.sk-u').forEach(u => { u.textContent = uLen(); });
    setShape(sk.shape, true);
    const drawing = t !== 'select';
    map.getContainer().classList.toggle('sk-drawing', drawing);
    map.getContainer().classList.toggle('sk-paint', t === 'paint');
    sk.v3?.el.classList.toggle('sk-paint', t === 'paint' && sk.active);
    sk.v3?.el.classList.toggle('sk-drawing', drawing && sk.active);
    sk.v3?.sketchNav(sk.active && drawing);
    const hint = hints()[t] + (drawing ? (sk.v3 ? ' Wheel-drag pans, Shift+wheel-drag or right-drag orbits.' : ' Wheel-drag pans.') : '');
    if (hintEl()) hintEl().textContent = hint;
    draw();
  }
  function setShape(s, quiet) {
    sk.shape = s;
    bar.querySelectorAll('[data-shape]').forEach(b => b.classList.toggle('on', b.dataset.shape === s));
    if (!quiet && sk.tool !== 'mass' && sk.set === 'sketch') setTool('mass');
  }
  function doUndo() { if (!sk.undo.length) return; sk.redo.push(snapshot()); restore(sk.undo.pop()); }
  function doRedo() { if (!sk.redo.length) return; sk.undo.push(snapshot()); restore(sk.redo.pop()); }

  // ---------------------------------------------------------------- floating property card
  const cardEl = document.createElement('div');
  cardEl.className = 'sk-card'; cardEl.hidden = true;
  map.getContainer().appendChild(cardEl);
  L.DomEvent.disableClickPropagation(cardEl); L.DomEvent.disableScrollPropagation(cardEl);
  const num = (k, v, min, max, step, w = 46) => `<input type="number" data-k="${k}" min="${min}" max="${max}" step="${step}" value="${v}" style="width:${w}px">`;
  function cardHtml(kind, o) {
    if (kind === 'dim') return dimCard(o);
    if (kind === 'mass' && o.shared && !sk.sel2) return sharedRow(o) + cardHtml0(kind, o);
    if (kind === 'mass' && o.home && !sk.sel2) return homeCardRow(o) + cardHtml0(kind, o);
    return cardHtml0(kind, o);
  }
  /** Building pad: graded level under the building, a typed distance beyond its walls, at a typed level or the average grade. */
  const padRow = o => `<div class="skc-row skc-nw"><label class="skc-chk" title="Grade a level pad under it; the ground ties back in at the side slope. Cut and fill count it"><input type="checkbox" data-k="padOn"${o.pad ? ' checked' : ''}> Pad</label>${o.pad ? `${num('padOut', o.pad.out ?? '', 0, 100, 1, 34).replace('>', ' placeholder="0">')}<span title="Distance the pad runs past the walls">ft +</span><span>EL</span>${num('padEl', o.pad.el ?? '', -2000, 30000, 0.1, 54).replace('>', ` placeholder="${ctx.autoOut?.(o.id)?.el?.toFixed(1) ?? 'avg'}" title="Pad elevation (blank = average grade)">`)}${sideRow(o.pad.ratio, true)}` : ''}</div>`;
  const sideRow = (r, wall) => `${num('sideR', r ?? '', wall ? 0 : 0.5, 20, 0.5, 34).replace('>', ` placeholder="${sideR(0)}" title="Side slope, horizontal to 1 vertical (blank = the Pad tool's)${wall ? '; 0 = a retaining wall at the pad\'s edge' : ''}">`)}${wall && r === 0 ? '<span class="skc-wall" data-tip="padwall">wall</span>' : '<span>: 1</span>'}`;
  /** A graded road's profile: existing ground (grey) and the road as graded (orange) along its centreline, S to E. */
  function roadProfile(d) {
    const P = d.pts; if (P.length < 2 || !ctx.zExist) return '';
    let L = 0; const cum = [0]; for (let i = 1; i < P.length; i++) cum.push(L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]));
    if (!(L > 0)) return '';
    const N = 64, G = [], R = [];
    for (let k = 0, seg = 1; k <= N; k++) {
      const t = L * k / N; while (seg < P.length - 1 && cum[seg] < t) seg++;
      const a = P[seg - 1], b = P[seg], f = (t - cum[seg - 1]) / ((cum[seg] - cum[seg - 1]) || 1), x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
      G.push(ctx.zExist(x, y)); R.push(ctx.zAt(x, y));
    }
    const all = [...G, ...R].filter(Number.isFinite); if (all.length < 4) return '';
    const lo = Math.min(...all), hi = Math.max(...all), W = 236, H = 54, py = z => (H - 4 - (z - lo) / ((hi - lo) || 1) * (H - 10)).toFixed(1), px = k => (k / N * W).toFixed(1);
    const line = A => A.map((z, k) => Number.isFinite(z) ? `${k && Number.isFinite(A[k - 1]) ? 'L' : 'M'}${px(k)},${py(z)}` : '').join('');
    // Handles to drag up / down: S, E and each bend (where the road passes nearest the bend's corner), at the road's elevation there.
    const zAtT = t => { let seg = 1; while (seg < P.length - 1 && cum[seg] < t) seg++; const a = P[seg - 1], b = P[seg], f = (t - cum[seg - 1]) / ((cum[seg] - cum[seg - 1]) || 1); return ctx.zAt(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f); };
    const hs = [['0', 0], ['1', L]], C = rounded(d) ? d.ctl : P;
    if (C.length - 2 >= 1 && C.length - 2 <= 12) for (let i = 1; i < C.length - 1; i++) {
      let best = Infinity, bt = 0;
      for (let j = 1; j < P.length; j++) { const a = P[j - 1], b = P[j], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, f = Math.max(0, Math.min(1, ((C[i][0] - a[0]) * dx + (C[i][1] - a[1]) * dy) / L2)), dd = Math.hypot(a[0] + dx * f - C[i][0], a[1] + dy * f - C[i][1]); if (dd < best) { best = dd; bt = cum[j - 1] + f * Math.sqrt(L2); } }
      hs.push(['b' + i, bt]);
    }
    const typed = k => k === '0' ? Number.isFinite(d.gr?.el0) : k === '1' ? Number.isFinite(d.gr?.el1) : Number.isFinite(d.gr?.elB?.[k.slice(1)]);
    // Grade of each stretch between S, the bends and E (as graded), written over it where there's room.
    const gs = !d.gr ? '' : [...hs].sort((p, q) => p[1] - q[1]).map((h, i, A) => { if (!i) return ''; const t0 = A[i - 1][1], t1 = h[1], z0 = zAtT(t0), z1 = zAtT(t1), w = (t1 - t0) / L * W; if (!(w > 40) || !Number.isFinite(z0) || !Number.isFinite(z1)) return ''; const g = (z1 - z0) / ((t1 - t0) / perFt() * outPerFt()) * 100; return `<text class="prof-g" x="${((t0 + t1) / 2 / L * W).toFixed(1)}" y="${(Math.min(+py(z0), +py(z1)) - 3).toFixed(1)}" text-anchor="middle">${g >= 0 ? '+' : '−'}${Math.abs(g).toFixed(1)}%</text>`; }).join('');
    // Stretches where the curves were lengthened to meet a typed K: a faint band behind the profile.
    const vcs = (d.gr && ctx.autoOut?.(d.id)?.vr || []).map(([a, b]) => `<rect class="prof-vc" x="${(a * W).toFixed(1)}" y="0" width="${Math.max(1, (b - a) * W).toFixed(1)}" height="${H}"/>`).join('');
    const dots = !d.gr ? '' : hs.map(([k, t]) => { const z = zAtT(t); return Number.isFinite(z) ? `<circle data-ph="${k}" cx="${(t / L * W).toFixed(1)}" cy="${py(z)}" r="4.5" class="${typed(k) ? 'on' : ''}"/>` : ''; }).join('');
    return `<div class="skc-row skc-prof" data-tip="road-profile"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" data-lo="${lo}" data-hi="${hi}" data-h="${H}">${vcs}<path d="${line(G)}L${W},${H}L0,${H}Z" fill="rgba(160,150,135,.22)" stroke="none"/><path d="${line(G)}" fill="none" stroke="#a8a29e" stroke-width="1.2"/><path d="${line(R)}" fill="none" stroke="#f59e0b" stroke-width="2"/><text x="2" y="9">${hi.toFixed(0)}</text><text x="2" y="${H - 1}">${lo.toFixed(0)}</text>${gs}${dots}<text class="prof-z" x="${W - 2}" y="9" text-anchor="end"></text></svg></div>`;
  }
  /** Slope limit of a road or lot: a number grades it, blank leaves it on the ground. */
  const gradeRow = o => `<div class="skc-row"><span title="Grade it no steeper than this: a road takes a profile that balances cut and fill, a lot a plane fitted to the ground. Blank = lies on the ground as it is">Grade ≤</span>${num('grMax', o.gr?.max ?? '', 0, 30, 0.5, 46)}<span>%</span>${o.gr ? sideRow(o.gr.ratio) : ''}</div>`;
  /** Less-used settings of a card, folded under More (stays open or closed per kind). */
  const more = (id, html) => `<details class="skc-more" data-more="${id}"${sk.moreOpen?.[id] ? ' open' : ''}><summary>More</summary>${html}</details>`;
  const courtRows = (o, st) => `<div class="skc-row"><span title="Open courtyard: building depth around it (0 = solid)">Courtyard ring</span>${num('court', o.prm.court || 0, 0, 500, 5)}<span>${uLen()} deep</span></div>
        <div class="skc-row"><span title="Upper floors step back from the outline">Step back above floor</span>${num('stepAt', st.at || 0, 0, 120, 1, 40)}<span>by</span>${num('stepIn', st.inset, 1, 200, 1, 40)}<span>${uLen()}</span></div>`;
  /** A home's type: swap this one, or every home of its type. */
  function sharedRow(o) { return `<div class="skc-row"><b>${escapeHtml(sharedOf(o.shared)?.name || '')}</b></div>`; }
  /** A home's walks: to parking and to the commons (read-only; the plan draws them while it is selected). */
  function walkRow(o) {
    const w = walks().get(o.id); if (!w || (!w.park && !w.com)) return '';
    const f = r => !r ? '—' : r.own ? 'own drive' : metric() ? `${Math.round(r.d * 0.3048)} m` : `${Math.round(r.d)} ft`;
    return `<div class="skc-row skc-read" data-tip="walks"><span>Walk</span>${w.park ? `<span>P ${f(w.park)}</span>` : ''}${w.com ? `<span>⌂ ${f(w.com)}</span>` : ''}</div>`;
  }
  function homeCardRow(o) {
    const n = sk.model.masses.filter(m => m.home === o.home).length;
    return `<div class="skc-row skc-home"><span>Home</span>${homeTypes().map(t => `<button type="button" class="hm-t${t.id === o.home ? ' on' : ''}" data-k="htype" data-ht="${t.id}" title="${t.name} · ${t.w} × ${t.d} ft">${t.id}</button>`).join('')}
      <label class="skc-chk" title="Swap every home of type ${o.home} (${n})"><input type="checkbox" data-k="hall"${sk.homeAll ? ' checked' : ''}> all ${n}</label><button type="button" data-k="editType" data-tip="edit-type">Type ▸</button>${o.rd ? '' : `<label class="skc-chk" data-tip="home-apart"><input type="checkbox" data-k="hapart"${o.apart ? ' checked' : ''}> own</label>`}${o.rd ? '' : `<select data-k="hdw" data-tip="home-drive">${[['', '0-car'], ['1', '1-car'], ['2', '2-car']].map(([v, l]) => `<option value="${v}"${String(o.dw || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>${o.dw > 0 ? `<span data-tip="home-dwa">∠</span>${num('hdwa', o.dwA ?? '', -60, 60, 5, 38).replace('>', ' placeholder="0" data-tip="home-dwa">')}<span>°</span>` : ''}`}</div>${walkRow(o)}`;
  }
  /** A type was edited: every placed copy on its own follows (same centre and turn), except copies set apart. Rows re-lay themselves. */
  function typeFollow(T, shared) {
    const keep = sk.homeRot;
    for (const m of sk.model.masses) {
      if (m.apart || (shared ? m.shared !== T.id : m.home !== T.id) || m.prm?.pts?.length !== 4) continue;
      if (!shared && (m.prm.floors !== (T.floors || 1) || (T.roof && JSON.stringify(m.prm.roof) !== JSON.stringify(T.roof)))) { m.prm.floors = T.floors || 1; if (T.roof) m.prm.roof = { ...T.roof }; regen(m); }
      if (m.rd) continue;
      const P = m.prm.pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2];
      sk.homeRot = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI;
      m.prm.pts = homeRing(c, T); if (!shared && T.floors) m.prm.floors = T.floors; regen(m);
    }
    sk.homeRot = keep;
  }
  /** Re-size a placed home to another type, keeping its centre and turn. */
  function retypeHome(m, id) {
    const T = homeTypeOf(id), P = m.prm?.pts; if (!P || !T) return;
    const c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2], keep = sk.homeRot;
    sk.homeRot = Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI;
    if (m.drv > 0) { const T0 = homeTypeOf(m.home); if (T0) m.drv = Math.max(0, Math.round((m.drv + (T0.d - T.d) / 2) * 10) / 10); }   // same centre: the front wall moves
    m.prm.pts = homeRing(c, T); m.prm.floors = T.floors || 1; m.home = T.id; regen(m);
    sk.homeRot = keep;
  }
  function cardHtml0(kind, o) {
    if (kind === 'mass' && sk.sel2 && massById(sk.sel2.id)) {
      const b = massById(sk.sel2.id);
      return `<div class="skc-row"><b>Two blocks</b><span class="skc-read">${escapeHtml(useLabel(o))} (orange) + ${escapeHtml(useLabel(b))} (dashed)</span></div>
        <div class="skc-row skc-bool">
          <button type="button" data-k="bool-join" data-tip="bool-join">⊕ Join</button>
          <button type="button" data-k="bool-intersect" data-tip="bool-intersect">⊗ Intersect</button>
          <button type="button" data-k="bool-cut" data-tip="bool-cut">⊖ Cut</button></div>
        <div class="skc-row skc-note skc-how">Cut takes the dashed block out of the orange one. The result keeps the orange block's use and floor height. Shift+click again to drop the second block.</div>`;
    }
    if (kind === 'note') {
      const nm = { arrow: 'Arrow', line: 'Line', region: 'Region', label: 'Label' }[o.type];
      return `<div class="skc-row"><b>${nm}</b>${o.on === 'mass' ? '<span class="skc-read">on a building face</span>' : ''}<span style="flex:1"></span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        ${o.type === 'label' ? `<div class="skc-row"><input type="text" data-k="text" value="${escapeHtml(o.text || '')}" style="flex:1;min-width:160px"></div>` : ''}
        <div class="skc-row dg-sws">${swatchHtml(o.color)}</div>
        <div class="skc-row">${o.type !== 'region' ? `<span class="seg seg-dark">${SIZES.map((z, i) => `<label><input type="radio" name="skc-size" value="${i}"${(o.size ?? 1) === i ? ' checked' : ''}><span>${z}</span></label>`).join('')}</span>` : ''}
          ${o.type !== 'label' ? `<label class="skc-chk" title="F"><input type="checkbox" data-k="stand"${o.stand ? ' checked' : ''}> Upright</label>` : ''}
          ${o.type === 'arrow' || o.type === 'line' ? `<label class="skc-chk"><input type="checkbox" data-k="curve"${o.curve ? ' checked' : ''}> Curved</label>` : ''}</div>
        ${o.stand && (o.type === 'line' || o.type === 'region') ? `<div class="skc-row"><span>Height</span>${num('h', o.h || 20, 1, 500, 1)}<span>${uLen()}</span></div>` : ''}
        ${o.type === 'region' ? `<div class="skc-row"><span>Opacity</span><input type="range" data-k="op" min="0.1" max="1" step="0.05" value="${o.op ?? 0.55}"></div>` : ''}`;
    }
    if (kind === 'mass') {
      const head = `<div class="skc-row"><select data-k="use">${scheme().uses.map(u => `<option value="${u.key}"${u.key === o.use ? ' selected' : ''}>${escapeHtml(u.label)}</option>`).join('')}</select>
          <button type="button" data-k="del" title="Delete (Del)">🗑</button></div>`;
      const avg = groundUnder(o, info(o).foot), u = uLen(), ffEl = avg + ffOf(o) * outPerFt();
      const floors = `<div class="skc-row"><span>Floors</span><button type="button" data-k="fl-" title="↓">−</button><output data-o="floors"></output><button type="button" data-k="fl+" title="↑">+</button>
          <span>@</span>${num('ftf', o.ftf, 2, 40, 0.5)}<span>${u}</span></div>
        <div class="skc-row" title="The block sits at the average grade under it; slide the first floor up or down to line it up with a point on the grade"><span>First floor</span><input type="range" data-k="ff" min="-20" max="20" step="0.5" value="${o.ff || 0}" style="flex:1;min-width:90px">
          <output data-o="ff">${(o.ff || 0) > 0 ? '+' : ''}${o.ff || 0} ft</output></div>
        <div class="skc-row skc-read" data-o="ffel">FF ${ffEl.toFixed(1)} · average grade ${avg.toFixed(1)}</div>`;
      if (info(o).sheet) return `${head}<div class="skc-row skc-note skc-how">Flat shape — pull it up with Push/Pull (U).</div><div class="skc-row skc-read" data-o="read"></div>`;
      if (!o.prm) return `${head}${floors}<div class="skc-row skc-note skc-how">Edited by hand — shape it with Draw, Push/Pull, Slope and Ctrl+drag.</div><div class="skc-row skc-read" data-o="read"></div>`;
      const r = o.prm.roof || { type: 'flat', pitch: 6 }, st = o.prm.step || { at: 0, inset: 10 };
      if (o.home) return `<div class="skc-row" title="Finished floor against the average grade under it"><span>First floor</span>${num('ffn', ffOf(o), -20, 20, 0.5, 46)}<span>ft ±</span><span class="skc-read" data-o="ffel">FF ${ffEl.toFixed(1)}</span><span style="flex:1"></span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        ${padRow(o)}
        <div class="skc-row skc-read" data-o="read"></div>
        ${more('home', `<div class="skc-row"><span>Use</span><select data-k="use">${scheme().uses.map(u2 => `<option value="${u2.key}"${u2.key === o.use ? ' selected' : ''}>${escapeHtml(u2.label)}</option>`).join('')}</select></div>
        <div class="skc-row"><span>Floors</span><button type="button" data-k="fl-" title="↓">−</button><output data-o="floors"></output><button type="button" data-k="fl+" title="↑">+</button><span>@</span>${num('ftf', o.ftf, 2, 40, 0.5)}<span>${u}</span></div>
        <div class="skc-row seg seg-dark" title="Roof form (Shift+R)">${ROOFS.map(([k, l]) => `<label><input type="radio" name="skc-roof" value="${k}"${r.type === k ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
        ${r.type !== 'flat' ? `<div class="skc-row"><span>Pitch</span>${num('pitch', r.pitch, 0.5, 24, 0.5, 42)}<span>: 12</span>${r.type === 'shed' ? '<button type="button" data-k="flip" title="Turn the slope around">⇄</button>' : ''}</div>` : ''}
        ${courtRows(o, st)}`)}`;
      return `${head}${floors}
        <div class="skc-row seg seg-dark" title="Roof form (Shift+R)">${ROOFS.map(([k, l]) => `<label><input type="radio" name="skc-roof" value="${k}"${r.type === k ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div>
        ${r.type !== 'flat' ? `<div class="skc-row"><span>Pitch</span>${num('pitch', r.pitch, 0.5, 24, 0.5, 42)}<span>: 12</span>${r.type === 'shed' ? '<button type="button" data-k="flip" title="Turn the slope around">⇄</button>' : ''}</div>` : ''}
        ${padRow(o)}
        ${more('mass', courtRows(o, st))}
        <div class="skc-row skc-read" data-o="read"></div>`;
    }
    if (kind === 'lot') {
      return `<div class="skc-row seg seg-dark">${[90, 60, 45].map(a => `<label><input type="radio" name="skc-ang" value="${a}"${o.stall === a ? ' checked' : ''}><span>${a}°</span></label>`).join('')}
          <button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        <div class="skc-row"><span>Rows</span><button type="button" data-k="rot-" title="Turn ([)">⟲</button><button type="button" data-k="rot0" title="Line up with the longest side">auto</button><button type="button" data-k="rot+" title="Turn (])">⟳</button>
          <button type="button" data-k="sh-" title="Slide rows (↑)">▲</button><button type="button" data-k="sh+" title="Slide rows (↓)">▼</button></div>
        <div class="skc-row"><span title="Landscape strip inside the lot edge">Edge buffer</span>${num('setback', o.setback || 0, 0, 100, 1, 42)}<span>ft</span>
          <span title="Accessible spaces go at the row ends nearest the building; drag the blue spaces to move them">Accessible</span>${o.accAt ? '<span class="skc-read">placed by hand</span><button type="button" data-k="accAuto" title="Back to the row ends nearest the building">auto</button>' : '<span class="skc-read">auto</span>'}</div>
        <div class="skc-row"><label class="skc-chk"><input type="checkbox" data-k="endIslands"${o.endIslands ? ' checked' : ''}> End islands</label>
          <span>Island every</span>${num('islandEvery', o.islandEvery || 0, 0, 40, 1, 38)}<span>stalls</span></div>
        ${gradeRow(o)}
        <div class="skc-row skc-read" data-o="read"></div>
        ${more('lot', (() => { const D = PARK_DEFAULTS, q = o.dim || {}, n = (k, ph, w) => num(`dim.${k}`, q[k] ?? '', 1, 80, 0.5, w || 40).replace('>', ` placeholder="${ph}">`);
          return `<div class="skc-row"><span title="Stall width × length">Stall</span>${n('stallW', D.stallW)}<span>×</span>${n('stallL', D.stallL)}<span title="Drive aisle between the rows">Aisle</span>${n('aisle', D.aisle[o.stall] ?? D.aisle[90])}<span>ft</span></div>
        <div class="skc-row"><span title="Width of the end and in-row planter islands">Island</span>${n('islandW', 9)}<span title="Accessible stall width, access aisle, van access aisle — 2010 ADA Standards 502.2, 502.3">Acc.</span>${n('accW', D.accW)}${n('accAisle', D.accAisle)}${n('vanAisle', D.vanAisle)}<span>ft</span></div>`; })())}`;
    }
    if (kind === 'drive') {
      const plan = sk.plan;      // on the Sketch tab a drive's card leaves out the road-scale rows (homes, parking along, street trees) unless it has them
      return `<div class="skc-row"><span>${plan ? 'Road' : 'Drive'}</span>${num('w', o.w || 24, 10, 60, 1)}<span>ft wide</span><span style="flex:1"></span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        ${gradeRow(o)}${o.gr ? (() => { const A = ctx.autoOut?.(o.id); return `<div class="skc-row"><span data-tip="road-els">EL</span><span>S</span>${num('grEl0', o.gr.el0 ?? '', -2000, 30000, 0.1, 62).replace('>', ` placeholder="${A?.z0 != null ? A.z0.toFixed(1) : ''}">`)}<span>E</span>${num('grEl1', o.gr.el1 ?? '', -2000, 30000, 0.1, 62).replace('>', ` placeholder="${A?.z1 != null ? A.z1.toFixed(1) : ''}">`)}${A && ((Number.isFinite(o.gr.el0) && Math.abs(A.z0 - o.gr.el0) > 0.05) || (Number.isFinite(o.gr.el1) && Math.abs(A.z1 - o.gr.el1) > 0.05)) ? `<span class="skc-read" style="color:#ffb15c">${A.z0.toFixed(1)} → ${A.z1.toFixed(1)}</span>` : ''}</div>`; })() : ''}${o.gr ? roadProfile(o) : ''}
        <div class="skc-row"><span title="Curb each side (left / right looking from the start, S)">Curb</span>${['curbL', 'curbR'].map(k => `<select data-k="${k}">${[['cg', 'Curb & gutter'], ['roll', 'Rollover'], ['ribbon', 'Ribbon'], ['none', 'None']].map(([v, l]) => `<option value="${v}"${(o[k] || 'cg') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`).join('')}</div>
        <div class="skc-row"><span title="Centerline radius for every bend (blank = sharp corners); a bend below can have its own. Dragging a point afterwards keeps the shape as it is">Bends R</span>${num('bendR', bendOf(o) ?? '', 0, 5000, 5, 46)}<span title="Cul-de-sac at the end (E): pavement radius, blank = none">Cul-de-sac R</span>${num('culR', o.culR ?? '', 0, 200, 1, 46)}<span>ft</span></div>
        ${!plan && !o.rows ? '' : (() => { const r = o.rows?.L || o.rows?.R, t = r?.t || sk.homeType, T = homeTypeOf(t); return `<details class="skc-more skc-rows" data-more="rows"${(o.rows ? sk.moreOpen?.rows !== false : sk.moreOpen?.rows) ? ' open' : ''}><summary data-tip="rows-fold">Homes</summary><div class="skc-row skc-home"><span title="A row of homes along either side. The row follows the road: move it, bend it, widen it and the homes go along; other roads and lots are kept clear">Homes</span>${homeTypes().map(q => { const sd = ['L', 'R'].filter(x => o.rows?.[x] && rowTypes(o.rows[x]).includes(q.id)), on = o.rows ? sd.length : q.id === t, mix = o.rows?.L && o.rows?.R && rowTypes(o.rows.L).join('') !== rowTypes(o.rows.R).join(''); return `<button type="button" class="hm-t${on ? ' on' : ''}" data-k="rowT" data-ht="${q.id}" data-tip="row-type" title="${q.name} · ${q.w} × ${q.d} ft">${q.id}${mix && sd.length === 1 ? `<sub>${sd[0]}</sub>` : ''}</button>`; }).join('')}<button type="button" data-k="along" data-side="L" class="${o.rows?.L ? 'on' : ''}" title="Left side">L</button><button type="button" data-k="along" data-side="R" class="${o.rows?.R ? 'on' : ''}" title="Right side">R</button><button type="button" data-k="along" data-side="LR" title="Both sides">Both</button></div>
        <div class="skc-row"><span title="Spacing on centre (blank = width + 10 ft)">@</span>${num('rowOC', (r ? r.oc : sk.homeOC) ?? '', 0, 300, 1, 44).replace('>', ` placeholder="${(r ? rowEnv(r) : T).w + 10}">`)}<span>ft o.c.</span>${num('setback', (r ? r.sb : sk.homeSetback) ?? '', 0, 100, 1, 40)}<span title="Setback from back of walk / curb">ft back</span><select data-k="dw" title="Driveway to each home in this road's rows: spaces side by side, ${PARK_DEFAULTS.stallW} ft wide each (or the home type's own width), front wall to back of curb. They count as parking where the drive is at least ${PARK_DEFAULTS.stallL} ft long (the usual starting stall, not a code) and that side has no parking along">${[['', '0-car'], ['1', '1-car'], ['2', '2-car']].map(([v, l]) => `<option value="${v}"${String(o.dw || '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></div></details>`; })()}
        ${!plan && !o.pk ? '' : `<div class="skc-row"><span title="Stalls along the straight runs of each side (left / right looking from the start, S), clear of corners, other roads and lots; the curb, walk and homes move back behind them">Park</span>${['L', 'R'].map(q => `<select data-k="pk${q}">${[['', '—'], ['90', '90°'], ['60', '60°'], ['45', '45°'], ['0', 'Parallel']].map(([v, l]) => `<option value="${v}"${String(o.pk?.[q] ?? '') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>`).join('')}</div>`}
        <div class="skc-row"><span title="Sidewalk along each side (0 = none)">Walk</span>${num('walkL', o.walkL || 0, 0, 30, 1, 38)}${num('walkR', o.walkR || 0, 0, 30, 1, 38)}<span>ft wide</span></div>
        ${!plan && !o.stree ? '' : `<div class="skc-row" data-tip="street-trees"><span>Trees @</span>${num('stOc', o.stree?.oc ?? '', 0, 500, 1, 40).replace('>', ' placeholder="—">')}<span>o.c.</span>${num('stOff', o.stree?.off ?? '', 0, 100, 0.5, 36).replace('>', ` placeholder="${3 + Math.max(o.walkL || 0, o.walkR || 0)}">`)}<span>back</span><select data-k="stSides">${[['LR', 'both'], ['L', 'left'], ['R', 'right']].map(([v, l]) => `<option value="${v}"${(o.stree?.sides || 'LR') === v ? ' selected' : ''}>${l}</option>`).join('')}</select>${species().length ? `<select data-k="stSp"><option value="">—</option>${species().map(x => `<option value="${x.id}"${o.stree?.sp === x.id ? ' selected' : ''}>${escapeHtml(x.name)}</option>`).join('')}</select>` : ''}${o.stree?.oc > 0 ? `<label class="skc-chk" data-tip="street-views"><input type="checkbox" data-k="stVw"${o.stree?.vw ? ' checked' : ''}> views</label>${o.stree?.skip?.length ? `<button type="button" data-k="stFill" data-tip="street-gaps">${o.stree.skip.length} gap${o.stree.skip.length > 1 ? 's' : ''} ×</button>` : ''}` : ''}</div>`}
        <div class="skc-row skc-read" data-o="read"></div>
        ${more('drive', `${o.rows ? `<div class="skc-row"><span data-tip="row-mix">Pattern</span><input type="text" data-k="rowMix" maxlength="24" size="8" spellcheck="false" value="${rowTypes(Object.values(o.rows)[0]).length > 1 ? rowTypes(Object.values(o.rows)[0]).join('') : ''}" placeholder="${escapeHtml(Object.values(o.rows)[0].t)}" data-tip="row-mix"></div>` : ''}${o.pk ? `<div class="skc-row"><span title="Stall width × length along this road (blank = 9 × 18 at 90°, 8 × 22 parallel: usual starting sizes, not a code)">Stall</span>${num('pkW', o.pk.W ?? '', 5, 40, 0.5, 40).replace('>', ' placeholder="width">')}<span>×</span>${num('pkD', o.pk.D ?? '', 8, 60, 0.5, 40).replace('>', ' placeholder="length">')}<span>ft</span></div><div class="skc-row"><label class="skc-chk" data-tip="r211"><input type="checkbox" data-k="pkAda"${o.pkAda ? ' checked' : ''}> Accessible spaces (R211)</label>${o.pkAda ? `<span class="skc-read">${roadStalls(o).accReq || 0} of ${roadStalls(o).stalls.length}</span>` : ''}</div>` : ''}<div class="skc-row"><span title="Curb return where it meets a lot or another aisle, and at curb cuts">Turn radius</span>${num('r', o.r ?? 15, 0, 60, 1, 42)}<span>ft</span>
</div>
        <div class="skc-row"><span title="Flared apron and depressed curb where an end leaves all paving (at the street)">Curb cut</span>
          <label class="skc-chk" title="The end you started drawing from (marked S)"><input type="checkbox" data-k="cut0"${cutsOf(o)[0] ? ' checked' : ''}> start</label>
          <label class="skc-chk" title="The end you finished drawing at (marked E)"><input type="checkbox" data-k="cut1"${cutsOf(o)[1] ? ' checked' : ''}> end</label></div>
        ${(() => { const C = rounded(o) ? o.ctl : o.pts, n = C.length - 2; if (n < 1 || n > 12) return '';
          return `<div class="skc-row skc-bends"><span title="Each bend's own radius, numbered from the start (S)">Each bend</span>${Array.from({ length: n }, (_, k) => { const i = k + 1, own = o.bendRs?.[i], ask = own ?? o.bendR, got = rounded(o) ? o.bendEff?.[i] : null, short = ask > 0 && got != null && got < ask - 0.05;
            return `<label title="Bend ${i} (counting from the start, S): its own centerline radius — blank = the road's, 0 = sharp${short ? `. Only ${got} ft fits between the neighbouring bends` : ''}"${short ? ' class="skc-short"' : ''}><span>${i}</span><input type="number" data-k="bendRi" data-i="${i}" min="0" max="5000" step="5" value="${own ?? ''}" placeholder="${o.bendR ?? ''}" style="width:46px">${short ? `<i>${got}</i>` : ''}</label>`; }).join('')}<span>ft</span></div>`; })()}
        ${o.gr ? (() => { const C = rounded(o) ? o.ctl : o.pts, n = C.length - 2; if (n < 1 || n > 12) return '';
          const near = q => { let b = null, bd = Infinity; for (let i = 1; i < o.pts.length; i++) { const a = o.pts[i - 1], c = o.pts[i], dx = c[0] - a[0], dy = c[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)), p = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (d < bd) { bd = d; b = p; } } return b; };
          return `<div class="skc-row skc-bends" data-tip="road-els"><span>Bend EL</span>${Array.from({ length: n }, (_, k) => { const i = k + 1, own = o.gr.elB?.[i], z = ctx.zAt(...near(C[i])); return `<label><span>${i}</span><input type="number" data-k="grElB" data-i="${i}" min="-2000" max="30000" step="0.1" value="${own ?? ''}" placeholder="${Number.isFinite(z) ? z.toFixed(1) : ''}" style="width:58px"></label>`; }).join('')}</div>`; })() : ''}
        ${o.gr ? (() => { const A = ctx.autoOut?.(o.id), k = (key, f) => { const got = A?.[f], ask = o.gr[f], short = ask > 0 && got != null && got < ask - 0.05; return `${num(key, ask ?? '', 0, 2000, 1, 44).replace('>', ` placeholder="${got != null ? Math.floor(got) : '—'}">`)}${short ? `<span class="skc-read" style="color:#ffb15c">${Math.floor(got)}</span>` : ''}`; };
          return `<div class="skc-row" data-tip="road-k"><span>K ≥</span><span>crest</span>${k('grKc', 'kc')}<span>sag</span>${k('grKs', 'ks')}</div>`; })() : ''}
        <div class="skc-row"><label class="skc-chk" title="Traffic one way — arrows on the aisle"><input type="checkbox" data-k="oneWay"${o.oneWay ? ' checked' : ''}> One way</label>
          ${o.oneWay ? '<button type="button" data-k="flipDir" title="Turn the arrows around">⇄ reverse</button>' : ''}</div>`)}`;
    }
    if (kind === 'revit') return `<div class="skc-row"><b>${escapeHtml(o.name || 'Revit building')}</b><span class="skc-read">from Revit ${escapeHtml(o.at || '')}</span><button type="button" data-k="del" title="Remove it from the site (Del)">🗑</button></div>
        <div class="skc-row"><span>Use</span><select data-k="use">${scheme().uses.map(u => `<option value="${u.key}"${u.key === o.use ? ' selected' : ''}>${escapeHtml(u.label)}</option>`).join('')}</select>
          <span>floor area</span>${num('gfa', o.gfa || 0, 0, 1e7, 100, 80)}<span>sf</span></div>
        ${o.gfa ? `<div class="skc-row skc-read">${o.floors || '?'} floor levels · ${Math.round(o.gfa).toLocaleString()} sf in Revit</div>` : ''}<div class="skc-row skc-note skc-how">${o.gfa ? '' : 'No floors came with it: type the floor area for parking. '}Placed where Revit puts it, relative to the site's placement in that model.</div>${rvWhere(o)}`;
    if (kind === 'util') return `<div class="skc-row"><select data-k="ut">${UTILS.map(u => `<option value="${u.id}"${utilOf(o.ut).id === u.id ? ' selected' : ''}>${u.label}</option>`).join('')}</select>${num('size', o.size ?? '', 0, 96, 1, 42)}<span>in</span>${SVC.includes(utilOf(o.ut).id) ? `<label class="skc-chk" data-tip="services"><input type="checkbox" data-k="svc"${o.svc ? ' checked' : ''}> Services</label>` : ''}<button type="button" data-k="del" title="Delete (Del)">🗑</button></div>${['sewer', 'storm'].includes(utilOf(o.ut).id) ? (() => { const G = gravity(o), i = (k, v, ph, w, t) => num(k, v ?? '', -2000, 30000, 0.01, w).replace('>', ` placeholder="${ph}" title="${t}">`);
        return `<div class="skc-row skc-nw"><span title="Invert elevations at the start (S) and end (E)">Inv.</span>${i('inv0', o.inv0, 'S', 60, 'Invert at the start')}${i('sl', o.sl, G ? G.slope.toFixed(2) : '%', 48, 'Slope, falling from the start')}<span>%</span>${i('inv1', Number.isFinite(o.sl) ? null : o.inv1, G ? G.i1.toFixed(2) : 'E', 60, 'Invert at the end')}</div>
        <div class="skc-row skc-nw"><span title="Your minimum slope and cover, for every gravity line; a line below either shows red">Min.</span>${i('minSlope', sk.model.minSlope, '—', 48, 'Minimum slope, your figure')}<span>%</span>${i('minCover', sk.model.minCover, '—', 48, 'Minimum cover over the pipe, your figure')}<span>${uLen()} cover</span></div>
        <div class="skc-row skc-nw" data-tip="pipe-n"><span>n</span>${num('pn', o.pn ?? '', 0.005, 0.1, 0.001, 48).replace('>', ' placeholder="yours">')}${(() => { const F = pipeFull(o, G); return F ? `<span class="skc-read" data-o="full">full ${fmt2(F.Q)} ${metric() ? 'm³/s' : 'cfs'} · ${fmt2(F.v)} ${metric() ? 'm/s' : 'ft/s'}</span>` : ''; })()}</div>${utilOf(o.ut).id === 'storm' ? '<div class="skc-row skc-read" data-o="drain" data-tip="pipe-n"></div>' : ''}`; })() : ''}<div class="skc-row skc-read" data-o="read"></div>${o.svc && SVC.includes(utilOf(o.ut).id) ? `${DEM_U[utilOf(o.ut).id] ? `<div class="skc-row skc-nw" data-tip="util-demand"><span>Per home</span>${num('udem', sk.model.udem?.[utilOf(o.ut).id] ?? '', 0, 1e6, 0.1, 60).replace('>', ' placeholder="—">')}<span>${DEM_U[utilOf(o.ut).id]}</span></div>` : ''}<div class="skc-row skc-read" data-o="dem" data-tip="util-demand"></div>` : ''}`;
    if (kind === 'walk') {
      const gr = o.grade;
      return `<div class="skc-row"><select data-k="surf" data-tip="walk-surf">${SURFS.map(x => `<option value="${x.id}"${surfOf(o).id === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}</select>${num('w', o.w || 5, 2, 40, 0.5, 42)}<span>ft wide</span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        <div class="skc-row seg seg-dark" title="Graded: the ground along the walk is graded to a set slope (a Slope in Site design)"><label><input type="radio" name="skc-wg" value="ground"${gr ? '' : ' checked'}><span>Follows ground</span></label><label><input type="radio" name="skc-wg" value="slope"${gr ? ' checked' : ''}><span>Graded slope</span></label></div>
        ${gr ? `<div class="skc-row"><span>Slope</span><select data-k="wmode">${[['exact', 'exactly'], ['max', 'at most'], ['min', 'at least']].map(([k, l]) => `<option value="${k}"${(gr.mode || 'exact') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>${num('wslope', gr.slope ?? 2, 0, 25, 0.1, 42)}<span>%</span>
          <button type="button" data-k="wflip" title="Run the slope the other way (it falls from the start, S)">⇄</button></div>
        <div class="skc-row skc-note skc-how">Falls from its start (S) at this slope; the ground beside it ties back in. It's a Slope in Site design, kept in step with this walk.</div>` : ''}
        <div class="skc-row skc-read" data-o="read"></div>`;
    }
    if (kind === 'bound') {
      const n = o.pts.length, sfA = area(o.pts) * sfPerNative2();
      return `<div class="skc-row"><b>Property line</b><span class="skc-read">${metric() ? `${fmt2(sfA * 0.092903 / 10000)} ha` : `${fmt2(sfA / 43560)} ac`}</span><span style="flex:1"></span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        <div class="skc-row"><span data-tip="setback">Setback</span>${num('sb', o.sb ?? '', 0, 500, 1, 46).replace('>', ' placeholder="0">')}<span>${uLen()}</span><label class="skc-chk" data-tip="rows-in"><input type="checkbox" data-k="rowsIn"${o.rowsOut ? '' : ' checked'}> rows inside</label><span class="skc-read" data-o="sbn">${(() => { const k = overSetback().size; return k ? `<b class="bad">${k} over</b>` : ''; })()}</span></div>
        ${more('bound', `<div class="skc-row skc-wrap">${Array.from({ length: n }, (_, i) => `<span title="Edge ${i + 1}: ${fmtLen(Math.hypot(o.pts[(i + 1) % n][0] - o.pts[i][0], o.pts[(i + 1) % n][1] - o.pts[i][1]))} (blank = the setback above)">${i + 1}</span>${num('sbE', o.sbE?.[i] ?? '', 0, 500, 1, 40).replace('>', ` data-i="${i}" placeholder="${o.sb ?? 0}">`)}`).join('')}</div>`)}`;
    }
    if (kind === 'plant') return `<div class="skc-row"><select data-k="ls">${LSCAPE.map(x => `<option value="${x.id}"${lsOf(o).id === x.id ? ' selected' : ''}>${x.label}</option>`).join('')}</select><button type="button" data-k="del" title="Delete (Del)">🗑</button></div><div class="skc-row skc-read" data-o="read"></div>
      ${lsOf(o).id === 'wood' ? `${spSel(o)}<div class="skc-row" data-tip="wood-trees"><span>Trees</span>${num('plants', o.plants ?? '', 0, 600, 1, 46).replace('>', ' placeholder="0">')}<select data-k="form">${[['broadleaf', 'Broadleaf'], ['pine', 'Pine'], ['cedar', 'Cedar']].map(([k, l]) => `<option value="${k}"${(o.form || 'broadleaf') === k ? ' selected' : ''}>${l}</option>`).join('')}</select>${o.plants > 0 ? `<label class="skc-chk" data-tip="wood-views"><input type="checkbox" data-k="wVw"${o.vw ? ' checked' : ''}> views</label>` : ''}</div>
      <div class="skc-row" data-tip="wood-trees"><span>Crown ⌀</span>${num('d', spOf(o.sp)?.d > 0 ? spOf(o.sp).d : o.d ?? '', 3, 120, 1, 40).replace('>', ` placeholder="25"${spOf(o.sp)?.d > 0 ? ' disabled' : ''}>`)}<span>height</span>${num('h', spOf(o.sp)?.h > 0 ? spOf(o.sp).h : o.h ?? '', 5, 150, 1, 40).replace('>', ` placeholder="${Math.round(Math.max(12, Math.min(80, (tv(o).d || 25) * 1.2)))}"${spOf(o.sp)?.h > 0 ? ' disabled' : ''}>`)}<span>${uLen()}</span></div>
      <div class="skc-row" data-tip="tree-growth"><span>Planted ⌀</span>${num('d0', o.d0 ?? '', 0, 120, 0.5, 42).replace('>', ' placeholder="—">')}<span>grows</span>${num('tg', o.g ?? '', 0, 20, 0.1, 42).replace('>', ' placeholder="—">')}<span>${uLen()} / yr</span></div>` : ''}
      ${['bed', 'rain'].includes(lsOf(o).id) ? `<div class="skc-row"><span title="${lsOf(o).id === 'rain' ? 'Soil media' : 'Planting mix'} depth — blank counts it by area">${lsOf(o).id === 'rain' ? 'Media' : 'Mix'} depth</span>${num('mixIn', o.mixIn ?? '', 0, 48, 1, 42)}<span>in</span><span title="Plants in the bed">Plants</span>${num('plants', o.plants ?? '', 0, 9999, 1, 50)}</div>` : ''}`;
    if (kind === 'upt') return `<div class="skc-row"><select data-k="st">${STRUCTS.map(x => `<option value="${x.id}"${o.st === x.id ? ' selected' : ''}>${x.code} · ${x.label}</option>`).join('')}</select><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>`;
    if (kind === 'view') { const L = Math.hypot(o.pts[1][0] - o.pts[0][0], o.pts[1][1] - o.pts[0][1]) / perFt(), b = (90 - Math.atan2(o.pts[1][1] - o.pts[0][1], o.pts[1][0] - o.pts[0][0]) * 180 / Math.PI + 360) % 360;
      return `<div class="skc-row" data-tip="view-card"><span>View</span>${num('fov', o.fov || 60, 5, 180, 5, 40)}<span>°</span>${num('vlen', Math.round(L), 10, 20000, 10, 54)}<span>${uLen()}</span><span title="Bearing of the centre line, degrees clockwise from the top of the plan">→</span>${num('vbrg', Math.round(b), 0, 360, 1, 40)}<span>°</span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
        <div class="skc-row"><span title="Eye height above the ground at the spot (blank = 5.5 ft, an assumed standing eye height, not from a standard)">Eye</span>${num('veye', o.eye ?? '', 0, 300, 0.5, 44).replace('>', ' placeholder="5.5">')}<span>${uLen()}</span><span data-tip="view-tgt">Looking at</span>${num('vtgt', o.tgt ?? '', 0, 2000, 1, 44).replace('>', ' placeholder="0" data-tip="view-tgt">')}<span>${uLen()} up</span></div>
        <div class="skc-row skc-read" data-o="read"></div>`; }
    if (kind === 'tree') { const S = spOf(o.sp), v = tv(o), dis = f => (S && (f === 'form' ? S.form : S[f] > 0) ? ' disabled' : '');
      return `${spSel(o)}<div class="skc-row"><select data-k="form"${dis('form')}>${[['broadleaf', 'Broadleaf'], ['pine', 'Pine'], ['cedar', 'Cedar']].map(([k, l]) => `<option value="${k}"${(v.form || 'broadleaf') === k ? ' selected' : ''}>${l}</option>`).join('')}</select><span>crown ⌀</span>${num('d', v.d, 3, 120, 1, 42).replace('>', `${dis('d')}>`)}<span>height</span>${num('h', v.h, 5, 150, 1, 42).replace('>', `${dis('h')}>`)}<span>${uLen()}</span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
      <div class="skc-row" data-tip="tree-growth"><span>Planted ⌀</span>${num('d0', v.d0 ?? '', 0, 120, 0.5, 42).replace('>', ` placeholder="—"${dis('d0')}>`)}<span>grows</span>${num('tg', v.g ?? '', 0, 20, 0.1, 42).replace('>', ` placeholder="—"${dis('g')}>`)}<span>${uLen()} / yr</span></div>`; }
    return `<div class="skc-row"><span>Planter island</span><button type="button" data-k="del" title="Delete (Del)">🗑</button></div>
      <div class="skc-row skc-note skc-how">Round its corners with the Radius tool (F).</div><div class="skc-row skc-read" data-o="read"></div>`;
  }
  // ---------------------------------------------------------------- components and quantities (budget take-off)
  const lenOf = P => { let L = 0; for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); return L; };
  const ringLen = P => lenOf([...P, P[0]]);
  /** Catalogue category and measures (sf, lf, stalls…) of one item. */
  function measure(kind, o) {
    if (kind === 'dim') return null;
    const sf2 = sfPerNative2(), ft = 1 / perFt();
    if (kind === 'mass') { const I = info(o); const foot = area(I.foot || o.v.map(p => [p[0], p[1]])) * sf2; const sv = services().by.get(o.id) || {}, rw = padWall(o); return { cat: o.home ? 'home' : o.shared || 'mass', m: { sf: foot, gfa: massGfa(o), lf: 0, drv: o.drv || 0, dwSf: drivewayOf(o)?.sf || 0, porchSf: porchesOf(o).filter(q => q.kind === 'porch').reduce((a, q) => a + q.sf, 0), deckSf: porchesOf(o).filter(q => q.kind === 'deck').reduce((a, q) => a + q.sf, 0), dwN: drivewayOf(o)?.n || 0, pad: o.pad ? area(padPoly(o)) * sf2 : 0, svcW: sv.water || 0, svcS: sv.sewer || 0, svcE: sv.power || 0, svcG: sv.gas || 0, svcT: sv.telecom || 0, rwLf: rw.lf, rwSf: rw.sf } }; }
    if (kind === 'lot') { const L = lotLayout(o), P = shapeOf(o); return { cat: 'lot', m: { sf: area(P) * sf2, lf: ringLen(P) * ft, stalls: L.total, acc: L.acc } }; }
    if (kind === 'drive') {
      const L = lenOf(o.pts) * ft, w = o.w || 24, side = t => ['curbL', 'curbR'].filter(k => (o[k] || 'cg') === t).length * L;
      const R = o.culR > 0 ? o.culR : 0, bulbSf = R ? Math.PI * R * R - w * R : 0;   // the bulb less the lane already counted inside it
      const bulbLf = R ? Math.max(0, 2 * Math.PI * R - w) : 0, bt = o.curbL || 'cg';      // bulb curb: the left side's type
      const RS = roadStalls(o), pkSf = RS.bays.reduce((t, P) => t + area(P), 0) * sf2, pkLf = RS.nb.L * 2 * (pkOf(o, 'L')?.dep || 0) + RS.nb.R * 2 * (pkOf(o, 'R')?.dep || 0);
      return { cat: 'drive', m: { trees: streetTrees(o, true).length, stalls: RS.n.L + RS.n.R, acc: RS.acc?.size || 0, sf: L * w + Math.max(0, bulbSf) + pkSf, lf: L, cg: pkLf + side('cg') + (bt === 'cg' ? bulbLf : 0), roll: side('roll') + (bt === 'roll' ? bulbLf : 0), ribbon: side('ribbon') + (bt === 'ribbon' ? bulbLf : 0), walkSf: roadWalks(o).reduce((t, [a, b, ww]) => t + Math.hypot(b[0] - a[0], b[1] - a[1]) * ww, 0) * sf2, ramps: roadWalks(o).ramps || 0 } };
    }
    if (kind === 'walk') { const L = lenOf(o.pts) * ft, w = o.w || 5; return { cat: surfOf(o).cat, m: { sf: L * w, lf: L } }; }
    if (kind === 'util') return { cat: utilOf(o.ut).id, m: { lf: lenOf(o.pts) * ft } };
    if (kind === 'island' || kind === 'plant') { const P = shapeOf(o, kind), sf = area(P) * sf2; return { cat: kind === 'plant' ? lsOf(o).cat : kind, m: { sf, lf: ringLen(P) * ft, mixIn: o.mixIn || 0, plants: kind === 'plant' && o.vw && lsOf(o).id === 'wood' ? woodTrees(o, true).length : o.plants || 0 } }; }
    if (kind === 'tree') return { cat: 'tree', m: { ea: 1 } };
    if (kind === 'bound') return { cat: 'bound', m: { sf: area(o.pts) * sf2, lf: ringLen(o.pts) * ft } };
    if (kind === 'upt') return { cat: structOf(o.st).id, m: { ea: 1 } };
    return null;
  }
  /** A pad with 0 : 1 sides has a retaining wall all round: { lf, sf, hmax } — exposed height from the pad to the ground 2 ft outside
   *  (another pad there counts at its own level), sampled every 2 ft; lengths where it is under 0.05 ft are left out. */
  function padWall(m) {
    if (m.pad?.ratio !== 0) return { lf: 0, sf: 0, hmax: 0 };
    const key = `${sk.ver}|${ctx.groundVer?.() || 0}`, c0 = (sk.pwC ||= new Map()).get(m.id);
    if (c0?.key === key) return c0.r;
    const el = ctx.autoOut?.(m.id)?.el, P = padPoly(m), ft = perFt(), r = { lf: 0, sf: 0, hmax: 0 };
    if (Number.isFinite(el) && P.length > 2) {
      const c = [P.reduce((t, p) => t + p[0], 0) / P.length, P.reduce((t, p) => t + p[1], 0) / P.length], toFt = 1 / outPerFt();
      for (let i = 0; i < P.length; i++) {
        const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > 0)) continue;
        let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if ((mid[0] - c[0]) * nx + (mid[1] - c[1]) * ny < 0) { nx = -nx; ny = -ny; }
        const n = Math.max(1, Math.round(L / (2 * ft))), seg = L / n / ft;
        for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t + nx * 2 * ft, y = a[1] + (b[1] - a[1]) * t + ny * 2 * ft, z = ctx.zAt(x, y), h = Number.isFinite(z) ? Math.abs(el - z) * toFt : 0; if (h < 0.05) continue; r.lf += seg; r.sf += seg * h; r.hmax = Math.max(r.hmax, h); }
      }
    }
    sk.pwC.set(m.id, { key, r });
    return r;
  }
  // Services: a main with "Services" on feeds every home and shared building for which it is the nearest main of its kind
  // with services on — a straight run from the point on the main nearest the building's centre to the nearest point of its wall.
  const SVC = ['water', 'sewer', 'power', 'gas', 'telecom'];
  /** Unit for his demand per home, by utility (none ship; telecom has none). */
  const DEM_U = { water: 'gpd', sewer: 'gpd', power: 'kVA', gas: 'cfh' };
  const nearOn = (P, q) => { let best = null; for (let i = 0; i < P.length - 1; i++) { const a = P[i], b = P[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / L2)) : 0, p = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!best || d < best.d) best = { p, d }; } return best; };
  function services() {
    if (sk.svcC?.ver === sk.ver) return sk.svcC;
    const out = { ver: sk.ver, runs: [], by: new Map(), n: new Map() };
    const mains = (sk.model.utils || []).filter(u => u.svc && SVC.includes(utilOf(u.ut).id) && u.pts.length > 1);
    if (mains.length) for (const m of sk.model.masses) {
      if (!m.home && !m.shared) continue;
      const R = m.prm?.pts?.length > 2 ? m.prm.pts.map(p => [p[0], p[1]]) : m.v.filter(p => p[2] < 1e-6).map(p => [p[0], p[1]]);
      if (R.length < 3) continue;
      const c = [R.reduce((t, p) => t + p[0], 0) / R.length, R.reduce((t, p) => t + p[1], 0) / R.length], ring = [...R, R[0]];
      const best = {};
      for (const u of mains) { const ut = utilOf(u.ut).id, q = nearOn(u.pts, c); if (q && (!best[ut] || q.d < best[ut].q.d)) best[ut] = { u, q }; }
      const rec = {};
      for (const [ut, { u, q }] of Object.entries(best)) {
        const w = nearOn(ring, q.p), len = w.d / perFt();
        out.runs.push({ ut, a: q.p, b: w.p, mid: m.id, uid: u.id }); rec[ut] = len;
        const t = out.n.get(u.id) || { n: 0, lf: 0, ph: {} }; t.n++; t.lf += len; const pq = t.ph[phaseOf(m)] ||= { h: 0, o: 0, lf: 0 }; pq[m.home ? 'h' : 'o']++; pq.lf += len; out.n.set(u.id, t);
      }
      out.by.set(m.id, rec);
    }
    sk.svcC = out;
    return out;
  }
  /** Every item with its measures, for the take-off. */
  /** Hard surface drawn in the Sketch (sf): roofs (footprints and porches; decks left out), lots, roads + their walks, sidewalks, patios. Overlaps are not netted out. */
  function imperviousSf() {
    if (sk.impC?.ver === sk.ver) return sk.impC.t;
    let t = 0;
    for (const o of sk.model.masses) if (!info(o).sheet) { const m = measure('mass', o).m; t += (m.sf || 0) + (m.dwSf || 0) + (m.porchSf || 0); }
    for (const o of sk.model.lots) t += measure('lot', o).m.sf || 0;
    for (const o of sk.model.drives) { const m = measure('drive', o).m; t += (m.sf || 0) + (m.walkSf || 0); }
    for (const o of sk.model.walks) if (!surfOf(o).soft) t += measure('walk', o).m.sf || 0;
    for (const o of sk.model.plants) if (lsOf(o).id === 'pavers' || lsOf(o).hard) t += measure('plant', o).m.sf || 0;
    sk.impC = { ver: sk.ver, t };
    return t;
  }
  /** Open space (sf): every landscape area drawn — beds, lawn, patios, playgrounds, dog parks, gardens, rain gardens. */
  /** Landscape areas by type, largest first: [[label, sf]] (as drawn; the timeline doesn't change it). */
  function openByType() { const M = new Map(); for (const o of sk.model.plants) { const a = measure('plant', o)?.m.sf || 0; if (a > 0) M.set(lsOf(o).label, (M.get(lsOf(o).label) || 0) + a); } return [...M].sort((a, b) => b[1] - a[1]); }
  function openSf() { let t = 0; for (const o of sk.model.plants) t += measure('plant', o)?.m.sf || 0; return t; }
  // Phase of an item: its own, else its road's (rows of homes, parking along) or its source line's (offset mains), else 1.
  function phaseOf(o) {
    if (o.ph) return o.ph;
    const src = o.rd ? sk.model.drives.find(d => d.id === o.rd) : o.from?.id ? [...sk.model.drives, ...sk.model.walks, ...(sk.model.utils || [])].find(d => d.id === o.from.id) : null;
    return src && src !== o ? phaseOf(src) : 1;
  }
  function phases() { const S = new Set([1]); for (const k of ['masses', 'lots', 'drives', 'walks', 'utils', 'upts', 'islands', 'plants', 'trees']) for (const o of sk.model[k] || []) S.add(phaseOf(o)); return [...S].sort((a, b) => a - b); }
  function quantities(extra = []) {
    const items = [...extra];
    const add = (kind, arr) => { for (const o of arr) { const r = measure(kind, o); if (r) items.push({ cat: r.cat, o, m: r.m, ph: phaseOf(o) }); } };
    add('mass', sk.model.masses); add('lot', sk.model.lots); add('drive', sk.model.drives); add('walk', sk.model.walks); add('util', sk.model.utils || []); add('upt', sk.model.upts || []);
    add('island', sk.model.islands); add('plant', sk.model.plants); add('tree', sk.model.trees); add('bound', sk.model.bounds || []);
    setSystems(homeTypes()); for (const m of sk.model.masses) if (m.home && homeTypeOf(m.home)?.sys?.length) items.push({ cat: `sys:${homeTypeOf(m.home).id}`, o: {}, m: {}, ph: phaseOf(m) });
    return takeoff(items);
  }
  const fmtQ = (q, u) => `${q >= 100 ? Math.round(q).toLocaleString() : Math.round(q * 10) / 10} ${u}`;
  function compHtml(kind, o) {
    const r = measure(kind, o); if (!r) return '';
    const C = componentsOf(r.cat, o); if (!C.length) return '';
    const q = n => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
    // Every component: tick it in or out, and type its quantity to replace the measured one (blank = measured).
    // Components that measure 0 here (and have no typed quantity) wait behind "+ n more", so they can still be added.
    const zero = C.filter(c => !(c.auto(r.m) > 0) && !c.typed).length;
    const ph = phaseOf(o), np = Math.min(9, Math.max(...phases()) + 1);
    return `<details class="skc-comp"${sk.compOpen ? ' open' : ''}><summary data-tip="components">Components<span class="skc-ph" data-tip="phase">${Array.from({ length: np }, (_, i) => `<button type="button" data-k="ph" data-ph="${i + 1}" class="${ph === i + 1 ? 'on' : ''}${o.ph ? '' : ' inh'}">${i + 1}</button>`).join('')}</span></summary>${C.filter(c => sk.compAll || c.auto(r.m) > 0 || c.typed).map(c => {
      const a = c.auto(r.m) || 0;
      return `<div class="skc-chk skc-c${!a && !c.typed ? ' skc-zero' : ''}${c.typed ? ' skc-typed' : ''}"><label><input type="checkbox" data-comp="${c.id}"${c.checked ? ' checked' : ''}><span>${c.label}</span></label><input type="text" inputmode="decimal" data-cq="${c.id}" value="${c.typed ? c.qty(r.m) : ''}" placeholder="${q(a)}" title="Measured: ${fmtQ(a, c.unit)}. Type a quantity to use yours instead; blank goes back to the measured one."><em>${c.unit}</em></div>`;
    }).join('')}${zero ? `<button type="button" class="skc-more" data-k="compAll">${sk.compAll ? 'fewer' : `+ ${zero} more`}</button>` : ''}</details>`;
  }
  // Road profile: drag S, E or a bend up / down to set its elevation (the same as typing it; a double-click clears it).
  cardEl.addEventListener('pointerdown', e => {
    const c = e.target.closest?.('.skc-prof circle[data-ph]'); if (!c || sk.sel?.kind !== 'drive') return;
    const o = findSel(); if (!o?.gr) return;
    e.preventDefault(); e.stopPropagation();
    const svg = c.ownerSVGElement, lo = Number(svg.dataset.lo), hi = Number(svg.dataset.hi), H = Number(svg.dataset.h), lab = svg.querySelector('.prof-z');
    const zOf = ev => { const r = svg.getBoundingClientRect(), y = (ev.clientY - r.top) * H / r.height; return lo + (H - 4 - y) / (H - 10) * ((hi - lo) || 1); };
    let z = null; const zs = zOf(e);
    const mv = ev => { z = Math.round((ev.shiftKey ? zs + (zOf(ev) - zs) / 10 : zOf(ev)) * 10) / 10; c.setAttribute('cy', String(Math.max(-20, Math.min(H + 20, H - 4 - (z - lo) / ((hi - lo) || 1) * (H - 10))))); c.classList.add('on'); if (lab) lab.textContent = `EL ${z.toFixed(1)}`; };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (z == null || !Number.isFinite(z)) return;
      before();
      const k = c.dataset.ph;
      if (k === '0') o.gr = { ...o.gr, el0: z }; else if (k === '1') o.gr = { ...o.gr, el1: z }; else o.gr = { ...o.gr, elB: { ...(o.gr.elB || {}), [k.slice(1)]: z } };
      cardEl.dataset.sig = ''; changed(true);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  });
  cardEl.addEventListener('dblclick', e => {
    const c = e.target.closest?.('.skc-prof circle[data-ph]'); if (!c || sk.sel?.kind !== 'drive') return;
    const o = findSel(); if (!o?.gr) return;
    before(); const k = c.dataset.ph, g = { ...o.gr };
    if (k === '0') delete g.el0; else if (k === '1') delete g.el1; else { const b = { ...(g.elB || {}) }; delete b[k.slice(1)]; if (Object.keys(b).length) g.elB = b; else delete g.elB; }
    o.gr = g; cardEl.dataset.sig = ''; changed(true);
  });
  cardEl.addEventListener('change', e => {              // a placed dimension's distance
    if (e.target.dataset?.k !== 'dimL') return;
    e.stopImmediatePropagation();
    const o = findSel(), L = parseLen(e.target.value); cardEl.dataset.sig = '';
    if (o && L > 0) setDimLen(o, L); else card();
  });
  cardEl.addEventListener('click', e => { const D = e.target.closest?.('summary')?.parentElement; if (D?.dataset.more) (sk.moreOpen ||= {})[D.dataset.more] = !D.open; }, true);     // (toggle comes later than a quick next edit)
  cardEl.addEventListener('toggle', e => { const id = e.target.dataset?.more; if (id) (sk.moreOpen ||= {})[id] = e.target.open; }, true);
  cardEl.addEventListener('change', e => {
    const t = e.target; if (!t.dataset?.cp) return;
    (sk.copy ||= {})[t.dataset.cp] = t.value;
  });
  cardEl.addEventListener('change', e => {
    const t = e.target; if (!t.dataset?.cq) return;
    const o = findSel(); if (!o) return;
    const raw = String(t.value).replace(/[,\s]/g, ''), n = Number(raw), id = t.dataset.cq;
    before();
    // A home: this home only, or every home of its type when "all" is ticked in its card.
    const list = sk.sel.kind === 'mass' && o.home && sk.homeAll ? sk.model.masses.filter(m => m.home === o.home) : [o];
    for (const m of list) { const ov = { ...(m.qtyOv || {}) }; if (raw === '' || !Number.isFinite(n) || n < 0) delete ov[id]; else ov[id] = n; if (Object.keys(ov).length) m.qtyOv = ov; else delete m.qtyOv; }
    cardEl.dataset.sig = ''; changed(true);
  });
  cardEl.addEventListener('keydown', e => { if (e.target.dataset?.cq) { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') e.target.blur(); } });
  cardEl.addEventListener('change', e => {
    const t = e.target; if (!t.dataset?.comp) return;
    const o = findSel(); if (!o) return;
    before(); o.comp = { ...(o.comp || {}), [t.dataset.comp]: t.checked };
    // A home: the same choice for every home of its type, so a type is set once.
    if (sk.sel.kind === 'mass' && o.home) for (const m of sk.model.masses) if (m.home === o.home && m !== o) m.comp = { ...(m.comp || {}), [t.dataset.comp]: t.checked };
    changed(true);
  });
  cardEl.addEventListener('toggle', e => { if (e.target.classList?.contains('skc-comp')) sk.compOpen = e.target.open; }, true);
  function card() {
    { const T = drainTarget(sk.sel?.kind, findSel())?.id || ''; if (T !== (sk.tintId || '')) { sk.tintId = T; ctx.retint?.(); } }
    if (groupCard()) return;
    const o = findSel();
    if (!o || !sk.active || !sk.site || sk.drag || sk.draw || sk.op || (sk.set === 'sketch' && sk.tool !== 'select') || (sk.set === 'diagram' && sk.tool !== 'select' && !(sk.tool === 'label' && o.type === 'label')) || (sk.v3 && !sk.v3.visible)) { cardEl.hidden = true; return; }
    const kind = sk.sel.kind;
    let x1 = -Infinity, y0 = Infinity;
    const pts = kind === 'mass' ? o.v.map(p => P3(o, p)) : kind === 'note' ? (noteScreen(o) || []) : kind === 'revit' ? [scr(rvInfo(o).bb.slice(0, 2))] : (kind === 'dim' ? dimPts(o) : o.pts).map(p => scr(p, handleZ(kind, o)(p)));
    for (const q of pts) { if (!q) continue; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; }
    if (!Number.isFinite(x1)) { cardEl.hidden = true; return; }
    const W = cardEl.parentElement.clientWidth, H = cardEl.parentElement.clientHeight;
    const sig = `${kind}:${o.id}:${sk.sel2?.id || ''}:${sk.cardVer || 0}:${!!o.prm}:${kind === 'mass' && info(o).sheet}:${JSON.stringify([o.prm, o.stall, o.endIslands, o.ftf, o.setback, o.islandEvery, o.w, o.use, o.color, o.stand, o.curve, o.size, o.r, o.cut, o.oneWay, o.grade, o.islandR, !!o.accAt, o.d, o.h, o.form, o.gfa, o.comp, sk.compOpen, o.ut, o.size, o.svc, phaseOf(o), sk.model.masses.length && phases().length, o.mixIn, o.plants, o.home, sk.homeAll, sk.model.masses.length, o.curbL, o.curbR, o.walkL, o.walkR, o.culR, bendOf(o), o.ls, o.st, o.ff, o.off, o.pad, o.gr, o.dim, o.pk, o.inv0, o.inv1, o.sl, o.pn, sk.model.minSlope, sk.model.minCover, o.rows && [o.rows.L?.t, o.rows.L?.oc, o.rows.L?.sb, o.rows.R?.t, o.rows.R?.oc, o.rows.R?.sb, o.rows.L?.mix, o.rows.R?.mix], sk.homeType, (o.pad || o.gr) && ctx.autoOut?.(o.id), sk.copy, o.qtyOv, o.bendRs, !!sk.compAll, o.sb, o.sbE, o.rowsOut, kind === 'bound' && overSetback().size, kind === 'view' && [o.fov, o.eye, o.pts], o.apart, o.d0, o.g, o.stree, o.vw])}`;
    if (cardEl.dataset.sig !== sig && !cardEl.contains(document.activeElement)) { cardEl.dataset.sig = sig; cardEl.innerHTML = cardHtml(kind, o) + copyHtml(kind, o) + compHtml(kind, o); cardEl.querySelectorAll('.skc-how').forEach(n => { if (cardEl.firstElementChild) cardEl.firstElementChild.dataset.tipText = n.textContent; }); }
    const read = cardEl.querySelector('[data-o="read"]') || {};
    if (kind === 'note') { /* nothing to read out */ } else if (kind === 'mass') {
      const I = info(o), fl = cardEl.querySelector('[data-o="floors"]');
      if (fl) fl.textContent = String(I.floors);
      read.textContent = (I.sheet ? fmtArea(area(I.foot) * sfPerNative2()) : `${fmtArea(massGfa(o))} total · ${I.floors ? `${fmtArea(I.P[0].area * sfPerNative2())} ground floor · ` : ''}${fmtLen(I.zmax)} tall`) + (o.home && o.prm?.pts?.length === 4 ? ` · ${fallTag(siteFall(o.prm.pts))}` : '');
    } else if (kind === 'lot') {
      const Lr = lotLayout(o);
      read.textContent = `${Lr.total} spaces (${Lr.acc} accessible${Lr.van ? `, ${Lr.van} van` : ''}) · ${Math.round(area(o.pts) * sfPerNative2() / Math.max(1, Lr.total))} sf per space${o.gr && ctx.autoOut?.(o.id) ? ` · ${(ctx.autoOut(o.id).slope * 100).toFixed(1)}%` : ''}`;
    } else if (kind === 'view') { const V = viewCalc(o); read.textContent = viewRead(V);
    } else if (kind === 'tree' || kind === 'upt' || kind === 'revit' || kind === 'dim') { /* nothing to read out */
    } else if (kind === 'util') {
      { const dm = cardEl.querySelector('[data-o="dem"]'), S1 = o.svc && services().n.get(o.id), ut = utilOf(o.ut).id, per = sk.model.udem?.[ut], u = DEM_U[ut];
        if (dm) dm.textContent = !S1 ? '' : Object.keys(S1.ph).sort((a, b) => a - b).map(p => { const q = S1.ph[p]; return `Ph ${p}: ${q.h} home${q.h === 1 ? '' : 's'}${q.o ? ` + ${q.o} other` : ''}${per > 0 && u ? ` · ${(q.h * per).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${u}` : ''}`; }).join(' · ') + (per > 0 && u && Object.keys(S1.ph).length > 1 ? ` · in all ${(Object.values(S1.ph).reduce((a, q) => a + q.h, 0) * per).toLocaleString(undefined, { maximumFractionDigits: 1 })} ${u}` : ''); }
      { const dr = cardEl.querySelector('[data-o="drain"]'), fu = cardEl.querySelector('[data-o="full"]');
        if (dr) {
          const S = inletTarget(o), I = S?.pts || [], A = S ? ctx.drainTo?.(S.id, S.pts, S.r) : null, q = A ? ctx.drainQ?.(A.area) : null;
          dr.textContent = !I.length ? '' : `${I.length} inlet${I.length === 1 ? '' : 's'}${A ? ` · drains ${metric() ? `${(A.area / 10000).toFixed(2)} ha` : `${(A.area / 43560).toFixed(2)} ac`}${q != null ? ` · Q ${fmt2(q)} cfs` : ''}` : ' · …'}`;
          if (fu) { const F = pipeFull(o, gravity(o)); fu.classList.toggle('ok', !!(F && q != null && F.Q >= q)); fu.classList.toggle('bad', !!(F && q != null && F.Q < q)); }
        } }
      const G = gravity(o); const SV = o.svc && services().n.get(o.id), X = utilCrossings(o); read.textContent = `${fmtLen(lenOf(o.pts))} long${SV ? ` · ${SV.n} services, ${fmtLen(SV.lf * perFt())}` : ''}${X.trees ? ` · ${X.trees} protected tree${X.trees === 1 ? '' : 's'}` : ''}${X.thru.size ? ` · through ${[...X.thru].map(([k, v]) => `${k.toLowerCase()} ${fmtLen(v * perFt())}`).join(', ')}` : ''}${G ? ` · ${G.i0.toFixed(2)} → ${G.i1.toFixed(2)} at ${G.slope.toFixed(2)}% · cover ${G.cov[0].toFixed(1)} to ${G.cov[1].toFixed(1)} ${uLen()}` : ''}`; read.style.color = (G && (G.low || G.shallow)) || X.trees ? '#ff8a8a' : '';
    } else if (kind === 'drive' || kind === 'walk') {
      let Ln = 0; for (let i = 1; i < o.pts.length; i++) Ln += Math.hypot(o.pts[i][0] - o.pts[i - 1][0], o.pts[i][1] - o.pts[i - 1][1]);
      read.textContent = kind === 'walk' ? `${fmtLen(Ln)} long · ${fmtArea(Ln * (o.w || 5) * perFt() * sfPerNative2())}` : `${fmtLen(Ln)} long · steepest ${steepest(o.pts).toFixed(1)}%${o.pk ? ` · ${roadStalls(o).stalls.length} spaces` : ''}${o.dw ? (() => { let n = 0, k = 0, b = 0; for (const m of sk.model.masses) if (m.rd === o.id) { const D = drivewayOf(m); if (D) { n += D.n; if (D.short) k++; else if (D.blocked) b++; } } return ` · ${n} in drives${k ? ` · ${k} short` : ''}${b ? ` · ${b} behind stalls` : ''}`; })() : ''}`;
    } else {
      read.textContent = fmtArea(area(o.pts) * sfPerNative2());
      const T = kind === 'plant' ? drainTarget(kind, o) : null;
      if (T) { const A = ctx.drainTo?.(T.id, T.pts, 0, 'poly'), q = A ? ctx.drainQ?.(A.area) : null; read.textContent += A ? ` · drains ${metric() ? `${(A.area / 10000).toFixed(2)} ha` : `${(A.area / 43560).toFixed(2)} ac`}${q != null ? ` · Q ${fmt2(q)} cfs` : ''}` : ' · …'; read.dataset.tip = 'rain-drain'; }
    }
    cardEl.hidden = false;
    // Pinned at the bottom-left of the view (beside the toolbar), so it never covers the blocks you're clicking.
    void x1; void y0;
    // It stays put while you work on the item: the side is picked when the selection changes.
    const L0 = bar.hidden ? 78 : Math.round(bar.offsetLeft + bar.offsetWidth + 8), k2 = `${kind}:${o.id}:${!!sk.v3}`;
    if (sk.cardFor !== k2) {
      sk.cardFor = k2;
      const cw = cardEl.offsetWidth, ch = cardEl.offsetHeight, hits = x => pts.some(q => q && q[0] > x - 20 && q[0] < x + cw + 20 && q[1] > H - 70 - ch - 20 && q[1] < H - 50);
      sk.cardR = hits(L0) && !hits(W - 12 - cw);
    }
    cardEl.style.left = sk.cardR ? 'auto' : `${L0}px`; cardEl.style.right = sk.cardR ? '12px' : 'auto'; cardEl.style.top = 'auto'; cardEl.style.bottom = `${(document.getElementById('mstrip')?.offsetHeight || 46) + 24}px`;
  }
  function floorsBy(o, dir) {
    if (o.prm) { o.prm.floors = Math.max(1, Math.min(120, o.prm.floors + dir)); if (o.prm.step && o.prm.step.at >= o.prm.floors) o.prm.step = null; regen(o); return true; }
    return SO.shiftTop(o, ftfN(o), dir, info(o).tris);
  }
  cardEl.addEventListener('click', e => {
    const sw = e.target.closest('button[data-col]'), on = findSel();
    if (sw && on && sk.sel.kind === 'note') { before(); on.color = sw.dataset.col; cardEl.dataset.sig = ''; changed(true); return; }
    const b = e.target.closest('button[data-k]'); const o = findSel(); if (!b || !o) return;
    b.blur();                                       // so the card can show the new state
    const k = b.dataset.k;
    if (k === 'along' && sk.sel.kind === 'drive') {
      toggleRows(o, b.dataset.side);
      return;
    }
    if (k === 'rowT') {
      sk.homeType = b.dataset.ht; sk.shared = null; homeFlyRefresh(); cardEl.dataset.sig = '';
      const only = e.shiftKey ? 'L' : e.altKey ? 'R' : null;     // Shift: the left-hand row only, Alt: the right-hand row only
      if (o.rows && (e.ctrlKey || e.metaKey)) {                  // Ctrl / Cmd: add the type to the rows' pattern, or take it out
        before(); const ht = b.dataset.ht;
        for (const r of Object.values(o.rows)) { const cur = rowTypes(r).slice(); const i = cur.indexOf(ht); setMix(r, i < 0 ? [...cur, ht] : cur.filter(x => x !== ht).length ? cur.filter(x => x !== ht) : cur); }
        changed(); return;
      }
      if (o.rows && (!only || o.rows[only])) { before(); for (const [sd, r] of Object.entries(o.rows)) { if (only && sd !== only) continue; r.t = b.dataset.ht; delete r.mix; delete r.mixOn; for (const id of r.ids) { const m = massById(id); if (m) m.home = r.t; } } changed(); } else card();
      return;
    }
    if (k === 'htype' && o.home && b.dataset.ht !== o.home) {
      before();
      const from = o.home, list = sk.homeAll ? sk.model.masses.filter(m => m.home === from) : [o];
      for (const m of list) retypeHome(m, b.dataset.ht);
      if (sk.homeAll) for (const d of sk.model.drives) for (const r of Object.values(d.rows || {})) if (r.t === from) r.t = b.dataset.ht;     // the rows re-space for the new width
      cardEl.dataset.sig = ''; changed(); return;
    }
    if (k === 'cpGo') { arrayCopy(); return; }
    if (k === 'offL' || k === 'offR') { offsetCopy(k === 'offL' ? 1 : -1); return; }
    if (k === 'ph') {
      e.preventDefault(); before();
      const n = Number(b.dataset.ph), list = o.home && sk.homeAll ? sk.model.masses.filter(m => m.home === o.home) : [o];
      for (const m of list) m.ph = n;
      sk.lastPh = n; cardEl.dataset.sig = ''; changed(); return;
    }
    if (k === 'stFill' && o.stree?.skip) { before(); delete o.stree.skip; cardEl.dataset.sig = ''; changed(); return; }
    if (k === 'compAll') { sk.compAll = !sk.compAll; cardEl.dataset.sig = ''; card(); return; }
    if (k === 'editType' && o.home) { sk.homeType = o.home; sk.shared = null; sk.homeMore = true; homeFlyRefresh(); setTool('home'); return; }
    if (k === 'del') { removeSel(); return; }
    if (k.startsWith('bool-')) { combine(k.slice(5)); return; }
    if (k === 'fl-' || k === 'fl+') { before(); if (floorsBy(o, k === 'fl+' ? 1 : -1)) { remember(o); changed(true); } else unBefore(); }
    if (k === 'accAuto') { before(); delete o.accAt; changed(true); }
    if (k === 'wflip') { before(); o.pts = o.pts.slice().reverse(); changed(true); }
    if (k === 'flipDir') { before(); o.pts = o.pts.slice().reverse(); if (Array.isArray(o.cut)) o.cut = [o.cut[1], o.cut[0]]; changed(true); }
    if (k === 'rv-fit' || k === 'rv-ground') {
      const I = rvInfo(o), [x0, y0, x1, y1] = I.bb, box = ctx.siteBox?.();
      before();
      o.origin = o.origin.slice();
      if (k === 'rv-fit' && box) { o.origin[0] += (box.xmin + box.xmax) / 2 - (x0 + x1) / 2; o.origin[1] += (box.ymin + box.ymax) / 2 - (y0 + y1) / 2; }
      sk.rvCache?.delete(o.id);
      const I2 = rvInfo(o), [a0, b0, a1, b1] = I2.bb, cx = (a0 + a1) / 2, cy = (b0 + b1) / 2;
      if (k === 'rv-ground' || Math.abs(I2.zmin - zGround([cx, cy])) > 10 * outPerFt()) {
        const g = Math.min(...[[cx, cy], [a0, b0], [a1, b0], [a1, b1], [a0, b1]].map(p => zGround(p)));
        if (Number.isFinite(g)) o.origin[2] += g - I2.zmin;
        sk.rvCache?.delete(o.id);
      }
      cardEl.dataset.sig = ''; changed(true);
    }
    if (k === 'flip') { before(); o.prm.roof = { ...o.prm.roof, flip: !o.prm.roof?.flip }; regen(o); changed(true); }
    if (k.startsWith('rot') || k.startsWith('sh')) {
      before();
      const cur = o.angle ?? longestEdgeAngle(o.pts);
      if (k === 'rot-') o.angle = cur - Math.PI / 36; if (k === 'rot+') o.angle = cur + Math.PI / 36; if (k === 'rot0') o.angle = null;
      if (k === 'sh-') o.shift = (o.shift || 0) - 3; if (k === 'sh+') o.shift = (o.shift || 0) + 3;
      changed(true);
    }
  });
  // First-floor slider: live while dragging, one undo step.
  cardEl.addEventListener('input', e => {
    const t = e.target; if (t.dataset.k !== 'ff') return;
    const o = findSel(); if (!o) return;
    if (!sk.ffPushed) { before(); sk.ffPushed = true; }
    o.ff = Number(t.value) || 0;
    const out = cardEl.querySelector('[data-o="ff"]'); if (out) out.textContent = `${o.ff > 0 ? '+' : ''}${o.ff} ft`;
    const avg = groundUnder(o, info(o).foot), rd = cardEl.querySelector('[data-o="ffel"]'); if (rd) rd.textContent = `FF ${(avg + o.ff * outPerFt()).toFixed(1)} · average grade ${avg.toFixed(1)}`;
    draw(); live();
  });
  cardEl.addEventListener('change', e => {
    if (e.target.dataset.k === 'ff') { sk.ffPushed = false; changed(true); return; }
    if (e.target.dataset.comp || e.target.dataset.cq || e.target.dataset.cp) return;   // components, copies: their own handlers
    if (e.target.dataset.k === 'hall') { sk.homeAll = e.target.checked; return; }
    const o = findSel(); if (!o) return;
    const t = e.target, k = t.dataset.k, v = Number(t.value), p = o.prm;
    before();
    if (sk.sel.kind === 'note') {
      if (k === 'text') o.text = t.value;
      if (k === 'stand') o.stand = t.checked;
      if (k === 'curve') o.curve = t.checked;
      if (k === 'h') o.h = Math.max(1, v || 20);
      if (k === 'op') o.op = Math.max(0.1, Math.min(1, v || 0.55));
      if (t.name === 'skc-size') applyStyle(o, { size: v });
      if (t.dataset.col === 'custom') o.color = t.value;
      cardEl.dataset.sig = ''; changed(true); return;
    }
    if (['padOn', 'padOut', 'padEl'].includes(k) || (k === 'sideR' && sk.sel.kind === 'mass')) {
      const V = t.value === '' || !Number.isFinite(v) ? null : v;
      for (const m of o.home && sk.homeAll ? sk.model.masses.filter(q => q.home === o.home) : [o]) {
        if (k === 'padOn') { if (t.checked) m.pad = m.pad || { out: sk.lastPad?.out ?? null, ratio: sk.lastPad?.ratio ?? null }; else delete m.pad; continue; }
        const p2 = { ...(m.pad || {}) }, f2 = { padOut: 'out', padEl: 'el', sideR: 'ratio' }[k]; if (V == null) delete p2[f2]; else p2[f2] = f2 === 'el' ? V : f2 === 'ratio' && V === 0 ? 0 : Math.max(f2 === 'ratio' ? 0.5 : 0, V);
        m.pad = p2; if (f2 !== 'el') sk.lastPad = { ...sk.lastPad, [f2]: p2[f2] ?? null };
      }
    }
    if (k === 'padOn') t.blur();
    if (k?.startsWith('dim.') && sk.sel.kind === 'lot') { const q = { ...(o.dim || {}) }, n = k.slice(4); if (t.value === '' || !(v > 0)) delete q[n]; else q[n] = v; if (Object.keys(q).length) o.dim = q; else delete o.dim; }
    if (k === 'pkAda' && sk.sel.kind === 'drive') { if (t.checked) o.pkAda = true; else delete o.pkAda; t.blur(); }
    if (k === 'dw' && sk.sel.kind === 'drive') { if (v > 0) o.dw = v; else delete o.dw; }
    if (['pkL', 'pkR', 'pkW', 'pkD'].includes(k) && sk.sel.kind === 'drive') {
      const q = { ...(o.pk || {}) }, n = k.slice(2); if (t.value === '' || (n === 'W' || n === 'D' ? !(v > 0) : false)) delete q[n]; else q[n] = v;
      if (q.L == null && q.R == null) delete o.pk; else o.pk = q;
    }
    if (['inv0', 'inv1', 'sl'].includes(k) && sk.sel.kind === 'util') { if (t.value === '' || !Number.isFinite(v)) delete o[k]; else { o[k] = v; if (k === 'inv1') delete o.sl; if (k === 'sl') delete o.inv1; } }
    if (k === 'pn' && sk.sel.kind === 'util') { if (t.value === '' || !(v > 0)) delete o.pn; else o.pn = v; }
    if (k === 'minSlope' || k === 'minCover') { if (t.value === '' || !(v > 0)) delete sk.model[k]; else sk.model[k] = v; }
    if (k === 'grMax') { if (t.value === '' || !(v > 0)) delete o.gr; else o.gr = { ...(o.gr || {}), max: Math.min(30, v) }; }
    if (k === 'grElB' && o.gr) { const q = { ...(o.gr.elB || {}) }, i = Number(t.dataset.i); if (t.value === '' || !Number.isFinite(v)) delete q[i]; else q[i] = v; o.gr = { ...o.gr }; if (Object.keys(q).length) o.gr.elB = q; else delete o.gr.elB; }
    if ((k === 'grKc' || k === 'grKs') && o.gr) { const f = k === 'grKc' ? 'kc' : 'ks'; o.gr = { ...o.gr }; if (t.value === '' || !(v > 0)) delete o.gr[f]; else o.gr[f] = Math.min(2000, v); }
    if ((k === 'grEl0' || k === 'grEl1') && o.gr) { const f = k === 'grEl0' ? 'el0' : 'el1'; if (t.value === '' || !Number.isFinite(v)) delete o.gr[f]; else o.gr = { ...o.gr, [f]: v }; }
    if (k === 'sideR' && (sk.sel.kind === 'drive' || sk.sel.kind === 'lot') && o.gr) { if (t.value === '' || !(v > 0)) delete o.gr.ratio; else o.gr = { ...o.gr, ratio: Math.max(0.5, v) }; }
    if (k === 'use') o.use = t.value;
    if (k === 'ffn') { const l = o.home && sk.homeAll ? sk.model.masses.filter(m => m.home === o.home) : [o]; for (const m of l) m.ff = Math.max(-20, Math.min(20, Number.isFinite(v) ? v : 0)); }
    if (k === 'ftf') { o.ftf = Math.max(2, v || o.ftf); regen(o); }
    if (p) {
      if (t.name === 'skc-roof') p.roof = { pitch: p.roof?.pitch || 6, ...p.roof, type: t.value };
      if (k === 'pitch') p.roof = { ...p.roof, pitch: Math.max(0.5, Math.min(24, v || 6)) };
      if (k === 'court') p.court = Math.max(0, v || 0);
      if (k === 'stepAt' || k === 'stepIn') {
        const st = p.step || { at: 0, inset: 10 };
        if (k === 'stepAt') st.at = Math.max(0, Math.min(p.floors - 1, Math.round(v) || 0)); else st.inset = Math.max(1, v || 10);
        p.step = st.at > 0 ? st : (k === 'stepIn' ? st : null);
      }
      regen(o);
    }
    if (t.name === 'skc-ang') { o.stall = v; sk.lastStall = v; }
    if (k === 'setback') o.setback = Math.max(0, v || 0);
    if (k === 'endIslands') o.endIslands = t.checked;
    if (k === 'islandEvery') o.islandEvery = Math.max(0, Math.round(v) || 0);
    if (k === 'w') o.w = sk.sel.kind === 'walk' ? Math.max(2, Math.min(40, v || 5)) : Math.max(10, Math.min(60, v || 24));
    if (sk.sel.kind === 'view' && ['fov', 'vlen', 'vbrg', 'veye', 'vtgt'].includes(k)) {
      const [a, e] = o.pts, L0 = Math.hypot(e[0] - a[0], e[1] - a[1]), th0 = Math.atan2(e[1] - a[1], e[0] - a[0]);
      if (k === 'fov') { o.fov = Math.max(5, Math.min(180, v || 60)); sk.viewFov = o.fov; }
      if (k === 'vtgt') { if (Number.isFinite(v) && v > 0 && t.value !== '') o.tgt = Math.min(2000, v); else delete o.tgt; }
      if (k === 'veye') { if (Number.isFinite(v) && t.value !== '') o.eye = Math.max(0, v); else delete o.eye; }
      const L = k === 'vlen' && v > 0 ? v * perFt() : L0, th = k === 'vbrg' && Number.isFinite(v) ? (90 - v) * Math.PI / 180 : th0;
      o.pts[1] = [a[0] + L * Math.cos(th), a[1] + L * Math.sin(th)];
    }
    if (k === 'sp' && (sk.sel.kind === 'tree' || sk.sel.kind === 'plant')) { if (t.value) o.sp = t.value; else { const v = tv(o); if (sk.sel.kind === 'tree') Object.assign(o, { d: v.d, h: v.h, form: v.form }); delete o.sp; } sk.cardVer = (sk.cardVer || 0) + 1; }
    if (sk.sel.kind === 'plant' && ['d', 'h', 'd0', 'tg'].includes(k)) { const f = k === 'tg' ? 'g' : k; if (t.value === '' || !(v > 0)) delete o[f]; else o[f] = Math.min(k === 'tg' ? 20 : 150, v); }
    if (k === 'form' && sk.sel.kind === 'plant') o.form = t.value;
    if ((k === 'd0' || k === 'tg') && sk.sel.kind === 'tree') { const f = k === 'd0' ? 'd0' : 'g'; if (t.value === '' || !(v > 0)) delete o[f]; else o[f] = v; }
    if (k === 'd' && sk.sel.kind === 'tree') o.d = Math.max(3, Math.min(120, v || o.d));
    if (k === 'h' && sk.sel.kind === 'tree') o.h = Math.max(5, Math.min(150, v || o.h));
    if (k === 'form' && sk.sel.kind === 'tree') { o.form = t.value; sk.treeForm = t.value; }
    if (k === 'st' && sk.sel.kind === 'upt') { o.st = t.value; sk.utilPt0 = t.value; }
    if (k === 'ls' && sk.sel.kind === 'plant') { if (t.value === 'bed') delete o.ls; else o.ls = t.value; sk.lsType = t.value; }
    if (k === 'gfa' && sk.sel.kind === 'revit') o.gfa = Math.max(0, v || 0);
    if (k === 'r') o.r = Math.max(0, Number.isFinite(v) ? v : 0);
    if (k === 'cut0' || k === 'cut1') { const c = cutsOf(o); c[k === 'cut0' ? 0 : 1] = t.checked; o.cut = c; }
    if (k === 'oneWay') { o.oneWay = t.checked; t.blur(); }
    if (k === 'svc' && sk.sel.kind === 'util') { if (t.checked) o.svc = true; else delete o.svc; sk.utilSvc = t.checked; t.blur(); }
    if (k === 'curbL' || k === 'curbR') o[k] = t.value;
    if (['stOc', 'stOff', 'stSides', 'stSp'].includes(k) && sk.sel.kind === 'drive') {
      const S = { ...(o.stree || {}) }, f = { stOc: 'oc', stOff: 'off', stSides: 'sides', stSp: 'sp' }[k];
      if (k === 'stSides' || k === 'stSp') { if (!t.value || t.value === 'LR') delete S[f]; else S[f] = t.value; }
      else if (t.value === '' || !(v >= 0) || (k === 'stOc' && !(v >= 5))) delete S[f]; else S[f] = v;
      if (Object.keys(S).length) o.stree = S; else delete o.stree;
    }
    if (k === 'wVw' && sk.sel.kind === 'plant') { if (t.checked) o.vw = true; else delete o.vw; t.blur(); }
    if (k === 'stVw' && sk.sel.kind === 'drive' && o.stree) { if (t.checked) o.stree.vw = true; else delete o.stree.vw; t.blur(); }
    if (k === 'surf' && sk.sel.kind === 'walk') { if (t.value === 'concrete') delete o.surf; else o.surf = t.value; sk.walkSurf = t.value; sk.cardVer = (sk.cardVer || 0) + 1; t.blur(); }
    if (k === 'ut' && sk.sel.kind === 'util') { o.ut = t.value; sk.utilType = t.value; }
    if (k === 'udem' && sk.sel.kind === 'util') { const ut = utilOf(o.ut).id, D = sk.model.udem ||= {}; if (t.value === '' || !(v > 0)) delete D[ut]; else D[ut] = v; }
    if (k === 'size' && sk.sel.kind === 'util') { if (t.value === '') delete o.size; else o.size = Math.max(0, Number.isFinite(v) ? v : 0); }
    if (k === 'mixIn' || k === 'plants') { if (t.value === '') delete o[k]; else o[k] = Math.max(0, Number.isFinite(v) ? v : 0); }
    if (k === 'sb' && sk.sel.kind === 'bound') { if (t.value === '' || !(v >= 0)) delete o.sb; else { o.sb = v; sk.lastSb = v; } }
    if (k === 'rowsIn' && sk.sel.kind === 'bound') { if (t.checked) delete o.rowsOut; else o.rowsOut = true; t.blur(); }
    if (k === 'sbE' && sk.sel.kind === 'bound') { const q = { ...(o.sbE || {}) }, i = Number(t.dataset.i); if (t.value === '' || !(v >= 0)) delete q[i]; else q[i] = v; if (Object.keys(q).length) o.sbE = q; else delete o.sbE; }
    if ((k === 'setback' || k === 'rowOC') && sk.sel.kind === 'drive') {
      const V = t.value === '' ? null : Math.max(0, Number.isFinite(v) ? v : 0);
      if (k === 'setback') sk.homeSetback = V; else { sk.homeOC = V || null; homeFlyRefresh(); }
      if (!o.rows) { unBefore(); return; }
      for (const r of Object.values(o.rows)) if (k === 'setback') r.sb = V || 0; else r.oc = V || null;
    }
    if (k === 'hapart' && o.home) { if (t.checked) o.apart = true; else { delete o.apart; typeFollow(homeTypeOf(o.home), false); } }
    if (k === 'hdwa' && o.home && !o.rd) { if (t.value === '' || !Number.isFinite(v) || !v) delete o.dwA; else o.dwA = Math.max(-60, Math.min(60, v)); }
    if (k === 'hdw' && o.home && !o.rd) {             // a home on its own: drive to the nearest road (with "all", every home of its type on its own)
      for (const m of sk.homeAll ? sk.model.masses.filter(q => q.home === o.home && !q.rd) : [o]) { if (t.value) m.dw = Number(t.value); else delete m.dw; }
      t.blur();
    }
    if (k === 'rowMix' && sk.sel.kind === 'drive' && o.rows) {
      const ids = homeTypes().map(q => q.id), cur = [...t.value.toUpperCase().replace(/[ _.]/g, '-')].filter(c => c === '-' || ids.includes(c)); if (cur[0] === '-') { const k = cur.findIndex(c => c !== '-'); if (k > 0) cur.push(...cur.splice(0, k)); else cur.length = 0; }
      for (const r of Object.values(o.rows)) { if (cur.length === 1) { r.t = cur[0]; delete r.mix; delete r.mixOn; for (const id of r.ids) { const m = massById(id); if (m) m.home = r.t; } } else if (!cur.length) { delete r.mix; delete r.mixOn; for (const id of r.ids) { const m = massById(id); if (m) m.home = r.t; } } else setMix(r, cur); }
    }
    if (k === 'culR') { if (t.value === '' || !(v > 0)) delete o.culR; else o.culR = Math.min(200, v); }
    if (k === 'bendR' && sk.sel.kind === 'drive') {
      const R = t.value === '' ? 0 : Math.max(0, Math.min(5000, Number.isFinite(v) ? v : 0));
      if (!rounded(o)) { o.ctl = o.pts.map(p => [...p]); delete o.bendRs; }
      if (R > 0) o.bendR = R; else delete o.bendR;
      regenBends(o);
    }
    if (k === 'bendRi' && sk.sel.kind === 'drive') {
      const i = Number(t.dataset.i);
      if (!rounded(o)) { o.ctl = o.pts.map(p => [...p]); delete o.bendRs; delete o.bendR; }
      const rs = { ...(o.bendRs || {}) };
      if (t.value === '' || !Number.isFinite(v) || v < 0) delete rs[i]; else rs[i] = Math.min(5000, v);   // 0 = this bend sharp
      o.bendRs = rs; regenBends(o);
    }
    if (k === 'walkL' || k === 'walkR') o[k] = Math.max(0, Math.min(30, Number.isFinite(v) ? v : 0));
    if (t.name === 'skc-wg') { o.grade = t.value === 'slope' ? { slope: o.grade?.slope ?? 2, mode: o.grade?.mode || 'exact' } : null; t.blur(); }
    if (k === 'wslope' && o.grade) o.grade = { ...o.grade, slope: Math.max(0, Math.min(25, Number.isFinite(v) ? v : 2)) };
    if (k === 'wmode' && o.grade) o.grade = { ...o.grade, mode: t.value };
    if (k === 'islandR') o.islandR = Math.max(0, Number.isFinite(v) ? v : 0);
    if (sk.sel.kind === 'mass') remember(o);
    cardEl.dataset.sig = '';
    changed();
  });
  cardEl.addEventListener('input', e => {
    const o = findSel(); if (!o || sk.sel.kind !== 'note' || e.target.dataset.k !== 'text') return;
    o.text = e.target.value; sk.ver++; draw();
  });
  function remember(o) { sk.last = { use: o.use, floors: o.prm?.floors || info(o).floors || 3, ftf: o.ftf, roof: o.prm?.roof?.type || sk.last?.roof || 'flat' }; }
  /** Join / intersect / cut the selected block with the second one; the result replaces the first. */
  async function combine(op) {
    const A = findSel(), B = sk.sel2 && massById(sk.sel2.id);
    if (!A || !B || sk.busy) return;
    sk.busy = true; flash(`${op === 'join' ? 'Joining' : op === 'intersect' ? 'Intersecting' : 'Cutting'}…`);
    const abs = m => { const b = massBase(m) * kz(); return { v: m.v.map(p => [p[0], p[1], p[2] + b]), f: m.f }; };
    try {
      const r = await booleanSolids(op, abs(A), abs(B));
      before();
      const zmin = Math.min(...r.v.map(p => p[2]));
      A.v = r.v.map(p => [p[0], p[1], p[2] - zmin]); A.f = r.f; freeze(A);
      sk.infos.delete(A.id);
      sk.model.masses = sk.model.masses.filter(m => m.id !== B.id);
      sk.model.notes = sk.model.notes.filter(n => n.mid !== B.id);
      sk.sel2 = null; cardEl.dataset.sig = '';
      flash(`${op === 'join' ? 'Joined' : op === 'intersect' ? 'Intersected' : 'Cut'} — ${info(A).floors} floors, ${fmtArea(massGfa(A))}. Ctrl+Z to undo.`);
      changed();
    } catch (e) {
      console.error(e);
      flash(`Couldn't ${op === 'cut' ? 'cut' : op}: ${e.message || e}`);
    } finally { sk.busy = false; }
  }
  function removeSel() {
    if (!sk.sel) return;
    before();
    sk.model[LISTS[sk.sel.kind]] = list(sk.sel.kind).filter(m => m.id !== sk.sel.id);
    if (sk.sel.kind === 'mass') sk.model.notes = sk.model.notes.filter(n => n.mid !== sk.sel.id);
    sk.sel = null; changed();
  }

  // ---------------------------------------------------------------- picking
  // ev: { sx, sy (px in the view), xy (ground point, native), at(z) (point on the plane at output elevation z),
  //       ray (two native points [x, y, zOut] on the cursor ray), shift, alt, ctrl }
  const ortho = (a, b) => (Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? [b[0], a[1]] : [a[0], b[1]]);
  const distSeg = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t); };
  const segT = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1; return Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); };
  /** The cursor ray in a solid's own space (x, y native; z native above its base). */
  function rayIn(m, ev) {
    const r = ev.ray(); if (!r) return null;
    const base = massBase(m), k = kz(), e = ex3(), sheet = info(m).sheet ? 0.15 : 0;
    const S = p => [p[0], p[1], (p[2] - base - sheet) * e * k];
    const o = S(r[0]), q = S(r[1]);
    return { o, d: SO.unit(SO.sub(q, o)) };
  }
  /** Face of a solid under the cursor: { id, fi, p (solid-space point) } or null. */
  function pickFace(ev) {
    if (sk.v3) {
      const h = sk.v3.pickSketch(ev.sx, ev.sy);
      if (!h?.id) return null;
      const m = massById(h.id); if (!m) return null;
      const r = rayIn(m, ev), p = r && SO.rayFace(m, h.face, r.o, r.d);
      return p ? { id: m.id, fi: h.face, p } : null;
    }
    const xy = ev.xy; if (!xy) return null;
    const ms = sk.model.masses.slice().sort((a, b) => massTop(b) - massTop(a));
    for (const m of ms) { const t = info(m).top(...xy); if (t) return { id: m.id, fi: t.fi, p: [xy[0], xy[1], t.z] }; }
    return null;
  }
  /** Point, edge or face of a solid under the cursor (Ctrl-move). */
  function pickElement(ev, only) {
    let best = null;
    const ms = only ? sk.model.masses.filter(m => m.id === only) : sk.model.masses;
    for (const m of ms) {
      m.v.forEach((p, i) => { const q = P3(m, p); if (!q) return; const d = Math.hypot(q[0] - ev.sx, q[1] - ev.sy); if (d < 9 && (!best || d < best.d)) best = { id: m.id, t: 'v', i, d }; });
    }
    if (best) return best;
    for (const m of ms) for (const [a, b] of info(m).edges) {
      const p = P3(m, m.v[a]), q = P3(m, m.v[b]); if (!p || !q) continue;
      const d = distSeg([ev.sx, ev.sy], p, q);
      if (d < 6 && (!best || d < best.d)) best = { id: m.id, t: 'e', a, b, d };
    }
    if (best) return best;
    const f = pickFace(ev);
    return f ? { id: f.id, t: 'f', fi: f.fi, p: f.p } : null;
  }
  /** Edge of an outline object under the cursor (screen px): { i, d, t (0..1 along it) }. */
  function edgeHit(kind, o, ev, tol = 6) {
    const P = edgePts(kind, o), n = P.length, zf = handleZ(kind, o); let best = null;
    for (let i = 0; i < (closed(kind) ? n : n - 1); i++) {
      const pa = P[i], pb = P[(i + 1) % n], a = scr(pa, zf(pa)), b = scr(pb, zf(pb)); if (!a || !b) continue;
      const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((ev.sx - a[0]) * dx + (ev.sy - a[1]) * dy) / L2));
      const d = Math.hypot(ev.sx - a[0] - dx * t, ev.sy - a[1] - dy * t);
      if (d < tol && (!best || d < best.d)) best = { i, d, t };
    }
    return best;
  }
  const editable = (kind, o) => kind !== 'tree' && kind !== 'view' && kind !== 'dim' && kind !== 'upt' && kind !== 'revit' && (kind !== 'mass' || !!o.prm);
  /** The edge the Add point tool would split: any outline object or block edge. → { kind, id, i | a,b, t } */
  function pointTarget(ev) {
    let best = null;
    const consider = (r, d) => { if (r && (!best || d < best.d)) best = { ...r, d }; };
    for (const kind of ['lot', 'island', 'drive', 'walk', 'plant', 'mass']) for (const o of list(kind)) {
      if (kind === 'mass' && !o.prm) {
        for (const [a, b] of info(o).edges) {
          const pa = P3(o, o.v[a]), pb = P3(o, o.v[b]); if (!pa || !pb) continue;
          const dx = pb[0] - pa[0], dy = pb[1] - pa[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((ev.sx - pa[0]) * dx + (ev.sy - pa[1]) * dy) / L2));
          const d = Math.hypot(ev.sx - pa[0] - dx * t, ev.sy - pa[1] - dy * t);
          if (d < 8) consider({ kind, id: o.id, a, b, t }, d);
        }
        continue;
      }
      const e = edgeHit(kind, o, ev, 8); if (e) consider({ kind, id: o.id, i: e.i, t: e.t }, e.d);
    }
    // Not right on a corner (that's a corner already).
    return best && best.t > 0.02 && best.t < 0.98 ? best : null;
  }
  function addPoint(ev) {
    const T = pointTarget(ev);
    if (!T) { flash('Click on an edge to add a corner.'); return; }
    before();
    const o = list(T.kind).find(q => q.id === T.id);
    if (T.a != null) {                                    // free-form block: a new vertex on that edge, ready to drag
      const p = SO.add(o.v[T.a], SO.mul(SO.sub(o.v[T.b], o.v[T.a]), T.t)), vi = SO.splitEdge(o, T.a, T.b, p);
      sk.infos.delete(o.id); sk.sel = { kind: 'mass', id: o.id };
      startOp('move', o, { el: { t: 'v', i: vi, id: o.id }, p0: p.slice(), d: 0 }, ev);
      sk.op.keepUndo = true; return;
    }
    const P = edgePts(T.kind, o), n = P.length, a = P[T.i], b = P[(T.i + 1) % n], q = [a[0] + (b[0] - a[0]) * T.t, a[1] + (b[1] - a[1]) * T.t];
    P.splice(T.i + 1, 0, q);
    if (o.rad) o.rad = Object.fromEntries(Object.entries(o.rad).map(([k, r]) => [+k > T.i ? +k + 1 : +k, r]));      // rounded corners keep their place
    if (P === o.ctl) { if (o.bendRs) o.bendRs = Object.fromEntries(Object.entries(o.bendRs).map(([k, r]) => [+k > T.i ? +k + 1 : +k, r])); regenBends(o); }
    if (o.prm) regen(o);
    sk.sel = { kind: T.kind, id: o.id };
    // Keep the button held to drag the new corner straight away.
    const z = handleZ(T.kind, o)(q), start = ev.at?.(z) || ev.xy || q;
    sk.drag = { kind: T.kind, id: o.id, h: { t: 'v', i: T.i + 1 }, z, start, orig: JSON.stringify(o), carry: [], pushed: true, sx: ev.sx, sy: ev.sy };
    sk.hovE = null; changed(true);
  }
  /** The corner the Radius tool would round: a drive-aisle curb return, or a corner of a lot / island / planting bed
   *  (picked at the corner or on its arc when it's already rounded). */
  function radiusTarget(ev) {
    let best = null;
    const consider = (q, r, tol = 14) => { if (!q) return; const d = Math.hypot(q[0] - ev.sx, q[1] - ev.sy); if (d < tol && (!best || d < best.d)) best = { ...r, d, q }; };
    for (const c of joins().corners) {
      const d = sk.model.drives[c.di], key = `${Math.round(c.p[0])},${Math.round(c.p[1])}`;
      consider(scr(c.p), { type: 'joint', di: c.di, p: c.p, key, r: d.rj?.[key] ?? d.r ?? 15 });
    }
    for (const kind of ['island', 'lot', 'plant']) for (const o of list(kind)) {
      const P = o.pts, n = P.length, zf = handleZ(kind, o), def = kind === 'island' ? (o.r ?? 3) : 0;
      P.forEach((p, i) => {
        const r = o.rad?.[i] ?? def, info0 = { type: 'vertex', kind, id: o.id, i, p, r };
        consider(scr(p, zf(p)), info0);
        if (r > 0) {                                     // the middle of its arc
          const arc = roundEach([P[(i - 1 + n) % n], p, P[(i + 1) % n]], k => (k === 1 ? r * perFt() : 0));
          const m = arc[Math.floor(arc.length / 2)]; consider(scr(m, zf(m)), { ...info0, p: m });
        }
      });
    }
    return best;
  }
  function setCornerR(T, r) {
    if (T.type === 'joint') { const d = sk.model.drives[T.di]; d.rj = { ...(d.rj || {}), [T.key]: r }; return; }
    const o = list(T.kind).find(q => q.id === T.id); if (!o) return;
    o.rad = { ...(o.rad || {}), [T.i]: r };
  }
  function applyRadius(ev) {
    const T = radiusTarget(ev);
    if (!T) { flash('Click a corner of a lot, island or planting bed, or a curb return where an aisle meets the lot or the street.'); return; }
    // A sharp corner takes the radius in the box; a rounded one keeps its radius — either way the box opens to type a new one.
    before();
    if (!(T.r > 0)) { setCornerR(T, sk.radius); T.r = sk.radius; }
    sk.hovR = null; changed();
    openRadiusPop(T);
  }
  // A small box at the corner to type its radius.
  const rpop = document.createElement('div');
  rpop.className = 'sk-rpop'; rpop.hidden = true;
  rpop.innerHTML = '<span>Radius</span><input type="number" min="0" max="500" step="1"><span class="sk-u"></span><button type="button" data-rp="ok" title="Enter">✓</button><button type="button" data-rp="x" title="Make it sharp">0</button>';
  L.DomEvent.disableClickPropagation(rpop); L.DomEvent.disableScrollPropagation(rpop);
  function openRadiusPop(T) {
    (sk.v3 ? sk.v3.el.parentElement : map.getContainer()).appendChild(rpop);
    const q = scr(T.p, T.type === 'vertex' ? handleZ(T.kind, list(T.kind).find(o => o.id === T.id))(T.p) : undefined) || T.q;
    rpop.style.left = `${Math.round(q[0] + 14)}px`; rpop.style.top = `${Math.round(q[1] - 16)}px`;
    rpop.querySelector('.sk-u').textContent = uLen();
    const inp = rpop.querySelector('input'); inp.value = String(+T.r.toFixed(1));
    rpop.hidden = false; rpop.T = T;
    setTimeout(() => { inp.focus(); inp.select(); }, 0);
  }
  const closeRadiusPop = () => { rpop.hidden = true; rpop.T = null; };
  sk.rpopClose = closeRadiusPop;
  const commitRadius = v => {
    const T = rpop.T; if (!T) return;
    const r = Math.max(0, Math.min(500, Number(v)));
    if (!Number.isFinite(r) || r === T.r) { closeRadiusPop(); return; }
    before(); setCornerR(T, r); T.r = r; sk.radius = r || sk.radius;
    const inp = bar.querySelector('[data-fly="radius"]'); if (inp && r) inp.value = String(r);
    changed(); closeRadiusPop();
  };
  rpop.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') commitRadius(e.target.value); if (e.key === 'Escape') closeRadiusPop(); });
  rpop.addEventListener('click', e => { const b = e.target.closest('[data-rp]'); if (!b) return; commitRadius(b.dataset.rp === 'x' ? 0 : rpop.querySelector('input').value); });
  map.on('movestart zoomstart', closeRadiusPop);
  function drawRadiusHover(g) {
    const T = sk.hovR; if (!T || sk.tool !== 'radius') return;
    const q = T.q; if (!q) return;
    g.save(); g.beginPath(); g.arc(q[0], q[1], 9, 0, Math.PI * 2); g.strokeStyle = ORANGE; g.lineWidth = 2.5; g.stroke(); g.restore();
    tag(g, q, T.r > 0 ? `R ${+T.r.toFixed(1)} ${uLen()} — click to change` : `round · R ${sk.radius} ${uLen()}`);
  }
  function drawEdgeHover(g) {
    const e = sk.hovE; if (!e) return;
    const o = list(e.kind)?.find(q => q.id === e.id); if (!o) return;
    let a, b;
    if (e.a != null) { a = P3(o, o.v[e.a]); b = P3(o, o.v[e.b]); }
    else { const P = edgePts(e.kind, o), zf = handleZ(e.kind, o), pa = P[e.i], pb = P[(e.i + 1) % P.length]; a = scr(pa, zf(pa)); b = scr(pb, zf(pb)); }
    if (!a || !b) return;
    g.save(); g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle = ORANGE; g.lineWidth = 4; g.globalAlpha = 0.85; g.stroke();
    if (sk.tool === 'point') { const x = a[0] + (b[0] - a[0]) * e.t, y = a[1] + (b[1] - a[1]) * e.t; g.globalAlpha = 1; g.beginPath(); g.rect(x - 5, y - 5, 10, 10); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = ORANGE; g.lineWidth = 2; g.stroke(); }
    g.restore();
  }
  function hit(ev) {
    const o = findSel();
    if (o) for (const h of handles(sk.sel.kind, o)) { const q = scr(h.p, h.z); if (q && Math.hypot(q[0] - ev.sx, q[1] - ev.sy) < (h.t === 'r' || h.t === 's' ? 10 : 7)) return { kind: sk.sel.kind, id: o.id, h, z: h.z }; }
    // An edge of the selection: drag it to reshape.
    const dh = hitDim(ev); if (dh) return { kind: 'dim', id: dh.id, z: 0 };
    if (o && sk.sel.kind !== 'note' && editable(sk.sel.kind, o)) { const e = edgeHit(sk.sel.kind, o, ev); if (e) { const P = edgePts(sk.sel.kind, o); return { kind: sk.sel.kind, id: o.id, h: { t: 'e', i: e.i }, z: handleZ(sk.sel.kind, o)(P[e.i]) }; } }
    if (sk.v3) { const p = sk.v3.pickSketch(ev.sx, ev.sy); if (p && p.id) return { kind: 'mass', id: p.id, z: p.at[2] }; }
    const xy = ev.xy; if (!xy) return null;
    const zg = zGround(xy);
    if (!sk.v3) {
      const ms = sk.model.masses.slice().sort((a, b) => massTop(b) - massTop(a));
      for (const m of ms) if (info(m).top(...xy)) return { kind: 'mass', id: m.id, z: 0 };
    }
    const tol = sk.v3 ? 0 : 4 / ctx.affine(sk.site).scale;
    const rb = rvHit(xy); if (rb) return { kind: 'revit', id: rb.id, z: zg };
    for (const t of trees()) if (Math.hypot(xy[0] - t.pts[0][0], xy[1] - t.pts[0][1]) < Math.max(t.d / 2 * perFt(), tol * 2)) return { kind: 'tree', id: t.id, z: zg };
    for (const st of sk.model.upts || []) if (Math.hypot(xy[0] - st.pts[0][0], xy[1] - st.pts[0][1]) < tol * 1.5) return { kind: 'upt', id: st.id, z: zg };
    for (const v of sk.model.views || []) if (Math.hypot(xy[0] - v.pts[0][0], xy[1] - v.pts[0][1]) < tol * 3 || distSeg(xy, v.pts[0], v.pts[1]) < tol * 1.5) return { kind: 'view', id: v.id, z: zg };
    // A main beside a road's centreline: whichever line is nearer the cursor.
    const dl = P => { let m = Infinity; for (let i = 1; i < P.length; i++) m = Math.min(m, distSeg(xy, P[i - 1], P[i])); return m; };
    const un = (sk.model.utils || []).map(u => ({ u, d: dl(u.pts) })).filter(q => q.d < tol).sort((a, b) => a.d - b.d)[0];
    if (un && ![...sk.model.drives, ...sk.model.walks].some(o => dl(o.pts) < un.d)) return { kind: 'util', id: un.u.id, z: zg };
    for (const w of sk.model.walks) for (let i = 0; i < w.pts.length - 1; i++) if (distSeg(xy, w.pts[i], w.pts[i + 1]) < (w.w || 5) * perFt() / 2 + tol) return { kind: 'walk', id: w.id, z: zg };
    for (const d of sk.model.drives) for (let i = 0; i < d.pts.length - 1; i++) if (distSeg(xy, d.pts[i], d.pts[i + 1]) < (d.w || 24) * perFt() / 2 + tol) return { kind: 'drive', id: d.id, z: zg };
    for (const i of sk.model.islands) if (inPoly(i.pts, ...xy)) return { kind: 'island', id: i.id, z: zg };
    for (const b of sk.model.bounds || []) for (let i = 0; i < b.pts.length; i++) if (distSeg(xy, b.pts[i], b.pts[(i + 1) % b.pts.length]) < tol * 2) return { kind: 'bound', id: b.id, z: zg };
    for (const l of sk.model.lots) if (inPoly(l.pts, ...xy)) return { kind: 'lot', id: l.id, z: zg };
    for (const pl of sk.model.plants) if (inPoly(pl.pts, ...xy)) return { kind: 'plant', id: pl.id, z: zg };
    return null;
  }

  // ---------------------------------------------------------------- snapping (plan points)
  /** What drawing can snap to: sketch outlines, parking layout (for the parking tools), and the site's parcels,
   *  buildings and road edges. Cached until the sketch changes. */
  function snapCands(kind, exclude) {
    const key = `${sk.ver}:${kind}:${exclude || ''}`;
    if (sk.sc?.key === key) return sk.sc;
    const pts = [], segs = [], fsegs = [];
    const ring = (P, t, cl = true, frame = true) => {
      if (!P || P.length < 2) return;
      for (const p of P) pts.push({ p: [p[0], p[1]], t: `${t} corner` });
      for (let i = 0; i < (cl ? P.length : P.length - 1); i++) { const sg = { a: P[i], b: P[(i + 1) % P.length], t: `${t} edge` }; segs.push(sg); if (frame) fsegs.push(sg); }
    };
    for (const m of sk.model.masses) {
      if (m.id === exclude || (exclude && m.rd === exclude)) continue;      // (homes in a road's row move with it)
      if (m.prm) ring(m.prm.pts, 'block');
      else {
        const I = info(m);
        for (const [a, b] of I.edges) if (m.v[a][2] < 1e-6 && m.v[b][2] < 1e-6) { const sg = { a: m.v[a].slice(0, 2), b: m.v[b].slice(0, 2), t: 'block edge' }; segs.push(sg); fsegs.push(sg); }
        for (const p of I.foot) pts.push({ p: p.slice(0, 2), t: 'block corner' });
      }
    }
    const parking = ['lot', 'island', 'drive'].includes(kind);
    for (const l of sk.model.lots) {
      if (l.id === exclude) continue;
      ring(l.pts, 'lot');
      if (!parking) continue;
      const Lr = lotLayout(l);
      if (Lr.inner?.length > 2 && l.setback > 0) ring(Lr.inner, 'buffer', true, false);
      for (const st of Lr.stalls) for (const p of [st.pts[0], st.pts[1]]) pts.push({ p, t: 'stall line' });
      for (const A of Lr.aisles) {
        const a = [(A[0][0] + A[3][0]) / 2, (A[0][1] + A[3][1]) / 2], b = [(A[1][0] + A[2][0]) / 2, (A[1][1] + A[2][1]) / 2];
        segs.push({ a, b, t: 'aisle centre' }); pts.push({ p: a, t: 'aisle end' }, { p: b, t: 'aisle end' });
      }
    }
    for (const i of sk.model.islands) if (i.id !== exclude) ring(i.pts, 'island');
    for (const d of sk.model.drives) if (d.id !== exclude) ring(d.pts, 'drive aisle', false);
    for (const w of sk.model.walks) if (w.id !== exclude && !(exclude && w.from?.id === exclude)) {
      ring(w.pts, 'sidewalk', false);
      for (const [a, b] of walkEdges(w)) segs.push({ a, b, t: 'sidewalk edge' });
    }
    for (const pl of sk.model.plants) if (pl.id !== exclude) ring(pl.pts, 'planting');
    for (const b of sk.model.bounds || []) if (b.id !== exclude) ring(b.pts, 'property line');
    for (const u of sk.model.utils || []) if (u.id !== exclude && !(exclude && u.from?.id === exclude)) ring(u.pts, 'utility', false, false);
    for (const u of sk.model.upts || []) if (u.id !== exclude) pts.push({ p: u.pts[0].slice(0, 2), t: 'structure' });
    if (kind === 'dim') for (const d of sk.model.drives) for (const s of [1, -1]) { const E = offsetLine(d.pts, s * (d.w || 24) * perFt() / 2); for (let i = 0; i < E.length - 1; i++) segs.push({ a: E[i], b: E[i + 1], t: 'road edge' }); }
    for (const c of ctx.contextSegs?.() || []) ring(c.pts, c.t, c.closed, c.frame !== false);
    sk.sc = { key, C: { pts, segs }, frames: frameAngles(fsegs) };
    return sk.sc;
  }
  /** Snapped plan point under the cursor (null off the ground). prev: the point the current line starts from. */
  function groundSnap(ev, prev, opt = {}) {
    const c = ev.xy; if (!c) return null;
    if (ev.alt || sk.snapOff) { sk.snap = null; return c; }
    const S = snapCands(opt.kind || sk.tool, opt.exclude);
    const s0 = scr(c), s1 = scr([c[0] + 10 * perFt(), c[1]]);
    const ppn = s0 && s1 ? Math.max(1e-6, Math.hypot(s1[0] - s0[0], s1[1] - s0[1]) / (10 * perFt())) : 1;
    const Rn = 420 / ppn, near = p => Math.abs(p[0] - c[0]) < Rn && Math.abs(p[1] - c[1]) < Rn;
    const pts = S.C.pts.filter(q => near(q.p)), segs = S.C.segs.filter(g => Math.min(g.a[0], g.b[0]) < c[0] + Rn && Math.max(g.a[0], g.b[0]) > c[0] - Rn && Math.min(g.a[1], g.b[1]) < c[1] + Rn && Math.max(g.a[1], g.b[1]) > c[1] - Rn);
    for (const p of opt.own || []) pts.push({ p, t: 'start point' });
    let frames = S.frames;
    if (opt.own?.length >= 2) { const a = opt.own[0], b = opt.own[1]; let f = Math.atan2(b[1] - a[1], b[0] - a[0]) % (Math.PI / 2); if (f < 0) f += Math.PI / 2; frames = [f, ...frames]; }
    const res = snapTo(c, { pts, segs }, { scr: p => scr(p), prev, shift: ev.shift, frames });
    if (sk.grid && !['corner', 'mid', 'edge', 'lock'].includes(res.t)) { sk.snap = null; return gridPt(c); }
    sk.snap = res.t ? res : null;
    return res.p;
  }
  /** The frame (radians) of the outline nearest p, for rectangles that line up with what's there. */
  function frameNear(p) {
    const S = snapCands(sk.tool);
    const s0 = scr(p); if (!s0) return 0;
    let best = null;
    for (const g of S.C.segs) {
      if (g.t === 'aisle centre' || g.t === 'stall line') continue;
      const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - g.a[0]) * dx + (p[1] - g.a[1]) * dy) / L2));
      const q = scr([g.a[0] + dx * t, g.a[1] + dy * t]); if (!q) continue;
      const d = Math.hypot(q[0] - s0[0], q[1] - s0[1]);
      if (d < 150 && (!best || d < best.d)) { let f = Math.atan2(dy, dx) % (Math.PI / 2); if (f < 0) f += Math.PI / 2; best = { d, f }; }
    }
    return best ? best.f : 0;
  }
  const fu = f => [Math.cos(f), Math.sin(f)], fv = f => [-Math.sin(f), Math.cos(f)];
  /** Rectangle from a to b in frame f (square with Shift). */
  function rectFrame(a, b, f, square) {
    const u = fu(f), v = fv(f), w = [b[0] - a[0], b[1] - a[1]];
    let du = w[0] * u[0] + w[1] * u[1], dv = w[0] * v[0] + w[1] * v[1];
    if (square) { const m = Math.max(Math.abs(du), Math.abs(dv)); du = Math.sign(du || 1) * m; dv = Math.sign(dv || 1) * m; }
    const P = (x, y) => [a[0] + u[0] * x + v[0] * y, a[1] + u[1] * x + v[1] * y];
    return { P, du, dv, pts: [P(0, 0), P(du, 0), P(du, dv), P(0, dv)] };
  }
  function drawSnap(g) {
    const sn = sk.snap; if (!sn || !(sk.draw || sk.drag || sk.op || sk.tool !== 'select')) return;
    const q = scr(sn.p); if (!q) return;
    g.save();
    for (const [a, b] of sn.guides || []) {
      const qa = scr(a), qb = scr(b); if (!qa || !qb) continue;
      const vx = qb[0] - qa[0], vy = qb[1] - qa[1], L = Math.hypot(vx, vy) || 1, ext = sn.t === 'align' ? 0 : 60;
      g.beginPath(); g.moveTo(qa[0], qa[1]); g.lineTo(qb[0] + vx / L * ext, qb[1] + vy / L * ext);
      g.setLineDash(sn.t === 'align' ? [2, 4] : [7, 5]); g.strokeStyle = sn.t === 'lock' ? '#d946ef' : sn.t === 'align' ? '#a855f7' : '#d946ef'; g.lineWidth = 1.5; g.stroke();
    }
    g.setLineDash([]);
    g.beginPath();
    if (sn.t === 'corner') { g.rect(q[0] - 6, q[1] - 6, 12, 12); g.strokeStyle = '#16a34a'; g.lineWidth = 2.5; g.stroke(); }
    else if (sn.t === 'mid') { g.moveTo(q[0], q[1] - 7); g.lineTo(q[0] + 7, q[1] + 5); g.lineTo(q[0] - 7, q[1] + 5); g.closePath(); g.strokeStyle = '#0891b2'; g.lineWidth = 2.5; g.stroke(); }
    else if (sn.t === 'edge') { g.moveTo(q[0] - 6, q[1] - 6); g.lineTo(q[0] + 6, q[1] + 6); g.moveTo(q[0] + 6, q[1] - 6); g.lineTo(q[0] - 6, q[1] + 6); g.strokeStyle = '#dc2626'; g.lineWidth = 2.5; g.stroke(); }
    else { g.arc(q[0], q[1], 4, 0, Math.PI * 2); g.fillStyle = '#d946ef'; g.fill(); }
    g.restore();
    if (sn.label) { g.save(); g.font = '600 11px system-ui, sans-serif'; const w = g.measureText(sn.label).width + 10; g.fillStyle = 'rgba(28,34,38,0.9)'; g.beginPath(); g.roundRect(q[0] + 10, q[1] + 10, w, 18, 4); g.fill(); g.fillStyle = '#e7e4dd'; g.textBaseline = 'middle'; g.fillText(sn.label, q[0] + 15, q[1] + 19); g.restore(); }
  }

  // ---------------------------------------------------------------- creating things on the ground
  function finishDraw(pts) {
    sk.typed = '';
    const d = sk.draw;
    sk.draw = null;
    const kind = d.kind;
    if (isLine(kind)) {
      let Ln = 0; for (let i = 1; i < pts.length; i++) Ln += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      if (pts.length < 2 || Ln / perFt() < (kind === 'drive' ? 10 : 3)) { draw(); return; }
    } else if (pts.length < 3 || area(pts) * sfPerNative2() < 50) { draw(); return; }
    before();
    let o = { id: uid() };
    if (kind === 'mass' || kind === 'sheet') {
      Object.assign(o, { use: sk.last?.use || scheme().uses[0].key, ftf: sk.last?.ftf || (metric() ? 3.6 : 12) });
      if (kind === 'sheet') Object.assign(o, SO.sheet(pts));
      else {
        o.prm = { pts, floors: sk.last?.floors || 3, court: 0, step: null, roof: sk.last?.roof && sk.last.roof !== 'flat' ? { type: sk.last.roof, pitch: 6 } : null };
        if (d.shape === 'court' && d.rect) { const side = Math.min(Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1])); o.prm.court = Math.max(10, Math.round(side * 0.3 / perFt() * outPerFt() / 5) * 5); }
        regen(o);
      }
      if (sk.phView && sk.lastPh > 1) o.ph = sk.lastPh;
      sk.model.masses.push(o);
      sk.sel = { kind: 'mass', id: o.id };
    } else {
      o.pts = pts;
      if (kind === 'lot') Object.assign(o, { stall: sk.lastStall || 90, shift: 0, angle: null, setback: 0, endIslands: false, islandEvery: 0 });
      else if (kind === 'drive') o.w = 24;
      else if (kind === 'walk') { o.w = sk.walkW; if (sk.walkSurf && sk.walkSurf !== 'concrete') o.surf = sk.walkSurf; }
      else if (kind === 'util') { o.ut = sk.utilType || 'water'; if (sk.utilSize) o.size = sk.utilSize; if (sk.utilSvc && SVC.includes(o.ut)) o.svc = true; }
      else if (kind === 'plant' && sk.lsType && sk.lsType !== 'bed') o.ls = sk.lsType;
      else if (kind === 'bound' && sk.lastSb > 0) o.sb = sk.lastSb;
      if (sk.phView && sk.lastPh > 1) o.ph = sk.lastPh;             // drawing with the phase view on: in the last phase picked
      list(kind).push(o);
      sk.sel = { kind, id: o.id };
    }
    if (kind === 'bound') { setTool('select'); setTimeout(() => cardEl.querySelector('[data-k="sb"]')?.focus(), 0); }   // one per site: straight to its setback
    changed();
  }

  // ---------------------------------------------------------------- drawing on a face (Draw tool)
  /** Snap a solid-space point on face fi to its corners / edges (screen tolerance). */
  function snapOnFace(m, fi, p) {
    const q = P3(m, p); if (!q) return { p };
    let best = null;
    for (const L of SO.faceLoops(m, fi)) for (let k = 0; k < L.length; k++) {
      const i = L[k], s = P3(m, m.v[i]); if (!s) continue;
      const d = Math.hypot(s[0] - q[0], s[1] - q[1]);
      if (d < 12 && (!best || best.t !== 'v' || d < best.d)) best = { t: 'v', i, p: m.v[i].slice(), d, outer: L === m.f[fi].o };
    }
    if (best) return best;
    for (const L of SO.faceLoops(m, fi)) for (let k = 0; k < L.length; k++) {
      const a = L[k], b = L[(k + 1) % L.length], sa = P3(m, m.v[a]), sb = P3(m, m.v[b]); if (!sa || !sb) continue;
      const d = distSeg(q, sa, sb);
      if (d < 14 && (!best || d < best.d)) {
        let t = segT(q, sa, sb);
        const mid = Math.abs(t - 0.5) * Math.hypot(sb[0] - sa[0], sb[1] - sa[1]) < 6; if (mid) t = 0.5;      // midpoints snap
        best = { t: 'e', a, b, p: SO.add(m.v[a], SO.mul(SO.sub(m.v[b], m.v[a]), t)), d, mid, outer: L === m.f[fi].o };
      }
    }
    return best || { p };
  }
  function penFacePoint(ev) {
    const d = sk.draw, m = massById(d.id); if (!m) return null;
    const r = rayIn(m, ev); if (!r) return null;
    const p = SO.rayFace(m, d.fi, r.o, r.d); if (!p) return null;
    const s = snapOnFace(m, d.fi, p);
    // Lines across a face pull square to the face (Shift locks), like on the ground.
    const prev = d.pts?.length && !d.pending ? d.pts[d.pts.length - 1].p : d.pts?.[0]?.p;
    let res = s;
    if (!s.t && prev && !ev.alt) {
      const F = SO.faceFrame(m, d.fi), w = SO.sub(p, prev), cu = SO.dot(w, F.u), cv = SO.dot(w, F.v);
      const ang = Math.atan2(Math.abs(cv), Math.abs(cu));
      if (ev.shift || ang < 3 * Math.PI / 180 || ang > 87 * Math.PI / 180) {
        const alongU = Math.abs(cu) >= Math.abs(cv);
        res = { p: SO.add(prev, SO.mul(alongU ? F.u : F.v, alongU ? cu : cv)), axis: true };
      }
    }
    // A line never runs past the face: it stops on the edge where it would leave (a strong snap to the edge).
    if (!res.t && !SO.inFace(m, d.fi, res.p)) return faceClamp(m, d.fi, prev, res.p);
    return res;
  }
  /** Where a line from prev toward p first meets the face's boundary (or the boundary point nearest p). */
  function faceClamp(m, fi, prev, p) {
    const F = SO.faceFrame(m, fi), O = m.v[m.f[fi].o[0]];
    const to2 = q => [SO.dot(SO.sub(q, O), F.u), SO.dot(SO.sub(q, O), F.v)];
    const P1 = to2(p), P0 = prev ? to2(prev) : null;
    let best = null;
    for (const L of SO.faceLoops(m, fi)) for (let k = 0; k < L.length; k++) {
      const a = L[k], b = L[(k + 1) % L.length], A = to2(m.v[a]), B = to2(m.v[b]), outer = L === m.f[fi].o;
      const ex = B[0] - A[0], ey = B[1] - A[1];
      if (P0) {
        const rx = P1[0] - P0[0], ry = P1[1] - P0[1], den = rx * ey - ry * ex;
        if (Math.abs(den) > 1e-12) {
          const t = ((A[0] - P0[0]) * ey - (A[1] - P0[1]) * ex) / den, u = ((A[0] - P0[0]) * ry - (A[1] - P0[1]) * rx) / den;
          if (t > 1e-6 && t <= 1 + 1e-9 && u >= -1e-9 && u <= 1 + 1e-9 && (!best || best.cross === undefined || t < best.cross)) best = { cross: t, a, b, u, outer };
          continue;
        }
      }
      if (best?.cross !== undefined) continue;
      const L2 = ex * ex + ey * ey || 1, u = Math.max(0, Math.min(1, ((P1[0] - A[0]) * ex + (P1[1] - A[1]) * ey) / L2));
      const dd = Math.hypot(P1[0] - A[0] - ex * u, P1[1] - A[1] - ey * u);
      if (!best || dd < best.dd) best = { dd, a, b, u, outer };
    }
    if (!best) return { p };
    const { a, b, u, outer } = best, Lab = SO.len(SO.sub(m.v[b], m.v[a])) || 1;
    if (u * Lab < 0.5 * perFt()) return { t: 'v', i: a, p: m.v[a].slice(), outer };
    if ((1 - u) * Lab < 0.5 * perFt()) return { t: 'v', i: b, p: m.v[b].slice(), outer };
    return { t: 'e', a, b, p: SO.add(m.v[a], SO.mul(SO.sub(m.v[b], m.v[a]), u)), outer };
  }
  /** A drag from one outer edge to another splits the face (a line), rather than drawing a rectangle. */
  const splitDrag = d => { const a = d.pts[0], b = d.b; return !!(a?.t && b?.t && a.outer && b.outer && !(a.t === 'e' && b.t === 'e' && a.a === b.a && a.b === b.b) && !(a.t === 'v' && b.t === 'v' && a.i === b.i)); };
  function penRect(d, m) {
    const F = SO.faceFrame(m, d.fi), a = d.pts[0].p, b = d.b.p;
    const du = SO.dot(SO.sub(b, a), F.u), dv = SO.dot(SO.sub(b, a), F.v);
    return [a, SO.add(a, SO.mul(F.u, du)), SO.add(SO.add(a, SO.mul(F.u, du)), SO.mul(F.v, dv)), SO.add(a, SO.mul(F.v, dv))];
  }
  function drawPenFace(g, d) {
    const m = massById(d.id); if (!m) return;
    if (facePath(g, m, d.fi)) { g.fillStyle = 'rgba(232,145,63,0.12)'; g.fill('evenodd'); }
    const asLine = d.rect && splitDrag(d), asRect = d.rect && !asLine;
    const P = asLine ? [d.pts[0].p, d.b.p] : asRect ? penRect(d, m) : [...d.pts.map(s => s.p), ...(d.hover ? [d.hover.p] : [])];
    const Q = P.map(p => P3(m, p));
    if (Q.length > 1 && Q.every(Boolean)) {
      g.beginPath(); Q.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); if (asRect) g.closePath();
      const ok = !asRect || P.every(p => SO.inFace(m, d.fi, p));
      g.setLineDash([6, 4]); g.strokeStyle = ok ? ORANGE : '#ef4444'; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    }
    for (const s of [...d.pts, ...(d.hover ? [d.hover] : []), ...(d.rect && d.b ? [d.b] : [])]) {
      const q = P3(m, s.p); if (!q) continue;
      g.beginPath();
      if (s.t === 'v') g.rect(q[0] - 5, q[1] - 5, 10, 10); else g.arc(q[0], q[1], s.t === 'e' ? 5 : 3.5, 0, Math.PI * 2);
      g.fillStyle = s.t === 'v' ? '#22c55e' : s.t === 'e' ? (s.mid ? '#06b6d4' : '#ef4444') : ORANGE; g.fill();
    }
    if (asLine) tag(g, P3(m, d.b.p), `split · ${fmtLen(SO.len(SO.sub(d.b.p, d.pts[0].p)))}`);
    else if (asRect) { const R = penRect(d, m); const w = SO.len(SO.sub(R[1], R[0])), h = SO.len(SO.sub(R[3], R[0])); tag(g, P3(m, d.b.p), `${fmtLen(w)} × ${fmtLen(h)}`); }
    else if (d.hover && d.pts.length) tag(g, P3(m, d.hover.p), fmtLen(SO.len(SO.sub(d.hover.p, d.pts[d.pts.length - 1].p))));
  }
  /** Vertex index for a snapped point on face fi (adds a vertex on an edge when needed). */
  function vertexFor(m, fi, s) {
    if (s.t === 'v') return s.i;
    if (s.t === 'e') {
      for (const L of SO.faceLoops(m, fi)) for (let k = 0; k < L.length; k++) {
        const a = L[k], b = L[(k + 1) % L.length], A = m.v[a], B = m.v[b];
        const ab = SO.sub(B, A), t = SO.dot(SO.sub(s.p, A), ab) / (SO.dot(ab, ab) || 1);
        if (t <= 1e-6 || t >= 1 - 1e-6) continue;
        if (SO.len(SO.sub(SO.add(A, SO.mul(ab, t)), s.p)) < 1e-4 * (1 + SO.len(ab))) return SO.splitEdge(m, a, b, s.p);
      }
    }
    m.v.push(s.p.slice()); return m.v.length - 1;
  }
  function penFinish(kindOf) {
    const d = sk.draw, m = massById(d.id); sk.draw = null;
    if (!m) { draw(); return; }
    before();
    let ok = false;
    if (kindOf === 'rect') {
      const R = penRect(d, m);
      if (SO.len(SO.sub(R[1], R[0])) > 0.5 * perFt() && SO.len(SO.sub(R[3], R[0])) > 0.5 * perFt() && R.every(p => SO.inFace(m, d.fi, p))) { freeze(m); const nf = SO.innerFace(m, d.fi, R); sk.hov = { id: m.id, t: 'f', fi: nf }; ok = true; }
      else flash('Draw the rectangle inside the face — or click from edge to edge to cut across it.');
    } else if (kindOf === 'loop') {
      if (d.pts.length >= 3 && d.pts.every(s => SO.inFace(m, d.fi, s.p))) { freeze(m); SO.innerFace(m, d.fi, d.pts.map(s => s.p)); ok = true; }
    } else {   // split: first and last on the outline
      freeze(m);
      const idx = d.pts.map(s => vertexFor(m, d.fi, s));
      ok = SO.splitFace(m, d.fi, idx) >= 0;
      if (!ok) flash('Couldn’t split that face — start and end on its outer edges.');
    }
    if (ok) { sk.sel = { kind: 'mass', id: m.id }; changed(); } else { unBefore(); draw(); }
  }
  function flash(text) {
    const h = hintEl(); if (!h) return;
    h.textContent = text; h.classList.add('sk-warn');
    clearTimeout(sk.flashT); sk.flashT = setTimeout(() => { h.classList.remove('sk-warn'); h.textContent = hints()[sk.tool]; }, 3500);
  }

  // ---------------------------------------------------------------- push/pull, Ctrl-move, slope
  /** Distance along a solid-space direction from where the drag started, measured on screen. */
  function along(m, op, ev, dir) {
    const Lr = 10 * perFt(), s0 = P3(m, op.p0), s1 = P3(m, SO.add(op.p0, SO.mul(dir, Lr)));
    if (!s0 || !s1) return 0;
    const vx = s1[0] - s0[0], vy = s1[1] - s0[1], L2 = vx * vx + vy * vy;
    if (L2 < 9) return -(ev.sy - op.sy) / (sk.v3 ? 4 : ctx.affine(sk.site).scale) * (dir[2] >= 0 ? 1 : -1);   // looking straight along it
    return ((ev.sx - op.sx) * vx + (ev.sy - op.sy) * vy) / L2 * Lr;
  }
  function startOp(type, m, extra, ev) {
    sk.op = { type, id: m.id, orig: JSON.stringify({ v: m.v, f: m.f, prm: m.prm }), sx: ev.sx, sy: ev.sy, ...extra };
    sk.baseLock = { id: m.id, base: massBase(m) };
    sk.hov = null; card();
  }
  function resetOp(m) { const o = JSON.parse(sk.op.orig); m.v = o.v; m.f = o.f; if (o.prm) m.prm = o.prm; else delete m.prm; }
  function moveOp(ev) {
    const op = sk.op, m = massById(op.id); if (!m) return;
    resetOp(m);
    if (op.type === 'push' || (op.type === 'move' && op.el.t === 'f')) {
      const n = SO.faceNormal(m, op.fi);
      let d = along(m, op, ev, n);
      if (!ev.shift) {
        if (Math.abs(n[2]) > 0.9) { const z0 = op.p0[2], f = ftfN(m); d = (Math.round((z0 + d * n[2]) / f) * f - z0) * n[2]; }
        else d = Math.round(d / perFt()) * perFt();
      }
      op.d = d;
      if (op.type === 'push') SO.pushPull(m, op.fi, d, op.makeNew); else SO.moveVerts(m, SO.faceVerts(m, op.fi), SO.mul(n, d));
    } else if (op.type === 'move') {
      const ids = op.el.t === 'v' ? [op.el.i] : [op.el.a, op.el.b];
      let delta;
      if (ev.shift) { const dz = along(m, op, ev, [0, 0, 1]); delta = [0, 0, Math.round(dz / perFt()) * perFt()]; }
      else {
        const zo = zOut(m, op.p0[2]);
        const xy = sk.v3 ? ev.at(zo) : groundSnap(ev, null, { exclude: m.id });
        if (!xy) return;
        delta = [xy[0] - op.p0[0], xy[1] - op.p0[1], 0];
      }
      op.d = SO.len(delta);
      SO.moveVerts(m, ids, delta);
    } else if (op.type === 'slope') {
      const r = rayIn(m, ev), p = r && SO.rayFace(m, op.fi, r.o, r.d);
      if (!p) return;
      op.p1 = p;
      const dir = SO.sub(p, op.p0);
      if (SO.len(dir) > 2 * perFt()) SO.slopeFace(m, op.fi, dir, sk.pitch / 12);
    }
    freeze(m);
    dragged();
  }
  function endOp() {
    const op = sk.op; sk.op = null; sk.baseLock = null;
    const m = massById(op.id);
    if (!m) return;
    if (!op.moved) { resetOp(m); if (op.keepUndo) { sk.infos.delete(m.id); changed(); } else { unBefore(); draw(); card(); } return; }
    sk.lastOp = { ...op };
    if (op.type === 'push') { const inp = bar.querySelector('[data-fly="dist"]'); if (inp) inp.value = (op.d / kz()).toFixed(1); }
    sk.infos.delete(m.id);
    changed();
  }
  /** Re-apply the last push/pull (exact distance typed) or slope (new pitch). */
  function redoLast(type, d) {
    const op = sk.lastOp, m = op && massById(op.id);
    if (!m || op.type !== type) return;
    before();
    const o = JSON.parse(op.orig); m.v = o.v; m.f = o.f; freeze(m);
    if (type === 'push') { SO.pushPull(m, op.fi, d, op.makeNew); op.d = d; }
    else if (op.p1) SO.slopeFace(m, op.fi, SO.sub(op.p1, op.p0), sk.pitch / 12);
    changed();
  }
  function drawOp(g) {
    const op = sk.op; if (!op) return;
    const m = massById(op.id); if (!m) return;
    if (op.type === 'push' || op.type === 'move') {
      if (op.type === 'push' || op.el.t === 'f') { if (facePath(g, m, op.fi)) { g.strokeStyle = ORANGE; g.lineWidth = 2.5; g.stroke(); } }
      tag(g, [op.sx, op.sy], `${op.d < 0 ? '−' : ''}${fmtLen(Math.abs(op.d || 0))}${op.type === 'push' && Math.abs(SO.faceNormal(m, op.fi)[2]) > 0.9 ? ` · ${info(m).floors} fl` : ''}`);
    } else if (op.type === 'slope' && op.p1) {
      const a = P3(m, op.p0), b = P3(m, op.p1); if (!a || !b) return;
      g.strokeStyle = ORANGE; g.lineWidth = 3; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
      g.beginPath(); g.moveTo(...b); g.lineTo(b[0] - 12 * Math.cos(ang - 0.4), b[1] - 12 * Math.sin(ang - 0.4)); g.lineTo(b[0] - 12 * Math.cos(ang + 0.4), b[1] - 12 * Math.sin(ang + 0.4)); g.closePath(); g.fillStyle = ORANGE; g.fill();
      tag(g, b, `${sk.pitch} : 12`);
    }
  }

  // ---------------------------------------------------------------- diagram annotations
  const diagramOn = () => sk.set === 'diagram' && sk.active;
  const noteColor = n => (n.color?.startsWith?.('#') ? n.color : colorOf(scheme(), n.color || 'arrow'));
  /** Colour of a scheme key or a hex. */
  const resolveC = c => (c?.startsWith?.('#') ? c : colorOf(scheme(), c));
  const dgs = () => sk.model.dg || DG0;
  /** Diagram default for a paint key's category (before any paint). */
  function defaultFor(key) {
    const [k, id] = [key.slice(0, 1), key.slice(2)];
    if (k === 'm') { const m = massById(id); return dgs().mass && dgs().mass !== 'use' ? resolveC(dgs().mass) : colorOf(scheme(), m?.use); }
    if (k === 'b' || k === 'r') return dgs().bldg;
    if (k === 't') return dgs().tree;
    return colorOf(scheme(), k === 'i' || k === 'g' ? 'green' : k === 'w' ? 'plaza' : 'lot');
  }
  /** Colour for a painted item in the diagram (its paint, else the category default); plain scheme colours elsewhere. */
  const paintOr = key => { const p = sk.model.paint?.[key]; return p ? resolveC(p) : defaultFor(key); };
  function massColor(m) { return diagramOn() ? paintOr(`m:${m.id}`) : colorOf(scheme(), m.use); }
  function siteColor(key, kind) { return diagramOn() && sk.model.paint?.[key] ? resolveC(sk.model.paint[key]) : colorOf(scheme(), kind); }
  /** How a note's points map to uniform space and back (see notes.js). */
  function noteEnv(n) {
    const e = ex3(), k = kz();
    const D = u => [u[0] * k, u[1] * k, u[2] / e];
    const drape = u => [u[0], u[1], (zGround([u[0] * k, u[1] * k]) + 0.25 * outPerFt()) * e];
    const base = { D, drape, ft: outPerFt(), step: 5 * perFt(), stepU: 5 * perFt() / k };
    if (n.on === 'mass') {
      const m = massById(n.mid); if (!m) return null;
      return { ...base, U: p => [p[0] / k, p[1] / k, zOut(m, p[2]) * e], N: n.n, ground: false };
    }
    return { ...base, U: p => [p[0] / k, p[1] / k, (zGround(p) + 0.25 * outPerFt()) * e], N: [0, 0, 1], ground: true };
  }
  function nGeom(n, flat = false) {
    const m = n.on === 'mass' ? massById(n.mid) : null;
    const key = JSON.stringify([n, ex3(), flat, m ? massBase(m) : 0, !!sk.v3]);
    const c = sk.ngeo.get(n.id);
    if (c && c.key === key) return c.G;
    const env = noteEnv(n);
    const G = env ? noteGeom(n, env, flat) : { outline: [], tris: [], edges: [] };
    sk.ngeo.set(n.id, { key, G });
    return G;
  }
  /** Display point of a note's point (for labels and handles). */
  function noteDisp(n, p) {
    if (n.on === 'mass') { const m = massById(n.mid); return m ? [p[0], p[1], zOut(m, p[2])] : null; }
    return [p[0], p[1], zGround(p) + 0.3];
  }
  const labelSize = n => [12, 15, 20][n.size ?? 1];
  function labelBox(g, n) {
    const d = noteDisp(n, n.pts[0]); const q = d && scr(d, d[2]); if (!q) return null;
    g.font = `700 ${labelSize(n)}px system-ui, sans-serif`;
    const w = g.measureText(n.text || 'Label').width + 12, h = labelSize(n) + 10;
    return { x: q[0] - w / 2, y: q[1] - h / 2, w, h, q };
  }
  function drawNotes(g) {
    for (const n of sk.model.notes) {
      if (n.type === 'label') continue;
      if (sk.v3) continue;                                  // 3D draws them as meshes
      const G = nGeom(n, true);
      const Q = G.outline.map(p => scr(p, p[2])); if (Q.length < 3 || Q.some(q => !q)) continue;
      g.beginPath(); Q.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath();
      g.fillStyle = noteColor(n); g.globalAlpha = n.type === 'region' ? (n.op ?? 0.55) : 1; g.fill(); g.globalAlpha = 1;
      if (n.stand) { g.setLineDash([5, 4]); g.strokeStyle = '#111827'; g.lineWidth = 1; g.stroke(); g.setLineDash([]); }
    }
    for (const n of sk.model.notes) {
      if (n.type !== 'label') continue;
      const B = labelBox(g, n); if (!B) continue;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,0.92)'; g.strokeText(n.text || 'Label', B.q[0], B.q[1]);
      g.fillStyle = noteColor(n); g.fillText(n.text || 'Label', B.q[0], B.q[1]);
    }
  }
  /** Screen outline / box of a note, for picking and the selection outline. */
  function noteScreen(n, g) {
    if (n.type === 'label') { const B = labelBox(g || canvas.getContext('2d'), n); return B ? [[B.x, B.y], [B.x + B.w, B.y], [B.x + B.w, B.y + B.h], [B.x, B.y + B.h]] : null; }
    const G = nGeom(n, !sk.v3), Q = G.outline.map(p => scr(p, p[2]));
    return Q.length >= 3 && Q.every(Boolean) ? Q : null;
  }
  function hitNote(ev) {
    const o = findSel();
    if (o && sk.sel.kind === 'note') for (let i = 0; i < o.pts.length; i++) { const d = noteDisp(o, o.pts[i]), q = d && scr(d, d[2]); if (q && Math.hypot(q[0] - ev.sx, q[1] - ev.sy) < 8) return { id: o.id, vi: i }; }
    for (let i = sk.model.notes.length - 1; i >= 0; i--) { const n = sk.model.notes[i], Q = noteScreen(n); if (Q && inPoly(Q, ev.sx, ev.sy)) return { id: n.id }; }
    return null;
  }
  function drawNoteSel(g) {
    const o = findSel(); if (!o || sk.sel.kind !== 'note') return;
    const Q = noteScreen(o, g);
    if (Q) { g.beginPath(); Q.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.strokeStyle = ORANGE; g.lineWidth = 2; g.setLineDash([5, 3]); g.stroke(); g.setLineDash([]); }
    for (const p of o.pts) { const d = noteDisp(o, p), q = d && scr(d, d[2]); if (!q) continue; g.beginPath(); g.rect(q[0] - 4, q[1] - 4, 8, 8); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = ORANGE; g.lineWidth = 1.5; g.stroke(); }
  }
  /** Point on the drawing surface of a note in progress / being moved. */
  function notePoint(ev, sfc) {
    if (sfc.on === 'ground') {
      const d = sk.draw;
      if (!d?.note) return ev.xy;
      return groundSnap(ev, d.pts?.at(-1) || (d.rect ? d.a : null), { kind: 'note', own: d.pts });
    }
    const m = massById(sfc.mid); if (!m) return null;
    const r = rayIn(m, ev); if (!r) return null;
    const den = SO.dot(sfc.n, r.d); if (Math.abs(den) < 1e-9) return null;
    const t = SO.dot(sfc.n, SO.sub(sfc.p0, r.o)) / den;
    return t > 0 ? SO.add(r.o, SO.mul(r.d, t)) : null;
  }
  function noteSurface(ev) {
    const f = pickFace(ev);
    if (f) { const m = massById(f.id); return { on: 'mass', mid: f.id, n: SO.faceNormal(m, f.fi), p0: f.p, p: f.p }; }
    const xy = groundSnap(ev, null, { kind: 'note' }); return xy ? { on: 'ground', p: xy } : null;
  }
  function noteRect(d) {
    if (d.on === 'ground') return rectPts(d.a, d.b);
    const n = d.n, u = SO.unit(Math.abs(n[2]) > 0.9 ? [1, 0, 0] : SO.cross([0, 0, 1], n)), v = SO.cross(n, u);
    const dd = SO.sub(d.b, d.a), du = SO.dot(dd, u), dv = SO.dot(dd, v);
    return [d.a, SO.add(d.a, SO.mul(u, du)), SO.add(SO.add(d.a, SO.mul(u, du)), SO.mul(v, dv)), SO.add(d.a, SO.mul(v, dv))];
  }
  function drawNoteDraft(g) {
    const d = sk.draw; if (!d?.note || (!d.rect && !d.pts)) return;
    const P = d.rect ? (d.type === 'region' ? noteRect(d) : [d.a, d.b]) : [...d.pts, ...(d.hover ? [d.hover] : [])];
    if (P.length < 2) return;
    const tmp = { id: '_draft', type: d.type, on: d.on, mid: d.mid, n: d.n, pts: P, color: sk.style.color, w: WIDTHS[d.type]?.[sk.style.size], stand: false, curve: sk.style.curve };
    sk.ngeo.delete('_draft');
    const G = nGeom(tmp, true), Q = G.outline.map(p => scr(p, p[2]));
    if (Q.length >= 3 && Q.every(Boolean)) { g.beginPath(); Q.forEach((q, i) => (i ? g.lineTo(...q) : g.moveTo(...q))); g.closePath(); g.fillStyle = noteColor(tmp); g.globalAlpha = 0.6; g.fill(); g.globalAlpha = 1; g.strokeStyle = ORANGE; g.lineWidth = 1.5; g.setLineDash([5, 3]); g.stroke(); g.setLineDash([]); }
  }
  function finishNote(pts) {
    const d = sk.draw; sk.draw = null;
    if (!d) return;
    if (pts.length < (d.type === 'region' ? 3 : d.type === 'label' ? 1 : 2)) { draw(); return; }
    before();
    const o = { id: uid(), type: d.type, on: d.on, pts, color: sk.style.color, size: sk.style.size, stand: d.type === 'label' ? false : sk.style.stand, curve: sk.style.curve };
    if (d.on === 'mass') { o.mid = d.mid; o.n = d.n; }
    if (WIDTHS[d.type]) o.w = WIDTHS[d.type][sk.style.size];
    if (d.type === 'region') { o.op = 0.55; o.h = 30; }
    if (d.type === 'line') o.h = 20;
    if (d.type === 'label') o.text = 'Label';
    sk.model.notes.push(o);
    sk.sel = { kind: 'note', id: o.id };
    changed();
    if (d.type === 'label') setTimeout(() => { const t = cardEl.querySelector('[data-k="text"]'); if (t) { t.focus(); t.select(); } }, 0);
  }
  /** What the paint bucket would paint under the cursor. */
  function paintTarget(ev) {
    const hn = hitNote(ev);
    if (hn && hn.vi == null) return { note: sk.model.notes.find(n => n.id === hn.id) };
    if (sk.v3) {
      const h = sk.v3.pickPaint(ev.sx, ev.sy);
      if (h?.kind === 'mass') return { key: `m:${h.id}` };
      if (h?.kind === 'bldg') return { key: `b:${h.key}` };
      if (h?.kind === 'tree') return { key: `t:${ctx.treeKey(h.tree)}` };
      if (h?.kind === 'revit') return { key: `r:${h.id}` };
    }
    const xy = ev.xy; if (!xy) return null;
    if (!sk.v3) { const ms = sk.model.masses.slice().sort((a, b) => massTop(b) - massTop(a)); for (const m of ms) if (info(m).top(...xy)) return { key: `m:${m.id}` }; }
    if (!sk.v3) { const rb = rvHit(xy); if (rb) return { key: `r:${rb.id}` }; }
    const tree = !sk.v3 && ctx.pickContext?.(xy, 'tree'); if (tree) return { key: `t:${tree}` };
    for (const t of trees()) if (Math.hypot(xy[0] - t.pts[0][0], xy[1] - t.pts[0][1]) < t.d / 2 * perFt()) return { key: `t:${treeKeyOf(t)}` };
    for (const i of sk.model.islands) if (inPoly(shapeOf(i, 'island'), ...xy)) return { key: `i:${i.id}` };
    for (const w of sk.model.walks) for (let i = 0; i < w.pts.length - 1; i++) if (distSeg(xy, w.pts[i], w.pts[i + 1]) < (w.w || 5) * perFt() / 2) return { key: `w:${w.id}` };
    for (const d of sk.model.drives) for (let i = 0; i < d.pts.length - 1; i++) if (distSeg(xy, d.pts[i], d.pts[i + 1]) < (d.w || 24) * perFt() / 2) return { key: `d:${d.id}` };
    for (const l of sk.model.lots) if (inPoly(l.pts, ...xy)) return { key: `l:${l.id}` };
    const b = !sk.v3 && ctx.pickContext?.(xy, 'bldg'); if (b) return { key: `b:${b}` };
    for (const pl of sk.model.plants) if (inPoly(pl.pts, ...xy)) return { key: `g:${pl.id}` };
    return null;
  }
  function paintAt(ev) {
    const T = paintTarget(ev);
    if (!T) { flash('Nothing to paint here — click a building, tree, block, parking area or annotation.'); return; }
    if (ev.alt) {                                          // eyedropper
      const c = T.note ? T.note.color : (sk.model.paint[T.key] || defaultFor(T.key));
      sk.sel = null; setStyle({ color: c }); flash('Picked up that colour.'); return;
    }
    before();
    if (T.note) T.note.color = ev.shift ? ({ region: 'region', label: 'label' }[T.note.type] || 'arrow') : sk.style.color;
    else if (ev.shift) delete sk.model.paint[T.key];
    else sk.model.paint[T.key] = sk.style.color;
    changed();
  }
  function noteDown(ev) {
    const t = sk.tool;
    if (t === 'paint') { paintAt(ev); return true; }
    if (t === 'select') {
      const h = hitNote(ev);
      if (!h) { sk.clickEmpty = [ev.sx, ev.sy]; sk.sel = null; draw(); card(); return false; }
      const o = sk.model.notes.find(n => n.id === h.id);
      if (ev.alt && h.vi == null) { before(); const c = JSON.parse(JSON.stringify(o)); c.id = uid(); sk.model.notes.push(c); sk.sel = { kind: 'note', id: c.id }; }
      else sk.sel = { kind: 'note', id: o.id };
      const tgt = findSel();
      const sfc = { on: tgt.on, mid: tgt.mid, n: tgt.n, p0: tgt.pts[0] };
      const start = notePoint(ev, sfc); if (!start) return true;
      sk.drag = { note: true, id: tgt.id, vi: h.vi, sfc, start, orig: JSON.stringify(tgt.pts), pushed: ev.alt };
      draw(); card();
      return true;
    }
    if (sk.draw?.note && sk.draw.pts) {                    // clicking out points
      const p = notePoint(ev, sk.draw); if (!p) return true;
      const d = sk.draw;
      if (d.type === 'region' && d.pts.length >= 3) { const a = noteDisp(d, d.pts[0]), q = a && scr(a, a[2]); if (q && Math.hypot(q[0] - ev.sx, q[1] - ev.sy) < 10) { finishNote(d.pts.slice()); return true; } }
      d.pts.push(p); draw(); return true;
    }
    const sfc = noteSurface(ev); if (!sfc) return true;
    if (t === 'label') { sk.draw = { note: true, type: 'label', ...sfc }; finishNote([sfc.p]); return true; }
    sk.draw = { note: true, type: t, ...sfc, a: sfc.p, b: sfc.p, cp: [ev.sx, ev.sy], pending: true };
    card();
    return true;
  }
  function noteMove(ev) {
    const d = sk.draw;
    if (!d && !sk.drag && sk.tool !== 'select') { const had = !!sk.snap; if (!pickFace(ev)) groundSnap(ev, null, { kind: 'note' }); else sk.snap = null; if (had || sk.snap) draw(); return; }
    if (d?.note) {
      const p = notePoint(ev, d); if (!p) return;
      if (d.pending && Math.hypot(ev.sx - d.cp[0], ev.sy - d.cp[1]) > 6) { d.pending = false; d.rect = true; }
      if (d.rect) d.b = p; else if (d.pts) d.hover = p;
      draw(); return;
    }
    const g = sk.drag; if (!g?.note) return;
    const o = sk.model.notes.find(n => n.id === g.id); if (!o) return;
    const cur = notePoint(ev, g.sfc); if (!cur) return;
    if (!g.pushed) { before(); g.pushed = true; }
    const dl = cur.map((v, i) => v - g.start[i]), P = JSON.parse(g.orig);
    o.pts = P.map((p, i) => (g.vi == null || g.vi === i ? p.map((v, j) => v + (dl[j] || 0)) : p));
    g.moved = true; dragged();
  }
  function noteUp(ev) {
    if (sk.clickEmpty) sk.clickEmpty = null;
    const d = sk.draw;
    if (d?.note) {
      if (d.rect) { finishNote(d.type === 'region' ? noteRect(d) : [d.a, d.b]); return; }
      if (d.pending) { sk.draw = { ...d, pending: false, pts: [d.a] }; draw(); }
      return;
    }
    if (sk.drag?.note) { const moved = sk.drag.moved; sk.drag = null; if (moved) changed(true); else card(); }
    void ev;
  }
  function finishNoteOutline() {
    const d = sk.draw; if (!d?.note || !d.pts) return;
    const P = d.pts.slice();
    while (P.length > 2 && P.at(-1).every((v, i) => Math.abs(v - P.at(-2)[i]) < 1e-6)) P.pop();
    finishNote(P);
  }
  /** Annotations as 3D meshes. */
  function notes3d() {
    if (sk.set !== 'diagram' || !sk.active) return [];
    return sk.model.notes.filter(n => n.type !== 'label').map(n => {
      const G = nGeom(n);
      return { tris: G.tris.flat(), edges: n.stand ? G.edges.flat(2) : [], color: noteColor(n), opacity: n.type === 'region' ? (n.op ?? 0.55) : 1, edgeColor: '#1f2937' };
    });
  }

  // ---------------------------------------------------------------- pointer (shared by the map and the 3D view)
  /** Pointer down; true when the sketch took it (so the map / 3D camera shouldn't). */
  function down(ev) {
    if (!sk.active || !sk.site) return false;
    sk.lastMove = null; sk.typed = sk.draw ? sk.typed : '';
    if (sk.set === 'diagram') return noteDown(ev);
    const t = sk.tool;
    if (!dpop.hidden) commitDim();
    if (t === 'select' && !ev.ctrl && !ev.alt && !ev.shift) { const ed = dimOver(ev); if (ed) { openDim(ed); return true; } }
    if (t === 'dim') { dimDown(ev); return true; }
    // Face tools.
    if (t === 'push' || t === 'slope' || (t === 'select' && ev.ctrl)) {
      const el = t === 'select' ? pickElement(ev) : (() => { const f = pickFace(ev); return f && { ...f, t: 'f' }; })();
      if (!el) return t !== 'select';
      const m = massById(el.id);
      before();
      const p0 = el.t === 'f' ? el.p : el.t === 'v' ? m.v[el.i].slice() : SO.add(m.v[el.a], SO.mul(SO.sub(m.v[el.b], m.v[el.a]), 0.5));
      startOp(t === 'select' ? 'move' : t, m, { fi: el.fi, el, p0, makeNew: t === 'push' && ev.ctrl, d: 0 }, ev);
      sk.sel = { kind: 'mass', id: m.id };
      return true;
    }
    // The selected free-form block: its corners and edges drag without Ctrl.
    if (t === 'select' && !ev.alt && sk.sel?.kind === 'mass') {
      const m = massById(sk.sel.id);
      if (m && !m.prm) {
        const el = pickElement(ev, m.id);
        if (el && el.t !== 'f') { before(); const p0 = el.t === 'v' ? m.v[el.i].slice() : SO.add(m.v[el.a], SO.mul(SO.sub(m.v[el.b], m.v[el.a]), 0.5)); startOp('move', m, { el, p0, d: 0 }, ev); return true; }
      }
    }
    if (t === 'point') { addPoint(ev); return true; }
    if (t === 'radius') { applyRadius(ev); return true; }
    if (t === 'home') { const xy = groundSnap(ev, null); if (xy) { sk.draw = { homeDraw: true, a: xy, b: xy, cp: [ev.sx, ev.sy] }; draw(); } return true; }
    if (t === 'bound' && sk.parcelPick && !sk.draw) {         // the parcel under the click becomes the property line
      const xy = ev.xy; if (!xy) return true;
      const R = (ctx.parcelRings?.() || []).filter(r => r.length > 2 && inPoly(r, ...xy)).sort((a, b) => area(a) - area(b))[0];
      if (!R) { flash('No parcel there'); return true; }
      sk.parcelPick = false; bar.querySelector('[data-act="parcelPick"]')?.classList.remove('on');
      before(); const o = { id: uid(), pts: R.map(p => [p[0], p[1]]) }; if (sk.lastSb > 0) o.sb = sk.lastSb;
      sk.model.bounds.push(o); sk.sel = { kind: 'bound', id: o.id }; changed(); setTool('select');
      return true;
    }
    if (t === 'util' && sk.utilPt) { const xy = groundSnap(ev, null); if (!xy) return true; before(); const o = { id: uid(), st: sk.utilPt, pts: [xy] }; (sk.model.upts ||= []).push(o); changed(); return true; }
    if (t === 'view') { const xy = groundSnap(ev, null); if (!xy) return true; sk.draw = { viewDraw: true, c: xy, e: null, cp: [ev.sx, ev.sy] }; draw(); return true; }
    if (t === 'tree' && !ev.alt && streetTreeToggle(ev)) return true;
    if (t === 'tree') { const xy = groundSnap(ev, null); if (!xy) return true; sk.draw = { treeDraw: true, c: xy, r: sk.treeD / 2 * perFt(), cp: [ev.sx, ev.sy] }; draw(); return true; }
    if (t === 'pen') {
      if (sk.draw?.face) {                       // clicking out a line on a face
        const s = penFacePoint(ev); if (!s) return true;
        const d = sk.draw, first = d.pts[0];
        if (!first.t && d.pts.length >= 3) { const q0 = P3(massById(d.id), first.p), q = [ev.sx, ev.sy]; if (q0 && Math.hypot(q0[0] - q[0], q0[1] - q[1]) < 10) { penFinish('loop'); return true; } }
        d.pts.push(s);
        if (first.t && s.t && first.outer && s.outer && d.pts.length >= 2) penFinish('split');
        else draw();
        return true;
      }
      if (!sk.draw) {
        const f = pickFace(ev);
        if (f) {
          const m = massById(f.id), s = snapOnFace(m, f.fi, f.p);
          sk.draw = { face: true, id: f.id, fi: f.fi, pts: [s], b: s, cp: [ev.sx, ev.sy], pending: true };
          sk.hov = null; card(); draw();
          return true;
        }
      }
    }
    if (t !== 'select') {
      const kind = t === 'pen' ? 'sheet' : t;
      if (sk.draw?.pts && !sk.draw.face) {      // outline in progress
        const q = scr(sk.draw.pts[0], sk.v3 ? zGround(sk.draw.pts[0]) + 0.3 : undefined);
        if (!isLine(sk.draw.kind) && sk.draw.pts.length >= 3 && q && Math.hypot(q[0] - ev.sx, q[1] - ev.sy) < 10) { finishDraw(sk.draw.pts); return true; }
        let xy = groundSnap(ev, sk.draw.pts.at(-1), { own: sk.draw.pts }); if (!xy) return true;
        if (sk.draw.pts.length === 1) xy = perpSnap(sk.draw, xy, ev);
        sk.draw.pts.push(xy);
        draw(); return true;
      }
      const xy = groundSnap(ev, null); if (!xy) return true;
      sk.draw = { kind, shape: t === 'mass' ? sk.shape : 'box', a: xy, b: xy, cp: [ev.sx, ev.sy], rect: false, pending: true, frame: isLine(kind) ? 0 : frameNear(xy), perpN: null };
      if (kind === 'drive' && !ev.alt) { const we = walkEdgeNormal(xy); if (we) { sk.draw.perpN = we.n; sk.draw.a = sk.draw.b = we.p; } }
      card();
      return true;
    }
    // Accessible spaces: drag them along the rows (the lot re-lays itself around them).
    if (!ev.alt && !ev.shift && ev.xy) for (const l of sk.model.lots) {
      if (!lotLayout(l).stalls.some(st => (st.acc || st.aisle) && inPoly(st.pts, ...ev.xy))) continue;
      before(); sk.drag = { kind: 'lot', id: l.id, accLot: true, pushed: true, sx: ev.sx, sy: ev.sy };
      sk.sel = { kind: 'lot', id: l.id }; draw(); panel(); card(); return true;
    }
    const h = hit(ev);
    if (!h) {
      if (ev.shift && !sk.v3 && t === 'select') { sk.box = { a: [ev.sx, ev.sy], b: [ev.sx, ev.sy] }; draw(); return true; }    // Shift+drag on open ground: a box takes in a group
      sk.clickEmpty = [ev.sx, ev.sy]; return false;
    }
    const plain = m => m && !m.home && !m.shared;
    const gt = sk.gTouch && !sk.v3 && t === 'select' && !ev.shift;     // Group toggle on (touch): a tap adds / takes out, a drag of a member moves the group
    if (gt && !h.h && groupable(h.kind, list(h.kind).find(o => o.id === h.id)) && !(!grouped().length && sk.sel?.kind === h.kind && sk.sel.id === h.id)) {
      if (inGroup(h.kind, h.id) && grouped().length > 1) { gStart(ev, ev.alt); sk.gdrag.tap = { kind: h.kind, id: h.id }; return true; }
      gToggle(h.kind, h.id); return true;
    }
    if (grouped().length > 1 && !ev.shift && inGroup(h.kind, h.id)) { gStart(ev, ev.alt); return true; }   // drag one of a group: all of it moves (Alt: a copy)
    // Shift+click a second block: the two can be joined, intersected or cut (see the card).
    if (ev.shift && !h.h && h.kind === 'mass' && sk.sel?.kind === 'mass' && h.id !== sk.sel.id && !grouped().length && plain(massById(h.id)) && plain(findSel())) {
      sk.sel2 = sk.sel2?.id === h.id ? null : { id: h.id };
      cardEl.dataset.sig = ''; draw(); card(); return true;
    }
    if (ev.shift && !h.h && groupable(h.kind, list(h.kind).find(o => o.id === h.id))) { gToggle(h.kind, h.id); return true; }   // Shift+click: in or out of the group
    if (!ev.shift) sk.sel2 = null;
    if (grouped().length) sk.multi = [];
    const src = list(h.kind).find(o => o.id === h.id);
    if (ev.alt && h.h?.t === 'v') {                         // Alt+click a corner: remove it
      const P = edgePts(h.kind, src);
      if (P.length > (closed(h.kind) ? 3 : 2)) { before(); P.splice(h.h.i, 1); if (src.rad) src.rad = Object.fromEntries(Object.entries(src.rad).filter(([k]) => +k !== h.h.i).map(([k, r]) => [+k > h.h.i ? +k - 1 : +k, r])); if (P === src.ctl) { if (src.bendRs) src.bendRs = Object.fromEntries(Object.entries(src.bendRs).filter(([k]) => +k !== h.h.i).map(([k, r]) => [+k > h.h.i ? +k - 1 : +k, r])); regenBends(src); } if (src.prm) regen(src); changed(); }
      return true;
    }
    if (h.kind === 'dim') { sk.sel = { kind: 'dim', id: h.id }; sk.drag = { kind: 'dim', id: h.id, dimOff: true, sx: ev.sx, sy: ev.sy }; draw(); panel(); card(); return true; }
    if (h.kind === 'revit') { sk.sel = { kind: 'revit', id: h.id }; draw(); panel(); card(); return true; }   // placed by Revit: select only
    let target = h, obj = src;
    const pushed = ev.alt && !h.h;
    if (pushed) {                                          // Alt+drag: duplicate and move the copy
      before();
      obj = JSON.parse(JSON.stringify(src)); obj.id = uid(); freeCopy(obj);
      list(h.kind).push(obj);
      target = { ...h, id: obj.id };
    }
    const start = ev.at(h.z) || ev.xy; if (!start) return true;
    // Moving a lot takes its islands and drive aisles along.
    // A block takes the diagram annotations drawn on it.
    const carry = h.kind === 'lot' && (!h.h || h.h.t === 'r') ? [...sk.model.islands, ...sk.model.drives].filter(q => inPoly(src.pts, ...centroid(q.pts))).map(q => ({ q, orig: JSON.parse(JSON.stringify(q.pts)) }))
      : h.kind === 'mass' && !pushed && (!h.h || h.h.t === 'r' || h.h.t === 's') ? sk.model.notes.filter(n => n.mid === src.id).map(q => ({ q, orig: JSON.parse(JSON.stringify(q.pts)), n: q.n?.slice() })) : [];
    sk.drag = { kind: target.kind, id: target.id, h: h.h, z: h.z, start, orig: JSON.stringify(obj), angle0: obj.angle, carry, pushed, sx: ev.sx, sy: ev.sy };
    if (target.kind === 'mass') sk.baseLock = null;
    sk.sel = { kind: target.kind, id: target.id };
    draw(); panel(); card();
    return true;
  }
  // ---------------------------------------------------------------- group (Shift+click items, or Shift+drag a box, with Select)
  // Several items move, turn, copy, retype, phase or delete together. Homes in a road's rows follow their road, so they join a group only with it.
  const GROUP_KINDS = ['mass', 'tree', 'view', 'plant', 'lot', 'island', 'walk', 'drive', 'util', 'upt'];
  const gObj = s => list(s.kind)?.find(o => o.id === s.id);
  const grouped = () => (sk.multi || []).filter(s => gObj(s));
  const inGroup = (kind, id) => (sk.multi || []).some(s => s.kind === kind && s.id === id);
  const groupable = (kind, o) => GROUP_KINDS.includes(kind) && !!o && !(kind === 'mass' && o.rd && sk.model.drives.some(d => d.id === o.rd));
  const gPts = (kind, o) => (kind === 'mass' ? (o.prm?.pts || o.v.map(p => [p[0], p[1]])) : o.pts || []);
  const G_KEYS = ['pts', 'v', 'f', 'prm', 'angle', 'ctl', 'ctlSig', 'bendEff'];
  function gSet(M) {
    sk.sel2 = null;
    if (M.length === 1) { sk.multi = []; sk.sel = { kind: M[0].kind, id: M[0].id }; } else { sk.multi = M; if (M.length) sk.sel = null; }
    sk.cardFor = null; cardEl.dataset.sig = ''; draw(); panel(); card();
  }
  function gToggle(kind, id) {
    const M = grouped();
    if (!M.length && sk.sel && groupable(sk.sel.kind, findSel()) && !(sk.sel.kind === kind && sk.sel.id === id)) M.push({ kind: sk.sel.kind, id: sk.sel.id });
    const i = M.findIndex(s => s.kind === kind && s.id === id);
    if (i >= 0) M.splice(i, 1); else M.push({ kind, id });
    gSet(M);
  }
  /** Everything with its centre inside the screen box joins the group. */
  function gBox(b) {
    const x0 = Math.min(b.a[0], b.b[0]), x1 = Math.max(b.a[0], b.b[0]), y0 = Math.min(b.a[1], b.b[1]), y1 = Math.max(b.a[1], b.b[1]);
    const M = grouped(); if (!M.length && sk.sel && groupable(sk.sel.kind, findSel())) M.push({ kind: sk.sel.kind, id: sk.sel.id });
    for (const kind of GROUP_KINDS) for (const o of list(kind) || []) {
      if (!groupable(kind, o) || M.some(s => s.kind === kind && s.id === o.id)) continue;
      const P = gPts(kind, o); if (!P.length) continue;
      const q = scr(centroid(P)); if (q && q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1) M.push({ kind, id: o.id });
    }
    gSet(M);
  }
  function gCentre() { const P = []; for (const s of grouped()) P.push(...gPts(s.kind, gObj(s))); const B = bbox(P); return [(B[0] + B[2]) / 2, (B[1] + B[3]) / 2]; }
  /** Apply fn to every point of the group (and the diagram notes drawn on its blocks). */
  function gMap(fn, a) {
    const ids = new Set();
    for (const s of grouped()) { const o = gObj(s); mapObj(o, fn); if (s.kind === 'lot' && a && o.angle != null) o.angle += a; if (s.kind === 'mass') ids.add(o.id); }
    for (const n of sk.model.notes) if (ids.has(n.mid) && n.pts) n.pts = n.pts.map(fn);
  }
  const gTurn = (c, a) => { const cs = Math.cos(a), sn = Math.sin(a); return ([x, y]) => [c[0] + (x - c[0]) * cs - (y - c[1]) * sn, c[1] + (x - c[0]) * sn + (y - c[1]) * cs]; };
  function gDup() {
    const M = [];
    for (const s of grouped()) { const o = JSON.parse(JSON.stringify(gObj(s))); o.id = uid(); freeCopy(o); list(s.kind).push(o); M.push({ kind: s.kind, id: o.id }); }
    sk.multi = M;
  }
  function gStart(ev, copy) {
    const start = ev.xy || ev.at(0); if (!start) return;
    before(); if (copy) gDup();
    sk.gdrag = { start, sx: ev.sx, sy: ev.sy, copy, orig: grouped().map(s => ({ s, o: JSON.stringify(gObj(s)) })), notes: sk.model.notes.map(n => n.pts && JSON.stringify(n.pts)) };
    draw();
  }
  function gRestore(g) {
    for (const { s, o: j } of g.orig) { const o = gObj(s), O = JSON.parse(j); if (o) for (const k of G_KEYS) if (k in O) o[k] = O[k]; }
    sk.model.notes.forEach((n, i) => { if (g.notes[i]) n.pts = JSON.parse(g.notes[i]); });
  }
  function gDragMove(ev) {
    const g = sk.gdrag;
    if (!g.moved && Math.hypot(ev.sx - g.sx, ev.sy - g.sy) < 3) return;
    const cur = ev.xy || ev.at(0); if (!cur) return;
    let dx = cur[0] - g.start[0], dy = cur[1] - g.start[1];
    if (ev.shift) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
    g.moved = true; g.d = [dx, dy]; g.at = [ev.sx, ev.sy];
    gRestore(g); gMap(([x, y]) => [x + dx, y + dy]);
    dragged();
  }
  function gUp() {
    const g = sk.gdrag; sk.gdrag = null;
    if (g.moved) sk.lastMove = { group: true, orig: g.orig, notes: g.notes, d: g.d, at: g.at };
    if (g.moved || g.copy) { cardEl.dataset.sig = ''; changed(true); } else { unBefore(); if (g.tap) gToggle(g.tap.kind, g.tap.id); else card(); }
  }
  /** Typed move: "30<90" or "30,90" (length, angle as when drawing: 0° east, counter-clockwise), or a length alone (east). */
  function gMoveTyped(raw) {
    const [lenS, angS] = String(raw).split(/[<,]/), L = parseLen(lenS);
    if (!L) return false;
    const a = angS != null && angS.trim() !== '' && Number.isFinite(Number(angS)) ? Number(angS) * Math.PI / 180 : 0, dx = Math.cos(a) * L, dy = Math.sin(a) * L;
    before(); gMap(([x, y]) => [x + dx, y + dy]); changed(true); return true;
  }
  /** The move just made, redone at a typed length ("30", or "30<90" to set the direction too). */
  function typedMove() {
    const lm = sk.lastMove, raw = (sk.typed || '').trim(); sk.typed = '';
    if (!lm || !raw) return;
    const [lenS, angS] = raw.split(/[<,]/), L = parseLen(lenS), n = Math.hypot(lm.d[0], lm.d[1]);
    if (!L) { flash('Type a length, e.g. 30 or 30<90'); return; }
    const a = angS != null && angS.trim() !== '' && Number.isFinite(Number(angS)) ? Number(angS) * Math.PI / 180 : null;
    if (a == null && !n) return;
    const ux = a == null ? lm.d[0] / n : Math.cos(a), uy = a == null ? lm.d[1] / n : Math.sin(a), dx = ux * L, dy = uy * L, f = ([x, y]) => [x + dx, y + dy];
    if (lm.group) { gRestore(lm); gMap(f); }
    else { const o = list(lm.one.kind).find(q => q.id === lm.one.id), O = JSON.parse(lm.orig); if (!o) return; for (const k of G_KEYS) if (k in O) o[k] = O[k]; mapObj(o, f); }
    lm.d = [dx, dy]; cardEl.dataset.sig = ''; changed(true);
  }
  /** n copies of the group, each one more spacing along (typed "120<0": length, angle); the group then holds the original and every copy. */
  function gArray(n, raw) {
    const [lenS, angS] = String(raw || '').split(/[<,]/), L = parseLen(lenS);
    if (!L || !(n >= 1)) { flash('Type a spacing, e.g. 120<0'); return; }
    const a = angS != null && angS.trim() !== '' && Number.isFinite(Number(angS)) ? Number(angS) * Math.PI / 180 : 0, src = grouped(), all = src.slice();
    before();
    for (let k = 1; k <= Math.min(50, n); k++) {
      sk.multi = src; gDup(); const dx = Math.cos(a) * L * k, dy = Math.sin(a) * L * k; gMap(([x, y]) => [x + dx, y + dy]); all.push(...sk.multi);
    }
    sk.multi = all; cardEl.dataset.sig = ''; changed(true);
  }
  function gRotate(deg) { if (!Number.isFinite(deg) || !deg) return; const a = deg * Math.PI / 180; before(); gMap(gTurn(gCentre(), a), a); changed(true); }
  function gDelete() {
    const M = grouped(); if (!M.length) return;
    before();
    const roads = new Set(M.filter(s => s.kind === 'drive').map(s => s.id));
    if (roads.size) sk.model.masses = sk.model.masses.filter(m => !roads.has(m.rd));        // a road's rows go with it
    for (const s of M) { sk.model[LISTS[s.kind]] = list(s.kind).filter(o => o.id !== s.id); if (s.kind === 'mass') sk.model.notes = sk.model.notes.filter(n => n.mid !== s.id); }
    sk.multi = []; sk.sel = null; changed();
  }
  const KIND_NAMES = { mass: ['building', 'buildings'], tree: ['tree', 'trees'], view: ['view', 'views'], plant: ['area', 'areas'], lot: ['lot', 'lots'], island: ['island', 'islands'], walk: ['path', 'paths'], drive: ['road', 'roads'], util: ['line', 'lines'], upt: ['structure', 'structures'] };
  function groupHtml() {
    const M = grouped(), n = {}, homes = M.map(gObj).filter(o => o?.home);
    for (const s of M) { const o = gObj(s), k = s.kind === 'mass' ? (o.home ? 'home' : o.shared ? 'shared' : 'mass') : s.kind; n[k] = (n[k] || 0) + 1; }
    const nm = { home: ['home', 'homes'], shared: ['shared bldg', 'shared bldgs'], ...KIND_NAMES };
    const what = Object.entries(n).map(([k, c]) => `${c} ${nm[k][c === 1 ? 0 : 1]}`).join(' · ');
    const np = Math.max(...phases(), 1) + 1, ph0 = M.length ? phaseOf(gObj(M[0])) : 1, same = M.every(s => phaseOf(gObj(s)) === ph0);
    // What the group adds up to: floor area of its buildings and, where he has entered costs, their total (his costs only; contingency at his %).
    const items = []; let gfa = 0;
    for (const s of M) { const o = gObj(s), r = measure(s.kind, o); if (r) items.push({ cat: r.cat, o, m: r.m, ph: phaseOf(o) }); if (s.kind === 'mass') { gfa += massGfa(o); if (o.home && homeTypeOf(o.home)?.sys?.length) items.push({ cat: `sys:${o.home}`, o: {}, m: {}, ph: phaseOf(o) }); } }
    for (const s of M) if (s.kind === 'drive') for (const m of sk.model.masses) if (m.rd === s.id) { const r = measure('mass', m); if (r) items.push({ cat: r.cat, o: m, m: r.m, ph: phaseOf(m) }); gfa += massGfa(m); }
    setSystems(homeTypes());
    const B = budget(takeoff(items), sk.model.costs || {}, sk.model.contingency), sum = [gfa ? `${fmtArea(gfa)} floor` : '', B.priced ? `$${Math.round(B.total).toLocaleString()}${B.unpriced ? ` · ${B.unpriced} unpriced` : ''}` : ''].filter(Boolean).join(' · ');
    return `<div class="skc-row" data-tip="group"><b>${M.length} selected</b><span class="skc-read">${what}</span><span style="flex:1"></span><button type="button" data-g="dup" data-tip="group-copy">Copy</button><button type="button" data-g="del" title="Delete all (Del)">🗑</button></div>
      ${sum ? `<div class="skc-row"><span class="skc-read" data-o="gsum" data-tip="group-sum">${sum}</span></div>` : ''}
      <div class="skc-row"><span>Move</span><input type="text" data-g="mv" placeholder="20<90" style="width:64px" data-tip="group-move"><span>Turn</span><button type="button" data-g="rot" data-a="15" title="15° counter-clockwise">↺</button><input type="text" data-g="ra" placeholder="°" style="width:40px" data-tip="group-turn"><button type="button" data-g="rot" data-a="-15" title="15° clockwise">↻</button></div>
      ${homes.length ? `<div class="skc-row skc-home"><span>Homes</span>${homeTypes().map(t => `<button type="button" class="hm-t${homes.every(h => h.home === t.id) ? ' on' : ''}" data-g="ht" data-ht="${t.id}" title="${escapeHtml(t.name || t.id)} · ${t.w} × ${t.d} ft">${t.id}</button>`).join('')}</div>` : ''}
      ${more('garr', `<div class="skc-row" data-tip="group-array"><span>Copies</span><input type="number" data-g="cn" min="1" max="50" value="${sk.gArrN || 1}" style="width:44px"><span>@</span><input type="text" data-g="cd" placeholder="120<0" value="${escapeHtml(sk.gArrD || '')}" style="width:64px"><button type="button" data-g="arr">+</button></div>`)}
      <div class="skc-row"><span>Phase</span><span class="skc-ph" data-tip="phase">${Array.from({ length: np }, (_, i) => `<button type="button" data-g="ph" data-ph="${i + 1}" class="${same && ph0 === i + 1 ? 'on' : ''}">${i + 1}</button>`).join('')}</span></div>`;
  }
  function groupCard() {
    const M = grouped();
    if (M.length < 2 || !sk.active || !sk.site || sk.draw || sk.op || sk.gdrag || sk.tool !== 'select' || (sk.v3 && !sk.v3.visible)) return false;
    const sig = `group:${M.map(s => s.id).join(',')}:${JSON.stringify(M.map(s => { const o = gObj(s); return [o.home, o.ph, o.comp, o.qtyOv]; }))}:${phases().length}:${JSON.stringify(sk.model.costs || {}).length}:${sk.model.contingency}:${sk.ver}`;
    if (cardEl.dataset.sig !== sig && !cardEl.contains(document.activeElement)) { cardEl.dataset.sig = sig; cardEl.innerHTML = groupHtml(); }
    cardEl.hidden = false;
    const L0 = bar.hidden ? 78 : Math.round(bar.offsetLeft + bar.offsetWidth + 8);
    cardEl.style.left = `${L0}px`; cardEl.style.right = 'auto'; cardEl.style.top = 'auto'; cardEl.style.bottom = `${(document.getElementById('mstrip')?.offsetHeight || 46) + 24}px`;
    return true;
  }
  cardEl.addEventListener('click', e => {
    const b = e.target.closest('button[data-g]'); if (!b || grouped().length < 2) return;
    e.stopImmediatePropagation(); b.blur();
    const k = b.dataset.g;
    if (k === 'del') gDelete();
    else if (k === 'rot') gRotate(Number(b.dataset.a));
    else if (k === 'dup') { before(); gDup(); const d = 20 * perFt(); gMap(([x, y]) => [x + d, y - d]); cardEl.dataset.sig = ''; changed(true); }
    else if (k === 'ht') { before(); for (const s of grouped()) { const o = gObj(s); if (o.home) retypeHome(o, b.dataset.ht); } cardEl.dataset.sig = ''; changed(); }
    else if (k === 'arr') { const n = Number(cardEl.querySelector('[data-g="cn"]')?.value) || 1, d = cardEl.querySelector('[data-g="cd"]')?.value || ''; sk.gArrN = n; sk.gArrD = d; gArray(n, d); }
    else if (k === 'ph') { before(); const p = Number(b.dataset.ph); for (const s of grouped()) gObj(s).ph = p; sk.lastPh = p; cardEl.dataset.sig = ''; changed(); }
  }, true);
  cardEl.addEventListener('keydown', e => {
    const k = e.target.dataset?.g; if (!k || e.key !== 'Enter') return;
    e.stopPropagation(); e.preventDefault();
    if (k === 'cd' || k === 'cn') { cardEl.querySelector('[data-g="arr"]')?.click(); return; }
    const v = e.target.value; e.target.value = '';
    if (k === 'mv') { if (!gMoveTyped(v)) flash('Type a length and angle, e.g. 20<90'); }
    if (k === 'ra') gRotate(Number(v));
    e.target.blur();
  }, true);
  function drawGroup(g) {
    const M = grouped(); if (!M.length) { if (sk.box) drawBox(g); return; }
    g.save(); g.strokeStyle = ORANGE; g.lineWidth = 2.5; g.setLineDash([6, 4]);
    const all = [];
    for (const s of M) {
      const o = gObj(s), P = gPts(s.kind, o); all.push(...P);
      if (s.kind === 'tree' || s.kind === 'upt') { const q = scr(P[0]); if (!q) continue; const r = Math.max(6, (s.kind === 'tree' ? (o.d || 20) / 2 * perFt() : 0) * (sk.v3 ? 1 : ctx.affine(sk.site).scale)); g.beginPath(); g.arc(q[0], q[1], r + 3, 0, Math.PI * 2); g.stroke(); continue; }
      if (sPath(g, P, s.kind === 'mass' ? handleZ('mass', o) : undefined, closed(s.kind) || s.kind === 'mass')) g.stroke();
    }
    if (!sk.v3 && all.length) {     // the group's extent, faint
      const B = bbox(all), a = scr([B[0], B[1]]), c = scr([B[2], B[3]]);
      if (a && c) { g.setLineDash([2, 4]); g.lineWidth = 1; g.strokeStyle = 'rgba(232,145,63,.7)'; g.strokeRect(Math.min(a[0], c[0]) - 8, Math.min(a[1], c[1]) - 8, Math.abs(c[0] - a[0]) + 16, Math.abs(c[1] - a[1]) + 16); }
    }
    g.restore();
    if (sk.gdrag?.d) { const d = sk.gdrag.d, q = scr(sk.gdrag.start); if (q) label(g, [q[0], q[1] - 18], `${fmtLen(Math.hypot(d[0], d[1]))} < ${Math.round(((Math.atan2(d[1], d[0]) * 180 / Math.PI) + 360) % 360)}°`); }
    if (sk.box) drawBox(g);
  }
  function drawBox(g) {
    const b = sk.box; g.save(); g.fillStyle = 'rgba(232,145,63,.08)'; g.strokeStyle = ORANGE; g.lineWidth = 1; g.setLineDash([4, 3]);
    g.fillRect(Math.min(b.a[0], b.b[0]), Math.min(b.a[1], b.b[1]), Math.abs(b.b[0] - b.a[0]), Math.abs(b.b[1] - b.a[1]));
    g.strokeRect(Math.min(b.a[0], b.b[0]), Math.min(b.a[1], b.b[1]), Math.abs(b.b[0] - b.a[0]), Math.abs(b.b[1] - b.a[1])); g.restore();
  }
  /** The selection's edge dimension under the cursor — unless a small item (a home or other building, tree, structure, view spot)
   *  other than the selection is under it too: then the click is for that item. Tab still opens the dimensions. */
  function dimOver(ev) {
    const ed = edgeDimAt(ev); if (!ed) return null;
    const h = hit(ev);
    return h && !h.h && ['mass', 'tree', 'upt', 'view'].includes(h.kind) && !(h.kind === sk.sel?.kind && h.id === sk.sel?.id) ? null : ed;
  }
  /** Apply fn to every XY of an object (outline, solid vertices, preset outline). */
  function mapObj(o, fn) {
    const wasRound = o.ctl && rounded(o);
    if (o.pts) o.pts = o.pts.map(fn);
    if (wasRound) { o.ctl = o.ctl.map(fn); o.ctlSig = ptsSig(o.pts); }     // a rounded road keeps its bends when moved
    if (o.v) SO.mapXY(o, fn);
    if (o.prm) o.prm.pts = o.prm.pts.map(fn);
  }
  function move(ev) {
    if (!sk.active || !sk.site) return;
    if (sk.set === 'diagram') { noteMove(ev); return; }
    if (sk.op) { sk.op.moved = sk.op.moved || Math.hypot(ev.sx - sk.op.sx, ev.sy - sk.op.sy) > 3; if (sk.op.moved) moveOp(ev); return; }
    if (sk.box) { sk.box.b = [ev.sx, ev.sy]; draw(); return; }
    if (sk.gdrag) { gDragMove(ev); return; }
    const d = sk.draw;
    if (sk.tool === 'dim' && !sk.drag) { dimMove(ev); return; }
    if (d?.homeDraw) {
      if (!d.row && Math.hypot(ev.sx - d.cp[0], ev.sy - d.cp[1]) > 8) d.row = true;
      if (d.row) {
        const b = groundSnap(ev, d.a) || ev.xy;
        if (b) { d.b = b; sk.homeRot = ((Math.atan2(b[1] - d.a[1], b[0] - d.a[0]) * 180 / Math.PI) + 360) % 360; }
      }
      draw(); return;
    }
    if (d?.viewDraw) { if (ev.xy) d.e = ev.xy; draw(); return; }
    if (d?.treeDraw) {
      if (!d.sized && Math.hypot(ev.sx - d.cp[0], ev.sy - d.cp[1]) > 6) d.sized = true;
      if (d.sized && ev.xy) d.r = Math.max(1.5 * perFt(), Math.hypot(ev.xy[0] - d.c[0], ev.xy[1] - d.c[1]));
      draw(); return;
    }
    if (d?.face) {
      const s = penFacePoint(ev); if (!s) return;
      if (d.pending && Math.hypot(ev.sx - d.cp[0], ev.sy - d.cp[1]) > 6) { d.pending = false; d.rect = true; }
      if (d.rect) d.b = s; else if (!d.pending) d.hover = s;
      draw(); return;
    }
    if (d && d.pending !== undefined && !d.pts) {
      if (d.pending && Math.hypot(ev.sx - d.cp[0], ev.sy - d.cp[1]) > 6) { d.pending = false; d.rect = true; }
      if (d.rect) {
        // A drive aisle is a line (pull / Shift lock from its start); shapes snap their far corner, Shift = square.
        let b = isLine(d.kind) ? groundSnap(ev, d.a, { own: [d.a] }) : groundSnap({ ...ev, shift: false }, null);
        if (!b) return;
        b = perpSnap(d, b, ev);
        d.b = b; d.square = ev.shift && !isLine(d.kind); draw();
      }
      return;
    }
    if (d?.pts) { let xy = groundSnap(ev, d.pts.at(-1), { own: d.pts }); if (xy) { if (d.pts.length === 1) xy = perpSnap(d, xy, ev); d.hover = xy; draw(); } return; }
    if (!sk.drag && sk.tool === 'radius') {
      const T = radiusTarget(ev), k = T ? JSON.stringify([T.type, T.id, T.di, T.i, T.key, Math.round(T.q[0]), Math.round(T.q[1])]) : '';
      if (k !== (sk.hovRKey || '')) { sk.hovR = T; sk.hovRKey = k; draw(); }
      return;
    }
    if (!sk.drag) {                                   // hover feedback
      const hd = sk.tool === 'select' ? dimOver(ev)?.i ?? null : null;
      if (hd !== (sk.hovD ?? null)) { sk.hovD = hd; host().style.cursor = hd == null ? '' : 'text'; draw(); }
      // hover feedback for the face tools / Ctrl-move / the selection's edges
      const so = sk.tool === 'select' && !ev.ctrl ? findSel() : null;
      if (sk.tool === 'point' || (so && sk.sel.kind !== 'note' && editable(sk.sel.kind, so))) {
        const e = sk.tool === 'point' ? pointTarget(ev) : (() => { const x = edgeHit(sk.sel.kind, so, ev); return x && { kind: sk.sel.kind, id: so.id, i: x.i, t: x.t }; })();
        const k2 = e ? JSON.stringify([e.kind, e.id, e.i, e.a, e.b, sk.tool === 'point' ? Math.round(e.t * 50) : 0]) : '';
        if (k2 !== (sk.hovEKey || '')) { sk.hovE = e; sk.hovEKey = k2; draw(); }
        if (sk.tool === 'point') return;
      } else if (sk.hovE) { sk.hovE = null; sk.hovEKey = ''; draw(); }
      const freeSel = sk.tool === 'select' && !ev.ctrl && sk.sel?.kind === 'mass' && !massById(sk.sel.id)?.prm;
      const want = sk.tool === 'push' || sk.tool === 'slope' || sk.tool === 'pen' || (sk.tool === 'select' && ev.ctrl) || freeSel;
      let h = want ? (sk.tool === 'select' ? pickElement(ev, freeSel ? sk.sel.id : null) : (() => { const f = pickFace(ev); return f && { id: f.id, t: 'f', fi: f.fi }; })()) : null;
      if (freeSel && h?.t === 'f') h = null;
      const key = h ? JSON.stringify([h.id, h.t, h.fi, h.i, h.a, h.b]) : '';
      // Before the first click, show what the start point would snap to.
      const pre = ['mass', 'lot', 'island', 'drive', 'walk', 'plant', 'tree', 'util', 'bound'].includes(sk.tool) || (sk.tool === 'pen' && !h);
      const had = !!sk.snap;
      if (pre) groundSnap(ev, null); else sk.snap = null;
      if (sk.tool === 'home') { sk.homeAt = groundSnap(ev, null); if (sk.homeAlong && sk.homeAt && !sk.draw) { const r = contourRot(sk.homeAt); if (r != null && Math.round(r) !== sk.homeRot) { sk.homeRot = Math.round(r); const ri = bar.querySelector('[data-fly="homeRot"]'); if (ri) ri.value = String(sk.homeRot); } } draw(); }
      if (key !== (sk.hovKey || '') || pre || had) { sk.hov = h; sk.hovKey = key; draw(); }
      return;
    }
    const g = sk.drag, o = list(g.kind).find(q => q.id === g.id);
    if (!o) return;
    if (g.accLot) { if (ev.xy && Math.hypot(ev.sx - g.sx, ev.sy - g.sy) > 3) { o.accAt = ev.xy.slice(); g.moved = true; sk.layouts.delete?.(o.id); dragged(); } return; }
    if (g.dimOff) {                                       // a placed dimension: slide its line in or out
      if (!ev.xy || Math.hypot(ev.sx - g.sx, ev.sy - g.sy) < 3) return;
      if (!g.pushed) { before(); g.pushed = true; }
      const [a, b] = dimPts(o); o.off = dimOffOf(a, b, ev.xy); g.moved = true; draw(); return;
    }
    if (!g.moved && Math.hypot(ev.sx - g.sx, ev.sy - g.sy) < 3) return;      // a click with a shaky hand isn't a move
    const cur = ev.at(g.z); if (!cur) return;
    if (!g.pushed) { before(); g.pushed = true; }
    const dx = cur[0] - g.start[0], dy = cur[1] - g.start[1];
    const orig = JSON.parse(g.orig);
    for (const k of ['pts', 'v', 'f', 'prm', 'angle', 'ctl', 'ctlSig', 'bendEff']) if (k in orig) o[k] = orig[k];
    const P = edgePts(g.kind, o), n = P.length, t = g.h?.t;
    if (t === 'e') {
      // Edge: slides square to itself (Shift = any direction); the far corner snaps.
      const i = g.h.i, j = (i + 1) % n, a = P[i], b = P[j];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L;
      let mx = dx, my = dy;
      if (!ev.shift) { const k = dx * nx + dy * ny; mx = nx * k; my = ny * k; }
      if (!ev.alt && (!sk.v3 || g.kind !== 'mass')) {
        const S = snapCands(g.kind, o.id), sn = snapMove([[a[0] + mx, a[1] + my], [b[0] + mx, b[1] + my]], S.C, q => scr(q));
        if (sn) { if (ev.shift) { mx += sn.dx; my += sn.dy; } else { const k = sn.dx * nx + sn.dy * ny; mx += nx * k; my += ny * k; } sk.snap = { p: sn.p, t: 'corner', label: sn.label, guides: [] }; } else sk.snap = null;
      }
      P[i] = [a[0] + mx, a[1] + my]; P[j] = [b[0] + mx, b[1] + my];
      if (P === o.ctl) regenBends(o);
      if (o.prm) regen(o);
    } else if (t === 'v') {
      const i = g.h.i;
      let p = [P[i][0] + dx, P[i][1] + dy];
      const nb = P[(i - 1 + n) % n];
      if (!sk.v3 || g.kind !== 'mass') p = groundSnap({ ...ev, xy: p }, closed(g.kind) || i > 0 ? nb : P[1], { exclude: o.id }) || p;
      else if (ev.shift) p = ortho(nb, p);
      // A rectangle stays a rectangle when a corner is dragged (its two neighbours follow), whatever its angle.
      if (n === 4 && closed(g.kind) && isRect(P)) {
        const a = (i + 1) % 4, c = (i + 3) % 4, opp = P[(i + 2) % 4];
        const ua = SO.unit([P[a][0] - opp[0], P[a][1] - opp[1], 0]), uc = SO.unit([P[c][0] - opp[0], P[c][1] - opp[1], 0]), w = [p[0] - opp[0], p[1] - opp[1], 0];
        const ka = SO.dot(w, ua), kc = SO.dot(w, uc);
        P[i] = [opp[0] + ua[0] * ka + uc[0] * kc, opp[1] + ua[1] * ka + uc[1] * kc]; P[a] = [opp[0] + ua[0] * ka, opp[1] + ua[1] * ka]; P[c] = [opp[0] + uc[0] * kc, opp[1] + uc[1] * kc];
      } else P[i] = p;
      if (P === o.ctl) regenBends(o);
      if (o.prm) regen(o);
    } else if (t === 'r' || t === 's') {
      const c = g.h.c;
      if (t === 'r') {
        let a = Math.atan2(cur[1] - c[1], cur[0] - c[0]) - Math.atan2(g.start[1] - c[1], g.start[0] - c[0]);
        if (ev.shift) a = Math.round(a / (Math.PI / 12)) * Math.PI / 12;
        const cs = Math.cos(a), sn = Math.sin(a), rot = ([x, y]) => [c[0] + (x - c[0]) * cs - (y - c[1]) * sn, c[1] + (x - c[0]) * sn + (y - c[1]) * cs];
        mapObj(o, rot);
        if (g.kind === 'lot' && g.angle0 != null) o.angle = g.angle0 + a;
        carryAll(g, rot);
      } else {
        const f = Math.max(0.05, Math.hypot(cur[0] - c[0], cur[1] - c[1]) / Math.max(1e-9, Math.hypot(g.start[0] - c[0], g.start[1] - c[1])));
        const sc = ([x, y]) => [c[0] + (x - c[0]) * f, c[1] + (y - c[1]) * f];
        mapObj(o, sc); delete o.ctlSig; carryAll(g, sc);     // (a scaled road: its typed bend radii no longer hold)
      }
    } else {
      // Moving: the moved outline's nearest corner snaps to a corner of something else.
      let mx = dx, my = dy;
      if (!sk.v3 || g.kind !== 'mass') {
        const S = snapCands(g.kind, o.id), sn = ev.alt ? null : snapMove(P.map(([x, y]) => [x + dx, y + dy]), S.C, q => scr(q));
        if (sn) { mx += sn.dx; my += sn.dy; sk.snap = { p: sn.p, t: 'corner', label: sn.label, guides: [] }; } else { sk.snap = null; if (sk.grid && !ev.alt && P[0]) { const q = gridPt([P[0][0] + dx, P[0][1] + dy]); mx = q[0] - P[0][0]; my = q[1] - P[0][1]; } }
      }
      mapObj(o, ([x, y]) => [x + mx, y + my]);
      carryAll(g, ([x, y]) => [x + mx, y + my]);
    }
    g.moved = true;
    dragged();
  }
  /** Move what an object carries (lot islands / aisles, block annotations) with it; heights and normals follow. */
  function carryAll(g, fn) {
    for (const cq of g.carry) {
      cq.q.pts = cq.orig.map(p => [...fn(p), ...p.slice(2)]);
      if (cq.n) { const a = fn([0, 0]), b = fn([cq.n[0], cq.n[1]]); const hx = b[0] - a[0], hy = b[1] - a[1], l = Math.hypot(hx, hy), hl = Math.hypot(cq.n[0], cq.n[1]); cq.q.n = l > 1e-12 ? [hx / l * hl, hy / l * hl, cq.n[2]] : cq.n.slice(); }
    }
  }
  /** Four corners, all square (any rotation). */
  const isRect = P => P.length === 4 && [0, 1, 2, 3].every(i => { const a = P[(i + 3) % 4], b = P[i], c = P[(i + 1) % 4]; const u = [a[0] - b[0], a[1] - b[1]], v = [c[0] - b[0], c[1] - b[1]]; return Math.abs(u[0] * v[0] + u[1] * v[1]) < 1e-6 * (Math.hypot(...u) * Math.hypot(...v) + 1e-12); });
  function up(ev) {
    if (!sk.active) return;
    // The browser drops moves on a fast drag: finish at the point where the button came up, not at the last one seen.
    if (ev && 'xy' in ev && !sk.draw?.pts && (sk.draw || sk.drag || sk.op)) move(ev);
    sk.snap = null;
    if (sk.set === 'diagram') { noteUp(ev); return; }
    if (sk.op) { endOp(); return; }
    if (sk.box) { const b = sk.box; sk.box = null; if (ev && 'sx' in ev) b.b = [ev.sx, ev.sy]; if (Math.hypot(b.b[0] - b.a[0], b.b[1] - b.a[1]) > 4) gBox(b); else draw(); return; }
    if (sk.gdrag) { gUp(); return; }
    if (sk.clickEmpty) {
      const [x, y] = sk.clickEmpty; sk.clickEmpty = null;
      if (ev && Math.hypot(ev.sx - x, ev.sy - y) < 5 && !(sk.gTouch && sk.tool === 'select' && grouped().length)) { if (!sk.v3 && sk.set === 'sketch' && ctx.pickOther?.(ev.sx, ev.sy)) return; sk.sel = null; sk.multi = []; draw(); panel(); card(); }
    }
    const d = sk.draw;
    if (d?.dimDraw) { dimUp(ev); return; }
    if (d?.homeDraw) {
      sk.draw = null;
      if (!d.row && sk.homeAlong) { const r = contourRot(d.a); if (r != null) sk.homeRot = Math.round(r); }      // the hover may not have caught up with a quick click
      placeHomes(d.row ? homeRow(d.a, d.b, placeT()) : [d.a]);
      homeFlyRefresh();
      return;
    }
    if (d?.viewDraw) {
      sk.draw = null;
      if (!d.e || Math.hypot(d.e[0] - d.c[0], d.e[1] - d.c[1]) < 10 * perFt()) { draw(); return; }
      before(); const o = { id: uid(), pts: [d.c.slice(), d.e.slice()], fov: sk.viewFov || 60 };
      (sk.model.views ||= []).push(o); sk.sel = { kind: 'view', id: o.id }; changed(); setTool('select'); return;
    }
    if (d?.treeDraw) {
      sk.draw = null; before();
      const D = Math.round(d.r * 2 / perFt());
      const o = { id: uid(), pts: [d.c.slice()], d: D, h: Math.round(Math.max(12, Math.min(80, D * 1.2))), form: sk.treeForm || 'broadleaf' }; if (spOf(sk.treeSp)) o.sp = sk.treeSp;
      sk.model.trees.push(o); if (d.sized) sk.treeD = D;
      const inp = bar.querySelector('[data-fly="treeD"]'); if (inp) inp.value = String(sk.treeD);
      changed(); return;
    }
    if (d?.face) {
      if (d.rect) { if (splitDrag(d)) { d.pts = [d.pts[0], d.b]; penFinish('split'); } else penFinish('rect'); return; }
      if (d.pending) { d.pending = false; draw(); }       // a click: carry on clicking points
      return;
    }
    if (d && !d.pts) {
      if (d.rect && d.kind === 'drive') { sk.draw = { kind: d.kind, shape: d.shape, pts: [d.a, d.b], perpN: d.perpN }; flash('Click to bend the aisle — double-click, Enter or Esc to finish.'); draw(); return; }
      if (d.rect) { finishDraw(drawPts()); return; }
      sk.draw = { kind: d.kind, shape: d.shape, pts: [d.a], perpN: d.perpN }; draw(); return;   // a click without dragging starts an outline
    }
    if (sk.drag) {
      const D = sk.drag, { moved, accLot } = D; sk.drag = null;
      // A whole item moved: a length typed right after (and Enter) makes the move exactly that far, the same way.
      if (moved && !D.h && !accLot && !D.dimOff && !D.carry?.length && D.orig && GROUP_KINDS.includes(D.kind)) { const o = list(D.kind).find(q => q.id === D.id); if (o) { const a = centroid(gPts(D.kind, JSON.parse(D.orig))), b = centroid(gPts(D.kind, o)); sk.lastMove = { one: { kind: D.kind, id: D.id }, orig: D.orig, d: [b[0] - a[0], b[1] - a[1]], at: ev && 'sx' in ev ? [ev.sx, ev.sy] : null }; } }
      if (moved) changed(true); else { if (accLot) unBefore(); card(); }
    }
  }
  function finishOutline() {
    if (sk.set === 'diagram') { finishNoteOutline(); return; }
    const d = sk.draw;
    if (d?.face) { if (d.pts.length >= 3 && !d.pts[0].t) penFinish('loop'); return; }
    if (!d?.pts) return;
    const P = d.pts.slice();
    if (P.length > 2 && Math.hypot(P.at(-1)[0] - P.at(-2)[0], P.at(-1)[1] - P.at(-2)[1]) < 1e-6) P.pop();
    if (P.length >= (isLine(d.kind) ? 2 : 3)) finishDraw(P);
  }

  // Map events.
  const mapEv = e => {
    const xy = ctx.toNative(e.latlng), oe = e.originalEvent;
    return { sx: e.containerPoint.x, sy: e.containerPoint.y, xy, at: () => xy, ray: () => [[xy[0], xy[1], 1e5], [xy[0], xy[1], 0]], shift: oe.shiftKey, alt: oe.altKey, ctrl: oe.ctrlKey || oe.metaKey };
  };
  map.on('mousedown', e => { if (sk.v3 || !sk.site || !sk.active || e.originalEvent.button !== 0) return; if (down(mapEv(e))) map.dragging.disable(); });
  map.on('mousemove', e => { if (!sk.v3 && sk.site && sk.active) move(mapEv(e)); });
  // Right-click an item: select it and open its properties with the components list.
  map.on('contextmenu', e => {
    if (sk.v3 || !sk.site || !sk.active || sk.set !== 'sketch' || sk.draw || sk.op) return;
    const h = hit(mapEv(e)); if (!h) return;
    e.originalEvent.preventDefault();
    if (sk.tool !== 'select') setTool('select');
    sk.sel = { kind: h.kind, id: h.id }; sk.compOpen = true; cardEl.dataset.sig = '';
    draw(); card(); panel();
  });
  map.on('mouseup', e => { if (!sk.v3 && sk.active && sk.site) { map.dragging.enable(); up(mapEv(e)); } });
  document.addEventListener('mouseup', e => {
    if (sk.v3 || !(sk.drag || sk.op || (sk.draw && !sk.draw.pts))) return;
    map.dragging.enable();
    const r = map.getContainer().getBoundingClientRect();
    up({ sx: e.clientX - r.left, sy: e.clientY - r.top });
  });
  map.on('dblclick', () => { if (sk.active && !sk.v3) finishOutline(); });
  map.on('move zoom resize viewreset', () => { if (!sk.v3 && showOnMap()) { draw(); card(); } });
  map.on('zoomstart', () => { if (!sk.v3 && showOnMap()) canvas.style.visibility = 'hidden'; });
  map.on('zoomend', () => { canvas.style.visibility = ''; if (!sk.v3 && showOnMap()) { draw(); card(); } });

  // 3D events: capture phase on the stage, so a sketch drag never also orbits the camera.
  const wired = new WeakSet();
  function wire3d(v3) {
    const stage = v3.el;
    if (wired.has(stage)) return;
    wired.add(stage);
    const ev3 = e => {
      const r = stage.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
      let gxy;
      return { sx, sy, get xy() { if (gxy === undefined) { const p = sk.v3?.pickGround(sx, sy); gxy = p ? p.slice(0, 2) : null; } return gxy; },
        at: z => sk.v3?.pickPlane(sx, sy, z) || null, ray: () => sk.v3?.rayPoints(sx, sy) || null, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey };
    };
    stage.addEventListener('pointerdown', e => {
      if (sk.v3 !== v3 || !sk.active || e.button !== 0) return;
      if (down(ev3(e))) { e.stopPropagation(); e.preventDefault(); sk.p3 = true; }
    }, true);
    window.addEventListener('pointermove', e => {
      if (sk.v3 !== v3 || !sk.active) return;
      if (e.buttons & 6) return;                       // orbiting / panning with the other buttons
      if (sk.drag || sk.op || e.target === stage || stage.contains(e.target)) move(ev3(e));
    });
    window.addEventListener('pointerup', e => {
      if (sk.v3 !== v3 || !sk.active) return;
      if (sk.p3 || sk.clickEmpty) { sk.p3 = false; up(ev3(e)); }
    });
    stage.addEventListener('dblclick', e => { if (sk.v3 === v3 && sk.active) { e.stopPropagation(); finishOutline(); } }, true);
  }
  /** Follow the 3D view (v3 = the viewer while the 3D tab shows, else null). */
  function attach3d(v3) {
    if (sk.v3 && sk.v3 !== v3) { delete sk.v3.frames.sketch; sk.v3.sketchNav(false); sk.v3.el.classList.remove('sk-drawing'); }
    sk.v3 = v3 || null;
    sk.draw = null; sk.drag = null; sk.op = null; sk.hov = null; sk.baseLock = null;
    if (v3) {
      wire3d(v3);
      v3.el.appendChild(canvas);
      v3.el.parentElement.appendChild(bar); v3.el.parentElement.appendChild(cardEl);
      v3.frames.sketch = () => { if (sk.active) { draw(); card(); } };
    } else {
      const c = map.getContainer();
      c.appendChild(canvas); c.appendChild(bar); c.appendChild(cardEl);
    }
    canvas.hidden = !visible();
    setTool(sk.tool);
    draw(); card();
  }

  /** A typed length in the site's units → native, or null. 24'6" · 24'-6 1/2" · 24-6 (feet-inches) · 24.5 · 6" · 7.5 (m on a metric site). */
  function parseLen(t) {
    t = String(t).trim(); if (!t) return null;
    const frac = q => { const m = String(q).trim().match(/^(\d+(?:\.\d+)?)?(?:\s*(\d+)\/(\d+))?$/); return m && (m[1] != null || m[2]) ? Number(m[1] || 0) + (m[2] ? Number(m[2]) / Number(m[3]) : 0) : NaN; };
    const IN = '(\\d+(?:\\.\\d+)?(?:\\s+\\d+\\/\\d+)?|\\d+\\/\\d+)';
    const ftIn = t.match(new RegExp(`^(-?\\d+(?:\\.\\d+)?)\\s*(?:'|ft)\\s*(?:-?\\s*${IN}\\s*(?:"|in)?)?$`)) || t.match(new RegExp(`^(\\d+)-${IN}"?$`));
    const inOnly = t.match(new RegExp(`^${IN}\\s*(?:"|in)$`));
    let ft = null;
    if (ftIn) ft = Number(ftIn[1]) + (ftIn[2] ? frac(ftIn[2]) / 12 : 0);
    else if (inOnly) ft = frac(inOnly[1]) / 12;
    if (ft != null) return Number.isFinite(ft) ? ft * perFt() : null;
    const v = Number(t);
    return Number.isFinite(v) ? v * kz() : null;             // plain number: the site's own units
  }
  /** Finish the rectangle being dragged at a typed size: "120,60" or "120x60" (one number: a square). */
  function typedRect() {
    const d = sk.draw, raw = (sk.typed || '').trim(); sk.typed = '';
    const [a, b] = raw.split(/[,x]/), W = parseLen(a), D = b == null || b.trim() === '' ? W : parseLen(b);
    if (!(W > 0) || !(D > 0)) { flash('Type a size, e.g. 120,60'); return; }
    if (d.shape === 'circle' && d.kind === 'mass') { d.b = [d.a[0] + W / 2, d.a[1]]; finishDraw(drawPts()); return; }
    const F = rectFrame(d.a, d.b, d.frame || 0, false); d.square = false;
    d.b = F.P(Math.sign(F.du || 1) * W, Math.sign(F.dv || 1) * D);
    finishDraw(drawPts());
  }
  /** Place the next point from the typed length / angle (angle in degrees, counter-clockwise from east). */
  function typedPoint() {
    const d = sk.draw, raw = (sk.typed || '').trim(); sk.typed = '';
    if (!d?.pts?.length || !raw) return;
    const [lenS, angS] = raw.split(/[<,]/);
    const L = parseLen(lenS); if (!L || L <= 0) { flash('Type a length, e.g. 24\'6" or 24.5'); return; }
    const last = d.pts.at(-1);
    let ux, uy;
    if (angS != null && angS.trim() !== '' && Number.isFinite(Number(angS))) { const a = Number(angS) * Math.PI / 180; ux = Math.cos(a); uy = Math.sin(a); }
    else { const h = d.hover || last, Lh = Math.hypot(h[0] - last[0], h[1] - last[1]); if (Lh < 1e-9) { flash('Point the cursor the way the line should go'); return; } ux = (h[0] - last[0]) / Lh; uy = (h[1] - last[1]) / Lh; }
    d.pts.push([last[0] + ux * L, last[1] + uy * L]);
    d.hover = null;
  }
  const typing = e => /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !['range', 'checkbox', 'radio'].includes(e.target.type);
  // Capture phase, so keys used here (arrows) don't also pan the map.
  document.addEventListener('keydown', e => {
    if (!sk.active) return;
    if (onKey(e)) e.stopPropagation();
  }, true);
  document.addEventListener('keyup', e => { if (sk.active && (e.key === 'Control' || e.key === 'Meta') && sk.tool === 'select' && sk.hov) { sk.hov = null; sk.hovKey = ''; draw(); } });
  function onKey(e) {
    if (e.key === 'Escape' && sk.rpopClose && !rpop.hidden) { sk.rpopClose(); return true; }
    if (dpop.contains(e.target)) return false;            // the dimension box has its own keys
    if (typing(e)) { if (e.key === 'Escape' || e.key === 'Enter') e.target.blur(); return false; }
    const k = e.key;
    // Precision: while an outline or line is being drawn, typing a length (and ,angle or <angle) then Enter
    // places the next point exactly — no dialog. The typed text shows beside the cursor.
    const rct = sk.draw?.rect && !isLine(sk.draw.kind) && !sk.draw.pts && sk.set === 'sketch';   // dragging a rectangle: type width,depth
    const ground = rct || (sk.draw?.pts && !sk.draw.face && sk.set === 'sketch');
    if (ground && !e.ctrlKey && !e.metaKey && !e.altKey && ((rct ? /^[0-9.'"<, x/-]$/ : /^[0-9.'"<, /-]$/).test(k) || (sk.typed && (k === 'Backspace' || k === 'Enter' || k === 'Escape')))) {
      e.preventDefault();
      if (k === 'Escape') sk.typed = '';
      else if (k === 'Backspace') sk.typed = sk.typed.slice(0, -1);
      else if (k === 'Enter') { if (rct) typedRect(); else typedPoint(); }
      else sk.typed = (sk.typed || '') + k;
      draw(); return true;
    }
    if (sk.lastMove && !sk.draw && !e.ctrlKey && !e.metaKey && !e.altKey && (sk.typed ? /^[0-9.'"<, -]$/.test(k) || ['Backspace', 'Enter', 'Escape'].includes(k) : /^[1-9.]$/.test(k))) {
      e.preventDefault();
      if (k === 'Escape') { sk.typed = ''; sk.lastMove = null; } else if (k === 'Backspace') sk.typed = sk.typed.slice(0, -1); else if (k === 'Enter') typedMove(); else sk.typed = (sk.typed || '') + k;
      draw(); return true;
    }
    if (k === 'Escape') {
      if (sk.op) { const m = massById(sk.op.id); if (m) resetOp(m); sk.op = null; sk.baseLock = null; unBefore(); changed(true); }
      else if (sk.draw?.kind === 'drive' && sk.draw.pts?.length >= 2) finishOutline();
      else if (sk.draw) { sk.draw = null; draw(); } else if (sk.tool !== 'select') setTool('select'); else { sk.sel = null; sk.multi = []; draw(); panel(); card(); }
      return true;
    }
    if (k === 'Enter' && sk.draw?.pts) { e.preventDefault(); finishOutline(); return true; }
    if (k === 'Backspace' && sk.draw?.pts) { e.preventDefault(); sk.draw.pts.pop(); if (!sk.draw.pts.length) sk.draw = null; draw(); return true; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? doRedo() : doUndo(); return true; }
    if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'y') { e.preventDefault(); doRedo(); return true; }
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    if (sk.tool === 'home' && (k === '[' || k === ']')) { e.preventDefault(); sk.homeRot = (sk.homeRot + (k === ']' ? 15 : 345)) % 360; homeFlyRefresh(); draw(); return true; }
    if (sk.tool === 'home' && k === '0' && sk.homeAt) { e.preventDefault(); const r = contourRot(sk.homeAt); if (r != null) { sk.homeRot = Math.round(r); homeFlyRefresh(); draw(); } return true; }
    if (k === '0' && sk.set === 'sketch' && sk.tool === 'select' && sk.sel?.kind === 'mass') { const m = findSel(); if (m?.home && m.prm?.pts && !m.rd) { e.preventDefault(); const P = m.prm.pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2], r = contourRot(c); if (r == null) return true; before(); const keep = sk.homeRot; sk.homeRot = r; m.prm.pts = homeRing(c, homeTypeOf(m.home)); regen(m); sk.homeRot = keep; changed(); return true; } }
    if (sk.tool === 'home' && /^[1-9]$/.test(k) && homeTypes()[Number(k) - 1]) { e.preventDefault(); sk.homeType = homeTypes()[Number(k) - 1].id; sk.shared = null; homeFlyRefresh(); draw(); return true; }
    if (k === 'Tab' && sk.set === 'sketch' && !sk.draw && !e.shiftKey) { const L = selDims(); if (L.length) { e.preventDefault(); openDim(L[0]); return true; } }
    if (k.toLowerCase() === 'z' && sk.set === 'sketch') { e.preventDefault(); setGrid(!sk.grid); return true; }
    const roofKey = sk.set === 'sketch' && e.shiftKey && k.toLowerCase() === 'r' && sk.sel?.kind === 'mass';
    const t = roofKey ? null : tools().find(x => x.key.toLowerCase() === k.toLowerCase());
    if (t) { e.preventDefault(); setTool(t.id); return true; }
    const s = sk.set === 'sketch' && SHAPES.find(x => x.key === k);
    if (s) { e.preventDefault(); setShape(s.id); return true; }
    if (grouped().length > 1 && sk.tool === 'select') {
      if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); gDelete(); return true; }
      const A = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[k];
      if (A) { e.preventDefault(); const d = (e.shiftKey ? 10 : 1) * perFt(); before(); gMap(([x, y]) => [x + A[0] * d, y + A[1] * d]); changed(true); return true; }   // nudge 1 ft (Shift: 10 ft)
      if (k === '[' || k === ']') { e.preventDefault(); gRotate(k === '[' ? 15 : -15); return true; }
    }
    const o = findSel();
    if (!o) return false;
    const kind = sk.sel.kind;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); removeSel(); return true; }
    if (kind === 'note' && k.toLowerCase() === 'f' && o.type !== 'label') { e.preventDefault(); before(); o.stand = !o.stand; cardEl.dataset.sig = ''; changed(true); return true; }
    if (kind === 'mass' && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); before(); if (floorsBy(o, k === 'ArrowUp' ? 1 : -1)) { remember(o); changed(true); } else unBefore(); return true; }
    if (kind === 'mass' && k.toLowerCase() === 'r' && o.prm) {
      e.preventDefault(); before();
      const i = ROOFS.findIndex(r => r[0] === (o.prm.roof?.type || 'flat'));
      o.prm.roof = { pitch: o.prm.roof?.pitch || 6, ...o.prm.roof, type: ROOFS[(i + 1) % ROOFS.length][0] }; regen(o); remember(o); changed(true); return true;
    }
    if (kind === 'lot' && (k === 'ArrowUp' || k === 'ArrowDown')) { e.preventDefault(); before(); o.shift = (o.shift || 0) + (k === 'ArrowUp' ? -3 : 3); changed(true); return true; }
    if (kind === 'lot' && (k === '[' || k === ']')) { e.preventDefault(); before(); o.angle = (o.angle ?? longestEdgeAngle(o.pts)) + (k === ']' ? 1 : -1) * Math.PI / 36; changed(true); return true; }
    return false;
  }

  // ---------------------------------------------------------------- side panel: stats, scheme, ratios
  function panel() {
    if (!$('sk-stats')) return;
    const has = !!sk.site;
    $('sk-empty').hidden = has; $('sk-body').hidden = !has;
    if ($('dg-empty')) $('dg-empty').hidden = has;
    if (!has) return;
    const st = stats();
    const useRows = [...st.byUse].sort((a, b) => b[1] - a[1]).map(([u, sf]) => {
      const def = scheme().uses.find(x => x.key === u);
      return `<div class="sk-srow"><i style="background:${colorOf(scheme(), u)}"></i><span>${escapeHtml(def?.label || u)}</span><b>${fmtArea(sf)}</b></div>`;
    }).join('');
    $('sk-stats').innerHTML = `
      ${useRows}
      <p class="hint sk-req-src">${(() => { const c = sk.model.ratioSrc?.id && CODES.find(x => x.id === sk.model.ratioSrc.id); return c ? `Required spaces: ${escapeHtml(c.place)}, ${c.state} code${sk.model.ratioSrc.edited ? ' (edited)' : ''} <span class="qm" data-tip-text="${escapeHtml(`${c.title}. ${c.amended}. Checked ${c.checked}.`)}">?</span> — <button type="button" class="linkish" data-settings="sketch" data-focus="sk-ratios">ratios</button>` : `<button type="button" class="linkish" style="color:#f0b45a" data-settings="sketch" data-focus="sk-ratios" data-tip-text="${escapeHtml(`Required spaces use example ratios — ${jurName() ? `no verified code for ${jurName()} yet` : 'no verified code for this site'}. Click to set yours.`)}">Required spaces: example ratios ▸</button>`; })()}</p>
      <p class="hint">${st.acc} accessible provided (${st.accReq} required${st.van ? `, ${st.van} van` : ''})${st.short ? ` — <strong>${st.short} short: a row is too short for the accessible group</strong>` : ''} <span class="qm" data-tip="ada">?</span> <span class="qm" data-tip="floors">fl</span></p>`;
    schemeUi(); ratiosUi(); listUi(); dgColorsUi();
  }
  /** Quick colour selectors for whole categories in the Diagram panel. */
  function dgColorsUi() {
    const el = $('dg-colors'); if (!el) return;
    const d = dgs(), np = Object.keys(sk.model.paint || {}).length;
    const chip = (k, c) => c === 'use'
      ? `<button type="button" class="dg-sw dg-use${d[k] === 'use' ? ' on' : ''}" data-dgk="${k}" data-dgc="use" title="By use (the scheme's colours)"></button>`
      : `<button type="button" class="dg-sw${d[k] === c ? ' on' : ''}" data-dgk="${k}" data-dgc="${c}" title="${c}" style="background:${c}"></button>`;
    const html = DG_ROWS.map(([k, label]) => `<div class="dg-crow"><span>${label}</span><div class="dg-sws">${DG_PRESETS[k].map(c => chip(k, c)).join('')}
        <label class="dg-sw dg-custom${d[k] !== 'use' && !DG_PRESETS[k].includes(d[k]) ? ' on' : ''}" title="Any colour"><input type="color" data-dgk="${k}" value="${d[k]?.startsWith?.('#') ? d[k] : '#e8913f'}"></label></div></div>`).join('')
      + `<div class="dg-crow dg-cfoot"><span>${np ? `${np} item${np === 1 ? '' : 's'} painted by hand` : 'Paint single items with the Paint tool (B).'}</span>${np ? '<button type="button" class="linkish" data-dgclear>Clear painted colours</button>' : ''}</div>`;
    if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
  }
  function setDg(k, c) { if (dgs()[k] === c) return; before(); sk.model.dg = { ...dgs(), [k]: c }; changed(); }
  function listUi() {
    const el = $('sk-list'); if (!el) return;
    const rows = [
      ...Object.entries(sk.model.masses.reduce((a, m) => { if (m.home) (a[m.home] ||= []).push(m); return a; }, {})).map(([id, ms]) => ({ kind: 'mass', o: ms[0], t: `Homes · ${homeTypeOf(id)?.name || id} × ${ms.length} · ${fmtArea(ms.reduce((a, m) => a + massGfa(m), 0))}`, c: colorOf(scheme(), ms[0].use) })),
      ...sk.model.masses.filter(m => !m.home).map(m => ({ kind: 'mass', o: m, t: `${m.shared ? sharedOf(m.shared)?.name : useLabel(m)} · ${info(m).sheet ? 'flat shape' : `${m.shared && !sharedOf(m.shared)?.gfa ? fmtArea(area(info(m).foot) * sfPerNative2()) : `${info(m).floors} fl · ${fmtArea(massGfa(m))}`}`}`, c: colorOf(scheme(), m.use) })),
      ...sk.model.lots.map(l => ({ kind: 'lot', o: l, t: `Parking · ${lotLayout(l).total} spaces · ${l.stall}°`, c: colorOf(scheme(), 'lot') })),
      ...sk.model.drives.map(d => ({ kind: 'drive', o: d, t: `Road · ${d.w || 24} ft`, c: colorOf(scheme(), 'lot') })),
      ...sk.model.islands.map(i => ({ kind: 'island', o: i, t: `Island · ${fmtArea(area(i.pts) * sfPerNative2())}`, c: colorOf(scheme(), 'green') })),
      ...STRUCTS.map(S => ({ S, L: (sk.model.upts || []).filter(x => x.st === S.id) })).filter(g => g.L.length).map(({ S, L }) => ({ kind: 'upt', o: L[0], t: `${S.label} · ${L.length}`, c: utilOf(S.ut).color })),
      ...(sk.model.utils || []).map(u => ({ kind: 'util', o: u, t: `${utilOf(u.ut).label}${u.size ? ` ${u.size}″` : ''} · ${fmtLen(lenOf(u.pts))}`, c: utilOf(u.ut).color })),
      ...sk.model.walks.map(w => ({ kind: 'walk', o: w, t: `${surfOf(w).id === 'concrete' ? 'Sidewalk' : surfOf(w).id === 'board' ? 'Boardwalk' : surfOf(w).id === 'mown' ? 'Mown path' : `${surfOf(w).label} path`} · ${w.w || 5} ft wide`, c: surfOf(w).color || colorOf(scheme(), 'plaza') })),
      ...sk.model.plants.map(pl => ({ kind: 'plant', o: pl, t: `${lsOf(pl).id === 'bed' ? 'Planting' : lsOf(pl).label} · ${fmtArea(area(pl.pts) * sfPerNative2())}`, c: lsOf(pl).color || colorOf(scheme(), 'green') })),
      ...(sk.model.bounds || []).map(o => ({ kind: 'bound', o, t: `Property line · ${metric() ? `${fmt2(area(o.pts) * sfPerNative2() * 0.092903 / 10000)} ha` : `${fmt2(area(o.pts) * sfPerNative2() / 43560)} ac`}${o.sb ? ` · ${o.sb} ${uLen()} setback` : ''}`, c: '#e11d48' })),
      ...sk.model.rvbs.map(o => ({ kind: 'revit', o, t: `Revit · ${o.name || 'building'}${o.gfa ? ` · ${fmtArea(o.gfa)}` : ''}`, c: '#94a3b8' })),
      ...(sk.model.trees.length ? [{ kind: 'tree', o: sk.model.trees[0], t: `Trees · ${sk.model.trees.length} new`, c: '#3f8a4a' }] : []),
    ];
    el.innerHTML = rows.length ? rows.map(r => `<button type="button" class="sk-item${sk.sel?.id === r.o.id ? ' on' : ''}" data-kind="${r.kind}" data-id="${r.o.id}"><i style="background:${r.c}"></i>${escapeHtml(r.t)}</button>`).join('') : '';
  }
  function schemeUi() {
    const sel = $('sk-scheme'); if (!sel) return;
    const cur = scheme();
    const all = allSchemes();
    const opts = all.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('') + (all.some(s => s.id === cur.id) ? '' : `<option value="${cur.id}">${escapeHtml(cur.name)} (this project)</option>`);
    if (sel.dataset.html !== opts) { sel.innerHTML = opts; sel.dataset.html = opts; }
    sel.value = cur.id;
    const sw = (arr, grp) => arr.map((u, i) => `<label class="sk-sw" title="${escapeHtml(u.label)}"><input type="color" value="${u.color}" data-grp="${grp}" data-i="${i}"><span>${escapeHtml(u.label)}</span></label>`).join('');
    const html = `<div class="sk-swh">Building uses</div>${sw(cur.uses, 'uses')}<div class="sk-swh">Site and diagram</div>${sw(cur.site, 'site')}`;
    if ($('sk-swatches').dataset.html !== html) { $('sk-swatches').innerHTML = html; $('sk-swatches').dataset.html = html; }
    $('sk-scheme-del').hidden = !!cur.builtin || !all.some(s => s.id === cur.id);
  }
  function ratiosUi() {
    const el = $('sk-ratios'); if (!el) return;
    const src = sk.model.ratioSrc, code = src?.id ? CODES.find(c => c.id === src.id) || null : null;
    const J = sk.jur, nm = jurName();
    const fmtD = d => new Date(`${d}T12:00:00`).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    let head;
    if (code) {
      const tip = `${code.title}. ${code.amended}. Checked ${fmtD(code.checked)}.\n\n${code.notes.join('\n')}`;
      head = `<div class="sk-rsrc ok"><span>From the <b>${escapeHtml(code.place)}, ${code.state}</b> code${src.edited ? ' <em>(edited)</em>' : ''} <span class="qm" data-tip-title="Parking code" data-tip-text="${escapeHtml(tip)}">?</span></span>
        <a href="${code.url}" target="_blank" rel="noopener">Source ↗</a>${src.edited ? '<button type="button" class="linkish" data-rcode>Reset to code</button>' : ''}</div>`;
    } else if (J?.loading) head = '<div class="sk-rsrc">Looking up the site\'s city…</div>';
    else if (J?.err) head = '<div class="sk-rsrc warn">Couldn\'t look up the site\'s city (US Census TIGERweb didn\'t answer). These ratios are examples, not from any code — enter the local requirement.</div>';
    else head = `<div class="sk-rsrc warn">${nm ? `The site is in <b>${escapeHtml(nm)}</b>` : 'The site is outside any incorporated city (county rules apply)'} — the app doesn't have a verified parking code for it yet. These ratios are examples, not from any code; enter the local requirement.</div>`;
    const html = head + scheme().uses.map(u => {
      const r = sk.model.ratios[u.key] || { mode: 'ksf', r: 0 };
      const R = code?.uses[u.key];
      const info = R ? `<span class="qm" data-tip-title="Where this ratio comes from" data-tip-text="${escapeHtml(`${R.text}\n\nSource: ${code.title}.`)}">?</span>` : '';
      return `<div class="sk-ratio${r.need ? ' need' : ''}" data-use="${u.key}"><i style="background:${u.color}"></i><span>${escapeHtml(u.label)}${info}</span>
        <input type="number" min="0" step="0.1" value="${r.need ? '' : +Number(r.r).toFixed(2)}" placeholder="${r.need ? 'enter' : ''}" data-f="r" aria-label="Spaces">
        <select data-f="mode"><option value="ksf"${r.mode === 'ksf' ? ' selected' : ''}>per 1,000 sf</option><option value="unit"${r.mode === 'unit' ? ' selected' : ''}>per unit</option></select>
        ${r.mode === 'unit' ? `<input type="number" min="100" step="50" value="${r.unitSf || 900}" data-f="unitSf" aria-label="Average unit size" title="Average gross sf per unit">` : ''}</div>`;
    }).join('');
    if (el.dataset.html !== html && !el.contains(document.activeElement)) { el.innerHTML = html; el.dataset.html = html; }
  }
  function wirePanel() {
    $('sk-scheme').addEventListener('change', e => {
      const s = schemeById(e.target.value); if (!s) return;
      sk.model.scheme = JSON.parse(JSON.stringify(s)); for (const u of s.uses) if (!sk.model.ratios[u.key]) sk.model.ratios[u.key] = { mode: 'ksf', r: 0 };
      sk.cardVer = (sk.cardVer || 0) + 1;
      if (sk.set === 'diagram') { buildBar(); setTool(sk.tool); }
      changed();
    });
    $('sk-swatches').addEventListener('input', e => {
      const t = e.target; if (t.type !== 'color') return;
      let cur = sk.model.scheme;
      if (cur.builtin) { cur = saveScheme(cur); sk.model.scheme = cur; }       // editing a built-in makes your own copy
      cur[t.dataset.grp][Number(t.dataset.i)].color = t.value;
      saveScheme(cur);
      changed(true);
    });
    $('sk-scheme-dup').addEventListener('click', () => {
      const name = prompt('Name for the new colour scheme:', `${scheme().name} (copy)`);
      if (!name) return;
      sk.model.scheme = duplicateScheme(scheme(), name); changed();
    });
    $('sk-scheme-ren').addEventListener('click', () => {
      const name = prompt('Rename this colour scheme:', scheme().name);
      if (!name) return;
      let cur = sk.model.scheme; if (cur.builtin) cur = saveScheme(cur);
      cur.name = name; sk.model.scheme = saveScheme(cur); changed();
    });
    $('sk-scheme-del').addEventListener('click', () => {
      if (!confirm(`Delete the colour scheme "${scheme().name}" from this browser? This project keeps its copy until you pick another.`)) return;
      deleteScheme(scheme().id); panel();
    });
    $('sk-ratios').addEventListener('change', e => {
      const row = e.target.closest('.sk-ratio'); if (!row) return;
      const r = sk.model.ratios[row.dataset.use] || (sk.model.ratios[row.dataset.use] = { mode: 'ksf', r: 0 });
      const f = e.target.dataset.f;
      if (f === 'mode') r.mode = e.target.value; else r[f] = Number(e.target.value) || 0;
      if (f === 'r') { delete r.need; delete r.tiers; }
      sk.model.ratioSrc = { ...(sk.model.ratioSrc || { id: null }), edited: true };
      if (r.mode === 'unit' && !r.unitSf) r.unitSf = 900;
      $('sk-ratios').dataset.html = ''; changed(true);
    });
    $('dg-colors')?.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.dgk) setDg(b.dataset.dgk, b.dataset.dgc);
      if ('dgclear' in b.dataset) { before(); sk.model.paint = {}; changed(); }
    });
    $('dg-colors')?.addEventListener('change', e => { if (e.target.type === 'color') setDg(e.target.dataset.dgk, e.target.value); });
    $('sk-ratios').addEventListener('click', e => { if (e.target.closest('[data-rcode]') && sk.jur?.code) { sk.model.ratioSrc = null; applyCode(sk.jur.code); } });
    $('sk-list').addEventListener('click', e => {
      const b = e.target.closest('.sk-item'); if (!b) return;
      sk.sel = { kind: b.dataset.kind, id: b.dataset.id }; setTool('select'); draw(); panel(); card();
    });
  }

  // ---------------------------------------------------------------- outputs for the rest of the app
  /** Solids as building-like objects for the sun / shadow raster (top surface per point; courtyards open). */
  function buildings() {
    return sk.model.masses.filter(m => !info(m).sheet).map(m => {
      const I = info(m), base = I.base, [x0, y0, x1, y1] = I.bb;
      return { ring: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], massRing: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], base, top: base + I.zmax / kz(),
        roofAt: (x, y) => { const t = I.top(x, y); return t ? base + t.z / kz() : NaN; }, sketch: true };
    }).concat(sk.model.rvbs.map(o => {
      const I = rvInfo(o), [x0, y0, x1, y1] = I.bb, ring = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
      return { ring, massRing: ring, base: I.zmin, top: I.zmax, roofAt: I.roofAt, sketch: true, revit: true };
    }));
  }
  /** Solid triangles (flat [x, y, z × 3 …], native XY, output Z), a colour, block id and face per triangle, floor
   *  lines and outline edges. ex: vertical exaggeration of the 3D view (heights above each block's base are divided
   *  by it so blocks stay true-scale). */
  function tris(ex = 1) {
    const out = [], col = [], ids = [], fis = [], lines = [], edges = [];
    for (const m of sk.model.masses) { if (!builtAt(m)) continue;
      const I = info(m), c = massColor(m), lift = I.sheet ? 0.15 : 0;
      const Z = p => [p[0], p[1], I.base + p[2] / kz() / ex + lift];
      for (const t of I.tris) { out.push(...Z(m.v[t.a]), ...Z(m.v[t.b]), ...Z(m.v[t.c])); col.push(c); ids.push(m.id); fis.push(t.fi); }
      for (const pl of I.P.slice(1)) for (const [a, b] of pl.segs) lines.push(...Z([...a, pl.z]), ...Z([...b, pl.z]));
      for (const [a, b] of I.edges) edges.push(...Z(m.v[a]), ...Z(m.v[b]));
    }
    return { tris: out, colors: col, ids, fis, lines, edges };
  }
  /** Parking for 3D: stall lines, accessible stalls, islands (low planters) and drive aisles draped on the ground. */
  function parking3d() {
    const lines = [], acc = [], islands = [], drives = [], marks = [], extra = [], lotPave = [];
    /** A flat outline draped on the ground: triangles split until they follow it (≤ 8 ft sides). */
    const tess = (P, arr, lift) => {
      const maxL = 8 * perFt();
      const sub = (a, b, c, depth) => {
        const L = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
        if (L <= maxL || depth > 7) { for (const q of [a, b, c]) arr.push(q[0], q[1], zGround(q) + 0.15 + lift); return; }
        const ab = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bc = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], ca = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
        sub(a, ab, ca, depth + 1); sub(ab, b, bc, depth + 1); sub(ca, bc, c, depth + 1); sub(ab, bc, ca, depth + 1);
      };
      if (P.length >= 3) for (const [i, j, k] of ctx.triangulate(P)) sub(P[i], P[j], P[k], 0);
    };
    /** Painted items (diagram) get their own mesh and colour. */
    const own = (key, def) => { if (!diagramOn() || !sk.model.paint?.[key]) return def; const arr = []; extra.push({ tris: arr, color: resolveC(sk.model.paint[key]), role: { l: 'paving', d: 'paving', i: 'island', w: 'walk', g: 'planting' }[key[0]] }); return arr; };
    const z = (x, y) => zGround([x, y]) + 0.15;
    const curb = 0.5 * outPerFt();
    const planter = (P, out = islands) => {
      if (P.length < 3) return;
      const top = Math.max(...P.map(p => zGround(p))) + curb;
      for (const [i, j, k] of ctx.triangulate(P)) out.push(...P[i], top, ...P[j], top, ...P[k], top);
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], za = zGround(a) - 0.2, zb = zGround(b) - 0.2; out.push(...a, za, ...b, zb, ...b, top, ...a, za, ...b, top, ...a, top); }
    };
    // A strip a→b, w wide, cut into short pieces so it follows the ground.
    const drape = (a, b, w, outArr, mk = true, up = 0) => {
      const Ln = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(Ln / (8 * perFt()))), m = Math.max(1, Math.ceil(w / (8.5 * perFt())));   // pieces along, strips across
      const nx = -(b[1] - a[1]) / (Ln || 1) * w, ny = (b[0] - a[0]) / (Ln || 1) * w;
      const at = (i, j) => { const x = a[0] + (b[0] - a[0]) * i / n + nx * (0.5 - j / m), y = a[1] + (b[1] - a[1]) * i / n + ny * (0.5 - j / m); return [x, y, z(x, y) + 0.05 + up]; };
      let row = Array.from({ length: m + 1 }, (_, j) => at(0, j));
      for (let i = 0; i < n; i++) {
        const next = Array.from({ length: m + 1 }, (_, j) => at(i + 1, j));
        for (let j = 0; j < m; j++) outArr.push(...row[j], ...next[j], ...next[j + 1], ...row[j], ...next[j + 1], ...row[j + 1]);
        row = next;
        if (mk && i % 2 === 0) { const p = [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n], q = [a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n]; marks.push(...p, z(...p) + 0.12, ...q, z(...q) + 0.12); }
      }
    };
    for (const l of sk.model.lots) { if (!builtAt(l)) continue;
      const Lr = lotLayout(l);
      const P = shapeOf(l);
      tess(P, own(`l:${l.id}`, lotPave), -0.07);                 // paving, just under the stall lines
      for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; lines.push(a[0], a[1], z(...a), b[0], b[1], z(...b)); }
      for (const st of Lr.stalls) {
        const q = st.pts;
        if (st.acc) { for (const [i, j, k2] of [[0, 1, 2], [0, 2, 3]]) acc.push(...q[i], z(...q[i]), ...q[j], z(...q[j]), ...q[k2], z(...q[k2])); continue; }
        if (st.aisle) continue;
        for (const [i, j] of [[0, 3], [3, 2], [2, 1]]) lines.push(q[i][0], q[i][1], z(...q[i]), q[j][0], q[j][1], z(...q[j]));
      }
      for (const isl of Lr.islands || []) planter(islandShape(isl, l.islandR));
      if (l.setback > 0 && Lr.inner?.length > 2) for (let i = 0; i < Lr.inner.length; i++) { const a = Lr.inner[i], b = Lr.inner[(i + 1) % Lr.inner.length]; lines.push(a[0], a[1], z(...a), b[0], b[1], z(...b)); }
    }
    for (const isl of sk.model.islands) if (builtAt(isl)) planter(shapeOf(isl, 'island'), own(`i:${isl.id}`, islands));
    for (const d of sk.model.drives) { if (!builtAt(d)) continue; const out = own(`d:${d.id}`, drives); for (let i = 0; i < d.pts.length - 1; i++) drape(d.pts[i], d.pts[i + 1], (d.w || 24) * perFt(), out); const bulb = culBulb(d); if (bulb) tess(bulb, out, 0.05); const S = roadStalls(d); for (const P of S.bays) tess(P, out, 0.05); for (const m of sk.model.masses) if (m.rd === d.id) { const D = drivewayOf(m); if (D) tess(D.poly, out, 0.05); } S.stalls.forEach((q, k) => { if (S.acc?.has(k)) { for (const [i, j, k2] of [[0, 1, 2], [0, 2, 3]]) acc.push(...q[i], z(...q[i]) + 0.08, ...q[j], z(...q[j]) + 0.08, ...q[k2], z(...q[k2]) + 0.08); return; } for (const [i, j] of [[0, 3], [1, 2]]) lines.push(q[i][0], q[i][1], z(...q[i]) + 0.1, q[j][0], q[j][1], z(...q[j]) + 0.1); }); }
    const J = joins();
    for (const W of J.wedges) for (let i = 1; i < W.length - 1; i++) for (const q of [W[0], W[i], W[i + 1]]) drives.push(q[0], q[1], z(...q) + 0.05);
    // Sidewalks (draped strips) and planting beds (tessellated so they follow the ground).
    for (const w of sk.model.walks) { if (!builtAt(w)) continue;
      const arr = []; extra.push({ tris: arr, color: surfOf(w).color && !(diagramOn() && sk.model.paint?.[`w:${w.id}`]) ? surfOf(w).color : siteColor(`w:${w.id}`, 'plaza'), role: 'walk' });
      for (let i = 0; i < w.pts.length - 1; i++) drape(w.pts[i], w.pts[i + 1], (w.w || 5) * perFt(), arr, false);
    }
    for (const d of sk.model.drives) { if (!builtAt(d)) continue;
      const S = roadWalks(d); if (!S.length) continue;
      const arr = []; extra.push({ tris: arr, color: colorOf(scheme(), 'plaza'), role: 'walk' });
      for (const [a, b, ww] of S) drape(a, b, ww, arr, false);
    }
    { const pa = [], da = []; for (const m of sk.model.masses) if (builtAt(m)) for (const Q of porchesOf(m)) tess(Q.poly, Q.kind === 'porch' ? pa : da, 1.2 * outPerFt()); if (pa.length) extra.push({ tris: pa, color: '#d9c7a3', role: 'walk' }); if (da.length) extra.push({ tris: da, color: '#b08a5a', role: 'walk' }); }
    for (const pl of sk.model.plants) { if (!builtAt(pl)) continue;
      const arr = []; extra.push({ tris: arr, color: lsOf(pl).color && !(diagramOn() && sk.model.paint?.[`g:${pl.id}`]) ? lsOf(pl).color : siteColor(`g:${pl.id}`, 'green'), role: lsOf(pl).id === 'pavers' ? 'walk' : 'planting' });
      tess(shapeOf(pl), arr, 0.08);
    }
    // Curbs: 6 in wide, raised by type (drawing heights: curb & gutter 6 in, rollover 4 in, ribbon flush).
    if (sk.model.drives.length) {
      const arr = []; extra.push({ tris: arr, color: '#dedbd2', role: 'curb' });
      const u = 0.25 * perFt();
      for (const r of curbRuns()) {
        const h = ({ cg: 0.5, roll: 0.33, ribbon: 0.04 }[r.type] ?? 0.5) * outPerFt() + 0.06, A = offsetLine(r.pts, u), B = offsetLine(r.pts, -u);
        for (let i = 1; i < r.pts.length; i++) {
          const q = [A[i - 1], A[i], B[i], B[i - 1]], T = q.map(p => [...p, z(...p) + h]), G = q.map(p => [...p, z(...p) - 0.1]);
          for (const [a, b, c] of [[T[0], T[1], T[2]], [T[0], T[2], T[3]], [G[0], G[1], T[1]], [G[0], T[1], T[0]], [G[3], G[2], T[2]], [G[3], T[2], T[3]]]) arr.push(...a, ...b, ...c);
        }
      }
    }
    // Retaining walls at pad edges (side slope 0 : 1): a face from the pad to the ground 2 ft outside, both sides, a 6 in curb on top.
    const wallPads = sk.model.masses.filter(m => m.pad?.ratio === 0);
    if (wallPads.length) {
      const arr = []; extra.push({ tris: arr, color: '#b8b2a7', role: 'curb' });
      const ft = perFt(), cap = 0.5 * outPerFt();
      for (const m of wallPads) {
        const el = ctx.autoOut?.(m.id)?.el, P = padPoly(m); if (!Number.isFinite(el) || P.length < 3) continue;
        const c = [P.reduce((t, p) => t + p[0], 0) / P.length, P.reduce((t, p) => t + p[1], 0) / P.length];
        for (let i = 0; i < P.length; i++) {
          const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!(L > 0)) continue;
          let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; if (((a[0] + b[0]) / 2 - c[0]) * nx + ((a[1] + b[1]) / 2 - c[1]) * ny < 0) { nx = -nx; ny = -ny; }
          const k = Math.max(1, Math.round(L / (2 * ft))), at = t => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], zo = p => { const q = ctx.zAt(p[0] + nx * 2 * ft, p[1] + ny * 2 * ft); return Number.isFinite(q) ? q : el; };
          for (let j = 0; j < k; j++) {
            const p0 = at(j / k), p1 = at((j + 1) / k), z0 = zo(p0), z1 = zo(p1);
            const B0 = [...p0, Math.min(el, z0) - 0.2], B1 = [...p1, Math.min(el, z1) - 0.2], T0 = [...p0, Math.max(el, z0) + cap], T1 = [...p1, Math.max(el, z1) + cap];
            arr.push(...B0, ...B1, ...T1, ...B0, ...T1, ...T0, ...B0, ...T1, ...B1, ...B0, ...T0, ...T1);
          }
        }
      }
    }
    // Utilities: a coloured band on the ground along each line, a simple marker for each structure (symbols, not sizes).
    const byU = new Map(), uArr = id => { if (!byU.has(id)) { const a = []; byU.set(id, a); extra.push({ tris: a, color: utilOf(id).color, role: 'util' }); } return byU.get(id); };
    for (const l of sk.model.utils || []) if (builtAt(l)) for (let i = 0; i < l.pts.length - 1; i++) drape(...[l.pts[i], l.pts[i + 1]], 1.4 * perFt(), uArr(l.ut), false, 0.3);
    for (const r of services().runs) drape(r.a, r.b, 0.7 * perFt(), uArr(r.ut), false, 0.3);
    const prism = (c, r, h, n, arr, z0 = 0, rot = 0) => {
      const g0 = zGround(c) + z0 * outPerFt(), top = g0 + h * outPerFt(), P = Array.from({ length: n }, (_, i) => [c[0] + r * perFt() * Math.cos(rot + i / n * 2 * Math.PI), c[1] + r * perFt() * Math.sin(rot + i / n * 2 * Math.PI)]);
      for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; arr.push(...c.slice(0, 2), top, ...a, top, ...b, top, ...a, g0 - 0.5, ...b, g0 - 0.5, ...b, top, ...a, g0 - 0.5, ...b, top, ...a, top); }
    };
    for (const u of sk.model.upts || []) { if (!builtAt(u)) continue;
      const c = u.pts[0], arr = uArr(structOf(u.st).ut);
      if (u.st === 'hydrant') { prism(c, 0.45, 2.4, 8, arr); prism(c, 0.75, 0.35, 8, arr, 1.5); }
      else if (u.st === 'light') { prism(c, 0.25, 16, 6, arr); prism(c, 1.1, 0.5, 4, arr, 16, Math.PI / 4); }
      else if (u.st === 'transformer') prism(c, 2.8, 3.5, 4, arr, 0, Math.PI / 4);
      else prism(c, u.st === 'inlet' ? 2 : u.st === 'manhole' || u.st === 'stormmh' ? 1.5 : 0.8, 0.35, u.st === 'inlet' ? 4 : 12, arr);
    }
    for (const [a, b] of J.cuts) lines.push(a[0], a[1], z(...a) + 0.1, b[0], b[1], z(...b) + 0.1);
    for (const d of sk.model.drives) if (d.oneWay) for (const ar of driveArrows(d)) for (let i = 0; i < ar.length - 1; i++) { const [p, q] = [ar[i], ar[i + 1]]; lines.push(p[0], p[1], z(...p) + 0.1, q[0], q[1], z(...q) + 0.1); }
    if (lotPave.length) extra.unshift({ tris: lotPave, color: colorOf(scheme(), 'lot'), role: 'paving' });
    // Property lines (and setback lines, fainter) draped on the ground as dashes, 12 ft on / 6 ft off.
    const prop = [], propSb = [];
    const dash = (P, arr) => { const on = 12 * perFt(), off = 6 * perFt(); for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t < L; t += on + off) { const t1 = Math.min(L, t + on), n = Math.max(1, Math.ceil((t1 - t) / (4 * perFt()))); for (let k = 0; k < n; k++) { const p = [a[0] + (b[0] - a[0]) * (t + (t1 - t) * k / n) / L, a[1] + (b[1] - a[1]) * (t + (t1 - t) * k / n) / L], q = [a[0] + (b[0] - a[0]) * (t + (t1 - t) * (k + 1) / n) / L, a[1] + (b[1] - a[1]) * (t + (t1 - t) * (k + 1) / n) / L]; arr.push(p[0], p[1], zGround(p) + 0.4, q[0], q[1], zGround(q) + 0.4); } } } };
    for (const b of sk.model.bounds || []) { dash(b.pts, prop); const S = sbLine(b); if (S && S !== b.pts) dash(S, propSb); }
    return { lines, acc, islands, drives, marks, extra, prop, propSb, stripe: colorOf(scheme(), 'stripe'), accColor: colorOf(scheme(), 'accessible'), lotColor: colorOf(scheme(), 'lot'), greenColor: colorOf(scheme(), 'green') };
  }

  /**
   * What's drawn here, for Revit: blocks (true heights, by use) and the site surfaces as triangle soups —
   * { blocks: [{ id, name, use, color, v: flat [x, y, z] (native XY, output Z), f: [[a, b, c]…] }],
   *   surfaces: { paving, island, walk, planting: flat [x, y, z…] triangles }, colors: { … } }.
   */
  function exportShapes() {
    const blocks = sk.model.masses.filter(m => !info(m).sheet).map(m => {
      const I = info(m), v = [];
      for (const p of m.v) v.push(p[0], p[1], I.base + p[2] / kz());
      return { id: m.id, name: m.shared ? sharedOf(m.shared)?.name || m.shared : m.home ? `Home type ${m.home} · ${I.floors} fl` : `${useLabel(m)} block · ${I.floors} fl`, use: m.use, color: colorOf(scheme(), m.use), v, f: I.tris.map(t => [t.a, t.b, t.c]), gfa: Math.round(massGfa(m)) };
    });
    const Y = tl().y; tl().y = null; let P; try { P = parking3d(); } finally { tl().y = Y; }      // exports carry every phase, whatever year is shown
    const surfaces = { paving: [...P.drives], island: [...P.islands], walk: [], planting: [] };
    for (const x of P.extra) if (x.role !== 'util' && x.role !== 'curb') (surfaces[x.role] || surfaces.paving).push(...x.tris);
    return { blocks, surfaces, colors: { paving: colorOf(scheme(), 'lot'), island: colorOf(scheme(), 'green'), walk: colorOf(scheme(), 'plaza'), planting: colorOf(scheme(), 'green') } };
  }
  /** A polyline offset sideways by dist (native; + = left looking along it), mitred at the bends. */
  function offsetLine(P, dist) {
    const n = P.length, out = [];
    const nrm = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / L, (b[0] - a[0]) / L]; };
    for (let i = 0; i < n; i++) {
      const n0 = i > 0 ? nrm(P[i - 1], P[i]) : null, n1 = i < n - 1 ? nrm(P[i], P[i + 1]) : null;
      let m = n0 && n1 ? [n0[0] + n1[0], n0[1] + n1[1]] : (n0 || n1);
      const ml = Math.hypot(m[0], m[1]) || 1; m = [m[0] / ml, m[1] / ml];
      const k = n0 && n1 ? 1 / Math.max(0.25, m[0] * n1[0] + m[1] * n1[1]) : 1;
      out.push([P[i][0] + m[0] * dist * k, P[i][1] + m[1] * dist * k]);
    }
    return out;
  }
  /** What the Sketch draws on plan, for the proposed DXF: [{ layer, color, pts (native), closed, text?, h? }]. */
  function dxfItems() {
    const out = [], add = (layer, color, pts, closed = false, text = null) => out.push({ layer, color, pts, closed, text });
    for (const m of sk.model.masses) {
      if (info(m).sheet) continue;
      const foot = m.prm?.pts || info(m).foot; if (!foot?.length) continue;
      add('A-BLDG-PROP', 30, foot, true);
      const c = centroid(foot);
      if (m.pad) { const e = ctx.autoOut?.(m.id)?.el; add('C-PAD', 4, padPoly(m), true); if (Number.isFinite(e)) add('C-PAD-TEXT', 4, [[c[0], c[1] - 5 * perFt()]], false, `PAD EL ${e.toFixed(2)}`); }
      { const D = drivewayOf(m); if (D) add('C-PRKG-DRWY', 8, D.poly, true); }
      for (const Q of porchesOf(m)) add(Q.kind === 'porch' ? 'A-BLDG-PRCH' : 'A-BLDG-DECK', 30, Q.poly, true);
      add('A-BLDG-PROP-TEXT', 30, [c], false, m.home ? `HOME TYPE ${m.home}` : m.shared ? String(sharedOf(m.shared)?.name || m.shared).toUpperCase() : `${String(useLabel(m)).toUpperCase()} ${info(m).floors} FL`);
    }
    for (const d of sk.model.drives) {
      const w = (d.w || 24) * perFt();
      add('C-ROAD-CNTR', 2, d.pts);
      add('C-ROAD-EDGE', 8, offsetLine(d.pts, w / 2)); add('C-ROAD-EDGE', 8, offsetLine(d.pts, -w / 2));
      const bulb = culBulb(d); if (bulb) add('C-ROAD-EDGE', 8, bulb, true);
      for (const q of roadStalls(d).stalls) add('C-PRKG', 8, q, true);
      for (const [k, sg] of [['walkL', 1], ['walkR', -1]]) { const ww = (d[k] || 0) * perFt(); if (!ww) continue; if (d.culR > 0) { const S = roadWalks0({ ...d, walkL: 0, walkR: 0, [k]: d[k] }); if (S.length) { const P = [S[0][0], ...S.map(q => q[1])]; add('C-WALK', 9, offsetLine(P, ww / 2)); add('C-WALK', 9, offsetLine(P, -ww / 2)); } continue; } { const e = w / 2 + pkExt(d, k.slice(4)); add('C-WALK', 9, offsetLine(d.pts, sg * (e + 0.5 * perFt()))); add('C-WALK', 9, offsetLine(d.pts, sg * (e + 0.5 * perFt() + ww))); } }
    }
    for (const w of sk.model.walks) { const ww = (w.w || 5) * perFt(); add('C-WALK', 9, offsetLine(w.pts, ww / 2)); add('C-WALK', 9, offsetLine(w.pts, -ww / 2)); }
    for (const l of sk.model.lots) add('C-PRKG', 8, shapeOf(l), true);
    for (const b of sk.model.bounds || []) { add('C-PROP', 1, b.pts, true); const S = sbLine(b); if (S && S !== b.pts) add('C-PROP-SBCK', 1, S, true); }
    for (const i of sk.model.islands) add('L-PLNT-BED', 3, shapeOf(i, 'island'), true);
    for (const pl of sk.model.plants) { const LS = lsOf(pl); add({ bed: 'L-PLNT-BED', lawn: 'L-PLNT-TURF', pavers: 'L-SITE-PAVR', play: 'L-SITE-PLAY', dog: 'L-SITE-DOGP', garden: 'L-SITE-GRDN', rain: 'C-STRM-BIOR', meadow: 'L-PLNT-MDOW', wood: 'L-PLNT-WOOD', gather: 'L-SITE-GATH' }[LS.id], 3, shapeOf(pl), true); }
    for (const t of allWoodTrees()) { const c = t.c, r = t.D / 2 * perFt(); add('L-PLNT-TREE', 3, Array.from({ length: 24 }, (_, k) => [c[0] + r * Math.cos(k * Math.PI / 12), c[1] + r * Math.sin(k * Math.PI / 12)]), true); }
    for (const t of trees()) { const c = t.pts[0], r = t.d / 2 * perFt(); add('L-PLNT-TREE', 3, Array.from({ length: 24 }, (_, k) => [c[0] + r * Math.cos(k * Math.PI / 12), c[1] + r * Math.sin(k * Math.PI / 12)]), true); }
    const UL = { water: 'C-UTIL-WATR', sewer: 'C-UTIL-SSWR', storm: 'C-UTIL-STRM', power: 'C-UTIL-POWR', gas: 'C-UTIL-NGAS', telecom: 'C-UTIL-COMM' }, UC = { water: 5, sewer: 3, storm: 94, power: 1, gas: 2, telecom: 30 };
    for (const u of sk.model.utils || []) { const U = utilOf(u.ut); add(UL[U.id], UC[U.id], u.pts); const i = Math.floor((u.pts.length - 1) / 2), a = u.pts[i], b = u.pts[i + 1]; if (a && b) add(UL[U.id] + '-TEXT', UC[U.id], [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]], false, `${U.code}${u.size ? ` ${u.size}"` : ''}${gravity(u) ? ` ${gravity(u).slope.toFixed(2)}%  INV ${gravity(u).i0.toFixed(2)} TO ${gravity(u).i1.toFixed(2)}` : ''}`); }
    for (const r of services().runs) add(UL[r.ut] + '-SVC', UC[r.ut], [r.a, r.b]);
    for (const m of sk.model.masses) if (m.pad?.ratio === 0) add('C-WALL-RETN', 8, padPoly(m), true);
    for (const st of sk.model.upts || []) {
      const S = structOf(st.st), c = st.pts[0], r = 1.5 * perFt(), L = UL[S.ut];
      add(L, UC[S.ut], Array.from({ length: 12 }, (_, k) => [c[0] + r * Math.cos(k * Math.PI / 6), c[1] + r * Math.sin(k * Math.PI / 6)]), true);
      add(L + '-TEXT', UC[S.ut], [[c[0] + r * 1.5, c[1]]], false, S.code);
    }
    // Views: the open part of each fan, and protected trees' zones (from the app: lidar trees).
    for (const v of sk.model.views || []) { const V = viewCalc(v), a = v.pts[0]; add('L-ANNO-VIEW', 4, [a, ...V.rays.map(r => [a[0] + r.s * Math.cos(r.th), a[1] + r.s * Math.sin(r.th)])], true); add('L-ANNO-VIEW-TEXT', 4, [a], false, `VIEW ${Math.round(V.open * 100)}% OPEN`); }
    for (const z of ctx.protTrees?.() || []) add(z.hit ? 'L-PLNT-TREE-PROT-HIT' : 'L-PLNT-TREE-PROT', z.hit ? 1 : 3, Array.from({ length: 24 }, (_, k) => [z.x + z.r * Math.cos(k * Math.PI / 12), z.y + z.r * Math.sin(k * Math.PI / 12)]), true);
    if (!sk.model.dimHide) for (const o of sk.model.dims || []) {
      const G = dimGeom(o); if (!G) continue;
      for (const l of [G.e1, G.e2, G.line, ...G.ticks]) add('C-ANNO-DIMS', 7, l);
      out.push({ layer: 'C-ANNO-DIMS', color: 7, pts: [G.mid], closed: false, text: fmtDim(G.L), dir: G.dir });
    }
    return out;
  }
  /** New trees for the 3D view (same form as lidar trees): { x, y, z (ground), h (output units), r (native), sketch }. */
  function trees3d() {
    return [...trees().filter(builtAt).map(t => ({ x: t.pts[0][0], y: t.pts[0][1], z: zGround(t.pts[0]), h: t.h * outPerFt() * treeDia(t) / (t.d || 1), r: treeDia(t) / 2 * perFt(), form: t.form || 'broadleaf', sketch: true })),
      ...allWoodTrees().map(t => ({ x: t.c[0], y: t.c[1], z: zGround(t.c), h: t.h * outPerFt(), r: t.d / 2 * perFt(), form: t.form, sketch: true }))];
  }
  // ---------------------------------------------------------------- timeline: years from now
  /** { y: year shown (null = now, everything as drawn), ph: { phase: year it is built } } — all his figures. */
  const tl = () => (sk.model.tl ||= { y: null, ph: {} });
  /** Year an item is built: its phase's year (phase 1 = year 0 unless typed); null = no year given. */
  function phYear(o) { const p = phaseOf(o), y = tl().ph?.[p]; return Number.isFinite(y) ? y : p === 1 ? 0 : null; }
  /** Built by the year shown (always, with no year shown or no year for its phase). */
  function builtAt(o) { const Y = tl().y; if (Y == null) return true; const py = phYear(o); return py == null || py <= Y; }
  /** A planted tree's crown ⌀ (ft) at the year shown: from its planted ⌀ growing his ft / yr up to its mature ⌀ (its crown ⌀). */
  function treeDia(t) { t = tv(t); const Y = tl().y; if (Y == null || !(t.d0 > 0) || !(t.g > 0)) return t.d; return Math.min(t.d, t.d0 + t.g * Math.max(0, Y - (phYear(t) ?? 0))); }
  /** Trees of a woodland edge (its Trees count): spread evenly inside the area (a Halton sequence, the same spots every time),
   *  each with the area's crown ⌀ / height / form (blank: the Tree tool's 25 ft and its height rule) and growth by year. */
  const WOODC = new Map();
  function woodTrees(pl, all = false) {
    if (lsOf(pl).id !== 'wood' || !(pl.plants > 0) || (!all && !builtAt(pl))) return [];
    const P = shapeOf(pl), n = Math.min(600, Math.round(pl.plants)), sig = `${JSON.stringify(P)}|${n}`;
    let c = WOODC.get(pl.id);
    if (c?.sig !== sig) {
      const hal = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
      const pts = []; for (let i = 1; pts.length < n && i < n * 60 + 200; i++) { const x = x0 + (x1 - x0) * hal(i, 2), y = y0 + (y1 - y0) * hal(i, 3); if (inPoly(P, x, y)) pts.push([x, y]); }
      c = { sig, pts }; WOODC.set(pl.id, c);
    }
    const vw = pl.vw; pl = tv(pl); const D = pl.d > 0 ? pl.d : 25, H = pl.h > 0 ? pl.h : Math.round(Math.max(12, Math.min(80, D * 1.2))), d = treeDia({ ...pl, d: D }), r = D / 2 * perFt();
    return (vw ? c.pts.filter(q => !inViewFan(q, r)) : c.pts).map(q => ({ c: q, d, D, h: H * d / D, form: pl.form || 'broadleaf', pl }));
  }
  /** Street trees along a road (its card: every n ft, set back from the pavement edge, one side or both, a species): one every
   *  spacing from half a spacing in, skipping other roads (and 3 ft past their edge) and the cul-de-sac bulb. */
  const STRC = new Map();
  function streetTrees(d, all = false, gaps = false) {
    const S = d.stree; if (!S || !(S.oc > 0) || (!all && !builtAt(d))) return [];
    let hs = 0; for (const p of d.pts) hs = (hs * 31 + p[0] * 7 + p[1]) % 1e9;
    const key = `${sk.ver}|${tl().y}|${d.pts.length}|${hs}|${d.w}`, hit = STRC.get(d.id);
    let pos = hit?.key === key ? hit.pos : null;
    if (!pos) {
      pos = []; const ft = perFt(), w = (d.w || 24) * ft, end = d.pts.at(-1);
      const DW = sk.model.masses.map(drivewayOf).filter(q => q?.rd === d.id).map(q => q.poly);     // drives to its homes: no tree in one (or within 3 ft)
      const inDw = q => DW.some(P => inPoly(P, q[0], q[1]) || P.some((a, k) => distSeg(q, a, P[(k + 1) % P.length]) < 3 * ft));
      for (const [sd, sg] of [['L', 1], ['R', -1]]) {
        if ((S.sides || 'LR').indexOf(sd) < 0) continue;
        const off = Number.isFinite(S.off) ? S.off : (d[`walk${sd}`] || 0) + 3, e = w / 2 + pkExt(d, sd) + (0.5 + off) * ft, Ln = offsetLine(d.pts, sg * e);
        let next = S.oc * ft / 2, cum = 0, slot = 0;
        for (let i = 1; i < Ln.length; i++) {
          const a = Ln[i - 1], b = Ln[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          for (; next <= cum + L; next += S.oc * ft) {
            const t = (next - cum) / (L || 1), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
            q.k = sd + (slot++);
            if (d.culR > 0 && Math.hypot(q[0] - end[0], q[1] - end[1]) < (d.culR + 3) * ft + e - w / 2) continue;
            if (sk.model.drives.some(o => o !== d && o.pts.some((p, k) => k > 0 && distSeg(q, o.pts[k - 1], p) < ((o.w || 24) / 2 + 3) * ft))) continue;
            if (DW.length && inDw(q)) continue;
            pos.push(q);
          }
          cum += L;
        }
      }
      STRC.set(d.id, { key, pos });
    }
    const B = tv({ sp: S.sp, d: 25, form: 'broadleaf', ph: phaseOf(d) }), D = B.d > 0 ? B.d : 25, H = B.h > 0 ? B.h : Math.round(Math.max(12, Math.min(80, D * 1.2))), dd = treeDia({ ...B, d: D, sp: null });
    const sk0 = new Set(S.skip || []), vr = D / 2 * perFt(), inV = S.vw ? q => inViewFan(q, vr) : () => false;
    const keep = q => !sk0.has(q.k) && !inV(q);
    if (gaps) return pos.filter(q => !keep(q)).map(c => ({ c, k: c.k, d: dd, why: sk0.has(c.k) ? 'gap' : 'view' }));
    return pos.filter(keep).map(c => ({ c, k: c.k, d: dd, D, h: H * dd / D, form: B.form || 'broadleaf', pl: d }));
  }
  /** Inside any view fan's wedge (with r of margin): street trees set to keep views clear leave these spots open. */
  function inViewFan(q, r = 0) {
    for (const v of sk.model.views || []) {
      const [a, e] = v.pts || []; if (!a || !e) continue;
      const L = Math.hypot(e[0] - a[0], e[1] - a[1]), dx = q[0] - a[0], dy = q[1] - a[1], s = Math.hypot(dx, dy);
      if (s > L + r || s < 1e-9) continue;
      let dth = Math.atan2(dy, dx) - Math.atan2(e[1] - a[1], e[0] - a[0]); dth = Math.atan2(Math.sin(dth), Math.cos(dth));
      const half = (v.fov || 60) * Math.PI / 360;
      if (Math.abs(dth) <= half || s * Math.sin(Math.min(Math.PI / 2, Math.abs(dth) - half)) < r) return true;
    }
    return false;
  }
  /** Tree tool: a click on a street tree leaves a gap in its row; a click on a gap brings it back. true when handled. */
  function streetTreeToggle(ev) {
    const hit = (L, pad) => { let best = null; for (const d of sk.model.drives) for (const t of L(d)) { const q = scr(t.c), e = scr([t.c[0] + t.d / 2 * perFt(), t.c[1]]); if (!q || !e) continue; const r = Math.max(pad, Math.hypot(e[0] - q[0], e[1] - q[1])), s = Math.hypot(q[0] - ev.sx, q[1] - ev.sy); if (s <= r && (!best || s < best.s)) best = { d, t, s }; } return best; };
    const on = hit(d => streetTrees(d), 6), off = on ? null : hit(d => streetTrees(d, false, true).filter(t => t.why === 'gap'), 8);
    const h = on || off; if (!h) return false;
    before(); const S = h.d.stree, set = new Set(S.skip || []);
    if (on) set.add(h.t.k); else set.delete(h.t.k);
    if (set.size) S.skip = [...set]; else delete S.skip;
    sk.cardVer = (sk.cardVer || 0) + 1; changed();
    return true;
  }
  const allWoodTrees = () => [...sk.model.plants.flatMap(woodTrees), ...sk.model.drives.flatMap(d => streetTrees(d))];
  function setYear(y) { tl().y = Number.isFinite(y) ? Math.max(0, Math.min(200, y)) : null; sk.ver++; draw(); clearTimeout(sk.saveT); sk.saveT = setTimeout(save, 400); ctx.onNumbers?.(); clearTimeout(sk.softT); sk.softT = setTimeout(() => ctx.onChange?.(), 150); }
  function setPhYear(p, y) { before(); const P = tl().ph ||= {}; if (Number.isFinite(y)) P[p] = Math.max(0, Math.min(200, y)); else delete P[p]; changed(); }
  /** For the strip: homes built by the year shown / all homes. */
  function builtHomes() { const H = sk.model.masses.filter(m => m.home); return { built: H.filter(builtAt).length, all: H.length }; }
  /** A view from a spot: rays across the field of view, each clear until something rises above the line from the eye to the
   *  ground at its far end — the ground itself, a building, a new tree or an existing one kept. { rays: [{ th, s, by }], open, by: Map }. */
  const VIEWC = new WeakMap();
  function viewCalc(o) {
    const key = `${sk.ver}|${ctx.groundVer?.() || 0}|${o.pts.flat().join(',')}|${o.fov}|${o.eye}|${o.tgt}|${tl().y}`;
    const c0 = VIEWC.get(o); if (c0?.key === key) return c0;
    const [a, e] = o.pts, L = Math.hypot(e[0] - a[0], e[1] - a[1]), th0 = Math.atan2(e[1] - a[1], e[0] - a[0]), fov = (o.fov || 60) * Math.PI / 180;
    const ft = perFt(), zf = outPerFt(), z0 = zGround(a) + (o.eye ?? 5.5) * zf, N = Math.max(9, Math.min(41, Math.round((o.fov || 60) / 3) + 1)), step = Math.max(2 * ft, L / 150);
    const M = sk.model.masses.filter(builtAt).map(m => { const F = m.prm?.pts || info(m).foot; return F?.length > 2 ? { F, b: bbox(F), top: massTop(m), label: m.home ? `Home ${m.home}` : massTitle(m) } : null; }).filter(Boolean);
    const TR = [...trees().filter(builtAt).map(t => ({ x: t.pts[0][0], y: t.pts[0][1], r: treeDia(t) / 2 * ft, top: zGround(t.pts[0]) + t.h * treeDia(t) / (t.d || 1) * zf, label: 'new tree' })), ...allWoodTrees().map(t => ({ x: t.c[0], y: t.c[1], r: t.d / 2 * ft, top: zGround(t.c) + t.h * zf, label: 'woodland' })), ...(ctx.viewTrees?.() || []).map(t => ({ ...t, label: 'tree' }))];
    const rays = [], by = new Map();
    for (let i = 0; i < N; i++) {
      const th = th0 - fov / 2 + fov * i / (N - 1), c = Math.cos(th), sn = Math.sin(th), zE = zGround([a[0] + L * c, a[1] + L * sn]) + (o.tgt > 0 ? o.tgt * zf : 0);
      let hit = null, s = step;
      for (; s < L - step * 0.5 && !hit; s += step) {
        const x = a[0] + s * c, y = a[1] + s * sn, zl = z0 + (zE - z0) * s / L;
        if (zGround([x, y]) > zl + 0.05 * zf) { hit = 'ground'; break; }
        for (const m of M) if (x >= m.b[0] && x <= m.b[2] && y >= m.b[1] && y <= m.b[3] && m.top > zl && inPoly(m.F, x, y)) { hit = m.label; break; }
        if (hit) break;
        for (const t of TR) if ((x - t.x) ** 2 + (y - t.y) ** 2 < t.r * t.r && t.top > zl) { hit = t.label; break; }
        if (hit) break;
      }
      if (hit) by.set(hit, (by.get(hit) || 0) + 1);
      rays.push({ th, s: hit ? Math.min(s, L) : L, by: hit });
    }
    const open = rays.filter(r => !r.by).length / rays.length;
    const R = { key, rays, open, by, L }; VIEWC.set(o, R);
    return R;
  }
  const viewRead = V => `${Math.round(V.open * 100)}% open${V.by.size ? ` · blocked: ${[...V.by].sort((p, q) => q[1] - p[1]).slice(0, 4).map(([w, n]) => `${w}${n > 1 ? ` ×${n}` : ''}`).join(', ')}` : ''}`;
  /** A view on plan: the open part of the fan tinted, the blocked part of each ray grey, the centre line dashed. */
  function drawView(g, o, sel) {
    const V = viewCalc(o), a = o.pts[0], q0 = scr(a); if (!q0) return;
    const at = (th, s) => scr([a[0] + s * Math.cos(th), a[1] + s * Math.sin(th)]);
    const Q = V.rays.map(r => at(r.th, r.s)); if (Q.some(q => !q)) return;
    g.save();
    g.beginPath(); g.moveTo(q0[0], q0[1]); for (const q of Q) g.lineTo(q[0], q[1]); g.closePath();
    g.fillStyle = 'rgba(56,189,248,0.22)'; g.fill(); g.lineWidth = sel ? 2 : 1.2; g.strokeStyle = sel ? ORANGE : 'rgba(56,189,248,0.9)'; g.stroke();
    g.beginPath(); V.rays.forEach((r, i) => { if (!r.by) return; const e = at(r.th, V.L); if (!e) return; g.moveTo(Q[i][0], Q[i][1]); g.lineTo(e[0], e[1]); });
    g.strokeStyle = 'rgba(160,160,160,0.55)'; g.lineWidth = 1; g.setLineDash([3, 3]); g.stroke();
    const e = scr(o.pts[1]); if (e) { g.beginPath(); g.moveTo(q0[0], q0[1]); g.lineTo(e[0], e[1]); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.setLineDash([6, 4]); g.stroke(); }
    g.setLineDash([]);
    g.beginPath(); g.arc(q0[0], q0[1], 4, 0, Math.PI * 2); g.fillStyle = '#38bdf8'; g.fill(); g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.stroke();
    g.restore();
    tag(g, [q0[0], q0[1] - 12], `${Math.round(V.open * 100)}%`);
  }
  /** What a utility line runs through: protected trees' zones (count) and landscape areas (length, by kind). */
  function utilCrossings(u) {
    const P = u.pts, ft = perFt(); let trees = 0; const thru = new Map();
    for (const z of ctx.protTrees?.() || []) { let d = Infinity; for (let i = 1; i < P.length; i++) d = Math.min(d, distSeg([z.x, z.y], P[i - 1], P[i])); if (d < z.r) trees++; }
    const areas = sk.model.plants.map(pl => ({ S: shapeOf(pl), L: lsOf(pl) })).filter(a => a.S?.length > 2);
    if (areas.length) for (let i = 1; i < P.length; i++) {
      const a = P[i - 1], b = P[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / (2 * ft)));
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t; for (const A of areas) if (inPoly(A.S, x, y)) { thru.set(A.L.label, (thru.get(A.L.label) || 0) + L / n / ft); break; } }
    }
    return { trees, thru };
  }
  /** Views: [{ id, open (0–1), read }] for the strip. */
  /** Walks from each home built by the year shown (straight line from the middle of the home): to the nearest parking — a lot,
   *  a bay along a road, or its own drive (0) — and to the nearest commons: community building, pavilion, gathering space,
   *  playground, community garden or dog park. Map id → { park: { d (ft), p } | null, com: { d, p } | null }. */
  const COMMONS_LS = new Set(['gather', 'play', 'garden', 'dog']), COMMONS_SH = new Set(['community', 'pavilion']);
  /** Nearest point of the nearest commons area / building to c (straight), or null. */
  function commonsNear(c) {
    let b = null;
    const L = [...sk.model.plants.filter(p => builtAt(p) && COMMONS_LS.has(lsOf(p).id)).map(p => shapeOf(p)), ...sk.model.masses.filter(m => builtAt(m) && COMMONS_SH.has(m.shared)).map(m => m.prm?.pts || info(m).foot)];
    for (const P of L) { if (!(P?.length > 2)) continue; if (inPoly(P, c[0], c[1])) return c; for (let i = 0; i < P.length; i++) { const a = P[i], e = P[(i + 1) % P.length], dx = e[0] - a[0], dy = e[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2)), q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(c[0] - q[0], c[1] - q[1]); if (!b || d < b.d) b = { d, q }; } }
    return b?.q || null;
  }
  function walks() {
    if (sk.walkC?.ver === sk.ver && sk.walkC.y === tl().y) return sk.walkC.m;
    const ft = perFt(), near = (c, P) => { if (inPoly(P, c[0], c[1])) return { d: 0, p: c }; let b = null; for (let i = 0; i < P.length; i++) { const a = P[i], e = P[(i + 1) % P.length], dx = e[0] - a[0], dy = e[1] - a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / L2)), q = [a[0] + dx * t, a[1] + dy * t], d = Math.hypot(c[0] - q[0], c[1] - q[1]); if (!b || d < b.d) b = { d, p: q }; } return b; };
    const PK = [...sk.model.lots.filter(builtAt).map(l => shapeOf(l)), ...sk.model.drives.filter(builtAt).flatMap(d => roadStalls(d).bays)].filter(P => P?.length > 2);
    const CM = [...sk.model.plants.filter(p => builtAt(p) && COMMONS_LS.has(lsOf(p).id)).map(p => shapeOf(p)), ...sk.model.masses.filter(m => builtAt(m) && COMMONS_SH.has(m.shared)).map(m => m.prm?.pts || info(m).foot)].filter(P => P?.length > 2);
    const best = (c, L) => { let b = null; for (const P of L) { const r = near(c, P); if (r && (!b || r.d < b.d)) b = r; } return b && { d: b.d / ft, p: b.p }; };
    const out = new Map(), N = walkNet(), RP = N && netFrom(N, PK), RC = N && netFrom(N, CM);
    sk.walkF = c => ({ c, park: netWalk(N, RP, c, best(c, PK)), com: netWalk(N, RC, c, best(c, CM)) });      // the Home tool's ghost
    for (const m of sk.model.masses) {
      if (!m.home || !builtAt(m)) continue;
      const F = m.prm?.pts || info(m).foot; if (!F?.length) continue;
      const c = centroid(F), dw = drivewayOf(m);
      out.set(m.id, { c, park: dw ? { d: 0, p: c, own: true } : netWalk(N, RP, c, best(c, PK)), com: netWalk(N, RC, c, best(c, CM)) });
    }
    sk.walkC = { ver: sk.ver, y: tl().y, m: out };
    return out;
  }
  /** The walking network: sidewalks / trails and road centrelines built by the year shown, split where they cross or where an end
   *  comes within 30 ft of another line (a path meeting a road), as a graph: nodes [x, y], edges { a, b, L } (native units). */
  function walkNet() {
    const ft = perFt(), J = 30 * ft, lines = [...sk.model.walks, ...sk.model.drives].filter(o => builtAt(o) && o.pts?.length > 1).map(o => o.pts);
    if (!lines.length) return null;
    const cuts = lines.map(P => P.map((p, i) => ({ s: i, t: 0, p }))), links = [];
    const segs = []; lines.forEach((P, li) => { for (let i = 1; i < P.length; i++) segs.push({ li, i: i - 1, a: P[i - 1], b: P[i] }); });
    for (let x = 0; x < segs.length; x++) for (let y = x + 1; y < segs.length; y++) {
      const A = segs[x], B = segs[y]; if (A.li === B.li && Math.abs(A.i - B.i) < 2) continue;
      const r = [A.b[0] - A.a[0], A.b[1] - A.a[1]], q = [B.b[0] - B.a[0], B.b[1] - B.a[1]], den = r[0] * q[1] - r[1] * q[0]; if (Math.abs(den) < 1e-12) continue;
      const w = [B.a[0] - A.a[0], B.a[1] - A.a[1]], t = (w[0] * q[1] - w[1] * q[0]) / den, u = (w[0] * r[1] - w[1] * r[0]) / den;
      if (t < 0 || t > 1 || u < 0 || u > 1) continue;
      const p = [A.a[0] + r[0] * t, A.a[1] + r[1] * t]; cuts[A.li].push({ s: A.i, t, p }); cuts[B.li].push({ s: B.i, t: u, p });
    }
    lines.forEach((P, li) => { for (const e of [P[0], P.at(-1)]) { let b = null; segs.forEach(S => { if (S.li === li) return; const dx = S.b[0] - S.a[0], dy = S.b[1] - S.a[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((e[0] - S.a[0]) * dx + (e[1] - S.a[1]) * dy) / L2)), q = [S.a[0] + dx * t, S.a[1] + dy * t], d = Math.hypot(e[0] - q[0], e[1] - q[1]); if (d < J && (!b || d < b.d)) b = { d, S, t, q }; });
      if (b && b.d > 1e-6) { cuts[b.S.li].push({ s: b.S.i, t: b.t, p: b.q }); links.push([e, b.q]); } } });
    const nodes = [], key = new Map(), id = p => { const k = `${Math.round(p[0] / ft * 4)},${Math.round(p[1] / ft * 4)}`; let n = key.get(k); if (n == null) { n = nodes.length; nodes.push(p); key.set(k, n); } return n; };
    const edges = [], adj = [], add = (pa, pb) => { const a = id(pa), b = id(pb); if (a === b) return; const L = Math.hypot(pb[0] - pa[0], pb[1] - pa[1]), e = { a, b, L }; edges.push(e); (adj[a] ||= []).push(e); (adj[b] ||= []).push(e); };
    cuts.forEach(C => { C.sort((x, y) => x.s - y.s || x.t - y.t); for (let k = 1; k < C.length; k++) add(C[k - 1].p, C[k].p); });
    for (const [a, b] of links) add(a, b);
    return { nodes, edges, adj };
  }
  /** Nearest point of the network to p: { e, t (0 at e.a), q, d }. */
  function netNear(N, p) { let b = null; for (const e of N.edges) { const A = N.nodes[e.a], B = N.nodes[e.b], dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - A[0]) * dx + (p[1] - A[1]) * dy) / L2)), q = [A[0] + dx * t, A[1] + dy * t], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (!b || d < b.d) b = { e, t, q, d }; } return b; }
  /** Distances along the network from a set of target polygons (each entered from its nearest network point, every 10 ft of its edge). */
  function netFrom(N, polys) {
    if (!polys.length) return null;
    const ft = perFt(), D = new Float64Array(N.nodes.length).fill(Infinity), pre = new Array(N.nodes.length), seed = new Array(N.nodes.length), Q = [], on = new Map();
    const push = (n, d, from, sd) => { if (d < D[n]) { D[n] = d; pre[n] = from; seed[n] = sd; Q.push([d, n]); } };
    for (const P of polys) for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (10 * ft)));
      for (let j = 0; j < k; j++) { const s = [a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k], r = netNear(N, s); if (!r) continue; const o = r.d, L = r.e.L; const E = on.get(r.e) || []; E.push({ t: r.t, o, sd: { s, q: r.q } }); on.set(r.e, E); push(r.e.a, o + r.t * L, -1, { s, q: r.q }); push(r.e.b, o + (1 - r.t) * L, -1, { s, q: r.q }); }
    }
    while (Q.length) { let bi = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[bi][0]) bi = i; const [d, n] = Q[bi]; Q[bi] = Q[Q.length - 1]; Q.pop(); if (d > D[n]) continue; for (const e of N.adj[n] || []) { const m = e.a === n ? e.b : e.a; push(m, d + e.L, n, seed[n]); } }
    return { D, pre, seed, on };
  }
  /** A home's walk: along the network when there is one (from the home to its nearest point on a path, along it, then to the target),
   *  straight when that is no longer than reaching the paths. { d (ft), p (target end), route: [points] | null }. */
  function netWalk(N, R, c, straight) {
    if (!straight) return null;
    if (!N || !R) return straight;
    const ft = perFt(), h = netNear(N, c); if (!h) return straight;
    const da = R.D[h.e.a] + h.t * h.e.L, db = R.D[h.e.b] + (1 - h.t) * h.e.L, viaA = da <= db, dn = h.d + Math.min(da, db);
    if (!Number.isFinite(dn) || straight.d * ft <= h.d) return straight;
    let same = null; for (const x of R.on.get(h.e) || []) { const d = h.d + Math.abs(h.t - x.t) * h.e.L + x.o; if (d < dn && (!same || d < same.d)) same = { d, x }; }    // the target is entered from this home's own stretch of path
    if (same) return { d: Math.max(same.d / ft, straight.d), p: same.x.sd.s, route: [c, h.q, same.x.sd.q, same.x.sd.s], path: true };
    let n = viaA ? h.e.a : h.e.b; const route = [c, h.q]; let guard = 0;
    while (n != null && n >= 0 && guard++ < 10000) { route.push(N.nodes[n]); const sd = R.seed[n]; if (R.pre[n] === -1) { route.push(sd.q, sd.s); break; } n = R.pre[n]; }
    const end = route.at(-1);
    return { d: Math.max(dn / ft, straight.d), p: end, route, path: true };
  }
  /** For the strip: farthest walks over all homes (ft), and how many homes have each target at all. */
  function walkStats() {
    const W = [...walks().values()]; if (!W.length) return null;
    const P = W.filter(w => w.park), C = W.filter(w => w.com);
    if (!P.length && !C.length) return null;
    const mx = L => L.reduce((t, w) => Math.max(t, w), 0), avg = L => L.reduce((t, w) => t + w, 0) / (L.length || 1);
    return { park: P.length ? mx(P.map(w => w.park.d)) : null, com: C.length ? mx(C.map(w => w.com.d)) : null, parkAvg: P.length ? avg(P.map(w => w.park.d)) : null, comAvg: C.length ? avg(C.map(w => w.com.d)) : null, n: W.length };
  }
  function viewStats() { return (sk.model.views || []).map(v => { const V = viewCalc(v); return { id: v.id, open: V.open, read: viewRead(V) }; }); }
  /** What the plan puts inside a circle (native x, y, r): [{ kind, label }] — buildings, paving, walks, utility lines and services.
   *  For protected trees: anything built inside the protected zone. Cached per plan version; candidates found by box first. */
  function treeHits(x, y, r) {
    if (sk.thC?.ver !== sk.ver) {
      const L = [], bb = P => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [px, py] of P) { if (px < a) a = px; if (py < b) b = py; if (px > c) c = px; if (py > d) d = py; } return [a, b, c, d]; };
      const area = (kind, label, P) => { if (P?.length > 2) L.push({ kind, label, P, b: bb(P), h: 0 }); };
      const line = (kind, label, P, h) => { if (P?.length > 1) { const b = bb(P); L.push({ kind, label, P, b: [b[0] - h, b[1] - h, b[2] + h, b[3] + h], h, open: true }); } };
      const ft = perFt();
      for (const m of sk.model.masses) { area(m.home || m.shared ? 'home' : 'bldg', m.home ? `Home ${m.home}` : massTitle(m), m.prm?.pts || info(m).foot); if (m.pad) area('pad', `${massTitle(m)} pad`, padPoly(m)); const D = drivewayOf(m); if (D) area('drive', `${massTitle(m)} drive`, D.poly); for (const Q of porchesOf(m)) area('home', `Home ${m.home} ${Q.kind}`, Q.poly); }
      for (const d of sk.model.drives) {
        const nm = d.name || 'Road';
        for (let i = 0; i < d.pts.length - 1; i++) area('road', nm, lanePoly(d.pts[i], d.pts[i + 1], (d.w || 24) * ft));
        const bulb = culBulb(d); if (bulb) area('road', nm, bulb);
        for (const q of roadStalls(d).bays) area('park', `${nm} parking`, q);
        for (const [k, sd] of [['walkL', 'L'], ['walkR', 'R']]) { const ww = (d[k] || 0) * ft; if (!ww || d.culR > 0) continue; const sg = sd === 'L' ? 1 : -1, e = (d.w || 24) * ft / 2 + pkExt(d, sd) + 0.5 * ft + ww / 2; line('walk', `${nm} walk`, offsetLine(d.pts, sg * e), ww / 2); }
      }
      for (const W of joins().wedges) area('road', 'Road', W);
      for (const l of sk.model.lots) area('park', 'Parking lot', shapeOf(l));
      for (const w of sk.model.walks) line('walk', 'Walk', w.pts, (w.w || 5) * ft / 2);
      for (const u of sk.model.utils || []) line('util', `${utilOf(u.ut).code} line`, u.pts, 0);
      for (const s of services().runs) line('util', `${utilOf(s.ut).code} service`, [s.a, s.b], 0);
      sk.thC = { ver: sk.ver, L };
    }
    const out = [], p = [x, y];
    for (const o of sk.thC.L) {
      if (x < o.b[0] - r || x > o.b[2] + r || y < o.b[1] - r || y > o.b[3] + r) continue;
      let d = Infinity; const n = o.P.length;
      for (let i = 0; i < (o.open ? n - 1 : n); i++) d = Math.min(d, distSeg(p, o.P[i], o.P[(i + 1) % n]));
      if (d <= r + o.h || (!o.open && inPoly(o.P, x, y))) out.push({ kind: o.kind, label: o.label });
    }
    return out;
  }
  /** Existing trees kept from removal and checked against the plan (tree keys). */
  function protKeys() { return new Set(sk.model.tprot || []); }
  function toggleProt(keys, on) {
    const S = protKeys(), want = keys.filter(k => S.has(k) !== on); if (!want.length) return 0;
    before(); for (const k of want) on ? S.add(k) : S.delete(k); sk.model.tprot = [...S]; changed(); return want.length;
  }
  /** Parking paving (lots, drive aisles and their curb returns) and the planted areas inside it (islands, beds). */
  function pavedAreas() {
    const paved = [], keep = [], J = joins();
    for (const l of sk.model.lots) paved.push(shapeOf(l));
    for (const d of sk.model.drives) { for (let i = 0; i < d.pts.length - 1; i++) paved.push(lanePoly(d.pts[i], d.pts[i + 1], (d.w || 24) * perFt())); const bulb = culBulb(d); if (bulb) paved.push(bulb); paved.push(...roadStalls(d).bays); }
    for (const m of sk.model.masses) { const D = drivewayOf(m); if (D) paved.push(D.poly); }
    for (const W of J.wedges) paved.push(W);
    for (const i of sk.model.islands) keep.push(shapeOf(i, 'island'));
    for (const pl of sk.model.plants) keep.push(shapeOf(pl));
    for (const l of sk.model.lots) for (const isl of lotLayout(l).islands || []) keep.push(islandShape(isl, l.islandR));
    return { paved, keep };
  }
  return {
    /** Box around everything drawn (native [x0, y0, x1, y1]), or null. */
    extent() {
      const P = []; for (const k of ['lots', 'drives', 'walks', 'plants', 'islands']) for (const o of sk.model[k]) P.push(...o.pts);
      for (const m of sk.model.masses) P.push(...outline(m));
      return P.length ? bbox(P) : null;
    },
    /** Select an item ({ kind, id }) or nothing (null). */
    select(s) { sk.sel = s; draw(); panel(); card(); },
    autoGrades, trees3d, plantedCount: () => sk.model.trees.length + sk.model.plants.reduce((t, p) => t + (lsOf(p).id === 'wood' ? (p.vw ? woodTrees(p, true).length : Math.min(600, Math.round(p.plants || 0))) : 0), 0) + sk.model.drives.reduce((t, d) => t + streetTrees(d, true).length, 0), exportShapes, revit3d, pavedAreas, treeHits, protKeys, toggleProt, viewStats, walkStats, walks, setYear, setPhYear, builtHomes, timeline: () => tl(), quantities, dxfItems, imperviousSf, openSf, phases, phaseOf,
    get phaseView() { return !!sk.phView; }, set phaseView(v) { sk.phView = !!v; draw(); },
    /** Rational Method inputs (the user's own): { ci, cp, i } — C for hard surface, C for the rest, intensity in/hr. */
    get runoff() { return sk.model.runoff || {}; },
    setRunoff(r) { sk.model.runoff = r; save(); ctx.onChange?.(); },
    get costs() { return sk.model.costs || {}; },
    /** The user's cost table (and contingency %), kept with the project. */
    /** On / off choices for the site design's components in the take-off (earth, pond, dwall, swale): { cat: { id: bool } }. */
    get dzComp() { return sk.model.dzComp || {}; }, setDzComp(cat, id, on) { const c = sk.model.dzComp ||= {}; (c[cat] ||= {})[id] = on; save(); ctx.onChange?.(); },
    setCosts(costs, cont) { sk.model.costs = costs; if (cont !== undefined) sk.model.contingency = cont; save(); ctx.onChange?.(); },
    /** His service lives (years) by cost key — none ship. */
    get lives() { return sk.model.lives || {}; },
    setLives(L) { sk.model.lives = L; save(); ctx.onChange?.(); },
    get contingency() { return Number.isFinite(sk.model.contingency) ? sk.model.contingency : null; },
    /** What the sketch shows, for an image legend: [{ label, color }]. */
    legendItems() {
      const d = dgs(), S = scheme(), out = [], M = sk.model;
      const used = [...new Set(M.masses.map(m => m.use))];
      if (used.length) {
        if (diagramOn() && d.mass && d.mass !== 'use') out.push({ label: 'New buildings', color: d.mass });
        else for (const u of used) out.push({ label: S.uses.find(x => x.key === u)?.label || u, color: colorOf(S, u) });
      }
      if (M.rvbs.length) out.push({ label: 'Building from Revit', color: '#94a3b8' });
      if (M.lots.length || M.drives.length) out.push({ label: 'Parking and drives', color: colorOf(S, 'lot') });
      if (M.walks.length) out.push({ label: 'Sidewalks / hardscape', color: colorOf(S, 'plaza') });
      if (M.islands.length || M.plants.length) out.push({ label: 'Planting / green space', color: colorOf(S, 'green') });
      if (M.trees.length) out.push({ label: 'New trees', color: '#3f8a4a' });
      return out;
    },
    /** A building from Revit replaces the one sent before (one per site for now). */
    setRevitBuilding(o) { before(); const prev = sk.model.rvbs[0]; if (prev) o.use = prev.use || o.use; sk.model.rvbs = [o]; sk.rvCache?.clear(); sk.sel = { kind: 'revit', id: o.id }; changed(); },
    /** The drawn plan (everything undoable) as a JSON string, for options / iterations. */
    getPlan: () => snapshot(),
    /** Area inside the property lines (sf); 0 with none. */
    boundSf: () => boundSf(),
    /** The toolbar layout of the Sketch or Planning tab (tools in groups); rebuilds the bar, keeps the tool if it is on it. */
    setLayout(lay, plan) { sk.layout = lay; sk.plan = !!plan; cardEl.dataset.sig = ''; if (sk.set === 'sketch') { if (!inBar(sk.tool)) sk.tool = 'select'; buildBar(); setTool(sk.tool); } },
    /** The Planning toolset is on (else Sketch's). */
    get plan() { return sk.plan; },
    setTool: t => setTool(t),
    undo: () => doUndo(), redo: () => doRedo(), canUndo: () => sk.undo.length > 0, canRedo: () => sk.redo.length > 0,
    toolList: () => TOOLS,
    get tool() { return sk.tool; },
    /** Replace the drawn plan (undoable). null → empty plan. */
    setPlan(s) { before(); restore(s || JSON.stringify({})); },
    get version() { return sk.ver; },
    get model() { return sk.model; },
    onSite,
    /** on: the Sketch or Diagram tab is showing; set: which toolset ('sketch' | 'diagram'). */
    setActive(on, set = 'sketch') {
      if (on && set !== sk.set) { sk.set = set; sk.sel = null; sk.tool = 'select'; buildBar(); }
      sk.active = on; if (map.boxZoom) map.boxZoom[on ? 'disable' : 'enable']();     // Shift+drag is the group box here
      canvas.hidden = !visible(); bar.hidden = !on || !sk.site;
      if (!on) { sk.draw = null; sk.op = null; sk.hov = null; cardEl.hidden = true; map.getContainer().classList.remove('sk-drawing'); sk.v3?.el.classList.remove('sk-drawing'); sk.v3?.sketchNav(false); }
      else setTool(sk.tool);
      draw(); card(); panel();
    },
    attach3d,
    redraw() { draw(); card(); },
    /** The selected storm line's inlets as a drainage target (for the tint on the plan), or null. */
    selDrain() { return drainTarget(sk.sel?.kind, findSel()); },
    /** Every storm line's inlets and every rain garden, as drainage targets (Drainage areas layer). */
    drainTargets() { return [...(sk.model.utils || []).map(u => drainTarget('util', u)), ...(sk.model.plants || []).map(o => drainTarget('plant', o))].filter(Boolean); },
    /** Storm lines with his n and inlets on them: drainage target + full capacity, for the Carried check. */
    drainChecks() { const out = []; for (const u of sk.model.utils || []) { const T = inletTarget(u), F = T && pipeFull(u, gravity(u)); if (F) out.push({ ...T, full: F.Q, name: `Storm ${fmtLen(lenOf(u.pts))}` }); } return out; },
    openByType, buildings, tris, parking3d, stats, wirePanel, panel, info, notes3d,
    get diagram() { return diagramOn(); },
    /** Diagram colours for the rest of the app: fill(kind 'b' | 't', key) → hex (paint, else the category default). */
    dgColors: () => ({ bldg: dgs().bldg, tree: dgs().tree, fill: (k, key) => paintOr(`${k}:${key}`),
      painted: (k, key) => { const p = sk.model.paint?.[`${k}:${key}`]; return p ? resolveC(p) : null; } }),
    setShowLabels(on) { sk.showLabels = on; draw(); },
    /** The overlay canvas (labels, plan drawing) for image export. */
    overlay: () => { draw(); return canvas; },
    /** The plan as drawn with nothing selected (for pictures): a copy, then the selection is drawn back. */
    overlayClean() {
      const sel = sk.sel, sel2 = sk.sel2, hov = sk.hov; if (!sel && !hov) { draw(); return canvas; }
      sk.sel = null; sk.sel2 = null; sk.hov = null; draw();
      const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; c.getContext('2d').drawImage(canvas, 0, 0);
      sk.sel = sel; sk.sel2 = sel2; sk.hov = hov; draw(); return c;
    },
    hasContent: () => sk.model.masses.length + sk.model.lots.length + sk.model.islands.length + sk.model.drives.length > 0,
    refreshVisibility() { canvas.hidden = !visible(); draw(); },
    /** The Sketch's grid, shared with the Site design tools. */
    fitBar: el => fitBar(el),
    get grid() { return !!sk.grid; }, gridPt: p => gridPt(p), toggleGrid() { setGrid(!sk.grid); },
    /** The item at a point of the plan ({ kind, id }) or null — for a click in Site design that lands on the sketch. */
    pickAt(sx, sy, xy) { const s0 = sk.sel; sk.sel = null; try { const h = hit({ sx, sy, xy, at: () => xy }); return h && h.kind !== 'dim' ? { kind: h.kind, id: h.id } : null; } catch { return null; } finally { sk.sel = s0; } },
    _sk: sk, _perFt: () => perFt(), _scr: p => scr(p), _measure: measure, _drivewayOf: drivewayOf, _porchesOf: porchesOf,
  };
}
