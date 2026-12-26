// Landscape concept areas: meadow, woodland edge and a gathering space from the Planting tool; open space counts all three,
// a gathering space counts as hard surface; their components in the take-off; DXF layers.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (a, b, c, d) => { await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c, d, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('j');
  for (const [ls, y] of [['meadow', -170], ['wood', -110], ['gather', -50]]) { await page.click(`[data-ls="${ls}"]`); await drag(cx + 20, cy + y, cx + 120, cy + y + 40); }
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  await shot('ls1-areas');
  const r = await page.evaluate(() => { const S = window.__c2r.sketch; return { ls: S.model.plants.map(p => p.ls), keys: S.quantities().map(q => q.key).filter(k => /^(meadow|woodland|gather)\./.test(k)), imp: Math.round(S.imperviousSf()), open: Math.round(S.openSf()), dxf: S.dxfItems().map(x => x.layer).filter(l => /MDOW|WOOD|GATH/.test(l)) }; });
  log(JSON.stringify(r));
  if (r.ls.join(',') !== 'meadow,wood,gather') fail('three concept areas');
  if (!['meadow.seed', 'woodland.mulch', 'gather.paving', 'gather.seat'].every(k => r.keys.includes(k))) fail('their components in the take-off');
  if (!(r.imp > 0 && r.imp < r.open / 2)) fail('the gathering space alone counts as hard surface');
  if (r.dxf.length !== 3) fail('DXF layers');
  const w = await page.$eval('.sk-fly[data-for="plant"]', e => e.getBoundingClientRect().width).catch(() => 0); log('planting bar width ' + w);
};
