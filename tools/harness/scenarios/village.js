// The running owner-meeting scenario: a micro-home village on the Hot Springs test site.
// Two lanes of homes (types A and B), a parking lot, then Option B swaps a row to type C.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const nums = () => page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="sketch"]');
  let clicks = 1;
  await time('place-20-homes', async () => {
    await page.keyboard.press('h'); clicks++;
    await page.keyboard.press('1');
    // Row 1: ten type A homes by clicking one at a time. Row 2: type B by one drag along the lane.
    for (let i = 0; i < 10; i++) { await page.mouse.click(cx - 170 + i * 16, cy - 60, { modifiers: ['Alt'] }); clicks++; }
    await page.keyboard.press('2');
    await page.keyboard.down('Alt'); await drag(cx - 170, cy + 10, cx - 170 + 9 * 9.6, cy + 10); await page.keyboard.up('Alt'); clicks++;
  });
  await page.waitForTimeout(400);
  let n = await nums(); log('A: ' + n + ` (${clicks} clicks)`);
  if (!/HOMES 20/i.test(n)) fail('expected 20 homes, strip says ' + n);
  // Entry road: a drive aisle drawn through the village, then curbs and a 5 ft walk on one side in its card.
  await time('road', async () => {
    await page.keyboard.press('d');
    await page.mouse.click(cx - 200, cy - 25); await page.mouse.dblclick(cx + 40, cy - 25);
    await page.keyboard.press('v'); await page.mouse.click(cx - 80, cy - 25);
    await page.waitForSelector('.sk-card select[data-k="curbL"]', { timeout: 3000 });
    await page.fill('.sk-card input[data-k="walkL"]', '5'); await page.keyboard.press('Enter');
    await page.selectOption('.sk-card select[data-k="curbR"]', 'roll');
    await page.fill('.sk-card input[data-k="culR"]', '45'); await page.keyboard.press('Enter');
  });
  await page.waitForTimeout(300);
  // Homes along the road: type C, setback 10 ft, both sides — the existing rows block some spots.
  const before = await nums();
  await page.keyboard.press('h'); await page.keyboard.press('3'); await page.keyboard.press('v');
  await page.mouse.click(cx - 80, cy - 25); await page.waitForSelector('.sk-card [data-k="setback"]');
  await page.fill('.sk-card [data-k="setback"]', '10'); await page.keyboard.press('Enter');
  await time('homes-along', async () => { await page.click('.sk-card [data-k="along"][data-side="LR"]'); });
  await page.waitForTimeout(300);
  const after = await nums(); log('homes along: ' + before.match(/HOMES \d+/)[0] + ' → ' + after.match(/HOMES \d+/)[0]);
  await shot('19b-along');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  if ((await nums()).match(/HOMES \d+/)[0] !== before.match(/HOMES \d+/)[0]) fail('undo should remove the homes along the road in one step');
  await page.mouse.click(cx - 80, cy - 25, { button: 'right' });
  await page.waitForTimeout(200);
  log('road components: ' + await page.$eval('.skc-comp', e => e.innerText.replace(/\s+/g, ' ')).catch(() => 'none'));
  await shot('19-road');
  await page.keyboard.press('Escape');
  // Type A homes need 1 space each, type B keeps the residential ratio (1.5 per unit as shipped): 10 + 15 = 25.
  await page.keyboard.press('h'); await page.keyboard.press('1');
  await page.click('[data-act="homeMore"]'); await page.fill('[data-fly="homePark"]', '1'); await page.keyboard.press('Enter');
  // Separation 15 ft: the type B row (30 ft on centre, 20 ft wide → 10 ft apart) goes red.
  await page.fill('[data-fly="homeSep"]', '15'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const sp = await nums(); log('separation: ' + sp);
  if (!/SPACING 10 close/i.test(sp)) fail('10 type B homes should be too close at 15 ft: ' + sp);
  await shot('18-separation');
  await page.fill('[data-fly="homeSep"]', ''); await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const pk = await nums(); log('parking by type: ' + pk);
  if (!/PARKING 0 \/ 25/.test(pk)) fail('type A at 1 space + type B by ratio should need 25: ' + pk);
  await time('lot', async () => { await page.keyboard.press('k'); await drag(cx + 60, cy - 90, cx + 170, cy + 40); await page.keyboard.press('Escape'); });
  await page.waitForTimeout(300);
  await shot('20-village-A');
  log('A+lot: ' + await nums());
  // Option B: copy, then replace the second row with type C homes (select each and delete is slow — start the row again).
  await time('option-B', async () => { await page.click('#opt-add'); });
  await time('B-row-C', async () => {
    await page.keyboard.press('h'); await page.keyboard.press('3');
    await page.keyboard.down('Alt'); await drag(cx - 170, cy + 80, cx - 170 + 7 * 10.8, cy + 80 + 30); await page.keyboard.up('Alt');
    await page.keyboard.press('Escape');
  });
  await page.waitForTimeout(300);
  const bN = await nums(); log('B: ' + bN);
  const fa = t => Number((t.match(/FLOOR AREA ([\d,]+)/i) || [0, '0'])[1].replace(/,/g, ''));
  // Swap every type A home in B to type B: select one, tick "all", click B.
  await time('swap-type', async () => {
    await page.keyboard.press('v'); await page.mouse.click(cx - 170, cy - 60);
    await page.waitForSelector('.sk-card .skc-home', { timeout: 3000 });
    await page.check('.sk-card [data-k="hall"]'); await page.click('.sk-card [data-k="htype"][data-ht="B"]');
  });
  await page.waitForTimeout(300);
  const sw = await nums(); log('B swapped: ' + sw);
  if (fa(sw) - fa(bN) !== 10 * (560 - 384)) fail(`swapping 10 A homes to B should add 1,760 sf: ${fa(bN)} → ${fa(sw)}`);
  await page.keyboard.press('Escape');
  await page.click('#opt-cmp'); await page.waitForTimeout(100);
  log('compare: ' + await page.$eval('#opt-cmp-pop', e => e.innerText.replace(/\s+/g, ' ')));
  await shot('21-village-compare');
  await page.click('#opt-cmp');
  // Option C, the owner's "what if": a detention pond in the corner and one more row — straight from the one
  // toolbar (O switches to grading, H back to homes). Before v0.88: tab, P, drag, tick pond, type, tab, H, drag.
  let acts = 0;
  await time('C-pond-row', async () => {
    await page.click('#opt-add'); acts++;
    await page.keyboard.press('o'); acts++;
    await drag(cx + 70, cy + 70, cx + 150, cy + 130); await page.keyboard.press('Enter'); acts++;
    await page.waitForSelector('.dz-pop [data-k="elev"]');
    const e0 = Number(await page.inputValue('.dz-pop [data-k="elev"]'));
    await page.fill('.dz-pop [data-k="elev"]', (e0 - 5).toFixed(2)); await page.keyboard.press('Enter'); acts++;
    await page.mouse.move(cx, cy - 200); await page.keyboard.press('h'); acts++;
    await page.keyboard.press('1'); await page.keyboard.down('Alt'); await drag(cx - 170, cy + 140, cx - 170 + 7 * 9, cy + 140); await page.keyboard.up('Alt'); acts++;
    await page.keyboard.press('Escape');
  });
  await page.waitForTimeout(400);
  const cN = await nums(); log(`C (${acts} actions): ` + cN);
  if (!/DETENTION/i.test(cN)) fail('option C should show detention storage: ' + cN);
  await shot('21b-option-C');
  // A second pond takes the first one's typed depth below ground (5 ft).
  await page.keyboard.press('o'); await drag(cx + 170, cy + 150, cx + 230, cy + 190); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const dep = await page.evaluate(() => { const { dz } = window.__c2r; const f = dz.design.features.at(-1); const P = f.out.outline; const c = [P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length]; return { pond: !!f.p.pond, d: dz.design.existingAt(c[0], c[1]) - f.p.elev }; });
  log('second pond: ' + JSON.stringify(dep));
  if (!dep.pond || Math.abs(dep.d - 5) > 0.3) fail('second pond should be ~5 ft below ground: ' + dep.d);
  await page.keyboard.press('h'); await page.keyboard.press('Escape');
  await time('3d', async () => { await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); });
  await shot('22-village-3d');
  await time('present', async () => { await page.keyboard.press('`'); await page.waitForTimeout(400); });
  await shot('23-present-3d');
  await page.click('.tab[data-view="map"]'); await page.waitForTimeout(400);
  await shot('24-present-plan');
  await page.keyboard.press('Escape');
};
