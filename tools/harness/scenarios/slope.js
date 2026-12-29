// Slope layer (Layers ▸ Ground & aerial ▸ Slope): shades the ground by slope class; follows the proposed grade (a pad) and
// goes when switched off. Checks the colours drawn against the class of the ground under them.
module.exports = async ({ page, shot, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const px = () => page.evaluate(() => { const c = document.querySelector('.slope-canvas'); if (!c || !c.width) return { n: 0 }; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0, cls = {}; for (let i = 3; i < d.length; i += 4 * 7) if (d[i] > 0) { n++; const k = `${d[i - 3]},${d[i - 2]},${d[i - 1]}`; cls[k] = (cls[k] || 0) + 1; } return { n, k: Object.keys(cls).length }; });
  let r = await px(); log('off: ' + JSON.stringify(r)); if (r.n) fail('nothing drawn while off');
  await page.locator('.layers-panel .lp-group[data-group="ground"] .lp-caret').click();
  const t0 = Date.now();
  await page.locator('.layers-panel .lp-row[data-key="slope"] input').check(); await page.waitForTimeout(200);
  const ms = Date.now() - t0;
  r = await px(); log(`on: ${ms} ms, ${JSON.stringify(r)}`); if (!(r.n > 1000) || r.k < 2) fail('slope classes drawn');
  // The class under the centre of the site matches the ground's slope there.
  const chk = await page.evaluate(() => { const s = window.__c2r.state.result, g = s.grid, i = Math.floor(g.nx / 2), j = Math.floor(g.ny / 2), z = g.z, k = 1 / (s.toOut || 1);
    const sl = Math.hypot((z[j * g.nx + i + 1] - z[j * g.nx + i - 1]) / (2 * g.s) * k, (z[(j + 1) * g.nx + i] - z[(j - 1) * g.nx + i]) / (2 * g.s) * k);
    const q = window.__c2r.toScreen([g.x0 + i * g.s, g.y0 + j * g.s]), c = document.querySelector('.slope-canvas'), dpr = window.devicePixelRatio || 1, d = c.getContext('2d').getImageData(Math.round(q[0] * dpr), Math.round(q[1] * dpr), 1, 1).data;
    return { sl: +(sl * 100).toFixed(2), rgb: [d[0], d[1], d[2], d[3]] }; });
  log('centre: ' + JSON.stringify(chk));
  const want = [[61, 155, 87], [156, 197, 90], [230, 211, 76], [232, 137, 58], [214, 64, 47], [140, 30, 60]][[2, 5, 100 / 12, 15, 25].filter(b => chk.sl >= b).length];
  if (chk.rgb[3] === 0 || want.some((v, i) => Math.abs(v - chk.rgb[i]) > 3)) fail(`centre colour ${chk.rgb} is not its class ${want} (${chk.sl} %)`);
  // Legend: each class's share of the site (hover text), adding up to 100 %; the centre's class has a share.
  const sh = await page.$$eval('.slope-legend span', L => L.map(e => [Number(e.dataset.share), e.dataset.tipText]));
  log('class shares: ' + sh.map(x => x[1]).join(' | ')); const tot = sh.reduce((t, x) => t + x[0], 0);
  if (sh.length !== 6 || Math.abs(tot - 1) > 0.002) fail(`six class shares adding to 100 % (${tot})`);
  if (await page.$eval('.slope-legend', e => e.hidden)) fail('legend shows with the layer');
  await shot('sl1-existing');
  // Site design: a level pad → the slope layer redraws from the proposed grade, the pad's centre flat.
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  await page.click('.mode[data-mode="design"]'); await page.waitForTimeout(300);
  await page.locator('[data-tool="pad"]:visible').first().click();
  await page.mouse.move(cx - 60, cy - 50); await page.mouse.down(); await page.mouse.move(cx + 60, cy + 50, { steps: 6 }); await page.mouse.up(); await page.keyboard.press('Enter');
  await page.waitForTimeout(700);
  const pad = await page.evaluate(() => { const c = document.querySelector('.slope-canvas'), dpr = window.devicePixelRatio || 1, b = document.querySelector('#map').getBoundingClientRect();
    const d = c.getContext('2d').getImageData(Math.round(b.width / 2 * dpr), Math.round(b.height / 2 * dpr), 1, 1).data; return [d[0], d[1], d[2], d[3]]; });
  log('pad centre pixel: ' + JSON.stringify(pad));
  // flat class is green: green channel the strongest
  if (!(pad[3] > 0 && pad[1] >= pad[0] && pad[1] >= pad[2])) fail('the pad reads as the flat (green) class');
  await shot('sl2-design');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1800); await shot('sl3-3d');
  const t3 = await page.evaluate(() => !!window.__c2r.v3Tex?.());
  await page.click('.tab[data-view="map"]'); await page.waitForTimeout(300);
  // Off again.
  await page.locator('.layers-panel .lp-row[data-key="slope"] input').uncheck(); await page.waitForTimeout(200);
  r = await px(); if (r.n) fail('cleared when switched off');
  if (!(await page.$eval('.slope-legend', e => e.hidden))) fail('legend hidden with the layer off');
};
