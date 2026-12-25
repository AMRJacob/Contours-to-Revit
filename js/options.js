// Options (iterations) of one plan — Option A / B / C … — and the project-file storage interface.
//
// An option holds the parts of the work that change between iterations: the site design (grading, pads, walls…)
// and the sketch (blocks, parking, walks, planting…). The site, settings and origin are shared by all options.
// Switching is instant and undoable in each tool; every option is saved together in the one project.

/**
 * hooks: {
 *   capture(): { design, sketch }      — the live plan
 *   apply({ design, sketch })          — put a plan on the map (null parts → empty)
 *   metrics(): object                  — live numbers for the current plan
 *   changed()                          — something in the option list changed (render, mark project dirty)
 * }
 */
export function createOptions(hooks) {
  const O = { list: [], cur: null };
  const letter = i => i < 26 ? String.fromCharCode(65 + i) : `${String.fromCharCode(64 + Math.floor(i / 26))}${String.fromCharCode(65 + (i % 26))}`;
  const nextName = () => {
    const used = new Set(O.list.map(o => o.name));
    for (let i = 0; ; i++) { const n = `Option ${letter(i)}`; if (!used.has(n)) return n; }
  };
  const uid = () => `o${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const current = () => O.list.find(o => o.id === O.cur) || null;

  /** Make sure there is at least the current plan as Option A. */
  function ensure() {
    if (O.list.length) return;
    O.list.push({ id: uid(), name: 'Option A', plan: null, metrics: null });
    O.cur = O.list[0].id;
  }
  /** Store the live plan (and its numbers) into the current option. */
  function stash() {
    ensure();
    const o = current();
    o.plan = hooks.capture();
    try { o.metrics = hooks.metrics(); } catch { /* ignore */ }
    try { o.thumb = hooks.thumb?.() || o.thumb || null; } catch { /* ignore */ }      // a small picture of the plan for Compare (not saved)
  }
  function switchTo(id) {
    if (id === O.cur) return;
    const t = O.list.find(o => o.id === id);
    if (!t) return;
    stash();
    O.cur = id;
    hooks.apply(t.plan || { design: null, sketch: null });
    hooks.changed();
  }
  /** Copy the current option (the usual way to start the next iteration) and switch to the copy (added last). */
  function duplicate() {
    stash();
    const src = current();
    const o = { id: uid(), name: nextName(), plan: JSON.parse(JSON.stringify(src.plan)), metrics: src.metrics, thumb: src.thumb };
    O.list.push(o);                                   // at the end, so the letters stay in order on the strip
    O.cur = o.id;
    hooks.changed();
    return o;
  }
  /** A new empty option (site design and sketch cleared). */
  function blank() {
    stash();
    const o = { id: uid(), name: nextName(), plan: { design: null, sketch: null }, metrics: null };
    O.list.push(o);
    O.cur = o.id;
    hooks.apply(o.plan);
    hooks.changed();
    return o;
  }
  function rename(id, name) {
    const o = O.list.find(x => x.id === id);
    name = (name || '').trim();
    if (!o || !name) return;
    o.name = name.slice(0, 40);
    hooks.changed();
  }
  function remove(id) {
    if (O.list.length < 2) return false;
    const i = O.list.findIndex(o => o.id === id);
    if (i < 0) return false;
    const wasCur = id === O.cur;
    if (wasCur) {
      const next = O.list[i + 1] || O.list[i - 1];
      O.cur = next.id;
      hooks.apply(next.plan || { design: null, sketch: null });
    }
    O.list.splice(i, 1);
    hooks.changed();
    return true;
  }
  /** Numbers for every option (the current one live). */
  function compare() {
    stash();
    return O.list.map(o => ({ id: o.id, name: o.name, cur: o.id === O.cur, m: o.metrics || {}, thumb: o.thumb || null }));
  }
  /** For the project file: every option, the current one freshly captured. */
  function exportAll() {
    if (!O.list.length) return null;
    stash();
    return { v: 1, cur: O.cur, list: O.list.map(o => ({ id: o.id, name: o.name, plan: o.plan, metrics: o.metrics })) };
  }
  /** From a project file. The current option's plan is already on the map (the project's own design / sketch). */
  function importAll(data) {
    O.list = []; O.cur = null;
    if (data?.list?.length) {
      O.list = data.list.map(o => ({ id: o.id || uid(), name: o.name || nextName(), plan: o.plan || null, metrics: o.metrics || null }));
      O.cur = O.list.some(o => o.id === data.cur) ? data.cur : O.list[0].id;
    }
    hooks.changed();
  }
  function reset() { O.list = []; O.cur = null; hooks.changed(); }

  return {
    get list() { return O.list; }, get cur() { return O.cur; }, current, ensure, stash,
    switchTo, duplicate, blank, rename, remove, compare, exportAll, importAll, reset,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Project storage. One interface so another backend (a shared drive) can be added beside the file one.
// save(name, data) → resolves when written; open() → { name, data } or null if cancelled.
// ---------------------------------------------------------------------------------------------------------------
export const PROJECT_FILE_EXT = '.c2r.json';
export const PROJECT_FILE_FORMAT = 'contours-to-revit-project';

export const fileStore = {
  id: 'file',
  async save(name, data) {
    const safe = (name || 'project').replace(/[^\w .-]+/g, '').trim() || 'project';
    const body = JSON.stringify({ format: PROJECT_FILE_FORMAT, v: 1, name, saved: new Date().toISOString(), data });
    const blob = new Blob([body], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = safe + PROJECT_FILE_EXT;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
  open() {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.addEventListener('change', async () => {
        const f = inp.files?.[0];
        if (!f) { resolve(null); return; }
        try { resolve(parseProjectFile(await f.text(), f.name)); } catch (e) { resolve({ error: e.message || String(e) }); }
      });
      inp.click();
    });
  },
};

export function parseProjectFile(text, fileName = '') {
  const j = JSON.parse(text);
  if (j?.format !== PROJECT_FILE_FORMAT || !j.data) throw new Error('not a Contours to Revit project file');
  return { name: j.name || fileName.replace(/\.c2r\.json$|\.json$/i, '') || 'Project', data: j.data };
}
