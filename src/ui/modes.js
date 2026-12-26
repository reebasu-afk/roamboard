// Special canvas modes: drawing, the vector pen, point editing and cropping.
import { s, uid, r2, rot, toWorld, toLocal, rebox, center, aabb, overlaps, clamp, css } from './util.js';
import { PENS, held, inkItem, inkPath, inkWorld, cut, near, thin, smoothed, floodPath } from './ink.js';
import { isLight, noteFill, shapeStyle } from './skin.js';
import { GRID, hasText } from './board.js';
import { anchor } from './lines.js';
import { create } from './render.js';
import { BIG, ERASER, inkCursor, penCursor, placeCursor } from './cursors.js';
import { toSubs, fromSubs, shapePath, pathBounds, normalise, splitAt, mapPath } from './shapes.js';

/* ---------- putting things on the board ---------- */
// Click to place at the usual size, or drag to size it.
export class Place {
  name = 'place';
  constructor(app, kind, o = {}) { this.app = app; this.b = app.board; this.doc = app.doc; this.kind = kind; this.o = o; }
  get cursor() { const k = this.kind, o = this.o; return placeCursor(k === 'shape' && ['rect', 'ellipse'].includes(o.shape) ? o.shape : k === 'line' && o.end ? 'arrow' : k, this.app.prefs.lastNote || noteFill(this.app.bg)); }
  snap(p) { return this.app.prefs.snapGrid ? { x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID } : p; }
  down(e, p) {
    if (this.doc.readOnly) return null;
    if (this.kind === 'line') return this.line(e, p);
    const a = this.snap(p), rect = (q, w) => { w = this.snap(w); let W = w.x - a.x, H = w.y - a.y; if (q.shiftKey || this.kind === 'note') { const m = Math.max(Math.abs(W), Math.abs(H)); W = Math.sign(W || 1) * m; H = Math.sign(H || 1) * m; } return { x: Math.min(a.x, a.x + W), y: Math.min(a.y, a.y + H), w: Math.abs(W), h: Math.abs(H) }; };
    const click = () => {
      const i = this.kind === 'text' && this.b.at(p); if (i && hasText(i) && !i.lock) { this.b.setMode(null); return this.b.edit(i.id, { at: e }); }
      this.add(p);
    };
    if (this.kind === 'table') return { click, up: (q, w) => this.add(w) };
    return { slop: 4, click, move: (q, w) => { this.box = rect(q, w); this.b.drawOver(); }, cancel: () => { this.box = null; }, up: () => { const r = this.box, z = this.b.view.z; this.box = null; r && (r.w * z > 12 || r.h * z > 12) ? this.add(null, { ...r, w: r2(Math.max(r.w, 12 / z)), h: r2(Math.max(r.h, 12 / z)) }) : this.add(p); } };
  }
  add(at, box) { this.app.dropAt = null; this.app.ops[this.kind === 'shape' ? 'shape' : this.kind](...(this.kind === 'shape' ? [this.o] : this.kind === 'table' ? [3, 3, null] : ['']), { ...(box ? { box } : { at }), look: this.look }); }
  line(e, p) {
    const from = this.b.portAt(p); let id = null; const z = this.b.view.z;
    return {
      slop: 4, click: () => { this.app.dropAt = p; this.app.ops.line(this.o); },
      start: () => this.doc.begin('Add line'),
      move: (q, w) => {
        id ||= this.doc.put({ ...this.app.ops.lineStyle(), type: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y, ...(from && { from }), ...this.o }).id;
        const to = this.b.portAt(w, from?.id);
        if (q.shiftKey && !to) { const t = Math.round(Math.atan2(w.y - p.y, w.x - p.x) / (Math.PI / 12)) * (Math.PI / 12), d = Math.hypot(w.x - p.x, w.y - p.y); w = { x: p.x + Math.cos(t) * d, y: p.y + Math.sin(t) * d }; }
        this.doc.set(id, { x2: w.x, y2: w.y, to: to || undefined }); this.port = to; this.b.drawOver();
      },
      up: () => { this.port = null; this.doc.commit(); this.b.setMode(null); if (id) this.b.select([id]); }, cancel: () => { this.port = null; },
    };
  }
  key(e) {
    if (e.key === 'Escape') { this.b.setMode(null); return true; }
    if (e.key === 'Enter') { this.app.dropAt = null; const k = this.kind; k === 'shape' ? this.app.ops.shape(this.o) : k === 'line' ? this.app.ops.line(this.o) : this.app.ops[k](); return true; } // no mouse needed
    return false;
  }
  context() { this.b.setMode(null); }
  overlay({ out, S, z }) {
    const r = this.box; if (r) { const a = S(r); out.push(s('path', { d: this.kind === 'shape' && this.o.shape ? shapePath({ ...this.o, w: r.w, h: r.h }) : `M0 0H${r.w}V${r.h}H0Z`, transform: `translate(${a.x} ${a.y}) scale(${z})`, class: 'placing', 'stroke-width': 1.5 / z })); }
    if (this.port) { const i = this.doc.get(this.port.id); if (i) for (const k of ['n', 'e', 's', 'w', 'c']) { const q = S(anchor(i, k)); out.push(s('circle', { cx: q.x, cy: q.y, r: 5, class: 'port' + (k === this.port.side ? ' on' : '') })); } }
  }
}
export class Hand {
  name = 'hand'; cursor = 'grab';
  constructor(app) { this.b = app.board; }
  down(e) { this.b.pan(e); return null; }
  key(e) { if (e.key !== 'Escape') return false; this.b.setMode(null); return true; }
}

/* ---------- drawing ---------- */
export class Ink {
  name = 'ink'; ink = true;
  constructor(app) { this.app = app; this.b = app.board; this.doc = app.doc; this.group = uid(); this.lasso = null; this.picked = new Set(); this.st = app.prefs.ink; }
  get tool() { return this.st.tool; }
  set(p) { Object.assign(this.st, p); this.app.setPrefs({ ink: this.st }); if (p.tool && p.tool !== 'lasso') this.picked.clear(); this.eraseAt = null; this.b.pointer(); this.b.drawOver(); this.app.renderDraw(); }
  get cursor() { return inkCursor(this.st, isLight(this.app.bg) ? '#232322' : '#fbfaf6'); }
  hover(e, p) { if (this.tool !== 'eraser' || this.cursor !== 'none') return; this.eraseAt = { ...p, r: ERASER[this.st.sizes.eraser ?? 1] / this.b.view.z }; this.b.drawOver(); }
  size() { return PENS[this.tool]?.sizes[this.st.sizes[this.tool] ?? 1] ?? 4; }
  exit() { clearTimeout(this.rest); this.live?.remove(); this.app.renderDraw(); }
  strokes() { return this.doc.order.filter((i) => i.type === 'ink' && !i.lock); }
  down(e, p) {
    if (this.doc.readOnly) return null;
    if (this.tool === 'lasso') return this.lassoDown(e, p);
    if (this.tool === 'eraser' || (e.pointerType === 'pen' && e.buttons & 32)) return this.erase(p);
    if (this.tool === 'fill') { this.fill(p); return null; }
    const z = this.b.view.z, size = r2(this.size() / z), pr = (q) => (e.pointerType === 'pen' ? q.pressure || 0.5 : 0.5);
    const o = { tool: this.tool, size, color: this.st.color, op: this.st.op, ...(e.pointerType === 'pen' && { pressure: true }), ...(this.tool === 'reed' && { angle: this.st.angle }) };
    const pts = [[p.x, p.y, pr(e)]];
    const el = s('svg', { class: 'live', overflow: 'visible' }), pa = s('path', { fill: css(o.color), opacity: (o.op ?? 1) * PENS[o.tool].op });
    el.append(pa); el.style.zIndex = 1e6; this.b.world.append(el); this.live = el;
    const even = () => smoothed(pts, ((this.st.smooth ?? 50) * 0.16) / z), draw = () => pa.setAttribute('d', inkPath({ ...o, pts: even().flat() })); draw();
    // Rest at the end of a stroke and it becomes an arrow, line or shape. Until release, a line's end still follows the pointer.
    const HOLD = 550; let snap = null, still = [e.clientX, e.clientY], ghost = null;
    const asLine = () => ({ type: 'line', x1: pts[0][0], y1: pts[0][1], x2: snap.x, y2: snap.y, stroke: o.color, op: (o.op ?? 1) * PENS[o.tool].op, sw: r2(Math.min(24 / z, Math.max(1.5 / z, o.size * 0.8))), ...snap.line });
    const show = () => { if (snap.line) { ghost?.remove(); ghost = create({ id: 'held', z: 0, ...asLine() }, { get: () => null, live: false, wait: () => {} }); ghost.style.pointerEvents = 'none'; ghost.style.zIndex = 1e6; pa.setAttribute('d', ''); this.b.world.append(ghost); } else pa.setAttribute('d', inkPath({ ...o, ...(snap.tip ? { tip: true, pts: even().flat() } : { pressure: true, pts: snap.pts.flat() }) })); };
    const rest = () => { const l = pts.at(-1), r = held(pts.map((q) => [q[0] * z, q[1] * z, q[2]]), this.st.hold || 'auto'); if (!r) return; snap = { ...r, x: l[0], y: l[1], pts: r.pts?.map((q) => [q[0] / z, q[1] / z, 0.5]) }; show(); };
    const finish = () => { clearTimeout(this.rest); ghost?.remove(); el.remove(); this.live = null; };
    return {
      slop: 0,
      move: (q) => { if (snap) { if (snap.line) { const w = this.b.toWorldPt(q); snap.x = w.x; snap.y = w.y; show(); } return; } if (Math.hypot(q.clientX - still[0], q.clientY - still[1]) > 4) { still = [q.clientX, q.clientY]; clearTimeout(this.rest); this.rest = setTimeout(rest, HOLD); } for (const c of q.getCoalescedEvents?.().length ? q.getCoalescedEvents() : [q]) { const w = this.b.toWorldPt(c), l = pts.at(-1); if (Math.hypot(w.x - l[0], w.y - l[1]) * z > 0.7) pts.push([w.x, w.y, pr(c)]); } if (q.shiftKey) pts.splice(1, pts.length - 2); draw(); },
      click: () => { finish(); this.add([...pts, [p.x + 0.1 / z, p.y + 0.1 / z, pts[0][2]]], o); },
      up: () => { finish(); if (snap) return snap.line ? void this.doc.run('Draw arrow', () => this.doc.put(asLine())) : this.add(snap.pts || thin(even(), 0.18 / z), { ...o, ...(snap.tip ? { tip: true } : { pressure: true }) }); this.add(thin(even(), 0.18 / z), o); },
      cancel: finish,
    };
  }
  add(ps, o) { this.doc.run('Draw', () => this.doc.put({ ...inkItem(ps, o), g: [this.group] })); }
  erase(p) {
    const obj = this.st.erase === 'object', z = this.b.view.z, R = () => (ERASER[this.st.sizes.eraser ?? 1] / z);
    const wipe = (q) => {
      const r = obj ? 5 / z : R(); this.eraseAt = { ...q, r };
      for (const i of this.strokes()) {
        const b = aabb(i); if (!overlaps(b, { x: q.x - r, y: q.y - r, w: 2 * r, h: 2 * r })) continue;
        if (i.d) { if (obj && this.inFill(i, q)) this.doc.del(i.id); continue; }
        const ps = inkWorld(i, toWorld), wide = (i.size / 2) * (i.w / i.vw);
        if (obj) { if (near(ps, q, r + wide)) this.doc.del(i.id); continue; }
        const runs = cut(ps, q, r + wide * 0.5); if (!runs) continue;
        const { id, x, y, w, h, vw, vh, r: _, pts, z: zi, tip, ...st } = i, k = i.w / i.vw, end = ps.at(-1);
        this.doc.del(id); runs.forEach((n, m) => this.doc.put({ ...inkItem(n, { ...st, size: i.size * k, ...(tip && Math.hypot(n.at(-1)[0] - end[0], n.at(-1)[1] - end[1]) < 1 && { tip }) }), z: zi + m * 1e-5 }));
      }
      this.b.drawOver();
    };
    this.doc.begin('Erase'); wipe(p);
    const end = () => { this.eraseAt = null; this.doc.commit(); };
    return { slop: 0, move: (e, q) => wipe(q), up: end, click: end, cancel: () => { this.eraseAt = null; } };
  }
  inFill(i, p) { const l = toLocal(i, p.x, p.y); return document.createElement('canvas').getContext('2d').isPointInPath(new Path2D(i.d), (l.x * i.vw) / i.w, (l.y * i.vh) / i.h, 'evenodd'); }
  // Draw visible strokes into a canvas context, `k` canvas pixels per world unit.
  paint(g, v, k) {
    g.fillStyle = g.strokeStyle = '#000';
    for (const i of this.doc.order) {
      if (!overlaps(aabb({ ...i, x: i.x ?? Math.min(i.x1, i.x2), y: i.y ?? Math.min(i.y1, i.y2), w: i.w ?? Math.abs(i.x1 - i.x2) + 1, h: i.h ?? Math.abs(i.y1 - i.y2) + 1 }), v)) continue;
      g.setTransform(k, 0, 0, k, -v.x * k, -v.y * k);
      if (i.type === 'ink' && i.tool !== 'fill') { const c = center(i); g.translate(c.x, c.y); g.rotate(((i.r || 0) * Math.PI) / 180); g.scale(i.w / i.vw, i.h / i.vh); g.translate(-i.vw / 2, -i.vh / 2); g.fill(new Path2D(inkPath(i))); }
      else if (i.type === 'shape') { const c = center(i); g.translate(c.x, c.y); g.rotate(((i.r || 0) * Math.PI) / 180); g.translate(-i.w / 2, -i.h / 2); g.lineWidth = Math.max(i.sw || 1, 1.5 / k); g.stroke(new Path2D(shapePath(i))); }
      else if (i.type === 'line') { g.lineWidth = i.sw || 2; g.stroke(new Path2D(this.app.routeOf(i).d)); }
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  fill(p) {
    const v = this.b.visible, k = Math.min(3, 1800 / Math.max(v.w, v.h)), w = Math.ceil(v.w * k), h = Math.ceil(v.h * k);
    const d = floodPath(w, h, (p.x - v.x) * k, (p.y - v.y) * k, (g) => this.paint(g, v, k));
    if (!d) return this.app.toast('Click inside an area that is closed on all sides, with all of it in view.');
    const b = pathBounds(d), vw = b.w / k, vh = b.h / k;
    const under = this.strokes().find((i) => overlaps(aabb(i), { x: p.x, y: p.y, w: 1, h: 1 }));
    this.doc.run('Fill', () => this.doc.put({ type: 'ink', tool: 'fill', size: 1, r: 0, color: this.st.color, op: this.st.op, x: v.x + b.x / k, y: v.y + b.y / k, w: vw, h: vh, vw, vh, d: mapPath(d, (x, y) => [(x - b.x) / k, (y - b.y) / k]), g: under?.g || [this.group], z: Math.min(...this.strokes().map((i) => i.z), this.doc.top()) - 0.5 }));
  }
  lassoDown(e, p) {
    const hitP = [...this.picked].map((id) => this.doc.get(id)).filter(Boolean);
    const on = this.strokes().reverse().find((i) => (i.d ? this.inFill(i, p) : near(inkWorld(i, toWorld), p, (i.size / 2) * (i.w / i.vw) + 6 / this.b.view.z)));
    const inBox = hitP.length && ((b) => p.x > b.x && p.y > b.y && p.x < b.x + b.w && p.y < b.y + b.h)(this.b.boxAll(this.picked));
    if (on || inBox) {
      if (on && !this.picked.has(on.id) && !inBox) { if (!e.shiftKey) this.picked.clear(); this.picked.add(on.id); this.app.renderDraw(); this.b.drawOver(); }
      const its = [...this.picked].map((id) => this.doc.get(id));
      return { start: () => this.doc.begin('Move strokes'), move: (q, w, d) => its.forEach((i) => this.doc.set(i.id, { x: i.x + w.x - d.p0.x, y: i.y + w.y - d.p0.y })), up: () => this.doc.commit() };
    }
    if (!e.shiftKey) this.picked.clear();
    this.lasso = [p]; this.b.drawOver(); this.app.renderDraw();
    return { move: (q, w) => { this.lasso.push(w); this.b.drawOver(); }, click: () => { this.lasso = null; this.b.drawOver(); }, cancel: () => { this.lasso = null; }, up: () => {
      const path = new Path2D('M' + this.lasso.map((q) => `${q.x} ${q.y}`).join('L') + 'Z'), g = document.createElement('canvas').getContext('2d');
      for (const i of this.strokes()) { const ps = i.d ? [[center(i).x, center(i).y]] : inkWorld(i, toWorld); if (ps.filter((q) => g.isPointInPath(path, q[0], q[1])).length > ps.length * 0.5) this.picked.add(i.id); }
      this.lasso = null; this.b.drawOver(); this.app.renderDraw();
    } };
  }
  remove() { const ids = [...this.picked]; this.picked.clear(); this.app.ops.remove(ids); this.app.renderDraw(); }
  recolor(c) { this.doc.run('Recolor', () => { for (const id of this.picked) this.doc.set(id, { color: c }); }); }
  duplicate() { this.picked = new Set(this.doc.run('Duplicate', () => this.app.ops.cloneInto([...this.picked], 20 / this.b.view.z, 20 / this.b.view.z))); this.b.drawOver(); }
  merge() { const g = uid(); this.doc.run('Merge', () => { for (const id of this.picked) this.doc.set(id, { g: [g] }); }); this.app.toast('These strokes now move as one drawing'); }
  separate() { this.doc.run('Separate', () => { for (const id of this.picked) this.doc.set(id, { g: undefined }); }); this.app.toast('Each stroke is now its own item'); }
  key(e) {
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.picked.size) { this.remove(); return true; }
    if (e.key === 'Escape' || e.key === 'Enter') { if (this.picked.size) { this.picked.clear(); this.b.drawOver(); this.app.renderDraw(); } else this.b.setMode(null); return true; }
    return false;
  }
  context(e) { if (this.picked.size) this.app.menuAt(e, 'strokes'); }
  overlay({ out, S, z }) {
    for (const id of this.picked) if (!this.doc.get(id)) this.picked.delete(id);
    if (this.picked.size) { const b = this.b.boxAll(this.picked), a = S(b); out.push(s('rect', { x: a.x - 4, y: a.y - 4, width: b.w * z + 8, height: b.h * z + 8, class: 'selbox dash' })); }
    if (this.lasso) out.push(s('path', { d: 'M' + this.lasso.map((p) => { const q = S(p); return `${r2(q.x)} ${r2(q.y)}`; }).join('L'), class: 'lasso' }));
    if (this.eraseAt) { const q = S(this.eraseAt); out.push(s('circle', { cx: q.x, cy: q.y, r: this.eraseAt.r * z, class: 'eraser' })); }
  }
}

/* ---------- vector pen ---------- */
export class Pen {
  name = 'pen'; cursor = penCursor;
  constructor(app) { this.app = app; this.b = app.board; this.pts = []; }
  down(e, p) {
    const z = this.b.view.z, a = this.pts[0];
    if (this.pts.length > 1 && Math.hypot(p.x - a.x, p.y - a.y) * z < 10) { this.finish(true); return null; }
    if (e.shiftKey && this.pts.length) { const l = this.pts.at(-1), t = Math.round(Math.atan2(p.y - l.y, p.x - l.x) / (Math.PI / 4)) * (Math.PI / 4), d = Math.hypot(p.x - l.x, p.y - l.y); p = { x: l.x + Math.cos(t) * d, y: l.y + Math.sin(t) * d }; }
    const n = { x: p.x, y: p.y, i: [0, 0], o: [0, 0] }; this.pts.push(n); this.hoverAt = null; this.b.drawOver();
    return { move: (q, w) => { n.o = [w.x - n.x, w.y - n.y]; n.i = [-n.o[0], -n.o[1]]; this.b.drawOver(); }, up: () => {} };
  }
  hover(e, p) { this.hoverAt = p; this.b.drawOver(); }
  finish(closed) {
    const pts = this.pts; this.pts = [];
    if (pts.length > 1) {
      const d = fromSubs([{ closed, pts }]), b = pathBounds(d), st = this.app.prefs.presets?.shape || {};
      const id = this.app.ops.insert('Draw shape', { type: 'shape', r: 0, x: b.x, y: b.y, w: b.w, h: b.h, d: normalise(d, b), size: 18, ...(closed ? { ...shapeStyle(this.app.bg), ...st } : { fill: 'none', stroke: 'auto', sw: 2.5, open: true }), name: 'Custom shape' });
      if (id) this.b.select([id]);
    }
    if (this.b.mode === this) this.b.setMode(null);
  }
  key(e) {
    if (e.key === 'Enter') { this.finish(false); return true; }
    if (e.key === 'Escape') { this.pts = []; this.b.setMode(null); return true; }
    if (e.key === 'Backspace' || e.key === 'Delete') { this.pts.pop(); this.b.drawOver(); return true; }
    return false;
  }
  dbl() { this.pts.pop(); this.finish(false); }
  overlay({ out, S, z }) {
    if (!this.pts.length) return;
    const pts = this.hoverAt ? [...this.pts, { ...this.hoverAt, i: [0, 0], o: [0, 0] }] : this.pts;
    out.push(s('path', { d: fromSubs([{ closed: false, pts }]), transform: `translate(${this.b.view.x} ${this.b.view.y}) scale(${z})`, class: 'penline', 'stroke-width': 2 / z }));
    this.pts.forEach((p, k) => { const q = S(p); out.push(s('circle', { cx: q.x, cy: q.y, r: k ? 4.5 : 6, class: 'pt' + (k ? '' : ' first') })); });
    const l = this.pts.at(-1); if (l.o[0] || l.o[1]) { const a = S({ x: l.x + l.i[0], y: l.y + l.i[1] }), b = S({ x: l.x + l.o[0], y: l.y + l.o[1] }); out.push(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'hline' }), ...[a, b].map((q) => s('circle', { cx: q.x, cy: q.y, r: 3.5, class: 'hpt' }))); }
  }
}

/* ---------- editing the points of a shape ---------- */
export class Points {
  name = 'points';
  constructor(app, id) { this.app = app; this.b = app.board; this.doc = app.doc; this.id = id; this.cur = null; this.load(); }
  load() { const i = this.doc.get(this.id); this.base = i; this.subs = i ? toSubs(shapePath(i)) : []; if (this.cur && !this.subs[this.cur[0]]?.pts[this.cur[1]]) this.cur = null; }
  save(label = 'Edit shape', solo = true) {
    const d = fromSubs(this.subs), b = pathBounds(d), i = this.base;
    const f = () => this.doc.set(this.id, { d: normalise(d, b), shape: undefined, p: undefined, ...rebox(i, { ...b, x: i.flipX ? i.w - b.x - b.w : b.x, y: i.flipY ? i.h - b.y - b.h : b.y }) });
    solo ? this.doc.run(label, f) : f();
  }
  local(p) { const l = toLocal(this.base, p.x, p.y); return { x: this.base.flipX ? this.base.w - l.x : l.x, y: this.base.flipY ? this.base.h - l.y : l.y }; }
  world(x, y) { const i = this.base; return toWorld(i, i.flipX ? i.w - x : x, i.flipY ? i.h - y : y); }
  pick(p) {
    const R = 9 / this.b.view.z, near2 = (x, y) => { const q = this.world(x, y); return Math.hypot(q.x - p.x, q.y - p.y) < R; };
    if (this.cur) { const c = this.subs[this.cur[0]].pts[this.cur[1]]; for (const h of ['i', 'o']) if ((c[h][0] || c[h][1]) && near2(c.x + c[h][0], c.y + c[h][1])) return { h, s: this.cur[0], k: this.cur[1] }; }
    for (let q = 0; q < this.subs.length; q++) for (let k = 0; k < this.subs[q].pts.length; k++) if (near2(this.subs[q].pts[k].x, this.subs[q].pts[k].y)) return { s: q, k };
    for (let q = 0; q < this.subs.length; q++) { const n = this.subs[q].pts.length; for (let k = 0; k < (this.subs[q].closed ? n : n - 1); k++) { const m = this.mid(q, k); if (near2(m.x, m.y)) return { mid: true, s: q, k }; } }
    return null;
  }
  mid(q, k) {
    const P = this.subs[q].pts, a = P[k], b = P[(k + 1) % P.length];
    return { x: (a.x + 3 * (a.x + a.o[0]) + 3 * (b.x + b.i[0]) + b.x) / 8, y: (a.y + 3 * (a.y + a.o[1]) + 3 * (b.y + b.i[1]) + b.y) / 8 };
  }
  down(e, p) {
    if (this.doc.readOnly) return null;
    this.load(); let t = this.pick(p);
    if (!t) { if (!this.app.board.at(p, (i) => i.id === this.id)) this.b.setMode(null); return null; }
    const split = t.mid;
    if (!split) this.cur = [t.s, t.k];
    this.b.drawOver();
    return {
      start: () => { this.doc.begin('Edit shape'); if (split) { const k = splitAt(this.subs, t.s, t.k); t = { s: t.s, k }; this.cur = [t.s, k]; } const c = this.subs[t.s].pts[t.k]; t.c = c; t.o = structuredClone(c); },
      move: (q, w, d) => {
        const a = this.local(d.p0), b = this.local(w), dx = b.x - a.x, dy = b.y - a.y, c = t.c;
        if (t.h) { const o = t.h === 'i' ? 'o' : 'i', smooth = !q.altKey && Math.abs(t.o.i[0] * t.o.o[1] - t.o.i[1] * t.o.o[0]) < 0.05 * Math.hypot(...t.o.i) * Math.hypot(...t.o.o) && Math.hypot(...t.o[o]) > 0; c[t.h] = [t.o[t.h][0] + dx, t.o[t.h][1] + dy]; if (smooth) { const L = Math.hypot(...t.o[o]), n = Math.hypot(...c[t.h]) || 1; c[o] = [(-c[t.h][0] / n) * L, (-c[t.h][1] / n) * L]; } }
        else { c.x = t.o.x + dx; c.y = t.o.y + dy; }
        this.save('', false);
      },
      up: () => { this.doc.commit(); this.load(); this.b.drawOver(); }, cancel: () => setTimeout(() => { this.load(); this.b.drawOver(); }),
    };
  }
  smooth(q, k, on) {
    const P = this.subs[q].pts, c = P[k], n = P.length, a = P[(k - 1 + n) % n], b = P[(k + 1) % n];
    if (!on) { c.i = [0, 0]; c.o = [0, 0]; } else { const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1, la = Math.hypot(c.x - a.x, c.y - a.y) / 3, lb = Math.hypot(b.x - c.x, b.y - c.y) / 3; c.i = [(-dx / L) * la, (-dy / L) * la]; c.o = [(dx / L) * lb, (dy / L) * lb]; }
    this.save(); this.load(); this.b.drawOver();
  }
  dbl(e, p) { this.load(); const t = this.pick(p); if (!t) return this.b.setMode(null); if (t.mid) { this.cur = [t.s, splitAt(this.subs, t.s, t.k)]; this.save('Add point'); this.load(); return this.b.drawOver(); } const c = this.subs[t.s].pts[t.k]; this.smooth(t.s, t.k, !(c.i[0] || c.i[1] || c.o[0] || c.o[1])); }
  removePoint() { const [q, k] = this.cur; const P = this.subs[q].pts; if (P.length <= 2) return; P.splice(k, 1); this.cur = null; this.save('Delete point'); this.load(); this.b.drawOver(); }
  context(e, p) { this.load(); const t = this.pick(p); if (!t || t.h) return; if (!t.mid) this.cur = [t.s, t.k]; this.b.drawOver(); this.app.menuAt(e, 'point', t); }
  key(e) { if (e.key === 'Escape' || e.key === 'Enter') { this.b.setMode(null); return true; } if ((e.key === 'Delete' || e.key === 'Backspace') && this.cur) { this.removePoint(); return true; } return false; }
  overlay({ out, S, z }) {
    const i = this.doc.get(this.id); if (!i) return setTimeout(() => this.b.setMode(null));
    if (i !== this.base && !this.b.drag) this.load(); 
    // While dragging, the stored item has already been re-boxed, so draw from the item itself.
    const subs = this.b.drag?.on ? this.subs : toSubs(shapePath(i)), W = this.b.drag?.on ? (x, y) => this.world(x, y) : (x, y) => toWorld(i, i.flipX ? i.w - x : x, i.flipY ? i.h - y : y);
    const c = (x, y, r, cls) => { const q = S(W(x, y)); out.push(s('circle', { cx: q.x, cy: q.y, r, class: cls })); return q; };
    subs.forEach((sb, q) => { const n = sb.pts.length; if (n < 120) for (let k = 0; k < (sb.closed ? n : n - 1); k++) { const m = this.mid.call({ subs }, q, k); c(m.x, m.y, 3, 'mpt'); } });
    if (this.cur) { const p = subs[this.cur[0]]?.pts[this.cur[1]]; if (p) for (const h of ['i', 'o']) if (p[h][0] || p[h][1]) { const a = S(W(p.x, p.y)), b = S(W(p.x + p[h][0], p.y + p[h][1])); out.push(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'hline' })); c(p.x + p[h][0], p.y + p[h][1], 4, 'hpt'); } }
    subs.forEach((sb, q) => sb.pts.forEach((p, k) => c(p.x, p.y, 5, 'pt' + (this.cur?.[0] === q && this.cur?.[1] === k ? ' on' : ''))));
  }
}

/* ---------- crop ---------- */
export class Crop {
  name = 'crop';
  constructor(app, id) { this.app = app; this.b = app.board; this.doc = app.doc; this.id = id; const i = this.doc.get(id); this.was = i; const k = i.crop || { x: 0, y: 0, w: 1, h: 1 }; this.full = { x: (-k.x / k.w) * i.w, y: (-k.y / k.h) * i.h, w: i.w / k.w, h: i.h / k.h }; this.win = { x: 0, y: 0, w: i.w, h: i.h }; this.ghost(); }
  ghost() { const el = this.b.nodes.get(this.id); const m = el.querySelector('.pic').firstChild; this.gh = m.cloneNode(); if (m.width && m.tagName === 'CANVAS') this.gh.getContext('2d').drawImage(m, 0, 0); this.gh.className = 'ghost'; el.prepend(this.gh); this.apply(); }
  apply() {
    const el = this.b.nodes.get(this.id), f = this.full, w = this.win, img = el.querySelector('.pic').firstChild, pic = el.querySelector('.pic');
    Object.assign(this.gh.style, { left: f.x + 'px', top: f.y + 'px', width: f.w + 'px', height: f.h + 'px' });
    Object.assign(pic.style, { left: w.x + 'px', top: w.y + 'px', width: w.w + 'px', height: w.h + 'px', right: 'auto', bottom: 'auto', clipPath: 'none' });
    Object.assign(img.style, { left: f.x - w.x + 'px', top: f.y - w.y + 'px', width: f.w + 'px', height: f.h + 'px' }); this.b.drawOver();
  }
  down(e, p) {
    const i = this.was, z = this.b.view.z, l = toLocal(i, p.x, p.y), w = this.win, R = 12 / z, f0 = { ...this.full }, w0 = { ...w };
    const nx = Math.abs(l.x - w.x) < R ? -1 : Math.abs(l.x - w.x - w.w) < R ? 1 : 0, ny = Math.abs(l.y - w.y) < R ? -1 : Math.abs(l.y - w.y - w.h) < R ? 1 : 0;
    const within = l.x > w.x - R && l.y > w.y - R && l.x < w.x + w.w + R && l.y < w.y + w.h + R;
    const inFull = l.x > f0.x && l.y > f0.y && l.x < f0.x + f0.w && l.y < f0.y + f0.h;
    if (!within && !inFull) { this.done(); return null; }
    const edge = within && (nx || ny);
    return { slop: 0, up: () => {}, move: (q, t, d) => {
      const v = rot(t.x - d.p0.x, t.y - d.p0.y, -(i.r || 0));
      if (edge) {
        let x0 = w0.x, y0 = w0.y, x1 = w0.x + w0.w, y1 = w0.y + w0.h; const m = 12 / z;
        if (nx < 0) x0 = clamp(x0 + v.x, f0.x, x1 - m); if (nx > 0) x1 = clamp(x1 + v.x, x0 + m, f0.x + f0.w); if (ny < 0) y0 = clamp(y0 + v.y, f0.y, y1 - m); if (ny > 0) y1 = clamp(y1 + v.y, y0 + m, f0.y + f0.h);
        this.win = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      } else this.full = { ...f0, x: clamp(f0.x + v.x, w0.x + w0.w - f0.w, w0.x), y: clamp(f0.y + v.y, w0.y + w0.h - f0.h, w0.y) };
      this.apply();
    } };
  }
  zoom(k) { const f = this.full, w = this.win, c = { x: w.x + w.w / 2, y: w.y + w.h / 2 }; const s2 = Math.max(k, w.w / f.w, w.h / f.h); this.full = { w: f.w * s2, h: f.h * s2, x: clamp(c.x - (c.x - f.x) * s2, w.x + w.w - f.w * s2, w.x), y: clamp(c.y - (c.y - f.y) * s2, w.y + w.h - f.h * s2, w.y) }; this.apply(); }
  reset() { this.win = { ...this.full }; this.apply(); }
  done() { this.keep = true; this.b.setMode(null); }
  exit() {
    const f = this.full, w = this.win, el = this.b.nodes.get(this.id); this.gh.remove(); if (!el) return;
    const c = { x: (w.x - f.x) / f.w, y: (w.y - f.y) / f.h, w: w.w / f.w, h: w.h / f.h }, whole = c.w > 0.999 && c.h > 0.999;
    el.item = { ...el.item, crop: {} }; // force a redraw of the picture
    if (this.keep !== false) this.doc.run('Crop', () => this.doc.set(this.id, { crop: whole ? undefined : c, ...rebox(this.was, w) }));
    this.b.refresh(el, this.doc.get(this.id));
  }
  key(e) { if (e.key === 'Enter') { this.done(); return true; } if (e.key === 'Escape') { this.keep = false; this.b.setMode(null); return true; } return false; }
  overlay({ out, S }) {
    const i = this.was, w = this.win, P = (x, y) => S(toWorld(i, x, y)), c = [[w.x, w.y], [w.x + w.w, w.y], [w.x + w.w, w.y + w.h], [w.x, w.y + w.h]].map(([x, y]) => P(x, y));
    out.push(s('path', { d: 'M' + c.map((p) => `${p.x} ${p.y}`).join('L') + 'Z', class: 'cropbox' }));
    for (let k = 0; k < 4; k++) { const a = c[k], b = c[(k + 1) % 4]; for (const p of [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }]) out.push(s('circle', { cx: p.x, cy: p.y, r: 6, class: 'pt' })); }
  }
}

/* ---------- turning a 3D object ---------- */
export class Spin {
  name = 'spin';
  constructor(app, id) { this.app = app; this.b = app.board; this.doc = app.doc; this.id = id; this.v0 = this.doc.get(id).view || [0.6, 0.35]; this.view = [...this.v0]; }
  down(e, p) {
    const i = this.doc.get(this.id); if (this.b.at(p)?.id !== this.id) { this.b.setMode(null); return null; }
    const v = [...this.view], box = this.b.nodes.get(this.id).querySelector('.scene3d'); let busy;
    return { slop: 0, up: () => {}, move: (q) => { this.view = [v[0] - (q.clientX - e.clientX) * 0.01, clamp(v[1] + (q.clientY - e.clientY) * 0.01, -1.5, 1.5)]; if (busy) return; busy = true; requestAnimationFrame(() => { busy = false; import('./viewers.js').then((m) => m.drawModel({ ...i, view: this.view }, box)); }); } };
  }
  exit() { if (this.view.join() !== this.v0.join() && this.doc.get(this.id)) this.doc.run('Turn 3D object', () => this.doc.set(this.id, { view: this.view })); }
  key(e) { if (e.key === 'Escape' || e.key === 'Enter') { this.b.setMode(null); return true; } return false; }
  overlay({ out, S, z }) { const i = this.doc.get(this.id); if (!i) return; const a = S(i); out.push(s('rect', { x: a.x, y: a.y, width: i.w * z, height: i.h * z, class: 'selbox dash', transform: i.r ? `rotate(${i.r} ${a.x + (i.w * z) / 2} ${a.y + (i.h * z) / 2})` : null })); }
}
