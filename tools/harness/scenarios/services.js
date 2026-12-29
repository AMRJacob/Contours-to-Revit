// Services from mains: a straight road with homes both sides, a water main 8 ft right of the centreline; ticking
// Services on the main runs one service to each home (lengths from the main to the front wall), into the take-off; a
// second water main nearer one side takes those homes; undo; the proposed DXF gets the service layer.
module.exports = async ({ page, shot, time, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan()); m.drives = [{ id: 'r1', w: 24, r: 20, walkL: 5, pts: [p(-300, 0), p(300, 0)] }]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' }); });
  await page.waitForSelector('.sk-card [data-k="setback"]'); await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter');
  await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(100);
  await page.click('.sk-card .skc-more[data-more="copy"] summary'); await page.fill('.sk-card [data-cp="o"]', '8'); await page.selectOption('.sk-card [data-cp="as"]', 'u:water'); await page.click('.sk-card [data-k="offR"]'); await page.waitForTimeout(80);
  const uid = await page.evaluate(() => { const S = window.__c2r.sketch, u = S._sk.model.utils[0]; S.select({ kind: 'util', id: u.id }); return u.id; });
  await page.waitForSelector('.sk-card [data-k="svc"]');
  await time('services-on', async () => { await page.click('.sk-card [data-k="svc"]'); await page.waitForTimeout(50); });
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, q = S.quantities(), row = k => q.find(r => r.key === k)?.qty || 0; return { homes: M.masses.filter(m => m.home).length, w: +row('home.wsvc').toFixed(1), s: +row('home.ssvc').toFixed(1), read: document.querySelector('.sk-card [data-o="read"]')?.textContent || '' }; });
  const a = await st(); log('services: ' + JSON.stringify(a));
  // Served by phase, with his demand per home (a test figure, not a sourced one).
  await page.waitForSelector('.sk-card [data-k="udem"]'); await page.fill('.sk-card [data-k="udem"]', '150'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const d1 = await page.$eval('.sk-card [data-o="dem"]', e => e.textContent); log('served: ' + d1);
  if (d1 !== `Ph 1: ${a.homes} homes · ${(a.homes * 150).toLocaleString()} gpd`) fail('served by phase with demand');
  await page.evaluate(id => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()); m.masses.filter(x => x.home).slice(0, 3).forEach(x => { x.ph = 2; }); S.setPlan(JSON.stringify(m)); S.select({ kind: 'util', id }); }, uid);
  await page.waitForTimeout(150); const d2 = await page.$eval('.sk-card [data-o="dem"]', e => e.textContent); log('served, 3 in phase 2: ' + d2);
  if (d2 !== `Ph 1: ${a.homes - 3} homes · ${((a.homes - 3) * 150).toLocaleString()} gpd · Ph 2: 3 homes · 450 gpd · in all ${(a.homes * 150).toLocaleString()} gpd`) fail('served split by phase');
  await page.evaluate(id => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()); m.masses.forEach(x => { delete x.ph; }); S.setPlan(JSON.stringify(m)); S.select({ kind: 'util', id }); }, uid); await page.waitForTimeout(100);
  const per = await page.evaluate(() => { const S = window.__c2r.sketch, q = S._sk.model.masses.filter(m => m.home).map(m => S._measure('mass', m).m.svcW).sort((x, y) => x - y); return [q[0], q.at(-1)]; });
  log('shortest / longest service: ' + per.map(v => v.toFixed(2)).join(' / ') + ' ft');
  // Type A homes 24 ft deep: front walls 12 + 15 = 27 ft (+0.5 curb, +5 walk on the left) from the centreline; main at +8 right.
  if (Math.abs(per[0] - 19.5) > 0.6 || Math.abs(per[1] - 40.5) > 0.6) fail('service lengths');
  if (!(a.w > 0) || a.s) fail('water services only');
  if (await page.evaluate(() => window.__c2r.sketch.quantities().find(r => r.key === 'home.sco')?.qty || 0)) fail('no cleanouts without sewer services');
  if (!/\d+ services/.test(a.read)) fail('card should count the services');
  await page.evaluate(() => { const M = window.__c2r.map; M.setZoom(19, { animate: false }); }); await page.waitForTimeout(500); await shot('97-services'); await page.evaluate(() => window.__c2r.map.setZoom(17, { animate: false })); await page.waitForTimeout(200);
  // A second water main on the left: the left homes switch to it (shorter runs).
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-cp="o"]').catch(() => {});
  if (!(await page.$('.sk-card [data-cp="o"]'))) await page.click('.sk-card .skc-more[data-more="copy"] summary');
  await page.fill('.sk-card [data-cp="o"]', '8'); await page.selectOption('.sk-card [data-cp="as"]', 'u:water'); await page.click('.sk-card [data-k="offL"]'); await page.waitForTimeout(80);
  const u2 = await page.evaluate(() => { const S = window.__c2r.sketch, u = S._sk.model.utils.at(-1); S.select({ kind: 'util', id: u.id }); return u.id; });
  await page.waitForSelector('.sk-card [data-k="svc"]'); await page.click('.sk-card [data-k="svc"]'); await page.waitForTimeout(50);
  const b = await st(); log('two mains: ' + JSON.stringify(b)); if (!(b.w < a.w)) fail('the left main should shorten the left services');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  const c = await st(); if (Math.abs(c.w - a.w) > 0.1) fail('undo should bring back the single-main lengths ' + JSON.stringify(c));
  const dxf = await page.evaluate(() => window.__c2r.sketch.dxfItems?.().map(x => x.layer).filter(l => /SVC/.test(l)).length);
  log('DXF service runs: ' + dxf); if (!(dxf > 0)) fail('service runs in the DXF');
  // Hydrants every 300 ft on the main; light poles every 100 ft, 16 ft right of the road's centreline.
  await page.evaluate(id => window.__c2r.sketch.select({ kind: 'util', id }), uid); await page.waitForSelector('.sk-card [data-k="svc"]');
  if (!(await page.$('.sk-card [data-cp="d"]'))) await page.click('.sk-card .skc-more[data-more="copy"] summary');
  await page.fill('.sk-card [data-cp="d"]', "300'"); await page.fill('.sk-card [data-cp="o"]', ''); await page.selectOption('.sk-card [data-cp="as"]', 's:hydrant'); await page.click('.sk-card [data-k="offL"]'); await page.waitForTimeout(80);
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="w"]');
  if (!(await page.$('.sk-card [data-cp="d"]'))) await page.click('.sk-card .skc-more[data-more="copy"] summary');
  await page.fill('.sk-card [data-cp="d"]', "100'"); await page.fill('.sk-card [data-cp="o"]', "16'"); await page.selectOption('.sk-card [data-cp="as"]', 's:light'); await page.click('.sk-card [data-k="offR"]'); await page.waitForTimeout(80);
  const pts = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2; return (S.model.upts || []).map(u => ({ st: u.st, x: +((u.pts[0][0] - X) / f).toFixed(1), y: +((u.pts[0][1] - Y) / f).toFixed(1) })); });
  log('structures: ' + JSON.stringify(pts));
  const fh = pts.filter(p => p.st === 'hydrant'), lp = pts.filter(p => p.st === 'light');
  if (fh.length !== 2 || Math.abs(fh[0].x + 150) > 0.5 || Math.abs(fh[1].x - 150) > 0.5) fail('hydrants every 300 ft from half a spacing');
  if (lp.length !== 6 || lp.some(p => Math.abs(Math.abs(p.y) - 16) > 0.2)) fail('lights every 100 ft at 16 ft off');
  // A rain garden (Planting tool, Rain chip) with an 18 in media depth: media in CY, an overflow, its own DXF layer.
  await page.keyboard.press('Escape'); await page.keyboard.press('j'); await page.click('[data-ls="rain"]');
  const g0 = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2; return [window.__c2r.toScreen([X - 40 * f, Y + 120 * f]), window.__c2r.toScreen([X + 40 * f, Y + 90 * f])]; });
  const bx = await page.locator('#map').boundingBox();
  await page.mouse.move(bx.x + g0[0][0], bx.y + g0[0][1]); await page.mouse.down(); await page.mouse.move(bx.x + g0[1][0], bx.y + g0[1][1], { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(100);
  const rg = await page.evaluate(() => { const S = window.__c2r.sketch, p = S.model.plants.at(-1); return p && { ls: p.ls, id: p.id }; }); if (rg?.ls !== 'rain') fail('rain garden from the chip: ' + JSON.stringify(rg));
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.evaluate(id => window.__c2r.sketch.select({ kind: 'plant', id }), rg.id); await page.waitForSelector('.sk-card [data-k="mixIn"]'); await page.fill('.sk-card [data-k="mixIn"]', '18'); await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  const rq = await page.evaluate(() => { const r = window.__c2r.sketch.quantities(), g = k => r.find(x => x.key === k)?.qty; return { media: g('rain.media'), sf: window.__c2r.sketch._measure('plant', window.__c2r.sketch.model.plants.at(-1)).m.sf, over: g('rain.overflow'), dxf: window.__c2r.sketch.dxfItems().some(x => x.layer === 'C-STRM-BIOR') }; });
  log('rain garden: ' + JSON.stringify(rq)); if (Math.abs(rq.media - rq.sf * 1.5 / 27) > 0.1 || rq.over !== 1 || !rq.dxf) fail('rain garden quantities');
  // The main as a sewer: a cleanout on each home's sewer service.
  const co = await page.evaluate(() => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()); const u = m.utils.find(x => x.svc); if (!u) return null; u.ut = 'sewer'; S.setPlan(JSON.stringify(m)); const q = S.quantities(), g = k => q.find(r => r.key === k)?.qty || 0; return { sco: g('home.sco'), withSvc: S._sk.model.masses.filter(h => h.home && S._measure('mass', h).m.svcS > 0).length }; });
  log('cleanouts: ' + JSON.stringify(co)); if (!co || !(co.sco > 0) || co.sco !== co.withSvc) fail('a cleanout per sewer service');
  void u2;
};
