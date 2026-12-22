// Water: a pad turned into a detention pond 6 ft below grade; storage in the pad editor and the numbers strip.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="design"]');
  await page.locator('[data-tool="pad"]:visible').first().click();
  await drag(cx + 60, cy + 60, cx + 110, cy + 100); await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  const elev = Number(await page.inputValue('.dz-pop [data-k="elev"]'));
  // Exact size typed into the pad's editor.
  await page.fill('.dz-pop [data-k="pw"]', '160'); await page.keyboard.press('Enter');
  await page.fill('.dz-pop [data-k="pd"]', '120'); await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const wh = await page.evaluate(() => { const f = window.__c2r.dz.design.features.at(-1); return [f.out.w, f.out.h]; });
  log('pad size: ' + wh.map(v => v.toFixed(2)).join(' x '));
  if (Math.abs(wh[0] - 160) > 0.01 || Math.abs(wh[1] - 120) > 0.01) fail('typed pad size not applied');
  await time('pond-on', async () => { await page.check('.dz-pop [data-k="pond"]'); await page.waitForSelector('#pond-vol'); });
  await page.fill('.dz-pop [data-k="elev"]', String((elev - 6).toFixed(2))); await page.keyboard.press('Enter');
  await page.fill('.dz-pop [data-k="wse"]', String((elev - 1).toFixed(2))); await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const note = await page.$eval('#pond-vol', e => e.textContent);
  log('pond: ' + note);
  const st = await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  log('strip: ' + st);
  if (!/5\.00 ft deep/.test(note)) fail('pond depth should be 5.00 ft');
  if (!/DETENTION/i.test(st)) fail('no detention storage in the strip');
  // Independent check of the formula from the pad's own numbers.
  const chk = await page.evaluate(() => { const { dz } = window.__c2r; const f = dz.design.features.at(-1); return { p: f.p, out: { w: f.out.w, h: f.out.h, elev: f.out.elev } }; });
  const A = chk.out.w * chk.out.h, P = 2 * (chk.out.w + chk.out.h), r = chk.p.ratio, h = 5;
  const V = A * h + P * r * h * h / 2 + Math.PI * r * r * h ** 3 / 3;
  log(`expected ≈ ${Math.round(V)} cf (pad ${chk.out.w.toFixed(1)} x ${chk.out.h.toFixed(1)}, ${r}:1)`);
  const got = Number(note.replace(/,/g, '').match(/Storage (\d+)/)?.[1]);
  if (!(Math.abs(got - V) / V < 0.01)) fail(`storage ${got} vs ${Math.round(V)}`);
  // Drainage area: the routing on a plain tilted plane (a pond 20 nodes wide catches the 20 × 80 nodes above it), then the site's own figure.
  const cat = await page.evaluate(async () => { const { Flow } = await import([...document.scripts].find(q => /js\/app\.js/.test(q.src)).src.replace('app.js', 'flow.js')); const n = 100, z = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) z[j * n + i] = j * 0.05; const F = new Flow({ x0: 0, y0: 0, s: 1, nx: n, ny: n }, z, 1), hit = new Uint8Array(n * n); let c = 0; for (const q of F.order) { const i = q % n, j = (q / n) | 0, t = F.to[q]; hit[q] = (t >= 0 && hit[t]) || (j === 20 && i >= 40 && i < 60) ? 1 : 0; c += hit[q]; } return c; });
  log('tilted plane catchment: ' + cat + ' nodes (want 1600)'); if (cat !== 1600) fail('catchment on a plane');
  await page.waitForTimeout(900);
  const dr = (await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '))).match(/TO POND ([\d.]+) ac/i); log('drains to the pond: ' + (dr && dr[0]));
  if (!dr || !(Number(dr[1]) > 0.4) || Number(dr[1]) > 54) fail('no drainage area for the pond');
  const nt = await page.$eval('#pond-vol', e => e.textContent); log(nt); const V1 = Number(nt.replace(/,/g, '').match(/Storage (\d+)/)[1]), inch = Number(nt.match(/holds ([\d.]+) in/)?.[1]), ac1 = Number(nt.match(/the ([\d.]+) ac/)?.[1]);
  if (!(Math.abs(V1 / (ac1 * 43560) * 12 - inch) < inch * 0.06)) fail('inches held do not match the storage and area');
  await shot('50-pond');
  // The cost table carries the site design: earthwork from the strip's cut / fill, the pond; haul-off can be ticked in.
  await page.keyboard.press('Escape'); await page.click('#opt-cost'); await page.waitForTimeout(150);
  const rows = () => page.$$eval('#cost-pop tbody tr', T => T.map(r => ({ t: r.cells[0].innerText.trim(), q: r.cells[1]?.innerText.trim(), off: r.classList.contains('cost-off') })));
  const r0 = await rows(); log('cost rows: ' + JSON.stringify(r0));
  const strip = await page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' ')), cut = Number(strip.match(/CUT ([\d,]+)/)[1].replace(/,/g, ''));
  const rc = r0.find(r => /Excavation/.test(r.t)); if (!rc || Math.abs(Number(rc.q.replace(/[^\d.]/g, '')) - cut) > 1) fail('earthwork cut should match the strip');
  if (!r0.some(r => /Detention pond \(each\)/.test(r.t))) fail('pond line');
  const off = r0.find(r => r.off && /Haul off|Import/.test(r.t)); if (!off) fail('haul off / import offered unticked');
  await page.click('#cost-pop tr.cost-off .cost-on'); await page.waitForTimeout(100);
  const r1 = await rows(); if (r1.filter(r => !r.off).length !== r0.filter(r => !r.off).length + 1) fail('ticking should add the line');
  await shot('51-pond-costs'); await page.click('#opt-cost');
};
