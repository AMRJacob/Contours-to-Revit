// Phases: two roads with rows of homes; the second road set to phase 2 from its card takes its homes with it; one home
// set back to phase 1 on its own; the strip counts homes by phase; the cost table splits by phase (sums to the total,
// contingency per phase); CSV gets phase rows; undo.
module.exports = async ({ page, shot, time, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan()); m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-300, 0), p(300, 0)] }, { id: 'r2', w: 24, r: 20, pts: [p(-300, 220), p(300, 220)] }]; S.setPlan(JSON.stringify(m)); });
  for (const id of ['r1', 'r2']) {
    await page.evaluate(id => window.__c2r.sketch.select({ kind: 'drive', id }), id);
    await page.waitForSelector('.sk-card [data-k="setback"]'); await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter');
    await page.click('.sk-card [data-k="along"][data-side="R"]'); await page.waitForTimeout(80);
  }
  const homes = () => page.evaluate(() => { const S = window.__c2r.sketch, H = S.model.masses.filter(m => m.home); return [1, 2].map(p => H.filter(m => S.phaseOf(m) === p).length); });
  const h0 = await homes(); log('homes by phase before: ' + h0);
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r2' }));
  await page.waitForSelector('.sk-card .skc-ph [data-ph="2"]');
  await time('phase-road', async () => { await page.click('.sk-card .skc-ph [data-ph="2"]'); await page.waitForTimeout(60); });
  const h1 = await homes(); log('after road 2 → phase 2: ' + h1); if (h1[1] !== h0[0] - h1[0] + h0[1] || !(h1[1] > 5)) fail('rows should follow their road into phase 2');
  if (await page.evaluate(() => document.querySelector('.sk-card details.skc-comp')?.open)) log('(components opened by the chip — should not)');
  const strip = await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' ')); log('strip: ' + strip); if (!/HOMES BY PHASE \d+ · \d+/.test(strip)) fail('strip cell');
  await page.click('#ms-nums [data-k="ph"]'); await page.waitForTimeout(80);
  if (!(await page.evaluate(() => window.__c2r.sketch.phaseView))) fail('strip click should turn on the phase view');
  await page.evaluate(() => window.__c2r.map.setZoom(18, { animate: false })); await page.waitForTimeout(400); await shot('98a-phase-view'); await page.evaluate(() => window.__c2r.map.setZoom(17, { animate: false }));
  await page.click('#ms-nums [data-k="ph"]'); if (await page.evaluate(() => window.__c2r.sketch.phaseView)) fail('second click should turn it off');
  // The site area behind homes / ac: the parcel's 20 ac typed over the surveyed area.
  await page.click('#ms-nums [data-k="dens"]'); await page.fill('#q-pop [data-q="siteAc"]', '20'); await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  const st2 = await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' ')); log('typed site area: ' + st2); if (!/HOMES \/ AC \(20\.0\) 2\.3/.test(st2)) fail('46 homes on a typed 20 ac should read 2.3 / ac');
  await page.click('#ms-nums [data-k="dens"]'); await page.click('#ms-nums [data-k="dens"]'); await page.fill('#q-pop [data-q="siteAc"]', ''); await page.keyboard.press('Enter'); await page.mouse.click(5, 5);
  // One of road 2's homes back to phase 1 on its own.
  const hid = await page.evaluate(() => { const S = window.__c2r.sketch, m = S.model.masses.find(q => q.rd === 'r2'); S.select({ kind: 'mass', id: m.id }); return m.id; });
  await page.waitForSelector('.sk-card .skc-ph [data-ph="1"]'); await page.click('.sk-card .skc-ph [data-ph="1"]'); await page.waitForTimeout(60);
  const h2 = await homes(); if (h2[0] !== h1[0] + 1) fail('one home to phase 1: ' + h2);
  // Costs: a unit price on two keys, 10 % contingency; phases sum to the total.
  await page.evaluate(() => window.__c2r.sketch.setCosts({ 'home.unit': 100000, 'drive.surface': 3 }, 10));
  await page.keyboard.press('Escape'); await page.click('#opt-cost'); await page.waitForTimeout(100);
  const t = await page.evaluate(() => { const P = document.getElementById('cost-pop'), th = [...P.querySelectorAll('thead th')].map(x => x.textContent), foot = [...P.querySelectorAll('tfoot tr:last-child td')].map(x => x.textContent); return { th, foot }; });
  log('cost table: ' + JSON.stringify(t));
  const num = s => Number(String(s).replace(/[$,]/g, ''));
  const [tot, p1, p2] = [t.foot[3], t.foot[4], t.foot[5]].map(num);
  if (!t.th.includes('Ph 2') || Math.abs(p1 + p2 - tot) > 1) fail('phase totals should add up to the total');
  const exp1 = (h2[0] * 100000 + 600 * 24 * 3) * 1.1; if (Math.abs(p1 - exp1) > 1) fail(`phase 1 total ${p1} vs ${exp1}`);
  await shot('98-phases-cost');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cost="export"]')]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8'); const ph = csv.split(/\r\n/).filter(l => l.startsWith('phase.')); log('CSV phase rows: ' + JSON.stringify(ph)); if (ph.length !== 2) fail('CSV phase rows');
  await page.click('#opt-cost');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(80); if ((await homes())[0] !== h1[0]) fail('undo the single home');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(80); if ((await homes())[1] !== h0[1]) fail('undo the road phase');
  void hid;
};
