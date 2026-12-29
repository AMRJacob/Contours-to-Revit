// Woodland edge with trees: the area's Trees count spreads that many trees inside it (plan, 3D, DXF), its crown ⌀ / form apply,
// growth by year (planted ⌀ + ft / yr) shrinks them at an early year, a view across it is blocked, undo, options keep it.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (a, b, c, d) => { await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c, d, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="planning"]');
  await page.keyboard.press('j'); await page.click('[data-ls="wood"]');
  await drag(cx - 60, cy - 120, cx + 100, cy + 0);
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.keyboard.press('v'); await page.mouse.click(cx + 20, cy - 60); await page.waitForTimeout(200);
  const has = await page.$('.sk-card [data-tip="wood-trees"] [data-k="plants"]'); if (!has) { fail('Trees field in the woodland card'); return; }
  const t0 = Date.now();
  await page.fill('.sk-card [data-k="plants"]', '40'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  log(`trees typed: ${Date.now() - t0} ms`);
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch, P = S.model.plants[0], f = S._perFt(); const T = S.trees3d(); const ins = T.filter(t => { let c = false; const Q = P.pts; for (let i = 0, j = Q.length - 1; i < Q.length; j = i++) { const [xi, yi] = Q[i], [xj, yj] = Q[j]; if ((yi > t.y) !== (yj > t.y) && t.x < (xj - xi) * (t.y - yi) / (yj - yi) + xi) c = !c; } return c; }).length;
    return { n: T.length, ins, r: T[0] ? +(T[0].r / f).toFixed(2) : null, form: T[0]?.form, dxf: S.dxfItems().filter(x => x.layer === 'L-PLNT-TREE').length, comp: S.quantities().find(q => q.key === 'woodland.trees')?.qty }; });
  let r = await st(); log('40 trees: ' + JSON.stringify(r));
  if (r.n !== 40 || r.ins !== 40) fail('40 trees, all inside the area');
  if (r.r !== 12.5) fail('25 ft crowns by default');
  if (r.dxf !== 40) fail('40 tree circles in the DXF');
  if (r.comp !== 40) fail('woodland.trees take-off = 40');
  await shot('wd1-plan');
  // Spread: nearest-neighbour spacing should be fairly even (Halton): min NN > 0.3 × mean NN.
  const nn = await page.evaluate(() => { const T = window.__c2r.sketch.trees3d(), f = window.__c2r.sketch._perFt(); const d = T.map((a, i) => Math.min(...T.filter((_, j) => j !== i).map(b => Math.hypot(a.x - b.x, a.y - b.y)))); return { min: Math.min(...d) / f, mean: d.reduce((s, x) => s + x, 0) / d.length / f }; });
  log('spacing: ' + JSON.stringify(nn)); if (!(nn.min > 0.3 * nn.mean)) fail('trees spread evenly');
  // Crown and form.
  await page.fill('.sk-card [data-k="d"]', '30'); await page.keyboard.press('Enter');
  await page.selectOption('.sk-card select[data-k="form"]', 'pine'); await page.waitForTimeout(200);
  r = await st(); log('30 ft pines: ' + JSON.stringify(r)); if (r.r !== 15 || r.form !== 'pine') fail('crown ⌀ and form from the card');
  // Growth by year: planted 6 ft, 2 ft / yr → year 5: 16 ft.
  await page.fill('.sk-card [data-k="d0"]', '6'); await page.keyboard.press('Enter'); await page.fill('.sk-card [data-k="tg"]', '2'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  await page.evaluate(() => window.__c2r.sketch.setYear(5)); await page.waitForTimeout(150);
  r = await st(); log('year 5: ' + JSON.stringify(r)); if (r.r !== 8) fail('16 ft crowns at year 5 (6 + 2 × 5)');
  await page.evaluate(() => window.__c2r.sketch.setYear(null)); await page.waitForTimeout(100);
  // A view across the woodland is blocked by its trees.
  await page.keyboard.press('Escape');
  await page.click('.m-bar:not([hidden]) .sk-tool[data-tool="view"]');
  await drag(cx - 140, cy - 60, cx + 260, cy - 60); await page.waitForTimeout(250);
  const v1 = await page.evaluate(() => window.__c2r.sketch.viewStats()[0]); log('view across the woods: ' + JSON.stringify(v1));
  if (!/woodland/.test(v1?.read || '')) fail('the woodland blocks the view');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  // 3D renders with the trees.
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500);
  await page.evaluate(() => { const S = window.__c2r.sketch, P = S.model.plants[0].pts, c = [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2]; window.__c2r.v3().aim([...c, window.__c2r.dz.design.proposedAt(...c)], 140 * S._perFt(), -25, 35); }); await page.waitForTimeout(500);
  await shot('wd2-3d');
  await page.click('.tab[data-view="map"]'); await page.waitForTimeout(300);
  // Undo back to no trees.
  for (let i = 0; i < 8; i++) await page.keyboard.press('Control+z');
  await page.waitForTimeout(150); r = await st(); log('after undo: ' + JSON.stringify(r));
};
// Species palette (Tree tool): a species with his figures; a tree placed with it and the woodland set to it follow its edits.
module.exports.after = true;
const base = module.exports;
module.exports = async (h) => {
  await base(h);
  const { page, log, errors, shot } = h; const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  for (let i = 0; i < 8; i++) await page.keyboard.press('Control+y');   // trees back
  await page.waitForTimeout(150);
  await page.keyboard.press('Escape'); await page.keyboard.press('t'); await page.waitForTimeout(100);
  const t0 = Date.now();
  await page.click('[data-for="tree"] [data-act="spAdd"]');
  await page.fill('[data-for="tree"] [data-fly="spName"]', 'Willow oak'); await page.keyboard.press('Enter');
  await page.fill('[data-for="tree"] [data-fly="spD"]', '40'); await page.keyboard.press('Enter');
  await page.fill('[data-for="tree"] [data-fly="spH"]', '50'); await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  log(`species named and sized: 4 actions, ${Date.now() - t0} ms`);
  await page.mouse.click(cx - 200, cy + 120); await page.waitForTimeout(150);
  let r = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); const t = S.model.trees.at(-1); return { sp: !!t?.sp, n: S.model.species?.length, r: +(S.trees3d().find(x => Math.abs(x.r / f - 20) < 0.01) ? 20 : 0) }; });
  log('tree with species: ' + JSON.stringify(r)); if (!r.sp || r.n !== 1 || r.r !== 20) fail('a tree placed with the species takes its 40 ft crown');
  // Woodland edge set to the species.
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx + 60, cy - 20); await page.waitForTimeout(200);
  const sid = await page.evaluate(() => window.__c2r.sketch.model.species[0].id);
  log('selected: ' + JSON.stringify(await page.evaluate(() => ({ sel: window.__c2r.sketch._sk.sel, plants: window.__c2r.sketch.model.plants.map(p => [p.ls, p.plants]), card: document.querySelector('.sk-card')?.innerText.slice(0, 120) }))));
  await page.selectOption('.sk-card select[data-k="sp"]', sid); await page.waitForTimeout(200);
  r = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), T = S.trees3d(); return { big: T.filter(x => Math.abs(x.r / f - 20) < 0.01).length, n: T.length, dis: !!document.querySelector('.sk-card [data-tip="wood-trees"] [data-k="d"]')?.disabled }; });
  log('woodland on the species: ' + JSON.stringify(r)); if (r.big !== 41) fail('41 trees at the species\' 40 ft (40 woodland + 1)');
  // Edit the species: every tree follows.
  await page.keyboard.press('Escape'); await page.keyboard.press('t'); await page.click('[data-for="tree"] [data-sp="' + sid + '"]');
  await page.fill('[data-for="tree"] [data-fly="spD"]', '30'); await page.keyboard.press('Enter'); await page.waitForTimeout(150);
  r = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return S.trees3d().filter(x => Math.abs(x.r / f - 15) < 0.01).length; });
  log('after the species edit to 30 ft: ' + r); if (r !== 41) fail('a species edit updates every tree of it');
  await shot('wd3-species');
  // Growth by the species at year 4: planted 8 + 3 / yr = 20 ft.
  await page.fill('[data-for="tree"] [data-fly="spD0"]', '8'); await page.keyboard.press('Enter'); await page.fill('[data-for="tree"] [data-fly="spG"]', '3'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
  await page.evaluate(() => window.__c2r.sketch.setYear(4)); await page.waitForTimeout(100);
  r = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return S.trees3d().filter(x => Math.abs(x.r / f - 10) < 0.01).length; });
  log('year 4, 20 ft crowns: ' + r); if (r !== 41) fail('species growth by year');
  await page.evaluate(() => window.__c2r.sketch.setYear(null));
  // Undo the growth, delete the species: trees keep their 30 ft.
  await page.click('[data-for="tree"] [data-act="spDel"]'); await page.waitForTimeout(150);
  r = await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return { n: S.model.species.length, t: +(S.trees3d().filter(x => Math.abs(x.r / f - 15) < 0.01).length), sp: S.model.trees.some(t => t.sp) }; });
  log('species deleted: ' + JSON.stringify(r)); if (r.n !== 0 || r.sp || r.t < 1) fail('deleting a species keeps the tree\'s size');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(100);
  r = await page.evaluate(() => window.__c2r.sketch.model.species.length); if (r !== 1) fail('undo brings the species back');
};
// Species table CSV: read a file (one name updated, one added), save it back.
const base2 = module.exports;
module.exports = async (h) => {
  await base2(h);
  const { page, log, errors } = h; const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const fs = require('fs'), path = require('path'), f = path.join(h.out || '/tmp', 'species-in.csv');
  const nm = await page.evaluate(() => window.__c2r.sketch.model.species[0]?.name);
  fs.writeFileSync(f, `name,form,crown_ft,height_ft,planted_ft,growth_ft_yr\n${nm},broadleaf,45,55,6,2.5\n"Shortleaf pine, test",pine,30,70,,\n`);
  await page.setInputFiles('[data-for="tree"] [data-fly="spCsvIn"]', f); await page.waitForTimeout(300);
  const r = await page.evaluate(() => window.__c2r.sketch.model.species.map(x => [x.name, x.form, x.d, x.h, x.d0, x.g]));
  log('species after CSV: ' + JSON.stringify(r));
  if (r.length !== 2 || r[0][2] !== 45 || r[0][5] !== 2.5 || r[1][0] !== 'Shortleaf pine, test' || r[1][1] !== 'pine' || r[1][4] !== undefined) fail('CSV in: update one, add one, blanks stay blank');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-for="tree"] [data-act="spCsv"]')]);
  const txt = fs.readFileSync(await dl.path(), 'utf8'); log('CSV out: ' + JSON.stringify(txt));
  if (!txt.includes('"Shortleaf pine, test",pine,30,70,,')) fail('CSV out round-trips');
};
