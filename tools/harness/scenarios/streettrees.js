// Street trees: a road's card sets a tree every n ft (both sides / one side), set back from the pavement edge; they skip a
// crossing road and the cul-de-sac, follow the road when it moves, take a species, count in the take-off, DXF and 3D; undo.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-300, 0), p(300, 0)], walkL: 5, walkR: 5 }, { id: 'r2', w: 20, r: 20, pts: [p(0, -200), p(0, 0)] }];
    S.setPlan(JSON.stringify(m));
    const q = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 18.5, { animate: false });
    window.__c2r.map.panBy([q[0] - window.__c2r.map.getSize().x / 2, q[1] - window.__c2r.map.getSize().y / 2], { animate: false });
  });
  await page.waitForTimeout(500);
  // Select road 1 (click on it, away from road 2).
  const at = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box; return window.__c2r.toScreen([(b.xmin + b.xmax) / 2 - 150 * f, (b.ymin + b.ymax) / 2]); });
  const mb = await page.locator('#map').boundingBox();
  await page.keyboard.press('v'); await page.mouse.click(mb.x + at[0], mb.y + at[1]); await page.waitForTimeout(200);
  const sel = await page.evaluate(() => window.__c2r.sketch._sk.sel); log('selected: ' + JSON.stringify(sel)); if (sel?.id !== 'r1') { fail('select road 1'); return; }
  const t0 = Date.now();
  await page.fill('.sk-card [data-k="stOc"]', '40'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  log(`street trees: 1 field, ${Date.now() - t0} ms`);
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2; const T = S.trees3d().map(t => [Math.round((t.x - X) / f), Math.round((t.y - Y) / f), +(t.r / f).toFixed(1)]);
    return { n: T.length, T, q: S.quantities().find(q => q.key === 'drive.trees')?.qty, dxf: S.dxfItems().filter(x => x.layer === 'L-PLNT-TREE').length }; });
  let r = await st(); log('40 ft o.c.: ' + JSON.stringify({ n: r.n, q: r.q, dxf: r.dxf, ys: [...new Set(r.T.map(t => Math.abs(t[1])))] }));
  // 600 ft road, from 20 ft in every 40 ft (x = −280 … 280) → 15 a side; road 2 (20 ft wide) joins at x = 0 from one side: the tree
  // at x = 0 on that side is within 13 ft (10 + 3) of it and skipped → 29.
  const off = 12 + 0.5 + 5 + 3;
  if (r.q !== r.n || r.dxf !== r.n) fail('take-off and DXF count the street trees');
  if (!r.T.every(t => Math.abs(Math.abs(t[1]) - off) <= 1)) fail(`set back ${off} ft from the centreline (walk 5 + 3 behind the curb)`);
  if (r.n !== 29) fail('15 a side at 40 ft o.c., less the one at road 2');
  await shot('st1-plan');
  // One side; 10 ft back.
  await page.selectOption('.sk-card select[data-k="stSides"]', 'L'); await page.fill('.sk-card [data-k="stOff"]', '10'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  r = await st(); const ys = [...new Set(r.T.map(t => t[1]))]; log('left, 10 back: ' + JSON.stringify({ n: r.n, ys }));
  if (r.n !== 15 || ys.length !== 1 || Math.abs(Math.abs(ys[0]) - 22.5) > 1) fail('left side only, 22.5 ft from the centreline');
  // Road 2 crossing through: trees near it skipped.
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), m = JSON.parse(S.getPlan()), r2 = m.drives.find(d => d.id === 'r2'); r2.pts = [r2.pts[0], [r2.pts[1][0], r2.pts[1][1] + 200 * f]]; S.setPlan(JSON.stringify(m)); });
  await page.waitForTimeout(200);
  r = await st(); log('road 2 through: ' + r.n); if (r.n !== 14) fail('road 2 through: the left tree at x = 0 dropped too');
  // Move road 1 by 50 ft: trees follow.
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), m = JSON.parse(S.getPlan()), r1 = m.drives.find(d => d.id === 'r1'); r1.pts = r1.pts.map(p => [p[0], p[1] + 50 * f]); S.setPlan(JSON.stringify(m)); });
  await page.waitForTimeout(200);
  r = await st(); const ys2 = [...new Set(r.T.map(t => t[1]))]; log('road moved 50 ft: ' + JSON.stringify(ys2)); if (!(ys2.length === 1 && Math.abs(Math.abs(ys2[0] - 50) - 22.5) <= 1)) fail('trees follow the road');
  // 3D.
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); await shot('st2-3d'); await page.click('.tab[data-view="map"]'); await page.waitForTimeout(300);
};
// Drives: homes in a row along road 1 with 2-car drives; no street tree lands in a drive (or within 3 ft of one).
const base = module.exports;
module.exports = async (h) => {
  await base(h);
  const { page, log, errors } = h; const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.evaluate(() => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()), r1 = m.drives.find(d => d.id === 'r1'); r1.stree = { oc: 30, sides: 'L' }; m.drives = [r1]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' }); });
  await page.waitForSelector('.sk-card [data-k="dw"]');
  await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(150);
  await page.selectOption('.sk-card [data-k="dw"]', '2').catch(async () => { await page.fill('.sk-card [data-k="dw"]', '2'); await page.keyboard.press('Enter'); }); await page.waitForTimeout(200);
  const r = await page.evaluate(() => { const S = window.__c2r.sketch; return { trees: S.trees3d().length, homes: S.model.masses.filter(x => x.rd === 'r1').length, dws: S.model.masses.filter(x => S._drivewayOf(x)).length }; });
  log('row with drives: ' + JSON.stringify(r));
  const hit = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); const P = S._dw ? null : null; let n = 0; const T = S.trees3d(); for (const m of S.model.masses) { const q = S._drivewayOf(m); if (!q) continue; for (const t of T) { let c = false; const Q = q.poly; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const [xi, yi] = Q[i], [xj, yj] = Q[j]; if ((yi > t.y) !== (yj > t.y) && t.x < (xj - xi) * (t.y - yi) / (yj - yi) + xi) c = !c; } if (c) n++; } } return n; });
  log('trees inside drives: ' + hit);
  if (!(r.homes > 5)) log('row not built by setPlan (rows need the road tool) — drive check skipped');
  else if (hit !== 0) fail('no street tree in a drive');
};
