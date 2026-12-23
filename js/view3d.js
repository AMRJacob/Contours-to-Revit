// 3D site view (three.js): terrain draped with the aerial, cut/fill tint, index contours, design features and
// water-flow particles. Loaded on demand. Coordinates: x = east, y = up (elevation × exaggeration), z = -north,
// all in output units relative to the centre of the site box.
import * as THREE from '../lib/three/three.module.min.js';
import { OrbitControls } from '../lib/three/OrbitControls.js';

const MAX_SIDE = 360; // mesh vertices along the longer side

export class SiteView3D {
  constructor(container) {
    this.el = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });   // alpha: images with a see-through background
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x1c2226);
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x1c2226, 1e6, 2e6);
    this.camera = new THREE.PerspectiveCamera(45, 1, 1, 1e6);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // Calm navigation: no coasting after release, slower orbit / pan / zoom, zoom toward the cursor.
    this.controls.enableDamping = false;
    this.controls.zoomToCursor = true;
    this.setSpeed(1);
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.screenSpacePanning = false;
    this.sketchNav(false);
    this.scene.add(new THREE.HemisphereLight(0xf2f5ff, 0x3b3226, 0.85));
    const sun = new THREE.DirectionalLight(0xffffff, 1.35);
    sun.position.set(-0.6, 1, 0.45);
    this.scene.add(sun);
    this.sun = sun;
    this.ex = 2;           // vertical exaggeration
    this.visible = false;
    this.flowPts = null;
    this.frames = {};      // per-frame callbacks (water flow, wind)
    this._loop = this._loop.bind(this);
    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(container);
  }

  resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  show(on) {
    this.visible = on;
    if (on) { this.resize(); if (!this._raf) this._raf = requestAnimationFrame(this._loop); }
  }

  _loop() {
    this._raf = 0;
    if (!this.visible) return;
    const now = performance.now(), dt = now - (this._tPrev || now); this._tPrev = now;
    this._nav(dt);
    for (const f of Object.values(this.frames)) f();
    this._treeLod(dt);
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(this._loop);
  }

  /**
   * Build or refresh the terrain.
   * opts: { g: {x0,y0,s,nx,ny}, z (Float32Array, output units), delta (Float32Array|null), box, k (output per native),
   *         image (ImageBitmap|null), cutFillScale, levelsMajor: [x1,y1,x2,y2,...] native + majorLv }
   */
  setSurface(opts) {
    const { g, z, k } = opts;
    const step = Math.max(1, Math.ceil(Math.max(g.nx, g.ny) / MAX_SIDE));
    const cols = Math.floor((g.nx - 1) / step) + 1, rows = Math.floor((g.ny - 1) / step) + 1;
    const b = opts.box;
    this.k = k; this.g = g; this.step = step;
    this.cx = (b.xmin + b.xmax) / 2; this.cy = (b.ymin + b.ymax) / 2;
    // Reference elevation: the lowest point, so the model sits on y = 0.
    let zmin = Infinity, zmax = -Infinity;
    for (const v of z) if (!Number.isNaN(v)) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
    if (this.z0 == null || opts.resetZ) this.z0 = zmin;
    this.zmin = zmin; this.zmax = zmax;
    const n = cols * rows;
    const fresh = !this.mesh || this.mesh.userData.cols !== cols || this.mesh.userData.rows !== rows;
    let geo;
    if (fresh) {
      if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); }
      geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const uv = new Float32Array(n * 2);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = c * step, j = r * step, x = g.x0 + i * g.s, y = g.y0 + j * g.s, q = r * cols + c;
        uv[q * 2] = (x - b.xmin) / (b.xmax - b.xmin);
        uv[q * 2 + 1] = 1 - (y - b.ymin) / (b.ymax - b.ymin);
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      this.mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
      this._aerialHook(this.mat);
      this.mesh = new THREE.Mesh(geo, this.mat);
      this.mesh.userData = { cols, rows };
      this.scene.add(this.mesh);
    } else geo = this.mesh.geometry;
    if (opts.image && this._imageSrc !== opts.image) {
      this._imageSrc = opts.image;
      const tex = new THREE.CanvasTexture(opts.image);
      tex.flipY = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      this.mat.map?.dispose();
      this.mat.map = tex;
      this.mat.needsUpdate = true;
    }
    const pos = geo.attributes.position.array, col = geo.attributes.color.array;
    const D = opts.delta, sc = opts.cutFillScale || 5;
    const fallback = zmin;
    // Where there is no ground (outside a polygon boundary) nothing is drawn: no flat shelf with the aerial on it
    // and no cliff down to it.
    const hole = new Uint8Array(n); let holes = 0;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = c * step, j = r * step, gi = j * g.nx + i, q = r * cols + c;
      let zz = z[gi];
      if (Number.isNaN(zz)) { zz = fallback; hole[q] = 1; holes++; }
      pos[q * 3] = (g.x0 + i * g.s - this.cx) * k;
      pos[q * 3 + 1] = (zz - this.z0) * this.ex;
      pos[q * 3 + 2] = -(g.y0 + j * g.s - this.cy) * k;
      let R = 1, G = 1, B = 1;
      const d = D ? D[gi] : 0;
      if (d && Math.abs(d) >= 0.05) {
        const t = Math.min(1, Math.abs(d) / sc) * 0.75;
        if (d < 0) { R = 1; G = 1 - t * 0.75; B = 1 - t * 0.75; } else { R = 1 - t * 0.7; G = 1; B = 1 - t * 0.6; }
      }
      if (!this.mat.map) { const h = (zz - zmin) / Math.max(1e-6, zmax - zmin); R *= 0.45 + h * 0.4; G *= 0.55 + h * 0.3; B *= 0.4 + h * 0.2; }
      col[q * 3] = R; col[q * 3 + 1] = G; col[q * 3 + 2] = B;
    }
    if (fresh || holes || this._holes) {
      const idx = [];
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c, bq = a + 1, cq = a + cols, d = cq + 1;
        if (!hole[a] && !hole[cq] && !hole[bq]) idx.push(a, cq, bq);
        if (!hole[bq] && !hole[cq] && !hole[d]) idx.push(bq, cq, d);
      }
      geo.setIndex(idx);
      this._holes = holes;
      this._idx = idx; this._rim = null;
    }
    this._sides(this._idx, pos);
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    this._contours(opts.major, opts.majorLv, opts.minor, opts.minorLv);
    if (fresh || opts.resetView) this.resetView();
  }

  /**
   * Where the ground is cut to a drawn boundary, the cut reads as a block of earth: plain soil-brown faces from the
   * edge of the ground down to a level base (no aerial on them) — around a rectangular site too, and along a drawn
   * (polygon) boundary where the ground is cut to it. idx: the ground's triangles.
   */
  _sides(idx, pos) {
    if (this.sides) { this.scene.remove(this.sides); this.sides.geometry.dispose(); this.sides.material.dispose(); this.sides = null; }
    if (!idx?.length) return;
    // Edges used by one triangle only are the rim (kept in the triangle's own direction, so faces point outward).
    // (Found once per set of triangles; only the heights change between redraws.)
    if (!this._rim) {
      const rim = new Map();
      for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) {
        const a = idx[t + e], b = idx[t + (e + 1) % 3], key = a < b ? a * 4294967296 + b : b * 4294967296 + a;
        if (rim.has(key)) rim.set(key, null); else rim.set(key, [a, b]);
      }
      this._rim = [...rim.values()].filter(Boolean);
    }
    let lo = Infinity, hi = -Infinity, w = 0;
    for (const e of this._rim) for (const q of e) { const y = pos[q * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; w = Math.max(w, Math.abs(pos[q * 3]), Math.abs(pos[q * 3 + 2])); }
    const base = lo - Math.max((hi - lo) * 0.2, w * 0.08);       // a slab of earth below the lowest ground
    const v = [];
    for (const e of this._rim) {
      const [a, b] = e, ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2], bx = pos[b * 3], by = pos[b * 3 + 1], bz = pos[b * 3 + 2];
      v.push(ax, ay, az, ax, base, az, bx, by, bz, bx, by, bz, ax, base, az, bx, base, bz);
    }
    if (!v.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    geo.computeVertexNormals();
    this.sides = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x8a6a48, side: THREE.DoubleSide }));
    this.scene.add(this.sides);
  }

  /**
   * The original ground ghosted over the proposed ("Both"): see-through blue-grey where the grade changes, and the
   * existing major contours. opts: { z (existing, output units), delta, seg: { major, majorLv } } or null to clear.
   */
  setGhost(opts) {
    if (this.ghost) { this.scene.remove(this.ghost); this.ghost.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.ghost = null; }
    if (!opts || !this.mesh || !this.g) return;
    const g = this.g, step = this.step, { cols, rows } = this.mesh.userData, n = cols * rows, D = opts.delta;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 4);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = c * step, j = r * step, gi = j * g.nx + i, q = r * cols + c;
      let zz = opts.z[gi]; if (Number.isNaN(zz)) zz = this.zmin;
      pos[q * 3] = (g.x0 + i * g.s - this.cx) * this.k; pos[q * 3 + 1] = (zz - this.z0) * this.ex + 0.02; pos[q * 3 + 2] = -(g.y0 + j * g.s - this.cy) * this.k;
      const d = Math.abs(D ? D[gi] : 0);
      col[q * 4] = 0.55; col[q * 4 + 1] = 0.68; col[q * 4 + 2] = 0.85; col[q * 4 + 3] = d < 0.05 ? 0 : Math.min(0.5, 0.18 + d * 0.06);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 4));
    geo.setIndex(this.mesh.geometry.index.clone());
    geo.computeVertexNormals();
    const grp = new THREE.Group();
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    mesh.renderOrder = 2; grp.add(mesh);
    const seg = opts.seg?.major, lv = opts.seg?.majorLv;
    if (seg?.length) {
      const p = new Float32Array(seg.length / 4 * 6);
      for (let a = 0, w = 0, m = 0; a < seg.length; a += 4, m++) {
        const y = (lv[m] - this.z0) * this.ex + 0.15 * this.ex;
        p[w++] = (seg[a] - this.cx) * this.k; p[w++] = y; p[w++] = -(seg[a + 1] - this.cy) * this.k;
        p[w++] = (seg[a + 2] - this.cx) * this.k; p[w++] = y; p[w++] = -(seg[a + 3] - this.cy) * this.k;
      }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const lines = new THREE.LineSegments(lg, new THREE.LineDashedMaterial({ color: 0xc8d4e6, transparent: true, opacity: 0.7, dashSize: 1.2, gapSize: 0.8 }));
      lines.computeLineDistances(); lines.renderOrder = 2; grp.add(lines);
    }
    grp.name = 'ghost';
    this.ghost = grp; this.scene.add(grp);
  }

  /**
   * Aerial strength on the ground, 0–1: at 0 the ground is plain off-white (shaded by the light, so the landform
   * still reads), the minor contours appear and all contours turn dark grey. Live, no rebuild.
   */
  setAerial(a) {
    this._aerial = Math.max(0, Math.min(1, a ?? 1));
    this._aerialU.value = this._aerial;
    this._contourStyle();
  }
  get _aerialU() { return (this.__aerialU ||= { value: this._aerial ?? 1 }); }
  /** The ground material blends its aerial toward off-white by the shared uniform. */
  _aerialHook(mat) {
    const u = this._aerialU;
    mat.onBeforeCompile = sh => {
      sh.uniforms.uAerial = u;
      sh.fragmentShader = 'uniform float uAerial;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  diffuseColor *= mix( vec4( 0.93, 0.93, 0.91, 1.0 ), sampledDiffuseColor, uAerial );
#endif`);
    };
    mat.customProgramCacheKey = () => 'c2r-aerial';
  }
  _contours(seg, lv, mseg, mlv) {
    for (const k of ['lines', 'minorLines']) if (this[k]) { this.scene.remove(this[k]); this[k].geometry.dispose(); this[k].material.dispose(); this[k] = null; }
    const build = (sg, L, lift) => {
      if (!sg?.length || !L?.length) return null;
      const p = new Float32Array(sg.length / 4 * 6);
      for (let a = 0, q = 0, n = 0; a < sg.length; a += 4, n++) {
        const y = (L[n] - this.z0) * this.ex + lift * this.ex;
        p[q++] = (sg[a] - this.cx) * this.k; p[q++] = y; p[q++] = -(sg[a + 1] - this.cy) * this.k;
        p[q++] = (sg[a + 2] - this.cx) * this.k; p[q++] = y; p[q++] = -(sg[a + 3] - this.cy) * this.k;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3));
      const l = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ transparent: true }));
      this.scene.add(l); return l;
    };
    this.lines = build(seg, lv, 0.15);
    this.minorLines = build(mseg, mlv, 0.12);
    this._contourStyle();
  }
  /** Contour colour by aerial strength: orange over the full aerial, dark grey over the plain ground. */
  _contourStyle() {
    const a = this._aerial ?? 1;
    if (this.lines) {
      this.lines.material.color.set(0xffb347).lerp(new THREE.Color(0x30353a), 1 - a);
      this.lines.material.opacity = 0.85;
    }
    if (this.minorLines) {
      const o = Math.max(0, 0.6 - a) / 0.6;                    // minor contours fade in as the aerial fades out
      this.minorLines.visible = o > 0.02;
      this.minorLines.material.color.set(0x30353a);
      this.minorLines.material.opacity = 0.45 * o;
    }
  }

  /** Design features as 3D lines / panels. items: [{ kind: 'line'|'wall', pts: [[x,y,z]...], top?, color }] (native XY). */
  setFeatures(items) {
    if (this.feat) { this.scene.remove(this.feat); this.feat.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); }
    this.feat = new THREE.Group();
    for (const it of items || []) {
      const P = ([x, y, zz]) => new THREE.Vector3((x - this.cx) * this.k, (zz - this.z0) * this.ex + 0.2 * this.ex, -(y - this.cy) * this.k);
      if (it.kind === 'wall') {
        // Vertical panel between the bottom and top lines.
        const bot = it.pts.map(P), top = it.top.map(P);
        const pos = [];
        for (let i = 0; i + 1 < bot.length; i++) {
          const a = bot[i], b2 = bot[i + 1], c = top[i + 1], d = top[i];
          pos.push(a.x, a.y, a.z, b2.x, b2.y, b2.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.computeVertexNormals();
        this.feat.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xc9c4ba, side: THREE.DoubleSide })));
        this.feat.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(top), new THREE.LineBasicMaterial({ color: 0xffffff })));
      } else {
        const pts = it.pts.map(P);
        if (it.closed) pts.push(pts[0].clone());
        this.feat.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: it.color || 0xffffff })));
      }
    }
    this.scene.add(this.feat);
  }

  /** Building massing: flat array of triangle corners [x, y, z, …] (native XY, output Z).
   *  opt: { keys: building key per triangle (for picking), colors: hex per triangle for the diagram look }. */
  setBuildings(tri, opt = {}) {
    this._bldgOpt = opt;
    if (this.bldg) { this.scene.remove(this.bldg); this.bldg.geometry.dispose(); this.bldg.material.dispose(); this.bldg = null; }
    if (this.bldgEdges) { this.scene.remove(this.bldgEdges); this.bldgEdges.geometry.dispose(); this.bldgEdges.material.dispose(); this.bldgEdges = null; }
    if (!tri?.length) return;
    const pos = new Float32Array(tri.length);
    for (let i = 0; i < tri.length; i += 3) {
      pos[i] = (tri[i] - this.cx) * this.k; pos[i + 1] = (tri[i + 2] - this.z0) * this.ex; pos[i + 2] = -(tri[i + 1] - this.cy) * this.k;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    this.bldg = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xe7e2d8, side: THREE.DoubleSide, flatShading: true }));
    this.scene.add(this.bldg);
    this._bldgStyle();
  }

  /** Where buildings are cut at the model's edge: the cut faces, dark grey. tri: flat x,y,z (native XY, output Z). */
  setBuildingCuts(tri) {
    if (this.bldgCuts) { this.scene.remove(this.bldgCuts); this.bldgCuts.geometry.dispose(); this.bldgCuts.material.dispose(); this.bldgCuts = null; }
    if (!tri?.length || !this.g) return;
    const pos = new Float32Array(tri.length);
    for (let i = 0; i < tri.length; i += 3) { pos[i] = (tri[i] - this.cx) * this.k; pos[i + 1] = (tri[i + 2] - this.z0) * this.ex; pos[i + 2] = -(tri[i + 1] - this.cy) * this.k; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    this.bldgCuts = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x3f4347, side: THREE.DoubleSide }));
    this.scene.add(this.bldgCuts);
  }

  /** Buildings the site design removes, as see-through red ("Both" view). tri: flat x,y,z (native XY, output Z). */
  setDemoBuildings(tri) {
    if (this.bldgDemo) { this.scene.remove(this.bldgDemo); this.bldgDemo.geometry.dispose(); this.bldgDemo.material.dispose(); this.bldgDemo = null; }
    if (!tri?.length || !this.g) return;
    const pos = new Float32Array(tri.length);
    for (let i = 0; i < tri.length; i += 3) { pos[i] = (tri[i] - this.cx) * this.k; pos[i + 1] = (tri[i + 2] - this.z0) * this.ex; pos[i + 2] = -(tri[i + 1] - this.cy) * this.k; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    this.bldgDemo = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xe0524a, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, flatShading: true }));
    this.bldgDemo.renderOrder = 3;
    this.scene.add(this.bldgDemo);
  }

  /**
   * Sketch: massing blocks ({ tris: flat [x,y,z…] native XY / output Z, colors: hex per triangle, lines: floor lines })
   * and parking ({ lines: stall lines, acc: accessible stall triangles, stripe, accColor }).
   */
  setSketch(mass, park) {
    if (this.sketch) { this.scene.remove(this.sketch); this.sketch.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.sketch = null; }
    const g = new THREE.Group();
    const P = (x, y, z) => [(x - this.cx) * this.k, (z - this.z0) * this.ex, -(y - this.cy) * this.k];
    if (mass?.tris?.length) {
      const n = mass.tris.length / 3, pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
      const c = new THREE.Color();
      for (let v = 0; v < n; v++) {
        const q = P(mass.tris[v * 3], mass.tris[v * 3 + 1], mass.tris[v * 3 + 2]);
        pos.set(q, v * 3);
        c.set(mass.colors[Math.floor(v / 3)]);                 // three converts sRGB hex to linear itself
        col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 }));
      m.name = 'sketchMass';
      m.userData.ids = mass.ids || [];
      m.userData.faces = mass.fis || [];
      g.add(m);
      if (mass.lines?.length) {
        const lp = new Float32Array(mass.lines.length);
        for (let i = 0; i < mass.lines.length; i += 3) lp.set(P(mass.lines[i], mass.lines[i + 1], mass.lines[i + 2]), i);
        const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
        g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x1f2937, transparent: true, opacity: 0.35 })));
      }
      if (mass.edges?.length) {                                 // crisp outlines, like a SketchUp model
        const ep = new Float32Array(mass.edges.length);
        for (let i = 0; i < mass.edges.length; i += 3) ep.set(P(mass.edges[i], mass.edges[i + 1], mass.edges[i + 2]), i);
        const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(ep, 3));
        const el = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x111827, transparent: true, opacity: 0.85 }));
        el.name = 'sketchEdges';
        g.add(el);
      }
    }
    if (park?.lines?.length) {
      const lp = new Float32Array(park.lines.length);
      for (let i = 0; i < park.lines.length; i += 3) lp.set(P(park.lines[i], park.lines[i + 1], park.lines[i + 2]), i);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
      g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: park.stripe || '#ffffff' })));
    }
    const fill = (arr, color, opacity = 1) => {
      if (!arr?.length) return;
      const ap = new Float32Array(arr.length);
      for (let i = 0; i < arr.length; i += 3) ap.set(P(arr[i], arr[i + 1], arr[i + 2]), i);
      const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3)); ag.computeVertexNormals();
      g.add(new THREE.Mesh(ag, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide, transparent: opacity < 1, opacity })));
    };
    fill(park?.islands, park?.greenColor || '#8cc084');
    fill(park?.drives, park?.lotColor || '#9aa3ad', 0.85);
    for (const x of park?.extra || []) fill(x.tris, x.color);
    if (park?.marks?.length) {
      const lp = new Float32Array(park.marks.length);
      for (let i = 0; i < park.marks.length; i += 3) lp.set(P(park.marks[i], park.marks[i + 1], park.marks[i + 2]), i);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
      g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#fde047' })));
    }
    for (const [arr, col, op] of [[park?.prop, '#e11d48', 1], [park?.propSb, '#f43f5e', 0.55]]) {      // property / setback lines
      if (!arr?.length) continue;
      const lp = new Float32Array(arr.length);
      for (let i = 0; i < arr.length; i += 3) lp.set(P(arr[i], arr[i + 1], arr[i + 2]), i);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3));
      g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: col, transparent: op < 1, opacity: op })));
    }
    if (park?.acc?.length) {
      const ap = new Float32Array(park.acc.length);
      for (let i = 0; i < park.acc.length; i += 3) ap.set(P(park.acc[i], park.acc[i + 1], park.acc[i + 2]), i);
      const ag = new THREE.BufferGeometry(); ag.setAttribute('position', new THREE.BufferAttribute(ap, 3));
      g.add(new THREE.Mesh(ag, new THREE.MeshBasicMaterial({ color: park.accColor || '#2563eb', side: THREE.DoubleSide })));
    }
    this.sketch = g;
    this.scene.add(g);
    if (this.sunMode) this._sketchSun();
  }
  _sketchSun() {
    const m = this.sketch?.getObjectByName('sketchMass');
    if (!m) return;
    m.castShadow = m.receiveShadow = this.sunMode === 'time';
    m.visible = this.sunMode !== 'hours';
    m.material.needsUpdate = true;
  }

  /**
   * Existing trees: [{ x, y (native), z (ground, output), h (output), r (native) }] as abstract low-poly trees at
   * true height on the exaggerated ground (like the buildings). Several crown forms — rounded clusters, ovals,
   * spreading canopies, columns and conifers — picked from each tree's proportions and position, turned and
   * tinted a little differently. Diagram look: pale crowns with outlines.
   */
  setTrees(list, opt = {}) {
    this._treeOpt = opt;
    if (this.trees) { this.scene.remove(this.trees); this.trees.traverse(o => { if (o.geometry && !o.geometry.userData.shared) o.geometry.dispose(); o.material?.dispose(); }); this.trees = null; }
    this._treeList = list; this._treeTiles = null;
    if (!list?.length || !this.g) return;
    // Trees the design removes (t.ghost): see-through red, no shadow — the demolition look.
    const ghosts = list.filter(t => t.ghost);
    if (ghosts.length) list = list.filter(t => !t.ghost);
    const F = (this._treeForms ||= treeForms());
    const g = new THREE.Group(), dg = !!this.diagram;
    const hash = t => { const v = Math.sin(t.x * 12.9898 + t.y * 78.233) * 43758.5453; return v - Math.floor(v); };
    const hash2 = t => { const v = Math.sin(t.x * 39.3468 + t.y * 11.1353) * 24634.6345; return v - Math.floor(v); };
    // Forms for Arkansas: mostly broadleaf crowns; pines (shortleaf / loblolly: tall bare trunk, open crown on top) and
    // eastern red cedar (dense narrow teardrop) where the lidar says evergreen (t.ev ≥ 0.6, leaf-off density), or —
    // without that — only for very slender trees. Each form comes in a few differently grown variants.
    const formOf = t => {
      const u = hash(t), ratio = t.h / Math.max(0.1, 2 * t.r * this.k), ev = t.ev == null ? null : t.ev >= 0.6;
      return t.form === 'pine' || t.form === 'cedar' ? t.form : t.form === 'broadleaf' ? (ratio < 0.95 ? 'spread' : ['round', 'oval', 'cluster', 'lumpy'][Math.floor(u * 4)])
        : ev === true ? (ratio > 2.2 && u < 0.5 ? 'cedar' : 'pine')
        : ev == null && ratio > 2.6 ? (u < 0.5 ? 'cedar' : 'pine')
        : ratio < 0.95 ? (u < 0.6 ? 'spread' : 'round') : ['round', 'oval', 'cluster', 'lumpy'][Math.floor(u * 4)];
    };
    // Tiles: the site is cut into a grid; each tile holds its trees three times over — full detail, simplified and
    // far (one faceted blob each) — and shows whichever suits its distance from the camera (see _treeLod).
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const t of list) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); y0 = Math.min(y0, t.y); y1 = Math.max(y1, t.y); }
    const TN = Math.max(1, Math.min(7, Math.round(Math.sqrt(list.length / 120)))), tw = (x1 - x0) / TN || 1, th = (y1 - y0) / TN || 1;
    const tiles = new Map();
    for (const t of list) {
      const key = Math.min(TN - 1, Math.floor((t.y - y0) / th)) * TN + Math.min(TN - 1, Math.floor((t.x - x0) / tw));
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push(t);
    }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3(), S = new THREE.Vector3();
    const base = new THREE.Color(opt.base || '#d7e3d4'), hsl = {}; base.getHSL(hsl);
    const edgeCol = base.clone().multiplyScalar(0.55);
    const outline = (mesh, eg, n) => {                       // crisp outlines for the diagram look
      const pos = eg.attributes.position.array, out = new Float32Array(pos.length * n), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { mesh.getMatrixAt(i, M); for (let k = 0; k < pos.length; k += 3) { v.set(pos[k], pos[k + 1], pos[k + 2]).applyMatrix4(M); out[i * pos.length + k] = v.x; out[i * pos.length + k + 1] = v.y; out[i * pos.length + k + 2] = v.z; } }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(out, 3));
      return new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: edgeCol, transparent: true, opacity: 0.6 }));
    };
    const crownMat = () => new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true });
    const trunkMat = () => new THREE.MeshLambertMaterial({ color: dg ? 0xb9b4aa : 0x5e4633 });
    this._treeTiles = [];
    for (const L of tiles.values()) {
      const n = L.length, cm = new Float32Array(n * 16), tm = new Float32Array(n * 16), col = new Float32Array(n * 3);
      const groups = new Map(), far = { broad: [], conifer: [] };
      let sx = 0, sy = 0, sz = 0, sr = 0;
      L.forEach((t, i) => {
        const form = formOf(t), u = hash(t), X = (t.x - this.cx) * this.k, Z = -(t.y - this.cy) * this.k, Y0 = (t.z - this.z0) * this.ex;
        const r = Math.max(0.6, t.r * this.k), h = Math.max(1.5, t.h), conifer = form === 'cedar' || form === 'pine';
        const crownH = form === 'cedar' ? h * (0.82 + 0.1 * u) : form === 'pine' ? h * (0.42 + 0.14 * u) : form === 'spread' ? Math.min(h * 0.5, r * 1.1) : Math.min(h * (0.62 + 0.12 * u), r * 2.2);
        const trunkH = h - crownH;
        // From the lidar where it has them: the crown's long direction and how stretched it is (same area as the
        // measured crown), and which way the crown sits off its top. Otherwise a random turn.
        const e = Math.sqrt(Math.max(1, Math.min(2, t.e || 1)));
        q.setFromAxisAngle(up, t.ang != null ? t.ang : u * Math.PI * 2);
        let ox = (t.ox || 0) * this.k * 0.6, oz = -(t.oy || 0) * this.k * 0.6; const ol = Math.hypot(ox, oz), om = 0.4 * r;
        if (ol > om) { ox *= om / ol; oz *= om / ol; }
        // Crown width = the lidar crown diameter (as an ellipse of the same area), top = the lidar tree height.
        M.compose(P.set(X + ox, Y0 + trunkH + crownH / 2, Z + oz), q, S.set(r * e, crownH / 2, r / e)); M.toArray(cm, i * 16);
        const painted = dg && opt.paint?.(t);
        if (painted) c.set(painted);
        else if (dg && !opt.natural?.(t)) c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + (u - 0.5) * 0.06)));
        else if (form === 'cedar') c.setHSL(0.33 + 0.04 * u, 0.32, 0.17 + 0.05 * u);
        else if (form === 'pine') c.setHSL(0.27 + 0.05 * u, 0.36, 0.22 + 0.06 * u);
        else c.setHSL(0.24 + 0.08 * u, 0.40 + 0.12 * u, 0.24 + 0.10 * ((u * 7) % 1));
        c.toArray(col, i * 3);
        const tr = Math.max(0.2, r * (form === 'pine' ? 0.1 : conifer ? 0.06 : 0.08));
        // The trunk leans from the root toward the crown.
        M.compose(P.set(X + ox / 2, Y0 + (trunkH + crownH * 0.3) / 2, Z + oz / 2), q, S.set(tr, trunkH + crownH * 0.3, tr)); M.toArray(tm, i * 16);
        const gk = `${form}|${Math.floor(hash2(t) * F.variants)}`;
        if (!groups.has(gk)) groups.set(gk, []);
        groups.get(gk).push(i);
        far[form === 'cedar' ? 'conifer' : 'broad'].push(i);
        sx += X; sy += Y0 + h / 2; sz += Z; sr += r;
      });
      const inst = (geo, mat, idx, src, name) => {
        const m = new THREE.InstancedMesh(geo, mat, idx.length);
        idx.forEach((ti, k) => { M.fromArray(src, ti * 16); m.setMatrixAt(k, M); if (name) { c.fromArray(col, ti * 3); m.setColorAt(k, c); } });
        m.castShadow = true;
        if (name) { m.name = name; m.userData.list = idx.map(ti => L[ti]); }
        return m;
      };
      const all = L.map((_, i) => i), lods = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
      for (const [gk, idx] of groups) {
        const [form, v] = gk.split('|');
        for (const lod of [0, 1]) {
          const m = inst(F[form][v][lod], crownMat(), idx, cm, 'crowns');
          lods[lod].add(m);
          if (dg) lods[lod].add(outline(m, F.edge(form, v, lod), idx.length));
        }
      }
      for (const k of ['broad', 'conifer']) if (far[k].length) lods[2].add(inst(F.far[k], crownMat(), far[k], cm, 'crowns'));
      lods[0].add(inst(F.trunk, trunkMat(), all, tm));
      lods[1].add(inst(F.trunkFar, trunkMat(), all, tm));
      lods[2].add(inst(F.trunkFar, trunkMat(), all, tm));
      const ctr = new THREE.Vector3(sx / n, sy / n, sz / n); let rad = 0;
      L.forEach((t) => { rad = Math.max(rad, Math.hypot((t.x - this.cx) * this.k - ctr.x, -(t.y - this.cy) * this.k - ctr.z)); });
      lods[1].visible = lods[2].visible = false;
      g.add(...lods);
      this._treeTiles.push({ lods, ctr, rad, r: sr / n, lod: 0 });
    }
    this._treeCount = list.length;
    this._treeLod(0);
    if (ghosts.length) {
      const gm = new THREE.MeshLambertMaterial({ color: 0xe0524a, transparent: true, opacity: 0.32, depthWrite: false });
      const gc = new THREE.InstancedMesh(F.round[0][1], gm, ghosts.length), gt = new THREE.InstancedMesh(F.trunk, gm.clone(), ghosts.length);
      ghosts.forEach((t, i) => {
        const X = (t.x - this.cx) * this.k, Z = -(t.y - this.cy) * this.k, Y0 = (t.z - this.z0) * this.ex;
        const r = Math.max(0.6, t.r * this.k), h = Math.max(1.5, t.h), crownH = Math.min(h * 0.68, r * 2.2), trunkH = h - crownH;
        M.compose(new THREE.Vector3(X, Y0 + trunkH + crownH / 2, Z), q.identity(), new THREE.Vector3(r, crownH / 2, r)); gc.setMatrixAt(i, M);
        const tr = Math.max(0.2, r * 0.08);
        M.compose(new THREE.Vector3(X, Y0 + trunkH / 2, Z), q, new THREE.Vector3(tr, trunkH, tr)); gt.setMatrixAt(i, M);
      });
      gc.renderOrder = gt.renderOrder = 3; gc.name = 'ghost-trees'; gc.userData.list = ghosts;
      g.add(gc, gt);
    }
    g.name = 'trees';
    this.trees = g; this.scene.add(g);
    this._treeFade();
  }

  /**
   * Level of detail for the trees, every frame: each tile shows full, simplified or far trees by how big its crowns
   * are on screen. The cut-offs move with the frame rate — when frames get slow, detail drops until they recover.
   */
  _treeLod(dt) {
    const T = this._treeTiles; if (!T?.length) return;
    let ql = this._treeQ ?? 1;
    if (dt > 0 && dt < 250 && this._treeCount > 200) {
      this._ft = this._ft ? this._ft * 0.9 + dt * 0.1 : dt;
      if (this._ft > 40) ql = Math.max(0.04, ql * 0.96); else if (this._ft < 22) ql = Math.min(1, ql * 1.01);
      this._treeQ = ql;
    }
    const cam = this.camera.position, f = this.renderer.domElement.clientHeight / (2 * Math.tan(this.camera.fov * Math.PI / 360));
    for (const t of T) {
      const d = Math.max(1e-3, cam.distanceTo(t.ctr) - t.rad), px = 2 * t.r * f / d * ql;
      // (a little slack before switching back, so tiles on a boundary don't flicker)
      const want = px > 70 ? 0 : px > 14 ? 1 : 2, keep = t.lod === 0 ? px > 58 : t.lod === 1 ? px > 11.5 && px <= 84 : px <= 17;
      const lod = keep ? t.lod : want;
      if (lod !== t.lod || !t.lods[lod].visible) { t.lod = lod; t.lods.forEach((o, i) => { o.visible = i === lod; }); }
    }
  }

  /**
   * Buildings from Revit: [{ id, buckets: [{ mat, pos (Float32, native XY / output Z, 9 per triangle) }], materials:
   * [{ rgb, render, transparency, tex (base64), mime, sx, sy (native) }], zmin, paint (diagram colour or null) }].
   * One mesh per material: render colour, Revit transparency (glass), textures mapped by the face's direction at their
   * real-world size. Heights stay true scale on the exaggerated ground, like the other buildings. Cached.
   */
  setRevit(list) {
    const key = list?.length ? `${list.map(o => `${o.id}:${o.paint || ''}:${o.buckets.length}`).join('|')}:${this.ex}:${this.cx}` : '';
    if (this.revit && this._rvKey === key && this._rvList?.every((o, i) => o.buckets === list[i]?.buckets)) return;
    if (this.revit) { this.scene.remove(this.revit); this.revit.traverse(o => { o.geometry?.dispose(); if (o.material && !o.material.userData.keep) o.material.dispose(); }); this.revit = null; }
    this._rvKey = key; this._rvList = list;
    if (!list?.length || !this.g) return;
    const g = new THREE.Group(), tex = (this._rvTex ||= new Map());
    for (const o of list) for (const b of o.buckets) {
      const m = o.materials[b.mat] || {}, a = b.pos, n = a.length / 3;
      const pos = new Float32Array(n * 3), uv = new Float32Array(n * 2);
      const zb = (o.zmin - this.z0) * this.ex;
      for (let v = 0; v < n; v++) { pos[v * 3] = (a[v * 3] - this.cx) * this.k; pos[v * 3 + 1] = zb + (a[v * 3 + 2] - o.zmin); pos[v * 3 + 2] = -(a[v * 3 + 1] - this.cy) * this.k; }
      // Box mapping: each triangle takes the two axes across its normal; one tile = the texture's real-world size.
      const tx = Math.max(0.1, (m.sx || 0) * this.k) || 8, ty = Math.max(0.1, (m.sy || m.sx || 0) * this.k) || 8;
      for (let t = 0; t < n; t += 3) {
        const ax = pos[t * 3 + 3] - pos[t * 3], ay = pos[t * 3 + 4] - pos[t * 3 + 1], az = pos[t * 3 + 5] - pos[t * 3 + 2];
        const bx = pos[t * 3 + 6] - pos[t * 3], by = pos[t * 3 + 7] - pos[t * 3 + 1], bz = pos[t * 3 + 8] - pos[t * 3 + 2];
        const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
        for (let k = 0; k < 3; k++) {
          const X = pos[(t + k) * 3], Y = pos[(t + k) * 3 + 1], Z = pos[(t + k) * 3 + 2];
          const [u, w] = ny >= nx && ny >= nz ? [X, Z] : nx >= nz ? [Z, Y] : [X, Y];
          uv[(t + k) * 2] = u / tx; uv[(t + k) * 2 + 1] = w / ty;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const c = o.paint || (m.render ? `rgb(${m.render.join(',')})` : m.rgb ? `rgb(${m.rgb.join(',')})` : '#c8c8c8');
      const op = 1 - Math.max(0, Math.min(95, m.transparency || 0)) / 100;
      const mat = new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1 });
      if (m.tex && !o.paint) {
        const tk = `${m.mime}:${m.tex.length}:${m.tex.slice(0, 64)}`;
        let T = tex.get(tk);
        if (!T) { T = new THREE.TextureLoader().load(`data:${m.mime};base64,${m.tex}`, () => { this.dirty = true; }); T.wrapS = T.wrapT = THREE.RepeatWrapping; T.colorSpace = THREE.SRGBColorSpace; tex.set(tk, T); }
        mat.map = T; mat.color.set(0xffffff);
      }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = true; mesh.userData.rvId = o.id; mesh.name = 'revitBuilding';
      g.add(mesh);
      if (this.diagram) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), new THREE.LineBasicMaterial({ color: 0x6b7280 })); g.add(e); }
    }
    this.revit = g; this.scene.add(g);
  }

  /** Diagram annotations: [{ tris: flat display [x,y,z…], edges: flat display pairs, color, opacity }]. */
  setNotes(items) {
    if (this.notes) { this.scene.remove(this.notes); this.notes.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.notes = null; }
    if (!items?.length) return;
    const g = new THREE.Group(), P = (x, y, z) => [(x - this.cx) * this.k, (z - this.z0) * this.ex, -(y - this.cy) * this.k];
    const buf = arr => { const a = new Float32Array(arr.length); for (let i = 0; i < arr.length; i += 3) a.set(P(arr[i], arr[i + 1], arr[i + 2]), i); return a; };
    for (const it of items) {
      if (it.tris?.length) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(buf(it.tris), 3)); geo.computeVertexNormals();
        const op = it.opacity ?? 1;
        g.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: it.color, side: THREE.DoubleSide, transparent: op < 1, opacity: op, depthWrite: op >= 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })));
      }
      if (it.edges?.length) {
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(buf(it.edges), 3));
        g.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: it.edgeColor || it.color })));
      }
    }
    this.notes = g; this.scene.add(g);
  }
  /** See-through trees: 1 = solid … 0.1 = barely there. Kept across rebuilds. */
  setTreeOpacity(a) { this._treeAlpha = Math.max(0.05, Math.min(1, a ?? 1)); this._treeFade(); }
  _treeFade() {
    const a = this._treeAlpha ?? 1; if (!this.trees) return;
    this.trees.traverse(o => {
      const m = o.material; if (!m) return;
      if (m.userData.o0 == null) { m.userData.o0 = m.opacity; m.userData.t0 = m.transparent; m.userData.d0 = m.depthWrite; }
      m.opacity = m.userData.o0 * a; m.transparent = m.userData.t0 || a < 1; m.depthWrite = a < 1 ? false : m.userData.d0; m.needsUpdate = true;
    });
  }
  /** North arrow: { tris, edges, color } flat [x,y,z…] (native XY, output Z), or null. Its colour, with a contrasting edge. */
  setNorth(it) {
    if (this.north) { this.scene.remove(this.north); this.north.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.north = null; }
    if (!it?.tris?.length || !this.g) return;
    const g = new THREE.Group(), buf = arr => { const a = new Float32Array(arr.length); for (let i = 0; i < arr.length; i += 3) { a[i] = (arr[i] - this.cx) * this.k; a[i + 1] = (arr[i + 2] - this.z0) * this.ex; a[i + 2] = -(arr[i + 1] - this.cy) * this.k; } return a; };
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(buf(it.tris), 3));
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: it.color || '#ffffff', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.renderOrder = 4; g.add(m);
    if (it.edges?.length) {
      const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(buf(it.edges), 3));
      const l = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: it.edgeColor || 0x2b3338 })); l.renderOrder = 5; g.add(l);
    }
    this.north = g; this.scene.add(g);
  }
  /** Diagram look: light background, pale buildings with crisp outlines. */
  setDiagram(on) {
    this.diagram = on;
    this._applyBg();
    this._hemi = this._hemi || this.scene.children.find(o => o.isHemisphereLight);
    if (this._hemi) this._hemi.intensity = on ? 1.15 : 0.85;
    this._bldgStyle();
    if (this._treeList && this._treeDg !== on) { this._treeDg = on; this.setTrees(this._treeList, this._treeOpt); }
  }
  /** Background for presentation images: null = the normal look, 'transparent', or a CSS colour. Shown live. */
  setBackdrop(bg) { this._backdrop = bg || null; this._applyBg(); }
  _applyBg() {
    const base = this.diagram ? 0xf6f6f3 : 0x1c2226, b = this._backdrop, fog = this.scene.fog;
    const clear = b === 'transparent';
    if (clear) this.renderer.setClearColor(0x000000, 0);
    else { this.renderer.setClearColor(b || base, 1); fog.color.set(b || base); }
    // Distance haze blends toward the background colour, so there is none over a see-through background.
    const nf = this._fogNF || [1e6, 2e6];
    fog.near = clear ? 1e12 : nf[0]; fog.far = clear ? 2e12 : nf[1];
    this.el.classList.toggle('v3-clear', clear);
  }
  /**
   * The current view as an image at any size: a 2D canvas `width` px wide (same shape as the view), with the
   * backdrop set by setBackdrop. Capped at what the graphics card can draw.
   */
  renderImage(width) {
    const r = this.renderer, el = r.domElement, gl = r.getContext();
    const cap = Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096, 8192);
    const asp = el.height / el.width;
    let W = Math.max(16, Math.round(width || el.width)), H = Math.round(W * asp);
    const f = Math.min(1, cap / W, cap / H); W = Math.round(W * f); H = Math.round(H * f);
    const pr = r.getPixelRatio(), draft = this.draft?.visible;
    if (this.draft) this.draft.visible = false;
    r.setPixelRatio(1); r.setSize(W, H, false);
    this._nav(0);
    for (const fr of Object.values(this.frames)) fr();
    r.render(this.scene, this.camera);
    const out = document.createElement('canvas'); out.width = W; out.height = H;
    out.getContext('2d').drawImage(el, 0, 0, W, H);
    if (this.draft) this.draft.visible = draft;
    r.setPixelRatio(pr); this.resize();
    r.render(this.scene, this.camera);
    return out;
  }
  /** A line being traced or edited on the ground (native XY + output Z points), drawn over everything; null clears
   *  it. opt.mids: smaller dots (where a point can be added); opt.sel: index of the highlighted point. */
  setDraft(pts, closed = false, opt = {}) {
    if (this.draft) { this.scene.remove(this.draft); this.draft.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.draft = null; }
    if (!pts?.length) return;
    const geoOf = list => {
      const a = new Float32Array(list.length * 3);
      list.forEach((p, i) => { const v = this.world(p[0], p[1], p[2]); a[i * 3] = v.x; a[i * 3 + 1] = v.y; a[i * 3 + 2] = v.z; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); return g;
    };
    const dots = (list, color, size, order) => { const o = new THREE.Points(geoOf(list), new THREE.PointsMaterial({ color, size, sizeAttenuation: false, depthTest: false, transparent: true })); o.renderOrder = order; return o; };
    const grp = new THREE.Group();
    const line = new (closed ? THREE.LineLoop : THREE.Line)(geoOf(pts), new THREE.LineBasicMaterial({ color: 0xe8913f, depthTest: false, transparent: true }));
    line.renderOrder = 996;
    grp.add(line);
    if (opt.mids?.length) grp.add(dots(opt.mids, 0xe8913f, 6, 997));
    grp.add(dots(pts, 0xffffff, opt.mids ? 10 : 7, 998));
    if (opt.sel != null && pts[opt.sel]) grp.add(dots([pts[opt.sel]], 0xe8913f, 14, 999));
    this.draft = grp; this.scene.add(grp);
  }
  /** Ground elevation (output units, as displayed) at native XY; the model's base where there is no ground. */
  groundAt(x, y) {
    const Y = this.groundY((x - this.cx) * this.k, -(y - this.cy) * this.k);
    return Number.isNaN(Y) ? this.z0 : Y / this.ex + this.z0;
  }

  _bldgStyle() {
    if (!this.bldg) return;
    const cols = this.diagram && this._bldgOpt?.colors, geo = this.bldg.geometry;
    if (cols) {
      const n = geo.attributes.position.count, a = new Float32Array(n * 3), c = new THREE.Color();
      for (let v = 0; v < n; v++) { c.set(cols[Math.floor(v / 3)] || '#f4f4f1'); a[v * 3] = c.r; a[v * 3 + 1] = c.g; a[v * 3 + 2] = c.b; }
      geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
    }
    this.bldg.material.vertexColors = !!cols;
    this.bldg.material.color.set(cols ? 0xffffff : this.diagram ? 0xf4f4f1 : 0xe7e2d8);
    this.bldg.material.needsUpdate = true;
    if (this.bldgEdges) { this.scene.remove(this.bldgEdges); this.bldgEdges.geometry.dispose(); this.bldgEdges.material.dispose(); this.bldgEdges = null; }
    if (this.diagram) {
      this.bldgEdges = new THREE.LineSegments(new THREE.EdgesGeometry(this.bldg.geometry, 25), new THREE.LineBasicMaterial({ color: 0x6b7280 }));
      this.scene.add(this.bldgEdges);
    }
  }

  /** Water-flow particles: a Flow instance (native XY); updated every frame while shown. */
  setFlow(flow, water) {
    this.flow = flow;
    if (this.flowPts) { this.scene.remove(this.flowPts); this.flowPts.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.flowPts = null; }
    this.setFlowWater(flow ? water : null);
    if (!flow) { delete this.frames.flow; return; }
    // Each particle: a bright head plus a tail through its last few positions, fading into the ground.
    const T = 16, n = flow.n;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.flowPts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xbae6fd, size: 3, sizeAttenuation: false }));
    const tgeo = new THREE.BufferGeometry();
    const tp = new Float32Array(n * (T - 1) * 6), tc = new Float32Array(n * (T - 1) * 6);
    for (let p = 0; p < n; p++) for (let t = 0; t < T - 1; t++) {
      for (let e = 0; e < 2; e++) {
        const f = 1 - (t + e) / (T - 1), o = ((p * (T - 1) + t) * 2 + e) * 3;
        tc[o] = 0.11 + (0.49 - 0.11) * f; tc[o + 1] = 0.13 + (0.83 - 0.13) * f; tc[o + 2] = 0.15 + (0.99 - 0.15) * f;
      }
    }
    tgeo.setAttribute('position', new THREE.BufferAttribute(tp, 3));
    tgeo.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    const tails = new THREE.LineSegments(tgeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 }));
    this.flowPts.add(tails);
    this.flowPts.frustumCulled = tails.frustumCulled = false;
    this.scene.add(this.flowPts);
    const hist = new Float32Array(n * T * 3); // newest first
    let filled = false;
    this.frames.flow = () => {
      flow.step();
      const a = geo.attributes.position.array;
      for (let p = 0; p < n; p++) {
        const zz = flow.zAt(flow.px[p], flow.py[p]);
        const x = (flow.px[p] - this.cx) * this.k, y = Number.isFinite(zz) ? (zz - this.z0) * this.ex + 0.3 * this.ex : -1e5, z = -(flow.py[p] - this.cy) * this.k;
        a[p * 3] = x; a[p * 3 + 1] = y; a[p * 3 + 2] = z;
        const h = p * T * 3;
        if (!filled || flow.age[p] <= 1 || y < -1e4) { for (let t = 0; t < T; t++) { hist[h + t * 3] = x; hist[h + t * 3 + 1] = y; hist[h + t * 3 + 2] = z; } }
        else { hist.copyWithin(h + 3, h, h + (T - 1) * 3); hist[h] = x; hist[h + 1] = y; hist[h + 2] = z; }
        for (let t = 0; t < T - 1; t++) {
          const o = (p * (T - 1) + t) * 6;
          tp[o] = hist[h + t * 3]; tp[o + 1] = hist[h + t * 3 + 1]; tp[o + 2] = hist[h + t * 3 + 2];
          tp[o + 3] = hist[h + t * 3 + 3]; tp[o + 4] = hist[h + t * 3 + 4]; tp[o + 5] = hist[h + t * 3 + 5];
        }
      }
      filled = true;
      geo.attributes.position.needsUpdate = true;
      tgeo.attributes.position.needsUpdate = true;
    };
  }

  /** Standing water and streams for the water-flow view: { ponds: { mask }, streams: { seg, w, q, n } } from Flow. */
  setFlowWater(water) {
    if (this.pond) { this.scene.remove(this.pond); this.pond.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.pond = null; }
    const f = this.flow; if (!f || !water) return;
    const G = f.g, grp = new THREE.Group(), X = x => (x - this.cx) * this.k, Z = y => -(y - this.cy) * this.k, Y = z => (z - this.z0) * this.ex;
    const mask = water.ponds?.mask;
    if (mask && water.ponds.list.length) {
      // Water surface: one square per ponded node, at the level the low spot fills to before it spills.
      let n = 0; for (let q = 0; q < mask.length; q++) if (mask[q]) n++;
      const pos = new Float32Array(n * 18), h = G.s / 2; let o = 0;
      for (let q = 0; q < mask.length; q++) {
        if (!mask[q]) continue;
        const x = G.x0 + (q % G.nx) * G.s, y = G.y0 + ((q / G.nx) | 0) * G.s, yy = Y(f.zf[q]) + 0.05 * this.ex;
        const x0 = X(x - h), x1 = X(x + h), z0 = Z(y - h), z1 = Z(y + h);
        pos.set([x0, yy, z0, x1, yy, z0, x1, yy, z1, x0, yy, z0, x1, yy, z1, x0, yy, z1], o); o += 18;
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0x3b82f6, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }));
      m.renderOrder = 2; grp.add(m);
    }
    const S = water.streams;
    if (S?.n) {
      const pos = new Float32Array(S.n * 6), col = new Float32Array(S.n * 6), lift = 0.35 * this.ex;
      for (let k = 0; k < S.n; k++) {
        const q = S.q[k], t = f.to[q], a = 0.45 + 0.55 * S.w[k];
        pos.set([X(S.seg[k * 4]), Y(f.z[q]) + lift, Z(S.seg[k * 4 + 1]), X(S.seg[k * 4 + 2]), Y(f.z[t]) + lift, Z(S.seg[k * 4 + 3])], k * 6);
        for (let e = 0; e < 2; e++) col.set([0.22 * a, 0.59 * a, 1.0 * a], k * 6 + e * 3);
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      grp.add(new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95 })));
    }
    this.pond = grp; this.scene.add(grp);
  }

  /**
   * Sun. mode 'off' (default lighting), 'time' (light from the sun's position with cast shadows) or 'hours'
   * (terrain and buildings coloured by hours of direct sun). opts:
   *   time:  { dir: [x, y, z] toward the sun in scene axes, alt (degrees) }
   *   hours: { colorAt(x, y) -> [r, g, b] for native XY on the ground,
   *            surf: { S (positions: native XY, output Z, as the buildings are drawn), idx, col (r, g, b per point) } }
   */
  setSun(mode, opts = {}) {
    const R = this.renderer, sun = this.sun, hemi = this.scene.children.find(o => o.isHemisphereLight);
    const size = this.g ? Math.max((this.g.nx - 1) * this.g.s, (this.g.ny - 1) * this.g.s) * this.k : 1000;
    const mid = this.g ? ((this.zmin + this.zmax) / 2 - this.z0) * this.ex : 0;
    // Restore the defaults first.
    R.shadowMap.enabled = false;
    sun.castShadow = false;
    sun.position.set(-0.6, 1, 0.45); sun.intensity = 1.35;
    if (sun.target.parent) { sun.target.position.set(0, 0, 0); }
    if (hemi) hemi.intensity = 0.85;
    if (this.mesh) { this.mesh.castShadow = this.mesh.receiveShadow = false; }
    if (this.bldg) { this.bldg.castShadow = this.bldg.receiveShadow = false; this.bldg.visible = true; }
    if (this.sunSurf) { this.scene.remove(this.sunSurf); this.sunSurf.geometry.dispose(); this.sunSurf.material.dispose(); this.sunSurf = null; }
    if (this.mat && this._sunMap !== undefined) { this.mat.map = this._sunMap; this.mat.needsUpdate = true; this._sunMap = undefined; this._sunColorsDirty = true; }
    if (this.mat) this.mat.needsUpdate = true;
    if (this.bldg) this.bldg.material.needsUpdate = true;
    this.sunMode = mode;
    this._sketchSun();
    if (mode === 'time') {
      if (!sun.target.parent) this.scene.add(sun.target);
      sun.target.position.set(0, mid, 0);
      const [dx, dy, dz] = opts.dir;
      sun.position.set(dx * size * 2, mid + dy * size * 2, dz * size * 2);
      const up = Math.max(0, Math.min(1, opts.alt / 12));            // fades in over the first 12° above the horizon
      sun.intensity = opts.alt > 0 ? 0.25 + 1.55 * up : 0;
      if (hemi) hemi.intensity = opts.alt > 0 ? 0.45 + 0.15 * up : 0.3;
      R.shadowMap.enabled = opts.alt > 0;
      R.shadowMap.type = THREE.PCFSoftShadowMap;
      sun.castShadow = opts.alt > 0;
      const cam = sun.shadow.camera, half = size * 0.75;
      cam.left = -half; cam.right = half; cam.top = half; cam.bottom = -half;
      cam.near = size * 0.5; cam.far = size * 5;
      cam.updateProjectionMatrix();
      sun.shadow.mapSize.set(4096, 4096);
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = size * 0.0006;
      sun.shadow.map?.dispose(); sun.shadow.map = null;
      if (this.mesh) { this.mesh.castShadow = true; this.mesh.receiveShadow = true; }
      if (this.bldg) { this.bldg.castShadow = true; this.bldg.receiveShadow = true; }
      R.shadowMap.needsUpdate = true;
      if (this.mat) this.mat.needsUpdate = true;          // shaders recompile with shadows on
      if (this.bldg) this.bldg.material.needsUpdate = true;
    } else if (mode === 'hours') {
      if (this.mesh && opts.colorAt) {
        const geo = this.mesh.geometry, pos = geo.attributes.position.array, col = geo.attributes.color.array;
        for (let q = 0; q < pos.length / 3; q++) {
          const x = pos[q * 3] / this.k + this.cx, y = -pos[q * 3 + 2] / this.k + this.cy;
          const c = opts.colorAt(x, y);
          col[q * 3] = c[0]; col[q * 3 + 1] = c[1]; col[q * 3 + 2] = c[2];
        }
        geo.attributes.color.needsUpdate = true;
        this._sunMap = this.mat.map; this.mat.map = null; this.mat.needsUpdate = true;
      }
      if (opts.surf?.idx?.length) {
        // Roofs and walls split into small triangles, each corner coloured by its own sun hours.
        const S = opts.surf.S, n = S.length / 3, pos = new Float32Array(n * 3);
        for (let v = 0; v < n; v++) {
          pos[v * 3] = (S[v * 3] - this.cx) * this.k; pos[v * 3 + 1] = (S[v * 3 + 2] - this.z0) * this.ex; pos[v * 3 + 2] = -(S[v * 3 + 1] - this.cy) * this.k;
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(opts.surf.col, 3));
        geo.setIndex(new THREE.BufferAttribute(opts.surf.idx, 1));
        geo.computeVertexNormals();
        // Unlit, so a colour reads exactly as the legend (lighting made sunny walls look dull) — with a light shade
        // by orientation (roofs full, walls a little darker) so the forms stay readable.
        const nrm = geo.attributes.normal.array, src = opts.surf.col, col = new Float32Array(src.length), lin = new THREE.Color();
        for (let v = 0; v < n; v++) {
          const f = 0.8 + 0.2 * Math.abs(nrm[v * 3 + 1]);
          lin.setRGB(src[v * 3], src[v * 3 + 1], src[v * 3 + 2], THREE.SRGBColorSpace);
          col[v * 3] = lin.r * f; col[v * 3 + 1] = lin.g * f; col[v * 3 + 2] = lin.b * f;
        }
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        this.sunSurf = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
        this.scene.add(this.sunSurf);
        if (this.bldg) this.bldg.visible = false;
      }
    }
  }

  /** Wind streaks: a WindField (native XY), drawn a little above the ground, updated every frame while shown. */
  setWind(field, zAt) {
    if (this.windPts) { this.scene.remove(this.windPts); this.windPts.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.windPts = null; }
    delete this.frames.wind;
    if (!field) return;
    const T = 12, n = field.n;
    const tp = new Float32Array(n * (T - 1) * 6), tc = new Float32Array(n * (T - 1) * 6);
    const BG = [0.11, 0.13, 0.15];                                     // tails fade toward the background
    const tgeo = new THREE.BufferGeometry();
    tgeo.setAttribute('position', new THREE.BufferAttribute(tp, 3));
    tgeo.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    this.windPts = new THREE.LineSegments(tgeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85 }));
    this.windPts.frustumCulled = false;
    this.scene.add(this.windPts);
    const hist = new Float32Array(n * T * 3);
    const lift = (this.g ? this.g.s : 3) * 6 * this.k;                  // streaks float a little above the ground
    let filled = false;
    this.frames.wind = () => {
      field.step();
      for (let p = 0; p < n; p++) {
        const inside = field.inBox(p), zz = inside ? zAt(field.px[p], field.py[p]) : NaN;
        const x = (field.px[p] - this.cx) * this.k, y = Number.isFinite(zz) ? (zz - this.z0) * this.ex + lift : -1e5, z = -(field.py[p] - this.cy) * this.k;
        const h = p * T * 3;
        if (!filled || field.age[p] <= 1 || y < -1e4) { for (let t = 0; t < T; t++) { hist[h + t * 3] = x; hist[h + t * 3 + 1] = y; hist[h + t * 3 + 2] = z; } }
        else { hist.copyWithin(h + 3, h, h + (T - 1) * 3); hist[h] = x; hist[h + 1] = y; hist[h + 2] = z; }
        const col = field.color(p);
        for (let t = 0; t < T - 1; t++) {
          const o = (p * (T - 1) + t) * 6;
          tp[o] = hist[h + t * 3]; tp[o + 1] = hist[h + t * 3 + 1]; tp[o + 2] = hist[h + t * 3 + 2];
          tp[o + 3] = hist[h + t * 3 + 3]; tp[o + 4] = hist[h + t * 3 + 4]; tp[o + 5] = hist[h + t * 3 + 5];
          for (let e = 0; e < 2; e++) {
            const f = 1 - (t + e) / (T - 1), c = o + e * 3;
            tc[c] = BG[0] + (col[0] - BG[0]) * f; tc[c + 1] = BG[1] + (col[1] - BG[1]) * f; tc[c + 2] = BG[2] + (col[2] - BG[2]) * f;
          }
        }
      }
      filled = true;
      tgeo.attributes.position.needsUpdate = true;
      tgeo.attributes.color.needsUpdate = true;
    };
  }

  /**
   * Colour every building face (map buildings, Sketch blocks, Revit buildings) by fn(x, y, hAbove, nx, ny, up) →
   * [r, g, b] (x, y native; hAbove output units above the ground; nx, ny horizontal normal in native axes; up = the
   * normal's vertical part). Draws coloured copies and hides the originals; fn = null puts the originals back.
   */
  paintFaces(fn, groundAt) {
    if (this.paint) { this.scene.remove(this.paint); this.paint.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); }); this.paint = null; }
    for (const m of this._painted || []) m.visible = true;
    this._painted = [];
    if (!fn) return;
    const targets = [];
    if (this.bldg) targets.push(this.bldg);
    this.sketch?.traverse(o => { if (o.isMesh && o.name === 'sketchMass') targets.push(o); });
    this.revit?.traverse(o => { if (o.isMesh) targets.push(o); });
    const grp = new THREE.Group(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
    for (const m of targets) {
      m.updateMatrixWorld();
      const src = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = src.attributes.position, cnt = P.count;
      const pos = new Float32Array(cnt * 3), col = new Float32Array(cnt * 3);
      for (let v = 0; v + 2 < cnt; v += 3) {
        a.fromBufferAttribute(P, v).applyMatrix4(m.matrixWorld); b.fromBufferAttribute(P, v + 1).applyMatrix4(m.matrixWorld); c.fromBufferAttribute(P, v + 2).applyMatrix4(m.matrixWorld);
        pos.set([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z], v * 3);
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); const L = n.length() || 1; n.divideScalar(L);
        const X = (a.x + b.x + c.x) / 3, Y = (a.y + b.y + c.y) / 3, Z = (a.z + b.z + c.z) / 3;
        const x = X / this.k + this.cx, y = -Z / this.k + this.cy, gz = groundAt ? groundAt(x, y) : NaN;
        const hAbove = Number.isFinite(gz) ? Y - (gz - this.z0) * this.ex : Y;
        const rgb = fn(x, y, hAbove, n.x, -n.z, n.y) || [0.7, 0.7, 0.7];
        for (let k = 0; k < 3; k++) col.set(rgb, (v + k) * 3);
      }
      if (src !== m.geometry) src.dispose();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      grp.add(new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true })));
      m.visible = false; this._painted.push(m);
    }
    grp.name = 'windFaces';
    this.paint = grp; this.scene.add(grp);
  }

  setExaggeration(ex) { this.ex = ex; }

  /** The current view as an image (renders a frame first so the drawing buffer is fresh). */
  snapshot() {
    this._nav(0);
    for (const f of Object.values(this.frames)) f();
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement;
  }

  // ---- Sketching in 3D: native XY + output Z <-> screen, and picking the ground / sketch blocks under the cursor.
  world(x, y, z) { return new THREE.Vector3((x - this.cx) * this.k, (z - this.z0) * this.ex, -(y - this.cy) * this.k); }
  native(v) { return [v.x / this.k + this.cx, -v.z / this.k + this.cy, v.y / this.ex + this.z0]; }
  /** Screen position (px in the stage) of a native point, or null when it is behind the camera. */
  project(x, y, z) {
    const v = this.world(x, y, z).project(this.camera);
    if (v.z > 1 || v.z < -1) return null;
    return [(v.x + 1) / 2 * this.el.clientWidth, (1 - v.y) / 2 * this.el.clientHeight];
  }
  _ray(sx, sy) {
    this._rc = this._rc || new THREE.Raycaster();
    this._rc.setFromCamera(new THREE.Vector2(sx / this.el.clientWidth * 2 - 1, 1 - sy / this.el.clientHeight * 2), this.camera);
    return this._rc;
  }
  /** Terrain height (world y) under world (X, Z), from the displayed mesh; NaN off the model. */
  groundY(X, Z) {
    const g = this.g, m = this.mesh; if (!g || !m) return NaN;
    const { cols, rows } = m.userData, st = this.step;
    const c = ((X / this.k + this.cx) - g.x0) / (g.s * st), r = ((-Z / this.k + this.cy) - g.y0) / (g.s * st);
    if (!(c >= 0 && r >= 0 && c <= cols - 1 && r <= rows - 1)) return NaN;
    const c0 = Math.min(cols - 2, Math.floor(c)), r0 = Math.min(rows - 2, Math.floor(r)), fc = c - c0, fr = r - r0;
    const P = m.geometry.attributes.position.array, y = (rr, cc) => P[(rr * cols + cc) * 3 + 1];
    return (y(r0, c0) * (1 - fc) + y(r0, c0 + 1) * fc) * (1 - fr) + (y(r0 + 1, c0) * (1 - fc) + y(r0 + 1, c0 + 1) * fc) * fr;
  }
  /** Ground point under the cursor: [x, y, z] native XY + output Z, or null. Marches the ray over the height grid. */
  pickGround(sx, sy) {
    if (!this.mesh) return null;
    const { ray } = this._ray(sx, sy), o = ray.origin, d = ray.direction;
    const bb = this.mesh.geometry.boundingBox || (this.mesh.geometry.computeBoundingBox(), this.mesh.geometry.boundingBox);
    const ymax = bb.max.y + 1, ymin = bb.min.y - 1;
    let t0 = 0, t1;
    if (o.y > ymax) { if (d.y >= 0) return null; t0 = (ymax - o.y) / d.y; }
    t1 = d.y < 0 ? (ymin - o.y) / d.y : t0 + this.camera.far;
    const cell = this.g.s * this.step * this.k * 0.5, h = Math.hypot(d.x, d.z);
    const dt = Math.max((t1 - t0) / 6000, cell / Math.max(h, 1e-3));
    const f = t => { const y = this.groundY(o.x + d.x * t, o.z + d.z * t); return Number.isNaN(y) ? NaN : o.y + d.y * t - y; };
    let pt = t0, pf = f(t0);
    for (let t = t0 + dt; t <= t1 + dt; t += dt) {
      const ft = f(t);
      if (pf > 0 && ft <= 0) {
        let a = pt, b = t;
        for (let i = 0; i < 24; i++) { const mid = (a + b) / 2; if (f(mid) > 0) a = mid; else b = mid; }
        return this.native(o.clone().addScaledVector(d, b));
      }
      if (!Number.isNaN(ft)) { pt = t; pf = ft; }
    }
    return null;
  }
  /** Two points on the cursor ray, as native XY + output Z (as displayed). */
  rayPoints(sx, sy) {
    const { ray } = this._ray(sx, sy);
    return [this.native(ray.origin), this.native(ray.origin.clone().addScaledVector(ray.direction, this.camera.far * 0.1))];
  }
  /** Point on the horizontal plane at output elevation z under the cursor (native XY), or null. */
  pickPlane(sx, sy, z) {
    const { ray } = this._ray(sx, sy), o = ray.origin, d = ray.direction, Y = (z - this.z0) * this.ex;
    if (Math.abs(d.y) < 1e-9) return null;
    const t = (Y - o.y) / d.y; if (t <= 0) return null;
    return this.native(o.clone().addScaledVector(d, t)).slice(0, 2);
  }
  /** Sketch block under the cursor: { id, at: [x, y, z] } or null. */
  pickSketch(sx, sy) {
    const m = this.sketch?.getObjectByName('sketchMass');
    if (!m) return null;                       // (still pickable while sun hours hide it behind the coloured copy)
    const hit = this._ray(sx, sy).intersectObject(m, false)[0];
    if (!hit) return null;
    return { id: m.userData.ids[hit.faceIndex], face: m.userData.faces[hit.faceIndex], at: this.native(hit.point) };
  }
  /** What the diagram paint bucket hits: the nearest sketch block, existing building or tree under the cursor.
   *  → { kind: 'mass', id } | { kind: 'bldg', key } | { kind: 'tree', tree } | null */
  pickPaint(sx, sy, ghosts = false) {
    const objs = [];
    const sm = this.sketch?.getObjectByName('sketchMass'); if (sm) objs.push(sm);
    if (this.bldg?.visible) objs.push(this.bldg);
    this.trees?.traverseVisible(o => { if (o.name === 'crowns' || (ghosts && o.name === 'ghost-trees')) objs.push(o); });
    this.revit?.children.forEach(o => { if (o.name === 'revitBuilding') objs.push(o); });
    if (!objs.length) return null;
    const hit = this._ray(sx, sy).intersectObjects(objs, false)[0];
    if (!hit) return null;
    if (hit.object === sm) return { kind: 'mass', id: sm.userData.ids[hit.faceIndex] };
    if (hit.object.name === 'revitBuilding') return { kind: 'revit', id: hit.object.userData.rvId };
    if (hit.object === this.bldg) { const key = this._bldgOpt?.keys?.[hit.faceIndex]; return key ? { kind: 'bldg', key } : null; }
    const t = hit.object.userData.list?.[hit.instanceId];
    return t ? { kind: 'tree', tree: t } : null;
  }
  /** Mouse buttons: a drag pans and Shift+drag orbits (Revit-style), with the left button or the wheel; a right-drag
   *  orbits without Shift. While a sketch drawing tool is on, left is the pen (wheel-drag and right-drag still move). */
  sketchNav(on) {
    this.controls.mouseButtons = on ? { LEFT: -1, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE }
      : { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.ROTATE };
  }

  /** Navigation speed multiplier (1 = default). */
  setSpeed(m) {
    this.controls.rotateSpeed = 0.45 * m;
    this.controls.panSpeed = 0.5 * m;
    this.controls.zoomSpeed = 1.2 * m;
  }

  // ---- Walkthrough: first-person camera at eye height. WASD / arrows move, drag looks, Q / E down / up,
  // Shift runs, wheel sets the walking speed, double-click jumps to that spot. Height is kept above the ground.
  /** Orbit controls or the walk camera, once per frame (dt ms). */
  _nav(dt) {
    if (this.walk) { this._walkStep(dt); return; }
    if (this.fly) this._flyStep(dt); else this.controls.update();
  }
  /** Where the camera sits to look at a native point c [x, y, z] from az (degrees from south, counter-clockwise) and
   *  el above the ground, with r (native) filling the view. */
  _flyPos(c, r, az, el) {
    const t = this.world(...c), fov = this.camera.fov * Math.PI / 180, h = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * this.camera.aspect)), D = r * this.k / Math.tan(h / 2) * 1.05, a = az * Math.PI / 180, e = el * Math.PI / 180;
    return { t, p: t.clone().add(new THREE.Vector3(Math.sin(a) * Math.cos(e) * D, Math.sin(e) * D, Math.cos(a) * Math.cos(e) * D)) };
  }
  /** Aim the camera at the plan at once (for a picture). */
  aim(c, r, az = -35, el = 32) { const q = this._flyPos(c, r, az, el); this.camera.position.copy(q.p); this.controls.target.copy(q.t); this.controls.update(); }
  camState() { return { p: this.camera.position.clone(), t: this.controls.target.clone() }; }
  setCam(s) { this.camera.position.copy(s.p); this.controls.target.copy(s.t); this.controls.update(); }
  /** Slow turn around the plan: eases in from wherever the camera is, then circles. null stops it where it is. */
  setFly(o, onStop) {
    if (this.fly && !o) { const f = this.fly; this.fly = null; this.controls.update(); f.onStop?.(); return; }
    if (!o || this.walk) return;
    const d = this.camera.position.clone().sub(this.controls.target);
    this.fly = { ...o, az: Math.atan2(d.x, d.z) * 180 / Math.PI, el: o.el ?? 30, k: 0, from: this.camState(), onStop };
    if (!this._flyWired) { this._flyWired = true; for (const ev of ['pointerdown', 'wheel']) this.el.addEventListener(ev, () => { if (this.fly) this.setFly(null); }, { capture: true, passive: true }); }
  }
  _flyStep(dt) {
    const f = this.fly; dt = Math.min(dt, 100); f.k = Math.min(1, f.k + dt / 1600); f.az += (f.speed ?? 9) * dt / 1000 * f.k;
    const q = this._flyPos(f.c, f.r, f.az, f.el), e = f.k * f.k * (3 - 2 * f.k);
    this.camera.position.lerpVectors(f.from.p, q.p, e); this.controls.target.lerpVectors(f.from.t, q.t, e); this.camera.lookAt(this.controls.target); this.camera.updateMatrixWorld();
  }

  /** on: start / stop walking. opts: { eye (output units), speed (output units / s), onInfo(info) } */
  setWalk(on, opts = {}) {
    if (!!this.walk === !!on) { if (on) Object.assign(this.walk, opts); return; }
    const el = this.renderer.domElement;
    if (on) {
      this._orbit = { pos: this.camera.position.clone(), tgt: this.controls.target.clone(), fov: this.camera.fov, near: this.camera.near };
      this.controls.enabled = false;
      const w = this.walk = { eye: 5.5, speed: 12, keys: new Set(), yaw: 0, pitch: 0, x: 0, z: 0, h: 5.5, y: NaN, look: null, ...opts };
      w.h = w.eye;
      w.kd = e => {
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) return;
        const c = e.code;
        if (!/^(Key[WASDQE]|Arrow(Up|Down|Left|Right)|Shift(Left|Right))$/.test(c)) return;
        w.keys.add(c); if (!c.startsWith('Shift')) { e.preventDefault(); e.stopPropagation(); }
      };
      w.ku = e => { w.keys.delete(e.code); };
      w.blur = () => w.keys.clear();
      w.pd = e => {
        if (e.button !== 0 && e.button !== 2) return;
        w.look = { x: e.clientX, y: e.clientY, id: e.pointerId }; el.setPointerCapture?.(e.pointerId); e.preventDefault();
      };
      w.pm = e => {
        if (!w.look || e.pointerId !== w.look.id) return;
        const dx = e.clientX - w.look.x, dy = e.clientY - w.look.y; w.look.x = e.clientX; w.look.y = e.clientY;
        w.yaw -= dx * 0.0035; w.pitch = Math.max(-1.45, Math.min(1.45, w.pitch - dy * 0.0035));
      };
      w.pu = e => { if (w.look && e.pointerId === w.look.id) w.look = null; };
      w.wh = e => { e.preventDefault(); w.speed = Math.max(1, Math.min(400, w.speed * (e.deltaY < 0 ? 1.15 : 1 / 1.15))); this._walkInfo(true); };
      w.dc = e => {
        const r = this.el.getBoundingClientRect(), p = this.pickGround(e.clientX - r.left, e.clientY - r.top);
        if (!p) return;
        const v = this.world(p[0], p[1], p[2]); w.x = v.x; w.z = v.z; w.y = NaN;
      };
      w.cm = e => e.preventDefault();
      window.addEventListener('keydown', w.kd, true); window.addEventListener('keyup', w.ku, true); window.addEventListener('blur', w.blur);
      el.addEventListener('pointerdown', w.pd); el.addEventListener('pointermove', w.pm); el.addEventListener('pointerup', w.pu);
      el.addEventListener('pointercancel', w.pu); el.addEventListener('wheel', w.wh, { passive: false }); el.addEventListener('dblclick', w.dc);
      el.addEventListener('contextmenu', w.cm);
      el.classList.add('walking');
      // Start where the orbit view was looking, facing the same way.
      const d = this._orbit.tgt.clone().sub(this._orbit.pos);
      w.yaw = Math.atan2(-d.x, -d.z); w.pitch = 0;
      this._walkStart(this._orbit.tgt);
      this.camera.fov = 60;
    } else {
      const w = this.walk; this.walk = null;
      window.removeEventListener('keydown', w.kd, true); window.removeEventListener('keyup', w.ku, true); window.removeEventListener('blur', w.blur);
      el.removeEventListener('pointerdown', w.pd); el.removeEventListener('pointermove', w.pm); el.removeEventListener('pointerup', w.pu);
      el.removeEventListener('pointercancel', w.pu); el.removeEventListener('wheel', w.wh); el.removeEventListener('dblclick', w.dc);
      el.removeEventListener('contextmenu', w.cm);
      el.classList.remove('walking');
      const o = this._orbit;
      this.camera.rotation.set(0, 0, 0);
      if (o) { this.camera.position.copy(o.pos); this.controls.target.copy(o.tgt); this.camera.fov = o.fov; this.camera.near = o.near; }
      this.controls.enabled = true;
      this.camera.updateProjectionMatrix();
      this.controls.update();
    }
  }
  /** Put the walker on the ground at world point at (default: the site centre). */
  _walkStart(at) {
    const w = this.walk; if (!w) return;
    w.x = at ? at.x : 0; w.z = at ? at.z : 0;
    if (Number.isNaN(this.groundY(w.x, w.z))) { w.x = 0; w.z = 0; }
    w.h = w.eye; w.y = NaN;
    this.camera.near = Math.max(0.05, w.eye / 40);
    this.camera.rotation.order = 'YXZ';
    this.camera.updateProjectionMatrix();
    this._walkStep(0);
  }
  _walkStep(dt) {
    const w = this.walk, K = w.keys, s = Math.min(dt, 100) / 1000;
    const run = K.has('ShiftLeft') || K.has('ShiftRight') ? 4 : 1, v = w.speed * run * s;
    if (K.has('ArrowLeft')) w.yaw += 1.6 * s;
    if (K.has('ArrowRight')) w.yaw -= 1.6 * s;
    let f = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0);
    let r = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0);
    if (f || r) {
      const n = Math.hypot(f, r); f /= n; r /= n;
      const sy = Math.sin(w.yaw), cy = Math.cos(w.yaw);
      const nx = w.x + (-sy * f + cy * r) * v, nz = w.z + (-cy * f - sy * r) * v;
      // Stay over the model (slide along the edge rather than stopping dead).
      if (!Number.isNaN(this.groundY(nx, nz))) { w.x = nx; w.z = nz; }
      else if (!Number.isNaN(this.groundY(nx, w.z))) w.x = nx;
      else if (!Number.isNaN(this.groundY(w.x, nz))) w.z = nz;
    }
    const up = (K.has('KeyE') ? 1 : 0) - (K.has('KeyQ') ? 1 : 0);
    if (up) w.h = Math.max(w.eye * 0.25, w.h + up * v);
    let gy = this.groundY(w.x, w.z); if (Number.isNaN(gy)) gy = Number.isNaN(w.gy) ? 0 : w.gy;
    w.gy = gy;
    const ty = gy + w.h;
    w.y = Number.isNaN(w.y) ? ty : w.y + (ty - w.y) * Math.min(1, s * 12);   // ease over bumps in the ground
    this.camera.position.set(w.x, w.y, w.z);
    this.camera.rotation.order = 'YXZ';
    this.camera.rotation.set(w.pitch, w.yaw, 0);
    this.camera.updateMatrixWorld();
    this._walkInfo();
  }
  _walkInfo(now) {
    const w = this.walk; if (!w?.onInfo) return;
    const t = performance.now(); if (!now && t - (w.infoT || 0) < 200) return; w.infoT = t;
    const [, , z] = this.native(new THREE.Vector3(w.x, w.gy || 0, w.z));
    w.onInfo({ h: w.h, speed: w.speed, ground: z });
  }

  resetView() {
    if (this.walk) { this._walkStart(); return; }
    const g = this.g, k = this.k;
    const w = (g.nx - 1) * g.s * k, h = (g.ny - 1) * g.s * k, size = Math.max(w, h);
    const mid = ((this.zmin + this.zmax) / 2 - this.z0) * this.ex;
    this.controls.target.set(0, mid, 0);
    this.controls.minDistance = size * 0.03; this.controls.maxDistance = size * 4;
    this.camera.near = size / 500; this.camera.far = size * 20;
    this._fogNF = [size * 2.5, size * 6]; this._applyBg();
    this.camera.position.set(-size * 0.55, size * 0.6 + mid, size * 0.85);
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  dispose() {
    this.visible = false;
    this._ro.disconnect();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

/**
 * Crown forms for the trees, each fitting a unit box (x, z in −1…1, y in −1…1), built once. Clusters of lumpy
 * low-poly blobs read as abstract trees rather than lollipops; conifers are cones. Every form is grown a few
 * different ways (F.variants) and each variant exists at two levels of detail — F[form][variant][0 | 1] — plus one
 * far-away stand-in for all broadleaf / pine crowns and one for cedars (F.far).
 */
function treeForms() {
  const VAR = 3;
  const rng = seed => { let s = (seed * 48271 + 12345) % 2147483647; const f = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; f(); f(); f(); return f; };
  const blob = (rnd, [cx, cy, cz, rx, ry, rz, detail, lump]) => {
    const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
    const key = new Map();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
      let f = key.get(k); if (f == null) { f = 1 + (rnd() - 0.5) * 2 * lump; key.set(k, f); }
      p.setXYZ(i, cx + x * rx * f, cy + y * ry * f, cz + z * rz * f);
    }
    return g;
  };
  const merge = (parts) => {
    let n = 0; for (const g of parts) n += g.attributes.position.count;
    const pos = new Float32Array(n * 3); let o = 0;
    for (const g of parts) { pos.set(g.attributes.position.array, o); o += g.attributes.position.array.length; g.dispose(); }
    // Fit to the unit box so instance scales mean crown radius / half-height.
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < pos.length; i += 3) { x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]); y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]); z0 = Math.min(z0, pos[i + 2]); z1 = Math.max(z1, pos[i + 2]); }
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, sx = 2 / (x1 - x0), sy = 2 / (y1 - y0), sz = 2 / (z1 - z0);
    for (let i = 0; i < pos.length; i += 3) { pos[i] = (pos[i] - cx) * sx; pos[i + 1] = (pos[i + 1] - cy) * sy; pos[i + 2] = (pos[i + 2] - cz) * sz; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
    g.userData.shared = true;
    return g;
  };
  // A crown is a recipe of blobs [cx, cy, cz, rx, ry, rz, detail, lumpiness]; the recipe is the same at both levels
  // of detail, only the facet count changes.
  const cluster = (rnd, n, spreadXZ, spreadY, size) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.8, d = i === 0 ? 0 : spreadXZ * (0.5 + 0.5 * rnd());
    const s = size * (0.75 + 0.4 * rnd());
    return [Math.cos(a) * d, (rnd() - 0.4) * spreadY, Math.sin(a) * d, s, s * (0.85 + 0.3 * rnd()), s, 1, 0.2];
  });
  const j = (rnd, v, amt) => v + (rnd() - 0.5) * 2 * amt;
  const recipes = {
    round: rnd => cluster(rnd, 4 + Math.floor(rnd() * 3), 0.55, 0.5, 0.62),
    oval: rnd => [[0, 0, 0, 0.8, 1.2, 0.8, 1, 0.2], [j(rnd, 0.25, 0.2), j(rnd, 0.55, 0.15), j(rnd, 0.1, 0.2), 0.55, 0.6, 0.55, 1, 0.2], [j(rnd, -0.3, 0.2), j(rnd, -0.35, 0.15), j(rnd, -0.1, 0.2), 0.6, 0.55, 0.6, 1, 0.2]],
    cluster: rnd => cluster(rnd, 6 + Math.floor(rnd() * 3), 0.75, 0.7, 0.5),
    lumpy: rnd => [[0, 0, 0, 1, 0.9, 1, 2, 0.28], ...(rnd() < 0.6 ? [[j(rnd, 0, 0.5), j(rnd, 0.45, 0.2), j(rnd, 0, 0.5), 0.5, 0.45, 0.5, 1, 0.25]] : [])],
    spread: rnd => { const n = 5 + Math.floor(rnd() * 3); return [...Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 + rnd(); return [Math.cos(a) * 0.75, (rnd() - 0.5) * 0.25, Math.sin(a) * 0.75, 0.55, 0.32, 0.55, 1, 0.22]; }), [0, 0.15, 0, 0.7, 0.4, 0.7, 1, 0.2]]; },
    // Pine: an open, flat-topped crown of a few irregular clumps (the tall bare trunk comes from the crown height).
    pine: rnd => [[0, 0.2, 0, 0.8, 0.45, 0.75, 1, 0.25], [j(rnd, 0.55, 0.15), -0.15, j(rnd, 0.25, 0.2), 0.5, 0.32, 0.5, 1, 0.25], [j(rnd, -0.5, 0.15), -0.05, j(rnd, -0.3, 0.2), 0.55, 0.35, 0.5, 1, 0.25], [j(rnd, 0.1, 0.2), -0.35, j(rnd, -0.45, 0.15), 0.42, 0.28, 0.42, 1, 0.25]],
  };
  // Eastern red cedar: one dense, slightly lumpy teardrop.
  const cedar = (rnd, sides, rings) => { const g = new THREE.ConeGeometry(1, 2.2, sides, rings).toNonIndexed(), p = g.attributes.position; const ph = rnd() * 0.6; for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + (rnd() - 0.5) * 0.18, bulge = 1 + 0.25 * Math.sin((y + 1.1) / 2.2 * Math.PI + ph); p.setXYZ(i, p.getX(i) * k * bulge, y, p.getZ(i) * k * bulge); } return merge([g]); };
  const F = { variants: VAR };
  let seed = 11;
  for (const [form, recipe] of Object.entries(recipes)) {
    F[form] = Array.from({ length: VAR }, () => {
      const parts = recipe(rng(seed += 7919)), r0 = rng(seed + 1), r1 = rng(seed + 2);
      return [merge(parts.map(p => blob(r0, p))), merge(parts.map(p => blob(r1, [...p.slice(0, 6), 0, p[7]])))];
    });
  }
  F.cedar = Array.from({ length: VAR }, () => [cedar(rng(seed += 7919), 9, 4), cedar(rng(seed), 6, 1)]);
  F.far = { broad: merge([blob(rng(5), [0, 0, 0, 1, 1, 1, 0, 0.22])]), conifer: cedar(rng(6), 4, 1) };
  F.trunk = (() => { const g = new THREE.CylinderGeometry(0.65, 1, 1, 6); g.userData.shared = true; return g; })();
  F.trunkFar = (() => { const g = new THREE.CylinderGeometry(0.65, 1, 1, 3, 1, true); g.userData.shared = true; return g; })();
  const edges = new Map();
  F.edge = (form, v, lod) => { const k = `${form}|${v}|${lod}`; if (!edges.has(k)) { const e = new THREE.EdgesGeometry(F[form][v][lod], 35); e.userData.shared = true; edges.set(k, e); } return edges.get(k); };
  return F;
}
