// The running owner-meeting scenario: a micro-home village on the Hot Springs test site.
// Two lanes of homes (types A and B), a parking lot, then Option B swaps a row to type C.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const nums = () => page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="sketch"]');
  let clicks = 1;
  await time('place-20-homes', async () => {
    await page.keyboard.press('h'); clicks++;
    await page.keyboard.press('1');
    for (let i = 0; i < 10; i++) { await page.mouse.click(cx - 170 + i * 16, cy - 60, { modifiers: ['Alt'] }); clicks++; }
    await page.keyboard.press('2');
    await page.keyboard.press(']'); await page.keyboard.press(']'); await page.keyboard.press(']'); await page.keyboard.press(']'); await page.keyboard.press(']'); await page.keyboard.press(']');
    for (let i = 0; i < 10; i++) { await page.mouse.click(cx - 170 + i * 18, cy + 10, { modifiers: ['Alt'] }); clicks++; }
  });
  await page.waitForTimeout(400);
  let n = await nums(); log('A: ' + n + ` (${clicks} clicks)`);
  if (!/HOMES 20/i.test(n)) fail('expected 20 homes, strip says ' + n);
  await time('lot', async () => { await page.keyboard.press('p'); await drag(cx + 60, cy - 90, cx + 170, cy + 40); await page.keyboard.press('Escape'); });
  await page.waitForTimeout(300);
  await shot('20-village-A');
  log('A+lot: ' + await nums());
  // Option B: copy, then replace the second row with type C homes (select each and delete is slow — start the row again).
  await time('option-B', async () => { await page.click('#opt-add'); });
  await time('B-row-C', async () => {
    await page.keyboard.press('h'); await page.keyboard.press('3');
    for (let i = 0; i < 8; i++) await page.mouse.click(cx - 170 + i * 22, cy + 80, { modifiers: ['Alt'] });
    await page.keyboard.press('Escape');
  });
  await page.waitForTimeout(300);
  log('B: ' + await nums());
  await page.click('#opt-cmp'); await page.waitForTimeout(100);
  log('compare: ' + await page.$eval('#opt-cmp-pop', e => e.innerText.replace(/\s+/g, ' ')));
  await shot('21-village-compare');
  await page.click('#opt-cmp');
  await time('3d', async () => { await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); });
  await shot('22-village-3d');
  await page.click('.tab[data-view="map"]');
};
