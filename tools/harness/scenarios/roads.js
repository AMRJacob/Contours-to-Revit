// Roads: an L-shaped road by typed lengths (300 ft east, 200 ft north), bends rounded at R = 100 ft.
// Centerline length must drop by 2R − πR/2 (42.92 ft) → 457.08 ft; blank R puts the corner back.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const type = async t => { for (const ch of t) await page.keyboard.press(ch); };
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('d');
  await page.mouse.click(cx - 150, cy + 120, { modifiers: ['Alt'] });
  await type('300,0'); await page.keyboard.press('Enter');
  await type('200,90'); await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  await page.keyboard.press('v');
  const len = () => page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives.at(-1); let L = 0; for (let i = 1; i < d.pts.length; i++) L += Math.hypot(d.pts[i][0] - d.pts[i - 1][0], d.pts[i][1] - d.pts[i - 1][1]); return L / window.__c2r.sketch._perFt(); });
  const L0 = await len(); log('sharp: ' + L0.toFixed(2) + ' ft');
  if (Math.abs(L0 - 500) > 0.05) fail('typed road should be 500 ft: ' + L0);
  const sel = await page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives.at(-1); return d.id; });
  // Select it: click on its first leg.
  const p = await page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives.at(-1); return d.pts[0]; });
  await page.mouse.click(cx - 100, cy + 120); await page.waitForSelector('.sk-card [data-k="bendR"]', { timeout: 3000 });
  await time('bend-R', async () => { await page.fill('.sk-card [data-k="bendR"]', '100'); await page.keyboard.press('Enter'); await page.waitForTimeout(100); });
  const L1 = await len(); log('R 100: ' + L1.toFixed(2) + ' ft');
  const want = 500 - (200 - Math.PI * 50);
  if (Math.abs(L1 - want) > 0.3) fail(`rounded road should be ${want.toFixed(2)} ft (polyline of 5° chords), got ${L1.toFixed(2)}`);
  await page.fill('.sk-card input[data-k="walkL"]', '5'); await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(([x, y]) => { const m = window.__c2r.map; m.setZoomAround(m.containerPointToLatLng([x, y]), 19, { animate: false }); }, [cx - 40 - box.x, cy + 90 - box.y]);
  await page.waitForTimeout(600);
  await shot('41-road-bend');
  await page.evaluate(([x, y]) => { const m = window.__c2r.map; m.setZoomAround(m.containerPointToLatLng([x, y]), 17, { animate: false }); }, [cx - 40 - box.x, cy + 90 - box.y]);
  await page.waitForTimeout(400);
  await page.mouse.click(cx - 100, cy + 120); await page.waitForSelector('.sk-card [data-k="bendR"]', { timeout: 3000 });
  await page.fill('.sk-card [data-k="bendR"]', '150'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const L2 = await len(); log('R 150: ' + L2.toFixed(2) + ' ft');
  await page.fill('.sk-card [data-k="bendR"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const L3 = await len(); log('sharp again: ' + L3.toFixed(2) + ' ft');
  if (Math.abs(L3 - 500) > 0.05) fail('blank R should restore the corner');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  const L4 = await len(); if (Math.abs(L4 - L2) > 0.05) fail('undo should bring back R 150: ' + L4);
  await page.click('.sk-card .skc-more[data-more="drive"] summary');
  // One bend its own radius (50 ft) over the road's 150; then 400 ft, which can't fit: 200 ft is used and flagged.
  await page.fill('.sk-card [data-k="bendRi"][data-i="1"]', '50'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const L5 = await len(); log('bend 1 R 50: ' + L5.toFixed(2) + ' ft');
  if (Math.abs(L5 - (500 - (100 - Math.PI * 25))) > 0.3) fail('per-bend radius not applied: ' + L5);
  await page.fill('.sk-card [data-k="bendRi"][data-i="1"]', '400'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  const short = await page.$eval('.sk-card .skc-bends label', e => e.className + ' ' + e.textContent).catch(() => '');
  log('bend 1 R 400: ' + short); await page.click('.sk-card .skc-comp summary').catch(() => {}); await page.waitForTimeout(100); await shot('41b-bends');
  if (!/skc-short/.test(short) || !/200/.test(short)) fail('a radius that does not fit should show the one used (200)');
  await page.fill('.sk-card [data-k="bendRi"][data-i="1"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  if (Math.abs((await len()) - L2) > 0.05) fail('blank bend radius should go back to the road radius');
  // A component quantity typed over the measured one, then cleared.
  if (!(await page.$('.sk-card .skc-comp[open]'))) await page.click('.sk-card .skc-comp summary');
  const auto = await page.evaluate(() => window.__c2r.sketch.quantities().find(r => r.key === 'drive.surface')?.qty);
  await page.fill('.sk-card [data-cq="surface"]', '12000'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const typed = await page.evaluate(() => window.__c2r.sketch.quantities().find(r => r.key === 'drive.surface')?.qty);
  await page.fill('.sk-card [data-cq="surface"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  const back = await page.evaluate(() => window.__c2r.sketch.quantities().find(r => r.key === 'drive.surface')?.qty);
  log(`surface qty: measured ${Math.round(auto)} → typed ${typed} → cleared ${Math.round(back)}`);
  if (typed !== 12000 || Math.abs(back - auto) > 0.01) fail('typed component quantity');
  // Homes along the rounded road (R 150): spaced along the curve too; driveway length from curb to front wall.
  await page.keyboard.press('h'); await page.keyboard.press('1'); await page.keyboard.press('v');
  await page.mouse.click(cx - 100, cy + 120); await page.waitForSelector('.sk-card [data-k="setback"]');
  await page.fill('.sk-card [data-k="setback"]', '12'); await page.keyboard.press('Enter');
  await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(300);
  const hs = await page.evaluate(() => window.__c2r.sketch._sk.model.masses.filter(m => m.home).map(m => m.drv));
  log(`homes along rounded road: ${hs.length}, driveways ${[...new Set(hs)].join(' / ')} ft`);
  if (hs.length < 20) fail('too few homes along the rounded road: ' + hs.length);
  if (!hs.includes(17.5) || !hs.includes(12.5)) fail('driveway lengths should be 17.5 (5 ft walk + 0.5 + 12) and 12.5 ft: ' + [...new Set(hs)]);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(([x, y]) => { const m = window.__c2r.map; m.setZoomAround(m.containerPointToLatLng([x, y]), 18, { animate: false }); }, [cx - 40 - box.x, cy + 90 - box.y]);
  await page.waitForTimeout(600);
  await shot('42-homes-on-curve');
  // Impervious % and a Rational Method peak flow from typed C and i: Q = (Ci·f + Cp·(1−f))·i·A.
  const st0 = await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  log('strip: ' + st0);
  if (!/IMPERVIOUS \d+%/i.test(st0)) fail('no impervious % on the strip');
  await page.click('#ms-nums [data-k="imp"]');
  for (const [k, v] of [['ci', '0.9'], ['cp', '0.3'], ['i', '6']]) { await page.fill(`#q-pop [data-q="${k}"]`, v); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(200);
  const chk = await page.evaluate(() => { const m = window.__c2r.planMetrics(); const f = m.impPct / 100; return { q: m.qPeak, want: (0.9 * f + 0.3 * (1 - f)) * 6 * m.acres, imp: m.impPct, ac: m.acres }; });
  log('runoff: ' + JSON.stringify(chk));
  if (!(Math.abs(chk.q - chk.want) < 1e-6) || !(chk.q > 0)) fail('peak Q mismatch');
  if (!/PEAK Q [\d.]+ cfs/i.test(await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' ')))) fail('no Peak Q on the strip');
  await shot('45-runoff');
};
