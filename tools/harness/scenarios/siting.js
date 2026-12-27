// Siting a home on its own against the slope: the ghost's tag reads the fall under it, 0 turns it along the contours (its width
// across the fall line: the slope across its width drops), the card reads the same, 0 on a selected home turns it, undo.
module.exports = async ({ page, shot, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const fallOf = () => page.evaluate(() => { const S = window.__c2r.sketch, M = S.model, m = M.masses.at(-1), P = m.prm.pts, z = P.map(p => window.__c2r.dz.design.proposedAt(p[0], p[1])), f = S._perFt(), W = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / f; return { sw: Math.abs((z[1] + z[2]) - (z[0] + z[3])) / 2 / W * 100, rot: Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI }; });
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('h'); await page.mouse.move(cx + 60, cy - 80); await page.waitForTimeout(100);
  await page.mouse.click(cx + 60, cy - 80); await page.waitForTimeout(150);
  const f0 = await fallOf(); log('placed square to the plan: ' + JSON.stringify(f0));
  const t = Date.now();
  await page.mouse.move(cx + 140, cy - 80); await page.keyboard.press('0'); await page.mouse.click(cx + 140, cy - 80); await page.waitForTimeout(150);
  timings['site-along-contours'] = Date.now() - t;
  const f1 = await fallOf(); log('placed with 0: ' + JSON.stringify(f1)); if (!(f1.sw < 1.5) || Math.abs(f1.rot) < 1) fail('0 lays the width along the contours (slope across the width near 0)');
  await shot('s1-ghost');
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.mouse.click(cx + 60, cy - 80); await page.waitForTimeout(200);
  const r = await page.$eval('.sk-card [data-o="read"]', e => e.textContent).catch(() => ''); log('card: ' + r); if (!/fall · \d+% ↔ \d+% ↕/.test(r)) fail('the home card reads the fall');
  await page.keyboard.press('0'); await page.waitForTimeout(150);
  const f2 = await page.evaluate(() => { const S = window.__c2r.sketch, m = S.model.masses[0], P = m.prm.pts; return Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI; });
  log('selected home turned to ' + f2.toFixed(1)); if (Math.abs(f2) < 1) fail('0 turns the selected home');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  const f3 = await page.evaluate(() => { const P = window.__c2r.sketch.model.masses[0].prm.pts; return Math.atan2(P[1][1] - P[0][1], P[1][0] - P[0][0]) * 180 / Math.PI; });
  if (Math.abs(f3) > 0.01) fail('undo the turn');
  await shot('s2-card');
  // Along the contours (≈ in the Home tool): each home turns where it is hovered, one click each.
  await page.keyboard.press('Escape'); await page.keyboard.press('h'); await page.click('[data-act="homeAlong"]');
  const t2 = Date.now(), pts = [[cx - 160, cy + 60], [cx - 60, cy + 120], [cx + 60, cy + 40]];
  for (const [x, y] of pts) { await page.mouse.move(x, y); await page.mouse.click(x, y); }
  await page.waitForTimeout(150); timings['site-along-three'] = Date.now() - t2;
  const F = await page.evaluate(n => { const S = window.__c2r.sketch, M = S.model; return M.masses.slice(-n).map(m => { const P = m.prm.pts, z = P.map(p => window.__c2r.dz.design.proposedAt(p[0], p[1])), f = S._perFt(), W = Math.hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]) / f; return +(Math.abs((z[1] + z[2]) - (z[0] + z[3])) / 2 / W * 100).toFixed(2); }); }, pts.length);
  log(`along the contours, ${pts.length} clicks (${timings['site-along-three']} ms): slope across the width ${F.join(', ')}%`); if (F.some(v => v > 1.5)) fail('≈ lays each home along the contours');
  await page.click('[data-act="homeAlong"]'); await page.keyboard.press('Escape');
};
