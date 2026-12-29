// Live rows: homes and an offset main follow their road when it is moved, bent or re-spaced; hand-moved and deleted homes
// keep their gap; a second road drawn through the row clears its path; undo steps; timing of a live drag.
module.exports = async ({ page, shot, time, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox();
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan()); m.drives = [{ id: 'r1', w: 24, r: 20, walkL: 5, pts: [p(-300, 0), p(50, 0), p(300, 0)] }]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' }); });
  const at = async (x, y) => { const q = await page.evaluate(([x, y]) => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box; return window.__c2r.toScreen([(b.xmin + b.xmax) / 2 + x * f, (b.ymin + b.ymax) / 2 + y * f]); }, [x, y]); return [box.x + q[0], box.y + q[1]]; };
  // Every row home: distance of its centre from road r1's centreline, in feet.
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, f = S._perFt(), d = M.drives[0], sd = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); };
    const H = M.masses.filter(m => m.home), R = H.filter(m => m.rd); const D = R.map(m => { const P = m.prm.pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; return Math.min(...d.pts.slice(1).map((q, i) => sd(c, d.pts[i], q))) / f; }); return { homes: H.length, row: R.length, min: +Math.min(...D).toFixed(2), max: +Math.max(...D).toFixed(2), types: [...new Set(H.map(m => m.home))].join('') }; });
  await page.waitForSelector('.sk-card [data-k="setback"]'); await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter');
  await time('rows-both', async () => { await page.click('.sk-card [data-k="along"][data-side="LR"]'); });
  const a = await st(); log('rows: ' + JSON.stringify(a)); // type A: 12 + 0.5 (+5) + 15 + 12
  if (a.homes < 38 || a.min !== 39.5 || a.max !== 44.5) fail('rows at the wrong distance');
  // An 8 in water main 10 ft right of the centreline.
  await page.click('.sk-card .skc-more[data-more="copy"] summary'); await page.fill('.sk-card [data-cp="o"]', '10'); await page.selectOption('.sk-card [data-cp="as"]', 'u:water'); await page.click('.sk-card [data-k="offR"]'); await page.waitForTimeout(80);
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' }));
  // Drag the middle point 150 ft up: homes and main go along, live.
  const p0 = await at(50, 0), p1 = await at(50, 150);
  await page.evaluate(() => { const S = window.__c2r.sketch._sk; window.__fr = []; let t = performance.now(); const f = () => { const n = performance.now(); window.__fr.push(n - t); t = n; if (window.__fr) window.__q = requestAnimationFrame(f); }; f(); void S; });
  await page.mouse.move(...p0); await page.mouse.down();
  for (let i = 1; i <= 12; i++) { await page.mouse.move(p0[0] + (p1[0] - p0[0]) * i / 12, p0[1] + (p1[1] - p0[1]) * i / 12); await page.waitForTimeout(16); }
  await shot('95-row-drag'); await page.mouse.up(); await page.waitForTimeout(300);
  const fr = await page.evaluate(() => { cancelAnimationFrame(window.__q); return window.__fr.slice(3).sort((a, b) => a - b); }); timings['row-drag-frame'] = Math.round(fr[fr.length >> 1]); log(`frame while dragging the road: median ${fr[fr.length >> 1].toFixed(0)} ms, worst ${fr.at(-1).toFixed(0)} ms`);
  const b = await st(); log('after moving the bend: ' + JSON.stringify(b)); if (b.min < 24 || b.max > 45 || b.row < 34) fail('homes did not follow the road');
  const main = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, f = S._perFt(), d = M.drives[0], u = M.utils[0]; return Math.hypot(u.pts[0][0] - d.pts[0][0], u.pts[0][1] - d.pts[0][1]) / f; }); log('main at the start: ' + main.toFixed(2) + ' ft'); if (Math.abs(main - 10) > 0.05) fail('main did not follow');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150); const u1 = await st(); if (u1.homes !== a.homes || u1.max !== a.max) fail('undo of the road move: ' + JSON.stringify(u1)); await page.keyboard.press('Control+y'); await page.waitForTimeout(150);
  // Delete one home, drag another away: both places stay open when the road changes again.
  const ids = await page.evaluate(() => { const M = window.__c2r.sketch._sk.model, r = M.drives[0].rows.R.ids; return [r[3], r[6]]; });
  await page.evaluate(id => window.__c2r.sketch.select({ kind: 'mass', id }), ids[0]); await page.keyboard.press('Delete'); await page.waitForTimeout(80);
  const hc = await page.evaluate(id => { const m = window.__c2r.sketch._sk.model.masses.find(q => q.id === id), P = m.prm.pts; return window.__c2r.toScreen([(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]); }, ids[1]);
  await page.keyboard.press('Escape'); await page.keyboard.down('Alt'); await page.keyboard.up('Alt'); await page.mouse.move(box.x + hc[0], box.y + hc[1]); await page.mouse.down(); await page.mouse.move(box.x + hc[0] + 20, box.y + hc[1] + 60, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(120);
  const c = await st(); log('one deleted, one moved: ' + JSON.stringify(c)); if (c.homes !== b.homes - 1 || c.row !== b.row - 2) fail('gaps');
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="w"]'); await page.fill('.sk-card [data-k="w"]', '26'); await page.keyboard.press('Enter'); await page.waitForTimeout(120);
  const e = await st(); log('road widened to 26: ' + JSON.stringify(e)); if (e.homes !== c.homes || Math.abs(e.max - b.max - 1) > 0.6) fail('widening should keep the gaps and push the rows out 1 ft');
  // Type C on the card: wider homes, fewer of them, no overlaps.
  await time('row-type', async () => { await page.click('.sk-card [data-k="rowT"][data-ht="C"]'); }); await page.waitForTimeout(100);
  const g = await st(); log('type C: ' + JSON.stringify(g)); if (!(g.row < e.row)) fail('type C should fit fewer');
  const ov = await page.evaluate(() => { const H = window.__c2r.sketch._sk.model.masses.filter(m => m.rd), c = m => { const P = m.prm.pts; return [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; }, f = window.__c2r.sketch._perFt(); let mn = 1e9; for (let i = 0; i < H.length; i++) for (let j = 0; j < i; j++) { const p = c(H[i]), q = c(H[j]); mn = Math.min(mn, Math.hypot(p[0] - q[0], p[1] - q[1]) / f); } return mn; }); log('closest centres: ' + ov.toFixed(1) + ' ft'); if (ov < 25) fail('homes overlap');
  // A second road across the rows.
  await page.keyboard.press('Escape'); await page.keyboard.press('d'); const q0 = await at(-150, -160), q1 = await at(-150, 230); await page.mouse.move(...q0); await page.mouse.down(); await page.mouse.move(...q1, { steps: 4 }); await page.mouse.up(); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  const h = await st(); log('road drawn across: ' + JSON.stringify(h)); if (!(h.row < g.row)) fail('the new road should clear its path'); await shot('96-row-cross');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150); if ((await st()).row !== g.row) fail('undo should bring the homes back');
};
