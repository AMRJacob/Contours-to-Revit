// Storage needed (HEC-22 4th ed. Eq. 10.4, Vs = 0.5·ti·(qi − qo), ti = 2·tc) from his C, i, C before, tc or release: the Detention
// number reads provided / needed with a good / bad state, checked against a hand calculation; the pond card names it.
module.exports = async ({ page, shot, log, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move(x1, y1, { steps: 6 }); await page.mouse.up(); };
  // A road, so there is hard surface; the site area typed as 20 ac.
  await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => {
    const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.drives = [{ id: 'r1', w: 24, r: 20, pts: [p(-500, -200), p(300, -200)] }]; S.setPlan(JSON.stringify(m));
    S.setRunoff({ siteAc: 20 });
  });
  await page.waitForTimeout(300);
  // A pond: a pad 160 × 120, 6 ft down, water 1 ft below the rim.
  await page.click('.mode[data-mode="design"]');
  await page.locator('[data-tool="pad"]:visible').first().click();
  await drag(cx + 60, cy + 60, cx + 110, cy + 100); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const elev = Number(await page.inputValue('.dz-pop [data-k="elev"]'));
  await page.fill('.dz-pop [data-k="pw"]', '160'); await page.keyboard.press('Enter');
  await page.fill('.dz-pop [data-k="pd"]', '120'); await page.keyboard.press('Enter');
  await page.check('.dz-pop [data-k="pond"]'); await page.waitForSelector('#pond-vol');
  await page.fill('.dz-pop [data-k="elev"]', String((elev - 6).toFixed(2))); await page.keyboard.press('Enter');
  await page.fill('.dz-pop [data-k="wse"]', String((elev - 1).toFixed(2))); await page.keyboard.press('Enter');
  await page.waitForTimeout(500);
  const strip = () => page.$eval('#ms-nums', e => e.dataset.text);
  log('before: ' + (await strip()).match(/DETENTION [^A-Z]+/)?.[0]);
  // His figures: C 0.9 / 0.3, i 6 in/hr, C before 0.2, tc 15 min — opened from the Detention number.
  await page.click('#ms-nums [data-k="store"]'); await page.waitForSelector('#q-pop [data-q="tc"]');
  for (const [k, v] of [['ci', '0.9'], ['cp', '0.3'], ['i', '6'], ['c0', '0.2'], ['tc', '15']]) { await page.fill(`#q-pop [data-q="${k}"]`, v); await page.keyboard.press('Enter'); }
  await page.waitForTimeout(200);
  const s1 = await strip(); log('strip: ' + s1.match(/PEAK Q [^A-Z]+DETENTION [^A-Z]+/)?.[0]);
  const Q = Number(s1.match(/PEAK Q ([\d.]+) cfs/)[1]), m = await page.evaluate(() => { const M = window.__c2r.planMetrics?.(); return M; });
  const imp = await page.evaluate(() => window.__c2r.sketch.imperviousSf()), f = imp / (20 * 43560), qi = (0.9 * f + 0.3 * (1 - f)) * 6 * 20, qo = 0.2 * 6 * 20, need = 0.5 * (2 * 15 * 60) * (qi - qo);
  log(`hand: imp ${Math.round(imp)} sf · qi ${qi.toFixed(2)} cfs (strip ${Q}) · qo ${qo.toFixed(2)} · needed ${Math.round(need)} cf`); void m;
  const det = s1.match(/DETENTION ([\d,]+) \/ ([\d,]+) cf/); if (!det) { fail('Detention should read provided / needed'); return; }
  const V = Number(det[1].replace(/,/g, '')), N = Number(det[2].replace(/,/g, ''));
  if (Math.abs(N - need) > Math.max(2, need * 0.002)) fail(`needed ${N} vs hand ${Math.round(need)}`);
  const need2 = await page.$eval('#q-pop .q-need', e => e.textContent); log('popover: ' + need2); if (Number(need2.replace(/[^\d]/g, '')) !== N) fail('popover needed = strip');
  const cls = () => page.$eval('#ms-nums [data-k="store"]', e => e.className);
  log(`provided ${V} / needed ${N}: ${await cls()}`); if (!/\b(bad|warn|ok)\b/.test(await cls())) fail('state on the Detention number');
  if ((V >= N) !== /\bok\b/.test(await cls())) fail('ok exactly when the ponds hold it');
  // A typed release: qo = 25 cfs replaces C before × i × A.
  await page.fill('#q-pop [data-q="qo"]', '25'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const s2 = await strip(), d2 = s2.match(/DETENTION ([\d,]+) \/ ([\d,]+) cf/), N2 = Number(d2[2].replace(/,/g, '')), need3 = Math.max(0, 0.5 * 1800 * (qi - 25));
  log(`release 25 cfs: needed ${N2} (hand ${Math.round(need3)}) · ${await cls()}`); if (Math.abs(N2 - need3) > Math.max(2, need3 * 0.002)) fail('typed release');
  // A long tc (200 min): more than the pond holds → red; back to 15 → green.
  await page.fill('#q-pop [data-q="tc"]', '200'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  log('tc 200: ' + (await strip()).match(/DETENTION [^A-Z]+/)?.[0] + ' · ' + await cls()); if (!/\bbad\b/.test(await cls())) fail('red when the ponds fall short');
  await shot('det0-short');
  await page.fill('#q-pop [data-q="tc"]', '15'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  if (!/\bok\b/.test(await cls())) fail('green when the pond holds it');
  // The pond card (still open) names the site's need.
  const note = await page.$eval('#pond-vol', e => e.textContent).catch(() => ''); log('pond card: ' + note); if (note && !/site needs [\d,]+ cf/.test(note)) fail('pond card should name the need');
  // Blank tc: back to storage only.
  await page.evaluate(() => { const S = window.__c2r.sketch, r = { ...S.runoff }; delete r.tc; S.setRunoff(r); }); await page.waitForTimeout(200);
  const s3 = await strip(); log('tc blank: ' + s3.match(/DETENTION [^A-Z]+/)?.[0]); if (/DETENTION [\d,]+ \//.test(s3)) fail('no need without tc');
  await shot('det1');
  // A swale: n typed in its card → what it carries running full (Manning, HEC-22 Eq. 6.5), against a hand figure with the usual
  // parabola perimeter approximation P ≈ T + 8y²/(3T); with C and i set, the site's peak Q beside it, green / red.
  await page.mouse.click(5, 5); await page.evaluate(() => { document.activeElement?.blur?.(); }); await page.keyboard.press('Escape');
  await page.locator('[data-tool="swale"]:visible').first().click(); await page.waitForTimeout(150);
  log('tool: ' + await page.evaluate(() => window.__c2r.dz.tool));
  await drag(cx - 200, cy + 160, cx + 20, cy + 170); await page.waitForTimeout(500);
  const sw = await page.evaluate(() => { const f = window.__c2r.dz.design.features.at(-1); return f && { type: f.type, p: f.p }; }); log('swale: ' + JSON.stringify(sw));
  if (sw?.type !== 'swale') { fail('swale not drawn'); return; }
  if (!(await page.$('.dz-pop [data-k="sn"]'))) { await page.evaluate(() => { const { dz } = window.__c2r; dz.sel = dz.design.features.at(-1).id; }); }
  await page.waitForSelector('.dz-pop [data-k="sn"]', { timeout: 3000 }).catch(() => fail('no n in the swale card'));
  const cap0 = await page.$eval('#swale-cap', e => e.textContent); if (/Full/.test(cap0)) fail('no capacity without n: ' + cap0);
  await page.fill('.dz-pop [data-k="sn"]', '0.03'); await page.keyboard.press('Enter'); await page.waitForTimeout(200);
  const cap = await page.$eval('#swale-cap', e => ({ t: e.textContent, c: e.className })); log('swale card: ' + cap.t + ' (' + cap.c + ')');
  const { width: T, depth: y, slope: S } = sw.p, A = 2 / 3 * T * y, P = T + 8 * y * y / (3 * T), Qh = 1.486 / 0.03 * A * (A / P) ** (2 / 3) * Math.sqrt(S);
  const Qa = Number(cap.t.match(/Full ([\d.,]+) cfs/)?.[1]?.replace(/,/g, '')); log(`hand (T ${T}, y ${y}, S ${S}): ${Qh.toFixed(2)} cfs · app ${Qa}`);
  if (!(Math.abs(Qa - Qh) <= Math.max(0.1, Qh * 0.03))) fail('swale capacity vs hand');
  const qs = Number(cap.t.match(/Q ([\d.]+) cfs/)?.[1]); if (!(qs > 0)) fail('its own (or the site) peak Q beside the capacity');
  if ((Qa >= qs) !== /\bok\b/.test(cap.c)) fail('green exactly when the swale carries the peak');
  const plan = await page.evaluate(() => JSON.stringify(window.__c2r.dz.design.serialize().features.at(-1).p)); if (!/"n":0.03/.test(plan)) fail('n saved with the design: ' + plan);
  await page.keyboard.press('Control+z'); await page.waitForTimeout(300);
  { const nn = await page.evaluate(() => window.__c2r.dz.design.features.at(-1)?.p?.n), iv = await page.$eval('.dz-pop [data-k="sn"]', e => e.value).catch(() => '(closed)'); log(`after undo: n = ${nn}, box '${iv}'`); if (nn !== undefined || (iv && iv !== '(closed)')) fail('undo takes n back out'); }
  await shot('det2-swale');
  // A storm pipe: 18 in at 1 %, n 0.013 → full Q against a hand figure (A = πD²/4, R = D/4).
  await page.keyboard.press('Escape'); await page.click('.mode[data-mode="sketch"]');
  await page.evaluate(() => { const S = window.__c2r.sketch, f = S._perFt(), b = window.__c2r.state.result.box, X = (b.xmin + b.xmax) / 2, Y = (b.ymin + b.ymax) / 2, p = (x, y) => [X + x * f, Y + y * f];
    const m = JSON.parse(S.getPlan()); m.utils = [...(m.utils || []), { id: 'sd1', ut: 'storm', size: 18, pts: [p(-300, 100), p(100, 100)], inv0: window.__c2r.dz.design.proposedAt(...p(-300, 100)) - 6, sl: 1 }]; S.setPlan(JSON.stringify(m)); S.select({ kind: 'util', id: 'sd1' }); });
  await page.waitForSelector('.sk-card [data-k="pn"]');
  if (await page.$('.sk-card [data-o="full"]')) fail('no pipe capacity without n');
  await page.fill('.sk-card [data-k="pn"]', '0.013'); await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  const pf = await page.$eval('.sk-card [data-o="full"]', e => e.textContent).catch(() => ''); const D = 1.5, Ah = Math.PI * D * D / 4, Qp = 1.486 / 0.013 * Ah * (D / 4) ** (2 / 3) * Math.sqrt(0.01);
  log(`pipe card: ${pf} · hand ${Qp.toFixed(2)} cfs, ${(Qp / Ah).toFixed(2)} ft/s`);
  const qa = Number(pf.match(/full ([\d.,]+) cfs/)?.[1]?.replace(/,/g, '')); if (!(Math.abs(qa - Qp) < 0.02)) fail('pipe full Q vs hand');
  await shot('det3-pipe');
  await page.keyboard.press('Control+z'); await page.waitForTimeout(250);
  log('after undo: pn = ' + await page.evaluate(() => window.__c2r.sketch._sk.model.utils.find(u => u.id === 'sd1')?.pn));
};
