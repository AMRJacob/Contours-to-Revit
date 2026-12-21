// Utilities: a sanitary sewer main by typed lengths and a water line by clicks; lengths reach the take-off.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await time('sewer-typed', async () => {
    await page.keyboard.press('n');
    await page.click('[data-utl="sewer"]');
    await page.fill('[data-fly="utilSize"]', '8'); await page.keyboard.press('Enter');
    await page.mouse.click(cx - 150, cy + 50, { modifiers: ['Alt'] });
    await page.mouse.move(cx, cy + 50, { steps: 4 });
    for (const ch of '400') await page.keyboard.press(ch); await page.keyboard.press('Enter');
    for (const ch of '150,90') await page.keyboard.press(ch); await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
  });
  await time('water-clicks', async () => {
    await page.click('[data-utl="water"]');
    await page.mouse.click(cx - 150, cy - 50, { modifiers: ['Alt'] }); await page.mouse.click(cx + 50, cy - 50, { modifiers: ['Alt'] }); await page.mouse.dblclick(cx + 50, cy + 30, { modifiers: ['Alt'] });
  });
  await page.keyboard.press('v');
  await page.waitForTimeout(300);
  const list = await page.$eval('#sk-list', e => e.innerText.replace(/\s+/g, ' '));
  log('list: ' + list);
  if (!/Sanitary sewer 8″ · 550 ft/.test(list)) fail('sewer main should be 8″, 550 ft');
  await page.click('#opt-cost'); await page.waitForTimeout(200);
  const keys = await page.$$eval('#cost-pop [data-ck]', is => is.map(i => i.dataset.ck));
  log('take-off keys: ' + keys.join(' '));
  if (!keys.includes('sewer.line') || !keys.includes('water.line')) fail('utility lines missing from the take-off');
  // Inverts: start 8 ft below grade falling 1 %: 550 ft → 5.5 ft lower; then typed by its end invert instead; the user's minimums turn it red.
  await page.click('#opt-cost');
  const z = await page.evaluate(() => { const S = window.__c2r.sketch, u = S._sk.model.utils.find(q => q.ut === 'sewer'), g = window.__c2r.dz.design; S.select({ kind: 'util', id: u.id }); return g.proposedAt(...u.pts[0]); });
  await page.waitForSelector('.sk-card [data-k="inv0"]'); await page.fill('.sk-card [data-k="inv0"]', (z - 8).toFixed(2)); await page.keyboard.press('Enter'); await page.fill('.sk-card [data-k="sl"]', '1'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const rd = () => page.$eval('.sk-card [data-o="read"]', e => [e.textContent, e.style.color]); let q = await rd(); log('sewer: ' + q[0]);
  const m = q[0].match(/([\d.]+) → ([\d.]+) at ([\d.]+)%/); if (!m || Math.abs(m[1] - m[2] - 5.5) > 0.011 || m[3] !== '1.00') fail('invert from a slope');
  await page.fill('.sk-card [data-k="inv1"]', (z - 8 - 2.2).toFixed(2)); await page.keyboard.press('Enter'); await page.waitForTimeout(100); q = await rd(); if (!/at 0\.40%/.test(q[0])) fail('slope from the end invert: ' + q[0]);
  await page.fill('.sk-card [data-k="minSlope"]', '0.5'); await page.keyboard.press('Enter'); await page.waitForTimeout(100); if (!(await rd())[1]) fail('below the minimum slope should show red');
  await shot('60-utilities');
};
