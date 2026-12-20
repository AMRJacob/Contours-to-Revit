// Utility structures: hydrants and manholes placed by click from the Utility tool, counted in the take-off,
// retyped from the card, moved by drag, deleted, undone.
const fs = require('fs');
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const ups = () => page.evaluate(() => (window.__c2r.sketch._sk.model.upts || []).map(u => u.st + '@' + u.pts[0].map(v => v.toFixed(0)).join(',')));
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('n');
  await page.click('[data-upt="hydrant"]');
  for (let i = 0; i < 3; i++) await page.mouse.click(cx - 150 + i * 80, cy);
  await page.click('[data-upt="manhole"]');
  await page.mouse.click(cx - 150, cy + 60); await page.mouse.click(cx - 50, cy + 60);
  let u = await ups(); log('placed: ' + u.join(' '));
  if (u.length !== 5) fail('expected 5 structures');
  // Back to lines: the chip again, then a line still draws.
  await page.click('[data-upt="manhole"]');
  await page.mouse.click(cx - 150, cy + 100); await page.mouse.dblclick(cx + 50, cy + 100);
  const nl = await page.evaluate(() => window.__c2r.sketch._sk.model.utils.length);
  if (nl !== 1) fail('line after leaving structures: ' + nl);
  const q = await page.evaluate(() => window.__c2r.sketch.quantities().filter(r => /hydrant|manhole/.test(r.key)).map(r => `${r.key}=${r.qty}`).join(' '));
  log('take-off: ' + q);
  if (!/hydrant\.each=3/.test(q) || !/manhole\.each=2/.test(q)) fail('take-off counts: ' + q);
  await page.keyboard.press('v');
  await page.mouse.click(cx - 70, cy); await page.waitForSelector('.sk-card [data-k="st"]', { timeout: 3000 });
  await page.selectOption('.sk-card [data-k="st"]', 'valve'); await page.waitForTimeout(100);
  await page.mouse.move(cx - 70, cy); await page.mouse.down(); await page.mouse.move(cx - 70, cy - 40, { steps: 5 }); await page.mouse.up();
  u = await ups(); log('retyped + moved: ' + u.join(' '));
  if (!u.some(x => x.startsWith('valve'))) fail('retype to valve');
  await shot('43-structures');
  await page.keyboard.press('Delete'); u = await ups(); if (u.length !== 4) fail('delete');
  await page.keyboard.press('Control+z'); u = await ups(); if (u.length !== 5) fail('undo delete');
  // Hydrant reach: two homes near a hydrant, one far; reach 300 ft → 1 out (strip red), blank → no check.
  await page.keyboard.press('Escape');
  await page.keyboard.press('h'); await page.keyboard.press('1');
  for (const [x, y] of [[cx - 150, cy - 60], [cx - 110, cy - 60], [cx + 200, cy - 180]]) await page.mouse.click(x, y, { modifiers: ['Alt'] });
  await page.keyboard.press('n');
  await page.fill('[data-fly="fhReach"]', '300'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const st = await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  log('strip: ' + st);
  if (!/HOMES 3 .*HYDRANTS 1 out/i.test(st)) fail('one home should be out of hydrant reach: ' + st);
  await shot('44-hydrant-reach');
  await page.fill('[data-fly="fhReach"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  if (/HYDRANTS/i.test(await page.$eval('#ms-nums', e => e.innerText))) fail('blank reach should drop the check');
  // Proposed DXF carries the Sketch on its own layers.
  await page.keyboard.press('d'); await page.mouse.click(cx - 200, cy + 150); await page.mouse.dblclick(cx + 100, cy + 150);
  await page.click('.mode[data-mode="design"]'); await page.waitForTimeout(500);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator('.dl[data-out="newDxf"]').first().click()]);
  const txt = fs.readFileSync(await dl.path(), 'utf8');
  const layers = [...new Set([...txt.matchAll(/\r\n8\r\n([A-Z0-9-]+)\r\n/g)].map(m => m[1]))].filter(l => /^(A-BLDG-PROP|C-ROAD|C-UTIL|C-WALK)/.test(l));
  log('DXF sketch layers: ' + layers.join(' '));
  for (const l of ['A-BLDG-PROP', 'A-BLDG-PROP-TEXT', 'C-ROAD-CNTR', 'C-ROAD-EDGE', 'C-UTIL-WATR', 'C-UTIL-WATR-TEXT', 'C-UTIL-SSWR']) if (!layers.includes(l)) fail('DXF missing layer ' + l);
  if (!/HOME TYPE A/.test(txt) || !/\r\nFH\r\n/.test(txt)) fail('DXF missing home / hydrant labels');
};
