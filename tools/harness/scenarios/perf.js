// In-page timings of common actions on the village (28 homes, road, lot, two options): median of 7 runs each.
module.exports = async ({ page, log, timings }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  await page.click('.mode[data-mode="sketch"]');
  await page.keyboard.press('h'); await page.keyboard.press('2');
  await page.keyboard.down('Alt'); await drag(cx - 170, cy - 60, cx + 10, cy - 60); await drag(cx - 170, cy + 10, cx + 10, cy + 10); await page.keyboard.up('Alt');
  await page.keyboard.press('p'); await drag(cx + 60, cy - 90, cx + 170, cy + 40); await page.keyboard.press('Escape');
  await page.click('#opt-add'); await page.keyboard.press('h'); await page.keyboard.press('3');
  await page.keyboard.down('Alt'); await drag(cx - 170, cy + 80, cx + 10, cy + 80); await page.keyboard.up('Alt');
  await page.waitForTimeout(500);
  const r = await page.evaluate(async () => {
    const { sketch, OPTS, planMetrics } = window.__c2r;
    const med = a => a.sort((x, y) => x - y)[a.length >> 1];
    const T = async (fn, n = 7) => { const t = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); await fn(); t.push(performance.now() - t0); } return Math.round(med(t) * 10) / 10; };
    const ids = OPTS.list.map(o => o.id);
    let k = 0;
    return {
      homes: sketch.model.masses.length,
      metrics: await T(() => planMetrics()),
      takeoff: await T(() => sketch.quantities()),
      optionSwitch: await T(() => OPTS.switchTo(ids[(k++) % 2])),
      undoRedo: await T(() => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'y', ctrlKey: true, bubbles: true })); }),
      frame: await T(() => new Promise(r => requestAnimationFrame(() => r()))),
    };
  });
  log('PERF ' + JSON.stringify(r));
  Object.assign(timings, Object.fromEntries(Object.entries(r).map(([a, b]) => ['perf-' + a, b])));
};
