// Ground draining to each pond and swale: tinted on the plan while selected; each pond's own area (two ponds: each its own,
// neither larger than the ground draining to all ponds, together at least that); a swale's drainage area and its Rational
// Method Q from his C / i, checked by hand; the capacity colour set against its own Q; undo; tint off when nothing is selected.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-500, -200), p(300, -200)] }]; S.setPlan(JSON.stringify(m));
    S.setRunoff({ ci: 0.9, cp: 0.3, i: 6 });
  });
  await page.waitForTimeout(300);
  await page.click('.mode[data-mode="design"]');
  const pond = async (x0, y0, x1, y1) => {
    await page.locator('[data-tool="pad"]:visible').first().click();
    await drag(x0, y0, x1, y1); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    const elev = Number(await page.inputValue('.dz-pop [data-k="elev"]'));
    await page.check('.dz-pop [data-k="pond"]'); await page.waitForSelector('#pond-vol');
    await page.fill('.dz-pop [data-k="elev"]', String((elev - 6).toFixed(2))); await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    return page.evaluate(() => window.__c2r.dz.sel);
  };
  const area = id => page.evaluate(async id => {
    const { dz, catchOf } = window.__c2r;
    for (let k = 0; k < 40; k++) { const c = catchOf(dz.design.feature(id)); if (c) return c.area; await new Promise(r => setTimeout(r, 100)); }
    return null;
  }, id);
  const p1 = await pond(cx + 60, cy + 60, cx + 110, cy + 100);
  const a1only = await area(p1);
  const settled = () => page.evaluate(async () => { window.__c2r.drainToPonds(); await new Promise(r => setTimeout(r, 1200)); return window.__c2r.drainToPonds(); });
  const total1 = await settled();
  log(`one pond: own ${Math.round(a1only)} sf · to ponds ${Math.round(total1)} sf`);
  if (!(a1only > 0)) fail('one pond: no drainage area');
  if (Math.abs(a1only - total1) > 1) fail('one pond: its own area = the ground draining to ponds');
  const note1 = await page.$eval('#pond-vol', e => e.textContent); log('pond card: ' + note1);
  if (!/drains [\d.]+ ac/i.test(note1)) fail('pond card names the ground draining to it');
  { const imp = await page.evaluate(() => window.__c2r.sketch.imperviousSf()), ac = await page.evaluate(() => window.__c2r.planMetrics().acres), h = imp / (ac * 43560), Qh = (0.9 * h + 0.3 * (1 - h)) * 6 * a1only / 43560, Qc = Number(note1.match(/Q in ([\d.]+) cfs/)?.[1]);
    log(`pond Q in: card ${Qc} · hand ${Qh.toFixed(2)} cfs`); if (!(Math.abs(Qc - Qh) <= 0.06)) fail('pond Q in vs hand'); }
  // His C before and tc: the pond's own ground needs 0.5 · 2tc · (qi − qo) (HEC-22 Eq. 10.4), qo = C before × i × that area.
  await page.click('#ms-nums [data-k="q"]'); await page.waitForSelector('#q-pop [data-q="tc"]');
  for (const [k, v] of [['c0', '0.2'], ['tc', '15']]) { await page.fill(`#q-pop [data-q="${k}"]`, v); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(250);
  { const nt = await page.$eval('#pond-vol', e => ({ t: e.textContent, c: e.className })), imp = await page.evaluate(() => window.__c2r.sketch.imperviousSf()), ac = await page.evaluate(() => window.__c2r.planMetrics().acres), h = imp / (ac * 43560);
    const qi = (0.9 * h + 0.3 * (1 - h)) * 6 * a1only / 43560, qo = 0.2 * 6 * a1only / 43560, need = 0.5 * 1800 * (qi - qo), got = Number(nt.t.match(/its ground needs ([\d,]+) cf/i)?.[1]?.replace(/,/g, '')), V = Number(nt.t.match(/Storage ([\d,]+) cf/)[1].replace(/,/g, ''));
    log(`pond card: ${nt.t} (${nt.c}) · hand needs ${Math.round(need)} cf`);
    if (!(Math.abs(got - need) <= Math.max(60, need * 0.03))) fail('pond own need vs hand');
    if ((V >= got) !== /\bok\b/.test(nt.c)) fail('pond card green exactly when it holds its own need'); }
  await page.keyboard.press('Escape'); await page.evaluate(id => { const { dz, dzDraw } = window.__c2r; dz.sel = id; dzDraw(); }, p1); await page.waitForTimeout(200);
  await shot('catch0-pond');
  // The tint is on the plan: a pixel just inside the catchment but outside the pond is bluer with the pond selected than without.
  const px = await page.evaluate(id => {
    const { dz, catchOf, toScreen } = window.__c2r, c = catchOf(dz.design.feature(id));
    const out = [];
    for (let q = 0; q < c.hit.length && out.length < 400; q += 7) if (c.hit[q]) out.push(toScreen([c.x0 + (q % c.nx) * c.d, c.y0 + Math.floor(q / c.nx) * c.d]));
    return out;
  }, p1);
  const canvasBlue = async () => page.evaluate(pts => {
    const cv = document.querySelector('canvas.design-canvas');
    const r = cv.getBoundingClientRect(), dpr = cv.width / r.width, ctx = cv.getContext('2d'), a = [];
    for (const [x, y] of pts) { const d = ctx.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data; a.push(d[3] ? d[2] - d[0] : -999); }
    return a;
  }, px);
  const withSel = await canvasBlue();
  const canvasBlue2 = pts => page.evaluate(pts => {
    const cv = document.querySelector('canvas.design-canvas'), r = cv.getBoundingClientRect(), dpr = cv.width / r.width, ctx = cv.getContext('2d'), a = [];
    for (const [x, y] of pts) { const d = ctx.getImageData(Math.round(x * dpr), Math.round(y * dpr), 1, 1).data; a.push(d[3] ? d[2] - d[0] : -999); }
    return a;
  }, pts);
  // Second pond, elsewhere.
  const p2 = await pond(cx - 240, cy - 120, cx - 190, cy - 80);
  const a1 = await area(p1), a2 = await area(p2);
  const total = await settled();
  log(`two ponds: ${Math.round(a1)} + ${Math.round(a2)} sf · to ponds ${Math.round(total)} sf`);
  if (!(a2 > 0)) fail('second pond: no drainage area');
  if (Math.max(a1, a2) > total + 1 || a1 + a2 < total - 1) fail('each pond ≤ all ponds ≤ both together');
  const note2 = await page.$eval('#pond-vol', e => e.textContent); log('pond 2 card: ' + note2);
  if (!/drains [\d.]+ ac/i.test(note2)) fail('with two ponds, each card still names its own drainage area');
  // Nothing selected: no tint.
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  const without = await canvasBlue(), bluer = withSel.filter((v, k) => v > without[k] + 8).length / Math.max(1, withSel.length);
  log(`pond 1's catchment points bluer with it selected: ${(bluer * 100).toFixed(0)} % of ${withSel.length}`);
  if (!(bluer > 0.5)) fail('tint shows only while a pond is selected');
  // A swale: its drainage area, its Q = C·i·A (C weighted by the site's hard share) by hand, the capacity colour against it.
  await page.mouse.click(5, 5); await page.evaluate(() => document.activeElement?.blur?.());
  await page.locator('[data-tool="swale"]:visible').first().click(); await page.waitForTimeout(150);
  await drag(cx - 200, cy + 160, cx + 20, cy + 170); await page.waitForTimeout(500);
  const sid = await page.evaluate(() => { const { dz } = window.__c2r, f = dz.design.features.at(-1); if (f.type === 'swale') dz.sel = f.id; return f.type === 'swale' ? f.id : null; });
  if (!sid) { fail('swale not drawn'); return; }
  await page.waitForSelector('.dz-pop [data-k="sn"]', { timeout: 3000 });
  const as = await area(sid); await page.waitForTimeout(200);
  await page.fill('.dz-pop [data-k="sn"]', '0.03'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  const cap = await page.$eval('#swale-cap', e => ({ t: e.textContent, c: e.className })); log('swale card: ' + cap.t + ' (' + cap.c + ')');
  const imp = await page.evaluate(() => window.__c2r.sketch.imperviousSf()), acres = await page.evaluate(() => window.__c2r.planMetrics().acres);
  const f = imp / (acres * 43560), Qh = (0.9 * f + 0.3 * (1 - f)) * 6 * as / 43560;
  const shownAc = Number(cap.t.match(/Drains ([\d.]+) ac/)?.[1]), Qs = Number(cap.t.match(/· Q ([\d.]+) cfs/)?.[1]), Qf = Number(cap.t.match(/Full ([\d.]+) cfs/)?.[1]);
  log(`hand: ${(as / 43560).toFixed(2)} ac · hard share ${(f * 100).toFixed(1)} % · Q ${Qh.toFixed(2)} cfs · app ${shownAc} ac, Q ${Qs}, full ${Qf}`);
  if (!(Math.abs(shownAc - as / 43560) <= 0.006)) fail('swale drainage area shown');
  if (!(Math.abs(Qs - Qh) <= 0.06)) fail('swale Q vs hand');
  if ((Qf >= Qs) !== /\bok\b/.test(cap.c)) fail('green exactly when the swale carries its own Q');
  if (/site peak Q/.test(cap.t)) fail('own Q replaces the site peak once known');
  const strip = () => page.$eval('#ms-nums', e => ({ t: e.dataset.text, c: e.querySelector('[data-k="conv"]')?.className || '' }));
  { let st = await strip(); for (let k = 0; k < 20 && !/CARRIED/.test(st.t); k++) { await page.waitForTimeout(150); st = await strip(); }
    log('strip: ' + (st.t.match(/CARRIED [^A-Z]+/)?.[0] || '(no Carried)') + ' ' + st.c);
    if (!/CARRIED 1 \/ 1/.test(st.t) || !/\bok\b/.test(st.c)) fail('Carried 1 / 1 green with the swale carrying its own Q'); }
  await shot('catch1-swale');
  // Undo the swale: its card closes, no tint left from it.
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  const left = await page.evaluate(() => window.__c2r.dz.design.features.filter(f => f.type === 'swale').length); log('swales after two undos: ' + left);
  if (left !== 0) fail('undo removes the swale');
  // A storm line with two inlets on it and one 40 ft off: the card counts the two, the ground draining to them (checked against
  // the same routing asked for those two points directly), Q by hand, and the full capacity green / red against it.
  await page.keyboard.press('Escape'); await page.click('.mode[data-mode="sketch"]'); await page.waitForTimeout(200);
  const ids = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.utils = [...(m.utils || []), { id: 'sd1', ut: 'storm', size: 12, pn: 0.013, pts: [p(-300, 100), p(100, 100)], inv0: window.__c2r.dz.design.proposedAt(...p(-300, 100)) - 6, sl: 1 }];
    m.upts = [...(m.upts || []), { id: 'ci1', st: 'inlet', pts: [p(-250, 102)] }, { id: 'ci2', st: 'inlet', pts: [p(40, 98)] }, { id: 'ci3', st: 'inlet', pts: [p(0, 140)] }];
    S.setPlan(JSON.stringify(m)); S.select({ kind: 'util', id: 'sd1' }); return [p(-250, 102), p(40, 98), 5 * f]; });
  await page.waitForSelector('.sk-card [data-o="drain"]');
  let dr = ''; for (let k = 0; k < 30 && !/drains/.test(dr); k++) { await page.waitForTimeout(150); await page.evaluate(() => window.__c2r.sketch.redraw()); dr = await page.$eval('.sk-card [data-o="drain"]', e => e.textContent); }
  const full = await page.$eval('.sk-card [data-o="full"]', e => ({ t: e.textContent, c: e.className }));
  const Ain = await page.evaluate(async ([a, b, r]) => { const { catchOf } = window.__c2r; for (let k = 0; k < 30; k++) { const c = catchOf({ type: 'pts', id: 'check', pts: [a, b], r }); if (c) return c.area; await new Promise(q => setTimeout(q, 100)); } return null; }, ids);
  const Qi = (0.9 * f + 0.3 * (1 - f)) * 6 * Ain / 43560, Qc = Number(dr.match(/Q ([\d.]+) cfs/)?.[1]), Qfull = Number(full.t.match(/full ([\d.]+) cfs/)?.[1]);
  log(`pipe card: ${dr} · ${full.t} (${full.c}) · hand ${(Ain / 43560).toFixed(2)} ac, Q ${Qi.toFixed(2)} cfs`);
  if (!/^2 inlets/.test(dr)) fail('two inlets on the line (the third is 40 ft off)');
  if (!(Math.abs(Number(dr.match(/drains ([\d.]+) ac/)?.[1]) - Ain / 43560) <= 0.006)) fail('inlet drainage area');
  if (!(Math.abs(Qc - Qi) <= 0.006)) fail('inlet Q vs hand');
  if ((Qfull >= Qc) !== /\bok\b/.test(full.c) || !/\b(ok|bad)\b/.test(full.c)) fail('full capacity green exactly when it carries the inlets\' Q');
  // The ground draining to the inlets is tinted while the line is selected (Sketch / Planning), gone when nothing is.
  const ipts = await page.evaluate(() => { const { catchOf, sketch, toScreen } = window.__c2r, t = sketch.selDrain(), c = t && catchOf({ type: 'pts', ...t }); const out = []; if (c) for (let q = 0; q < c.hit.length && out.length < 300; q++) if (c.hit[q]) out.push(toScreen([c.x0 + (q % c.nx) * c.d, c.y0 + Math.floor(q / c.nx) * c.d])); return out; });
  await page.waitForTimeout(150);
  const bl1 = await canvasBlue2(ipts);
  await page.evaluate(() => window.__c2r.sketch.select(null)); await page.waitForTimeout(250);
  const bl0 = await canvasBlue2(ipts), bluer2 = bl1.filter((v, k) => v > bl0[k] + 8).length / Math.max(1, bl1.length);
  log(`inlet catchment points bluer with the line selected: ${(bluer2 * 100).toFixed(0)} % of ${ipts.length}`);
  if (!(bluer2 > 0.5)) fail('inlet catchment tinted while the storm line is selected');
  await shot('catch2-pipe');
  { await page.evaluate(() => { const S = window.__c2r.sketch; S.setRunoff({ ...S.runoff }); }); await page.waitForTimeout(700);
    const a = await strip(); log('strip with the 12 in line: ' + (a.t.match(/CARRIED [^A-Z]+/)?.[0] || '(none)') + ' ' + a.c);
    if (!/CARRIED 1 \/ 1/.test(a.t) || !/\bok\b/.test(a.c)) fail('Carried 1 / 1 with the storm line carrying its inlets\' Q');
    await page.evaluate(() => { const S = window.__c2r.sketch; S._sk.model.utils.find(u => u.id === 'sd1').size = 3; S.setRunoff({ ...S.runoff }); }); await page.waitForTimeout(700);
    const b = await strip(); log('strip with a 3 in line: ' + (b.t.match(/CARRIED [^A-Z]+/)?.[0] || '(none)') + ' ' + b.c);
    if (!/CARRIED 0 \/ 1/.test(b.t) || !/\bbad\b/.test(b.c)) fail('Carried 0 / 1 red with the 3 in line short');
    await page.evaluate(() => { const S = window.__c2r.sketch; S._sk.model.utils.find(u => u.id === 'sd1').size = 12; S.setRunoff({ ...S.runoff }); }); }
  // A rain garden: the ground draining to it on its card (at least its own area), tinted while selected.
  const rg = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.plants = [...(m.plants || []), { id: 'rg1', ls: 'rain', pts: [p(-120, -60), p(-60, -60), p(-60, -20), p(-120, -20)] }];
    S.setPlan(JSON.stringify(m)); S.select({ kind: 'plant', id: 'rg1' }); return 60 * 40; });
  let rr = ''; for (let k = 0; k < 30 && !/drains/.test(rr); k++) { await page.waitForTimeout(150); await page.evaluate(() => window.__c2r.sketch.redraw()); rr = await page.$eval('.sk-card [data-o="read"]', e => e.textContent).catch(() => ''); }
  const rga = await page.evaluate(async () => { const { catchOf, sketch } = window.__c2r, t = sketch.selDrain(); for (let k = 0; k < 30; k++) { const c = t && catchOf({ type: 'pts', ...t }); if (c) return c.area; await new Promise(q => setTimeout(q, 100)); } return null; });
  const rQ = (0.9 * f + 0.3 * (1 - f)) * 6 * rga / 43560;
  log(`rain garden card: ${rr} · own ${rg} sf · drains ${Math.round(rga)} sf · hand Q ${rQ.toFixed(2)} cfs`);
  if (!(rga >= rg * 0.8)) fail('a rain garden drains at least about its own area');
  if (!(Math.abs(Number(rr.match(/drains ([\d.]+) ac/)?.[1]) - rga / 43560) <= 0.006)) fail('rain garden drainage shown');
  if (!(Math.abs(Number(rr.match(/Q ([\d.]+) cfs/)?.[1]) - rQ) <= 0.006)) fail('rain garden Q vs hand');
  await shot('catch3-rain');
  // Layers ▸ Drainage areas: every catchment at once, nothing selected (pond 1's ground tinted), off again.
  await page.evaluate(() => window.__c2r.sketch.select(null)); await page.waitForTimeout(200);
  const off0 = await canvasBlue2(px);
  await page.evaluate(() => document.querySelector('.lp-row[data-key="drainAreas"] input').click()); await page.waitForTimeout(900);
  await page.evaluate(() => window.__c2r.sketch.redraw()); await page.waitForTimeout(200);
  const on1 = await canvasBlue2(px), ch = on1.filter((v, k) => v !== off0[k]).length / Math.max(1, on1.length);
  log(`Drainage areas layer: pond 1's catchment points changed ${(ch * 100).toFixed(0)} % of ${px.length}`);
  if (!(ch > 0.5)) fail('Drainage areas layer tints the catchments');
  await shot('catch4-layer');
  await page.evaluate(() => document.querySelector('.lp-row[data-key="drainAreas"] input').click()); await page.waitForTimeout(300);
  const off1 = await canvasBlue2(px), back = off1.filter((v, k) => Math.abs(v - off0[k]) <= 2).length / Math.max(1, off1.length);
  if (!(back > 0.9)) fail('layer off: the tint goes');
};
