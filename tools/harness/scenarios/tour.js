// Owner-meeting tour: visit each mode, draw a block and a parking lot in Sketch, a pad in Site design.
module.exports = async ({ page, shot, time, log }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); };
  await time('mode-sketch', async () => { await page.click('.mode[data-mode="sketch"]'); await page.waitForSelector('#sk-body:not([hidden])'); });
  await shot('02-sketch');
  const tools = await page.$$eval('.sk-tool[data-tool]', bs => bs.map(b => b.dataset.tool + ':' + (b.querySelector('kbd')?.textContent || '')));
  log('sketch tools: ' + tools.join(' '));
  await time('sketch-block', async () => { await page.click('.sk-tool[data-tool="mass"]'); await drag(cx - 150, cy - 120, cx - 60, cy - 60); await page.waitForTimeout(150); });
  await time('sketch-lot', async () => { await page.click('.sk-tool[data-tool="lot"]'); await drag(cx + 20, cy - 120, cx + 200, cy + 20); await page.waitForTimeout(150); });
  await shot('03-sketch-drawn');
  await time('mode-design', async () => { await page.click('.mode[data-mode="design"]'); await page.waitForSelector('#dz-body:not([hidden])'); });
  await time('design-pad', async () => { await page.locator('[data-tool="pad"]:visible').first().click(); await drag(cx - 150, cy + 60, cx - 60, cy + 140); await page.waitForTimeout(300); await page.keyboard.press('Enter'); await page.waitForTimeout(300); });
  await shot('04-design');
  await time('view-3d', async () => { await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); });
  await shot('05-3d');
  await page.click('.tab[data-view="map"]');
  await time('walk', async () => { await page.click('.tab[data-view="walk"]'); await page.waitForTimeout(1200); });
  await shot('06-walk');
  await page.click('.tab[data-view="map"]');
  await time('diagram-image', async () => {
    await page.click('.mode[data-mode="diagram"]');
    await page.click('#img-toggle');
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('#img-menu [data-img="view"]')]);
    log('diagram image: ' + dl.suggestedFilename());
  });
  await shot('07-diagram');
  // The one Image menu from Sketch (plan and 3D) and the print sheet.
  await page.click('.mode[data-mode="sketch"]');
  for (const [k, view] of [['view', 'map'], ['view', '3d'], ['sheet', 'map']]) {
    await page.click(`.tab[data-view="${view}"]`); await page.waitForTimeout(view === '3d' ? 1200 : 200);
    await page.click('#img-toggle');
    const [d2] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click(`#img-menu [data-img="${k}"]`)]);
    log(`image ${k} in ${view}: ${d2.suggestedFilename()}`);
  }
  await page.click('.tab[data-view="map"]');
};
