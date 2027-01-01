// Site design: proposed surface = existing grid + brush layer + editable features (pads, walls, slope runs).
// Features stay editable: the surface is rebuilt from them whenever anything changes. Nothing is baked in.
// XY are native State Plane units of the site's grid; Z and all heights/elevations are output units (ft or m).
// `k` (in feature params) = output units per native XY unit.

/** Brush weight for normalized distance d (0 centre .. 1 edge); `soft` 0 = hard edge, 1 = fully feathered. */
export function falloff(d, soft) {
  if (d >= 1) return 0;
  const h = 1 - Math.max(0.02, Math.min(1, soft));
  if (d <= h) return 1;
  const t = (d - h) / (1 - h);
  return 0.5 * (1 + Math.cos(Math.PI * t));
}

let nextId = 1;
export const FEATURE_NAMES = { pad: 'Pad', wall: 'Wall', slope: 'Slope', swale: 'Swale' };

export class Design {
  /** grid: {x0, y0, s, nx, ny, z} existing surface (left untouched). */
  constructor(grid) {
    this.g = grid;
    const n = grid.nx * grid.ny;
    this.brush = new Float32Array(n);         // sculpted change (brushes)
    this.delta = new Float32Array(n);         // total change = brush + features
    this.z = Float32Array.from(grid.z);       // proposed = existing + delta
    this.features = [];                       // [{id, type, geom, p, out}]
    this.auto = [];                           // grading that follows Sketch items (setAuto): lots, roads, building pads
    this.autoOut = new Map();                 // id → { el, slope, z0, z1 } as graded
    this.treesOut = new Set();                // existing trees removed by hand (tree keys "x,y")
    this.treesKeep = new Set();               // trees kept even though the grade changes under them
    this.bldgOut = new Set();                 // existing buildings removed (building keys "x,y")
    this.undo = [];
    this.redo = [];
    this.stroke = null;
    this.stale = false;                       // features need re-applying after brush edits
    this.version = 0;
    this.dirty = null;
    let lo = Infinity, hi = -Infinity;
    for (const v of grid.z) { if (v < lo) lo = v; if (v > hi) hi = v; }
    this.zRange = [lo, hi];
  }

  // Whether the brush layer holds any change: cached (a full scan of the layer is ~1M cells on a big site).
  get changed() {
    return this.auto.length > 0 || this._own;
  }
  /** Graded by hand here (brush or features), apart from what follows the sketch. */
  get _own() {
    if (this.features.length) return true;
    if (this._bnz === undefined || this._bnzOf !== this.brush) { this._bnz = this.brush.some(v => v !== 0); this._bnzOf = this.brush; }
    return this._bnz;
  }
  /** Anything in the design: grading, or trees removed / kept. */
  get edited() { return this._own || this.treesOut.size > 0 || this.treesKeep.size > 0 || this.bldgOut.size > 0; }
  _trees(saved) { this.treesOut = new Set(saved?.treesOut || []); this.treesKeep = new Set(saved?.treesKeep || []); this.bldgOut = new Set(saved?.bldgOut || []); }
  grid() { return { ...this.g, z: this.z }; }

  _markDirty(i0, j0, i1, j1) {
    const u = (d) => d ? { i0: Math.min(d.i0, i0), j0: Math.min(d.j0, j0), i1: Math.max(d.i1, i1), j1: Math.max(d.j1, j1) } : { i0, j0, i1, j1 };
    this.dirty = u(this.dirty);          // for the cut/fill picture
    this.cdirty = u(this.cdirty);        // for the contours (taken separately)
  }
  /** Grid nodes changed since the last call (for redrawing contours only there), or null. */
  takeContourDirty() { const d = this.cdirty; this.cdirty = null; return d; }
  _allDirty() { this._markDirty(0, 0, this.g.nx - 1, this.g.ny - 1); this.version++; }

  /** Bilinear sample of an array on the grid at native (x, y); NaN outside. */
  sample(arr, x, y) {
    const { x0, y0, s, nx, ny } = this.g;
    const fx = (x - x0) / s, fy = (y - y0) / s;
    const i = Math.floor(fx), j = Math.floor(fy);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= ny - 1) return NaN;
    const tx = fx - i, ty = fy - j, k = j * nx + i;
    return (arr[k] * (1 - tx) + arr[k + 1] * tx) * (1 - ty) + (arr[k + nx] * (1 - tx) + arr[k + nx + 1] * tx) * ty;
  }
  existingAt(x, y) { return this.sample(this.g.z, x, y); }
  proposedAt(x, y) { return this.sample(this.z, x, y); }

  // ----- Undo (snapshots of brush layer + features) -----
  _snap() { return { b: Float32Array.from(this.brush), f: JSON.stringify(this.features.map(({ out, ...r }) => r)), to: [...this.treesOut], tk: [...this.treesKeep], bo: [...this.bldgOut] }; }
  checkpoint() {
    this.undo.push(this._snap());
    if (this.undo.length > 30) this.undo.shift();
    this.redo = [];
  }
  _restore(s) { this.brush = Float32Array.from(s.b); this.features = JSON.parse(s.f); this._trees({ treesOut: s.to, treesKeep: s.tk, bldgOut: s.bo }); this.treeVer = (this.treeVer || 0) + 1; this.rebuild(); }
  doUndo() { if (!this.undo.length) return false; this.redo.push(this._snap()); this._restore(this.undo.pop()); return true; }
  doRedo() { if (!this.redo.length) return false; this.undo.push(this._snap()); this._restore(this.redo.pop()); return true; }
  reset() {
    if (!this.edited) return false;
    this.checkpoint();
    this.brush.fill(0); this.features = []; this._trees(null); this.treeVer = (this.treeVer || 0) + 1;
    this.rebuild();
    return true;
  }

  // ----- Saving -----
  /**
   * Restore a design saved on a different (overlapping) grid: features carry over as-is (they are in State Plane
   * coordinates); the brush layer is resampled bilinearly onto this grid (0 where the old grid didn't reach).
   * oldGrid: { x0, y0, s, nx, ny }.
   */
  loadResampled(saved, oldGrid) {
    const ob = saved?.brush || saved?.delta || saved;
    if (!ob || ob.length !== oldGrid.nx * oldGrid.ny) return false;
    const { x0, y0, s, nx, ny } = this.g;
    const B = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const fx = (x0 + i * s - oldGrid.x0) / oldGrid.s, fy = (y0 + j * s - oldGrid.y0) / oldGrid.s;
      const ii = Math.floor(fx), jj = Math.floor(fy);
      if (ii < 0 || jj < 0 || ii >= oldGrid.nx - 1 || jj >= oldGrid.ny - 1) continue;
      const tx = fx - ii, ty = fy - jj, k = jj * oldGrid.nx + ii;
      const v = (ob[k] * (1 - tx) + ob[k + 1] * tx) * (1 - ty) + (ob[k + oldGrid.nx] * (1 - tx) + ob[k + oldGrid.nx + 1] * tx) * ty;
      if (Number.isFinite(v)) B[j * nx + i] = v;
    }
    this.brush = B;
    this.features = saved.v === 2 ? (saved.features || []) : [];
    this._trees(saved);
    for (const f of this.features) nextId = Math.max(nextId, (f.id || 0) + 1);
    this.rebuild();
    return true;
  }

  serialize() { return { v: 2, brush: this.brush, features: this.features.map(({ out, ...r }) => r), treesOut: [...this.treesOut], treesKeep: [...this.treesKeep], bldgOut: [...this.bldgOut] }; }
  /** Restore { brush, features } (v2) or a bare delta array (older saves). */
  load(saved) {
    const b = saved?.brush || saved?.delta || saved;
    if (!b || b.length !== this.brush.length) return false;
    this.brush = Float32Array.from(b);
    this.features = saved.v === 2 ? (saved.features || []) : [];
    this._trees(saved);
    for (const f of this.features) nextId = Math.max(nextId, (f.id || 0) + 1);
    this.rebuild();
    return true;
  }

  // ----- Brushes (edit the brush layer) -----
  /** tool: 'raise' | 'lower' | 'flatten' | 'smooth'. p: { amount, target, soft, radius (native), strength } */
  begin(tool, p) {
    this.checkpoint();
    this.stroke = { tool, p, start: Float32Array.from(this.brush), w: new Float32Array(this.brush.length), hit: false };
  }

  dab(cx, cy) {
    const st = this.stroke;
    if (!st) return;
    const { x0, y0, s, nx, ny } = this.g;
    const R = st.p.radius;
    const i0 = Math.max(0, Math.floor((cx - R - x0) / s)), i1 = Math.min(nx - 1, Math.ceil((cx + R - x0) / s));
    const j0 = Math.max(0, Math.floor((cy - R - y0) / s)), j1 = Math.min(ny - 1, Math.ceil((cy + R - y0) / s));
    if (i0 > i1 || j0 > j1) return;
    const E = this.g.z, B = this.brush, W = st.w, S = st.start, soft = st.p.soft;
    const plain = !this.features.length && !this.auto.length;
    if (st.tool === 'smooth') {
      // Blend each node toward the mean of its 3x3 neighbourhood (existing + brush).
      const k = Math.max(0.05, Math.min(1, st.p.strength ?? 0.5));
      const r0 = Math.max(0, j0 - 1), r1 = Math.min(ny - 1, j1 + 1);
      const src = new Float32Array((r1 - r0 + 1) * nx);
      for (let j = r0; j <= r1; j++) for (let i = 0; i < nx; i++) src[(j - r0) * nx + i] = E[j * nx + i] + B[j * nx + i];
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const w = falloff(Math.hypot(x0 + i * s - cx, y0 + j * s - cy) / R, soft) * k;
        const idx = j * nx + i;
        if (!w || Number.isNaN(E[idx])) continue;
        let acc = 0, n = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < r0 || ii >= nx || jj > r1) continue;
          const v = src[(jj - r0) * nx + ii];
          if (!Number.isNaN(v)) { acc += v; n++; }
        }
        if (!n) continue;
        const cur = E[idx] + B[idx];
        B[idx] = cur + (acc / n - cur) * w - E[idx];
        if (plain) { this.delta[idx] = B[idx]; this.z[idx] = E[idx] + B[idx]; }
      }
    } else {
      const amt = st.p.amount || 0, T = st.p.target;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const w = falloff(Math.hypot(x0 + i * s - cx, y0 + j * s - cy) / R, soft);
        const idx = j * nx + i;
        if (w <= W[idx] || Number.isNaN(E[idx])) continue;
        W[idx] = w;
        let d;
        if (st.tool === 'raise') d = S[idx] + amt * w;
        else if (st.tool === 'lower') d = S[idx] - amt * w;
        else d = S[idx] + ((T - E[idx]) - S[idx]) * w;
        B[idx] = d;
        if (plain) { this.delta[idx] = d; this.z[idx] = E[idx] + d; }
      }
    }
    st.hit = true;
    this._bnz = undefined;
    if (plain) { this._markDirty(i0, j0, i1, j1); this.version++; } else this.stale = true;
  }

  end() {
    const st = this.stroke;
    this.stroke = null;
    if (!st) return false;
    if (!st.hit) { this.undo.pop(); return false; }
    if (this.stale) this.rebuild();
    return true;
  }

  // ----- Features -----
  addFeature(type, geom, p) {
    this.checkpoint();
    const f = { id: nextId++, type, geom, p };
    this.features.push(f);
    this.rebuild();
    return f;
  }
  feature(id) { return this.features.find(f => f.id === id); }
  /** Change a feature's geometry and/or params. Call checkpoint() first when starting an edit gesture. */
  updateFeature(id, patch) {
    const f = this.feature(id);
    if (!f) return null;
    if (patch.geom) f.geom = { ...f.geom, ...patch.geom };
    if (patch.p) f.p = { ...f.p, ...patch.p };
    this.rebuild();
    return f;
  }
  removeFeature(id) {
    const i = this.features.findIndex(f => f.id === id);
    if (i < 0) return false;
    this.checkpoint();
    this.features.splice(i, 1);
    this.rebuild();
    return true;
  }

  /**
   * Grading that belongs to Sketch items — not listed, not undone here, not saved with the design: the Sketch hands the
   * whole list over whenever it changes. Returns false when nothing changed.
   * { id, type: 'lot', poly, max, ratio } plane fitted to the ground, no steeper than max;
   * { id, type: 'road', pts, half, bulb (native radius or 0), max, ratio } profile that balances cut and fill, no steeper than max;
   * { id, type: 'pad', poly, el (null = the average ground under it), ratio } level. Native XY; max as a fraction; ratio H:V.
   */
  setAuto(list, k) {
    const key = JSON.stringify(list);
    if (key === (this.autoKey ?? '[]')) return false;
    this.autoKey = key; this.auto = list; this.autoK = k;
    this.rebuild();
    return true;
  }
  _auto(D) {
    this.autoOut = new Map();
    const { x0, y0, s, nx, ny } = this.g, E = this.g.z, K = this.autoK, n = nx * ny;
    const lock = new Uint8Array(n);                       // nodes on something already graded
    const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    const [lo, hi] = this.zRange;
    for (const stage of [['lot', 'road'], ['pad']]) {
      const items = this.auto.filter(o => stage.includes(o.type)); if (!items.length) continue;
      const G = Float32Array.from(D), g = k => E[k] + G[k], gAt = (x, y) => this.sample(E, x, y) + this.sample(G, x, y);
      const Z = new Map(), shapes = [];                   // Z: node → graded level
      for (const o of stage[0] === 'lot' ? [...items.filter(q => q.type === 'lot'), ...items.filter(q => q.type === 'road')] : items) {
        let S = null;
        if (o.type === 'road') S = this._autoRoad(o, gAt, Z, K);
        else {
          const xs = o.poly.map(p => p[0]), ys = o.poly.map(p => p[1]), bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
          const cx = (bb[0] + bb[2]) / 2, cy = (bb[1] + bb[3]) / 2;
          // Ground under the outline, sampled finer than the grid for small footprints.
          const m = 12, A = [0, 0, 0, 0, 0, 0, 0, 0, 0]; let c = 0;
          for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
            const x = bb[0] + (i + 0.5) / m * (bb[2] - bb[0]), y = bb[1] + (j + 0.5) / m * (bb[3] - bb[1]); if (!inside(o.poly, x, y)) continue;
            const z = gAt(x, y); if (!Number.isFinite(z)) continue;
            const u = x - cx, v = y - cy; c++; A[0] += u; A[1] += v; A[2] += z; A[3] += u * u; A[4] += u * v; A[5] += v * v; A[6] += u * z; A[7] += v * z;
          }
          if (!c && !Number.isFinite(o.el)) continue;
          let gx = 0, gy = 0; const mu = c ? A[0] / c : 0, mv = c ? A[1] / c : 0, mz = c ? A[2] / c : 0;
          if (o.type === 'lot' && c > 3) {
            const uu = A[3] - c * mu * mu, uv = A[4] - c * mu * mv, vv = A[5] - c * mv * mv, uz = A[6] - c * mu * mz, vz = A[7] - c * mv * mz, det = uu * vv - uv * uv;
            if (Math.abs(det) > 1e-9) { gx = (uz * vv - vz * uv) / det; gy = (vz * uu - uz * uv) / det; }
            const sl = Math.hypot(gx, gy) / K; if (sl > o.max) { gx *= o.max / sl; gy *= o.max / sl; }
          }
          const e0 = o.type === 'pad' && Number.isFinite(o.el) ? o.el : mz, zp = (x, y) => e0 + gx * (x - cx - mu) + gy * (y - cy - mv);
          const near = (x, y) => { let b = null; const P = o.poly; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const dx = P[i][0] - P[j][0], dy = P[i][1] - P[j][1], L2 = dx * dx + dy * dy, t = L2 ? Math.max(0, Math.min(1, ((x - P[j][0]) * dx + (y - P[j][1]) * dy) / L2)) : 0, X = P[j][0] + t * dx, Y = P[j][1] + t * dy, d = (X - x) ** 2 + (Y - y) ** 2; if (!b || d < b.d) b = { d, X, Y }; } return { d: Math.sqrt(b.d), z: zp(b.X, b.Y) }; };
          S = { bb, at: (x, y) => (inside(o.poly, x, y) ? { d: 0, z: zp(x, y) } : near(x, y)), zmin: Math.min(...o.poly.map(p => zp(...p))), zmax: Math.max(...o.poly.map(p => zp(...p))), out: { el: zp(cx + mu, cy + mv), slope: Math.hypot(gx, gy) / K } };
        }
        if (!S) continue;
        this.autoOut.set(o.id, S.out); shapes.push({ o, S });
        this._forBox(S.bb[0], S.bb[1], S.bb[2], S.bb[3], (k, x, y) => { if (lock[k] || (o.type === 'road' && Z.has(k))) return; const q = S.at(x, y); if (!q.d) Z.set(k, q.z); });
      }
      // Side slopes out to the ground from every edge; where two meet, the nearer one holds. Each box grows only until
      // the ground all along its rim is back inside the daylight cone.
      const nd = new Map();                                // node → { z, e, r } of the nearest edge
      const cur = new Map(), cl = (z, w) => Math.max(w.z - w.e / w.r, Math.min(w.z + w.e / w.r, z));
      for (const { o, S } of shapes) {
        const [a, b, c, d] = S.bb, far = (hi - lo + 60) * o.ratio / K, slack = (x, y) => Math.hypot(Math.max(a - x, 0, x - c), Math.max(b - y, 0, y - d)) * K / o.ratio;
        const clear = (x, y) => { const i = Math.round((x - x0) / s), j = Math.round((y - y0) / s); if (i < 0 || j < 0 || i >= nx || j >= ny) return true; const z = g(j * nx + i), h = slack(x, y); return !(z === z) || (z >= S.zmax - h && z <= S.zmin + h); };
        let reach = 30 / K;
        while (reach < far) {
          let ok = true; const X0 = a - reach, Y0 = b - reach, X1 = c + reach, Y1 = d + reach;
          for (let x = X0; ok && x <= X1 + s; x += s) ok = clear(x, Y0) && clear(x, Y1);
          for (let y = Y0; ok && y <= Y1 + s; y += s) ok = clear(X0, y) && clear(X1, y);
          if (ok) break; reach *= 1.6;
        }
        reach = Math.min(reach, far);
        this._forBox(a - reach, b - reach, c + reach, d + reach, (k, x, y) => {
          if (lock[k] || Z.has(k)) return;
          const z0 = cur.get(k) ?? g(k), h = slack(x, y);
          if (h > 0 && z0 >= S.zmax - h && z0 <= S.zmin + h) return;                  // inside the cone whatever the edge's level
          const q = S.at(x, y), me = { z: q.z, e: q.d * K, r: o.ratio }, was = nd.get(k);
          let z = cl(z0, me); if (z === z0 && !was) return;
          if (was && was.e < me.e) z = cl(z, was); else nd.set(k, me);
          cur.set(k, z);
        });
      }
      for (const [k, z] of cur) D[k] = z - E[k];
      for (const [k, z] of Z) { D[k] = z - E[k]; lock[k] = 1; }
    }
  }
  /** Road profile: midway between the lowest line above and the highest line below the ground that keep to the maximum grade, eased, and tied to anything already graded where it crosses. */
  _autoRoad(o, gAt, Z, K) {
    const P = Design.measure(o.pts), { x0, y0, s, nx, ny } = this.g; if (P.pts.length < 2) return null;
    const n = Math.max(2, Math.ceil(P.len / Math.max(s / 2, P.len / 3000))), st = P.len / n, m = o.max * st * K, z = new Float64Array(n + 1), pin = [];
    let seg = 1, have = false;
    for (let i = 0; i <= n; i++) {
      const sv = Math.min(P.len, i * st); while (seg < o.pts.length - 1 && P.cum[seg] < sv) seg++;
      const a = o.pts[seg - 1], b = o.pts[seg], L = (P.cum[seg] - P.cum[seg - 1]) || 1, t = (sv - P.cum[seg - 1]) / L, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      z[i] = gAt(x, y); if (Number.isFinite(z[i])) have = true;
      const k = Math.round((y - y0) / s) * nx + Math.round((x - x0) / s), zz = Z.get(k); if (zz !== undefined) pin.push([i, zz]);
    }
    if (!have) return null;
    for (let i = 1; i <= n; i++) if (!Number.isFinite(z[i])) z[i] = z[i - 1];
    for (let i = n - 1; i >= 0; i--) if (!Number.isFinite(z[i])) z[i] = z[i + 1];
    const U = Float64Array.from(z), W = Float64Array.from(z);
    for (let i = 1; i <= n; i++) { U[i] = Math.max(U[i], U[i - 1] - m); W[i] = Math.min(W[i], W[i - 1] + m); }
    for (let i = n - 1; i >= 0; i--) { U[i] = Math.max(U[i], U[i + 1] - m); W[i] = Math.min(W[i], W[i + 1] + m); }
    const p0 = U.map((u, i) => (u + W[i]) / 2);
    const h0 = Math.max(1, Math.round((o.ease || 20 / K) / st));   // eased over ± 20 ft, so grade breaks aren't sharp
    // Two passes of a running mean (prefix sums): each grade break becomes a parabola-like vertical curve about 2·(2h+1) steps long.
    // Past each end the line runs on at its end grade (odd reflection), so the ends are eased like the middle and keep their level.
    const ease = h => { const H = 2 * h + 2, N = n + 1 + 2 * H; let a = new Float64Array(N); for (let i = 0; i < N; i++) { const j = i - H; a[i] = j < 0 ? 2 * p0[0] - p0[Math.min(n, -j)] : j > n ? 2 * p0[n] - p0[Math.max(0, 2 * n - j)] : p0[j]; }
      for (let r = 0; r < 2; r++) { const S = new Float64Array(N + 1); for (let i = 0; i < N; i++) S[i + 1] = S[i] + a[i]; const q = Float64Array.from(a); for (let i = h; i < N - h; i++) q[i] = (S[i + h + 1] - S[i - h]) / (2 * h + 1); a = q; }
      return a.slice(H, H + n + 1); };
    let p = ease(h0);
    if (Number.isFinite(o.el0)) pin.push([0, o.el0]);       // typed end elevations hold (as near as the slope limit allows)
    if (Number.isFinite(o.el1)) pin.push([n, o.el1]);
    for (const [x, y, v] of o.elMid || []) if (Number.isFinite(v)) pin.push([Math.max(0, Math.min(n, Math.round(P.at(x, y).s / st))), v]);   // typed at a bend
    if (o.bulb) {                                           // a cul-de-sac is level: the road reaches its rim at that level
      const i0 = Math.max(0, Math.ceil(n - o.bulb / st)), was = pin.filter(q => q[0] >= i0); let v = 0;
      if (was.length) v = was[0][1]; else { for (let i = i0; i <= n; i++) v += p[i]; v /= n - i0 + 1; }
      for (let i = i0; i <= n; i++) pin.push([i, v]);
    }
    let lo = null, hi = null;
    if (pin.length) { lo = new Float64Array(n + 1).fill(-Infinity); hi = new Float64Array(n + 1).fill(Infinity); for (const [i, v] of pin) { lo[i] = hi[i] = v; } for (let i = 1; i <= n; i++) { lo[i] = Math.max(lo[i], lo[i - 1] - m); hi[i] = Math.min(hi[i], hi[i - 1] + m); } for (let i = n - 1; i >= 0; i--) { lo[i] = Math.max(lo[i], lo[i + 1] - m); hi[i] = Math.min(hi[i], hi[i + 1] + m); } }
    const clamp = a => { if (lo) for (let i = 0; i <= n; i++) a[i] = lo[i] <= hi[i] ? Math.max(lo[i], Math.min(hi[i], a[i])) : (lo[i] + hi[i]) / 2; return a; };
    // Vertical curves: the least K (horizontal length per 1 % change of grade) over crests and sags, measured over the interior stations.
    const D = st * K, kOf = a => { let kc = Infinity, ks = Infinity; for (let i = 1; i < n; i++) { const dg = (a[i + 1] - 2 * a[i] + a[i - 1]) / D * 100; if (Math.abs(dg) < 1e-9) continue; const k = D / Math.abs(dg); if (dg < 0) { if (k < kc) kc = k; } else if (k < ks) ks = k; } return [kc, ks]; };
    const want = [o.kc > 0 ? o.kc : 0, o.ks > 0 ? o.ks : 0];
    let kk; p = clamp(p); kk = kOf(p);
    // A typed least K: lengthen the curves that fall short — only there. The profile eased at ± 20 ft (A) holds wherever it meets K; around
    // each short station it gives way, over a smooth blend, to the same profile eased longer (B), lengthened step by step until both are met
    // (or a curve would span a third of the road). Stations short after a step join the stretches taken from B.
    const A = p, short = new Uint8Array(n + 1), cap = Math.ceil(n / 3);
    const mark = a => { let any = false; for (let i = 1; i < n; i++) { const dg = (a[i + 1] - 2 * a[i] + a[i - 1]) / D * 100; if (Math.abs(dg) < 1e-9) continue; const k = D / Math.abs(dg); if ((dg < 0 ? k < want[0] : k < want[1]) && !short[i]) { short[i] = 1; any = true; } } return any; };
    let h = h0, vl = 0, vr = [];
    if (kk[0] < want[0] || kk[1] < want[1]) { mark(A);
      for (let it = 0; it < 16 && h < cap; it++) {
        h = Math.min(cap, Math.ceil(h * 1.4) + 1); const B = clamp(ease(h)), R = 2 * h + 2;
        // weight: 1 within 2h+2 of a short station, then down to 0 over another 2h+2 along a smooth (cosine) ramp
        const dist = new Float64Array(n + 1).fill(Infinity); for (let i = 0; i <= n; i++) if (short[i]) dist[i] = 0;
        for (let i = 1; i <= n; i++) dist[i] = Math.min(dist[i], dist[i - 1] + 1); for (let i = n - 1; i >= 0; i--) dist[i] = Math.min(dist[i], dist[i + 1] + 1);
        const q = new Float64Array(n + 1); vl = 0; vr = [];
        for (let i = 0; i <= n; i++) { const d = dist[i] - R, w = d <= 0 ? 1 : d >= R ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * d / R); if (w > 0) vl++; if (w >= 0.5) { const l = vr.at(-1); if (l && l[1] >= (i - 1) / n - 1e-9) l[1] = i / n; else vr.push([i / n, i / n]); } q[i] = A[i] + w * (B[i] - A[i]); }
        p = clamp(q); kk = kOf(p);
        if (kk[0] >= want[0] && kk[1] >= want[1]) break;
        mark(p);
      }
    }
    const zAt = v => { const f = Math.max(0, Math.min(n, v / st)), i = Math.min(n - 1, Math.floor(f)); return p[i] + (p[i + 1] - p[i]) * (f - i); };
    let steep = 0; for (let i = 1; i <= n; i++) steep = Math.max(steep, Math.abs(p[i] - p[i - 1]) / (st * K));
    const c = o.pts.at(-1), B = o.bulb || 0, zc = p[n], R = Math.max(o.half, B, 1.5 * s), bb = Design.bbox(o.pts, R);
    let mn = Infinity, mx = -Infinity; for (const v of p) { if (v < mn) mn = v; if (v > mx) mx = v; }
    return { bb, zmin: mn, zmax: mx, out: { slope: steep, z0: p[0], z1: p[n], cut: 0, kc: Number.isFinite(kk[0]) ? kk[0] : null, ks: Number.isFinite(kk[1]) ? kk[1] : null, vl: vl ? Math.min(P.len, vl * st) * K : 0, vr },
      at: (x, y) => {
        const q = P.at(x, y), dr = Math.hypot(Math.max(0, (q.over || 0) - 1.5 * s), Math.max(0, q.d - o.half)), dc = B ? Math.max(0, Math.hypot(x - c[0], y - c[1]) - B) : Infinity;
        return dc < dr || (dc === 0 && dr === 0 && Math.hypot(x - c[0], y - c[1]) < B) ? { d: dc, z: zc } : { d: dr, z: zAt(q.s) };
      } };
  }

  /** Recompute the proposed surface: brush layer, then each feature in order over the result so far. */
  rebuild() {
    const E = this.g.z;
    const D = Float32Array.from(this.brush);
    for (const f of this.features) {
      const cur = Float32Array.from(D); // surface before this feature
      const base = k => E[k] + cur[k];
      const baseAt = (x, y) => this.sample(E, x, y) + this.sample(cur, x, y);
      try {
        f.out = f.type === 'pad' ? this._pad(D, base, f.geom, f.p)
          : f.type === 'wall' ? this._wall(D, base, baseAt, f.geom, f.p)
          : f.type === 'swale' ? this._swale(D, base, baseAt, f.geom, f.p)
          : this._slope(D, base, baseAt, f.geom, f.p);
      } catch { f.out = null; }
    }
    if (this.auto.length || this.autoOut.size) this._auto(D);
    this.delta = D;
    // Only the nodes whose proposed height moved are marked: the contours and cut/fill picture are redrawn there.
    const { nx } = this.g, Z = this.z;
    let i0 = Infinity, j0 = Infinity, i1 = -1, j1 = -1;
    for (let k = 0; k < D.length; k++) {
      const v = E[k] + D[k];
      if (v !== Z[k] && !(v !== v && Z[k] !== Z[k])) {
        Z[k] = v;
        const i = k % nx, j = (k - i) / nx;
        if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      }
    }
    this.stale = false;
    this._bnz = undefined;
    if (i1 >= 0) this._markDirty(i0, j0, i1, j1);
    this.version++;
  }

  _forBox(xmin, ymin, xmax, ymax, fn) {
    const { x0, y0, s, nx, ny } = this.g;
    const i0 = Math.max(0, Math.floor((xmin - x0) / s)), i1 = Math.min(nx - 1, Math.ceil((xmax - x0) / s));
    const j0 = Math.max(0, Math.floor((ymin - y0) / s)), j1 = Math.min(ny - 1, Math.ceil((ymax - y0) / s));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = j * nx + i;
      if (Number.isNaN(this.g.z[k])) continue;
      fn(k, x0 + i * s, y0 + j * s);
    }
  }

  /** Pad rectangle corners (native) in the project frame (rot = project-north bearing, ° cw from grid north). */
  static padCorners(geom, rot = 0) {
    const r = rot * Math.PI / 180;
    const ex = [Math.cos(r), -Math.sin(r)], ey = [Math.sin(r), Math.cos(r)];
    const o = geom.a;
    const ub = (geom.b[0] - o[0]) * ex[0] + (geom.b[1] - o[1]) * ex[1];
    const vb = (geom.b[0] - o[0]) * ey[0] + (geom.b[1] - o[1]) * ey[1];
    const P = (u, v) => [o[0] + u * ex[0] + v * ey[0], o[1] + u * ex[1] + v * ey[1]];
    return [P(0, 0), P(ub, 0), P(ub, vb), P(0, vb)];
  }

  /**
   * Outline of a pad as a closed polygon (native XY, no repeated last point).
   * geom: { shape: 'rect', a, b } (default) | { shape: 'poly', pts, smooth } | { shape: 'circle', c, r }.
   */
  static padOutline(geom, rot = 0) {
    if (geom.shape === 'circle') {
      const n = 72, out = [];
      for (let i = 0; i < n; i++) { const t = i / n * Math.PI * 2; out.push([geom.c[0] + geom.r * Math.cos(t), geom.c[1] + geom.r * Math.sin(t)]); }
      return out;
    }
    if (geom.shape === 'poly') return geom.smooth ? smoothClosed(geom.pts, 14) : geom.pts.map(q => q.slice());
    return Design.padCorners(geom, rot);
  }

  /**
   * Building pad of any outline. p: { elev (null = ground at centre), ratio (H:V), rot, k }.
   * Inside: flat at elev. Outside: fill slopes down / cut slopes up at 1:ratio until they meet the ground.
   */
  _pad(D, base, geom, p) {
    const poly = Design.padOutline(geom, p.rot);
    if (poly.length < 3) return null;
    const n = poly.length;
    let A = 0, cx = 0, cy = 0;
    for (let i = 0, j = n - 1; i < n; j = i++) {
      const cr = poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
      A += cr; cx += (poly[j][0] + poly[i][0]) * cr; cy += (poly[j][1] + poly[i][1]) * cr;
    }
    if (Math.abs(A) < 1e-9) return null;
    cx /= 3 * A; cy /= 3 * A;
    const elev = Number.isFinite(p.elev) ? p.elev : this.sample(this.g.z, cx, cy) + this.sample(D, cx, cy);
    if (!Number.isFinite(elev)) return null;
    const [lo, hi] = this.zRange;
    const R = Math.min((Math.max(Math.abs(elev - lo), Math.abs(elev - hi)) + 30) * p.ratio / p.k, 2000 / p.k);
    const xs = poly.map(c => c[0]), ys = poly.map(c => c[1]);
    const E = this.g.z;
    const inside = (x, y) => {
      let c = false;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [xi, yi] = poly[i], [xj, yj] = poly[j];
        if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    const edgeDist = (x, y) => {
      let best = Infinity;
      for (let i = 0, j = n - 1; i < n; j = i++) {
        const [ax, ay] = poly[j], [bx, by] = poly[i];
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        const t = L2 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)) : 0;
        const d2 = (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2;
        if (d2 < best) best = d2;
      }
      return Math.sqrt(best);
    };
    const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    this._forBox(bx0 - R, by0 - R, bx1 + R, by1 + R, (k, x, y) => {
      const b = base(k);
      // Cheap lower bound on the distance: to the outline's bounding box. If the ground already lies inside the
      // daylight cone at that distance it is untouched, so the exact edge distance isn't needed.
      const dBox = Math.hypot(Math.max(bx0 - x, 0, x - bx1), Math.max(by0 - y, 0, y - by1)) * p.k;
      if (dBox > 0 && Math.abs(b - elev) <= dBox / p.ratio) return;
      const dist = (dBox === 0 && inside(x, y)) ? 0 : edgeDist(x, y) * p.k;
      let z = b;
      if (!dist) z = elev;
      else {
        const zf = elev - dist / p.ratio, zc = elev + dist / p.ratio;
        if (b < zf) z = zf; else if (b > zc) z = zc;
      }
      if (z !== b) D[k] = z - E[k];
    });
    return { outline: poly, elev, area: Math.abs(A) / 2 * p.k * p.k, w: (Math.max(...xs) - Math.min(...xs)) * p.k, h: (Math.max(...ys) - Math.min(...ys)) * p.k };
  }

  /**
   * Retaining wall a→b. p: { height, thick, side 'left'|'right' (high side looking a→b),
   * mode 'fill' (raise the high side to a level shelf, then 1:ratio down) | 'cut' (lower the low side), shelf, ratio, k }.
   */
  _wall(D, base, baseAt, geom, p) {
    const [ax, ay] = geom.a, [bx, by] = geom.b;
    const L = Math.hypot(bx - ax, by - ay) || 1e-9;
    const dx = (bx - ax) / L, dy = (by - ay) / L;
    const sg = p.side === 'right' ? -1 : 1;
    const nxv = -dy * sg, nyv = dx * sg;
    const half = p.thick / 2 / p.k;
    const footAt = t => { const tt = Math.max(0, Math.min(L, t)); return baseAt(ax + dx * tt, ay + dy * tt); };
    const setMode = p.elevMode === 'set';
    const fin = v => Number.isFinite(v) ? v : null;
    const tw0 = fin(p.tw0), tw1 = fin(p.tw1) ?? tw0, bw0 = fin(p.bw0), bw1 = fin(p.bw1) ?? bw0;
    // Missing values follow the ground: TW = ground + height, BW = ground.
    const twAt = (f, foot) => tw0 == null ? foot + p.height : tw0 + (tw1 - tw0) * f;
    const bwAt = (f, foot) => bw0 == null ? foot : bw0 + (bw1 - bw0) * f;
    let span = p.height + 4;
    if (setMode) for (const v of [tw0, tw1, bw0, bw1]) if (v != null) span = Math.max(span, Math.abs(v - this.zRange[0]) + 4, Math.abs(v - this.zRange[1]) + 4);
    const reach = Math.min(span * p.ratio / p.k + Math.max(p.shelf, p.front ?? 5) / p.k + half + 2 * this.g.s, 1500 / p.k);
    const E = this.g.z;
    this._forBox(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach, (k, x, y) => {
      const t = (x - ax) * dx + (y - ay) * dy;
      const sd = (x - ax) * nxv + (y - ay) * nyv;
      const endOver = (t < 0 ? -t : t > L ? t - L : 0) * p.k;
      const foot = footAt(t);
      if (!Number.isFinite(foot)) return;
      const b = base(k);
      let z = b;
      if (setMode) {
        // Set top / bottom of wall (linear between the ends): high side graded to TW, low side to BW,
        // each held level for its shelf width, then daylighting both ways to existing at 1:ratio.
        const f = Math.max(0, Math.min(1, t / L));
        const TW = twAt(f, foot), BW = bwAt(f, foot);
        if (Math.abs(sd) <= half && !endOver) z = TW;
        else if (sd > half || sd < -half) {
          const hiSide = sd > half;
          const T = hiSide ? TW : BW, sh = hiSide ? p.shelf : (p.front ?? 5);
          const d = ((hiSide ? sd : -sd) - half) * p.k;
          const dist = Math.max(0, d - sh) + endOver;
          const zf = T - dist / p.ratio, zc = T + dist / p.ratio;
          z = b < zf ? zf : b > zc ? zc : b;
        }
      } else if (p.mode === 'cut') {
        if (Math.abs(sd) <= half && !endOver) z = foot;
        else if (sd < -half) {
          const d = (-sd - half) * p.k;
          z = Math.min(b, foot - p.height + Math.max(0, d - p.shelf) / p.ratio + endOver / p.ratio);
        }
      } else {
        const top = foot + p.height;
        if (Math.abs(sd) <= half && !endOver) z = Math.max(b, top);
        else if (sd > half) {
          const d = (sd - half) * p.k;
          z = Math.max(b, top - Math.max(0, d - p.shelf) / p.ratio - endOver / p.ratio);
        }
      }
      if (z !== b) D[k] = z - E[k];
    });
    const at = t => {
      const f = footAt(t);
      if (setMode) { const u = Math.max(0, Math.min(1, t / L)); return { tw: twAt(u, f), bw: bwAt(u, f) }; }
      return p.mode === 'cut' ? { tw: f, bw: f - p.height } : { tw: f + p.height, bw: f };
    };
    return { ends: [at(0), at(L / 2), at(L)], len: L * p.k };
  }

  /** Points of a run's centre line: { a, b } (straight) or { pts, smooth } (polyline / curve). */
  static pathPoints(geom) {
    if (geom.pts?.length >= 2) return geom.smooth && geom.pts.length > 2 ? smoothOpen(geom.pts, 12) : geom.pts.map(q => q.slice());
    return [geom.a, geom.b];
  }

  /**
   * Measure a path for nearest-point queries. Returns { pts, cum (station at each vertex), len, at(x, y) → { s, d, over } }
   * where s = station (native, clamped to the path), d = perpendicular distance, over = distance beyond an end.
   */
  static measure(pts) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = cum.at(-1) || 1e-9;
    // Segment boxes let most segments be skipped once a close one is found.
    const nseg = pts.length - 1, sb = new Float64Array(nseg * 4);
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], o = (i - 1) * 4;
      sb[o] = Math.min(ax, bx); sb[o + 1] = Math.min(ay, by); sb[o + 2] = Math.max(ax, bx); sb[o + 3] = Math.max(ay, by);
    }
    const at = (x, y) => {
      let best = Infinity, bs = 0, bover = 0;
      for (let i = 1; i < pts.length; i++) {
        const o = (i - 1) * 4;
        const ex = x < sb[o] ? sb[o] - x : x > sb[o + 2] ? x - sb[o + 2] : 0, ey = y < sb[o + 1] ? sb[o + 1] - y : y > sb[o + 3] ? y - sb[o + 3] : 0;
        if (ex * ex + ey * ey >= best && i !== 1 && i !== pts.length - 1) continue;
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        let t = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
        let over = 0;
        const L = Math.sqrt(L2);
        if (t < 0) { if (i === 1) over = -t * L; t = 0; }
        if (t > 1) { if (i === pts.length - 1) over = (t - 1) * L; t = 1; }
        const d2 = (ax + t * dx - x) ** 2 + (ay + t * dy - y) ** 2;
        if (d2 < best) { best = d2; bs = cum[i - 1] + t * L; bover = over; }
      }
      const d = Math.sqrt(best);
      return { s: bs, d: bover ? Math.sqrt(Math.max(0, best - bover * bover)) : d, over: bover };
    };
    return { pts, cum, len, at };
  }

  /** Ground (via baseAt) at the first point along the path that lies on the grid, or NaN. */
  static firstGround(pts, baseAt, step) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / step));
      for (let k = 0; k <= n; k++) { const z = baseAt(ax + (bx - ax) * k / n, ay + (by - ay) * k / n); if (Number.isFinite(z)) return z; }
    }
    return NaN;
  }

  /** Bounding box of points, grown by r. */
  static bbox(pts, r) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
    return [x0 - r, y0 - r, x1 + r, y1 + r];
  }

  /**
   * Slope run along a path (straight, polyline or curve): corridor `width` wide graded to fall `slope` (rise/run)
   * from the start, measured along the path. p: { slope, startElev, width, soft, k }
   */
  _slope(D, base, baseAt, geom, p) {
    const pts = Design.pathPoints(geom);
    const P = Design.measure(pts);
    const half = p.width / 2 / p.k;
    const zA = Number.isFinite(p.startElev) ? p.startElev : Design.firstGround(pts, baseAt, this.g.s);
    if (!Number.isFinite(zA)) return null;
    const m = p.slope;
    const mode = p.mode || 'exact';
    // Profile along the path. 'exact': uniform fall. 'max': follow the ground, never steeper than m (up or down).
    // 'min': always fall at least m; follow the ground where it falls faster (up to 3:1), cut where it is flatter.
    const ds = Math.max(this.g.s / 2, P.len / 4000);
    const n = Math.max(1, Math.ceil(P.len / ds)), step = P.len / n;
    const prof = new Float64Array(n + 1);
    let seg = 1;
    const ptAt = sv => {
      while (seg < pts.length - 1 && P.cum[seg] < sv) seg++;
      const a = pts[seg - 1], b = pts[seg], L = (P.cum[seg] - P.cum[seg - 1]) || 1, t = (sv - P.cum[seg - 1]) / L;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    };
    prof[0] = zA;
    let steep = 0, flat = Infinity;
    for (let i = 1; i <= n; i++) {
      const sv = i * step, dz = m * step * p.k;
      let z;
      if (mode === 'exact') z = zA - m * sv * p.k;
      else {
        let g = baseAt(...ptAt(sv));
        if (!Number.isFinite(g)) g = prof[i - 1] - (mode === 'min' ? dz : 0);
        if (mode === 'max') z = Math.max(prof[i - 1] - dz, Math.min(prof[i - 1] + dz, g));
        else z = prof[i - 1] - Math.max(dz, Math.min(prof[i - 1] - g, step * p.k / 3));
      }
      prof[i] = z;
      const gr = Math.abs(z - prof[i - 1]) / (step * p.k);
      steep = Math.max(steep, gr); flat = Math.min(flat, (prof[i - 1] - z) / (step * p.k));
    }
    const zAtS = sv => { const f = Math.max(0, Math.min(n, sv / step)), i = Math.floor(f), t = f - i; return i >= n ? prof[n] : prof[i] + (prof[i + 1] - prof[i]) * t; };
    const E = this.g.z;
    const [bx0, by0, bx1, by1] = Design.bbox(pts, half);
    this._forBox(bx0, by0, bx1, by1, (k, x, y) => {
      const q = P.at(x, y);
      let w = falloff(q.d / half, p.soft);
      if (q.over) w *= falloff(q.over / half, p.soft);
      if (!w) return;
      const tgt = zAtS(q.s);
      const b = base(k);
      D[k] = b + (tgt - b) * w - E[k];
    });
    return { zA, zB: prof[n], len: P.len * p.k, path: pts, mode, steep, flat: Number.isFinite(flat) ? flat : m };
  }

  /**
   * Swale along a path. Flowline falls `slope` from the start (startElev = flowline at the start; blank = ground − depth).
   * Rounded (parabolic) channel `width` wide (top) and `depth` deep, cut or filled to shape, then side slopes at
   * 1:ratio back to existing grade. Ends taper over half a width. p: { slope, startElev, width, depth, ratio, k }
   */
  _swale(D, base, baseAt, geom, p) {
    const pts = Design.pathPoints(geom);
    const P = Design.measure(pts);
    const half = p.width / 2 / p.k;
    const depth = Math.max(0.05, p.depth || 1);
    const fA = Number.isFinite(p.startElev) ? p.startElev : Design.firstGround(pts, baseAt, this.g.s) - depth;
    if (!Number.isFinite(fA)) return null;
    const [lo, hi] = this.zRange;
    const reach = half + Math.min((Math.max(Math.abs(fA - lo), Math.abs(fA - hi)) + depth + 10) * p.ratio / p.k, 400 / p.k);
    const E = this.g.z;
    const [bx0, by0, bx1, by1] = Design.bbox(pts, reach);
    this._forBox(bx0, by0, bx1, by1, (k, x, y) => {
      const m = P.at(x, y);
      if (m.over > half) return;
      const flow = fA - p.slope * m.s * p.k;
      const top = flow + depth;
      const b = base(k);
      let z;
      if (m.d <= half) {
        const r = m.d / half;
        z = flow + depth * r * r;
      } else {
        // Beyond the top of bank: side slopes up (cut) or down (fill) at 1:ratio until they meet the ground.
        const dist = (m.d - half) * p.k;
        const zc = top + dist / p.ratio, zf = top - dist / p.ratio;
        if (b <= zc && b >= zf) return;
        z = b > zc ? zc : zf;
      }
      // Taper the ends so the channel opens out instead of stopping at a wall.
      if (m.over) { const w = falloff(m.over / half, 0.8); z = b + (z - b) * w; }
      D[k] = z - E[k];
    });
    return { fA, fB: fA - p.slope * P.len * p.k, len: P.len * p.k, depth, path: pts };
  }

  /** Earthwork from the total change grid. cellArea in (output units)^2. */
  earthwork(cellArea) {
    let cut = 0, fill = 0, maxCut = 0, maxFill = 0, n = 0;
    for (const d of this.delta) {
      if (!d || Number.isNaN(d) || Math.abs(d) < 1e-4) continue;
      n++;
      if (d > 0) { fill += d; if (d > maxFill) maxFill = d; } else { cut -= d; if (-d > maxCut) maxCut = -d; }
    }
    return { cut: cut * cellArea, fill: fill * cellArea, maxCut, maxFill, area: n * cellArea };
  }
}

/**
 * Fast marching squares for display: line segments only (no joining), as flat [x1,y1,x2,y2,...] arrays,
 * split into index (major) and intermediate (minor) levels. Native coordinates.
 */
export function contourSegments(g, levels, isMajor, cells = null) {
  const { nx, ny, z, x0, y0, s } = g;
  const major = [], minor = [], majorLv = [], minorLv = [];
  if (!levels.length) return { major, minor, majorLv, minorLv };
  const lo = levels[0], step = levels.length > 1 ? levels[1] - levels[0] : 1;
  // cells: { i0, j0, i1, j1 } = only cells i0 ≤ i < i1, j0 ≤ j < j1 (a tile of the plan view).
  const ci0 = cells ? cells.i0 : 0, cj0 = cells ? cells.j0 : 0, ci1 = cells ? cells.i1 : nx - 1, cj1 = cells ? cells.j1 : ny - 1;
  for (let j = cj0; j < cj1; j++) {
    for (let i = ci0; i < ci1; i++) {
      const k = j * nx + i;
      const bl = z[k], br = z[k + 1], tl = z[k + nx], tr = z[k + nx + 1];
      if (Number.isNaN(bl) || Number.isNaN(br) || Number.isNaN(tl) || Number.isNaN(tr)) continue;
      const mn = Math.min(bl, br, tl, tr), mx = Math.max(bl, br, tl, tr);
      const a = Math.max(0, Math.ceil((mn - lo) / step - 1e-9)), b = Math.min(levels.length - 1, Math.floor((mx - lo) / step + 1e-9));
      for (let li = a; li <= b; li++) {
        const L = levels[li];
        const c = (bl >= L ? 1 : 0) | (br >= L ? 2 : 0) | (tr >= L ? 4 : 0) | (tl >= L ? 8 : 0);
        if (c === 0 || c === 15) continue;
        const ex = e => {
          switch (e) {
            case 0: return [x0 + (i + (L - bl) / (br - bl)) * s, y0 + j * s];
            case 1: return [x0 + (i + 1) * s, y0 + (j + (L - br) / (tr - br)) * s];
            case 2: return [x0 + (i + (L - tl) / (tr - tl)) * s, y0 + (j + 1) * s];
            default: return [x0 + i * s, y0 + (j + (L - bl) / (tl - bl)) * s];
          }
        };
        let pairs = SEGS[c];
        if (c === 5 || c === 10) {
          const up = (bl + br + tl + tr) / 4 >= L;
          pairs = c === 5 ? (up ? [[0, 1], [2, 3]] : [[3, 0], [1, 2]]) : (up ? [[3, 0], [1, 2]] : [[0, 1], [2, 3]]);
        }
        const mj = isMajor(L), out = mj ? major : minor;
        for (const [ea, eb] of pairs) { const p = ex(ea), q = ex(eb); out.push(p[0], p[1], q[0], q[1]); (mj ? majorLv : minorLv).push(L); }
      }
    }
  }
  return { major, minor, majorLv, minorLv };
}

/** Open Catmull-Rom curve through pts (passes through every point), `per` samples per span. */
export function smoothOpen(pts, per = 12) {
  const n = pts.length;
  if (n < 3) return pts.map(q => q.slice());
  const P = i => pts[Math.max(0, Math.min(n - 1, i))];
  const out = [];
  for (let i = 0; i < n - 1; i++) {
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(c => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  out.push(pts[n - 1].slice());
  return out;
}

/** Closed Catmull-Rom curve through pts, `per` samples per span. */
export function smoothClosed(pts, per = 12) {
  const n = pts.length;
  if (n < 3) return pts.map(q => q.slice());
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let s = 0; s < per; s++) {
      const t = s / per, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map(c => 0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * t + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * t2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * t3)));
    }
  }
  return out;
}

const SEGS = {
  1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 6: [[0, 2]], 7: [[3, 2]],
  8: [[2, 3]], 9: [[0, 2]], 11: [[1, 2]], 12: [[3, 1]], 13: [[0, 1]], 14: [[3, 0]],
};

/** Per-site storage key (IndexedDB), from the grid's position and size. */
export function designKey(g, zoneCode) {
  return `design:${zoneCode}:${g.x0.toFixed(2)}:${g.y0.toFixed(2)}:${g.s.toFixed(4)}:${g.nx}x${g.ny}`;
}
/** Inverse of designKey: { zone, x0, y0, s, nx, ny } or null. */
export function parseDesignKey(key) {
  const m = /^design:(\d+):(-?[\d.]+):(-?[\d.]+):([\d.]+):(\d+)x(\d+)$/.exec(key || '');
  return m ? { zone: Number(m[1]), x0: +m[2], y0: +m[3], s: +m[4], nx: +m[5], ny: +m[6] } : null;
}

/** Float32Array <-> base64 for design files. A mostly-untouched brush layer is written sparse ("z1:" + length + runs of
 *  [zeros skipped, n values, …values]), which is far smaller; plain base64 when that is not. Both are read back. */
const rawB64 = a => {
  const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
};
export function f32ToB64(a) {
  const runs = [];
  let i = 0;
  while (i < a.length && runs.length < a.length / 2) {
    let z = 0; while (i < a.length && a[i] === 0) { z++; i++; }
    if (i >= a.length) break;
    const st = i; while (i < a.length && a[i] !== 0) i++;
    runs.push(z, i - st); for (let k = st; k < i; k++) runs.push(a[k]);
  }
  if (runs.length < a.length / 2 && a.length < 1 << 24) return `z1:${a.length}:` + rawB64(new Float32Array(runs));
  return rawB64(a);
}
export function b64ToF32(b64) {
  const m = /^z1:(\d+):/.exec(b64);
  const s = atob(m ? b64.slice(m[0].length) : b64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const f = new Float32Array(u.buffer);
  if (!m) return f;
  const out = new Float32Array(Number(m[1]));
  for (let j = 0, i = 0; j < f.length;) { i += f[j++]; const n = f[j++]; for (let k = 0; k < n; k++) out[i++] = f[j++]; }
  return out;
}
