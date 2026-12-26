// One timeline: a phase-2 home row and a planted tree with growth figures; the strip's Year (click) sets the year shown: what
// phase 2 hasn't built is veiled and not counted as built, the tree takes its size for that year, "now" puts everything back.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const cell = k => page.$eval(`#ms-nums [data-k="${k}"]`, e => ({ t: e.innerText.replace(/\s+/g, ' '), tip: e.getAttribute('title') || e.dataset.tipText || '' })).catch(() => null);
  await page.click('.mode[data-mode="sketch"]');
  // Four homes: two in phase 1, two in phase 2.
  await page.keyboard.press('h'); for (const dx of [0, 60, 120, 180]) { await page.mouse.move(cx + dx, cy - 150); await page.mouse.click(cx + dx, cy - 150); } await page.keyboard.press('Escape');
  log('homes placed: ' + await page.evaluate(() => { const M = window.__c2r.sketch.model; M.masses.slice(2).forEach(m => { m.ph = 2; }); window.__c2r.sketch.select(null); return M.masses.length + ' ' + window.__c2r.sketch.phases(); }));
  // A tree: 30 ft crown, planted at 6 ft, 1.5 ft / yr.
  await page.keyboard.press('t'); await page.mouse.click(cx - 40, cy + 60); await page.keyboard.press('v'); await page.mouse.click(cx - 40, cy + 60);
  await page.waitForSelector('.sk-card [data-k="d0"]'); await page.fill('.sk-card [data-k="d"]', '30'); await page.keyboard.press('Enter');
  await page.fill('.sk-card [data-k="d0"]', '6'); await page.keyboard.press('Enter'); await page.fill('.sk-card [data-k="tg"]', '1.5'); await page.keyboard.press('Enter'); await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const c0 = await cell('year'); log('year cell: ' + JSON.stringify(c0)); if (!/YEAR now/.test(c0?.t || '')) fail('Year on the strip (now)');
  const phOk = await page.evaluate(() => window.__c2r.sketch.phases().join(',')); log('phases ' + phOk);
  await page.click('#ms-nums [data-k="year"]'); await page.waitForSelector('#q-pop [data-phy="2"]');
  await page.fill('#q-pop [data-phy="2"]', '8'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  await page.fill('#q-pop [data-yr="n"]', '5'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const c1 = await cell('year'); log('year 5: ' + JSON.stringify(c1)); if (!/\+5/.test(c1?.t || '') || !/2 of 4/.test(c1?.tip || '')) fail('year 5: 2 of 4 homes built');
  const tr = await page.evaluate(() => { const S = window.__c2r.sketch, t = S.trees3d()[0]; return t ? t.r / S._perFt() * 2 : null; }); log('tree crown at year 5: ' + tr); if (Math.abs(tr - 13.5) > 0.01) fail('tree 6 + 1.5 × 5 = 13.5 ft at year 5');
  await shot('tl1-year5');
  await page.fill('#q-pop [data-yr="n"]', '20'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const c2 = await cell('year'), tr2 = await page.evaluate(() => window.__c2r.sketch.trees3d()[0].r / window.__c2r.sketch._perFt() * 2);
  log('year 20: ' + JSON.stringify(c2) + ' tree ' + tr2); if (!/4 of 4/.test(c2?.tip || '') || Math.abs(tr2 - 30) > 0.01) fail('year 20: all built, tree at its mature 30 ft');
  await shot('tl2-year20');
  await page.click('#q-pop [data-yr="now"]'); await page.waitForTimeout(150);
  if (!/now/.test((await cell('year'))?.t || '')) fail('now');
  // The phase year is undoable; the plan file carries it.
  const pl = await page.evaluate(() => JSON.parse(window.__c2r.sketch.getPlan()).tl); log('plan tl: ' + JSON.stringify(pl)); if (pl?.ph?.[2] !== 8) fail('phase year saved with the plan');
};
