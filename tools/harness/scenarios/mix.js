// Mixed home types within a road's rows: Ctrl+click a type adds it to the pattern (the rows alternate), a typed pattern (AAB)
// under More sets the order, the rows are spaced for the widest type, a home retyped by hand keeps its type, plain click goes back
// to one type, undo, project round-trip through getPlan / setPlan.
module.exports = async ({ page, shot, log, errors }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f], m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 15, walkL: 5, walkR: 5, pts: [p(-300, 0), p(300, 0)] }];
    S.setPlan(JSON.stringify(m)); const q = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 19, { animate: false });
    const s = window.__c2r.map.getSize(), r = window.__c2r.toScreen(p(0, 0)); window.__c2r.map.panBy([r[0] - s.x / 2, r[1] - s.y / 2], { animate: false }); S.select({ kind: 'drive', id: 'r1' });
  });
  await page.waitForSelector('.sk-card [data-k="along"][data-side="LR"]');
  await page.click('.sk-card [data-k="rowT"][data-ht="A"]'); await page.waitForTimeout(100);
  await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(200);
  const st = () => page.evaluate(() => {
    const M = window.__c2r.sketch._sk.model, d = M.drives[0], T = Object.fromEntries(window.__c2r.sketch._sk.model.homeTypes ? [] : []);
    const seq = s => (d.rows[s]?.ids || []).map(id => M.masses.find(m => m.id === id)?.home).join('');
    // centre-to-centre along the road between neighbours in the left row (ft)
    const f = window.__c2r.sketch._perFt(), cs = (d.rows.L?.cs || []).map(c => c[0]).sort((a, b) => a - b), gaps = cs.slice(1).map((x, i) => Math.round((x - cs[i]) / f * 10) / 10);
    return { L: seq('L'), R: seq('R'), mix: d.rows.L?.mix?.join('') || '', homes: M.masses.filter(m => m.home).length, minGap: gaps.length ? Math.min(...gaps) : 0, pat: document.querySelector('.sk-card [data-k="rowMix"]')?.value ?? null, on: [...document.querySelectorAll('.sk-card [data-k="rowT"].on')].map(e => e.dataset.ht).join('') };
  });
  const types = await page.evaluate(() => [...document.querySelectorAll('.sk-card [data-k="rowT"]')].map(e => [e.dataset.ht, e.title]));
  log('types: ' + JSON.stringify(types));
  const a = await st(); log('type A: ' + JSON.stringify(a));
  if (!a.L || /[^A]/.test(a.L + a.R)) fail('plain row of A');
  // Ctrl+click B: rows alternate A B.
  let t0 = Date.now();
  await page.click('.sk-card [data-k="rowT"][data-ht="B"]', { modifiers: ['Control'] }); await page.waitForTimeout(200);
  const b = await st(); log(`Ctrl+click B (${Date.now() - t0} ms): ` + JSON.stringify(b));
  if (!/^(AB)+A?$/.test(b.L) || !/^(AB)+A?$/.test(b.R) || b.mix !== 'AB' || b.on !== 'AB') fail('Ctrl+click B: A B alternating');
  const wB = await page.evaluate(() => { const S = window.__c2r.sketch; return S.homeTypeOf ? null : null; });
  await shot('x1-mix-AB');
  // Typed pattern AAB under More: every third home is B.
  await page.evaluate(() => { const d = document.querySelector('.sk-card details[data-more="drive"]'); if (d) d.open = true; });
  await page.fill('.sk-card [data-k="rowMix"]', 'aab'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  const c = await st(); log('pattern AAB: ' + JSON.stringify(c));
  if (!/^(AAB)+(A|AA)?$/.test(c.L) || c.mix !== 'AAB') fail('typed pattern AAB');
  // Open lots: AAAA- leaves every fifth place empty (clusters of four).
  await page.fill('.sk-card [data-k="rowMix"]', 'aaaa-'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  const g = await page.evaluate(() => { const M = window.__c2r.sketch._sk.model, d = M.drives[0], f = window.__c2r.sketch._perFt(), cs = d.rows.L.cs.map(c => c[0]).sort((a, b) => a - b), gp = cs.slice(1).map((x, i) => Math.round((x - cs[i]) / f)); return { n: d.rows.L.ids.length, gaps: gp, mix: d.rows.L.mix.join(''), t: d.rows.L.t, types: [...new Set(d.rows.L.ids.map(id => M.masses.find(m => m.id === id)?.home))].join('') }; });
  log('pattern AAAA-: ' + JSON.stringify(g));
  { const big = g.gaps.filter(x => x > 40).length, small = g.gaps.filter(x => x <= 40).length; if (g.mix !== 'AAAA-' || g.types !== 'A' || !(big >= 3) || Math.abs(small - 3 * (big + 1)) > 3) fail('open lots every fifth place'); }
  await shot('x1b-open-lots');
  await page.fill('.sk-card [data-k="rowMix"]', '-'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  { const r = await page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives[0]; return [d.rows.L.t, d.rows.L.mix || null]; }); log('pattern "-" alone: ' + r); if (r[0] !== 'A' || r[1]) fail('a pattern of only open lots is no pattern'); }
  await page.fill('.sk-card [data-k="rowMix"]', 'aab'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  // Spacing: the widest type in the pattern sets the on-centre distance (blank spacing = width + 10).
  const W = await page.evaluate(() => { const o = {}; for (const e of document.querySelectorAll('.sk-card [data-k="rowT"]')) { const m = e.title.match(/([\d.]+) × ([\d.]+) ft/); if (m) o[e.dataset.ht] = +m[1]; } return o; });
  const want = Math.max(W.A, W.B) + 10; log(`widths ${JSON.stringify(W)} → spacing ≥ ${want}, min gap ${c.minGap}`);
  if (c.minGap < want - 0.5) fail(`rows spaced for the widest type: ${c.minGap} < ${want}`);
  // A home retyped by hand keeps its type when the road moves.
  await page.keyboard.press('Escape');
  const hand = await page.evaluate(() => { const M = window.__c2r.sketch._sk.model, d = M.drives[0], m = M.masses.find(q => q.id === d.rows.L.ids[0]); m.home = 'C'; d.pts = d.pts.map(p => [p[0], p[1] + 2 * window.__c2r.sketch._perFt()]); window.__c2r.sketch.setPlan(window.__c2r.sketch.getPlan()); return d.rows.L.ids[0]; });
  await page.waitForTimeout(250);
  const h = await page.evaluate(id => { const M = window.__c2r.sketch._sk.model, d = M.drives[0]; return { first: M.masses.find(q => q.id === d.rows.L.ids[0])?.home, same: d.rows.L.ids[0] === id, L: d.rows.L.ids.map(i => M.masses.find(m => m.id === i)?.home).join('') }; }, hand);
  log('hand-retyped home after the road moved: ' + JSON.stringify(h)); if (h.first !== 'C') fail('a home retyped by hand keeps its type');
  // Project round-trip keeps the pattern.
  const rt = await page.evaluate(() => { const S = window.__c2r.sketch, j = S.getPlan(); S.setPlan(j); return S._sk.model.drives[0].rows.L.mix?.join(''); });
  log('round-trip pattern: ' + rt); if (rt !== 'AAB') fail('pattern kept in the project');
  // Plain click C: one type again; undo goes back to the pattern.
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="rowT"][data-ht="C"]');
  await page.click('.sk-card [data-k="rowT"][data-ht="C"]'); await page.waitForTimeout(200);
  const d = await st(); log('plain click C: ' + JSON.stringify(d)); if (/[^C]/.test(d.L + d.R) || d.mix) fail('plain click: one type');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  const u = await st(); log('undo: ' + JSON.stringify(u)); if (u.mix !== 'AAB') fail('undo back to the pattern');
  // Ctrl+click B again takes B out: back to a plain A row.
  await page.evaluate(() => window.__c2r.sketch.select({ kind: 'drive', id: 'r1' })); await page.waitForSelector('.sk-card [data-k="rowT"][data-ht="B"]');
  await page.click('.sk-card [data-k="rowT"][data-ht="B"]', { modifiers: ['Control'] }); await page.waitForTimeout(200);
  const e = await st(); log('Ctrl+click B again: ' + JSON.stringify(e)); if (e.mix || /[^A]/.test(e.L.slice(1) + e.R)) fail('Ctrl+click again takes the type out');
  await shot('x2-mix-off');
};
