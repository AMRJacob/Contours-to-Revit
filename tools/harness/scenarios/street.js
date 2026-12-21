// A street scene up close: two crossing roads with different curbs, a cul-de-sac, a lot, utilities and structures in plan and 3D.
module.exports = async ({ page, shot, time, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan());
    m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-150, 0), p(150, 0)], culR: 40, walkL: 5 }, { id: 'r2', w: 20, r: 20, curbL: 'roll', curbR: 'ribbon', pts: [p(-40, -140), p(-40, 0)] }];
    m.lots = [{ id: 'l1', pts: [p(20, -12), p(110, -12), p(110, -80), p(20, -80)], stall: 90, shift: 0, angle: null, setback: 0, endIslands: false, islandEvery: 0 }];
    m.utils = [{ id: 'u1', ut: 'water', size: 8, pts: [p(-150, 30), p(100, 30)] }, { id: 'u2', ut: 'sewer', size: 8, pts: [p(-150, 5), p(140, 5)] }, { id: 'u3', ut: 'power', pts: [p(-150, 45), p(100, 45)] }];
    m.upts = [{ id: 's1', st: 'hydrant', pts: [p(-60, 30)] }, { id: 's2', st: 'manhole', pts: [p(0, 5)] }, { id: 's3', st: 'light', pts: [p(-90, 24)] }, { id: 's4', st: 'light', pts: [p(60, 24)] }, { id: 's5', st: 'transformer', pts: [p(20, 45)] }, { id: 's6', st: 'inlet', pts: [p(-100, -13)] }];
    S.setPlan(JSON.stringify(m));
    const q = window.__c2r.toScreen(p(0, -30)); window.__c2r.map.setZoomAround(window.__c2r.map.containerPointToLatLng(q), 19.5, { animate: false });
    window.__c2r.map.panBy([q[0] - window.__c2r.map.getSize().x / 2 - 60, q[1] - window.__c2r.map.getSize().y / 2], { animate: false });
  });
  await page.waitForTimeout(900); await shot('70-street-plan');
  const r = await page.evaluate(() => { const S = window.__c2r.sketch, P = S.parking3d(), E = S.exportShapes(); return { roles: P.extra.map(x => `${x.role}:${x.tris.length / 9}`), bad: P.extra.some(x => x.tris.some(v => !Number.isFinite(v))), pave: E.surfaces.paving.length / 9 }; });
  log('3D pieces: ' + JSON.stringify(r)); if (r.bad) fail('non-finite 3D point');
  if (!r.roles.some(x => /curb/.test(x)) || r.roles.filter(x => /util/.test(x)).length !== 4) fail('curbs / utilities missing in 3D');
  // The walk around the bulb: 5 ft wide, straight run + half ring (R 40 + 0.5 + 2.5 = 43 ft to its centre).
  const wk = await page.evaluate(() => { const S = window.__c2r.sketch; return S.quantities().find(r => /^drive\.walk/.test(r.key)); });
  const off = 12 + 0.5 + 2.5, want = 5 * (300 - Math.sqrt(43 * 43 - off * off) + 43 * (Math.PI - Math.asin(off / 43)));
  log(`walk: ${wk?.qty.toFixed(1)} sf, want ${want.toFixed(1)}`); if (!wk || Math.abs(wk.qty - want) > 4) fail('walk around the cul-de-sac');
  // A second walk (right side): it crosses road 2 and runs into the lot — 2 ramps at the road, 1 each side of the lot.
  const rp = await page.evaluate(() => { const S = window.__c2r.sketch; S._sk.model.drives[0].walkR = 5; S._sk.ver++; const q = S.quantities().find(r => r.key === 'drive.ramp')?.qty; S._sk.model.drives[0].walkR = 0; S._sk.ver++; return q; });
  log('curb ramps: ' + rp); if (rp !== 4) fail('curb ramps should be 4');
  await time('3d', async () => { await page.click('.tab[data-view="3d"]'); await page.waitForTimeout(1500); });
  const c = await page.locator('#map').boundingBox().catch(() => null) || box;
  await page.mouse.move(cx, cy); for (let i = 0; i < 16; i++) { await page.mouse.wheel(0, -240); await page.waitForTimeout(40); }
  await page.waitForTimeout(700); await shot('71-street-3d'); void c;
};
