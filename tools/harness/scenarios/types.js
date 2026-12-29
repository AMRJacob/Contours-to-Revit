// Repeatable building types: editing a type's width / depth in the Home tool resizes every placed copy (homes on their own and
// a road's rows), keeping each centre and turn; a copy ticked "own" stays as it is; undo brings the type and the copies back.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const widths = () => page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return S.model.masses.filter(m => m.home).map(m => { const P = m.prm.pts; return { w: +(Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / f).toFixed(2), rd: !!m.rd, own: !!m.apart, c: [(P[0][0] + P[2][0]) / 2, (P[0][1] + P[2][1]) / 2] }; }); });
  await page.click('.mode[data-mode="planning"]');
  // A road with a row of A on one side.
  await page.keyboard.press('d'); await page.mouse.click(cx - 200, cy + 120); await page.mouse.click(cx + 100, cy + 120); await page.keyboard.press('Enter'); await page.keyboard.press('v');
  await page.waitForSelector('.sk-card [data-k="along"][data-side="L"]'); await page.click('.sk-card [data-k="along"][data-side="L"]'); await page.keyboard.press('Escape');
  // Three on their own, the second turned 30°.
  await page.keyboard.press('h'); await page.mouse.click(cx - 150, cy - 100); await page.keyboard.press(']'); await page.keyboard.press(']'); await page.mouse.click(cx - 60, cy - 100); await page.keyboard.press('['); await page.keyboard.press('['); await page.mouse.click(cx + 30, cy - 100); await page.keyboard.press('Escape');
  // The third one: own.
  await page.keyboard.press('v'); await page.mouse.click(cx + 30, cy - 100); await page.waitForSelector('.sk-card [data-k="hapart"]'); await page.click('.sk-card [data-k="hapart"]'); await page.keyboard.press('Escape');
  const W0 = await widths(); log('before: ' + JSON.stringify(W0.map(x => x.w + (x.rd ? 'r' : '') + (x.own ? 'o' : ''))));
  // Edit the type: 22 ft wide.
  await page.keyboard.press('h'); await page.fill('[data-fly="homeW"]', '22'); await page.keyboard.press('Enter'); await page.waitForTimeout(300); await page.keyboard.press('Escape');
  const W1 = await widths(); log('after: ' + JSON.stringify(W1.map(x => x.w + (x.rd ? 'r' : '') + (x.own ? 'o' : ''))));
  const alone = W1.filter(x => !x.rd);
  if (alone.filter(x => !x.own).some(x => Math.abs(x.w - 22) > 0.01)) fail('homes on their own follow the type');
  if (alone.filter(x => x.own).some(x => Math.abs(x.w - 16) > 0.01)) fail('an own home stays');
  if (W1.filter(x => x.rd).some(x => Math.abs(x.w - 22) > 0.01) || !W1.some(x => x.rd)) fail('rows follow the type');
  const moved = W0.filter(x => !x.rd).map((x, i) => Math.hypot(x.c[0] - W1.filter(y => !y.rd)[i].c[0], x.c[1] - W1.filter(y => !y.rd)[i].c[1])); if (moved.some(d => d > 1e-6)) fail('centres kept');
  await shot('ty1-after');
  // Floors and roof of the type (Home tool ▾): every copy follows, rows too; the own home doesn't.
  await page.keyboard.press('h'); if (!(await page.$('[data-fly="typeFl"]'))) await page.click('[data-act="homeMore"]').catch(() => {});
  if (await page.$('[data-fly="typeFl"]')) {
    await page.fill('[data-fly="typeFl"]', '2'); await page.keyboard.press('Enter'); await page.selectOption('[data-fly="typeRoof"]', 'hip'); await page.waitForTimeout(250); await page.keyboard.press('Escape');
    const F = await page.evaluate(() => window.__c2r.sketch.model.masses.filter(m => m.home).map(m => `${m.prm.floors}${m.prm.roof?.type[0]}${m.apart ? 'o' : ''}`));
    log('floors / roof: ' + F.join(' ')); if (F.some(x => !x.endsWith('o') && x !== '2h') || !F.some(x => x === '1go')) fail('floors and roof follow the type (not the own home)');
    await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  } else fail('type floors in the Home tool fold');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  const W2 = await widths(), tw = await page.evaluate(() => window.__c2r.sketch.model.homeTypes.find(t => t.id === 'A').w);
  log('undo: type ' + tw + ' ' + JSON.stringify(W2.map(x => x.w))); if (tw !== 16 || W2.some(x => Math.abs(x.w - 16) > 0.01)) fail('undo brings back the type and its copies');
  // Name a type: the side list and the type follow; undo.
  await page.keyboard.press('h'); if (!(await page.$('[data-fly="typeName"]'))) await page.click('[data-act="homeMore"]');
  await page.click('[data-fly="typeName"]', { clickCount: 3 }); await page.keyboard.type('Cottage'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const nm = await page.evaluate(() => ({ t: window.__c2r.sketch.model.homeTypes.find(t => t.id === 'A').name, tool: window.__c2r.sketch._sk.tool, list: document.body.innerText.includes('Homes · Cottage') }));
  log('named: ' + JSON.stringify(nm)); if (nm.t !== 'Cottage' || !nm.list || nm.tool !== 'home') fail('type name in the type and the side list (typing fires no shortcuts)');
  await page.keyboard.press('Escape'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  if (await page.evaluate(() => window.__c2r.sketch.model.homeTypes.find(t => t.id === 'A').name) !== 'Type A') fail('undo the name');
  // First floor per type: every copy goes up 2 ft (own home stays), undo.
  const bases = () => page.evaluate(() => { const S = window.__c2r.sketch; return S.model.masses.filter(m => m.home).map(m => ({ b: S.info(m).base, own: !!m.apart })); });
  const B0 = await bases();
  await page.keyboard.press('h'); if (!(await page.$('[data-fly="typeFf"]'))) await page.click('[data-act="homeMore"]');
  await page.fill('[data-fly="typeFf"]', '2'); await page.keyboard.press('Enter'); await page.waitForTimeout(200); await page.keyboard.press('Escape');
  const B1 = await bases(), dB = B1.map((x, i) => +(x.b - B0[i].b).toFixed(3));
  log('first floor +2: ' + JSON.stringify([...new Set(dB.filter((_, i) => !B1[i].own))]) + ' own ' + JSON.stringify(dB.filter((_, i) => B1[i].own)));
  if (dB.some((d, i) => B1[i].own ? Math.abs(d) > 1e-6 : Math.abs(d - 2) > 0.01)) fail('type first floor raises every copy 2 ft, own home stays');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  if ((await bases()).some((x, i) => Math.abs(x.b - B0[i].b) > 1e-6)) fail('undo the type first floor');
};
