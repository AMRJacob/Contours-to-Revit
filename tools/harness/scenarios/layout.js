// Layout: the side panel folds away with \ or its tab (the map takes the width) and comes back.
module.exports = async ({ page, shot, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  const w0 = (await page.locator('#map').boundingBox()).width;
  await page.keyboard.press('\\'); await page.waitForTimeout(300);
  const w1 = (await page.locator('#map').boundingBox()).width; log(`map ${w0} → ${w1}`); if (!(w1 > w0 + 300)) fail('fold');
  await shot('f1-folded');
  await page.click('#panel-fold'); await page.waitForTimeout(300);
  const w2 = (await page.locator('#map').boundingBox()).width; if (Math.abs(w2 - w0) > 1) fail('unfold');
};
