// Parking along a road: 90° on one side, parallel on the other, clear of a side road, a lot and the ends; counts, take-off, curbs, homes and walk behind it.
module.exports = async ({ page, shot, time, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 15, walkL: 5, culR: 40, pts: [p(-200, 0), p(150, 0)] }, { id: 'r2', w: 20, r: 15, pts: [p(-40, -120), p(-40, 0)] }];
    S.setPlan(JSON.stringify(m)); const q = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 19, { animate: false });
    const s = window.__c2r.map.getSize(), r = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.panBy([r[0] - s.x / 2, r[1] - s.y / 2], { animate: false }); S.select({ kind: 'drive', id: 'r1' });
  });
  await page.waitForSelector('.sk-card [data-k="pkL"]');
  await time('park-left', async () => { await page.selectOption('.sk-card [data-k="pkL"]', '90'); await page.waitForTimeout(60); });
  await page.selectOption('.sk-card [data-k="pkR"]', '0'); await page.waitForTimeout(100);
  const read = () => page.$eval('.sk-card [data-o="read"]', e => e.textContent);
  log(await read());
  // Left: 350 ft less the 15 ft apron, stalls stop 2 ft short of the 40 ft bulb: 293 ft of clear run at 9 ft → 32. Right: broken by road 2 (25 ft each side of its centre).
  const n = await page.evaluate(() => { const S = window.__c2r.sketch, q = k => S.quantities().find(r => r.key === k)?.qty; return { stalls: q('drive.stalls'), curb: Math.round(q('drive.curb')), surf: Math.round(q('drive.surface')), prov: S.stats().prov, street: S.stats().street }; });
  log(JSON.stringify(n)); if (n.stalls !== n.street || n.prov !== n.street || n.street < 38 || n.street > 46) fail('on-street count: ' + n.street);
  await page.fill('.sk-card [data-k="setback"]', '10'); await page.keyboard.press('Enter'); await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(150);
  const d = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, f = S._perFt(), y0 = M.drives[0].pts[0][1]; return ['L', 'R'].map(s => { const m = M.masses.find(q => q.id === M.drives[0].rows[s].ids[0]); return Math.min(...m.prm.pts.map(p => Math.abs(p[1] - y0) / f)); }); });
  log('front walls from the centreline: ' + d.map(v => v.toFixed(1)).join(' / ')); // 12 + 18 + .5 + 5 + 10 = 45.5 · 12 + 8 + .5 + 10 = 30.5
  if (Math.abs(d[0] - 45.5) > 0.05 || Math.abs(d[1] - 30.5) > 0.05) fail('homes should stand behind the parking');
  await shot('97-onstreet'); await page.keyboard.press('Escape');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1300); await page.evaluate(() => { const v = window.__c2r.v3(), S = window.__c2r.sketch, b = S.extent(); v.aim([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, window.__c2r.dz.design.proposedAt((b[0] + b[2]) / 2, (b[1] + b[3]) / 2)], (b[2] - b[0]) / 3, -30, 35); }); await page.waitForTimeout(400); await shot('98-onstreet-3d');
  // 60° and 45° on the left: depth 18·sin a + 9·cos a from the curb, 9 / sin a along it; the homes move back to suit.
  await page.click('.tab[data-view="plan"]').catch(() => {}); await page.waitForTimeout(300);
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: window.__c2r.sketch._sk.model.drives[0].id })); await page.waitForSelector('.sk-card [data-k="pkL"]');
  for (const a of [60, 45]) {
    await page.selectOption('.sk-card [data-k="pkL"]', String(a)); await page.waitForTimeout(120);
    const g = await page.evaluate(() => { const S = window.__c2r.sketch, M = S._sk.model, f = S._perFt(), d = M.drives[0], y0 = d.pts[0][1], m = M.masses.find(q => q.id === d.rows.L.ids[0]); return { n: S.stats().street, wall: Math.min(...m.prm.pts.map(p => Math.abs(p[1] - y0) / f)) }; });
    const r = a * Math.PI / 180, dep = 18 * Math.sin(r) + 9 * Math.cos(r);
    log(`${a}°: ${JSON.stringify(g)} (depth ${dep.toFixed(2)})`);
    if (Math.abs(g.wall - (12 + dep + 0.5 + 5 + 10)) > 0.1) fail(`${a}°: homes behind angled parking`);
  }
  await shot('97b-onstreet-angled');
  // Accessible spaces along the road (PROWAG Table R211): count over this road's stalls, blue, in the ADA count; off again.
  if (!(await page.isVisible('.sk-card [data-k="pkAda"]'))) await page.click('.sk-card .skc-more[data-more="drive"] summary');
  await page.check('.sk-card [data-k="pkAda"]'); await page.waitForTimeout(150);
  const a = await page.evaluate(() => { const S = window.__c2r.sketch, s = S.stats(), d = S._sk.model.drives[0]; return { n: s.street, acc: s.acc, req: s.accReq, read: document.querySelector('.sk-card [data-k="pkAda"]')?.closest('.skc-row')?.textContent.trim() }; });
  const r211 = n => n <= 25 ? 1 : n <= 50 ? 2 : n <= 75 ? 3 : n <= 100 ? 4 : n <= 150 ? 5 : n <= 200 ? 6 : Math.ceil(n * 0.04);
  log('R211: ' + JSON.stringify(a)); if (a.acc !== r211(a.n) || a.req !== a.acc) fail(`R211 count for ${a.n} stalls: ${a.acc}`);
  { const sg = await page.evaluate(() => window.__c2r.sketch.quantities().find(r => r.key === 'drive.adasign')?.qty); if (sg !== a.acc) fail('accessible signs in the take-off: ' + sg); }
  await shot('97c-onstreet-ada');
  await page.uncheck('.sk-card [data-k="pkAda"]'); await page.waitForTimeout(150);
  if (await page.evaluate(() => window.__c2r.sketch.stats().acc) !== 0) fail('untick: no accessible spaces along the road');
};
