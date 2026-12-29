// Dimensions: type a rectangle's size while dragging it, edit edge dimensions on the selection (click / Tab), placed
// dimensions that follow and drive items, array and offset by typed distance, grid snap, even spacing on a curve.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const type = async t => { for (const ch of t) await page.keyboard.press(ch === ' ' ? 'Space' : ch); };
  const near = (a, b, tol = 0.02) => Math.abs(a - b) <= tol;
  const last = k => page.evaluate(k => { const S = window.__c2r.sketch, o = S._sk.model[k].at(-1), P = o.prm?.pts || o.ctl || o.pts, f = S._perFt(); return { n: S._sk.model[k].length, L: P.map((p, i) => { const q = P[(i + 1) % P.length]; return Math.hypot(q[0] - p[0], q[1] - p[1]) / f; }), P: P.map(p => [p[0] / f, p[1] / f]) }; }, k);
  await page.click('.mode[data-mode="planning"]');
  // 1. Drag a lot and type 120,60 with the button still down.
  await page.keyboard.press('k');
  await page.mouse.move(cx - 60, cy + 40); await page.mouse.down(); await page.mouse.move(cx + 10, cy + 90, { steps: 5 });
  await shot('60-rect-live');
  await type('120,60'); await page.keyboard.press('Enter'); await page.mouse.up(); await page.waitForTimeout(100);
  let l = await last('lots'); log('typed rect: ' + l.L.map(x => x.toFixed(3)).join(' × '));
  if (l.n !== 1 || !near(l.L[0], 120) || !near(l.L[1], 60)) fail('typed rectangle should be 120 × 60');
  // 2. Tab: first side 124'-6 1/2", Tab again: second side 62.
  await time('tab-dims', async () => {
    await page.keyboard.press('Tab'); await page.waitForTimeout(60); await page.keyboard.press('Control+a'); await type(`124'6 1/2`); await page.keyboard.press('Tab'); await page.waitForTimeout(60);
    await page.keyboard.press('Control+a'); await type('62'); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  });
  l = await last('lots'); log('after Tab edits: ' + l.L.map(x => x.toFixed(4)).join(' × '));
  if (!near(l.L[0], 124 + 6.5 / 12, 1e-6) || !near(l.L[1], 62, 1e-6) || !near(l.L[2], l.L[0], 1e-6)) fail('Tab edits');
  // Escape leaves it alone.
  await page.keyboard.press('v'); await page.keyboard.press('Tab'); await page.waitForTimeout(60); await page.keyboard.press('Control+a'); await type('10'); await page.keyboard.press('Escape');
  if (!near((await last('lots')).L[0], l.L[0], 1e-6)) fail('Escape should not apply');
  await shot('61-edge-dims');
  // 3. Click an edge dimension.
  const ed = await page.evaluate(() => window.__c2r.sketch._sk.edgeDims.map(d => [d.x, d.y]));
  await page.mouse.click(box.x + ed[0][0], box.y + ed[0][1]); await page.waitForTimeout(60);
  await page.keyboard.press('Control+a'); await type('130'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  l = await last('lots'); if (!near(l.L[0], 130, 1e-6)) fail('click-edit: ' + l.L[0]);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(60);
  if (!near((await last('lots')).L[0], 124 + 6.5 / 12, 1e-6)) fail('undo of a typed dimension');
  // Stall and aisle sizes per lot: blank = the usual sizes shown as placeholders.
  const cap = () => page.$eval('.sk-card [data-o="read"]', e => Number(e.textContent.match(/^(\d+) spaces/)[1]));
  const c0 = await cap(); await page.click('.sk-card .skc-more[data-more="lot"] summary'); await page.fill('.sk-card [data-k="dim.stallW"]', '12'); await page.keyboard.press('Enter'); await page.waitForTimeout(60); const c1 = await cap();
  await page.fill('.sk-card [data-k="dim.stallW"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(60); const c2 = await cap();
  log(`spaces at 9 / 12 / 9 ft stalls: ${c0} / ${c1} / ${c2}`); if (!(c1 < c0) || c2 !== c0) fail('stall width');
  // 4. A bent road, rounded: the first leg typed keeps the second leg and the bend.
  await page.keyboard.press('d'); await page.mouse.click(cx - 150, cy - 40, { modifiers: ['Alt'] });
  await type('200,0'); await page.keyboard.press('Enter'); await type('150,60'); await page.keyboard.press('Enter'); await page.keyboard.press('Enter'); await page.keyboard.press('v');
  await page.waitForSelector('.sk-card [data-k="bendR"]'); await page.fill('.sk-card [data-k="bendR"]', '80'); await page.keyboard.press('Enter');
  await page.keyboard.press('Tab'); await page.waitForTimeout(60); await page.keyboard.press('Control+a'); await type('230'); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  let r = await last('drives'); log('road legs: ' + r.L.slice(0, 2).map(x => x.toFixed(3)).join(' / '));
  const rb = await page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives.at(-1); return { R: d.bendR, eff: d.bendEff, n: d.pts.length }; });
  if (!near(r.L[0], 230) || !near(r.L[1], 150) || rb.R !== 80 || rb.n < 5) fail('typed road leg: ' + JSON.stringify([r.L, rb]));
  // Offset a water line 18 ft to the right of the road.
  await page.click('.sk-card .skc-more[data-more="copy"] summary');
  await page.fill('.sk-card [data-cp="o"]', "18'"); await page.selectOption('.sk-card [data-cp="as"]', 'u:water'); await page.click('.sk-card [data-k="offR"]'); await page.waitForTimeout(80);
  const off = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, u = M.utils.at(-1), d = M.drives.at(-1), f = S._perFt(); const a = d.pts[0], b = d.pts[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return { ut: u?.ut, d: ((u.pts[0][0] - a[0]) * -(b[1] - a[1]) + (u.pts[0][1] - a[1]) * (b[0] - a[0])) / L / f }; });
  log('offset water line: ' + JSON.stringify(off)); if (off.ut !== 'water' || !near(off.d, -18)) fail('offset');
  await page.keyboard.press('Escape');
  // 5. Homes along the rounded road: neighbours' closest walls on centre (never closer than the spacing).
  await page.keyboard.press('h'); await page.keyboard.press('2'); await page.keyboard.press('v');
  await page.mouse.click(cx - 130, cy - 42); await page.waitForSelector('.sk-card [data-k="setback"]', { timeout: 3000 });
  await page.fill('.sk-card [data-k="setback"]', '12'); await page.keyboard.press('Enter'); await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(200);
  const gaps = await page.evaluate(() => { const S = window.__c2r.sketch, H = S._sk.model.masses.filter(m => m.home), f = S._perFt(), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) / f; const out = [];
    for (let i = 1; i < H.length; i++) { const A = H[i - 1].prm.pts, B = H[i].prm.pts, g = Math.min(D(mid(A[0], A[1]), mid(B[0], B[1])), D(mid(A[2], A[3]), mid(B[2], B[3]))); if (g < 80) out.push(+g.toFixed(2)); } return { n: H.length, out }; });
  log(`homes on the curve: ${gaps.n}, closest on-centre ${Math.min(...gaps.out)} … ${Math.max(...gaps.out)}`);
  if (Math.min(...gaps.out) < 29.95) fail('homes on a curve closer than 30 ft on centre');
  if (await page.evaluate(() => window.__c2r.sketch._sk.model.masses.some(m => m.home) && window.__c2r.sketch._sk.sel?.kind === 'mass')) fail('no home should stay selected');
  // 6. Array: a home copied 3 × 34 ft along 90°.
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.keyboard.press('1'); await page.mouse.click(cx + 200, cy + 150, { modifiers: ['Alt'] }); await page.keyboard.press('v'); await page.mouse.click(cx + 200, cy + 150);
  await page.waitForSelector('.sk-card .skc-home'); await shot('62-home-card');
  const hb = await page.$eval('.sk-card', e => e.offsetHeight); log('home card height ' + hb + ' px');
  if (!(await page.$('.sk-card .skc-more[data-more="copy"][open]'))) await page.click('.sk-card .skc-more[data-more="copy"] summary');
  await page.fill('.sk-card [data-cp="n"]', '3'); await page.fill('.sk-card [data-cp="d"]', '34'); await page.fill('.sk-card [data-cp="a"]', '90'); await page.click('.sk-card [data-k="cpGo"]'); await page.waitForTimeout(80);
  const ar = await page.evaluate(() => { const S = window.__c2r.sketch, H = S._sk.model.masses.slice(-4), f = S._perFt(); return H.map(m => ((m.prm.pts[0][1] - H[0].prm.pts[0][1]) / f).toFixed(2)).join(','); });
  log('array: ' + ar); if (ar !== '0.00,34.00,68.00,102.00') fail('array: ' + ar);
  // 7. A placed dimension between the first two homes: follows a move, and a typed value moves the second home.
  const pt = async (i, v) => { const q = await page.evaluate(([i, v]) => { const S = window.__c2r.sketch, m = S._sk.model.masses.at(i), M = window.__c2r.map, c = window.__c2r.toScreen?.(m.prm.pts[v]); return c || null; }, [i, v]); return q; };
  const a = await pt(-4, 2), b = await pt(-3, 1);
  if (!a || !b) { fail('no toScreen hook'); return; }
  await page.keyboard.press('Escape'); await page.keyboard.press('r');
  await page.mouse.click(box.x + a[0], box.y + a[1]); await page.mouse.move(box.x + b[0] - 3, box.y + b[1] + 1); await page.mouse.click(box.x + b[0], box.y + b[1]); await page.mouse.move(box.x + b[0] + 30, box.y + b[1]); await shot('63-dim-draft'); await page.mouse.click(box.x + b[0] + 30, box.y + b[1]); await page.waitForTimeout(80);
  const dm = () => page.evaluate(() => { const S = window.__c2r.sketch, d = S._sk.model.dims.at(-1), f = S._perFt(); return d && { L: Math.hypot(d.pts[1][0] - d.pts[0][0], d.pts[1][1] - d.pts[0][1]) / f, refs: d.refs, off: d.off / f }; });
  let d = await dm(); log('placed dimension: ' + JSON.stringify(d));
  if (!d || !near(d.L, 10, 0.05) || !d.refs[0] || !d.refs[1]) { fail('dimension between homes should read 10 ft and hold both corners'); return; }
  await page.keyboard.press('v'); await page.mouse.click(box.x + a[0] + 30, box.y + (a[1] + b[1]) / 2); await page.waitForSelector('.sk-card [data-k="dimL"]');
  await page.fill('.sk-card [data-k="dimL"]', `15'6"`); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  d = await dm(); log('driven: ' + d.L.toFixed(4)); if (!near(d.L, 15.5, 1e-6)) fail('typed dimension should move the home');
  await page.keyboard.press('Escape'); await shot('64-dims');
  // 8. Grid snap at 25 ft.
  await page.keyboard.press('r'); await page.fill('[data-fly="gridS"]', '25'); await page.keyboard.press('Enter'); await page.waitForTimeout(50);
  await page.keyboard.press('n'); await page.mouse.click(cx + 133, cy - 171); await page.mouse.click(cx + 190, cy - 130); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  const gr = await page.evaluate(() => { const S = window.__c2r.sketch, u = S._sk.model.utils.at(-1), b = window.__c2r.dz.site?.box || S._sk.site.box, f = S._perFt(); return u.pts.map(p => [((p[0] - b.xmin) / f) % 25, ((p[1] - b.ymin) / f) % 25].map(v => Math.min(v, 25 - v))); });
  log('grid remainders: ' + JSON.stringify(gr)); if (gr.flat().some(v => v > 1e-3)) fail('points should be on the 25 ft grid');
  await shot('65-grid'); await page.keyboard.press('z');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); await shot('66-dims-3d');
};
