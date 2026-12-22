// Retaining walls at pad edges: a row of homes across sloping ground with pads under every home; side slope 0 : 1 turns the
// slopes into walls — earthwork shrinks, the wall's length and face area go into the take-off; back to 3 : 1 removes them.
module.exports = async ({ page, shot, time, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan()); m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-250, 0), p(250, 0)] }]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' }); });
  await page.waitForSelector('.sk-card [data-k="setback"]'); await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter');
  await page.click('.sk-card [data-k="along"][data-side="R"]'); await page.waitForTimeout(150);
  await page.evaluate(() => { const S = window.__c2r.sketch, m = S.model.masses.find(q => q.home); S.select({ kind: 'mass', id: m.id }); });
  await page.waitForSelector('.sk-card [data-k="hall"]'); await page.check('.sk-card [data-k="hall"]');
  await page.check('.sk-card [data-k="padOn"]'); await page.waitForTimeout(300);
  const nums = () => page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  const q = () => page.evaluate(() => { const r = window.__c2r.sketch.quantities(), g = k => Math.round(r.find(x => x.key === k)?.qty || 0); return { lf: g('home.rwlf'), sf: g('home.rwall'), pad: g('home.pad') }; });
  const n0 = await nums(), q0 = await q(); log('slopes: ' + n0 + ' ' + JSON.stringify(q0)); if (q0.lf || q0.sf) fail('no walls with side slopes');
  await time('walls', async () => { await page.fill('.sk-card [data-k="sideR"]', '0'); await page.keyboard.press('Enter'); await page.waitForTimeout(400); });
  const n1 = await nums(), q1 = await q(); log('walls:  ' + n1 + ' ' + JSON.stringify(q1));
  const homes = await page.evaluate(() => window.__c2r.sketch.model.masses.filter(m => m.home).length);
  const cut = s => Number((s.match(/CUT ([\d,]+)/) || [])[1]?.replace(/,/g, '')), fill = s => Number((s.match(/FILL ([\d,]+)/) || [])[1]?.replace(/,/g, ''));
  if (!(q1.lf > 0 && q1.lf <= homes * 2 * (24 + 32) + 1)) fail('wall length should be up to the pads\' perimeters');
  if (!(q1.sf > 0)) fail('wall face area');
  if (!(cut(n1) + fill(n1) < cut(n0) + fill(n0))) fail('walls should move less earth than slopes');
  if (!(await page.$('.sk-card .skc-wall'))) fail('card should say wall');
  const hmax = await page.evaluate(() => Math.max(...window.__c2r.sketch.model.masses.filter(m => m.home).map(m => window.__c2r.sketch._measure('mass', m).m.rwSf / Math.max(1, window.__c2r.sketch._measure('mass', m).m.rwLf))));
  log('largest average exposed height on one pad: ' + hmax.toFixed(2) + ' ft');
  await page.evaluate(() => window.__c2r.map.setZoom(19, { animate: false })); await page.waitForTimeout(400); await shot('99-padwall'); await page.evaluate(() => window.__c2r.map.setZoom(17, { animate: false }));
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1400);
  await page.evaluate(() => { const S = window.__c2r.sketch, b = S.extent(), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; window.__c2r.v3().aim([...c, window.__c2r.dz.design.proposedAt(...c)], (b[2] - b[0]) / 3, -35, 25); }); await page.waitForTimeout(500); await shot('99b-padwall-3d');
  await page.click('.tab[data-view="map"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const S = window.__c2r.sketch, m = S.model.masses.find(q => q.home); S.select({ kind: 'mass', id: m.id }); }); await page.waitForSelector('.sk-card [data-k="sideR"]');
  await page.fill('.sk-card [data-k="sideR"]', '3'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const q2 = await q(); if (q2.lf || q2.sf) fail('3 : 1 again should drop the walls');
};
