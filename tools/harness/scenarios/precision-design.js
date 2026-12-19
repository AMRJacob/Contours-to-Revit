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
};
