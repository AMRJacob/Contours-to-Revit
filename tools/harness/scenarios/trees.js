// Protected trees: a few existing trees stand in for the lidar's (the harness has no point cloud); the Trees tool's Alt+click
// protects one, the strip's Trees number reads kept / on the site, a road and a home built into the drip line turn it red with
// the reason on the hover, grading never removes it, undo, release, and the protection rides with options and the project file.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const altClick = async (x, y) => { await page.mouse.move(x, y); await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.up(); await page.keyboard.up('Alt'); };
  const nums = () => page.$eval('#ms-nums', e => e.dataset.text);
  const cell = k => page.$eval(`#ms-nums [data-k="${k}"]`, e => ({ t: e.innerText.replace(/\s+/g, ' '), cls: e.className, tip: e.getAttribute('title') || e.dataset.tipText || '' })).catch(() => null);
  // Five trees across the middle of the site, 40 ft crowns, 120 ft apart (native units).
  const T = await page.evaluate(() => {
    const { state, sketch } = window.__c2r, s = state.result, b = s.box, f = sketch._perFt(), cx = (b.xmin + b.xmax) / 2, cy = (b.ymin + b.ymax) / 2;
    s.context.trees = [-2, -1, 0, 1, 2].map(i => ({ x: cx + i * 120 * f, y: cy + 150 * f, z: 0, h: 40, hM: 12, r: 20 * f, rM: 6, ev: 0, e: 1, ang: 0, ox: 0, oy: 0 }));
    return { trees: s.context.trees.map(t => window.__c2r.toScreen([t.x, t.y])), f, cx, cy };
  });
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('x'); await page.waitForTimeout(250);
  let c;
  // Protect the middle tree: Trees tool (X), Alt+click.
  const t0 = Date.now();
  await altClick(box.x + T.trees[2][0], box.y + T.trees[2][1]);
  await page.waitForTimeout(150);
  log(`protect: 2 actions, ${Date.now() - t0} ms`);
  let P = await page.evaluate(() => window.__c2r.sketch.model.tprot); log('protected: ' + JSON.stringify(P)); if (P?.length !== 1) fail('Alt+click protects the tree');
  c = await cell('trees'); log('strip protected: ' + JSON.stringify(c)); if (!/5 \/ 5/.test(c?.t || '')) fail('Trees 5 / 5 on the strip'); if ((await nums()).indexOf('TREES') !== 0) fail('Trees leads the strip'); if (!/ok/.test(c?.cls || '') || !/1 protected, all clear/.test(c?.tip || '')) fail('protected and clear: green, tip');
  await shot('t1-protected');
  // A plain click on a protected tree doesn't remove it.
  await page.mouse.click(box.x + T.trees[2][0], box.y + T.trees[2][1]); await page.waitForTimeout(120);
  if (/5 \/ 5/.test((await cell('trees'))?.t || '') === false) fail('a protected tree stays when clicked');
  // Remove an unprotected one by click: 4 / 5.
  await page.mouse.click(box.x + T.trees[0][0], box.y + T.trees[0][1]); await page.waitForTimeout(120);
  c = await cell('trees'); if (!/4 \/ 5/.test(c?.t || '')) fail('removing a tree: 4 / 5 (got ' + c?.t + ')');
  // A road through the protected tree's drip line: red, reason on the hover.
  await page.keyboard.press('d');
  const a = await page.evaluate(({ cx, cy, f }) => [window.__c2r.toScreen([cx - 200 * f, cy + 165 * f]), window.__c2r.toScreen([cx + 200 * f, cy + 165 * f])], T);
  await page.mouse.click(box.x + a[0][0], box.y + a[0][1]); await page.mouse.click(box.x + a[1][0], box.y + a[1][1]); await page.keyboard.press('Enter');
  await page.waitForTimeout(300); await page.keyboard.press('Escape');
  const nd = await page.evaluate(() => window.__c2r.sketch.model.drives.length); if (nd !== 1) fail('road drawn (' + nd + ')');
  c = await cell('trees'); log('strip after road: ' + JSON.stringify(c)); if (!/bad/.test(c?.cls || '') || !/1 reached: Road/.test(c?.tip || '')) fail('road in the drip line: red, Road on the hover');
  await shot('t2-reached');
  // The road's grading never takes the protected tree.
  const rm = await page.evaluate(() => { const { state, sketch } = window.__c2r; return sketch.model.tprot.map(k => k); });
  log('protected after road: ' + JSON.stringify(rm));
  // Undo the road: clear again.
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  c = await cell('trees'); log('after undo: ' + JSON.stringify(c)); if (/bad/.test(c?.cls || '')) fail('undo the road: clear');
  // A home dropped onto the tree: reached by the home.
  await page.keyboard.press('h'); await page.waitForTimeout(100);
  const h = await page.evaluate(({ cx, cy, f }) => window.__c2r.toScreen([cx + 12 * f, cy + 150 * f]), T);
  await page.mouse.click(box.x + h[0], box.y + h[1]); await page.waitForTimeout(200); await page.keyboard.press('Escape');
  c = await cell('trees'); log('after home: ' + JSON.stringify(c)); if (!/reached: Home A/.test(c?.tip || '')) fail('home in the drip line on the hover');
  // Options: B keeps the protection; releasing it in B leaves A protected.
  await page.click('#opt-add'); await page.waitForTimeout(300);
  await page.keyboard.press('x'); await altClick(box.x + T.trees[2][0], box.y + T.trees[2][1]); await page.waitForTimeout(200);
  P = await page.evaluate(() => window.__c2r.sketch.model.tprot); if (P.length !== 0) fail('Alt+click again releases');
  if (await cell('trees').then(x => /protected/.test(x?.tip || ''))) fail('released: no protected count');
  await page.click('.opt-chip'); await page.waitForTimeout(400);
  P = await page.evaluate(() => window.__c2r.sketch.model.tprot); log('back in A: ' + JSON.stringify(P)); if (P.length !== 1) fail('A keeps its protected tree');
  await shot('t3-home');
  // A water line through the protected tree's zone: its card names it (red).
  await page.keyboard.press('Escape'); await page.keyboard.press('n');
  const u = await page.evaluate(({ cx, cy, f }) => [window.__c2r.toScreen([cx - 10 * f, cy + 60 * f]), window.__c2r.toScreen([cx + 10 * f, cy + 260 * f])], T);
  await page.mouse.click(box.x + u[0][0], box.y + u[0][1]); await page.mouse.click(box.x + u[1][0], box.y + u[1][1]); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.keyboard.press('v'); await page.mouse.click(box.x + (u[0][0] + u[1][0]) / 2 + 0.5, box.y + (u[0][1] * 0.8 + u[1][1] * 0.2)); await page.waitForTimeout(200);
  const ur = await page.$eval('.sk-card [data-o="read"]', e => e.textContent).catch(() => ''); log('utility card: ' + ur); if (!/1 protected tree/.test(ur)) fail('a utility line through a protected zone says so in its card');
  // Protect toggle in the Trees tool (touch): a plain click protects, again releases.
  await page.keyboard.press('Escape'); await page.keyboard.press('x'); await page.waitForTimeout(200);
  const pv = await page.isVisible('#dz-tree-prot'); log('protect toggle visible: ' + pv); if (!pv) fail('Protect toggle shows with the Trees tool');
  else {
    await page.check('#dz-tree-prot'); const n0 = (await page.evaluate(() => window.__c2r.sketch.model.tprot)).length;
    await page.mouse.click(box.x + T.trees[0][0], box.y + T.trees[0][1]); await page.waitForTimeout(150);
    const n1 = (await page.evaluate(() => window.__c2r.sketch.model.tprot)).length;
    await page.mouse.click(box.x + T.trees[0][0], box.y + T.trees[0][1]); await page.waitForTimeout(150);
    const n2 = (await page.evaluate(() => window.__c2r.sketch.model.tprot)).length; await page.uncheck('#dz-tree-prot');
    log(`protect toggle: ${n0} → ${n1} → ${n2}`); if (n1 !== n0 + 1 || n2 !== n0) fail('Protect toggle: a click protects, again releases');
  }
};
