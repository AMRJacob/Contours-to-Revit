// Views: the View tool (Landscape group) drags a fan from a spot; the open share reads on the plan, in the card and on the strip;
// a home set in front of it blocks part of it (named on the hover); typed angle / length / bearing; undo; options keep it.
module.exports = async ({ page, shot, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const cell = k => page.$eval(`#ms-nums [data-k="${k}"]`, e => ({ t: e.innerText.replace(/\s+/g, ' '), tip: e.getAttribute('title') || e.dataset.tipText || '' })).catch(() => null);
  await page.click('.mode[data-mode="planning"]');
  let t = Date.now();
  await page.click('.m-bar:not([hidden]) .sk-tool[data-tool="view"]');
  await page.mouse.move(cx - 150, cy + 40); await page.mouse.down(); await page.mouse.move(cx + 50, cy + 40, { steps: 6 }); await page.mouse.move(cx + 150, cy + 40, { steps: 4 }); await page.mouse.up();
  await page.waitForTimeout(200); timings['view-draw'] = Date.now() - t; log(`view: 2 actions, ${timings['view-draw']} ms`);
  const v = await page.evaluate(() => { const M = window.__c2r.sketch.model; return { n: M.views.length, sel: window.__c2r.sketch._sk.sel }; });
  if (v.n !== 1 || v.sel?.kind !== 'view') fail('view drawn and selected');
  const r0 = await page.$eval(".sk-card [data-o=\"read\"]", e => e.textContent); log("card: " + r0);
  const c0 = await cell('views'); log('strip: ' + JSON.stringify(c0)); if (!/VIEWS \d+%/.test(c0?.t || '')) fail('Views on the strip');
  const open0 = Number(r0.match(/(\d+)% open/)?.[1]);
  await shot('v1-view');
  // A home right in front of the spot.
  // (the fan looks toward the ground at its far end, here up a slope: a one-storey home 130 ft out sits under that line; four floors don't)
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.mouse.click(cx - 110, cy + 40); await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  const one = Number((await cell('views'))?.t.match(/(\d+)%/)?.[1]); log('one-storey home: ' + one + '%');
  await page.keyboard.press('v'); await page.mouse.click(cx - 108, cy + 40); for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp'); await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  const c1 = await cell('views'); log('after home: ' + JSON.stringify(c1)); const open1 = Number(c1?.t.match(/(\d+)%/)?.[1]);
  if (!(open1 <= open0) || !/Home A/.test(c1?.tip || '')) fail(`home in front blocks part of the view (${open0} → ${open1})`);
  await shot('v2-blocked');
  // Typed: 90°, 600 ft, bearing 0 (toward the top of the plan).
  await page.mouse.click(cx - 150, cy + 40); await page.waitForSelector('.sk-card [data-k="fov"]');
  for (const [k, val] of [['fov', '90'], ['vlen', '600'], ['vbrg', '0']]) { await page.fill(`.sk-card [data-k="${k}"]`, val); await page.keyboard.press('Enter'); await page.waitForTimeout(60); }
  const g = await page.evaluate(() => { const S = window.__c2r.sketch, o = S.model.views[0], f = S._perFt(); return { fov: o.fov, L: Math.hypot(o.pts[1][0] - o.pts[0][0], o.pts[1][1] - o.pts[0][1]) / f, dx: (o.pts[1][0] - o.pts[0][0]) / f, dy: (o.pts[1][1] - o.pts[0][1]) / f }; });
  log('typed: ' + JSON.stringify(g)); if (g.fov !== 90 || Math.abs(g.L - 600) > 0.1 || Math.abs(g.dx) > 0.1 || !(g.dy > 599)) fail('typed angle / length / bearing');
  await shot('v3-typed');
  // Looking at something tall at the far end (a ridge, a tower): the open share can only grow.
  { const o0 = await page.evaluate(() => window.__c2r.sketch.viewStats()[0].open); await page.fill('.sk-card [data-k="vtgt"]', '300'); await page.keyboard.press('Enter'); await page.waitForTimeout(100);
    const o1 = await page.evaluate(() => window.__c2r.sketch.viewStats()[0].open); log(`looking at 300 ft up: open ${(o0 * 100).toFixed(0)}% → ${(o1 * 100).toFixed(0)}%`); if (!(o1 >= o0) || !(o1 > 0.9)) fail('a tall target opens the view');
    await page.fill('.sk-card [data-k="vtgt"]', ''); await page.keyboard.press('Enter'); await page.waitForTimeout(100); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(100); }
  await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  const fov = await page.evaluate(() => window.__c2r.sketch.model.views[0]?.fov); if (fov !== 60) fail('undo the typed values (' + fov + ')');
  await page.click('#opt-add'); await page.waitForTimeout(300);
  if (await page.evaluate(() => window.__c2r.sketch.model.views.length) !== 1) fail('option B keeps the view');
};
