// Components and costs: right-click a lot, untick a component, enter two unit costs, export and re-import the CSV.
const fs = require('fs'); const path = require('path');
module.exports = async ({ page, shot, time, log, errors, out }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const nums = () => page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('h'); await page.keyboard.down('Alt'); await drag(cx - 170, cy - 60, cx - 40, cy - 60); await page.keyboard.up('Alt');
  await page.keyboard.press('k'); await drag(cx + 40, cy - 90, cx + 150, cy + 20); await page.keyboard.press('v');
  await page.waitForTimeout(300);
  await time('rclick-props', async () => { await page.mouse.click(cx + 95, cy - 35, { button: 'right' }); await page.waitForSelector('.skc-comp[open]', { timeout: 3000 }); });
  log('components: ' + await page.$$eval('.skc-comp .skc-c', rs => rs.map(r => `${r.querySelector('span').textContent} ${r.querySelector('[data-cq]').placeholder} ${r.querySelector('em').textContent}`).join(' | ')));
  await page.locator('.skc-comp input[data-comp="curb"]').uncheck();
  await shot('30-props');
  // A planting bed: 18 in of mix and 40 plants; the mix comes out in CY.
  await page.keyboard.press('Escape'); await page.keyboard.press('j'); await drag(cx - 150, cy + 60, cx - 90, cy + 100); await page.keyboard.press('v');
  await page.mouse.click(cx - 120, cy + 80, { button: 'right' }); await page.waitForSelector('.sk-card [data-k="mixIn"]');
  await page.fill('.sk-card [data-k="mixIn"]', '18'); await page.keyboard.press('Enter');
  await page.fill('.sk-card [data-k="plants"]', '40'); await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  // Each component row: label, the measured quantity (placeholder) or a typed one, unit.
  const bed = await page.$$eval('.skc-comp .skc-c', rs => rs.map(r => `${r.querySelector('span').textContent} ${r.querySelector('[data-cq]').value || r.querySelector('[data-cq]').placeholder} ${r.querySelector('em').textContent}`).join(' | ')).catch(() => '');
  log('bed: ' + bed);
  if (!/Planting mix [\d,.]+ CY/.test(bed) || !/Plants 40 EA/.test(bed)) fail('bed components missing mix CY or plants');
  await page.keyboard.press('Escape');
  await time('cost-open', async () => { await page.click('#opt-cost'); await page.waitForSelector('#cost-pop:not([hidden])'); });
  const keys = await page.$$eval('#cost-pop [data-ck]', is => is.map(i => i.dataset.ck));
  log('lines: ' + keys.join(' '));
  if (keys.includes('lot.curb')) fail('unticked curb still in take-off');
  await page.fill('#cost-pop [data-ck="lot.surface"]', '2.5'); await page.keyboard.press('Enter');
  await page.fill('#cost-pop [data-ck="home.unit"]', '85000'); await page.keyboard.press('Enter');
  await page.fill('#cost-cont', '10'); await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await shot('31-costs');
  const n = await nums(); log('strip: ' + n);
  if (!/COST \$/.test(n)) fail('no cost in the strip');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-cost="export"]')]);
  const f = path.join(out, 'budget.csv'); await dl.saveAs(f);
  const csv = fs.readFileSync(f, 'utf8'); log('csv lines: ' + csv.trim().split('\n').length + ' | ' + csv.split('\n').find(l => l.startsWith('total')));
  // Re-import with a changed cost.
  const csv2 = csv.replace(/^(lot\.base,[^,]*,[^,]*,[^,]*,)/m, '$1' + '1.25');
  fs.writeFileSync(path.join(out, 'budget2.csv'), csv2);
  const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-cost="import"]')]);
  await fc.setFiles(path.join(out, 'budget2.csv'));
  await page.waitForTimeout(400);
  const v = await page.$eval('#cost-pop [data-ck="lot.base"]', i => i.value).catch(() => '');
  log('lot.base after import: ' + v);
  if (v !== '1.25') fail('import did not set lot.base');
  // Landscape types: a dog park from the Planting tool's chip, then retype a playground → patio in its card.
  await page.click('#opt-cost'); await page.keyboard.press('Escape');
  await page.keyboard.press('j'); await page.click('[data-ls="dog"]');
  await drag(cx + 40, cy + 60, cx + 140, cy + 140);
  await page.click('[data-ls="play"]'); await drag(cx - 60, cy + 150, cx + 10, cy + 200);
  await page.keyboard.press('v'); await page.waitForTimeout(150);
  await page.mouse.click(cx - 25, cy + 175); await page.waitForSelector('.sk-card [data-k="ls"]', { timeout: 3000 });
  await page.selectOption('.sk-card [data-k="ls"]', 'pavers'); await page.waitForTimeout(150);
  const q = await page.evaluate(() => window.__c2r.sketch.quantities().filter(r => /^(dogpark|pavers|play)\./.test(r.key)).map(r => r.key).join(' '));
  log('landscape take-off: ' + q);
  if (!/dogpark\.fence/.test(q) || !/pavers\.pavers/.test(q) || /play\./.test(q)) fail('landscape types take-off: ' + q);
  await page.keyboard.press('Escape');
  await shot('46-landscape');
};
