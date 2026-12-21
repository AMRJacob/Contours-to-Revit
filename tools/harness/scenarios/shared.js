// Home tool: a fourth home type, and shared buildings that are counted in the take-off but not as homes.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]'); await page.keyboard.press('h');
  await page.click('[data-act="homeAdd"]'); await page.fill('[data-fly="homeW"]', '14'); await page.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) await page.mouse.click(cx - 60 + i * 20, cy, { modifiers: ['Alt'] });
  for (const [id, x] of [['community', 60], ['mail', 90], ['dumpster', 110]]) { await page.selectOption('[data-fly="shared"]', id); await page.mouse.click(cx + x, cy, { modifiers: ['Alt'] }); }
  await page.waitForTimeout(150);
  const r = await page.evaluate(() => { const S = window.__c2r.sketch, q = {}; for (const l of S.quantities()) q[l.key] = Math.round(l.qty); const st = S.stats(); return { units: st.units, homes: st.homes, gfa: Math.round(st.gfa), each: [q['community.each'], q['mail.each'], q['dumpster.each'], q['home.unit']] }; });
  log(JSON.stringify(r)); // floor area: 3 × 14 × 24 + 40 × 60
  if (r.units !== 3 || r.homes.D !== 3 || r.gfa !== 3 * 14 * 24 + 2400 || r.each.join() !== '1,1,1,3') fail('shared buildings / new type');
  await page.keyboard.press('v'); await page.mouse.click(cx + 60, cy); await page.waitForTimeout(150);
  if (!/Community building/.test(await page.$eval('.sk-card', e => e.innerText))) fail('card should name the building'); await shot('99-shared');
};
