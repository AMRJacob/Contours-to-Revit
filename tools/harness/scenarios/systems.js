// Systems named on a home type (Home tool ▾ › Systems): one cost-table line per system, one per home of the type, by phase;
// a life and cost typed in the cost table (test figures, not sourced) put its replacements under the Year; CSV round-trip of
// the system key; undo; options keep it.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  // Three homes of type A (one in phase 2), one of type B.
  await page.keyboard.press('h'); for (const dx of [0, 60, 120]) { await page.mouse.move(cx + dx, cy - 150); await page.mouse.click(cx + dx, cy - 150); }
  await page.keyboard.press('2'); await page.mouse.move(cx + 200, cy - 150); await page.mouse.click(cx + 200, cy - 150); await page.keyboard.press('1');
  await page.evaluate(() => { const M = window.__c2r.sketch.model; M.masses.filter(m => m.home === 'A')[2].ph = 2; });
  const t0 = Date.now();
  if (!(await page.$('[data-fly="typeSys"]'))) await page.click('[data-act="homeMore"]');
  await page.click('[data-fly="typeSys"]'); await page.keyboard.type('Roof, HVAC, water heater'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  log(`systems typed: ${Date.now() - t0} ms`);
  const tool = await page.evaluate(() => window.__c2r.sketch._sk.tool); if (tool !== 'home') fail('typing the systems leaves the Home tool on (no shortcut keys fired): ' + tool);
  await page.keyboard.press('Escape');
  const q = () => page.evaluate(() => window.__c2r.sketch.quantities().filter(r => r.cat.startsWith('sys:')).map(r => ({ key: r.key, label: r.label, qty: r.qty, ph: r.ph })));
  let Q = await q(); log('lines: ' + JSON.stringify(Q));
  const roof = Q.find(r => r.key === 'sys:A.roof');
  if (Q.length !== 3 || !roof || roof.qty !== 3 || roof.ph[1] !== 2 || roof.ph[2] !== 1 || !Q.some(r => r.key === 'sys:A.water-heater' && r.label === 'water heater')) fail('one line per system, one per home of type A, by phase');
  // Life and cost in the cost table (test figures): HVAC 15 yr at $100 each.
  await page.click('#opt-cost'); await page.waitForSelector('#cost-pop [data-lk="sys:A.hvac"]');
  const head = await page.$eval('#cost-pop', e => /Type A systems/.test(e.textContent)); if (!head) fail('cost table groups them under Type A systems');
  await page.fill('#cost-pop [data-ck="sys:A.hvac"]', '100'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  await page.fill('#cost-pop [data-lk="sys:A.hvac"]', '15'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await shot('sy1-cost');
  await page.click('#opt-cost');
  // Phase 2 built at year 8 (timeline), then the replacement bars: 15, 30, 45, 60 (phase 1) and 23, 38, 53 (phase 2).
  await page.evaluate(() => { const S = window.__c2r.sketch; S.timeline().ph = { 2: 8 }; });
  await page.click('#ms-nums [data-k="year"]'); await page.waitForSelector('#q-pop .repl-bars');
  const bars = await page.$$eval('#q-pop .repl-bars rect[fill]:not([fill="transparent"])', r => r.map(x => x.dataset.ry).join(',')); log('replacement years: ' + bars);
  if (bars !== '15,23,30,38,45,53,60') fail('HVAC every 15 years from each phase');
  await page.click('#q-pop rect[data-ry="30"][fill="transparent"]'); await page.waitForTimeout(150);
  const tip = await page.$eval('#ms-nums [data-k="year"]', e => e.getAttribute('title') || e.dataset.tipText || ''); log('year 30: ' + tip); if (!/\$200/.test(tip)) fail('year 30: two phase-1 HVAC units at $100');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('#q-pop [data-act="replCsv"]')]);
  const csv = require('fs').readFileSync(await dl.path(), 'utf8').trim().split(/\r?\n/); log('replacements CSV: ' + csv.length + ' lines · ' + csv[0] + ' · ' + csv[1]);
  if (csv[0] !== 'year,key,item,quantity,unit,cost' || csv.length !== 8 || csv[1] !== '15,sys:A.hvac,Type A systems — HVAC,2,EA,200' || !csv.includes('23,sys:A.hvac,Type A systems — HVAC,1,EA,100')) fail('replacements CSV by year');
  await page.keyboard.press('Escape'); await page.mouse.click(box.x + 5, box.y + 5);
  // CSV: the system key survives export → import.
  const rt = await page.evaluate(async () => { const m = await import('/js/components.js?v=' + (document.querySelector('script[type=module]')?.src.split('v=')[1] || '')); const o = m.parseCostCsv('key,unit_cost,life_years\nsys:A.hvac,100,15\nhome.unit,5,\n'); return { c: o['sys:A.hvac'], l: o.lives['sys:A.hvac'], h: o['home.unit'] }; }).catch(e => ({ err: String(e) }));
  log('csv: ' + JSON.stringify(rt)); if (rt.c !== 100 || rt.l !== 15 || rt.h !== 5) fail('CSV reads the system key');
  // Undo the systems: lines gone.
  await page.evaluate(() => window.__c2r.sketch.timeline().ph = {});
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  Q = await q(); log('after undo: ' + Q.length); if (Q.length) fail('undo takes the systems away');
  // Home card › Type ▸ opens the type editor on that home's type (B here, while the Home tool last had A).
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx + 200, cy - 150); await page.waitForSelector('.sk-card [data-k="editType"]');
  await page.click('.sk-card [data-k="editType"]'); await page.waitForTimeout(150);
  const ed = await page.evaluate(() => ({ tool: window.__c2r.sketch._sk.tool, t: window.__c2r.sketch._sk.homeType, sys: !!document.querySelector('.sk-fly[data-for="home"]:not([hidden]) [data-fly="typeSys"]'), name: document.querySelector('[data-fly="typeName"]')?.placeholder }));
  log('Type ▸: ' + JSON.stringify(ed)); if (ed.tool !== 'home' || ed.t !== 'B' || !ed.sys) fail('Type ▸ opens the editor on the home\'s type');
  await page.keyboard.press('Escape');
};
