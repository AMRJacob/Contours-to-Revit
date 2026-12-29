// Driveways on a road's rows of homes: 1- / 2-car from the road card; spaces count as parking where the drive is a stall long and
// that side has no parking along; area in impervious and the take-off; too short shows amber; plan, 3D, undo.
module.exports = async ({ page, shot, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 15, walkL: 5, walkR: 5, pts: [p(-200, 0), p(200, 0)] }];
    S.setPlan(JSON.stringify(m)); const q = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 19, { animate: false });
    const s = window.__c2r.map.getSize(), r = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.panBy([r[0] - s.x / 2, r[1] - s.y / 2], { animate: false }); S.select({ kind: 'drive', id: 'r1' });
  });
  await page.waitForSelector('.sk-card [data-k="dw"]');
  await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter'); await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(150);
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, s = S.stats(), q = k => S.quantities().find(r => r.key === k)?.qty || 0; return { homes: M.masses.filter(m => m.home).length, prov: s.prov, dwN: s.dwN, short: s.dwShort, imp: Math.round(S.imperviousSf()), dwsf: Math.round(q('home.dwsf')) }; });
  const a = await st(); log('no drives: ' + JSON.stringify(a));
  if (a.prov !== 0 || a.dwsf !== 0) fail('nothing before driveways are set');
  await page.selectOption('.sk-card [data-k="dw"]', '2'); await page.waitForTimeout(150);
  const b = await st(); log('2-car: ' + JSON.stringify(b) + ' · ' + await page.$eval('.sk-card [data-o="read"]', e => e.textContent));
  // drv = 5 walk + 0.5 + 15 = 20.5 ft ≥ 18: two spaces each; 18 ft wide × 20.5 = 369 sf each.
  if (b.dwN !== 2 * b.homes || b.prov !== b.dwN) fail(`2 spaces per home: ${b.dwN} for ${b.homes}`);
  if (Math.abs(b.dwsf - 369 * b.homes) > 1 || Math.abs(b.imp - a.imp - 369 * b.homes) > 1) fail(`driveway area ${b.dwsf} / impervious +${b.imp - a.imp} (expected ${369 * b.homes})`);
  await shot('d1-driveways');
  // Parking along the right side: right-hand drives would cross the stalls — they don't count.
  await page.selectOption('.sk-card [data-k="pkR"]', '90'); await page.waitForTimeout(200);
  const c = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, d = M.drives[0], s = S.stats(); return { L: (d.rows.L?.ids || []).length, R: (d.rows.R?.ids || []).length, dwN: s.dwN, street: s.street, prov: s.prov }; });
  log('parking along R: ' + JSON.stringify(c)); if (c.dwN !== 2 * c.L || c.prov !== c.dwN + c.street) fail('right-hand drives behind stalls should not count');
  await page.selectOption('.sk-card [data-k="pkR"]', ''); await page.waitForTimeout(100);
  // Setback 5: drv 10.5 ft < 18 → no spaces, amber outline, still paved.
  await page.fill('.sk-card [data-k="setback"]', '5'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const d = await st(); log('short drives: ' + JSON.stringify(d) + ' · ' + await page.$eval('.sk-card [data-o="read"]', e => e.textContent));
  if (d.dwN !== 0 || d.short !== d.homes || !(d.dwsf > 0)) fail('short drives should hold no spaces but still be paved');
  await shot('d2-short');
  // Swap to type C: the front wall moves, drive length follows.
  await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.click('.sk-card [data-k="rowT"][data-ht="C"]'); await page.waitForTimeout(200);
  const e = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, m = M.masses.find(q => q.home), D = S._drivewayOf(m); return { len: D?.len, drv: m.drv, n: S.stats().dwN, homes: M.masses.filter(q => q.home).length }; });
  log('type C: ' + JSON.stringify(e)); if (!(e.len > 18) || e.n !== 2 * e.homes) fail('drives after a type swap');
  // Undo goes back to type B with drives; No drive takes them away.
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  const f = await st(); log('undo: ' + JSON.stringify(f)); if (f.dwN !== 2 * f.homes) fail('undo should keep the drives');
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="dw"]');
  await page.selectOption('.sk-card [data-k="dw"]', ''); await page.waitForTimeout(150);
  const g = await st(); if (g.prov !== 0 || g.dwsf !== 0 || g.imp !== a.imp) fail('No drive should take them away: ' + JSON.stringify(g));
  await page.selectOption('.sk-card [data-k="dw"]', '1'); await page.waitForTimeout(150); await page.keyboard.press('Escape');
  const h = await st(); log('1-car: ' + JSON.stringify(h)); if (h.dwN !== h.homes) fail('1-car: one space per home');
  // Shift+click a type: the left-hand row only; Alt+click: the right-hand row only.
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="rowT"][data-ht="C"]');
  await page.click('.sk-card [data-k="rowT"][data-ht="C"]', { modifiers: ['Shift'] }); await page.waitForTimeout(200);
  const mx = await page.evaluate(() => { const M = window.__c2r.sketch._sk.model, d = M.drives[0], ty = s => [...new Set((d.rows[s]?.ids || []).map(id => M.masses.find(m => m.id === id)?.home))]; return { L: d.rows.L.t, R: d.rows.R.t, hL: ty('L'), hR: ty('R'), sub: [...document.querySelectorAll('.sk-card [data-k="rowT"] sub')].map(e => e.parentElement.dataset.ht + e.textContent).join(' ') }; });
  log('Shift+click C: ' + JSON.stringify(mx)); if (mx.L !== 'C' || mx.R === 'C' || mx.hL.join() !== 'C' || mx.hR.includes('C') || mx.sub !== `${mx.R}R CL`.split(' ').sort().join(' ') && mx.sub !== `CL ${mx.R}R`) fail('Shift+click: left-hand row only');
  await page.click('.sk-card [data-k="rowT"][data-ht="A"]', { modifiers: ['Alt'] }); await page.waitForTimeout(200);
  const m2 = await page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives[0]; return [d.rows.L.t, d.rows.R.t]; }); log('Alt+click A: ' + m2); if (m2.join() !== 'C,A') fail('Alt+click: right-hand row only');
  await page.click('.sk-card [data-k="rowT"][data-ht="B"]'); await page.waitForTimeout(200); await page.keyboard.press('Escape');
  { const h2 = await st(); if (h2.dwN !== h2.homes) fail('drives after mixed types'); }
  // A home placed on its own beside a second road: its own drive (home card), to the nearest road, counted as parking.
  const p0 = await st();
  const scr = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, m = JSON.parse(S.getPlan()); m.drives.push({ id: 'r2', w: 24, r: 15, pts: [[X - 100 * f, Y + 300 * f], [X + 100 * f, Y + 300 * f]] }); S.setPlan(JSON.stringify(m)); const q = window.__c2r.toScreen([X, Y + 250 * f]), r = window.__c2r.map.getContainer().getBoundingClientRect(); return [q[0] + r.left, q[1] + r.top]; });
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.keyboard.press('1'); await page.mouse.click(scr[0], scr[1], { modifiers: ['Alt'] }); await page.keyboard.press('v'); await page.mouse.click(scr[0], scr[1]);
  await page.waitForSelector('.sk-card [data-k="hdw"]', { timeout: 5000 }).catch(() => fail('drive select on a home placed on its own'));
  await page.selectOption('.sk-card [data-k="hdw"]', '2').catch(() => {}); await page.waitForTimeout(200);
  const own = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, m = M.masses.find(q => q.home && !q.rd), D = m && S._drivewayOf(m), T = m && S._sk.model; return { dw: m?.dw, len: D?.len, n: D?.n, sf: Math.round(D?.sf || 0), rd: D?.rd, d: m && Math.round(Math.hypot(m.prm.pts[1][0] - m.prm.pts[2][0], m.prm.pts[1][1] - m.prm.pts[2][1]) / S._perFt()) }; });
  const p1 = await st(); log('home on its own, 2-car: ' + JSON.stringify(own) + ' · parking ' + p0.prov + ' → ' + p1.prov);
  if (own.rd !== 'r2' || Math.abs(own.len - (50 - own.d / 2 - 12)) > 0.6 || own.n !== 2 || p1.prov !== p0.prov + 2 || Math.abs(p1.dwsf - p0.dwsf - own.sf) > 1) fail('drive for a home on its own');
  await shot('d2b-own-drive');
  // Drive angle (home card ∠): 30° off square; the sides run at 30° to the wall's normal; area unchanged; undo.
  { await page.waitForSelector('.sk-card [data-k="hdwa"]', { timeout: 3000 }).catch(() => fail('drive angle field once the home has a drive'));
    await page.fill('.sk-card [data-k="hdwa"]', '30').catch(() => {}); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    const a = await page.evaluate(() => { const S = window.__c2r.sketch, m = S._sk.model.masses.find(q => q.home && !q.rd), D = S._drivewayOf(m), P = D.poly, side = [P[3][0] - P[0][0], P[3][1] - P[0][1]], base = [P[1][0] - P[0][0], P[1][1] - P[0][1]]; const ang = Math.acos((side[0] * base[0] + side[1] * base[1]) / Math.hypot(...side) / Math.hypot(...base)) * 180 / Math.PI; return { ang: +ang.toFixed(1), sf: Math.round(D.sf), dwA: m.dwA }; });
    log('drive at 30°: ' + JSON.stringify(a)); if (a.dwA !== 30 || Math.abs(Math.abs(90 - a.ang) - 30) > 0.5 || Math.abs(a.sf - own.sf) > 1) fail('drive angle 30° off square, same area');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    if (await page.evaluate(() => window.__c2r.sketch._sk.model.masses.find(q => q.home && !q.rd).dwA)) fail('undo the drive angle'); }
  // Drive width per type (Home tool ▾ › Drive): 12 ft per car for this type → 24 ft wide, area follows.
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.click('.sk-fly[data-for="home"] [data-ht="A"]'); if (!(await page.$('[data-fly="typeDw"]'))) await page.click('.sk-fly[data-for="home"] [data-act="homeMore"]');
  await page.fill('[data-fly="typeDw"]', '12'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  { const r = await page.evaluate(() => { const S = window.__c2r.sketch, m = S._sk.model.masses.find(q => q.home && !q.rd), D = S._drivewayOf(m); return { sf: Math.round(D.sf), len: D.len }; }); log('12 ft per car: ' + JSON.stringify(r)); if (Math.abs(r.sf - 24 * r.len) > 1) fail('drive width per type'); }
  await page.fill('[data-fly="typeDw"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(150); await page.keyboard.press('Escape'); await page.keyboard.press('v');
  // Turned 90° (a side wall to the road): the drive still comes off the wall facing the road and reaches it.
  const turned = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, f = S._perFt(), m = M.masses.find(q => q.home && !q.rd), P = m.prm.pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; m.prm.pts = P.map(p => [c[0] - (p[1] - c[1]), c[1] + (p[0] - c[0])]); S.setPlan(S.getPlan()); const m2 = S._sk.model.masses.find(q => q.home && !q.rd), D = S._drivewayOf(m2), w = Math.round(Math.hypot(m2.prm.pts[1][0] - m2.prm.pts[0][0], m2.prm.pts[1][1] - m2.prm.pts[0][1]) / f), d = Math.round(Math.hypot(m2.prm.pts[2][0] - m2.prm.pts[1][0], m2.prm.pts[2][1] - m2.prm.pts[1][1]) / f), end = Math.max(...D.poly.map(p => p[1])), road = M.drives.find(q => q.id === 'r2').pts[0][1]; return { len: D.len, n: D.n, w, d, gap: Math.round((road - end) / f * 10) / 10 }; });
  log('home on its own turned 90°: ' + JSON.stringify(turned)); if (Math.abs(turned.gap - 12) > 0.6 || turned.n !== 2) fail('a turned home\'s drive reaches the road from the wall facing it');
  // Proposed DXF has them; 3D draws them.
  const dx = await page.evaluate(() => window.__c2r.sketch.dxfItems().filter(i => i.layer === 'C-PRKG-DRWY').length), hn = (await st()).homes; log('DXF driveways: ' + dx); if (dx !== hn) fail('driveways in the proposed DXF');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1300); await page.evaluate(() => { const v = window.__c2r.v3(), S = window.__c2r.sketch, b = S.extent(); v.aim([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, window.__c2r.dz.design.proposedAt((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)], (b[2] - b[0]) / 3.5, -30, 35); }); await page.waitForTimeout(400); await shot('d3-driveways-3d');
};
