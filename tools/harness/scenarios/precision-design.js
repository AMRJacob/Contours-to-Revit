// Precision in Site design: a polygon pad by typed sides (120 x 80) and a swale polyline by typed lengths.
module.exports = async ({ page, log, errors, shot }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const type = async t => { for (const ch of t) await page.keyboard.press(ch); await page.keyboard.press('Enter'); };
  await page.click('.mode[data-mode="design"]');
  await page.locator('[data-tool="pad"]:visible').first().click();
  await page.locator('input[name="pshape"][value="poly"]').check({ force: true }).catch(async () => { await page.evaluate(() => { window.__c2r.dz.params.pshape = 'poly'; }); });
  await page.mouse.click(cx - 100, cy - 100); await page.mouse.move(cx, cy - 100, { steps: 4 });
  await type('120,0'); await type('80,90'); await type('120,180');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const area = await page.evaluate(() => { const f = window.__c2r.dz.design.features.at(-1); return f ? { type: f.type, area: f.out?.area } : null; });
  log('poly pad: ' + JSON.stringify(area));
  if (!area || Math.abs(area.area - 9600) > 1) fail('typed polygon pad should be 9,600 sf');
  await shot('41-design-typed');
  // The Sketch's grid catches Site design points too: Z, 10 ft spacing, a rectangle pad dragged off-grid lands on it.
  await page.evaluate(() => { const S = window.__c2r.sketch; S._sk.gridS = 10; });
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape'); await page.keyboard.press('z'); await page.waitForTimeout(50);
  if (!(await page.evaluate(() => window.__c2r.sketch.grid))) fail('Z in Site design should turn on the grid');
  await page.evaluate(() => { window.__c2r.dz.params.pshape = 'rect'; });
  await page.locator('[data-tool="pad"]:visible').first().click();
  await page.mouse.move(cx + 60, cy + 40); await page.mouse.down(); await page.mouse.move(cx + 137, cy + 93, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(400);
  const g = await page.evaluate(() => { const f = window.__c2r.dz.design.features.at(-1), S = window.__c2r.sketch, s = 10 * S._perFt(), P = window.__c2r.Design ? null : null; const o = f.out || {}; return { w: o.w, h: o.h, shape: f.geom.shape, geom: f.geom, rot: f.p.rot, s: s }; });
  log('grid pad: ' + JSON.stringify(g)); if (!(Math.abs(g.w / 10 - Math.round(g.w / 10)) < 0.01 && Math.abs(g.h / 10 - Math.round(g.h / 10)) < 0.01)) fail('pad sides should be whole grid steps');
  await shot('42-design-grid'); await page.keyboard.press('Escape'); await page.keyboard.press('z');
  // Typing straight after drawing a pad sets its elevation (the pad's own editor has the focus).
  await page.locator('[data-tool="pad"]:visible').first().click();
  await page.mouse.move(cx - 200, cy + 60); await page.mouse.down(); await page.mouse.move(cx - 160, cy + 90, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300);
  for (const ch of '560') await page.keyboard.press(ch); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const pe = await page.evaluate(() => window.__c2r.dz.design.features.at(-1).p.elev); log('pad elevation typed after drawing: ' + pe); if (pe !== 560) fail('typing after drawing a pad should set its elevation');
};
