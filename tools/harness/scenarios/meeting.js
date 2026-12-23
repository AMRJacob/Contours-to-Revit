// The owner meeting, by hand only (mouse and keys, no shortcuts through the model): build a village from nothing, then three
// what-ifs — swing the road, swap the homes, add parking — and hand over the sheet. Logs actions and time for each.
module.exports = async ({ page, shot, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  let n = 0; const key = async k => { n++; await page.keyboard.press(k); }, typ = async t => { n++; for (const ch of t) await page.keyboard.press(ch); await page.keyboard.press('Enter'); };
  const click = async (x, y, o) => { n++; await page.mouse.click(x, y, o); }, press = async s => { n++; await page.click(s); }, set = async (s, v) => { n++; await page.fill(s, v); await page.keyboard.press('Enter'); await page.waitForTimeout(30); };
  const drag = async (a, b, c, d) => { n++; await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c, d, { steps: 8 }); await page.mouse.up(); };
  const nums = () => page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  const step = async (name, fn) => { n = 0; const t = Date.now(); await fn(); await page.waitForTimeout(120); timings['meet-' + name] = Date.now() - t; log(`${name}: ${n} actions, ${Date.now() - t} ms — ${await nums()}`); };
  const card = s => `.sk-card ${s}`;
  await page.click('.mode[data-mode="sketch"]');
  await step('property-line', async () => { await key('y'); await click(cx - 227, cy - 45, { modifiers: ['Alt'] }); await typ('1400,0'); await typ('700,270'); await typ('1400,180'); n++; await page.keyboard.press('Enter'); await page.waitForSelector(card('[data-k="sb"]')); await set(card('[data-k="sb"]'), '20'); await key('Escape'); });
  await step('road', async () => {
    await key('d'); await click(cx - 190, cy + 60, { modifiers: ['Alt'] }); await page.mouse.move(cx, cy + 60); await typ('500,0'); await typ('380,35'); await page.keyboard.press('Enter'); await key('v');
    await page.waitForSelector(card('[data-k="bendR"]')); await set(card('[data-k="bendR"]'), '150'); await set(card('[data-k="culR"]'), '45'); await set(card('[data-k="walkL"]'), '5'); await set(card('[data-k="grMax"]'), '8');
  });
  await step('homes', async () => { await set(card('[data-k="setback"]'), '15'); await press(card('[data-k="along"][data-side="LR"]')); });
  if (!(Number((await nums()).match(/HOMES (\d+)/)?.[1]) > 40)) fail('expected 40+ homes');
  await step('parking-along', async () => { n++; await page.selectOption(card('[data-k="pkR"]'), '0'); });
  await step('main', async () => { await press(card('.skc-more[data-more="copy"] summary')); await set(card('[data-cp="o"]'), '8'); n++; await page.selectOption(card('[data-cp="as"]'), 'u:water'); await press(card('[data-k="offL"]')); await key('Escape'); });
  await step('services-hydrants', async () => { await press('#sk-list .sk-item[data-kind="util"]'); await press(card('[data-k="svc"]')); if (!(await page.$(card('[data-cp="d"]')))) await press(card('.skc-more[data-more="copy"] summary')); await set(card('[data-cp="d"]'), "300'"); await set(card('[data-cp="o"]'), ''); n++; await page.selectOption(card('[data-cp="as"]'), 's:hydrant'); await press(card('[data-k="offL"]')); await key('Escape'); });
  { const q = await page.evaluate(() => { const S = window.__c2r.sketch, r = S.quantities(), g = k => Math.round(r.find(x => x.key === k)?.qty || 0); return { svc: g('home.wsvc'), fh: g('hydrant.each'), homes: S.model.masses.filter(m => m.home).length }; }); log('services and hydrants: ' + JSON.stringify(q)); if (!(q.svc > q.homes * 10) || !(q.fh >= 2)) fail('services / hydrants'); }
  await step('community-lot', async () => { await key('h'); n++; await page.selectOption('[data-fly="shared"]', 'community'); await click(cx - 120, cy + 110, { modifiers: ['Alt'] }); await key('k'); n++; await page.mouse.move(cx - 90, cy + 95); await page.mouse.down(); await page.mouse.move(cx - 60, cy + 120, { steps: 5 }); for (const ch of '130,62') await page.keyboard.press(ch); await page.keyboard.press('Enter'); await page.mouse.up(); await key('Escape'); });
  await step('pond', async () => { await key('o'); await drag(cx + 110, cy + 110, cx + 160, cy + 145); await page.waitForSelector('.dz-pop [data-k="elev"]'); const e = Number(await page.inputValue('.dz-pop [data-k="elev"]')); await set('.dz-pop [data-k="elev"]', (e - 5).toFixed(1)); await page.waitForTimeout(700); });
  if (!(await page.evaluate(() => { const c = document.querySelector('.sketch-canvas'); return !c.hidden && c.classList.contains('under'); }))) fail('the plan should show under the grading tools');
  await shot('A1-option-A');
  const A = await nums();
  await step('B-swing-road', async () => {
    await press('#opt-add'); await key('v'); await page.click('.mode[data-mode="sketch"]');
    const q = await page.evaluate(() => { const S = window.__c2r.sketch, d = S._sk.model.drives[0]; S.select(null); return [window.__c2r.toScreen(d.pts[0].map((v, i) => (v * 3 + d.pts[1][i]) / 4)), window.__c2r.toScreen(d.pts.at(-1))]; });
    await click(box.x + q[0][0], box.y + q[0][1]); await drag(box.x + q[1][0], box.y + q[1][1], box.x + q[1][0] - 20, box.y + q[1][1] - 70);
  });
  await page.waitForTimeout(600); log('B settled: ' + await nums());
  { const off = await page.evaluate(() => { const S = window.__c2r.sketch, M = S.model, f = S._perFt(), u = M.utils[0], ds = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]); }; return (M.upts || []).filter(x => x.st === 'hydrant').map(h => Math.min(...u.pts.slice(1).map((q, i) => ds(h.pts[0], u.pts[i], q))) / f); }); log('hydrants off the main after the swing (ft): ' + off.map(v => v.toFixed(2))); if (off.some(v => v > 0.5)) fail('hydrants should follow the main'); }
  const rd = await page.evaluate(() => { const d = window.__c2r.sketch._sk.model.drives[0]; return { R: d.bendR, eff: d.bendEff?.[1], ctl: d.ctl?.length, pts: d.pts.length }; }); log('road after the swing: ' + JSON.stringify(rd)); if (rd.R !== 150 || rd.eff !== 150 || rd.ctl !== 3) fail('the bend should stay a 150 ft curve when its end moves');
  await step('C-swap-type', async () => { await press('#opt-add'); await page.waitForSelector(card('[data-k="rowT"][data-ht="B"]')).catch(() => {}); if (!(await page.$(card('[data-k="rowT"][data-ht="B"]')))) { const q = await page.evaluate(() => { const S = window.__c2r.sketch, d = S._sk.model.drives[0]; return window.__c2r.toScreen(d.pts[0].map((v, i) => (v * 3 + d.pts[1][i]) / 4)); }); await click(box.x + q[0], box.y + q[1]); } await press(card('[data-k="rowT"][data-ht="B"]')); });
  await shot('A2-option-C');
  // Option D: a bigger pond — from the Sketch, Select clicks the pond itself (no tab change), type a new width.
  await step('D-bigger-pond', async () => { await press('#opt-add'); await key('v'); await click(cx + 135, cy + 127); await page.waitForSelector('.dz-pop [data-k="pw"]', { timeout: 3000 }); await set('.dz-pop [data-k="pw"]', '220'); await page.waitForTimeout(500); });
  const D = await nums(); if (!/DETENTION/.test(D) || await page.evaluate(() => document.body.dataset.mode) !== 'design') fail('pond pick from the Sketch');
  await step('compare', async () => { await press('#opt-cmp'); }); log('compare: ' + await page.$eval('#opt-cmp-pop', e => e.innerText.replace(/\s+/g, ' '))); if ((await page.$$('#opt-cmp-pop .cmp-thumbs img')).length !== 4) fail('a picture per option in Compare'); { const d = await page.$$eval('#opt-cmp-pop .cmp-d', e => e.map(x => x.textContent)); log('compare deltas: ' + d.join(' ')); if (!d.includes('+9') || !d.includes('\u221273,228')) fail('differences from the option on screen in Compare'); } await shot('A2b-compare'); await page.click('#opt-cmp');
  n = 0; await step('back-to-A', async () => { await press('.opt-chip'); }); { const a = (await nums()).match(/TO POND ([\d.]+)/)?.[1], a0 = A.match(/TO POND ([\d.]+)/)?.[1]; if (a !== a0) fail(`To pond right after going back to A: ${a} (was ${a0})`); } await page.waitForTimeout(700); await page.waitForTimeout(500); const A2 = await nums(); if (A2 !== A) fail(`option A changed: ${A} → ${A2}`);
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1400); await page.evaluate(() => { const S = window.__c2r.sketch, b = S.extent(), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; window.__c2r.v3().aim([...c, window.__c2r.dz.design.proposedAt(...c)], (b[2] - b[0]) / 2.6, -20, 30); }); await page.waitForTimeout(500); await shot('A3-3d');
};
