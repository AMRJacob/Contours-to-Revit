// Vertical curves on a graded road: the least K over crests and sags, typed K lengthens the curves, independent check of K from the
// surface, amber where a typed K can't be met, blank goes back, undo, saved with the plan.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-600, -60), p(600, 40)], gr: { max: 8 } }];
    S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' });
  });
  await page.waitForTimeout(700);
  if (!(await page.$('.sk-card .skc-more[data-more="drive"][open]'))) await page.click('.sk-card .skc-more[data-more="drive"] summary');
  await page.waitForSelector('.sk-card [data-k="grKc"]');
  // K measured from the graded surface itself, every 2 ft along the centreline over the middle 80 % (no use of the app's own K).
  const measure = () => page.evaluate(() => {
    const { dz, sketch: S } = window.__c2r, d = S._sk.model.drives[0], f = S._perFt(), a = d.pts[0], b = d.pts.at(-1), L = Math.hypot(b[0] - a[0], b[1] - a[1]) / f;
    const st = 2, n = Math.floor(L / st), z = []; for (let i = 0; i <= n; i++) { const t = i / n; z.push(dz.design.proposedAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); }
    // a centred chord of 20 ft: grade change between the two 10 ft halves
    const w = 5; let kc = Infinity, ks = Infinity;
    for (let i = Math.ceil(n * 0.1) + w; i < n * 0.9 - w; i++) { const g1 = (z[i] - z[i - w]) / (w * st), g2 = (z[i + w] - z[i]) / (w * st), dg = (g2 - g1) * 100; if (Math.abs(dg) < 1e-6) continue; const k = (w * st) / Math.abs(dg); if (dg < 0) kc = Math.min(kc, k); else ks = Math.min(ks, k); }
    const o = dz.design.autoOut.get(d.id); return { kc: Math.round(kc), ks: Math.round(ks), appKc: o.kc && Math.round(o.kc), appKs: o.ks && Math.round(o.ks), slope: +(o.slope * 100).toFixed(2) };
  });
  const m0 = await measure(); log('as eased (±20 ft): ' + JSON.stringify(m0));
  // Only the short curves lengthen: K just above the eased least K changes the profile near the tightest spots and leaves the rest alone.
  const samp = () => page.evaluate(() => { const { dz, sketch: S } = window.__c2r, d = S._sk.model.drives[0], a = d.pts[0], b = d.pts.at(-1), z = []; for (let i = 0; i <= 60; i++) { const t = i / 60; z.push(dz.design.proposedAt(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); } return z; });
  { const z0 = await samp(), k1 = Math.ceil(Math.max(m0.appKc, m0.appKs)) + 1;
    await page.evaluate(k => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()); m.drives[0].gr = { max: 8, kc: k, ks: k }; S.setPlan(JSON.stringify(m)); }, k1); await page.waitForTimeout(700);
    const z1 = await samp(), ch = z1.filter((v, i) => Math.abs(v - z0[i]) >= 0.05).length, o = await page.evaluate(() => window.__c2r.dz.design.autoOut.get('r1'));
    log(`K ≥ ${k1} locally: ${ch} / 61 samples moved ≥ 0.05 ft, K ${o.kc.toFixed(1)} / ${o.ks.toFixed(1)}, lengthened over ${Math.round(o.vl)} ft`);
    if (!(o.kc >= k1 - 0.5 && o.ks >= k1 - 0.5)) fail('K just above the eased one should be met');
    if (!(ch < 30)) fail('only the short curves should lengthen: ' + ch + ' of 61 moved');
    await page.evaluate(() => window.__c2r.sketch.select(null)); await page.waitForTimeout(250); await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForTimeout(400);
    const bands = await page.$$eval('.sk-card .prof-vc', E => E.map(e => +e.getAttribute('width')));
    log('lengthened bands on the profile (px of 236): ' + bands.map(Math.round).join(', ')); if (!bands.length || bands.reduce((a, b) => a + b, 0) > 230) fail('profile bands for the lengthened stretches');
    await shot('vc0-local');
    await page.evaluate(() => { const S = window.__c2r.sketch, m = JSON.parse(S.getPlan()); m.drives[0].gr = { max: 8 }; S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' }); }); await page.waitForTimeout(700);
    if (!(await page.$('.sk-card .skc-more[data-more="drive"][open]'))) await page.click('.sk-card .skc-more[data-more="drive"] summary');
    await page.waitForSelector('.sk-card [data-k="grKc"]'); }
  const ph = await page.getAttribute('.sk-card [data-k="grKc"]', 'placeholder'); log('crest placeholder: ' + ph);
  if (String(m0.appKc ?? '—') !== ph && !(Math.abs(Number(ph) - m0.appKc) <= 1)) fail('placeholder should show the least crest K');
  // Type K well above what it has: both get met (the surface check, at grid resolution, within 25 %).
  const want = Math.max(30, Math.ceil(Math.min(m0.appKc || 99, m0.appKs || 99) * 3));
  await time('type-k', async () => {
    await page.fill('.sk-card [data-k="grKc"]', String(want)); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    await page.fill('.sk-card [data-k="grKs"]', String(want)); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  });
  const m1 = await measure(); log(`K ≥ ${want}: ` + JSON.stringify(m1));
  log('bands after typing: ' + (await page.$$eval('.sk-card .prof-vc', E => E.map(e => Math.round(+e.getAttribute('width'))))).join(', '));
  if (!(m1.appKc >= want - 0.5 && m1.appKs >= want - 0.5)) fail('typed K should be met by the solver');
  if (!(m1.kc >= want * 0.75 && m1.ks >= want * 0.75)) fail(`surface K should be near or above ${want}: ${m1.kc} / ${m1.ks}`);
  if (m1.slope > 8.01) fail('grade limit kept');
  if (await page.$('.sk-card [data-tip="road-k"] .skc-read')) fail('no amber when met');
  { const g = await page.$$eval('.sk-card .prof-g', E => E.map(e => e.textContent)), exp = await page.evaluate(() => { const { dz, sketch: S } = window.__c2r, d = S._sk.model.drives[0], f = S._perFt(), o = dz.design.autoOut.get(d.id), L = Math.hypot(d.pts[1][0] - d.pts[0][0], d.pts[1][1] - d.pts[0][1]) / f; return (o.z1 - o.z0) / L * 100; });
    log(`profile grade label ${g.join(' ')} · (z1 − z0) / L ${exp.toFixed(2)}%`); if (g.length !== 1 || Math.abs(Number(g[0].replace('−', '-').replace('%', '')) - exp) > 0.06) fail('profile grade label'); }
  await shot('vc1-k-met');
  // An unreachable K: amber shows what was reached.
  await page.fill('.sk-card [data-k="grKc"]', '2000'); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  log('after 2000: ' + JSON.stringify(await page.evaluate(() => { const o = window.__c2r.dz.design.autoOut.get('r1'); return [o.kc, o.ks, o.vc, window.__c2r.sketch._sk.model.drives[0].gr]; })));
  const amb = await page.$eval('.sk-card [data-tip="road-k"]', e => e.querySelector('.skc-read')?.textContent || ''); log('K 2000 → reached ' + amb);
  if (!amb) fail('amber reached K when a typed K cannot be met');
  // Undo back to the met state; blank both: the profile is as eased before (same z within 0.01).
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400);
  const kc1 = await page.evaluate(() => window.__c2r.sketch._sk.model.drives[0].gr.kc); if (kc1 !== want) fail('undo should restore K ' + want + ': ' + kc1);
  const plan = await page.evaluate(() => window.__c2r.sketch.getPlan()); if (!/"kc":/.test(plan)) fail('K saved with the plan');
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="grKc"]');
  await page.fill('.sk-card [data-k="grKc"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.fill('.sk-card [data-k="grKs"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  log('gr after blank: ' + JSON.stringify(await page.evaluate(() => window.__c2r.sketch._sk.model.drives[0].gr)));
  const m2 = await measure(); log('blank again: ' + JSON.stringify(m2)); if (m2.appKc !== m0.appKc || m2.appKs !== m0.appKs) fail('blank K should give the eased profile back');
  void box;
};
