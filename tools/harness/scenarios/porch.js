// Porch and deck per home type (Home tool ▾): every copy gets them, the porch on the wall facing the road, the deck on the back;
// take-off sf, DXF layers, undo; a shared building takes none.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.keyboard.press('d'); await page.mouse.click(cx - 200, cy + 120); await page.mouse.click(cx + 100, cy + 120); await page.keyboard.press('Enter'); await page.keyboard.press('v');
  await page.waitForSelector('.sk-card [data-k="along"][data-side="L"]'); await page.click('.sk-card [data-k="along"][data-side="L"]'); await page.keyboard.press('Escape');
  await page.keyboard.press('h'); await page.mouse.click(cx - 100, cy - 160); await page.keyboard.press('Escape');
  const imp0 = await page.evaluate(() => window.__c2r.sketch.imperviousSf());
  const t0 = Date.now();
  await page.keyboard.press('h'); if (!(await page.$('[data-fly="typePorch"]'))) await page.click('[data-act="homeMore"]');
  await page.fill('[data-fly="typePorch"]', '8'); await page.keyboard.press('Enter'); await page.fill('[data-fly="typeDeck"]', '10'); await page.keyboard.press('Enter'); await page.waitForTimeout(250); await page.keyboard.press('Escape');
  log(`porch + deck: 3 actions, ${Date.now() - t0} ms`);
  const R = await page.evaluate(() => {
    const S = window.__c2r.sketch, M = S._sk.model, f = S._perFt(), d = M.drives[0], q = k => S.quantities().find(r => r.key === k)?.qty || 0;
    const segD = p => { let v = Infinity; for (let i = 0; i < d.pts.length - 1; i++) { const a = d.pts[i], b = d.pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)); v = Math.min(v, Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1])); } return v; };
    const cen = P => [P.reduce((a, p) => a + p[0], 0) / P.length, P.reduce((a, p) => a + p[1], 0) / P.length];
    const homes = M.masses.filter(m => m.home), out = { homes: homes.length, porches: 0, decks: 0, front: 0, depth: [], porchsf: Math.round(q('home.porchsf')), decksf: Math.round(q('home.decksf')), w: M.homeTypes.find(t => t.id === 'A').w };
    for (const m of homes) for (const Q of S._porchesOf(m)) { out[Q.kind === 'porch' ? 'porches' : 'decks']++; const hc = cen(m.prm.pts), pc = cen(Q.poly); if (Q.kind === 'porch' && segD(pc) < segD(hc)) out.front++; out.depth.push(+(Math.hypot(Q.poly[2][0] - Q.poly[1][0], Q.poly[2][1] - Q.poly[1][1]) / f).toFixed(2)); }
    out.dxfP = S.dxfItems().filter(i => i.layer === 'A-BLDG-PRCH').length; out.dxfD = S.dxfItems().filter(i => i.layer === 'A-BLDG-DECK').length;
    return out;
  });
  log('porches: ' + JSON.stringify({ ...R, depth: [...new Set(R.depth)] }));
  if (R.porches !== R.homes || R.decks !== R.homes) fail('every copy gets a porch and a deck');
  if (R.front !== R.homes) fail('porch on the wall facing the road');
  if (R.depth.some(x => Math.abs(x - 8) > 0.01 && Math.abs(x - 10) > 0.01)) fail('porch 8 ft / deck 10 ft deep');
  if (Math.abs(R.porchsf - R.homes * R.w * 8) > 1 || Math.abs(R.decksf - R.homes * R.w * 10) > 1) fail(`take-off porch ${R.porchsf} / deck ${R.decksf}`);
  if (R.dxfP !== R.homes || R.dxfD !== R.homes) fail('DXF layers');
  { const imp1 = await page.evaluate(() => window.__c2r.sketch.imperviousSf()); log(`impervious +${Math.round(imp1 - imp0)} sf`); if (Math.abs(imp1 - imp0 - R.porchsf) > 1) fail('porches (not decks) in impervious'); }
  await page.evaluate(([x, y]) => { const m = window.__c2r.map; m.setZoomAround(m.containerPointToLatLng([x, y]), m.getZoom() + 3, { animate: false }); }, [cx - 150 - box.x, cy + 100 - box.y]); await page.waitForTimeout(600);
  await shot('po1-porches');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  const n = await page.evaluate(() => { const S = window.__c2r.sketch; return S._sk.model.masses.reduce((a, m) => a + S._porchesOf(m).length, 0); });
  log('after undo: ' + n); if (n) fail('undo takes the porch and deck away');
  await page.click('.mode[data-mode="3d"]').catch(() => {});
};
