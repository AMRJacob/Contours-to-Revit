// Owner-meeting iterations: Option A (block + lot), B = copy of A plus a second lot, compare, switch,
// save the project file, open it in a fresh session and check every option came back.
const path = require('path');
module.exports = async ({ page, shot, time, log, out, errors }) => {
  const box = await page.locator('#map').boundingBox();
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const drag = async (x0, y0, x1, y1) => { await page.mouse.move(x0, y0); await page.mouse.down(); await page.mouse.move((x0 + x1) / 2, (y0 + y1) / 2, { steps: 4 }); await page.mouse.move(x1, y1, { steps: 4 }); await page.mouse.up(); };
  const nums = () => page.$eval('#ms-nums', e => e.innerText.replace(/\s+/g, ' '));
  const fail = m => { errors.push('SCENARIO: ' + m); log('FAIL ' + m); };
  await page.waitForSelector('#mstrip:not([hidden])', { timeout: 5000 }).catch(() => fail('numbers strip not shown after survey'));
  await page.click('.mode[data-mode="sketch"]');
  await page.click('.sk-tool[data-tool="mass"]'); await drag(cx - 150, cy - 120, cx - 60, cy - 60);
  await page.click('.sk-tool[data-tool="lot"]'); await drag(cx + 20, cy - 120, cx + 200, cy + 20);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const a = await nums(); log('A: ' + a);
  await time('opt-new', async () => { await page.click('#opt-add'); await page.waitForSelector('.opt-chip.on:has-text("B")'); });
  await page.click('.sk-tool[data-tool="lot"]'); await drag(cx + 20, cy + 60, cx + 200, cy + 180);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const b = await nums(); log('B: ' + b);
  if (a === b) fail('B numbers did not change after adding a lot');
  await time('opt-switch-A', async () => { await page.click('.opt-chip:has-text("A")'); await page.waitForTimeout(50); });
  await page.waitForTimeout(300);
  const a2 = await nums(); if (a2 !== a) fail(`switching back to A gave "${a2}"`);
  await shot('10-option-A');
  await time('opt-compare', async () => { await page.click('#opt-cmp'); await page.waitForSelector('#opt-cmp-pop:not([hidden])'); });
  await shot('11-compare');
  log('compare: ' + (await page.$eval('#opt-cmp-pop', e => e.innerText.replace(/\s+/g, ' '))));
  await page.click('#opt-cmp');
  // Rename B by double-click.
  await page.dblclick('.opt-chip:has-text("B")'); await page.fill('.opt-ren', 'Two lots'); await page.keyboard.press('Enter');
  // (the double-click switched to the renamed option) Site design in it: a pad, so the design part travels too.
  await page.click('.mode[data-mode="design"]');
  await page.locator('[data-tool="pad"]:visible').first().click(); await drag(cx - 150, cy + 60, cx - 60, cy + 140); await page.keyboard.press('Enter');
  await page.waitForTimeout(800);
  const aCut = await nums(); log('A graded: ' + aCut);
  // Save project file.
  await page.click('#proj-toggle');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#proj-file-save')]);
  const file = path.join(out, 'test-project.c2r.json'); await dl.saveAs(file);
  log('saved ' + file + ' (' + require('fs').statSync(file).size + ' bytes)');
  // Fresh session: clear the browser's storage and open the file.
  await page.evaluate(async () => { localStorage.clear(); localStorage.setItem('c2r-view', JSON.stringify({ lat: 35, lng: -92, zoom: 10 })); await new Promise(r => { const q = indexedDB.deleteDatabase('c2r'); q.onsuccess = q.onerror = q.onblocked = r; }); });
  await page.reload(); await page.waitForLoadState('networkidle');
  await time('file-open', async () => {
    await page.click('#proj-toggle');
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.click('#proj-file-open')]);
    await fc.setFiles(file);
    await page.waitForSelector('#mstrip:not([hidden])', { timeout: 60000 });
    await page.waitForFunction(() => document.querySelectorAll('.opt-chip').length >= 2, null, { timeout: 30000 });
  });
  await page.waitForTimeout(800);
  const chips = await page.$$eval('.opt-chip', bs => bs.map(b => b.textContent + (b.classList.contains('on') ? '*' : '')));
  log('reopened options: ' + chips.join(', '));
  if (!chips.some(c => c.startsWith('Two lots'))) fail('renamed option missing after reopen');
  const r = await nums(); log('reopened current: ' + r);
  if (r !== aCut) fail(`reopened "Two lots" shows "${r}", saved as "${aCut}"`);
  await page.click('.opt-chip:has-text("A")'); await page.waitForTimeout(400);
  const ra = await nums(); log('reopened A: ' + ra);
  if (ra !== a) fail(`reopened A shows "${ra}", was "${a}"`);
  await shot('12-reopened');
};
