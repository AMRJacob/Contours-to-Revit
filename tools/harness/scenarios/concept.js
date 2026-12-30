// The site-first owner meeting (Jacob's Dec 25 direction), by mouse and keys: a stand of existing trees (a stand-in for the lidar's,
// which the harness can't read), protect the best ones, look from the gathering spot toward the valley, lay a lane, then site homes
// one by one along the contours and clear of the protected trees; Option B pushes a home into a drip line; Compare. Logs actions / time.
module.exports = async ({ page, shot, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  let n = 0;
  const key = async k => { n++; await page.keyboard.press(k); };
  const click = async (x, y) => { n++; if (typeof x === 'string') await page.click(x); else await page.mouse.click(x, y); };
  const altDrag = async (a, b, c, d) => { n++; await page.mouse.move(a, b); await page.keyboard.down('Alt'); await page.mouse.down(); await page.mouse.move(c, d, { steps: 10 }); await page.mouse.up(); await page.keyboard.up('Alt'); };
  const drag = async (a, b, c, d) => { n++; await page.mouse.move(a, b); await page.mouse.down(); await page.mouse.move(c, d, { steps: 8 }); await page.mouse.up(); };
  const nums = () => page.$eval('#ms-nums', e => e.dataset.text);
  const cell = k => page.$eval(`#ms-nums [data-k="${k}"]`, e => ({ t: e.innerText.replace(/\s+/g, ' '), cls: e.className, tip: e.getAttribute('title') || e.dataset.tipText || '' })).catch(() => null);
  const step = async (name, fn) => { n = 0; const t = Date.now(); await fn(); await page.waitForTimeout(120); timings['concept-' + name] = Date.now() - t; log(`${name}: ${n} actions, ${Date.now() - t} ms — ${await nums()}`); };
  // A loose stand of 24 trees in a band across the upper middle of the site, crowns 30–50 ft.
  const S = await page.evaluate(() => {
    const { state, sketch } = window.__c2r, s = state.result, b = s.box, f = sketch._perFt(), cx = (b.xmin + b.xmax) / 2, cy = (b.ymin + b.ymax) / 2, T = [];
    for (let i = 0; i < 24; i++) { const x = cx + (-460 + (i % 8) * 125 + (i * 37 % 40)) * f, y = cy + (170 + Math.floor(i / 8) * 60 + (i * 53 % 30)) * f, r = (15 + (i * 7 % 11)) * f; T.push({ x, y, z: window.__c2r.dz.design.proposedAt(x, y), h: 45, hM: 14, r, rM: r / f * 0.3048, ev: 0, e: 1, ang: 0, ox: 0, oy: 0 }); }
    s.context.trees = T; return { f, cx, cy, scr: T.map(t => window.__c2r.toScreen([t.x, t.y])) };
  });
  const at = (dx, dy) => page.evaluate(([dx, dy, S]) => window.__c2r.toScreen([S.cx + dx * S.f, S.cy + dy * S.f]), [dx, dy, S]);
  await page.click('.mode[data-mode="sketch"]');
  // Protect the middle row of the stand: Trees (X), Alt+drag along it.
  await step('protect', async () => { await key('x'); const a = S.scr[8], b = S.scr[15]; await altDrag(box.x + a[0] - 4, box.y + a[1], box.x + b[0] + 4, box.y + b[1]); });
  const prot = await page.evaluate(() => window.__c2r.sketch.model.tprot.length); log('protected: ' + prot); if (!(prot >= 6 && prot <= 10)) fail('Alt+drag along the row protects the row (and not the next rows)');
  if ((await nums()).indexOf('TREES 24 / 24') !== 0) fail('Trees 24 / 24 leads the strip');
  // The gathering spot looks south-east down the slope.
  await step('view', async () => { await page.click('.m-bar:not([hidden]) [data-tool="view"], .m-bar:not([hidden]) [data-xtool="view"]'); n++; const a = await at(-100, 40), b = await at(250, -260); await drag(box.x + a[0], box.y + a[1], box.x + b[0], box.y + b[1]); });
  const v0 = (await cell('views'))?.t; log('view: ' + v0); if (!/VIEWS \d+%/.test(v0 || '')) fail('Views on the strip');
  // A lane below the stand.
  await step('lane', async () => { await key('d'); const a = await at(-480, 60), b = await at(420, 60); await click(box.x + a[0], box.y + a[1]); await click(box.x + b[0], box.y + b[1]); await key('Enter'); await key('Escape'); });
  // Homes by hand along the contours between the lane and the stand: hover, 0, click.
  await step('homes-by-hand', async () => {
    await key('h'); await click('[data-act="homeAlong"]');      // along the contours: one click per home
    for (const dx of [-400, -320, -240, -160, 80, 160, 240, 320]) { const p = await at(dx, 110); await click(box.x + p[0], box.y + p[1]); }
    await click('[data-act="homeAlong"]'); await key('Escape');
  });
  const c1 = await cell('trees'); log('trees after homes: ' + JSON.stringify(c1)); if (await page.evaluate(() => window.__c2r.sketch.model.masses.length) !== 8) fail('eight homes placed by hand');
  await shot('c1-concept-A');
  // Option B: one more home pushed up into the protected row.
  await step('B-home-in-drip-line', async () => { n++; await page.click('#opt-add'); await key('h'); const p = S.scr[11]; await click(box.x + p[0], box.y + p[1] + 6); await key('Escape'); });
  const c2 = await cell('trees'); log('trees in B: ' + JSON.stringify(c2)); if (!/bad/.test(c2?.cls || '') || !/Home/.test(c2?.tip || '')) fail('a home in a drip line turns Trees red with the home named');
  await shot('c2-concept-B');
  await step('compare', async () => { n++; await page.click('#opt-cmp'); });
  const cmp = await page.$eval('#opt-cmp-pop', e => e.innerText.replace(/\s+/g, ' ')); log('compare: ' + cmp.slice(0, 400)); if (!/TREES/i.test(cmp) || !/VIEWS/i.test(cmp)) fail('Trees and Views in Compare');
  await shot('c3-compare'); await page.click('#opt-cmp');
  await step('back-to-A', async () => { n++; await page.click('.opt-chip'); });
  // Option C (night 12): the owner asks for the east cluster to slide 30 ft east — Shift+drag a box over its four homes, type the move.
  const east = () => page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return S.model.masses.map(m => { const P = m.prm.pts; return [(P[0][0] + P[2][0]) / 2 / f, (P[0][1] + P[2][1]) / 2 / f]; }); });
  const e0 = await east();
  await step('C-cluster-30-east', async () => { n++; await page.click('#opt-add'); await key('v'); const a = await at(40, 150), b = await at(370, 70); await page.keyboard.down('Shift'); await drag(box.x + a[0], box.y + a[1], box.x + b[0], box.y + b[1]); await page.keyboard.up('Shift'); n++; await page.fill('.sk-card [data-g="mv"]', '30<0'); await page.press('.sk-card [data-g="mv"]', 'Enter'); });
  { const e1 = await east(), mv = e1.map((p, i) => +(p[0] - e0[i][0]).toFixed(2)); log('C: homes moved east (ft) ' + mv.join(', ')); if (mv.filter(v => Math.abs(v - 30) < 0.01).length !== 4 || mv.filter(v => Math.abs(v) < 0.01).length !== 4) fail('the east cluster (4 homes) moves 30 ft, the rest stay'); }
  await shot('c3b-concept-C'); await key('Escape');
  await page.click('.opt-chip'); await page.waitForTimeout(300);
  { const eA = await east(); if (eA.some((p, i) => Math.hypot(p[0] - e0[i][0], p[1] - e0[i][1]) > 0.01)) fail('Option A keeps its homes where they were'); }
  // Landscape concept (night 10): street trees along the lane, a woodland edge below it with trees, a gravel trail to the view spot.
  await step('street-trees', async () => { await key('v'); const a = await at(-200, 60); await click(box.x + a[0], box.y + a[1]); await page.fill('.sk-card [data-k="stOc"]', '40'); n++; await key('Enter'); });
  const stN = await page.evaluate(() => window.__c2r.sketch.quantities().find(q => q.key === 'drive.trees')?.qty || 0); log('street trees: ' + stN); if (!(stN >= 30)) fail('street trees along the lane');
  await step('woodland', async () => {
    await key('Escape'); await key('j'); await click('[data-ls="wood"]'); const a = await at(-460, -40), b = await at(-120, -200); await drag(box.x + a[0], box.y + a[1], box.x + b[0], box.y + b[1]);
    await key('Escape'); await key('v'); const c = await at(-290, -120); await click(box.x + c[0], box.y + c[1]); await page.fill('.sk-card [data-k="plants"]', '30'); n++; await key('Enter'); await key('Escape');
  });
  await step('gravel-trail', async () => {
    await key('e'); await page.selectOption('[data-for="walk"] [data-fly="walkSurf"]', 'gravel'); n++;
    for (const [dx, dy] of [[-100, 48], [-60, 0], [-100, -60], [-20, -200]]) { const p = await at(dx, dy); await click(box.x + p[0], box.y + p[1]); }
    await key('Enter'); await key('Escape');
  });
  { const r = await page.evaluate(() => { const S = window.__c2r.sketch; return { planted: S.plantedCount(), gravel: !!S.quantities().find(q => q.key === 'gravelpath.surface') }; }); log('landscape concept: ' + JSON.stringify(r)); if (!(r.planted >= 60) || !r.gravel) fail('woodland trees, street trees and a gravel trail'); }
  await shot('c5-landscape');
  // Night 11: the street trees closed the view — keep the view clear from the lane's card; the slope layer; a home's walk.
  const v1 = Number((await cell('views'))?.t.match(/(\d+)%/)?.[1]);
  await step('views-clear', async () => { await key('Escape'); await key('v'); const a = await at(-200, 60); await click(box.x + a[0], box.y + a[1]); await click('.sk-card [data-k="stVw"]'); });
  const v2 = Number((await cell('views'))?.t.match(/(\d+)%/)?.[1]); log(`views with street trees: ${v1}% → kept clear ${v2}%`); if (!(v2 > v1)) fail('keeping the view clear opens it again');
  await step('gap', async () => { await key('t'); const T = await page.evaluate(() => { const S = window.__c2r.sketch; const d = S.model.drives[0]; return S.trees3d().filter(t => t.sketch).map(t => window.__c2r.toScreen([t.x, t.y])); }); const p = T[Math.floor(T.length / 2)]; await click(box.x + p[0], box.y + p[1]); await key('v'); });
  { const g = await page.evaluate(() => window.__c2r.sketch.model.drives[0].stree?.skip?.length || 0); log('gap clicked: ' + g); if (g !== 1) fail('one click leaves a gap in the street trees'); }
  await step('slope', async () => { await click('.layers-panel .lp-group[data-group="ground"] .lp-caret'); await click('.layers-panel .lp-row[data-key="slope"] input'); });
  await step('gathering', async () => { await key('Escape'); await key('j'); await click('[data-ls="gather"]'); const a = await at(-130, 30), b = await at(-70, 0); await drag(box.x + a[0], box.y + a[1], box.x + b[0], box.y + b[1]); await key('Escape'); });
  await step('walk', async () => { await key('v'); await key('Escape'); const p = await at(-160, 110); await click(box.x + p[0], box.y + p[1]); });
  { const w = await page.$eval('.sk-card [data-tip="walks"]', e => e.innerText.replace(/\s+/g, ' ')).catch(() => null); log('home walk: ' + w); if (!w) fail('the home card shows its walk'); }
  await shot('c6-slope-walk');
  await page.click('.layers-panel .lp-row[data-key="slope"] input');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); await page.evaluate(() => { const S = window.__c2r.sketch, b = S.extent(), c = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]; window.__c2r.v3().aim([...c, window.__c2r.dz.design.proposedAt(...c)], (b[2] - b[0]) / 2.2, -25, 35); }); await page.waitForTimeout(600); await shot('c4-3d'); await page.click('.tab[data-view="map"]'); await page.waitForTimeout(400);
  const dx = await page.evaluate(() => { const L = window.__c2r.sketch.dxfItems().map(x => x.layer); return ['L-ANNO-VIEW', 'L-PLNT-TREE-PROT', 'L-PLNT-TREE-PROT-HIT'].map(k => L.filter(l => l === k).length); });
  log('DXF view / protected / reached: ' + dx.join(' / ')); if (!(dx[0] === 1 && dx[1] >= 6 && dx[2] === 0)) fail('view and protected zones in the proposed DXF (none reached in A)');
};
