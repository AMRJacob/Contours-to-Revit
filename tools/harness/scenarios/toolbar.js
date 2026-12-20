// One grouped map toolbar: every Site design + Sketch tool reachable from either mode, one key map with no
// duplicate letters, keys switch mode, Brush cycles, Pond draws a pad that is a pond.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  const state = () => page.evaluate(() => ({ mode: window.__c2r.dz.mode, dz: window.__c2r.dz.tool, sk: window.__c2r.sketch.tool, pond: !!window.__c2r.dz.pondTool }));
  await page.click('.mode[data-mode="sketch"]'); await page.waitForTimeout(300);
  const bar = async () => page.$$eval('.m-bar:not([hidden]) > .sk-tool', bs => bs.map(b => ({ id: b.dataset.tool || b.dataset.xtool, mode: b.dataset.xmode || '', key: b.querySelector('kbd')?.textContent, label: b.querySelector('span')?.textContent })));
  const A = await bar();
  log('sketch bar: ' + A.map(b => `${b.key} ${b.label}`).join(' · '));
  const keys = A.map(b => b.key); const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  if (dup.length) fail('duplicate keys: ' + dup.join(','));
  await page.click('.mode[data-mode="design"]'); await page.waitForTimeout(400);
  const B = await bar();
  if (A.map(b => b.key).join() !== B.map(b => b.key).join()) fail('design bar layout differs from sketch bar');
  const hb = await page.$eval('.m-bar:not([hidden])', e => e.getBoundingClientRect().height);
  log(`bar height ${Math.round(hb)} px, ${A.length} tools`);
  // Every key from either mode lands on its tool and mode.
  const want = { B: ['design', 'raise'], G: ['design', 'slope'], W: ['design', 'wall'], P: ['design', 'pad'], O: ['design', 'pad'], S: ['design', 'swale'], X: ['design', 'trees'], C: ['design', 'bldgs'],
    D: ['sketch', 'drive'], F: ['sketch', 'radius'], E: ['sketch', 'walk'], K: ['sketch', 'lot'], I: ['sketch', 'island'], H: ['sketch', 'home'], M: ['sketch', 'mass'], L: ['sketch', 'pen'], A: ['sketch', 'point'], U: ['sketch', 'push'], Q: ['sketch', 'slope'], J: ['sketch', 'plant'], T: ['sketch', 'tree'], N: ['sketch', 'util'] };
  const sw = [];
  for (const [k, [m, t]] of Object.entries(want)) {
    await page.click('.mode[data-mode="' + (m === 'design' ? 'sketch' : 'design') + '"]'); await page.waitForTimeout(150);
    const t0 = Date.now(); await page.keyboard.press(k.toLowerCase()); await page.waitForTimeout(120); sw.push(Date.now() - t0 - 120);
    const s = await state();
    const got = s.mode === 'design' ? s.dz : s.sk;
    if (s.mode !== m || got !== t) fail(`key ${k}: got ${s.mode}/${got}, want ${m}/${t}`);
  }
  log('cross-mode key switch (ms, excl. wait): median ' + sw.sort((a, b) => a - b)[sw.length >> 1]);
  // Brush cycles Raise → Lower → Flatten → Smooth.
  await page.keyboard.press('v'); await page.keyboard.press('b');
  const seq = [];
  for (let i = 0; i < 4; i++) { seq.push((await state()).dz); await page.keyboard.press('b'); }
  log('brush cycle: ' + seq.join(' → '));
  if (seq.join() !== 'raise,lower,flatten,smooth') fail('brush cycle wrong: ' + seq.join());
  await page.click('.dz-bkind [data-bk="flatten"]'); if ((await state()).dz !== 'flatten') fail('brush kind chip');
  const bl = await page.$eval('.dz-bar [data-tool="brush"] span', e => e.textContent); if (bl !== 'Flatten') fail('brush label ' + bl);
  // Proxy click from Sketch: Pond → a pad that is a pond.
  await page.click('.mode[data-mode="sketch"]'); await page.waitForTimeout(200);
  await page.click('.m-bar:not([hidden]) [data-xtool="pond"]'); await page.waitForTimeout(300);
  const s2 = await state(); if (s2.mode !== 'design' || s2.dz !== 'pad' || !s2.pond) fail('pond proxy: ' + JSON.stringify(s2));
  await drag(cx + 60, cy + 60, cx + 120, cy + 110); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const pf = await page.evaluate(() => window.__c2r.dz.design.features.at(-1)?.p.pond);
  if (!pf) fail('pond tool drew a pad that is not a pond');
  await shot('30-toolbar-design');
  // Proxy click from Site design: Home → Sketch home tool.
  await page.click('.m-bar:not([hidden]) [data-xtool="home"]'); await page.waitForTimeout(300);
  const s3 = await state(); if (s3.mode !== 'sketch' || s3.sk !== 'home') fail('home proxy: ' + JSON.stringify(s3));
  await shot('31-toolbar-sketch');
  // One undo history across modes: pad (grading) then a home (sketch); Ctrl+Z twice undoes both, switching mode.
  const cnt = () => page.evaluate(() => ({ mode: window.__c2r.dz.mode, pads: window.__c2r.dz.design.features.length, homes: window.__c2r.sketch._sk.model.masses.length }));
  await page.keyboard.press('p'); await drag(cx - 200, cy - 150, cx - 140, cy - 100); await page.keyboard.press('Enter'); await page.waitForTimeout(300);
  await page.mouse.move(cx, cy + 200); await page.keyboard.press('h'); await page.mouse.click(cx + 150, cy - 150, { modifiers: ['Alt'] }); await page.waitForTimeout(200);
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  const c0 = await cnt();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150); const c1 = await cnt();
  await page.keyboard.press('Control+z'); await page.waitForTimeout(400); const c2 = await cnt();
  await page.keyboard.press('Control+y'); await page.waitForTimeout(400); const c3 = await cnt();
  await page.keyboard.press('Control+y'); await page.waitForTimeout(300); const c4 = await cnt();
  log('undo across modes: ' + [c0, c1, c2, c3, c4].map(c => `${c.mode}/${c.pads}p/${c.homes}h`).join(' → '));
  if (c1.homes !== c0.homes - 1 || c2.pads !== c0.pads - 1 || c2.mode !== 'design' || c3.pads !== c0.pads || c4.homes !== c0.homes || c4.mode !== 'sketch') fail('cross-mode undo / redo');
  // Diagram keeps its own tools.
  await page.click('.mode[data-mode="diagram"]'); await page.waitForTimeout(300);
  const dg = await page.$$eval('.sketch-bar:not([hidden]) > .sk-tool', bs => bs.map(b => b.dataset.tool).join());
  log('diagram bar: ' + dg); if (/xt|home|pad/.test(dg)) fail('diagram bar got map tools');
};
