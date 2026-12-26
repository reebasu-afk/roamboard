import { h, icon, plain } from './util.js';
import { sum } from './board.js';

export function makeTables(app) {
  const bd = () => app.board, doc = () => app.doc;
  const cur = () => { const c = bd().cells, i = c ? doc().get(c.id) : bd().sel.size === 1 ? bd().selected[0] : null; return i?.type === 'table' && !i.lock ? i : null; };
  const range = () => { const c = bd().cells; return c && { r0: Math.min(c.r0, c.r1), r1: Math.max(c.r0, c.r1), c0: Math.min(c.c0, c.c1), c1: Math.max(c.c0, c.c1) }; };
  const blank = () => ({ t: '' });
  const shiftAttached = (t, axis, at, n) => { for (const i of [...doc().items.values()]) if (i.attach?.t === t.id) { const v = i.attach[axis]; if (n < 0 && v >= at && v < at - n) doc().set(i.id, { attach: undefined }); else if (v >= at) doc().set(i.id, { attach: { ...i.attach, [axis]: v + n } }); } };
  const T = {
    current: cur, range,
    insert(axis, at) {
      const t = cur(); if (!t) return;
      doc().run(axis === 'r' ? 'Add row' : 'Add column', () => {
        shiftAttached(t, axis, at, 1);
        if (axis === 'r') { const rows = [...t.rows]; rows.splice(at, 0, t.rows[Math.max(0, at - 1)]); const cells = [...t.cells]; cells.splice(at, 0, t.cols.map(blank)); doc().set(t.id, { rows, cells, h: sum(rows) }); }
        else { const cols = [...t.cols]; cols.splice(at, 0, t.cols[Math.max(0, at - 1)]); doc().set(t.id, { cols, cells: t.cells.map((r) => { const n = [...r]; n.splice(at, 0, blank()); return n; }), w: sum(cols) }); }
      });
    },
    remove(axis) {
      const t = cur(), g = range(); if (!t || !g) return;
      const [a, b] = axis === 'r' ? [g.r0, g.r1] : [g.c0, g.c1], n = b - a + 1;
      if (n >= (axis === 'r' ? t.rows : t.cols).length) return app.ops.remove([t.id]);
      bd().stopEdit(); bd().cells = null;
      doc().run(axis === 'r' ? 'Delete rows' : 'Delete columns', () => {
        shiftAttached(t, axis, a, -n);
        if (axis === 'r') { const rows = t.rows.toSpliced(a, n); doc().set(t.id, { rows, cells: t.cells.toSpliced(a, n), h: sum(rows) }); } else { const cols = t.cols.toSpliced(a, n); doc().set(t.id, { cols, cells: t.cells.map((r) => r.toSpliced(a, n)), w: sum(cols) }); }
      });
    },
    resizeTo(R, C) {
      const t = cur(); if (!t) return; R = Math.max(1, Math.min(200, R)); C = Math.max(1, Math.min(60, C));
      bd().cells = null;
      doc().run('Table size', () => {
        const rows = Array.from({ length: R }, (_, k) => t.rows[k] ?? t.rows.at(-1)), cols = Array.from({ length: C }, (_, k) => t.cols[k] ?? t.cols.at(-1));
        doc().set(t.id, { rows, cols, cells: rows.map((_, r) => cols.map((_, c) => t.cells[r]?.[c] || blank())), w: sum(cols), h: sum(rows) });
      });
    },
    even(axis) { const t = cur(); if (!t) return; if (axis === 'r') { const v = t.h / t.rows.length; doc().run('Distribute rows', () => doc().set(t.id, { rows: t.rows.map(() => v) })); } else { const v = t.w / t.cols.length; doc().run('Distribute columns', () => doc().set(t.id, { cols: t.cols.map(() => v) })); } },
    eachCell(label, fn, key) {
      const t = cur(), g = range(); if (!t || !g) return;
      doc().run(label, () => doc().set(t.id, { cells: t.cells.map((r, y) => r.map((c, x) => (y >= g.r0 && y <= g.r1 && x >= g.c0 && x <= g.c1 ? { ...c, ...fn(c) } : c))) }), key);
    },
    styleCells: (p) => T.eachCell('Format cells', () => p, 'cells:' + Object.keys(p)),
    clearCells: () => T.eachCell('Clear cells', () => ({ t: '' })),
    move(dr, dc, extend) { const c = bd().cells, t = cur(); if (!c || !t) return; const r = Math.max(0, Math.min(t.rows.length - 1, c.r1 + dr)), k = Math.max(0, Math.min(t.cols.length - 1, c.c1 + dc)); bd().cells = extend ? { ...c, r1: r, c1: k } : { id: c.id, r0: r, c0: k, r1: r, c1: k }; bd().selChanged(); },
    // Tab and Enter while typing
    next(dr, dc) {
      const ed = bd().editing, t = doc().get(ed.id); let { r, c } = ed.cell; bd().stopEdit(); bd().select([t.id]);
      c += dc; if (c >= t.cols.length) { c = 0; r++; } if (c < 0) { c = t.cols.length - 1; r--; } r += dr; if (r < 0) return;
      bd().cells = { id: t.id, r0: 0, c0: 0, r1: 0, c1: 0 };
      if (r >= t.rows.length) T.insert('r', t.rows.length);
      bd().edit(t.id, { cell: { r, c }, all: true });
    },
    copyCells(dt, cut) { const t = cur(), g = range(); if (!g) return false; const s = t.cells.slice(g.r0, g.r1 + 1).map((r) => r.slice(g.c0, g.c1 + 1)); dt.setData('text/plain', s.map((r) => r.map((c) => plain(c.t)).join('\t')).join('\n')); if (cut) T.clearCells(); return true; },
    pasteCells(text) {
      const t = cur(), g = range(); if (!t || !g || !text) return false; const s = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
      const e = (v) => v.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
      doc().run('Paste', () => doc().set(t.id, { cells: t.cells.map((r, y) => r.map((c, x) => { const v = s[y - g.r0]?.[x - g.c0]; return v == null ? c : { ...c, t: e(v) }; })) })); return true;
    },

    overlay(t, ui, out, S) {
      const z = bd().view.z, a = S(t), W = t.w * z, H = t.h * z, put = (cls, data, st, ...k) => { const el = h('div', { class: 'tb ' + cls, data, style: Object.fromEntries(Object.entries(st).map(([p, v]) => [p, typeof v === 'number' ? v + 'px' : v])) }, ...k); ui.push(el); return el; };
      if (t.lock || doc().readOnly) return;
      put('mover', { h: 'tmove' }, { left: a.x - 22, top: a.y - 22 }, icon('i:arrows-out-cardinal', 13)).title = 'Move table';
      put('add', { h: 'tadd', k: 'c' }, { left: a.x + W + 6, top: a.y - 22 }, icon('i:plus', 13)).title = 'Add column';
      put('add', { h: 'tadd', k: 'r' }, { left: a.x - 22, top: a.y + H + 6 }, icon('i:plus', 13)).title = 'Add row';
      let x = 0, y = 0; const g = range();
      t.cols.forEach((c, k) => { if (g || c * z > 30) put('tag col' + (g && k >= g.c0 && k <= g.c1 ? ' on' : ''), { h: 'tcol', k }, { left: a.x + x * z, top: a.y - 20, width: c * z - 1 }, c * z > 26 ? colName(k) : ''); x += c; if (k < t.cols.length - 1 || true) put('sep v', { h: 'tw', k }, { left: a.x + x * z - 3, top: a.y, height: H }); });
      t.rows.forEach((r, k) => { put('tag row' + (g && k >= g.r0 && k <= g.r1 ? ' on' : ''), { h: 'trow', k }, { left: a.x - 22, top: a.y + y * z, height: r * z - 1 }, r * z > 14 ? k + 1 : ''); y += r; put('sep h', { h: 'th', k }, { left: a.x, top: a.y + y * z - 3, width: W }); });
      if (g) { const X = sum(t.cols.slice(0, g.c0)), Y = sum(t.rows.slice(0, g.r0)); put('range', {}, { left: a.x + X * z, top: a.y + Y * z, width: sum(t.cols.slice(g.c0, g.c1 + 1)) * z, height: sum(t.rows.slice(g.r0, g.r1 + 1)) * z }); }
    },
    handle(e, d) {
      const t = cur(); if (!t) return; const k = +d.k;
      if (d.h === 'tmove') { bd().cells = null; return bd().startMove(e); }
      if (d.h === 'tadd') return T.insert(d.k, d.k === 'r' ? t.rows.length : t.cols.length);
      if (d.h === 'tcol') { const c = bd().cells; bd().cells = { id: t.id, r0: 0, r1: t.rows.length - 1, c0: e.shiftKey && c ? c.c0 : k, c1: k }; return bd().selChanged(); }
      if (d.h === 'trow') { const c = bd().cells; bd().cells = { id: t.id, c0: 0, c1: t.cols.length - 1, r0: e.shiftKey && c ? c.r0 : k, r1: k }; return bd().selChanged(); }
      const col = d.h === 'tw';
      bd().capture(e, { start: () => doc().begin(col ? 'Column width' : 'Row height'), move: (q, p, g) => { if (col) { const cols = [...t.cols]; cols[k] = Math.max(24, t.cols[k] + p.x - g.p0.x); doc().set(t.id, { cols, w: sum(cols) }); } else { const rows = [...t.rows]; rows[k] = Math.max(20, t.rows[k] + p.y - g.p0.y); doc().set(t.id, { rows, h: sum(rows) }); } }, up: () => doc().commit() });
    },
  };
  return T;
}
const colName = (k) => (k > 25 ? String.fromCharCode(64 + Math.floor(k / 26)) : '') + String.fromCharCode(65 + (k % 26));
