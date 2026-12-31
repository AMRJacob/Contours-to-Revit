// Group on a touch screen: the Select tool's Group toggle (shown after the first touch) — taps add / take out, a tap on open ground keeps
// the group, a drag of a member moves all of it, a tap on a member without moving takes it out, turning the toggle off ends the group.
module.exports = async ({ page, shot, log, errors, timings }) => {
  const box = await page.locator('#map').boundingBox(), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const st = () => page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(); return { c: S.model.masses.map(m => [m.prm.pts[0][0] / f, m.prm.pts[0][1] / f]), multi: (S._sk.multi || []).length, sel: S._sk.sel?.id || null }; });
  await page.click('.mode[data-mode="planning"]'); await page.waitForTimeout(200);
  await page.keyboard.press('h');
  const H = [[cx - 120, cy - 60], [cx - 40, cy - 60], [cx + 40, cy - 60]];
  for (const [x, y] of H) { await page.mouse.move(x, y); await page.mouse.click(x, y); }
  await page.keyboard.press('Escape'); await page.keyboard.press('v'); await page.waitForTimeout(100);
  const fly = '.sk-fly[data-for="select"]';
  if (await page.isVisible(fly)) fail('Group toggle hidden until a touch (mouse has Shift)');
  await page.evaluate(() => document.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })));
  if (!(await page.isVisible(fly))) fail('Group toggle shows after a touch');
  await page.click(fly + ' [data-act="gTouch"]');
  const t0 = Date.now();
  for (const p of H) await page.mouse.click(...p);
  await page.waitForTimeout(150); timings['group-touch-3'] = Date.now() - t0;
  let s = await st(); log('three taps: group of ' + s.multi); if (s.multi !== 3) fail('three taps build a group of 3');
  await page.mouse.click(cx + 200, cy + 150); await page.waitForTimeout(100);
  s = await st(); if (s.multi !== 3) fail('a tap on open ground keeps the group: ' + s.multi);
  const a = await st();
  await page.mouse.move(...H[2]); await page.mouse.down(); await page.mouse.move(H[2][0] + 40, H[2][1] + 30, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(150);
  const b = await st(), dv = b.c.map((q, i) => [q[0] - a.c[i][0], q[1] - a.c[i][1]]);
  log('drag a member: ' + dv.map(v => v.map(x => x.toFixed(2)).join(',')).join(' · '));
  if (!(Math.hypot(...dv[0]) > 5) || dv.some(v => Math.abs(v[0] - dv[0][0]) > 0.01 || Math.abs(v[1] - dv[0][1]) > 0.01)) fail('dragging a member moves the whole group by the same amount');
  if (b.multi !== 3) fail('the group stays after the drag');
  await shot('gt1-group-touch');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(150);
  const u = await st(); if (u.c.some((q, i) => Math.abs(q[0] - a.c[i][0]) > 0.01)) fail('one undo for the drag');
  await page.mouse.click(...H[0]); await page.waitForTimeout(120);
  s = await st(); log('tap a member: group of ' + s.multi); if (s.multi !== 2) fail('a tap on a member takes it out');
  await page.click(fly + ' [data-act="gTouch"]'); await page.waitForTimeout(100);
  s = await st(); if (s.multi !== 0) fail('turning the toggle off ends the group');
  await page.mouse.click(...H[0]); await page.mouse.click(...H[1]); await page.waitForTimeout(100);
  s = await st(); if (s.multi !== 0 || !s.sel) fail('with it off a tap selects one item');
};
