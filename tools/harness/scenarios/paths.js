// Paths: the Sidewalk tool's surface (concrete, asphalt, pavers, gravel, mulch, boardwalk, mown); a gravel trail drawn from the
// tool's options, its own take-off line and colour; switching a walk to mulch in its card drops it from impervious; undo.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('e'); await page.waitForTimeout(100);
  // A concrete sidewalk first.
  await page.mouse.click(cx - 150, cy + 60); await page.mouse.click(cx + 150, cy + 60); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  // A gravel trail from the tool's options.
  const t0 = Date.now();
  await page.selectOption('[data-for="walk"] [data-fly="walkSurf"]', 'gravel');
  await page.mouse.click(cx - 150, cy - 40); await page.mouse.click(cx, cy - 90); await page.mouse.click(cx + 150, cy - 40); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  log(`gravel trail: 4 actions, ${Date.now() - t0} ms`);
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch; return { surf: S.model.walks.map(w => w.surf || 'concrete'), keys: S.quantities().map(q => q.key).filter(k => /^(walk|[a-z]+path|boardwalk)\./.test(k)), imp: Math.round(S.imperviousSf()) }; });
  let r = await st(); log(JSON.stringify(r));
  if (r.surf.join(',') !== 'concrete,gravel') fail('concrete walk, then a gravel trail from the tool option');
  if (!r.keys.includes('walk.surface') || !r.keys.includes('gravelpath.surface')) fail('own take-off lines');
  const imp0 = r.imp;
  await shot('pa1-paths');
  // The trail to mulch in its card: out of impervious.
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx, cy - 90); await page.waitForTimeout(200);
  await page.selectOption('.sk-card select[data-k="surf"]', 'mulch'); await page.waitForTimeout(200);
  r = await st(); log('mulch: ' + JSON.stringify(r));
  if (r.surf[1] !== 'mulch' || !r.keys.includes('mulchpath.surface')) fail('card switches the surface');
  if (!(r.imp < imp0)) fail('a mulch path is out of impervious');
  const comp = await page.$eval('.sk-card', e => e.innerText).catch(() => ''); if (!/Mulch path/.test(comp)) log('card text: ' + comp.slice(0, 200));
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  r = await st(); if (r.surf[1] !== 'gravel' || r.imp !== imp0) fail('undo back to gravel');
  // DXF still on C-WALK.
  const dx = await page.evaluate(() => window.__c2r.sketch.dxfItems().filter(x => x.layer === 'C-WALK').length); if (dx !== 4) fail('both walks in the DXF (C-WALK edges)');
};
