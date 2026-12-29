// Sketch and Planning tabs: two toolsets over one drawing. Each bar holds its own tools, a key for the other tab's tool
// goes there, selection survives the switch, a drive's card is short in Sketch, the tab is kept by undo and a project.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  const tab = () => page.evaluate(() => ({ tab: document.querySelector('.mode.active').dataset.mode, body: document.body.dataset.mode, tool: window.__c2r.sketch.tool, title: document.querySelector('#step-sketch .st-title').textContent, sel: window.__c2r.sketch._sk.sel?.kind || null }));
  const go = async t => { await page.click(`.mode[data-mode="${t}"]`); await page.waitForTimeout(200); };
  const bar = () => page.$$eval('.m-bar:not([hidden]) > .sk-tool', bs => bs.map(b => b.dataset.tool));
  const names = () => page.$$eval('.m-bar:not([hidden]) > .sk-tool span', bs => bs.map(b => b.textContent).join(' · '));
  const all = await page.evaluate(() => window.__c2r.sketch.toolList().map(t => t.id));

  await go('sketch'); const S = await bar(); log(`sketch ${S.length}: ${await names()}`); await shot('p1-sketch');
  await go('planning'); const P = await bar(); log(`planning ${P.length}: ${await names()}`); await shot('p2-planning');
  for (const id of all) if (!S.includes(id) && !P.includes(id)) fail('tool on neither bar: ' + id);
  let s = await tab(); if (s.tab !== 'planning' || s.body !== 'planning' || s.title !== 'Planning') fail('planning tab state ' + JSON.stringify(s));

  // Keys hop to the tab that has the tool; a tool on both bars stays put.
  for (const [from, k, want, tool] of [['sketch', 'h', 'planning', 'home'], ['sketch', 'n', 'planning', 'util'], ['sketch', 'y', 'planning', 'bound'], ['planning', 'u', 'sketch', 'push'], ['planning', 'i', 'sketch', 'island'], ['sketch', 'd', 'sketch', 'drive'], ['planning', 'd', 'planning', 'drive'], ['design', 'h', 'planning', 'home'], ['design', 'l', 'sketch', 'pen']]) {
    await go(from); await page.keyboard.press(k); await page.waitForTimeout(150); s = await tab();
    if (s.tab !== want || s.tool !== tool) fail(`key ${k} from ${from}: ${s.tab}/${s.tool}, want ${want}/${tool}`);
    const lit = await page.$$eval('.m-bar:not([hidden]) > .sk-tool.on', b => b.map(x => x.dataset.tool).join()); if (lit !== tool) fail(`lit tool ${lit}, want ${tool}`);
  }
  // From Site design, a tool on both bars opens in whichever of the two was used last.
  await go('planning'); await go('design'); await page.keyboard.press('d'); await page.waitForTimeout(150); if ((await tab()).tab !== 'planning') fail('shared tool did not return to Planning');
  await go('sketch'); await go('design'); await page.keyboard.press('d'); await page.waitForTimeout(150); if ((await tab()).tab !== 'sketch') fail('shared tool did not return to Sketch');

  // A road drawn in Planning: full card there, short card in Sketch, still selected after the switch.
  await go('planning'); await page.keyboard.press('d'); await drag(cx - 200, cy, cx + 100, cy + 10); await page.keyboard.press('Enter'); await page.keyboard.press('v');
  await page.evaluate(() => { const k = window.__c2r.sketch; k.select({ kind: 'drive', id: k.model.drives[0].id }); }); await page.waitForTimeout(150);
  const rows = () => page.evaluate(() => { const c = document.querySelector('.sk-card:not([hidden])'); return c && { name: c.querySelector('.skc-row span').textContent, homes: !!c.querySelector('[data-more="rows"]'), park: !!c.querySelector('[data-k="pkL"]'), trees: !!c.querySelector('[data-k="stOc"]') }; });
  const r1 = await rows(); await shot('p3-road-planning'); await go('sketch'); const r2 = await rows(); s = await tab(); await shot('p4-road-sketch');
  log('road card: ' + JSON.stringify([r1, r2, s.sel]));
  if (!r1?.homes || !r1.park || !r1.trees || r1.name !== 'Road') fail('planning road card');
  if (!r2 || r2.homes || r2.park || r2.trees || r2.name !== 'Drive' || s.sel !== 'drive') fail('sketch drive card');
  // A road that has parking along it keeps that row in Sketch.
  await go('planning'); await page.selectOption('.sk-card [data-k="pkL"]', '90'); await page.waitForTimeout(200); await go('sketch'); const r3 = await rows(); if (!r3?.park || r3.trees) fail('parking row lost in Sketch ' + JSON.stringify(r3));

  // Undo back out of Site design lands on the tab last used.
  await go('planning'); await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.mouse.click(cx + 150, cy - 150); await page.waitForTimeout(200); await go('design');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300); s = await tab(); if (s.tab !== 'planning') fail('undo landed on ' + s.tab);

  // 3D and the Diagram and back.
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); await go('sketch'); await go('planning'); if ((await bar()).join() !== P.join()) fail('3D bar differs'); await shot('p5-planning-3d');
  await page.click('.tab[data-view="map"]'); await go('diagram'); await go('planning'); if ((await bar()).join() !== P.join()) fail('bar after Diagram'); await go('diagram'); await go('sketch'); if ((await bar()).join() !== S.join()) fail('sketch bar after Diagram');

  // A project saved on Planning opens on Planning.
  await go('planning');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('proj-file-save').click())]);
  const J = JSON.stringify(JSON.parse(require('fs').readFileSync(await dl.path(), 'utf8'))); if (!/"mode":"planning"/.test(J)) fail('project file mode');
  const f = await dl.path(); await go('sketch');
  const [ch] = await Promise.all([page.waitForEvent('filechooser'), page.evaluate(() => document.getElementById('proj-file-open').click())]); await ch.setFiles({ name: 'p.json', mimeType: 'application/json', buffer: require('fs').readFileSync(f) });
  await page.waitForTimeout(500); const dont = page.locator('button:visible', { hasText: /^Don.t save$/ }); if (await dont.count()) await dont.first().click();
  await page.waitForFunction(() => document.body.dataset.mode === 'planning', null, { timeout: 40000 }).catch(() => fail('project did not reopen on Planning'));
};
