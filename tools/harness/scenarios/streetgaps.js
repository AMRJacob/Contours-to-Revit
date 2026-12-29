// Gaps in a row of street trees: the Tree tool clicks a street tree out (and its dashed ring back in), the road card's
// "views" box leaves out the trees inside a view fan, "n gaps ×" plants them back; take-off, undo, project round-trip.
module.exports = async ({ page, shot, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-300, 0), p(300, 0)], walkL: 5, walkR: 5, stree: { oc: 40 } }];
    S.setPlan(JSON.stringify(m));
    const q = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 18.5, { animate: false });
    window.__c2r.map.panBy([q[0] - window.__c2r.map.getSize().x / 2, q[1] - window.__c2r.map.getSize().y / 2], { animate: false });
  });
  await page.waitForTimeout(400);
  const n = () => page.evaluate(() => ({ t: window.__c2r.sketch.trees3d().length, q: window.__c2r.sketch.quantities().find(q => q.key === 'drive.trees')?.qty || 0 }));
  let r = await n(); log('row: ' + JSON.stringify(r)); if (r.t !== 30) fail('15 a side at 40 ft o.c. (' + r.t + ')');
  const mb = await page.locator('#map').boundingBox();
  // Tree tool: click a street tree (x = 20, left side at y = +20.5) → gap.
  const at = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2; const t = S.trees3d().sort((a, c) => Math.hypot(a.x - X - 20 * f, a.y - Y) - Math.hypot(c.x - X - 20 * f, c.y - Y))[0]; return window.__c2r.toScreen([t.x, t.y]); });
  await page.keyboard.press('t'); await page.waitForTimeout(100);
  const t0 = Date.now();
  await page.mouse.click(mb.x + at[0], mb.y + at[1]); await page.waitForTimeout(150);
  const ms = Date.now() - t0;
  r = await n(); const planted = await page.evaluate(() => window.__c2r.sketch.model.trees.length);
  log(`gap: 1 click, ${ms} ms → ${JSON.stringify(r)}, planted trees ${planted}`);
  if (r.t !== 29 || r.q !== 29) fail('one click leaves a gap (take-off too)');
  if (planted !== 0) fail('the click did not also plant a tree');
  await shot('sg1-gap');
  // Click the ring → back.
  await page.mouse.click(mb.x + at[0], mb.y + at[1]); await page.waitForTimeout(150);
  r = await n(); log('ring clicked: ' + r.t); if (r.t !== 30) fail('the ring brings the tree back');
  // Gap again, then undo → 30, redo → 29.
  await page.mouse.click(mb.x + at[0], mb.y + at[1]); await page.waitForTimeout(120);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(120); const u = (await n()).t;
  await page.keyboard.press('Control+y'); await page.waitForTimeout(120); const rd = (await n()).t;
  log(`undo / redo: ${u} / ${rd}`); if (u !== 30 || rd !== 29) fail('undo / redo a gap');
  // A view fan across the road from the south: "views" leaves out the trees inside it.
  await page.keyboard.press('v'); await page.waitForTimeout(100);
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.views = [{ id: 'v1', pts: [p(-150, -120), p(-150, 200)], fov: 30 }]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' }); });
  await page.waitForSelector('.sk-card [data-k="stVw"]');
  const open0 = await page.evaluate(() => window.__c2r.sketch.viewStats()[0].open);
  const b0 = (await n()).t;
  await page.check('.sk-card [data-k="stVw"]'); await page.waitForTimeout(200);
  const b1 = (await n()).t, open1 = await page.evaluate(() => window.__c2r.sketch.viewStats()[0].open);
  // Trees left out: every tree whose crown (25 ft ⌀) reaches the 30° wedge from (−150, −120) out to 320 ft.
  const want = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2; let k = 0;
    for (const sd of [1, -1]) for (let x = -280; x <= 280; x += 40) { const dx = x + 150, dy = sd * 20.5 + 120, s = Math.hypot(dx, dy), th = Math.abs(Math.atan2(dx, dy)), half = 15 * Math.PI / 180; if (s <= 332.5 && (th <= half || s * Math.sin(th - half) < 12.5)) k++; } return k; });
  log(`views box: ${b0} → ${b1} trees (want −${want}), view open ${(open0 * 100).toFixed(0)}% → ${(open1 * 100).toFixed(0)}%`);
  if (b0 - b1 !== want || want < 2) fail('trees inside the view fan left out');
  if (!(open1 >= open0)) fail('the view opens up');
  await page.keyboard.press('t'); await page.waitForTimeout(150); await shot('sg2-views'); await page.keyboard.press('v');
  // Gaps button plants the clicked gap back.
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForTimeout(150);
  const gb = await page.locator('.sk-card [data-k="stFill"]').count(); log('gaps button: ' + gb);
  if (gb !== 1) fail('the card shows the gaps button');
  else { await page.click('.sk-card [data-k="stFill"]'); await page.waitForTimeout(150); const g = await page.evaluate(() => window.__c2r.sketch.model.drives[0].stree.skip); if (g) fail('gaps planted back'); }
  // Woodland edge across the fan: its "views" box leaves out the trees inside it; the take-off counts the trees left.
  const wv = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.plants = [{ id: 'w1', ls: 'wood', plants: 40, pts: [p(-260, 60), p(-40, 60), p(-40, 160), p(-260, 160)] }]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'plant', id: 'w1' });
    const q = () => S.quantities().find(x => x.key === 'woodland.trees')?.qty; return { n0: S.trees3d().length, q0: q() }; });
  await page.waitForSelector('.sk-card [data-k="wVw"]'); await page.check('.sk-card [data-k="wVw"]'); await page.waitForTimeout(200);
  const wv1 = await page.evaluate(() => { const S = window.__c2r.sketch; return { n1: S.trees3d().length, q1: S.quantities().find(x => x.key === 'woodland.trees')?.qty, planted: S.plantedCount() }; });
  log('woodland views box: ' + JSON.stringify({ ...wv, ...wv1 }));
  if (!(wv1.n1 < wv.n0) || wv.q0 !== 40 || wv1.q1 !== 40 - (wv.n0 - wv1.n1)) fail('woodland trees inside the fan left out, take-off counts the rest');
  // Project round-trip keeps the settings.
  const plan = await page.evaluate(() => { const S = window.__c2r.sketch, d = S.model.drives[0]; d.stree.skip = ['L3']; const j = S.getPlan(); S.setPlan(j); return JSON.parse(S.getPlan()).drives[0].stree; });
  log('round-trip: ' + JSON.stringify(plan)); if (!plan.vw || plan.skip?.[0] !== 'L3') fail('saved with the plan');
};
