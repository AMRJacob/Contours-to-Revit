// Grading that follows the sketch: a road held to 8 %, a lot to 3 %, building pads under homes; cut / fill, timings, undo.
module.exports = async ({ page, shot, time, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const nums = () => page.$eval('#ms-nums', e => e.dataset.text);
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-450, -150), p(250, 80)], walkL: 5, walkR: 5, culR: 45 }, { id: 'r2', w: 24, r: 20, pts: [p(-100, -330), p(-100, -35)] }];
    m.lots = [{ id: 'l1', pts: [p(-60, -200), p(120, -200), p(120, -320), p(-60, -320)], stall: 90, shift: 0, angle: null, setback: 0, endIslands: false, islandEvery: 0 }];
    S.setPlan(JSON.stringify(m));
  });
  const at = async (x, y) => { const q = await page.evaluate(([x, y]) => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box; return window.__c2r.toScreen([(b.xmin + b.xmax) / 2 + x * f, (b.ymin + b.ymax) / 2 + y * f]); }, [x, y]); return [box.x + q[0], box.y + q[1]]; };
  // Road 1: read its steepest, then hold it to 8 %.
  await page.mouse.click(...await at(-300, -100)); await page.waitForSelector('.sk-card [data-k="grMax"]');
  log('as it lies: ' + await page.$eval('.sk-card [data-o="read"]', e => e.textContent));
  await time('grade-road', async () => { await page.fill('.sk-card [data-k="grMax"]', '8'); await page.keyboard.press('Enter'); await page.waitForTimeout(250); });
  log('held to 8 %: ' + await page.$eval('.sk-card [data-o="read"]', e => e.textContent)); await shot('80-road-graded');
  const chk = id => page.evaluate(id => { const { dz, sketch: S } = window.__c2r, d = S._sk.model.drives.find(q => q.id === id), o = dz.design.autoOut.get(id), f = S._perFt(), a = d.pts[0], b = d.pts[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / (10 * f)); let mx = 0, side = 0, pv = null; for (let i = 0; i <= n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, y = a[1] + (b[1] - a[1]) * i / n, z = dz.design.proposedAt(x, y); if (pv != null) mx = Math.max(mx, Math.abs(z - pv) / (L / f / n)); pv = z; const nx = -(b[1] - a[1]) / L * 10 * f, ny = (b[0] - a[0]) / L * 10 * f; side = Math.max(side, Math.abs(dz.design.proposedAt(x + nx, y + ny) - z)); } return { steep: +(o.slope * 100).toFixed(2), surf: +(mx * 100).toFixed(2), side: +side.toFixed(2), z0: o.z0, z1: o.z1 }; }, id);
  let c = await chk('r1'); log('road 1: ' + JSON.stringify(c)); if (c.steep > 8.01 || c.surf > 8.8) fail('road 1 steeper than 8 %');
  if (c.side > 1.2) fail('road should be level across: ' + c.side);
  // Typed start elevation: 2 ft above what the profile gave; then one far out of reach shows the elevation used.
  { const z0 = await page.evaluate(() => window.__c2r.dz.design.autoOut.get('r1').z0); await page.fill('.sk-card [data-k="grEl0"]', (z0 + 2).toFixed(1)); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const o = await page.evaluate(() => { const q = window.__c2r.dz.design.autoOut.get('r1'); return { z0: q.z0, slope: q.slope }; }); log(`typed start EL ${(z0 + 2).toFixed(1)} (was ${z0.toFixed(2)}): ${JSON.stringify(o)}`);
    if (Math.abs(o.z0 - (z0 + 2)) > 0.06 || o.slope > 0.0801) fail('typed road start elevation'); await page.fill('.sk-card [data-k="grEl1"]', (z0 + 60).toFixed(1)); await page.keyboard.press('Enter'); await page.waitForTimeout(300); await shot('81-road-els'); await page.fill('.sk-card [data-k="grEl1"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
    await page.fill('.sk-card [data-k="grEl0"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
    const back = await page.evaluate(() => window.__c2r.dz.design.autoOut.get('r1').z0); if (Math.abs(back - z0) > 0.01) fail('blank start elevation goes back to the profile: ' + back); }
  // Drag the profile's S dot up: sets the start elevation (as typing does); double-click lets it go back.
  { await page.waitForSelector('.sk-card .skc-prof circle[data-ph="0"]'); const z0 = await page.evaluate(() => window.__c2r.dz.design.autoOut.get('r1').z0);
    const b = await page.locator('.sk-card .skc-prof circle[data-ph="0"]').boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
    await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, y - 6, { steps: 4 }); const lab = await page.$eval('.sk-card .prof-z', e => e.textContent); await page.mouse.up(); await page.waitForTimeout(400);
    const g = await page.evaluate(() => { const S = window.__c2r.sketch, d = S._sk.model.drives.find(q => q.id === 'r1'); return { el0: d.gr.el0, z0: window.__c2r.dz.design.autoOut.get('r1').z0, on: !!document.querySelector('.sk-card .skc-prof circle[data-ph="0"].on') }; });
    log(`profile drag: ${lab} · ${JSON.stringify(g)} (was ${z0.toFixed(2)})`);
    if (!(g.el0 > z0 + 0.2) || Math.abs(g.z0 - g.el0) > 0.06 || !g.on || lab !== `EL ${g.el0.toFixed(1)}`) fail('dragging the S dot should set the start elevation');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(300); if (await page.evaluate(() => window.__c2r.sketch._sk.model.drives.find(q => q.id === 'r1').gr.el0 != null)) fail('undo the profile drag');
    await page.keyboard.press('Control+y'); await page.waitForTimeout(300);
    await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card .skc-prof circle[data-ph="0"]');
    await page.dblclick('.sk-card .skc-prof circle[data-ph="0"]'); await page.waitForTimeout(400);
    const z2 = await page.evaluate(() => ({ el0: window.__c2r.sketch._sk.model.drives.find(q => q.id === 'r1').gr.el0, z0: window.__c2r.dz.design.autoOut.get('r1').z0 })); log('double-click: ' + JSON.stringify(z2)); if (z2.el0 != null || Math.abs(z2.z0 - z0) > 0.01) fail('double-click should let the start go back to the profile');
    await shot('81b-profile-drag'); }
  // Lot at 3 %, road 2 at 10 %: its end ties to road 1.
  await page.keyboard.press('Escape'); await page.mouse.click(...await at(60, -260)); await page.waitForSelector('.sk-card [data-k="islandEvery"]');
  await page.fill('.sk-card [data-k="grMax"]', '3'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  log('lot: ' + await page.$eval('.sk-card [data-o="read"]', e => e.textContent));
  await page.keyboard.press('Escape'); await page.mouse.click(...await at(-100, -280)); await page.waitForSelector('.sk-card [data-k="culR"]'); await page.fill('.sk-card [data-k="grMax"]', '10'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  c = await chk('r2'); log('road 2: ' + JSON.stringify(c));
  const tie = await page.evaluate(() => { const { dz, sketch: S } = window.__c2r, d = S._sk.model.drives[1], e = d.pts[1]; return dz.design.proposedAt(e[0], e[1]); }); log(`tie: ${c.z1.toFixed(2)} vs road 1 surface ${tie.toFixed(2)}`); if (Math.abs(tie - c.z1) > 0.5) fail('road 2 does not meet road 1');
  // Homes along road 1, pads under all of them.
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.keyboard.press('2'); await page.keyboard.press('v');
  await page.mouse.click(...await at(-300, -100)); await page.waitForSelector('.sk-card [data-k="setback"]'); await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter'); await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  const h = await page.evaluate(() => { const S = window.__c2r.sketch, P = S._sk.model.masses[3].prm.pts, q = window.__c2r.toScreen([(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]); return [q, S._sk.model.masses.length]; });
  log('homes: ' + h[1]); await page.mouse.click(box.x + h[0][0], box.y + h[0][1]); await page.waitForSelector('.sk-card [data-k="hall"]'); await page.check('.sk-card [data-k="hall"]');
  const n0 = await nums();
  await time('pads-all', async () => { await page.check('.sk-card [data-k="padOn"]'); await page.waitForTimeout(250); });
  await page.fill('.sk-card [data-k="padOut"]', '3'); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  const n1 = await nums(); log('before pads: ' + n0); log('with pads:   ' + n1); await shot('81-pads');
  const pads = await page.evaluate(() => { const { dz, sketch: S } = window.__c2r; let worst = 0, n = 0; for (const m of S._sk.model.masses) { const o = dz.design.autoOut.get(m.id); if (!o) continue; n++; const P = m.prm.pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; worst = Math.max(worst, Math.abs(dz.design.proposedAt(...c) - o.el), Math.abs(S.info(m).base - o.el)); } return { n, worst }; });
  log('pads: ' + JSON.stringify(pads)); if (pads.n !== h[1] || pads.worst > 0.05) fail('pads not level / homes not on them');
  const q = await page.evaluate(() => window.__c2r.sketch.quantities().filter(r => r.key === 'home.pad').map(r => Math.round(r.qty))[0]); log('building pad SF: ' + q); if (q !== h[1] * 26 * 34) fail(`pad take-off should be ${h[1] * 26 * 34}`);
  const T = await page.evaluate(() => { const { dz } = window.__c2r; const t = []; for (let i = 0; i < 7; i++) { const a = performance.now(); dz.design.rebuild(); t.push(performance.now() - a); } return t.sort((a, b) => a - b)[3]; });
  log(`rebuild with ${pads.n} pads, 2 roads, 1 lot: ${T.toFixed(1)} ms`); timings['perf-regrade'] = +T.toFixed(1);
  // One undo takes the 3 ft away, the next all the pads; the grading goes with them.
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150); await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  const left = await page.evaluate(() => [...window.__c2r.dz.design.autoOut.keys()].length); log('after undo, graded items: ' + left); if (left !== 3) fail('undo should remove the pads: ' + left);
  await page.keyboard.press('Control+y'); await page.waitForTimeout(300);
  await page.keyboard.press('Escape'); await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500);
  await page.mouse.move(cx, cy + 60); for (let i = 0; i < 7; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(40); }
  await page.waitForTimeout(800); await shot('82-graded-3d');
  // A bent road held to 8 %: type its bend's elevation 1.5 ft above the profile's.
  await page.click('.tab[data-view="map"]'); await page.waitForTimeout(400);
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f]; const m = JSON.parse(S.getPlan()); m.drives.push({ id: 'r3', w: 24, r: 20, pts: [p(200, 200), p(450, 230), p(520, 420)], gr: { max: 8 } }); S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r3' }); });
  await page.waitForTimeout(600);
  if (!(await page.$('.sk-card .skc-more[data-more="drive"][open]'))) await page.click('.sk-card .skc-more[data-more="drive"] summary');
  const ph = Number(await page.getAttribute('.sk-card [data-k="grElB"][data-i="1"]', 'placeholder'));
  await page.fill('.sk-card [data-k="grElB"][data-i="1"]', (ph + 1.5).toFixed(1)); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const bz = await page.evaluate(() => { const S = window.__c2r.sketch, d = S.model.drives.find(q => q.id === 'r3'); return { z: window.__c2r.dz.design.proposedAt(...d.pts[1]), slope: window.__c2r.dz.design.autoOut.get('r3').slope }; });
  log(`bend EL typed ${(ph + 1.5).toFixed(1)} (profile ${ph}): ${JSON.stringify(bz)}`);
  if (Math.abs(bz.z - (ph + 1.5)) > 0.15 || bz.slope > 0.0801) fail('typed bend elevation');
  await shot('83-bend-el');
};
