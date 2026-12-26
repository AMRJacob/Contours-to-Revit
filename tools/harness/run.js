// Harness: serve the repo, load the app with outside services mocked, survey the Hot Springs test site,
// then run a scenario script. Usage: node tools/harness/run.js [scenario.js] [--out DIR]
// The scenario module exports async (ctx) => {...} with ctx = { page, shot, time, log, out }.
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { install } = require('./mock');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const OUT = outIdx >= 0 ? args[outIdx + 1] : path.join(process.env.HARNESS_OUT || '/tmp', 'c2r-harness');
const scenario = args.find((a, k) => a.endsWith('.js') && args[k - 1] !== '--out');
const PORT = 8765 + Math.floor(Math.random() * 200);

// Test site: ~1,550 ft box between the US-270 bypass interchange and the Albert Pike Walmart, Hot Springs AR.
// Centre is approximate (no survey source); the terrain under it is synthetic.
const C = { lat: 34.490, lng: -93.112 };
const dLat = 472 / 111320 / 2, dLng = 472 / (111320 * Math.cos(C.lat * Math.PI / 180)) / 2;
const RECT = [[C.lat - dLat, C.lng - dLng], [C.lat + dLat, C.lng + dLng]];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
  await new Promise(r => setTimeout(r, 700));
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const context = await browser.newContext({ viewport: { width: Number(process.env.HARNESS_W) || 1600, height: Number(process.env.HARNESS_H) || 950 }, acceptDownloads: true });
  const errors = [];
  const log = m => console.log(m);
  await install(context, () => {});
  await context.addInitScript(([rect, c]) => {
    if (sessionStorage.getItem('harness-seeded')) return;
    sessionStorage.setItem('harness-seeded', '1');
    localStorage.clear();
    localStorage.setItem('c2r-rect', JSON.stringify(rect));
    localStorage.setItem('c2r-view', JSON.stringify({ lat: c.lat, lng: c.lng, zoom: 17 }));
  }, [RECT, C]);
  const page = await context.newPage();
  // Expected with services mocked: no lidar point cloud for the synthetic site.
  const EXPECTED = [/no USGS lidar covers this site/];
  const missing = [];
  page.on('response', r => { if (r.status() === 404) missing.push(r.url()); });
  page.on('console', m => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (EXPECTED.some(re => re.test(t))) return;
    if (/Failed to load resource: .*404/.test(t)) { const u = missing.shift() || '?'; if (/favicon|\.map$|\/i\.bin$/.test(u)) return; /* hosted context index: none for this tile */ errors.push('404 ' + u); return; }
    errors.push(t);
  });
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  const shot = async name => { await page.screenshot({ path: path.join(OUT, name + '.png') }); return path.join(OUT, name + '.png'); };
  const timings = {};
  const time = async (name, fn) => { const t = Date.now(); const r = await fn(); timings[name] = Date.now() - t; log(`  ${name}: ${timings[name]} ms`); return r; };
  await time('load', async () => { await page.goto(`http://127.0.0.1:${PORT}/index.html?harness`); await page.waitForLoadState('networkidle'); });
  await time('survey', async () => {
    await page.waitForSelector('#generate:not([disabled])', { timeout: 15000 });
    await page.click('#generate');
    await page.waitForSelector('#step-results:not([hidden])', { timeout: 90000 });
  });
  await page.waitForTimeout(800);
  await shot('01-surveyed');
  const ctx = { page, shot, time, log, out: OUT, timings, errors };
  // Rows of homes sit behind a fold in the road card. Older scenarios start with it opened once (it then stays open, as
  // for a user who opened it); a scenario that exports foldsClosed = true starts with it closed and opens it itself.
  const scen = scenario ? require(path.resolve(scenario)) : null;
  if (scen && !scen.foldsClosed) await page.evaluate(() => { const S = window.__c2r.sketch._sk; S.moreOpen = { ...(S.moreOpen || {}), rows: true }; });
  if (scen) await scen(ctx);
  fs.writeFileSync(path.join(OUT, 'timings.json'), JSON.stringify(timings, null, 2));
  log('timings ' + JSON.stringify(timings));
  log(errors.length ? 'CONSOLE ERRORS:\n' + errors.join('\n') : 'no console errors');
  await browser.close();
  srv.kill();
  process.exit(errors.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
