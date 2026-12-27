// The one-page summary sheet (11 × 17 landscape): plan, 3D view, the current option's numbers, every option side by
// side, and the budget by category when the user has priced it. Drawn on a canvas; nothing here computes a number.

const F = (px, w = 400) => `${w} ${px}px "IBM Plex Sans", system-ui, sans-serif`;
const INK = '#14181f', SOFT = '#5b6472', LINE = '#cfd4dc', ACC = '#2f4a7d';
const STATE = { ok: '#15803d', warn: '#b45309', bad: '#b91c1c' };

/** Image cover-cropped into a box. */
function cover(g, img, x, y, w, h) {
  const s = Math.max(w / img.width, h / img.height), sw = w / s, sh = h / s;
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
}
function fit(g, img, x, y, w, h) {
  const s = Math.min(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s, X = x + (w - dw) / 2, Y = y + (h - dh) / 2;
  g.drawImage(img, X, Y, dw, dh); return { x: X, y: Y, w: dw, h: dh, s };
}
/**
 * d: { title, option, date, plan (canvas), planFt (feet or metres across the plan image), unit, view (canvas | null),
 *      cells: [[label, text, state]], options: { names, cur, rows: [[label, [text…]]] } | null,
 *      land: [[type, area, share of the site]] (landscape areas as drawn),
 *      cost: { rows: [[label, text]], total, note, phases: [[label, text]] (after the total) } | null, credit }
 */
export function drawSheet(d) {
  const W = 3400, H = 2200, M = 90, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'); g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic';
  // Title line
  g.fillStyle = INK; g.font = F(64, 700); g.textAlign = 'left'; g.fillText(d.title, M, M + 52);
  const tw = g.measureText(d.title).width; g.font = F(44); g.fillStyle = ACC; g.fillText(d.option, M + tw + 36, M + 52);
  g.textAlign = 'right'; g.fillStyle = SOFT; g.font = F(30); g.fillText(d.date, W - M, M + 52);
  g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.moveTo(M, M + 84); g.lineTo(W - M, M + 84); g.stroke();
  const top = M + 124, bot = H - M - 46, colX = 1900, pw = colX - M - 50, ph = bot - top;
  // Plan with a scale bar and north
  const P = fit(g, d.plan, M, top, pw, ph - 80); g.strokeStyle = LINE; g.lineWidth = 2; g.strokeRect(P.x, P.y, P.w, P.h);
  const per = P.w / d.planFt, bar = [1000, 500, 300, 200, 100, 50, 20, 10].find(v => v * per < P.w * 0.28) || 10, by = P.y + P.h + 44;
  g.fillStyle = INK; g.fillRect(P.x, by, bar * per / 2, 12); g.strokeStyle = INK; g.lineWidth = 2; g.strokeRect(P.x, by, bar * per, 12);
  g.font = F(26); g.textAlign = 'left'; g.fillText('0', P.x, by - 8); g.textAlign = 'center'; g.fillText(`${bar} ${d.unit}`, P.x + bar * per, by - 8);
  const nx = P.x + P.w - 40; g.beginPath(); g.moveTo(nx, by - 24); g.lineTo(nx + 16, by + 20); g.lineTo(nx, by + 9); g.lineTo(nx - 16, by + 20); g.closePath(); g.fill(); g.font = F(26, 700); g.textAlign = 'right'; g.fillText('N', nx - 26, by + 14);
  // 3D view
  const rx = colX, rw = W - M - colX; let y = top;
  // The 3D view gives up height (down to 380) so the options, landscape and budget tables fit under it; past that the table rows tighten.
  const nRows = (d.options ? d.options.rows.length + 1 : 0) + (d.land?.length || 0) + (d.cost ? d.cost.rows.length + 1 + (d.cost.phases?.length || 0) : 0);
  const fixed = Math.ceil(d.cells.length / 4) * 104 + 22 + [d.options, d.land?.length, d.cost].filter(Boolean).length * 68 + (d.cost?.note ? 40 : 0);
  const rh = Math.max(32, Math.min(42, Math.floor((bot - top - 380 - 44 - fixed) / (nRows || 1)))), need = fixed + nRows * rh;
  if (d.view) { const h = Math.max(380, Math.min(700, bot - top - need - 44)); cover(g, d.view, rx, y, rw, h); g.strokeStyle = LINE; g.strokeRect(rx, y, rw, h); y += h + 44; }
  const head = t => { g.font = F(26, 700); g.fillStyle = ACC; g.textAlign = 'left'; g.fillText(t.toUpperCase(), rx, y + 22); y += 38; };
  // Numbers of this option
  const cols = 4, cw = rw / cols;
  d.cells.forEach(([l, t, st], i) => {
    const X = rx + (i % cols) * cw, Y = y + Math.floor(i / cols) * 104;
    g.textAlign = 'left'; g.font = F(24); g.fillStyle = SOFT; g.fillText(l, X, Y + 24); g.font = F(42, 600); g.fillStyle = STATE[st] || INK; g.fillText(t, X, Y + 70, cw - 16);
  });
  y += Math.ceil(d.cells.length / cols) * 104 + 22;
  const table = (rows, xs, bold = -1) => {
    for (const r of rows) {
      if (y > bot - 34) return false;
      r.forEach((t, i) => { g.textAlign = i ? 'right' : 'left'; g.font = F(rh < 38 ? 24 : 27, i === bold ? 700 : 400); g.fillStyle = i ? INK : SOFT; g.fillText(t, xs[i], y + rh - 16, i ? 320 : 560); });
      g.strokeStyle = LINE; g.lineWidth = 1; g.beginPath(); g.moveTo(rx, y + rh - 4); g.lineTo(rx + rw, y + rh - 4); g.stroke(); y += rh;
    }
    return true;
  };
  if (d.options) {
    head('Options');
    const n = d.options.names.length, x0 = rx + 330, xs = [rx, ...d.options.names.map((_, i) => x0 + (rw - 330) * (i + 1) / n)];
    table([['', ...d.options.names], ...d.options.rows.map(([l, v]) => [l, ...v])], xs, d.options.cur + 1); y += 30;
  }
  if (d.land?.length && y < bot - 120) { head('Landscape'); table(d.land, [rx, rx + rw - 200, rx + rw]); y += 30; }
  if (d.cost && y < bot - 160) { head('Budget'); table([...d.cost.rows, ['Total', d.cost.total], ...(d.cost.phases || [])], [rx, rx + rw], 1); if (d.cost.note) { g.font = F(23); g.fillStyle = SOFT; g.textAlign = 'left'; g.fillText(d.cost.note, rx, y + 26); } }
  g.font = F(22); g.fillStyle = SOFT; g.textAlign = 'left'; g.fillText(d.credit, M, H - M + 18, W - 2 * M);
  return c;
}
