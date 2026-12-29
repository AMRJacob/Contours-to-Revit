// Walks: each home's straight-line walk to the nearest parking (lot / bay along a road / own drive) and commons (community
// building, gathering space…): home card, dashed lines on the plan while selected, To parking / To commons on the strip (off
// until ticked) and in Compare; checked against an independent point-to-polygon distance.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  const S = await page.evaluate(() => {
    const { state, sketch } = window.__c2r, b = state.result.box, f = sketch._perFt(), X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(sketch.getPlan());
    m.lots = [{ id: 'l1', pts: [p(200, -60), p(320, -60), p(320, 40), p(200, 40)] }];
    m.plants = [{ id: 'g1', ls: 'gather', pts: [p(-260, 120), p(-180, 120), p(-180, 180), p(-260, 180)] }];
    sketch.setPlan(JSON.stringify(m));
    const q = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 17.6, { animate: false });
    window.__c2r.map.panBy([q[0] - window.__c2r.map.getSize().x / 2, q[1] - window.__c2r.map.getSize().y / 2], { animate: false });
    return { f, X, Y };
  });
  await page.waitForTimeout(300);
  const at = (dx, dy) => page.evaluate(([dx, dy, S]) => window.__c2r.toScreen([S.X + dx * S.f, S.Y + dy * S.f]), [dx, dy, S]);
  // Three homes by hand.
  await page.keyboard.press('h');
  for (const dx of [-120, 0, 120]) { const q = await at(dx, 0); await page.mouse.click(box.x + q[0], box.y + q[1]); await page.waitForTimeout(80); }
  await page.keyboard.press('Escape');
  const n = await page.evaluate(() => window.__c2r.sketch.model.masses.filter(m => m.home).length); log('homes: ' + n); if (n !== 3) { fail('three homes placed'); return; }
  // Independent: centroid of the footprint → nearest edge of the lot / gathering space (ft).
  const chk = await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), M = S.model, W = S.walks();
    const dPoly = (c, P) => { let inside = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [xi, yi] = P[i], [xj, yj] = P[j]; if ((yi > c[1]) !== (yj > c[1]) && c[0] < (xj - xi) * (c[1] - yi) / (yj - yi) + xi) inside = !inside; } if (inside) return 0;
      let b = Infinity; for (let i = 0; i < P.length; i++) { const a = P[i], e = P[(i + 1) % P.length], dx = e[0] - a[0], dy = e[1] - a[1], t = Math.max(0, Math.min(1, ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / (dx * dx + dy * dy))); b = Math.min(b, Math.hypot(c[0] - a[0] - dx * t, c[1] - a[1] - dy * t)); } return b; };
    return M.masses.filter(m => m.home).map(m => { const P = m.prm.pts, c = [P.reduce((t, p) => t + p[0], 0) / P.length, P.reduce((t, p) => t + p[1], 0) / P.length], w = W.get(m.id);
      return { id: m.id, park: dPoly(c, M.lots[0].pts) / f, com: dPoly(c, M.plants[0].pts) / f, got: [w?.park?.d, w?.com?.d] }; });
  });
  log('walks (independent / app): ' + JSON.stringify(chk.map(c => [c.park, c.com, ...c.got].map(v => +v.toFixed(2)))));
  if (!chk.every(c => Math.abs(c.park - c.got[0]) < 0.01 && Math.abs(c.com - c.got[1]) < 0.01)) fail('walk lengths match the independent distances');
  // A path north of the homes (y = 40 ft, touching the lot's top edge): walks go along it — to the path, along, then across.
  const net = await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, m = JSON.parse(S.getPlan());
    m.walks = [{ id: 'w1', w: 5, pts: [[X - 300 * f, Y + 40 * f], [X + 300 * f, Y + 40 * f]] }]; S.setPlan(JSON.stringify(m));
    const W = S.walks();
    return m.masses.filter(o => o.home).map(o => { const P = o.prm.pts, cx = (P.reduce((t, p) => t + p[0], 0) / P.length - X) / f, cy = (P.reduce((t, p) => t + p[1], 0) / P.length - Y) / f, w = W.get(o.id);
      const toPath = 40 - cy, park = toPath + Math.max(0, 200 - cx), com = toPath + Math.abs(cx - Math.max(-260, Math.min(-180, cx))) + 80;
      const sP = Math.hypot(Math.max(0, 200 - cx, cx - 320), Math.max(0, -60 - cy, cy - 40)), sC = Math.hypot(Math.max(0, -260 - cx, cx + 180), Math.max(0, 120 - cy, cy - 180));
      return { want: [sP <= toPath ? sP : park, sC <= toPath ? sC : com], got: [w.park.d, w.com.d], path: [!!w.park.path, !!w.com.path] }; });
  });
  log('along the path (want / got): ' + JSON.stringify(net.map(r => [...r.want, ...r.got].map(v => +v.toFixed(1)))));
  if (!net.every(r => Math.abs(r.want[0] - r.got[0]) < 0.05 && Math.abs(r.want[1] - r.got[1]) < 0.05)) fail('walks along the path match');
  if (!net.some(r => r.path[1])) fail('a route along the path');
  // back to straight lines for the rest
  for (const k of ['park', 'com']) for (let i = 0; i < 3; i++) chk[i][k] = chk[i][k];
  { await page.keyboard.press('h'); const g = await at(60, -80); await page.mouse.move(box.x + g[0], box.y + g[1]); await page.waitForTimeout(150);
    const gw = await page.evaluate(([x, y]) => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box; S.walks(); const w = S._sk.walkF?.([(b.xmin + b.xmax) / 2 + x * f, (b.ymin + b.ymax) / 2 + y * f]); return w && [Math.round(w.park?.d), Math.round(w.com?.d)]; }, [60, -80]);
    log('ghost walk at (60, −80): ' + JSON.stringify(gw)); if (!gw || !(gw[0] > 0) || !(gw[1] > 0)) fail('the Home tool ghost shows its walks');
    await shot('w0b-ghost-walks'); await page.keyboard.press('Escape'); }
  { const q = await at(-120, 0); await page.keyboard.press('v'); await page.mouse.click(box.x + q[0], box.y + q[1]); await page.waitForTimeout(200); await shot('w0-path-walks'); await page.keyboard.press('Escape'); }
  await page.evaluate(() => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()); m.walks = []; S.setPlan(JSON.stringify(m)); });
  // Porch faces the commons (type A): every porch on the wall nearer the gathering space; back to the road: on the road side (no road → first wall).
  await page.keyboard.press('h'); if (!(await page.$('[data-fly="typePorch"]'))) await page.click('[data-act="homeMore"]');
  await page.fill('[data-fly="typePorch"]', '8'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.selectOption('[data-fly="typeFront"]', 'com'); await page.waitForTimeout(200); await page.keyboard.press('Escape');
  const pf = await page.evaluate(() => { const S = window.__c2r.sketch, M = S.model, G = M.plants[0].pts, gc = [G.reduce((t, p) => t + p[0], 0) / 4, G.reduce((t, p) => t + p[1], 0) / 4], cen = P => [P.reduce((t, p) => t + p[0], 0) / P.length, P.reduce((t, p) => t + p[1], 0) / P.length];
    return M.masses.filter(m => m.home).map(m => { const pc = S._porchesOf(m).find(q => q.kind === 'porch'); if (!pc) return null; const P = m.prm.pts, c = cen(P), q = cen(pc.poly || pc.pts), a = [P[0], P[1]], b = [P[2], P[3]], ma = cen(a), mb = cen(b);
      const near = Math.hypot(ma[0] - gc[0], ma[1] - gc[1]) < Math.hypot(mb[0] - gc[0], mb[1] - gc[1]) ? ma : mb; if (near === mb) window.__flip = (window.__flip || 0) + 1; return Math.hypot(q[0] - near[0], q[1] - near[1]) < Math.hypot(q[0] - (near === ma ? mb : ma)[0], q[1] - (near === ma ? mb : ma)[1]); }); });
  log('porch on the wall nearer the commons: ' + JSON.stringify(pf) + `, on the second wall (not the default): ${await page.evaluate(() => window.__flip || 0)}`); if (!pf.length || !pf.every(x => x === true)) fail('porches face the commons');
  // Strip: off by default; Compare shows both rows.
  const strip0 = await page.$eval('#ms-nums', e => e.dataset.text); log('strip: ' + strip0);
  if (/TO PARKING|TO COMMONS/i.test(strip0)) fail('walk numbers start off the strip');
  await page.click('#ms-nums', { button: 'right' }); await page.waitForSelector('#ms-pick:not([hidden])');
  await page.check('#ms-pick [data-msk="walkP"]'); await page.check('#ms-pick [data-msk="walkC"]'); await page.keyboard.press('Escape'); await page.mouse.click(box.x + 20, box.y + box.height - 60);
  await page.waitForTimeout(200);
  const strip1 = await page.$eval('#ms-nums', e => e.dataset.text); log('strip ticked: ' + strip1);
  const far = Math.max(...chk.map(c => c.park)), farC = Math.max(...chk.map(c => c.com));
  if (!strip1.includes(`TO PARKING ${Math.round(far)} ft`.toUpperCase()) && !new RegExp(`PARKING\\s*${Math.round(far)}`).test(strip1.toUpperCase())) fail(`To parking ${Math.round(far)} ft on the strip`);
  // Click To commons: the home farthest from the commons is selected.
  await page.click('#ms-nums [data-k="walkC"]'); await page.waitForTimeout(200);
  { const sel = await page.evaluate(() => window.__c2r.sketch._sk.sel?.id), want = chk.reduce((a, c) => c.com > a.com ? c : a).id; log(`farthest from the commons: ${sel} (want ${want})`); if (sel !== want) fail('clicking To commons selects the farthest home'); }
  await page.keyboard.press('Escape');
  // Select the left home: card row and the dashed walks.
  const q = await at(-120, 0); await page.keyboard.press('v'); await page.mouse.click(box.x + q[0], box.y + q[1]); await page.waitForTimeout(200);
  const row = await page.$eval('.sk-card [data-tip="walks"]', e => e.innerText.replace(/\s+/g, ' ')).catch(() => null); log('card: ' + row);
  const c0 = chk[0]; if (!row || !row.includes(`P ${Math.round(c0.park)} ft`) || !row.includes(`⌂ ${Math.round(c0.com)} ft`)) fail('home card shows its walks');
  await shot('w1-home-walks');
  // Option B: move the gathering space next to the homes → To commons drops; Compare shows the change.
  await page.click('#opt-add'); await page.waitForTimeout(250);
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), m = JSON.parse(S.getPlan()); m.plants[0].pts = m.plants[0].pts.map(p => [p[0] + 140 * f, p[1] - 60 * f]); S.setPlan(JSON.stringify(m)); });
  await page.waitForTimeout(300);
  await page.click('#opt-cmp'); await page.waitForTimeout(300);
  const cmp = await page.$eval('#opt-cmp-pop', e => e.innerText.replace(/\s+/g, ' ')).catch(() => ''); log('compare: ' + cmp.slice(0, 400));
  if (!/TO COMMONS/i.test(cmp)) fail('To commons in Compare');
  // The lot made a later phase and the year set before it: walks skip what is not built yet (no parking left → no To parking).
  await page.evaluate(() => { const S = window.__c2r.sketch; const m = JSON.parse(S.getPlan()); m.lots[0].ph = 2; m.tl = { y: 1, ph: { 2: 5 } }; S.setPlan(JSON.stringify(m)); });
  await page.waitForTimeout(200);
  const ws = await page.evaluate(() => window.__c2r.sketch.walkStats()); log('year 1, lot in phase 2 at year 5: ' + JSON.stringify(ws)); if (ws?.park != null) fail('a lot not built by the year shown is not parking yet');
  // Unchecked again: the strip keeps it off after the setting is cleared.
  await page.evaluate(() => { localStorage.removeItem('c2r-ms-show'); });
};
