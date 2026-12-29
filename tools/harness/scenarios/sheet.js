// Fly-around in 3D and the summary sheet (plan + 3D + numbers + options + budget) for a graded village in two options.
const fs = require('fs'), path = require('path');
module.exports = async ({ page, shot, time, log, errors, out }) => {
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="planning"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-450, -150), p(250, 80)], walkL: 5, walkR: 5, culR: 45, gr: { max: 8 } }, { id: 'r2', w: 24, r: 20, pts: [p(-100, -330), p(-100, -35)], gr: { max: 8 } }];
    m.lots = [{ id: 'l1', pts: [p(-60, -200), p(120, -200), p(120, -320), p(-60, -320)], stall: 90, shift: 0, angle: null, setback: 0, endIslands: true, islandEvery: 0, gr: { max: 3 } }];
    m.plants = [{ id: 'g1', ls: 'lawn', pts: [p(150, -200), p(300, -200), p(300, -320), p(150, -320)] }, { id: 'g2', ls: 'meadow', pts: [p(-450, -330), p(-300, -330), p(-300, -200), p(-450, -200)] }];
    m.utils = [{ id: 'u1', ut: 'water', size: 8, pts: [p(-450, -120), p(230, 103)] }];
    m.drives[0].stree = { oc: 50 };      // street trees: the sheet's New trees row
    S.setPlan(JSON.stringify(m)); S.select({ kind: 'drive', id: 'r1' });
  });
  await page.waitForSelector('.sk-card [data-k="setback"]'); await page.fill('.sk-card [data-k="setback"]', '15'); await page.keyboard.press('Enter'); await page.click('.sk-card [data-k="along"][data-side="LR"]'); await page.waitForTimeout(200);
  await page.click('#opt-add'); await page.waitForTimeout(200);
  await page.evaluate(() => { const S = window.__c2r.sketch; S.select({ kind: 'mass', id: S.model.masses[0].id }); });
  await page.check('.sk-card [data-k="hall"]'); await page.click('.sk-card [data-k="htype"][data-ht="C"]'); await page.check('.sk-card [data-k="padOn"]'); await page.waitForTimeout(300);
  // Test costs only (round numbers, not prices from anywhere).
  await page.evaluate(() => window.__c2r.sketch.setCosts({ 'home.unit': 1000, 'drive.surface': 1, 'lot.surface': 1 }, 10));
  { const L = await page.evaluate(() => window.__c2r.sketch.openByType()); log('landscape by type: ' + JSON.stringify(L.map(([l, a]) => [l, Math.round(a)]))); if (L.length !== 2 || L[0][0] !== 'Meadow' || Math.abs(L[0][1] - 19500) > 2 || Math.abs(L[1][1] - 18000) > 2) fail('landscape areas by type for the sheet'); }
  await page.click('#img-toggle');
  const [dl] = await time('summary-sheet', () => Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click('[data-img="summary"]')]));
  const f = path.join(out, 'summary.png'); await dl.saveAs(f); log(`${dl.suggestedFilename()} ${fs.statSync(f).size} bytes`);
  if (fs.statSync(f).size < 2e5) fail('summary sheet looks empty');
  if (await page.evaluate(() => document.querySelector('.tab[data-view].active').dataset.view) !== 'map') fail('should come back to the plan');
  await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1200);
  const cam = () => page.evaluate(() => window.__c2r.v3().camState());
  await page.mouse.move(900, 500); await page.waitForTimeout(400); await page.keyboard.press('`'); await page.click('#fly-toggle'); await page.waitForTimeout(2500); const a = await cam(); await shot('90-fly'); await page.waitForTimeout(900); const b = await cam();
  const mv = Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z); log('fly moves the camera: ' + mv.toFixed(1)); if (!(mv > 1)) fail('fly does not move');
  const bx = await page.locator('#view3d').boundingBox(); await page.mouse.click(bx.x + 300, bx.y + 300); await page.waitForTimeout(100); const c = await cam(); await page.waitForTimeout(400); const d = await cam();
  if (Math.hypot(c.p.x - d.p.x, c.p.z - d.p.z) > 0.01) fail('a click should stop the fly-around');
  if (await page.getAttribute('#fly-toggle', 'aria-pressed') !== 'false') fail('fly button still pressed');
};
