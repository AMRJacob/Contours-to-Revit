// Group selection in Planning: Shift+click homes and a tree into a group, drag the group (every member moves by the same
// distance), typed move 20<90 (20 ft north), turn 90° about the extent's centre, nudge with arrows, retype the homes, phase,
// copy (Alt+drag and the Copy button), Shift+drag a box, a road's row homes stay out, delete, undo, Esc ends the group.
module.exports = async ({ page, shot, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const st = () => page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), M = S.model, c = P => [P.reduce((a, p) => a + p[0], 0) / P.length / f, P.reduce((a, p) => a + p[1], 0) / P.length / f];
    return { homes: M.masses.map(m => ({ id: m.id, c: c(m.prm.pts), t: m.home, ph: m.ph || 1, rd: !!m.rd })), trees: M.trees.map(t => ({ id: t.id, c: [t.pts[0][0] / f, t.pts[0][1] / f] })), multi: (S._sk.multi || []).length, card: !document.querySelector('.sk-card')?.hidden && document.querySelector('.sk-card')?.textContent || '' };
  });
  await page.click('.mode[data-mode="planning"]'); await page.waitForTimeout(200);
  // Three homes and a tree, by hand.
  await page.keyboard.press('h');
  const H = [[cx - 120, cy - 60], [cx - 40, cy - 60], [cx + 40, cy - 60]];
  for (const [x, y] of H) { await page.mouse.move(x, y); await page.mouse.click(x, y); }
  await page.keyboard.press('Escape'); await page.keyboard.press('t'); await page.mouse.move(cx - 40, cy + 30); await page.mouse.click(cx - 40, cy + 30); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.keyboard.press('v');
  const s0 = await st(); log(`placed: ${s0.homes.length} homes, ${s0.trees.length} tree`);
  // Group by Shift+click.
  const t0 = Date.now();
  await page.mouse.click(...H[0]); await page.keyboard.down('Shift'); await page.mouse.click(...H[1]); await page.mouse.click(...H[2]); await page.mouse.click(cx - 40, cy + 30); await page.keyboard.up('Shift'); await page.waitForTimeout(150);
  timings['group-shift-click-4'] = Date.now() - t0;
  let s = await st(); log(`group: ${s.multi} · card "${s.card.replace(/\s+/g, ' ').trim().slice(0, 80)}"`);
  if (s.multi !== 4) fail('Shift+click builds a group of 4'); if (!/4 selected/.test(s.card) || !/3 homes/.test(s.card) || !/1 tree/.test(s.card)) fail('the group card names what is in it');
  await shot('g1-group');
  // Drag one member: all move by the same amount.
  const t1 = Date.now();
  await page.mouse.move(...H[1]); await page.mouse.down(); await page.mouse.move(H[1][0] + 30, H[1][1] + 40, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150);
  timings['group-drag'] = Date.now() - t1;
  const s1 = await st(), d = (a, b) => [b.c[0] - a.c[0], b.c[1] - a.c[1]];
  const D = [...s0.homes.map((h, i) => d(h, s1.homes[i])), d(s0.trees[0], s1.trees[0])];
  log('moved by (ft): ' + D.map(v => v.map(x => x.toFixed(2)).join(',')).join(' | '));
  if (Math.hypot(...D[0]) < 5 || D.some(v => Math.hypot(v[0] - D[0][0], v[1] - D[0][1]) > 0.01)) fail('every member moves by the same distance');
  if (s1.multi !== 4) fail('the group stays after a drag');
  // A length typed right after the drag (Enter): the move becomes exactly that far, the same way.
  await page.keyboard.type('50'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  const s1b = await st(), D1 = d(s0.homes[0], s1b.homes[0]), u = [D[0][0] / Math.hypot(...D[0]), D[0][1] / Math.hypot(...D[0])];
  log(`typed 50 after the drag → moved ${Math.hypot(...D1).toFixed(3)} ft, same way ${(D1[0] * u[0] + D1[1] * u[1]).toFixed(3)}`);
  if (Math.abs(Math.hypot(...D1) - 50) > 0.01 || Math.abs(D1[0] * u[0] + D1[1] * u[1] - 50) > 0.01) fail('a length typed after a group drag sets the move');
  if (Math.hypot(d(s0.trees[0], s1b.trees[0])[0] - D1[0], d(s0.trees[0], s1b.trees[0])[1] - D1[1]) > 0.01) fail('the whole group takes the typed move');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  const s1c = await st(); if (Math.hypot(...d(s0.homes[0], s1c.homes[0])) > 0.01) fail('one undo takes back the drag and its typed length');
  await page.keyboard.press('Control+y'); await page.waitForTimeout(150);
  Object.assign(s1, await st());
  // Typed move 20<90: 20 ft north.
  await page.fill('.sk-card [data-g="mv"]', '20<90'); await page.press('.sk-card [data-g="mv"]', 'Enter'); await page.waitForTimeout(150);
  const s2 = await st(), m2 = d(s1.homes[0], s2.homes[0]); log('typed 20<90 → ' + m2.map(x => x.toFixed(3)).join(','));
  if (Math.abs(m2[0]) > 0.01 || Math.abs(m2[1] - 20) > 0.01) fail('typed move 20<90 moves 20 ft north');
  // Arrows nudge 1 ft, Shift 10 ft.
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown'); await page.waitForTimeout(120);
  const s3 = await st(), m3 = d(s2.homes[0], s3.homes[0]); log('nudge → ' + m3.map(x => x.toFixed(3)).join(','));
  if (Math.abs(m3[0] - 1) > 0.01 || Math.abs(m3[1] + 10) > 0.01) fail('arrow nudges: 1 ft east, 10 ft south');
  // Turn 90° (typed): distances between members kept, centre of the extent kept.
  const ext = S => { const P = [...S.homes.map(h => h.c), ...S.trees.map(t => t.c)]; return P; };
  await page.fill('.sk-card [data-g="ra"]', '90'); await page.press('.sk-card [data-g="ra"]', 'Enter'); await page.waitForTimeout(150);
  const s4 = await st(), A = ext(s3), B = ext(s4), dist = (P, i, j) => Math.hypot(P[i][0] - P[j][0], P[i][1] - P[j][1]);
  const kept = [[0, 1], [0, 3], [2, 3]].every(([i, j]) => Math.abs(dist(A, i, j) - dist(B, i, j)) < 0.01);
  const v0 = [A[1][0] - A[0][0], A[1][1] - A[0][1]], v1 = [B[1][0] - B[0][0], B[1][1] - B[0][1]], turn = Math.atan2(v0[0] * v1[1] - v0[1] * v1[0], v0[0] * v1[0] + v0[1] * v1[1]) * 180 / Math.PI;
  log(`turned ${turn.toFixed(2)}°, spacing kept ${kept}`); if (!kept || Math.abs(turn - 90) > 0.05) fail('typed turn 90° keeps the spacing and turns the group');
  await shot('g2-turned');
  // Retype the homes and set the phase.
  await page.click('.sk-card [data-g="ht"][data-ht="B"]'); await page.waitForTimeout(150);
  await page.click('.sk-card [data-g="ph"][data-ph="2"]'); await page.waitForTimeout(150);
  const s5 = await st(); log('types ' + s5.homes.map(h => h.t).join('') + ' · phases ' + s5.homes.map(h => h.ph).join(''));
  if (s5.homes.some(h => h.t !== 'B')) fail('the homes take type B'); if (s5.homes.some(h => h.ph !== 2)) fail('the group takes phase 2');
  if (s5.homes.some((h, i) => Math.hypot(h.c[0] - s4.homes[i].c[0], h.c[1] - s4.homes[i].c[1]) > 0.01)) fail('retyping keeps each home where it was');
  // Group totals: floor area of its homes; no cost shown until he has entered one, then his total.
  const gs0 = await page.$eval('.sk-card', e => e.textContent.replace(/\s+/g, ' '));
  const gfa = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return S.model.masses.reduce((a, m) => { const P = m.prm.pts; return a + Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) * Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1]) / f / f * (m.prm.floors || 1); }, 0); });
  log(`group totals: "${(gs0.match(/[\d,]+ sf floor[^M]*/) || [''])[0]}" · footprints × floors ${gfa.toFixed(0)} sf`);
  if (!gs0.includes(`${Math.round(gfa).toLocaleString()} sf floor`)) fail('group floor area = the homes\' footprints × floors'); if (/\$/.test(gs0)) fail('no cost shown before he enters one');
  const qk = await page.evaluate(() => { const S = window.__c2r.sketch, q = S.quantities(); const c = {}; for (const r of q) c[r.key] = 2; S.setCosts(c, 10); return q.filter(r => r.ph[2]).reduce((a, r) => a + r.ph[2] * 2, 0) * 1.1; });
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(150);
  const gs1 = await page.$eval('.sk-card', e => e.textContent.replace(/\s+/g, ' ')), cost = Number(((gs1.match(/\$([\d,]+)/) || [])[1] || '').replace(/,/g, ''));
  log(`with his costs (2 / unit, 10 %): card $${cost} · phase-2 items in the take-off × 2 × 1.1 = ${qk.toFixed(0)}`); if (!cost || Math.abs(cost - qk) > 1) fail('group cost = his costs on the group\'s quantities, with contingency');
  await page.evaluate(() => window.__c2r.sketch.setCosts({}, null));
  // Copy (button): four more items, the copy is the group.
  await page.click('.sk-card [data-g="dup"]'); await page.waitForTimeout(150);
  const s6 = await st(); log(`after Copy: ${s6.homes.length} homes, ${s6.trees.length} trees, group ${s6.multi}`);
  if (s6.homes.length !== 6 || s6.trees.length !== 2 || s6.multi !== 4) fail('Copy duplicates the group and selects the copy');
  // Copies at a spacing: 2 more of the 4-item group at 100 ft east — the group then holds all 12.
  { const before = await st(), ids = new Set(before.homes.map(h => h.id));
    await page.evaluate(() => document.querySelector('.sk-card [data-more="garr"] summary')?.click()); await page.waitForTimeout(80);
    await page.fill('.sk-card [data-g="cn"]', '2'); await page.fill('.sk-card [data-g="cd"]', '100<0'); await page.press('.sk-card [data-g="cd"]', 'Enter'); await page.waitForTimeout(200);
    const aft = await st(), made = aft.homes.filter(h => !ids.has(h.id)), src = before.homes.slice(-3);
    const offs = made.map(h => { const o = src.find(q => Math.abs(q.c[1] - h.c[1]) < 0.01 && [100, 200].some(k => Math.abs(h.c[0] - q.c[0] - k) < 0.01)); return o ? Math.round(h.c[0] - o.c[0]) : null; });
    log(`copies at 100 ft: ${made.length} new homes, offsets ${offs.join(',')} · group ${aft.multi}`);
    if (made.length !== 6 || offs.some(v => v == null) || offs.filter(v => v === 100).length !== 3 || aft.multi !== 12 || aft.trees.length !== 4) fail('2 copies of the group at 100 ft, all in the group');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150); if ((await st()).homes.length !== before.homes.length) fail('one undo takes back the copies');
    await page.mouse.click(...H[0]); await page.waitForTimeout(80); await page.keyboard.press('Escape');
    const ids2 = before.homes.slice(-3).map(h => h.id), tr = before.trees.at(-1).id;
    await page.evaluate(([ids, tr]) => { const S = window.__c2r.sketch._sk; S.multi = [...ids.map(id => ({ kind: 'mass', id })), { kind: 'tree', id: tr }]; }, [ids2, tr]);
  }
  // Alt+drag a member: another copy.
  const P = await page.evaluate(() => { const S = window.__c2r.sketch, m = S.model.masses.at(-1), P = m.prm.pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; return S._scr ? S._scr(c) : null; });
  if (P) {
    const q = [box.x + P[0], box.y + P[1]];
    await page.keyboard.down('Alt'); await page.mouse.move(...q); await page.mouse.down(); await page.mouse.move(q[0] + 60, q[1] + 10, { steps: 5 }); await page.mouse.up(); await page.keyboard.up('Alt'); await page.waitForTimeout(150);
    const s7 = await st(); log(`after Alt+drag: ${s7.homes.length} homes`); if (s7.homes.length !== 9) fail('Alt+drag copies the group');
    await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
    if ((await st()).homes.length !== 6) fail('undo the Alt+drag copy');
  } else log('(no _scr hook: Alt+drag skipped)');
  // Esc ends the group; Shift+drag a box over all of it.
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);
  if ((await st()).multi) fail('Esc ends the group');
  { const h0 = (await st()).homes[0], q = await page.evaluate(id => { const S = window.__c2r.sketch, m = S.model.masses.find(x => x.id === id), P = m.prm.pts; return S._scr([(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]); }, h0.id);
    await page.mouse.move(box.x + q[0], box.y + q[1]); await page.mouse.down(); await page.mouse.move(box.x + q[0], box.y + q[1] - 40, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(100);
    await page.keyboard.type("25'"); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
    const h1 = (await st()).homes.find(h => h.id === h0.id), m = [h1.c[0] - h0.c[0], h1.c[1] - h0.c[1]]; log(`one home dragged up, typed 25' → moved ${m.map(x => x.toFixed(3)).join(',')}`);
    if (Math.abs(Math.hypot(...m) - 25) > 0.01 || m[1] < 24.9) fail('a length typed after dragging one home sets its move'); }
  // A road with a row of homes: its row homes stay out of a box (they come with the road).
  await page.keyboard.press('d'); await page.mouse.click(cx - 250, cy + 150); await page.mouse.dblclick(cx + 250, cy + 150); await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx + 100, cy + 150); await page.waitForTimeout(200);
  await page.evaluate(() => document.querySelector('.sk-card [data-more="rows"] summary')?.click()); await page.waitForTimeout(100);
  const al = await page.evaluate(() => { const b = document.querySelector('.sk-card [data-k="along"][data-side="LR"]'); b?.click(); return [window.__c2r.sketch.model.drives.length, !!b]; }); await page.waitForTimeout(250); log('road drawn, rows button: ' + JSON.stringify(al));
  await page.keyboard.press('Escape');
  const rows = (await st()).homes.filter(h => h.rd).length; log(`road rows: ${rows} homes`);
  const t2 = Date.now();
  await page.mouse.move(box.x + 140, box.y + 70); await page.keyboard.down('Shift'); await page.mouse.down(); await page.mouse.move(box.x + box.width - 260, box.y + box.height - 80, { steps: 8 }); await page.mouse.up(); await page.keyboard.up('Shift'); await page.waitForTimeout(150);
  timings['group-box'] = Date.now() - t2;
  const g = await page.evaluate(() => (window.__c2r.sketch._sk.multi || []).map(s => s.kind + (window.__c2r.sketch.model.masses.find(m => m.id === s.id)?.rd ? '-row' : '')));
  log('box took in: ' + JSON.stringify(g.reduce((a, k) => ((a[k] = (a[k] || 0) + 1), a), {})));
  if (g.includes('mass-row')) fail('row homes stay out of a group'); if (!g.includes('drive') || g.filter(k => k === 'mass').length !== 6 || g.filter(k => k === 'tree').length !== 2) fail('the box takes in the road, 6 homes and 2 trees');
  await shot('g3-box');
  // Move the box group: the road's row homes follow the road.
  const r0 = await st();
  await page.fill('.sk-card [data-g="mv"]', '30<0'); await page.press('.sk-card [data-g="mv"]', 'Enter'); await page.waitForTimeout(250);
  const r1 = await st(), rowsMoved = r1.homes.filter(h => h.rd).map(h => { const o = r0.homes.find(x => x.id === h.id); return o ? h.c[0] - o.c[0] : null; }).filter(v => v != null);
  log(`row homes after 30<0: ${rowsMoved.length} kept, moved east ${rowsMoved.length ? rowsMoved[0].toFixed(2) : '-'} ft`);
  if (rows && (!rowsMoved.length || rowsMoved.some(v => Math.abs(v - 30) > 0.5))) fail('row homes follow their road when the group moves');
  // Delete the group, undo brings it back.
  await page.keyboard.press('Delete'); await page.waitForTimeout(150);
  const s8 = await st(); log(`after Del: ${s8.homes.length} homes, ${s8.trees.length} trees`); if (s8.homes.length || s8.trees.length) fail('Del deletes the group');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(200);
  const s9 = await st(); if (s9.homes.length !== r1.homes.length || s9.trees.length !== 2) fail('undo the delete');
  // A selected area's edge dimension over a small home: a click on the home selects the home (not the dimension box).
  await page.keyboard.press('Escape'); await page.keyboard.press('j'); await page.mouse.move(cx - 200, cy - 220); await page.mouse.down(); await page.mouse.move(cx - 60, cy - 140, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx - 130, cy - 180); await page.waitForTimeout(150);
  const lab = await page.evaluate(() => (window.__c2r.sketch._sk.edgeDims || []).map(d => [d.x, d.y]));
  if (lab.length) {
    const [lx, ly] = lab[0];
    await page.keyboard.press('h'); await page.mouse.move(box.x + lx, box.y + ly); await page.mouse.click(box.x + lx, box.y + ly); await page.keyboard.press('Escape'); await page.keyboard.press('v');
    await page.mouse.click(cx - 130, cy - 180); await page.waitForTimeout(150);
    const lab2 = await page.evaluate(() => (window.__c2r.sketch._sk.edgeDims || []).map(d => [d.x, d.y]));
    await page.mouse.click(box.x + lab2[0][0], box.y + lab2[0][1]); await page.waitForTimeout(150);
    const r = await page.evaluate(() => { const S = window.__c2r.sketch._sk, m = window.__c2r.sketch.model.masses.find(q => q.id === S.sel?.id); return { kind: S.sel?.kind, home: !!m?.home, dpop: !document.querySelector('.sk-dpop')?.hidden && !!document.querySelector('.sk-dpop') }; });
    log('click on a home under the area\'s dimension: ' + JSON.stringify(r)); if (r.kind !== 'mass' || !r.home) fail('a home under a dimension label takes the click');
    await page.keyboard.press('Escape'); await page.mouse.click(cx - 130, cy - 180); await page.waitForTimeout(100); await page.keyboard.press('Tab'); await page.waitForTimeout(100);
    const tab = await page.evaluate(() => { const e = document.activeElement; return e?.tagName; }); log('Tab still opens the dimension: ' + tab); if (tab !== 'INPUT') fail('Tab opens the dimension');
    await page.keyboard.press('Escape');
  } else fail('the selected area shows edge dimensions');
  // Shift+click into a pair of plain blocks still gives join / intersect / cut.
  await page.keyboard.press('Escape'); await page.click('.mode[data-mode="sketch"]'); await page.waitForTimeout(150);
  await page.keyboard.press('m'); await page.mouse.move(cx + 200, cy - 200); await page.mouse.down(); await page.mouse.move(cx + 260, cy - 160, { steps: 4 }); await page.mouse.up();
  await page.keyboard.press('m'); await page.mouse.move(cx + 240, cy - 190); await page.mouse.down(); await page.mouse.move(cx + 300, cy - 150, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx + 210, cy - 175); await page.keyboard.down('Shift'); await page.mouse.click(cx + 290, cy - 160); await page.keyboard.up('Shift'); await page.waitForTimeout(150);
  const bool = await page.evaluate(() => !!document.querySelector('.sk-card [data-k="bool-join"]')); log('two blocks: join card ' + bool); if (!bool) fail('Shift+click on a second plain block keeps join / intersect / cut');
};
