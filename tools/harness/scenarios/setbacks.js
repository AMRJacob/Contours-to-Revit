// Property line (Y) by typed sides, a setback, homes along a road that runs past it: buildings over the setback line
// turn red and count on the strip; per-edge setbacks; site area from the property line; DXF layers; undo.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const typ = async t => { for (const ch of t) await page.keyboard.press(ch); await page.keyboard.press('Enter'); };
  const set = async (s, v) => { await page.fill(s, v); await page.keyboard.press('Enter'); await page.waitForTimeout(60); };
  const nums = () => page.$eval('#ms-nums', e => e.dataset.text);
  await page.click('.mode[data-mode="sketch"]');
  if (!(await page.$('.sk-tool[data-xtool="bound"], .sk-tool[data-tool="bound"]'))) fail('Property tool on the toolbar');
  await page.keyboard.press('y');
  await page.mouse.click(cx - 200, cy - 150, { modifiers: ['Alt'] });
  await typ('400,0'); await typ('300,270'); await typ('400,180'); await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  const b = await page.evaluate(() => { const S = window.__c2r.sketch, o = S.model.bounds?.[0]; return o && { n: o.pts.length, sf: S.boundSf(), sel: S._sk.sel?.kind }; });
  log('property line: ' + JSON.stringify(b));
  if (!b || b.n !== 4 || Math.abs(b.sf - 120000) > 5) fail('property line 400 × 300 = 120,000 sf');
  await page.waitForSelector('.sk-card [data-k="sb"]');
  await set('.sk-card [data-k="sb"]', '25');
  // Typed side: Tab to the first edge's dimension, 450 ft.
  await page.evaluate(() => { document.activeElement?.blur(); const S = window.__c2r.sketch; S.select({ kind: 'bound', id: S.model.bounds[0].id }); });
  await page.keyboard.press('Tab'); await page.waitForTimeout(60); await page.keyboard.press('Control+a'); await typ('450'); await page.waitForTimeout(100);
  const sf2 = await page.evaluate(() => window.__c2r.sketch.boundSf()); log('after typing the first side 450: ' + Math.round(sf2) + ' sf');
  if (Math.abs(sf2 - 135000) > 5) fail('typed property line side (450 × 300)');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  // Property components: perimeter fence and an entry gate ticked in → in the take-off (400 × 300: 1,400 lf).
  { await page.evaluate(() => { document.activeElement?.blur(); const S = window.__c2r.sketch; S.select({ kind: 'bound', id: S.model.bounds[0].id }); }); await page.waitForSelector('.sk-card .skc-comp', { state: 'attached' });
    if (!(await page.isVisible('.sk-card input[data-comp="fence"]'))) await page.click('.sk-card .skc-comp summary');
    await page.locator('.sk-card input[data-comp="fence"]').check(); await page.waitForTimeout(80); await page.locator('.sk-card input[data-comp="gate"]').check(); await page.waitForTimeout(80);
    const q = await page.evaluate(() => { const r = window.__c2r.sketch.quantities(), g = k => r.find(x => x.key === k)?.qty; return { fence: g('bound.fence'), gate: g('bound.gate') }; }); log('property components: ' + JSON.stringify(q));
    if (Math.abs((q.fence || 0) - 1400) > 1 || q.gate !== 1) fail('perimeter fence / entry gate in the take-off');
    await page.keyboard.press('Escape'); }
  // A road through the middle that runs 100 ft past the east line, homes both sides.
  await page.keyboard.press('d');
  await page.mouse.click(cx - 175, cy - 150 + 45, { modifiers: ['Alt'] });
  await page.mouse.move(cx, cy - 105);
  await typ('500,0'); await page.keyboard.press('Enter'); await page.keyboard.press('v');
  await page.waitForSelector('.sk-card [data-k="setback"]');
  await set('.sk-card [data-k="setback"]', '15');
  await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(200);
  const inside = await page.evaluate(() => { const S = window.__c2r.sketch; return { homes: S.model.masses.filter(m => m.home).length, over: S.stats().sbOut }; });
  log('rows inside (default): ' + JSON.stringify(inside)); if (!(inside.homes > 4) || inside.over !== 0) fail('rows keep inside the setback line');
  await page.evaluate(() => { const S = window.__c2r.sketch; S.select?.({ kind: 'bound', id: S.model.bounds[0].id }); });
  await page.waitForSelector('.sk-card [data-k="rowsIn"]'); await page.click('.sk-card [data-k="rowsIn"]'); await page.waitForTimeout(150);
  const chk = await page.evaluate(() => {
    const S = window.__c2r.sketch, M = S.model, f = S._perFt(), o = M.bounds[0], xs = o.pts.map(p => p[0]), ys = o.pts.map(p => p[1]);
    const r = [Math.min(...xs) + 25 * f, Math.min(...ys) + 25 * f, Math.max(...xs) - 25 * f, Math.max(...ys) - 25 * f];
    const H = M.masses.filter(m => m.prm?.pts), bad = H.filter(m => m.prm.pts.some(p => p[0] < r[0] - 1e-6 || p[0] > r[2] + 1e-6 || p[1] < r[1] - 1e-6 || p[1] > r[3] + 1e-6)).length;
    return { homes: H.length, bad, app: S.stats().sbOut };
  });
  log('homes / over (independent) / over (app): ' + JSON.stringify(chk));
  if (!(chk.homes > 10) || !(chk.bad > 0) || chk.bad !== chk.app) fail('homes over the setback line');
  const n1 = await nums(); log('strip: ' + n1);
  if (!new RegExp(`SETBACKS ${chk.app} over`).test(n1)) fail('Setbacks on the strip');
  if (!/HOMES \/ AC \(2\.75\)/.test(n1)) fail('site area from the property line (2.75 ac)');
  await shot('60-setbacks');
  // Edge 2 (east, drawn second) with no setback: homes past it still out (outside the line), fewer near it.
  await page.keyboard.press('v'); await page.mouse.click(cx - 200 + 1, cy - 150 + 60);   // on the west edge
  await page.waitForTimeout(150);
  const kind = await page.evaluate(() => window.__c2r.sketch._sk.sel?.kind); if (kind !== 'bound') fail('click on the property line selects it: ' + kind);
  if (!(await page.$('.sk-card .skc-more[data-more="bound"][open]'))) await page.click('.sk-card .skc-more[data-more="bound"] summary');
  await set('.sk-card [data-k="sbE"][data-i="1"]', '0');
  const n2 = await page.evaluate(() => window.__c2r.sketch.stats().sbOut); log('over with the east edge at 0: ' + n2);
  if (!(n2 <= chk.app)) fail('per-edge setback');
  const dx = await page.evaluate(() => window.__c2r.sketch.dxfItems().map(x => x.layer).filter(l => /^C-PROP/.test(l)));
  log('DXF: ' + dx.join(', ')); if (!dx.includes('C-PROP') || !dx.includes('C-PROP-SBCK')) fail('property line in the DXF');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  const n3 = await page.evaluate(() => window.__c2r.sketch.stats().sbOut); log('after undo: ' + n3); if (n3 !== chk.app) fail('undo the edge setback');
  // A home type's own setback (Home tool ▾ › SB) stands in for the property's 25 ft: 10 ft for this type → fewer over, counted independently.
  await page.keyboard.press('Escape'); await page.keyboard.press('h');
  const ht = await page.evaluate(() => window.__c2r.sketch.model.masses.find(m => m.home)?.home);
  await page.click(`.sk-fly[data-for="home"] [data-ht="${ht}"]`); if (!(await page.$('[data-fly="typeSb"]'))) await page.click('.sk-fly[data-for="home"] [data-act="homeMore"]');
  await page.fill('[data-fly="typeSb"]', '10'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  const tsb = await page.evaluate(ht => {
    const S = window.__c2r.sketch, M = S.model, f = S._perFt(), o = M.bounds[0], xs = o.pts.map(p => p[0]), ys = o.pts.map(p => p[1]);
    const inset = d => [Math.min(...xs) + d * f, Math.min(...ys) + d * f, Math.max(...xs) - d * f, Math.max(...ys) - d * f];
    const out = (m, r) => m.prm.pts.some(p => p[0] < r[0] - 1e-6 || p[0] > r[2] + 1e-6 || p[1] < r[1] - 1e-6 || p[1] > r[3] + 1e-6);
    const H = M.masses.filter(m => m.prm?.pts), bad = H.filter(m => out(m, inset(m.home === ht ? 10 : 25))).length;
    return { bad, app: S.stats().sbOut, sb: M.homeTypes.find(t => t.id === ht)?.sb };
  }, ht);
  log(`type ${ht} setback 10 ft: ` + JSON.stringify(tsb)); if (tsb.sb !== 10 || tsb.bad !== tsb.app || !(tsb.app < chk.app)) fail('a building type\'s own setback');
  await page.fill('[data-fly="typeSb"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  { const n4 = await page.evaluate(() => window.__c2r.sketch.stats().sbOut); if (n4 !== chk.app) fail('blank type setback goes back to the property\'s: ' + n4); }
  await page.keyboard.press('Escape'); await page.keyboard.press('v');
  // From a parcel: a stand-in parcel (the mock serves none) 200 × 150 ft south-west of the first line.
  const pr = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), o = S.model.bounds[0], x0 = Math.min(...o.pts.map(p => p[0])), y0 = Math.min(...o.pts.map(p => p[1])) - 400 * f, R = [[x0, y0], [x0 + 200 * f, y0], [x0 + 200 * f, y0 + 150 * f], [x0, y0 + 150 * f]]; const c = window.__c2r.state.result.context; c.parcels = [...(c.parcels || []), { rings: [R], lines: [] }]; return window.__c2r.toScreen([x0 + 100 * f, y0 + 75 * f]); });
  await page.keyboard.press('y'); await page.click('.sk-fly[data-for="bound"] [data-act="parcelPick"]'); await page.mouse.click(box.x + pr[0], box.y + pr[1]); await page.waitForTimeout(200);
  const pb = await page.evaluate(() => { const S = window.__c2r.sketch; return { n: S.model.bounds.length, sf: S.boundSf(), tool: S.tool, sel: S._sk.sel?.kind }; });
  log('from a parcel: ' + JSON.stringify(pb)); if (pb.n !== 2 || Math.abs(pb.sf - 150000) > 5 || pb.sel !== 'bound') fail('property line from a parcel');
  await shot('61-parcel');
  const p3 = await page.evaluate(() => { const r = window.__c2r.sketch.parking3d(); return [r.prop.length / 6, r.propSb.length / 6]; });
  log('3D property / setback dashes: ' + p3); if (!(p3[0] > 20 && p3[1] > 10)) fail('property lines in 3D');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1400);
  await page.evaluate(() => { const S = window.__c2r.sketch, b = S.extent(), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; window.__c2r.v3().aim([...c, window.__c2r.dz.design.proposedAt(...c)], (b[2] - b[0]) / 2.2, -20, 35); });
  await page.waitForTimeout(500); await shot('62-setbacks-3d');
};
