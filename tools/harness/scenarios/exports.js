// Existing-site exports: download DXF, CSV and the new-design DXF/CSV and print their sizes and hashes,
// so a night's build can be compared with the last one (run the same scenario on both checkouts).
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
module.exports = async ({ page, log, out }) => {
  const res = {};
  for (const k of ['dxf', 'csv']) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.click(`.dl[data-out="${k}"]`)]);
    const f = path.join(out, 'exp-' + dl.suggestedFilename()); await dl.saveAs(f);
    const buf = fs.readFileSync(f); res[k] = { bytes: buf.length, sha: crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12) };
  }
  await page.click('.mode[data-mode="design"]');
  await page.waitForTimeout(500);
  for (const k of ['newDxf', 'newCsv']) {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.locator(`.dl[data-out="${k}"]`).first().click()]);
    const f = path.join(out, 'exp-' + dl.suggestedFilename()); await dl.saveAs(f);
    const buf = fs.readFileSync(f); res[k] = { bytes: buf.length, sha: crypto.createHash('sha1').update(buf).digest('hex').slice(0, 12) };
  }
  log('EXPORTS ' + JSON.stringify(res));
  fs.writeFileSync(path.join(out, 'exports.json'), JSON.stringify(res, null, 2));
};
