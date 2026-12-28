// Folded toolbar: | (or the tab on the bar's edge) folds the grouped map toolbar to icons only, in Sketch and Site design;
// tools still pick by click and key; it unfolds the same way and is remembered after a reload.
module.exports = async ({ page, shot, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const bar = sel => page.$eval(sel, e => { const r = e.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height) }; });
  await page.click('.mode[data-mode="sketch"]'); await page.waitForTimeout(300);
  const SB = '.sketch-bar.m-bar:not(.dz-bar)';
  const w0 = await bar(SB); log('sketch bar open: ' + JSON.stringify(w0));
  await page.keyboard.press('|'); await page.waitForTimeout(200);
  const w1 = await bar(SB); log('sketch bar folded: ' + JSON.stringify(w1));
  if (!(w1.w <= w0.w - 30 && w1.w <= 80)) fail('folded bar should be much narrower');
  await shot('fo1-folded');
  await page.click(`${SB} [data-tool="drive"]`);
  const on = await page.$eval(`${SB} [data-tool="drive"]`, e => e.classList.contains('on')); if (!on) fail('Road picks from the folded bar');
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.waitForTimeout(100);
  if (!await page.$eval(`${SB} [data-tool="home"]`, e => e.classList.contains('on'))) fail('H picks Home with the bar folded');
  await page.keyboard.press('Escape');
  await page.click('.mode[data-mode="design"]'); await page.waitForTimeout(400);
  const d1 = await bar('.dz-bar'); log('design bar folded: ' + JSON.stringify(d1)); if (!(d1.w <= w0.w - 30 && d1.w <= 80)) fail('Site design bar folded too');
  await page.click('.dz-bar .mt-fold'); await page.waitForTimeout(200);
  const d2 = await bar('.dz-bar'); log('design bar unfolded: ' + JSON.stringify(d2)); if (!(d2.w > d1.w + 30)) fail('the tab unfolds');
  await page.keyboard.press('|'); await page.waitForTimeout(100);
  await page.reload(); await page.waitForTimeout(2500);
  const kept = await page.evaluate(() => document.body.classList.contains('mt-compact')); log('kept after reload: ' + kept); if (!kept) fail('remembered after a reload');
  await page.evaluate(() => { try { localStorage.removeItem('c2r-mt-compact'); } catch {} });
};
