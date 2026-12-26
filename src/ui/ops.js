// Everything that changes a selection: insert, clone, order, align, group, style, combine.
import { uid, union, center, clean, plain, r2, toWorld, esc, rebox } from './util.js';
import { shapePath, combine, parts, normalise, fromSubs, toSubs } from './shapes.js';
import { OPP, canConnect, SIDES } from './lines.js';
import { noteFill, shapeStyle } from './skin.js';
import { sum, hasText, GRID, cellBox } from './board.js';

const STYLE = ['fill', 'stroke', 'sw', 'dash', 'op', 'color', 'font', 'size', 'b', 'i', 'u', 's', 'align', 'valign', 'radius', 'shadow', 'style', 'start', 'end', 'route'];
export const CLIP = 'application/x-roamboard';

export function makeOps(app) {
  const doc = () => app.doc, bd = () => app.board;
  const run = (label, fn, key) => doc().run(label, fn, key);
  const each = (label, patch, key) => run(label, () => doc().batch(() => { for (const i of bd().editable) { const p = typeof patch === 'function' ? patch(i) : patch; if (p) doc().set(i.id, p); } }), key);
  const preset = (k) => app.prefs.presets?.[k] || {};

  // Free spot nearest the middle of the view. If the view is full, step aside from whatever sits in the middle.
  function spot(w, h) {
    const drop = app.dropAt, m = drop || bd().middle(); app.dropAt = null;
    let x = m.x - w / 2, y = m.y - h / 2;
    if (!drop) {
      const v = bd().visible, u = 1 / bd().view.z, gap = GRID * u, step = GRID * 2 * u, L = v.x + 100 * u, T = v.y + 60 * u, R = v.x + v.w - 30 * u, B = v.y + v.h - 70 * u;
      const taken = doc().order.filter((i) => i.type !== 'line' && i.type !== 'scene').map((i) => bd().box(i));
      const free = (X, Y) => taken.every((t) => X >= t.x + t.w + gap || X + w + gap <= t.x || Y >= t.y + t.h + gap || Y + h + gap <= t.y);
      let best = Infinity, at = null;
      const n = Math.min(40, Math.ceil(Math.max(v.w, v.h) / 2 / step));
      for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) {
        const X = x + a * step, Y = y + b * step, d = a * a + b * b * 1.3 - (a > 0 ? 0.5 : 0);
        if (d < best && (d <= 0 || (X >= L && Y >= T && X + w <= R && Y + h <= B)) && free(X, Y)) { best = d; at = [X, Y]; }
      }
      if (at) [x, y] = at;
    }
    if (app.prefs.snapGrid) { x = Math.round(x / GRID) * GRID; y = Math.round(y / GRID) * GRID; }
    for (let n = 0; n < 40 && doc().order.some((i) => Math.abs(i.x - x) < 8 && Math.abs(i.y - y) < 8); n++) { x += GRID; y += GRID; }
    return { x, y };
  }
  const scale = () => Math.min(4, Math.max(0.4, 1 / bd().view.z)); // new things look the same size at any zoom
  function insert(label, item, { edit, at, box, look } = {}) {
    if (doc().readOnly) return null; if (look) Object.assign(item, look(item)); // a color or size chosen on the tool wheel
    if (box) Object.assign(item, box); else if (at) app.dropAt = item.type === 'text' ? { x: at.x + item.w / 2, y: at.y } : at;
    if (item.x == null && item.type !== 'line') Object.assign(item, spot(item.w, item.h));
    const it = run(label, () => doc().put(item));
    if (bd().mode) bd().setMode(null);
    bd().select([it.id]);
    if (edit) bd().edit(it.id);
    return it.id;
  }

  const ops = {
    insert, spot, each,
    lineStyle: () => ({ stroke: 'auto', sw: 3, route: 'curve', ...preset('line') }),
    note(text = '', where) { const k = scale(), n = r2(200 * k); app.noteN = (app.noteN ?? -1) + 1; return insert('Add note', { type: 'note', w: n, h: n, r: 0, fill: app.prefs.lastNote || noteFill(app.bg), size: r2(22 * k), align: 'left', valign: 'top', text, ...scaleSize(preset('note'), k) }, { edit: !text, ...where }); },
    text(html = '', where) { const k = scale(), w = 60 * k, h = 26 * k; return insert('Add text', { type: 'text', w, h, r: 0, auto: true, size: r2(20 * k), align: 'left', text: html, ...scaleSize(preset('text'), k), ...(where?.box && { auto: undefined }) }, { edit: !html, ...where }); },
    shape(o, where) {
      const k = scale(), a = o.a || 1, ww = { arrow: 1.6, darrow: 1.8, pill: 2, parallelogram: 1.4, trapezoid: 1.4, cloud: 1.4, thought: 1.4, callout: 1.4, half: 2, process: 1.4, wave: 1.3 }[o.shape] || a, tall = { cylinder: 0.8, page: 0.78, drop: 0.75, bolt: 0.65, moon: 0.72 }[o.shape];
      const w = r2(150 * k * (tall ?? Math.min(ww, 2))), h = r2(ww > 2 ? w / ww : 150 * k);
      const id = insert('Add shape', { type: 'shape', w, h, r: 0, ...shapeStyle(app.bg), size: r2(18 * k), ...scaleSize(preset('shape'), k), ...(o.d ? { d: o.d, name: o.n } : { shape: o.shape }) }, where);
      bd().typeInto = id; // letters typed right after adding a shape go inside it
      return id;
    },
    line(o) {
      const k = scale(), m = app.dropAt || bd().middle(); app.dropAt = null;
      return insert('Add line', { type: 'line', x1: m.x - 90 * k, y1: m.y + (o.route === 'straight' ? 0 : 40 * k), x2: m.x + 90 * k, y2: m.y - (o.route === 'straight' ? 0 : 40 * k), ...ops.lineStyle(), ...o });
    },
    table(R = 3, C = 3, cells, where) {
      const k = scale(), cols = Array(C).fill(r2(140 * k)), rows = Array(R).fill(r2(42 * k));
      return insert('Add table', { type: 'table', w: sum(cols), h: sum(rows), r: 0, cols, rows, size: r2(16 * k), style: 'header', cells: cells || rows.map(() => cols.map(() => ({ t: '' }))), ...scaleSize(preset('table'), k) }, where);
    },

    /* ---------- copies ---------- */
    // Copies with fresh ids; links between copied items are kept, others dropped.
    fresh(items, dx, dy) {
      const ids = new Map(items.map((i) => [i.id, uid()])), gs = new Map();
      return [...items].sort((a, b) => a.z - b.z).map((i) => {
        const n = structuredClone(i); n.id = ids.get(i.id); delete n.lock; delete n.by; n.z = undefined;
        if (n.g) n.g = n.g.map((g) => gs.get(g) || (gs.set(g, uid()), gs.get(g)));
        if (n.type === 'line') { n.x1 += dx; n.x2 += dx; n.y1 += dy; n.y2 += dy; for (const k of ['from', 'to']) if (n[k]) ids.has(n[k].id) ? (n[k].id = ids.get(n[k].id)) : delete n[k]; } else { n.x += dx; n.y += dy; }
        if (n.attach) ids.has(n.attach.t) ? (n.attach.t = ids.get(n.attach.t)) : delete n.attach;
        return n;
      });
    },
    cloneInto(ids, dx, dy) { const its = ids.map((i) => doc().get(i)).filter(Boolean).map((i) => ops.baked(i)); return ops.fresh(its, dx, dy).map((n) => doc().put(n).id); },
    // A line with its current end positions written in, so it survives losing what it was attached to.
    baked(i) { if (i.type !== 'line' || (!i.from && !i.to)) return i; const g = app.routeOf(i); return { ...i, x1: g.a.x, y1: g.a.y, x2: g.b.x, y2: g.b.y }; },
    duplicate(dir) {
      const b = bd().boxAll(bd().sel); if (!b) return;
      const g = GRID, [dx, dy] = { left: [-(b.w + g), 0], right: [b.w + g, 0], up: [0, -(b.h + g)], down: [0, b.h + g] }[dir] || [g, g];
      bd().select(run('Duplicate', () => ops.cloneInto([...bd().sel], dx, dy)), { expand: false });
    },
    // Click on a connector arrow: a linked copy on that side.
    branch(id, side) {
      const i = doc().get(id), [, , dx, dy] = SIDES[side], gap = 90;
      const nid = run('Add linked copy', () => {
        const [n] = ops.fresh([{ ...i, g: undefined, text: i.text ? '' : i.text }], dx * (i.w + gap), dy * (i.h + gap));
        delete n.g; doc().put(n);
        doc().put({ type: 'line', x1: 0, y1: 0, x2: 0, y2: 0, ...ops.lineStyle(), end: 'arrow', from: { id, side }, to: { id: n.id, side: OPP[side] } });
        return n.id;
      });
      bd().select([nid]);
      if (hasText(i)) bd().edit(nid);
    },
    connect() {
      const its = bd().selected.filter(canConnect); if (its.length < 2) return;
      run('Add connection line', () => { for (let k = 1; k < its.length; k++) { const a = its[k - 1], b = its[k], A = center(a), B = center(b), h = Math.abs(B.x - A.x) > Math.abs(B.y - A.y), s = h ? (B.x > A.x ? 'e' : 'w') : B.y > A.y ? 's' : 'n'; doc().put({ type: 'line', x1: A.x, y1: A.y, x2: B.x, y2: B.y, ...ops.lineStyle(), end: 'arrow', from: { id: a.id, side: s }, to: { id: b.id, side: OPP[s] } }); } });
    },
    remove(ids = bd().editable.map((i) => i.id)) {
      if (!ids.length) return;
      const gone = new Set(ids);
      run('Delete', () => {
        for (const i of [...doc().items.values()]) if (i.type === 'line' && !gone.has(i.id) && (gone.has(i.from?.id) || gone.has(i.to?.id))) {
          const b = ops.baked(i); doc().set(i.id, { x1: b.x1, y1: b.y1, x2: b.x2, y2: b.y2, from: gone.has(i.from?.id) ? undefined : i.from, to: gone.has(i.to?.id) ? undefined : i.to });
        }
        for (const id of ids) doc().del(id);
      });
      bd().clear();
    },

    /* ---------- clipboard ---------- */
    copyData(dt, cut) {
      const its = bd().selected; if (!its.length) return false;
      dt.setData(CLIP, JSON.stringify({ items: its.map(ops.baked), n: 0 }));
      const t = its.filter((i) => i.text || i.type === 'table' || i.url).map((i) => i.url || (i.type === 'table' ? i.cells.map((r) => r.map((c) => plain(c.t)).join('\t')).join('\n') : plain(i.text)));
      dt.setData('text/plain', t.join('\n'));
      if (its.length === 1 && its[0].type === 'table') dt.setData('text/html', `<table>${its[0].cells.map((r) => `<tr>${r.map((c) => `<td>${c.t}</td>`).join('')}</tr>`).join('')}</table>`);
      if (cut) ops.remove();
      return true;
    },
    async pasteData(dt) {
      if (doc().readOnly) return;
      const own = dt.getData(CLIP);
      if (own) {
        const { items } = JSON.parse(own), here = items.every((i) => doc().get(i.id)), b = union(items.map((i) => (i.type === 'line' ? { x: Math.min(i.x1, i.x2), y: Math.min(i.y1, i.y2), w: Math.abs(i.x1 - i.x2), h: Math.abs(i.y1 - i.y2) } : i)));
        const p = app.lastClick; let dx = GRID, dy = GRID;
        if (p) { dx = p.x - b.x - b.w / 2; dy = p.y - b.y - b.h / 2; } else if (!here) { const m = bd().middle(); dx = m.x - b.x - b.w / 2; dy = m.y - b.y - b.h / 2; } else { app.pasteN = (app.pasteN || 0) + 1; dx = dy = GRID * app.pasteN; }
        app.lastClick = null;
        const { vet } = await import('./doc.js');
        bd().select(run('Paste', () => ops.fresh(items.map(vet).filter(Boolean), dx, dy).map((n) => doc().put(n).id)), { expand: false });
        return;
      }
      const files = [...dt.files], text = dt.getData('text/plain'), html = dt.getData('text/html'); if (app.lastClick) { app.dropAt = app.lastClick; app.lastClick = null; }
      const page = html && new DOMParser().parseFromString(html, 'text/html'), pics = page ? [...page.querySelectorAll('img[src]')] : [];
      if (pics.length === 1 && files.length < 2 && !page.body.textContent.trim() && !/\.(gif|webp|apng)$/i.test(files[0]?.name || '')) { const at = app.dropAt, m = await app.media.moving(pics[0].getAttribute('src')); app.dropAt = at; if (m) return app.media.addFiles([m]); }
      if (files.length === 1 && files[0].type === 'image/png') { const raw = await window.roam.clipGif(); if (raw) return app.media.addFiles([{ name: 'Animation.gif', data: raw, size: raw.length, type: 'image/gif' }]); }
      if (files.length) return app.media.addFiles(files);
      return ops.fromText(text, html);
    },
    async fromText(text, html) {
      const url = text.trim();
      if (/^(https?:\/\/|data:image\/)\S+$/i.test(url)) { const at = app.dropAt, m = await app.media.moving(url); app.dropAt = at; if (m) return app.media.addFiles([m]); }
      if (/^https?:\/\/\S+$/i.test(url)) return app.media.addLink(url);
      if (html && /<table/i.test(html)) {
        const rows = [...new DOMParser().parseFromString(html, 'text/html').querySelectorAll('tr')].slice(0, 200).map((r) => [...r.children].slice(0, 60).map((c) => ({ t: esc(c.textContent.trim()) })));
        const C = Math.max(...rows.map((r) => r.length), 0);
        if (C > 1 || rows.length > 1) return ops.table(rows.length, C, rows.map((r) => Array.from({ length: C }, (_, k) => r[k] || { t: '' })));
      }
      if (/\t/.test(text) && text.trim().includes('\n')) { const rows = text.replace(/\r/g, '').trimEnd().split('\n').slice(0, 200).map((l) => l.split('\t').slice(0, 60)); const C = Math.max(...rows.map((r) => r.length)); return ops.table(rows.length, C, rows.map((r) => Array.from({ length: C }, (_, k) => ({ t: esc(r[k] || '') })))); }
      if (!text.trim()) return null;
      const id = ops.text(html ? clean(html, { styles: false }) : esc(text).replace(/\r?\n/g, '<br>'));
      const i = doc().get(id); if (i.w > 520) run('Paste', () => doc().set(id, { auto: undefined, w: 520 }), null);
      return id;
    },

    /* ---------- order, align, group ---------- */
    order(how) {
      const sel = new Set(bd().editable.map((i) => i.id)); if (!sel.size) return;
      const all = doc().order, mine = all.filter((i) => sel.has(i.id)), rest = all.filter((i) => !sel.has(i.id));
      let at;
      if (how === 'front') at = rest.length; else if (how === 'back') at = 0;
      else { // step over the nearest thing that overlaps
        const b = bd().boxAll(sel), touch = (i) => { const q = bd().box(i); return q.x < b.x + b.w && b.x < q.x + q.w && q.y < b.y + b.h && b.y < q.y + q.h; };
        const below = rest.filter((i) => all.indexOf(i) < all.indexOf(how === 'forward' ? mine.at(-1) : mine[0])).length;
        if (how === 'forward') { let k = below; while (k < rest.length && !touch(rest[k])) k++; at = Math.min(rest.length, k + 1); } else { let k = below - 1; while (k >= 0 && !touch(rest[k])) k--; at = Math.max(0, k); }
      }
      const lo = rest[at - 1]?.z ?? (rest[0]?.z ?? 1) - mine.length - 1, hi = rest[at]?.z ?? lo + mine.length + 1;
      run('Arrange', () => {
        if ((hi - lo) / (mine.length + 1) < 1e-6) [...rest.slice(0, at), ...mine, ...rest.slice(at)].forEach((i, k) => doc().set(i.id, { z: k + 1 }));
        else mine.forEach((i, k) => doc().set(i.id, { z: lo + ((hi - lo) * (k + 1)) / (mine.length + 1) }));
      });
    },
    shiftUnit(u, dx, dy) { for (const i of u) if (i.type === 'line') doc().set(i.id, { x1: i.x1 + dx, x2: i.x2 + dx, y1: i.y1 + dy, y2: i.y2 + dy }); else doc().set(i.id, { x: i.x + dx, y: i.y + dy }); },
    align(how) {
      const us = bd().units(bd().editable).map((u) => ({ u, b: union(u.map((i) => bd().box(i))) })); if (us.length < 2) return;
      const B = union(us.map((q) => q.b));
      run('Align', () => { for (const { u, b } of us) { const [dx, dy] = { left: [B.x - b.x, 0], center: [B.x + B.w / 2 - b.x - b.w / 2, 0], right: [B.x + B.w - b.x - b.w, 0], top: [0, B.y - b.y], middle: [0, B.y + B.h / 2 - b.y - b.h / 2], bottom: [0, B.y + B.h - b.y - b.h] }[how]; ops.shiftUnit(u, dx, dy); } });
    },
    distribute(axis) {
      const [a, s] = axis === 'h' ? ['x', 'w'] : ['y', 'h'], us = bd().units(bd().editable).map((u) => ({ u, b: union(u.map((i) => bd().box(i))) })).sort((p, q) => p.b[a] + p.b[s] / 2 - q.b[a] - q.b[s] / 2);
      if (us.length < 3) return;
      const span = us.at(-1).b[a] + us.at(-1).b[s] - us[0].b[a], gap = (span - us.reduce((t, q) => t + q.b[s], 0)) / (us.length - 1);
      run('Distribute', () => { let p = us[0].b[a]; for (const { u, b } of us) { const d = p - b[a]; ops.shiftUnit(u, axis === 'h' ? d : 0, axis === 'h' ? 0 : d); p += b[s] + gap; } });
    },
    group() { const its = bd().editable; if (bd().units(its).length < 2) return; const g = uid(), at = bd().scope; run('Group', () => { for (const i of its) { const k = at ? (i.g || []).indexOf(at) + 1 : 0, n = [...(i.g || [])]; n.splice(k, 0, g); doc().set(i.id, { g: n }); } }); ops.order('front'); bd().select(its.map((i) => i.id)); },
    ungroup() { const its = bd().editable; run('Ungroup', () => { for (const i of its) { const g = bd().groupOf(i); if (g) { const n = i.g.filter((q) => q !== g); doc().set(i.id, { g: n.length ? n : undefined }); } } }); bd().selChanged(); },
    lock(on) { const its = bd().selected; run(on ? 'Lock' : 'Unlock', () => { for (const i of its) doc().set(i.id, { lock: on || undefined }); }); bd().selChanged(); },
    nudge(dx, dy) { if (!bd().editable.length) return; const ids = bd().movers(bd().sel); run('Move', () => bd().shift([...ids].map((i) => doc().get(i)), dx, dy), 'nudge:' + [...ids].join()); },
    flip(ax) { const k = ax === 'h' ? 'flipX' : 'flipY'; each('Flip', (i) => (i.type === 'shape' || i.type === 'image' ? { [k]: !i[k] || undefined, r: i.r ? 360 - i.r : i.r } : null)); },
    rotateBy(d) { each('Rotate', (i) => (i.type === 'table' || i.type === 'line' ? null : { r: ((((i.r || 0) + d) % 360) + 360) % 360 })); },
    setGeom(k, v) { if (!Number.isFinite(v)) return; each('Resize', (i) => { if (i.type === 'line') return null; if (k === 'r') return { r: ((v % 360) + 360) % 360 }; if (k === 'x' || k === 'y') return { [k]: v }; v = Math.max(4, v); const keep = bd().keepRatio([i]), w = k === 'w' ? v : keep ? (i.w * v) / i.h : i.w, h = k === 'h' ? v : keep ? (i.h * v) / i.w : i.h; return bd().scaled(i, w / i.w, h / i.h, { x: i.x, y: i.y, w, h }, i.type !== 'text' || k === 'h'); }); },

    /* ---------- style ---------- */
    copyStyle() { const i = bd().selected[0]; if (!i) return; app.styleClip = Object.fromEntries(STYLE.filter((k) => k in i).map((k) => [k, i[k]])); app.toast('Style copied'); },
    pasteStyle() { if (!app.styleClip) return; each('Paste style', (i) => Object.fromEntries(Object.entries(app.styleClip).filter(([k]) => accepts(i.type, k)))); },
    saveStyle() {
      const i = bd().selected[0]; if (!i) return; const k = 1 / scale();
      const p = Object.fromEntries(STYLE.filter((q) => q in i && accepts(i.type, q)).map((q) => [q, q === 'size' ? r2(i.size * k) : i[q]]));
      app.setPrefs({ presets: { ...app.prefs.presets, [i.type]: p } }); app.toast('New items of this kind will look like this one');
    },
    textStyle(patch, label = 'Format text') {
      const t = bd().cells && !bd().editing?.cell ? bd().cells : null;
      if (t) return app.tables.styleCells(patch);
      each(label, (i) => (hasText(i) || i.type === 'table' ? patch : null), 'style:' + Object.keys(patch).join());
    },
    list(kind) {
      const f = (html) => {
        const d = new DOMParser().parseFromString(`<body>${html || ''}</body>`, 'text/html').body, on = d.querySelector('ul,ol');
        const lines = on ? [...d.querySelectorAll('li')].map((l) => l.innerHTML) : (html || '').replace(/^<div>/, '').split(/<br\s*\/?>|<\/div>\s*<div[^>]*>|<div[^>]*>|<\/div>/).filter((x, n, a) => x || a.length === 1);
        if (kind === 'none') return lines.join('<br>');
        const st = { bullet: 'disc', dash: '"–  "', number: 'decimal' }[kind], tag = kind === 'number' ? 'ol' : 'ul';
        return clean(`<${tag} style='list-style-type:${st}'>${lines.map((l) => `<li>${l}</li>`).join('')}</${tag}>`);
      };
      if (bd().cells) return app.tables.eachCell('List', (c) => ({ t: f(c.t) }));
      each('List', (i) => (hasText(i) ? { text: f(i.text) } : null));
    },

    /* ---------- shapes ---------- */
    combine(op) {
      const its = bd().editable.filter((i) => i.type === 'shape').sort((a, b) => a.z - b.z); if (its.length < 2) return;
      const g = combine(its, op); if (!g) return app.toast('Nothing would be left. The shapes don’t overlap that way.');
      const { fill, stroke, sw, dash, op: o, size, color, text } = its[0];
      const id = run('Combine shapes', () => { const n = doc().put({ type: 'shape', r: 0, ...g, fill, stroke, sw, dash, op: o, size, color, text }); ops.remove(its.map((i) => i.id)); return n.id; });
      bd().select([id]);
    },
    canBreak: () => { const i = bd().selected[0]; return bd().sel.size === 1 && i?.type === 'shape' && !i.lock && (shapePath(i).match(/M/g) || []).length > 1 && parts(i).length > 1; },
    breakApart() { const i = bd().selected[0], ps = parts(i); const ids = run('Break apart', () => { const n = ps.map((p) => { const { id, g, shape, p: _, d, text, r, flipX, flipY, z, ...st } = i; return doc().put({ ...st, ...p, type: 'shape', r: 0 }).id; }); ops.remove([i.id]); return n; }); bd().select(ids); },
    makeEditable() {
      const i = bd().editable[0]; if (i?.type !== 'shape') return;
      if (!i.d) run('Make editable', () => doc().set(i.id, { d: normalise(fromSubs(toSubs(shapePath(i))), { x: 0, y: 0, w: i.w, h: i.h }), shape: undefined, p: undefined }));
      app.editPoints(i.id);
    },
    changeShape(o) { each('Change shape', (i) => (i.type === 'shape' ? (o.d ? { d: o.d, shape: undefined, p: undefined, open: undefined, name: o.n } : { shape: o.shape, d: undefined, p: undefined, open: undefined, name: undefined }) : null)); },
    // Fit an auto-size text box to a fixed width and back
    toggle(k, label) { const on = bd().editable.every((i) => i[k]); each(label, { [k]: on ? undefined : true }); },
    replaceItem(id, patch) { run('Replace', () => doc().set(id, patch)); },
    moveTo: (i, lx, ly) => toWorld(i, lx, ly), rebox, cellBox,
  };
  return ops;
}
const scaleSize = (p, k) => (p.size ? { ...p, size: r2(p.size * k) } : p);
export function accepts(type, k) {
  const text = ['color', 'font', 'size', 'b', 'i', 'u', 's', 'align'], border = ['stroke', 'sw', 'dash'];
  const m = { note: ['fill', 'valign', ...text], text: ['fill', ...text], shape: ['fill', 'op', 'valign', 'shadow', ...border, ...text], line: ['op', 'start', 'end', 'route', 'shadow', ...border], image: ['radius', 'shadow', ...border], video: ['radius', 'shadow'], table: ['style', 'color', 'font', 'size', 'align'], ink: ['color', 'op'] };
  return !!m[type]?.includes(k);
}
