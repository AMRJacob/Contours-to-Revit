// Precision drawing: a drive aisle by typed lengths (200 ft east-ish by cursor, then 100 ft at 90°), and a lot
// outline 150 x 120 by typed values; check the lengths the app reports.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const type = async t => { for (const ch of t) await page.keyboard.press(ch === "'" ? "'" : ch); };
  await page.click('.mode[data-mode="sketch"]');
  await time('typed-road', async () => {
    await page.keyboard.press('d');
    await page.mouse.click(cx - 150, cy + 100, { modifiers: ['Alt'] });
    await page.mouse.move(cx + 100, cy + 100, { steps: 5 });
    log('draw before typing: ' + await page.evaluate(() => JSON.stringify({ d: !!window.__c2r.sketch._sk.draw, pts: window.__c2r.sketch._sk.draw?.pts?.length, hover: !!window.__c2r.sketch._sk.draw?.hover })));
    await type('200');
    log('typed: ' + await page.evaluate(() => window.__c2r.sketch._sk.typed));
    await page.keyboard.press('Enter');
    log('pts after: ' + await page.evaluate(() => window.__c2r.sketch._sk.draw?.pts?.length));
    await type("100'6,90"); await page.keyboard.press('Enter');
    await shot('40-typing');
    await page.keyboard.press('Enter');
  });
  await page.waitForTimeout(300);
  await page.keyboard.press('v');
  const list = await page.$$eval('#sk-list *', es => es.map(e => e.textContent).join(' | '));
  await page.mouse.click(cx - 100, cy + 100);
  await page.waitForTimeout(200);
  const read = await page.$eval('.sk-card [data-o="read"]', e => e.textContent).catch(() => '');
  log('road read-out: ' + read);
  if (!/^300\.5? ft|^301 ft|^300 ft/.test(read.replace(/,/g, ''))) fail('typed road should be 300.5 ft long: ' + read);
  await time('typed-lot', async () => {
    await page.keyboard.press('k');
    await page.mouse.click(cx - 150, cy - 150, { modifiers: ['Alt'] });
    await type('150,0'); await page.keyboard.press('Enter');
    await type('120,270'); await page.keyboard.press('Enter');
    await type('150,180'); await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
  });
  await page.waitForTimeout(300);
  const comps = await page.$eval('.sk-card', e => e.innerText).catch(() => '');
  const sfm = comps.replace(/,/g, '').match(/(\d+) sf per space/);
  log('lot card: ' + comps.replace(/\s+/g, ' ').slice(0, 160));
  await page.mouse.click(cx - 127, cy - 131, { button: 'right' }); await page.waitForTimeout(200);
  const c2 = await page.$eval('.skc-comp [data-cq="surface"]', e => e.placeholder).catch(() => '');
  log('lot surface (measured): ' + c2);
  if (c2 !== '18000') fail('typed lot should be 18,000 sf: ' + c2);
};
