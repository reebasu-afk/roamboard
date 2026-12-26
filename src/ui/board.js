// The canvas: view, selection, pointer interaction, snapping and text editing.
import { h, s, assetUrl, uid, clamp, r2, rot, center, toWorld, toLocal, aabb, union, overlaps, inside, dist, rebox, clean, plain, debounce, icon, css, inkOn } from './util.js';
import { BG_ID, drawSurface } from './skin.js';
import { create, plainSmall, update, place, textStyle, boxOf, describe, picSize } from './render.js';
import { fit } from './pics.js';
import { Caret } from './typing.js';
import { SHAPES, hitsShape, pathBounds } from './shapes.js';
import { SIDES, OPP, anchor, canConnect, route } from './lines.js';

export const GRID = 24;
const MANY = 250; // from this many items on, those far outside the window are not drawn
const ZMIN = 0.05, ZMAX = 10;
export const hasText = (i) => i && (i.type === 'note' || i.type === 'text' || i.type === 'shape');

export class Board {
  constructor(app, doc) {
    this.app = app; this.doc = doc;
    this.nodes = new Map(); this.sel = new Set(); this.scope = null; this.cells = null;
    this.editing = null; this.mode = null; this.drag = null; this.touches = new Map(); this.guides = [];
    this.view = doc.meta.view || { x: 0, y: 0, z: 1 };
    this.world = h('div', { class: 'world' });
    this.cam = h('div', { class: 'drawn' }, this.world); // moves and zooms what is already drawn; see paintView
    this.scale = h('canvas', { class: 'scale' });
    this.svg = s('svg', { class: 'over' });
    this.ui = h('div', { class: 'handles' });
    this.el = h('div', { class: 'viewport', tabIndex: 0, role: 'application', 'aria-label': 'Board canvas' }, this.scale, this.cam, this.svg, this.ui);
    this.ctx = { get: (id) => doc.get(id), live: true, wait: () => {}, scale: () => this.view.z };
    this.unsub = doc.subscribe((ids, why) => this.onDoc(ids, why));
    doc.beforeCommit = (ids) => this.settle(ids);
    this.saveText = debounce(() => this.commitText(), 700); this.caret = new Caret(this);
    this.cullSoon = debounce(() => this.cull(), 120); this.sharpSoon = debounce(() => this.sharpen(), 110);
    this.bind();
    this.renderAll();
  }
  destroy() { this.stopAnim(); this.sharpSoon.cancel(); this.cullSoon.cancel(); this.stopEdit(); this.setMode(null); this.unsub(); this.ro.disconnect(); window.removeEventListener('keyup', this.onKeyUp); this.el.remove(); }

  /* ---------- view ---------- */
  toWorldPt(e) { const b = this.el.getBoundingClientRect(); return { x: (e.clientX - b.left - this.view.x) / this.view.z, y: (e.clientY - b.top - this.view.y) / this.view.z }; }
  toScreen(p) { return { x: p.x * this.view.z + this.view.x, y: p.y * this.view.z + this.view.y }; }
  get size() { return { w: this.el.clientWidth || 1000, h: this.el.clientHeight || 700 }; }
  get visible() { const { w, h: H } = this.size, v = this.view; return { x: -v.x / v.z, y: -v.y / v.z, w: w / v.z, h: H / v.z }; }
  middle() { const v = this.visible; return { x: v.x + v.w / 2, y: v.y + v.h / 2 }; }
  setView(v, quiet) {
    this.view = { x: v.x, y: v.y, z: clamp(v.z, ZMIN, ZMAX) };
    this.paintView();
    if (!quiet) this.app.onView?.();
  }
  // Drawing every letter and stroke again on each step of a zoom is what makes it stutter. So the board is drawn at one scale,
  // `drawn`, and while the zoom moves that drawing is enlarged or reduced a little. It is drawn afresh when the zoom has gone too far
  // from it, and as soon as it rests. Panning only slides the drawing, by whole screen pixels so that text stays sharp.
  // The class `moving` is what tells the browser to keep the drawing it has. Without it the board is always drawn as vectors, at full detail.
  paintView() {
    const { x, y, z } = this.view, k = z / (this.drawn || z), r = devicePixelRatio || 1;
    if (!this.drawn || k > 1.3 || k < 0.7) this.drawAt(z); else if (k !== 1) this.sharpSoon();
    const q = z / this.drawn, at = q === 1 ? (v) => Math.round(v * r) / r : (v) => v;
    this.cam.classList.toggle('moving', q !== 1); this.cam.style.transform = `translate3d(${at(x)}px,${at(y)}px,0)` + (q === 1 ? '' : ` scale(${q})`);
    let g = GRID * z; while (g < 14) g *= 2;
    this.drawMat(g);
    this.drawOver();
    const c = this.culled, { w, h: H } = this.size; // things further out are not drawn on a large board: bring them in before they come into view
    if (c && this.nodes.size > MANY && (Math.abs(x / z - c.x) * z > w * 0.3 || Math.abs(y / z - c.y) * z > H * 0.3 || z < c.z * 0.7)) this.cull(); else this.cullSoon();
  }
  drawAt(z) { this.drawn = z; this.world.style.transform = `scale(${z})`; plainSmall(this.world, z); }
  sharpen() { this.sharpSoon.cancel(); if (this.drawn !== this.view.z) { this.drawAt(this.view.z); this.paintView(); } }
  drawMat(g) { drawSurface(this.scale, this.size, this.view, g, GRID, this.app.bg, this.app.prefs.grid); }
  zoomAt(z, cx, cy) {
    this.stopAnim();
    const { w, h: H } = this.size, v = this.view; cx ??= w / 2; cy ??= H / 2; z = clamp(z, ZMIN, ZMAX);
    this.setView({ z, x: cx - ((cx - v.x) / v.z) * z, y: cy - ((cy - v.y) / v.z) * z });
  }
  zoomStep(d) { const stops = [0.05, 0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8, 10]; const z = this.view.z; this.zoomAt(d > 0 ? stops.find((q) => q > z * 1.01) ?? ZMAX : stops.findLast((q) => q < z * 0.99) ?? ZMIN); }
  fitRect(b, { pad = 60, max = 2, ms = 260 } = {}) {
    if (!b) return;
    const full = pad < 40, { l: L, r: R, t: T, b: B } = full ? { l: 0, r: 0, t: 0, b: 0 } : this.app.dock.room; // leave room for the bars that float over the board
    const { w, h: H } = this.size, z = clamp(Math.min((w - L - R - pad * 2) / Math.max(b.w, 1), (H - T - B - pad * 2) / Math.max(b.h, 1)), ZMIN, max);
    return this.flyTo({ z, x: (w + L - R) / 2 - (b.x + b.w / 2) * z, y: (H + T - B) / 2 - (b.y + b.h / 2) * z }, ms);
  }
  fitAll() { return this.fitRect(this.contentBox() || { x: -400, y: -300, w: 800, h: 600 }, { max: 1 }); }
  stopAnim() { cancelAnimationFrame(this.anim); this.anim = 0; }
  flyTo(to, ms = 260) {
    this.stopAnim();
    if (!ms || matchMedia('(prefers-reduced-motion: reduce)').matches) { this.setView(to); return Promise.resolve(); }
    const { w, h: H } = this.size, a = this.view, t0 = performance.now();
    const ca = { x: (w / 2 - a.x) / a.z, y: (H / 2 - a.y) / a.z }, cb = { x: (w / 2 - to.x) / to.z, y: (H / 2 - to.y) / to.z };
    return new Promise((done) => {
      const f = (t) => {
        const k = clamp((t - t0) / ms, 0, 1), e = 1 - (1 - k) ** 3, z = a.z * (to.z / a.z) ** e;
        const q = Math.abs(to.z - a.z) < 1e-4 ? e : (1 / z - 1 / a.z) / (1 / to.z - 1 / a.z);
        const c = { x: ca.x + (cb.x - ca.x) * q, y: ca.y + (cb.y - ca.y) * q };
        this.setView({ z, x: w / 2 - c.x * z, y: H / 2 - c.y * z });
        if (k < 1) this.anim = requestAnimationFrame(f); else { this.setView(to); this.sharpen(); done(); }
      };
      this.anim = requestAnimationFrame(f);
    });
  }

  /* ---------- drawing the document ---------- */
  renderAll() { this.world.replaceChildren(); this.nodes.clear(); for (const i of this.doc.order) this.mount(i); this.restack(); this.paintView(); }
  mount(i) { const el = create(i, this.ctx); el.item = i; this.nodes.set(i.id, el); this.world.append(el); return el; }
  // Stacking is done with z-index, so nodes never move in the DOM and videos keep playing.
  restack() { let n = 1; for (const i of this.doc.order) { const el = this.nodes.get(i.id); if (el && el.zi !== n) el.style.zIndex = el.zi = n; n++; } }
  onDoc(ids, why) {
    const moved = new Set(ids); let stack = false;
    for (const id of ids) {
      const i = this.doc.get(id), el = this.nodes.get(id);
      if (id === BG_ID) { this.app.paintBg(); continue; }
      if (i?.type === 'scene' || (!i && !el)) continue;
      if (!i) { el.remove(); this.nodes.delete(id); this.sel.delete(id); if (this.editing?.id === id) this.editing = null; if (this.cells?.id === id) this.cells = null; continue; }
      if (!el) { this.mount(i); stack = true; continue; }
      if (el.item === i) continue;
      if (el.item.z !== i.z) stack = true;
      this.refresh(el, i);
    }
    for (const id of this.doc.lines) { const i = this.doc.get(id); if (!moved.has(id) && ((i.from && moved.has(i.from.id)) || (i.to && moved.has(i.to.id)))) { const el = this.nodes.get(i.id); if (el) update(el, i, i, this.ctx); } }
    if (stack) this.restack();
    this.drawOver(); this.cullSoon(); // a resized picture may need a sharper copy
    this.app.onDoc?.(ids, why);
  }
  refresh(el, i) {
    const live = this.editing?.id === i.id ? this.editing.el : null;
    if (!live) { update(el, i, el.item, this.ctx); el.item = i; return; }
    // What was just typed is already on screen: only sizes can have changed.
    const was = el.item, cell = this.editing.cell, now = new Set([...Object.keys(i), ...Object.keys(was)].filter((k) => i[k] !== was[k]));
    if ([...now].every((k) => ['text', 'fit', 'x', 'y', 'w', 'h', 'z', ...(cell ? ['cells', 'rows'] : [])].includes(k)) && (cell ? sameButText(i, was, cell) : i.type !== 'shape' || !(now.has('w') || now.has('h'))) && (!now.has('text') || this.readText() === (i.text || ''))) {
      el.item = i; place(el, i); if (now.has('fit')) { live.style.fontSize = (live.fs = (i.size || 18) * (i.fit || 1)) + 'px'; plainSmall(el, this.view.z); } if (now.has('rows')) el.querySelector('.grid').style.gridTemplateRows = i.rows.map((r) => r + 'px').join(' '); this.caret.place(); return;
    }
    // Keep the element being typed in, and its caret, through a redraw.
    const g = getSelection(), r = g.rangeCount && live.contains(g.anchorNode) ? g.getRangeAt(0).cloneRange() : null;
    update(el, i, el.item, this.ctx); el.item = i;
    const fresh = this.textEl(i, this.editing.cell);
    if (fresh && fresh !== live) { live.style.cssText = fresh.style.cssText; live.fs = fresh.fs; live.classList.toggle('small', fresh.classList.contains('small')); fresh.replaceWith(live); live.focus({ preventScroll: true }); if (r) { g.removeAllRanges(); g.addRange(r); } }
    this.caret.place();
  }
  cull() {
    this.cullSoon.cancel(); this.culled = { x: this.view.x / this.view.z, y: this.view.y / this.view.z, z: this.view.z };
    const many = this.nodes.size > MANY, v = this.visible, big = { x: v.x - v.w / 2, y: v.y - v.h / 2, w: v.w * 2, h: v.h * 2 };
    for (const [id, el] of this.nodes) { const i = this.doc.get(id); if (!i) continue; const hide = many && i.type !== 'line' && !overlaps(aabb(i), big); if (hide !== !!el.hid) { el.hid = hide; el.style.display = hide ? 'none' : ''; } if (['image', 'video', 'pdf', 'model'].includes(i.type)) this.tune(el, i, overlaps(aabb(i), big)); }
  }
  // Pictures get the copy that suits the zoom, and videos far outside the window let go of their decoder.
  tune(el, i, near) {
    if (i.type === 'image') { const m = el.querySelector('.pic>img'); if (m && near && i.asset && !el.querySelector('.ghost')) fit(m, i, picSize(i, this.view.z)); return; }
    if (i.type === 'pdf' || i.type === 'model') {
      const c = el.querySelector('canvas'), need = Math.min(3600, i.w * this.view.z * devicePixelRatio); if (!c || !near || el.redraw || c.width >= need * 0.98 || this.app.board.mode?.name === 'spin') return;
      el.redraw = import('./viewers.js').then(async (m) => { if (i.type === 'model') return m.drawModel(i, c.parentNode, need * 1.2 / i.w, 3600); const n = await m.pdfPage(i.asset, 1, need * 1.2); if (c.isConnected) c.replaceWith(n); }).catch(() => {}).finally(() => { el.redraw = null; }); return;
    }
    const v = el.querySelector('video'); if (!v) return;
    if (near) this.wake(v, i); else if (v.paused && v.getAttribute('src')) { v.at = v.currentTime; v.removeAttribute('src'); v.load(); }
  }
  wake(v, i) { if (!v.getAttribute('src') && i.asset) { v.src = assetUrl(i.asset) + (v.at ? `#t=${v.at}` : ''); } }
  box(i) { return boxOf(i, this.ctx.get); }
  boxAll(ids) { return union([...ids].map((id) => this.doc.get(id)).filter(Boolean).map((i) => this.box(i))); }
  contentBox() { return union(this.doc.order.map((i) => this.box(i))); }

  // Runs inside every edit, just before it is recorded: measured sizes follow content.
  settle(ids) {
    const { doc } = this;
    for (const id of ids) {
      const i = doc.get(id), el = this.nodes.get(id);
      if (!i || !el) continue;
      if (i.type === 'text') {
        el.style.display = '';
        const w = i.auto ? Math.ceil(el.offsetWidth) : i.w, H = Math.ceil(el.offsetHeight);
        if (H && (Math.abs(w - i.w) > 0.6 || Math.abs(H - i.h) > 0.6)) {
          const dx = i.auto ? (i.align === 'center' ? (i.w - w) / 2 : i.align === 'right' ? i.w - w : 0) : 0;
          doc.set(id, rebox(i, { x: dx, y: 0, w, h: H }));
        }
      } else if (i.type === 'note') { const f = this.fitNote(i, el); if (f !== (i.fit || 1)) doc.set(id, { fit: f }); }
      else if (i.type === 'table') this.settleTable(i, el);
    }
    const touched = new Set(ids);
    for (const i of [...doc.items.values()]) {
      if (!i.attach) continue;
      const t = doc.get(i.attach.t);
      if (!t || t.type !== 'table') { if (touched.has(i.id) || touched.has(i.attach.t)) doc.set(i.id, { attach: undefined }); continue; }
      const o = cellBox(t, i.attach.r, i.attach.c);
      if (!o) { doc.set(i.id, { attach: undefined }); continue; }
      if (touched.has(t.id)) { const x = o.x + i.attach.dx, y = o.y + i.attach.dy; if (Math.abs(x - i.x) > 0.01 || Math.abs(y - i.y) > 0.01) doc.set(i.id, { x, y }); }
      else if (touched.has(i.id)) { const dx = i.x - o.x, dy = i.y - o.y; if (dx !== i.attach.dx || dy !== i.attach.dy) doc.set(i.id, { attach: { ...i.attach, dx, dy } }); }
    }
  }
  // Boards written with an earlier marker font: bring stored text sizes in line, without an undo step or a new date.
  remeasure() {
    const { doc } = this, { undos, readOnly } = doc, ids = doc.order.filter((i) => ['text', 'note', 'table'].includes(i.type) && !i.lock).map((i) => i.id);
    if (readOnly || !ids.length) return;
    const dirty = this.app.dirty, n = undos.length; doc.run('Measure', () => this.settle(ids)); if (undos.length > n) undos.pop(); this.app.saveSoon.cancel(); this.app.dirty = dirty; if (dirty) this.app.saveSoon();
  }
  fitNote(i, el) {
    const t = el.querySelector('.txt'), room = i.h - 24, base = i.size || 22;
    let lo = 0.25, hi = 1;
    const ok = (f) => { t.style.fontSize = base * f + 'px'; return t.offsetHeight <= room && t.scrollWidth <= t.clientWidth + 1; };
    if (!t.offsetParent || ok(1)) return 1;
    for (let k = 0; k < 7; k++) { const m = (lo + hi) / 2; ok(m) ? (lo = m) : (hi = m); }
    ok(lo);
    return Math.round(lo * 100) / 100;
  }
  settleTable(i, el) {
    const need = i.rows.map(() => 0);
    el.querySelectorAll('.cell').forEach((c) => { need[+c.dataset.r] = Math.max(need[+c.dataset.r], c.firstChild.offsetHeight); });
    if (i.autogrow !== false) for (const q of this.doc.items.values()) if (q.attach?.t === i.id && need[q.attach.r] != null) {
      need[q.attach.r] = Math.max(need[q.attach.r], Math.max(0, q.attach.dy) + q.h + 8);
      if (q.w + 16 > i.cols[q.attach.c]) { const cols = [...i.cols]; cols[q.attach.c] = q.w + 16; this.doc.set(i.id, { cols, w: sum(cols) }); i = this.doc.get(i.id); }
    }
    const rows = i.rows.map((r, k) => Math.max(r, Math.ceil(need[k])));
    if (rows.some((r, k) => r !== i.rows[k])) this.doc.set(i.id, { rows, h: sum(rows) });
  }

  /* ---------- selection ---------- */
  get selected() { return [...this.sel].map((id) => this.doc.get(id)).filter(Boolean); }
  get editable() { return this.selected.filter((i) => !i.lock); }
  // The group an item answers to at the current depth, or null.
  groupOf(i) { const g = i.g || []; if (!this.scope) return g[0] || null; const k = g.indexOf(this.scope); return k < 0 ? g[0] || null : g[k + 1] || null; }
  mates(id) { const i = this.doc.get(id); if (!i) return []; const g = this.groupOf(i); return g ? this.doc.order.filter((q) => q.g?.includes(g)).map((q) => q.id) : [id]; }
  select(ids, { add, expand = true } = {}) {
    if (!add) this.sel.clear();
    for (const id of ids) for (const m of expand ? this.mates(id) : [id]) this.sel.add(m);
    if (this.cells && (this.sel.size !== 1 || !this.sel.has(this.cells.id))) this.cells = null;
    this.selChanged();
  }
  toggle(id) { const m = this.mates(id), on = m.every((q) => this.sel.has(q)); for (const q of m) on ? this.sel.delete(q) : this.sel.add(q); this.cells = null; this.selChanged(); }
  clear() { if (!this.sel.size && !this.scope) return; this.sel.clear(); this.scope = null; this.cells = null; this.selChanged(); }
  selChanged() { this.drawOver(); this.app.onSelect?.(); }
  // Selected things counted the way a person would: a group is one.
  units(items = this.selected) { const m = new Map(); for (const i of items) { const k = this.groupOf(i) || i.id; m.has(k) ? m.get(k).push(i) : m.set(k, [i]); } return [...m.values()]; }

  hit(e) {
    const el = e.target.closest?.('.item');
    if (el && this.world.contains(el)) return el.dataset.id;
    return null;
  }
  // Topmost item at a world point, by geometry.
  at(p, ok = () => true) {
    for (const i of [...this.doc.order].reverse()) {
      if (!ok(i) || i.type === 'line') continue;
      const l = toLocal(i, p.x, p.y);
      if (l.x < 0 || l.y < 0 || l.x > i.w || l.y > i.h) continue;
      if (i.type === 'shape' && !hitsShape(i, i.flipX ? i.w - l.x : l.x, i.flipY ? i.h - l.y : l.y)) continue;
      return i;
    }
    return null;
  }

  /* ---------- pointer ---------- */
  bind() {
    const v = this.el;
    v.addEventListener('pointerdown', (e) => this.down(e));
    v.addEventListener('pointermove', (e) => this.moveEv(e));
    v.addEventListener('pointerup', (e) => this.up(e));
    v.addEventListener('pointercancel', (e) => this.up(e, true));
    v.addEventListener('dblclick', (e) => this.dbl(e));
    v.addEventListener('contextmenu', (e) => { e.preventDefault(); this.context(e); });
    v.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    v.addEventListener('scroll', () => { v.scrollLeft = v.scrollTop = 0; });
    this.onKeyUp = (e) => { if (e.code === 'Space') { this.space = false; v.classList.remove('grab'); } };
    window.addEventListener('keyup', this.onKeyUp);
    this.ro = new ResizeObserver(() => this.paintView());
    this.ro.observe(v);
  }
  wheel(e) {
    e.preventDefault(); this.stopAnim();
    const u = e.deltaMode === 1 ? 32 : 1, b = this.el.getBoundingClientRect();
    if (e.ctrlKey || e.metaKey) return this.zoomAt(this.view.z * Math.exp(-clamp(e.deltaY * u, -120, 120) * (Math.abs(e.deltaY) < 40 ? 0.01 : 0.0022)), e.clientX - b.left, e.clientY - b.top);
    const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
    this.setView({ ...this.view, x: this.view.x - dx * u, y: this.view.y - dy * u });
  }
  capture(e, drag) { this.drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, p0: this.toWorldPt(e), ...drag }; try { this.el.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } }
  pan(e) {
    const v0 = { ...this.view }; this.el.classList.add('grabbing');
    this.capture(e, { move: (q) => this.setView({ ...v0, x: v0.x + q.clientX - e.clientX, y: v0.y + q.clientY - e.clientY }), up: () => this.el.classList.remove('grabbing') });
  }
  down(e) {
    this.stopAnim();
    this.app.closePopovers?.();
    if (e.pointerType === 'touch') {
      this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.touches.size === 2) { this.drag?.cancel?.(); this.drag = null; this.doc.tx && this.doc.cancel(); this.pinch0(); return; }
    }
    if (e.pointerType === 'pen') this.penSeen = true;
    const ctl = e.target.closest('video,audio,.active3d');
    if (ctl && ctl.controls) return;
    if (this.editing && this.editing.el.contains(e.target)) return;
    if (this.editing) this.stopEdit();
    if (!e.target.closest('input,button')) this.el.focus({ preventScroll: true });
    if (e.button === 1 || (e.button === 0 && this.space)) { e.preventDefault(); return this.pan(e); }
    if (e.button !== 0) return;
    if (this.mode?.down) { if (e.pointerType === 'touch' && this.penSeen && this.mode.ink) return this.pan(e); const d = this.mode.down(e, this.toWorldPt(e)); if (d) this.capture(e, d); return; }
    const hd = e.target.closest('[data-h]');
    if (hd) return this.handle(e, hd.dataset);
    const id = this.hit(e);
    if (!id) {
      if (e.pointerType === 'touch') { this.clear(); return this.pan(e); }
      if (!e.shiftKey) this.clear();
      return this.marquee(e);
    }
    const i = this.doc.get(id), was = this.sel.has(id);
    if (this.scope && !i.g?.includes(this.scope)) this.scope = null;
    if (e.shiftKey || e.ctrlKey) { this.toggle(id); if (!this.sel.has(id)) return; }
    else if (!was) this.select([id]);
    const cell = e.target.closest('.cell');
    this.startMove(e, () => {
      // A click without a drag inside something already selected narrows the selection.
      if (e.shiftKey || e.ctrlKey) return;
      if (was && i.type === 'table' && cell && this.sel.size === 1) { this.cells = { id, r0: +cell.dataset.r, c0: +cell.dataset.c, r1: +cell.dataset.r, c1: +cell.dataset.c }; this.selChanged(); }
      else if (was && this.units().length > 1) this.select([id]);
    }, cell && was && i.type === 'table' && this.cells?.id === id ? cell : null);
  }
  moveEv(e) {
    if (this.touches.has(e.pointerId)) { this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (this.touches.size === 2) return this.pinch(); }
    const d = this.drag;
    if (!d) { this.mode?.hover?.(e, this.toWorldPt(e)); return; }
    if (d.id !== e.pointerId) return;
    if (!d.on && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < (d.slop ?? 3)) return;
    if (!d.on) { d.on = true; d.start?.(e); }
    d.move?.(e, this.toWorldPt(e), d);
  }
  up(e, cancelled) {
    this.touches.delete(e.pointerId);
    const d = this.drag;
    if (!d || d.id !== e.pointerId) return;
    this.drag = null; this.guides = [];
    if (cancelled) { d.cancel ? d.cancel() : d.up?.(e, this.toWorldPt(e), d); this.doc.tx && this.doc.cancel(); }
    else if (!d.on && d.click) d.click(e);
    else d.up?.(e, this.toWorldPt(e), d);
    this.drawOver(); this.app.onSelect?.();
  }
  cancelDrag() { const d = this.drag; if (!d) return false; this.drag = null; this.guides = []; d.cancel?.(); this.doc.tx && this.doc.cancel(); this.el.classList.remove('grabbing'); this.drawOver(); return true; }
  pinch0() { const [a, b] = [...this.touches.values()]; this.pz = { d: dist(a, b), c: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, v: { ...this.view } }; }
  pinch() {
    const [a, b] = [...this.touches.values()], q = this.pz, r = this.el.getBoundingClientRect(); if (!q) return;
    const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, z = clamp((q.v.z * dist(a, b)) / q.d, ZMIN, ZMAX);
    this.setView({ z, x: c.x - r.left - ((q.c.x - r.left - q.v.x) / q.v.z) * z, y: c.y - r.top - ((q.c.y - r.top - q.v.y) / q.v.z) * z });
  }
  marquee(e) {
    const base = new Set(this.sel); let m;
    this.capture(e, {
      move: (q, p, d) => {
        const b = union([{ ...d.p0, w: 0, h: 0 }, { ...p, w: 0, h: 0 }]);
        this.marq = b; this.sel = new Set(base);
        const got = this.doc.order.filter((i) => !i.lock && overlaps(this.box(i), b) && (i.type !== 'line' || inside(b, this.box(i)) || this.lineHits(i, b)));
        for (const i of got) if (!this.sel.has(i.id)) for (const k of this.mates(i.id)) this.sel.add(k);
        this.drawOver();
      },
      up: () => { this.marq = null; }, cancel: () => { this.marq = null; },
    });
  }
  lineHits(i, b) { const g = route(i, this.ctx.get).box, c = { x: g.x + g.w / 2, y: g.y + g.h / 2, w: 0.1, h: 0.1 }; return overlaps(c, b); }

  /* ---------- move ---------- */
  movers(ids) {
    const set = new Set([...ids].filter((id) => this.doc.get(id) && !this.doc.get(id).lock));
    for (const i of this.doc.items.values()) if (i.attach && set.has(i.attach.t)) set.add(i.id);
    return set;
  }
  startMove(e, click, cell) {
    let orig, box, others, ids;
    if (cell) return this.dragCells(e, cell);
    this.capture(e, {
      click,
      start: () => {
        if (this.doc.readOnly) return;
        this.doc.begin('Move');
        if (e.altKey) { const n = this.app.ops.cloneInto([...this.sel], 0, 0); this.sel = new Set(n); }
        ids = this.movers(this.sel);
        orig = [...ids].map((id) => this.doc.get(id));
        box = union(orig.map((i) => this.box(i)));
        others = this.snapRects(ids);
        this.el.classList.add('moving');
      },
      move: (q, p, d) => {
        if (!orig?.length) return;
        let dx = p.x - d.p0.x, dy = p.y - d.p0.y;
        if (q.shiftKey) Math.abs(dx) > Math.abs(dy) ? (dy = 0) : (dx = 0);
        if (!q.ctrlKey) { const k = this.snapMove({ ...box, x: box.x + dx, y: box.y + dy }, others, q.shiftKey && !dx, q.shiftKey && !dy); dx += k.dx; dy += k.dy; }
        this.doc.batch(() => this.shift(orig, dx, dy));
      },
      up: () => { this.el.classList.remove('moving'); if (!orig) return; this.attachDrop(orig.map((i) => i.id)); this.doc.commit(); },
      cancel: () => this.el.classList.remove('moving'),
    });
  }
  shift(orig, dx, dy) {
    for (const i of orig) {
      if (i.type === 'line') { const q = {}; if (!i.from) { q.x1 = i.x1 + dx; q.y1 = i.y1 + dy; } if (!i.to) { q.x2 = i.x2 + dx; q.y2 = i.y2 + dy; } this.doc.set(i.id, q); }
      else this.doc.set(i.id, { x: i.x + dx, y: i.y + dy });
    }
  }
  attachDrop(ids) {
    for (const id of ids) {
      const i = this.doc.get(id);
      if (!i || !['image', 'video', 'link', 'pdf', 'file', 'audio', 'model'].includes(i.type) || i.g) continue;
      const c = center(i), t = this.doc.order.findLast((q) => q.type === 'table' && !ids.includes(q.id) && c.x > q.x && c.y > q.y && c.x < q.x + q.w && c.y < q.y + q.h);
      if (!t) { if (i.attach && !ids.includes(i.attach.t)) this.doc.set(id, { attach: undefined }); continue; }
      let r = 0, y = t.y; while (c.y > y + t.rows[r]) y += t.rows[r++];
      let k = 0, x = t.x; while (c.x > x + t.cols[k]) x += t.cols[k++];
      this.doc.set(id, { attach: { t: t.id, r, c: k, dx: i.x - x, dy: i.y - y }, z: Math.max(i.z, t.z + 0.001) });
      this.doc.set(t.id, { h: t.h }); // let the table grow around it
    }
  }
  dragCells(e, cell) {
    const id = this.cells.id, r0 = +cell.dataset.r, c0 = +cell.dataset.c;
    const pick = (q) => { const c = document.elementFromPoint(q.clientX, q.clientY)?.closest('.cell'); if (c && c.closest('.item').dataset.id === id) { this.cells = { id, r0, c0, r1: +c.dataset.r, c1: +c.dataset.c }; this.selChanged(); } };
    this.capture(e, { move: pick, click: (q) => { if (e.shiftKey) this.cells = { ...this.cells, r1: r0, c1: c0 }; else this.cells = { id, r0, c0, r1: r0, c1: c0 }; this.selChanged(); }, up: () => {} });
  }

  /* ---------- snapping ---------- */
  snapRects(skip) {
    const vis = this.visible, out = new Map();
    for (const i of this.doc.order) {
      if (skip.has(i.id) || i.type === 'line') continue;
      const b = this.box(i); if (!overlaps(b, vis)) continue;
      const k = i.g?.[0] || i.id; out.set(k, out.has(k) ? union([out.get(k), b]) : b);
      if (out.size > 250) break;
    }
    return [...out.values()];
  }
  get prefs() { return this.app.prefs; }
  snapMove(b, others, noX, noY) {
    const T = 6 / this.view.z, pf = this.prefs, g = []; let dx = 0, dy = 0;
    if (pf.snapGrid) return { dx: noX ? 0 : Math.round(b.x / GRID) * GRID - b.x, dy: noY ? 0 : Math.round(b.y / GRID) * GRID - b.y };
    const run = (a, s2, A, S, no) => {
      if (no) return 0;
      let best = T, off = 0, src = null;
      const tryAt = (mine, theirs, o) => { const d = theirs - mine; if (Math.abs(d) < best) { best = Math.abs(d); off = d; src = o; } };
      for (const o of others) {
        if (pf.centerGuides) tryAt(b[a] + b[s2] / 2, o[a] + o[s2] / 2, o);
        if (pf.edgeGuides) for (const m of [b[a], b[a] + b[s2]]) for (const t of [o[a], o[a] + o[s2]]) tryAt(m, t, o);
      }
      if (!src && pf.spacing) {
        const row = others.filter((o) => o[A] < b[A] + b[S] && b[A] < o[A] + o[S]).sort((p, q) => p[a] - q[a]);
        for (let k = 1; k < row.length; k++) {
          const p = row[k - 1], q = row[k], gap = q[a] - p[a] - p[s2]; if (gap < 1) continue;
          const c = [[q[a] + q[s2] + gap, [[p, q], [q, 'b']]], [p[a] - gap - b[s2], [['b', p], [p, q]]], [p[a] + p[s2] + (gap - b[s2]) / 2, [[p, 'b'], ['b', q]]]];
          for (const [v, pairs] of c) { const d = v - b[a]; if (Math.abs(d) < best && !(pairs[0][1] === 'b' && gap < b[s2])) { best = Math.abs(d); off = d; src = { pairs, a }; } }
        }
      }
      if (src?.pairs) g.push(src);
      return off;
    };
    dx = run('x', 'w', 'y', 'h', noX); dy = run('y', 'h', 'x', 'w', noY);
    const f = { ...b, x: b.x + dx, y: b.y + dy };
    this.guides = [...this.linesFor(f, others), ...g.map(({ pairs, a }) => ({ gaps: pairs.map((p) => p.map((q) => (q === 'b' ? f : q))), a }))];
    return { dx, dy };
  }
  linesFor(f, others, edges = 'xXcyYC') {
    const out = [], E = 0.6 / this.view.z, pf = this.prefs;
    const add = (o, a, v) => { const v2 = a === 'x'; const q = out.find((l) => l.a === a && Math.abs(l.v - v) < E); const lo = Math.min(v2 ? f.y : f.x, v2 ? o.y : o.x), hi = Math.max(v2 ? f.y + f.h : f.x + f.w, v2 ? o.y + o.h : o.x + o.w); if (q) { q.lo = Math.min(q.lo, lo); q.hi = Math.max(q.hi, hi); } else out.push({ a, v, lo, hi }); };
    for (const o of others) {
      if (pf.centerGuides) { if (edges.includes('c') && Math.abs(f.x + f.w / 2 - o.x - o.w / 2) < E) add(o, 'x', o.x + o.w / 2); if (edges.includes('C') && Math.abs(f.y + f.h / 2 - o.y - o.h / 2) < E) add(o, 'y', o.y + o.h / 2); }
      if (pf.edgeGuides) {
        for (const [k, m] of [['x', f.x], ['X', f.x + f.w]]) if (edges.includes(k)) for (const t of [o.x, o.x + o.w]) if (Math.abs(m - t) < E) add(o, 'x', t);
        for (const [k, m] of [['y', f.y], ['Y', f.y + f.h]]) if (edges.includes(k)) for (const t of [o.y, o.y + o.h]) if (Math.abs(m - t) < E) add(o, 'y', t);
      }
    }
    return out;
  }

  /* ---------- handles ---------- */
  handle(e, d) {
    e.stopPropagation();
    const k = d.h;
    if (k === 'size') return this.startResize(e, d.k);
    if (k === 'rot') return this.startRotate(e);
    if (k === 'end') return this.startEnd(e, d.id, d.k);
    if (k === 'bend') return this.startBend(e, d.id);
    if (k === 'dot') return this.startDot(e, d.id, +d.k);
    if (k === 'conn') return this.startConnect(e, d.id, d.k);
    if (k === 'unlock') return this.app.ops.lock(false);
    this.app.tables.handle(e, d);
  }
  startRotate(e) {
    const its = this.editable.filter((i) => i.type !== 'table'); if (!its.length || this.doc.readOnly) return;
    const c = its.length === 1 && its[0].type !== 'line' ? center(its[0]) : ((b) => ({ x: b.x + b.w / 2, y: b.y + b.h / 2 }))(union(its.map((i) => this.box(i))));
    const ang = (p) => (Math.atan2(p.y - c.y, p.x - c.x) * 180) / Math.PI, one = its.length === 1 ? its[0].r || 0 : 0;
    this.capture(e, {
      start: () => this.doc.begin('Rotate'),
      move: (q, p, d) => {
        let a = ang(p) - ang(d.p0); const step = q.shiftKey ? 15 : 0; let t = one + a;
        if (step) t = Math.round(t / step) * step; else for (const m of [-360, -270, -180, -90, 0, 90, 180, 270, 360]) if (Math.abs(t - m) < 2) t = m;
        a = t - one; this.tip = `${Math.round((((t + 180) % 360) + 360) % 360 - 180)}°`;
        this.doc.batch(() => { for (const i of its) {
          if (i.type === 'line') { const f = (x, y) => { const v = rot(x - c.x, y - c.y, a); return [c.x + v.x, c.y + v.y]; }; const [x1, y1] = f(i.x1, i.y1), [x2, y2] = f(i.x2, i.y2); this.doc.set(i.id, { x1, y1, x2, y2 }); continue; }
          const o = center(i), v = rot(o.x - c.x, o.y - c.y, a);
          this.doc.set(i.id, { x: c.x + v.x - i.w / 2, y: c.y + v.y - i.h / 2, r: ((((i.r || 0) + a) % 360) + 360) % 360 });
        } });
      },
      up: () => { this.tip = null; this.doc.commit(); }, cancel: () => { this.tip = null; },
    });
  }
  keepRatio(its) { return its.some((i) => i.ratio ?? ['image', 'video', 'pdf', 'model'].includes(i.type)); }
  startResize(e, k) {
    const its = this.movers(this.sel), orig = [...its].map((id) => this.doc.get(id));
    if (!orig.length || this.doc.readOnly) return;
    const one = orig.length === 1 ? orig[0] : null, b0 = one ? { x: 0, y: 0, w: one.w, h: one.h } : union(orig.map((i) => this.box(i)));
    const ex = k.includes('e') ? 1 : k.includes('w') ? -1 : 0, ey = k.includes('s') ? 1 : k.includes('n') ? -1 : 0, corner = ex && ey;
    const turned = one ? one.r % 90 : orig.some((i) => i.r), others = this.snapRects(its);
    const lock = (q) => (corner && (q.shiftKey || this.keepRatio(orig) || (!one && orig.some((i) => i.type === 'text' || i.r)) || one?.type === 'text'));
    this.capture(e, {
      start: () => this.doc.begin('Resize'),
      move: (q, p, d) => {
        let dx, dy;
        if (one) { const v = rot(p.x - d.p0.x, p.y - d.p0.y, -(one.r || 0)); dx = v.x; dy = v.y; } else { dx = p.x - d.p0.x; dy = p.y - d.p0.y; }
        const min = one?.type === 'ink' ? 2 : 12, keep = lock(q), sym = q.altKey ? 2 : 1;
        let w = Math.max(min, b0.w + ex * dx * sym), H = Math.max(min, b0.h + ey * dy * sym);
        if (!q.ctrlKey && !turned) {
          const O = one ? { x: one.x, y: one.y } : b0, box = { x: ex < 0 ? O.x + b0.w - w : O.x, y: ey < 0 ? O.y + b0.h - H : O.y, w, h: H };
          const sn = this.snapSize(box, others, ex, ey); w = Math.max(min, sn.w); H = Math.max(min, sn.h);
        }
        if (keep) { const s2 = Math.max(w / b0.w, H / b0.h); w = b0.w * s2; H = b0.h * s2; }
        else if (one && !corner && (one.ratio ?? false)) { if (ex) H = (b0.h * w) / b0.w; else w = (b0.w * H) / b0.h; }
        const sx = w / b0.w, sy = H / b0.h;
        this.tip = `${Math.round(w)} × ${Math.round(H)}`;
        if (one) {
          const lb = sym === 2 ? { x: (b0.w - w) / 2, y: (b0.h - H) / 2, w, h: H } : { x: ex < 0 ? b0.w - w : 0, y: ey < 0 ? b0.h - H : 0, w, h: H };
          this.doc.set(one.id, this.scaled(one, sx, sy, rebox(one, lb), corner));
        } else {
          const ox = sym === 2 ? b0.x + b0.w / 2 : ex < 0 ? b0.x + b0.w : b0.x, oy = sym === 2 ? b0.y + b0.h / 2 : ey < 0 ? b0.y + b0.h : b0.y;
          this.doc.batch(() => { for (const i of orig) {
            if (i.type === 'line') { this.doc.set(i.id, { x1: ox + (i.x1 - ox) * sx, y1: oy + (i.y1 - oy) * sy, x2: ox + (i.x2 - ox) * sx, y2: oy + (i.y2 - oy) * sy }); continue; }
            this.doc.set(i.id, this.scaled(i, sx, sy, { x: ox + (i.x - ox) * sx, y: oy + (i.y - oy) * sy, w: i.w * sx, h: i.h * sy }, corner));
          } });
        }
      },
      up: () => { this.tip = null; this.doc.commit(); }, cancel: () => { this.tip = null; },
    });
  }
  // How each kind of item takes a new size.
  scaled(i, sx, sy, box, corner) {
    const u = Math.min(sx, sy);
    if (i.type === 'text') return corner ? { ...box, size: Math.max(4, r2((i.size || 18) * u)), auto: i.auto } : { x: box.x, y: box.y, w: box.w, auto: undefined };
    if (i.type === 'note') return { ...box, size: Math.max(4, r2((i.size || 22) * u)) };
    if (i.type === 'shape' && !i.fixed && i.text) return { ...box, size: Math.max(4, r2((i.size || 18) * u)) };
    if (i.type === 'table') { const cols = i.cols.map((c) => r2(Math.max(24, c * sx))), rows = i.rows.map((r) => r2(Math.max(20, r * sy))); return { x: box.x, y: box.y, cols, rows, w: sum(cols), h: sum(rows) }; }
    return box;
  }
  snapSize(b, others, ex, ey) {
    const T = 6 / this.view.z, pf = this.prefs; let { w, h: H } = b; const sizes = [];
    if (pf.snapGrid) { if (ex > 0) w = Math.round((b.x + w) / GRID) * GRID - b.x; if (ex < 0) w = b.x + w - Math.round(b.x / GRID) * GRID; if (ey > 0) H = Math.round((b.y + H) / GRID) * GRID - b.y; if (ey < 0) H = b.y + H - Math.round(b.y / GRID) * GRID; return { w, h: H }; }
    const one = (lo, len, dir, a, S) => {
      let best = T, out = len, kind = null;
      const edge = dir > 0 ? lo + len : lo;
      if (pf.edgeGuides) for (const o of others) for (const t of [o[a], o[a] + o[S]]) { const d = (t - edge) * dir; if (Math.abs(d) < best) { best = Math.abs(d); out = len + d; kind = 'edge'; } }
      if (pf.sizing && !kind) for (const o of others) { const d = o[S] - len; if (Math.abs(d) < best) { best = Math.abs(d); out = o[S]; kind = o; } }
      if (kind && kind !== 'edge') sizes.push({ size: S, o: kind });
      return out;
    };
    if (ex) w = one(b.x, b.w, ex, 'x', 'w'); if (ey) H = one(b.y, b.h, ey, 'y', 'h');
    const f = { x: ex < 0 ? b.x + b.w - w : b.x, y: ey < 0 ? b.y + b.h - H : b.y, w, h: H };
    this.guides = [...this.linesFor(f, others, (ex > 0 ? 'X' : ex < 0 ? 'x' : '') + (ey > 0 ? 'Y' : ey < 0 ? 'y' : '')), ...sizes.map((q) => ({ ...q, f }))];
    return { w, h: H };
  }
  startDot(e, id, k) {
    const i = this.doc.get(id), def = SHAPES[i.shape]; if (!def?.dots?.[k] || this.doc.readOnly) return;
    this.capture(e, { slop: 0, start: () => this.doc.begin('Adjust shape'), move: (q, p) => { const l = toLocal(i, p.x, p.y); this.doc.set(id, { p: { ...def.p, ...this.doc.get(id).p, ...def.dots[k].set(i.flipX ? i.w - l.x : l.x, i.flipY ? i.h - l.y : l.y, i.w, i.h) } }); }, up: () => this.doc.commit() });
  }

  /* ---------- lines and connectors ---------- */
  // Best connection point near p: { id, side } or null.
  portAt(p, not) {
    const R = 22 / this.view.z; let best = null, bd = R;
    for (const i of this.doc.order) {
      if (!canConnect(i) || i.id === not) continue;
      const b = this.box(i); if (p.x < b.x - R || p.y < b.y - R || p.x > b.x + b.w + R || p.y > b.y + b.h + R) continue;
      for (const k of ['n', 'e', 's', 'w']) { const a = anchor(i, k), d = Math.hypot(a.x - p.x, a.y - p.y); if (d < bd) { bd = d; best = { id: i.id, side: k }; } }
    }
    if (best) return best;
    const i = this.at(p, (q) => canConnect(q) && q.id !== not);
    return i ? { id: i.id, side: 'c' } : null;
  }
  startEnd(e, id, k) {
    if (this.doc.readOnly) return;
    const X = k === 'a' ? ['x1', 'y1', 'from', 'to'] : ['x2', 'y2', 'to', 'from'], i = this.doc.get(id);
    this.capture(e, {
      start: () => this.doc.begin('Move line end'),
      move: (q, p) => {
        const port = this.portAt(p, i[X[3]]?.id); this.port = port;
        if (q.shiftKey && !port) { const o = k === 'a' ? { x: i.x2, y: i.y2 } : { x: i.x1, y: i.y1 }, a = Math.round(Math.atan2(p.y - o.y, p.x - o.x) / (Math.PI / 12)) * (Math.PI / 12), d = dist(p, o); p = { x: o.x + Math.cos(a) * d, y: o.y + Math.sin(a) * d }; }
        else if (this.prefs.snapGrid && !port) p = { x: Math.round(p.x / GRID) * GRID, y: Math.round(p.y / GRID) * GRID };
        this.doc.set(id, { [X[0]]: p.x, [X[1]]: p.y, [X[2]]: port || undefined });
      },
      up: () => { this.port = null; this.doc.commit(); }, cancel: () => { this.port = null; },
    });
  }
  startBend(e, id) {
    if (this.doc.readOnly) return;
    const i = this.doc.get(id), g = route(i, this.ctx.get), L = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) || 1, nx = -(g.b.y - g.a.y) / L, ny = (g.b.x - g.a.x) / L;
    this.capture(e, {
      start: () => this.doc.begin('Bend line'),
      move: (q, p, d) => {
        const dx = p.x - d.p0.x, dy = p.y - d.p0.y;
        if (i.route === 'elbow') { const horiz = Math.abs(g.ta.x) > 0.5, span = horiz ? g.b.x - g.a.x : g.b.y - g.a.y; if (Math.abs(span) > 1) this.doc.set(id, { bend: clamp((i.bend || 0) + (horiz ? dx : dy) / span, -2, 2) }); }
        else { const v = (dx * nx + dy * ny) / L; const nb = (i.bend || 0) + v * (g.a.dx || g.b.dx || g.a.dy || g.b.dy ? 1.33 : 1); this.doc.set(id, { route: Math.abs(nb) < 0.02 && !i.from && !i.to ? 'straight' : 'curve', bend: Math.abs(nb) < 0.02 ? 0 : nb }); }
      },
      up: () => this.doc.commit(),
    });
  }
  startConnect(e, id, side) {
    if (this.doc.readOnly) return;
    let line;
    this.capture(e, {
      slop: 5,
      click: () => this.app.ops.branch(id, side),
      start: () => { this.doc.begin('Connect'); },
      move: (q, p) => {
        const port = this.portAt(p, id); this.port = port;
        if (!line) line = this.doc.put({ ...this.app.ops.lineStyle(), type: 'line', x1: p.x, y1: p.y, x2: p.x, y2: p.y, from: { id, side }, end: 'arrow' }).id;
        this.doc.set(line, { x2: p.x, y2: p.y, to: port || undefined });
      },
      up: (q, p) => {
        const port = this.port; this.port = null;
        this.doc.commit();
        if (line) port ? this.select([line]) : this.app.pickNext(line, p, side, id);
      },
      cancel: () => { this.port = null; },
    });
  }

  /* ---------- text ---------- */
  textEl(i, cell) { const el = this.nodes.get(i.id); return cell ? el?.querySelector(`.cell[data-r="${cell.r}"][data-c="${cell.c}"] .ct`) : el?.querySelector('.txt'); }
  edit(id, { cell, all, at, type } = {}) {
    const i = this.doc.get(id);
    if (!i || i.lock || this.doc.readOnly) return;
    this.stopEdit();
    const el = this.textEl(i, cell); if (!el) return;
    this.sel = new Set([id]); this.cells = cell ? { id, r0: cell.r, c0: cell.c, r1: cell.r, c1: cell.c } : null;
    el.contentEditable = 'true'; el.spellcheck = true;
    this.editing = { id, el, cell };
    this.nodes.get(id).classList.add('editing');
    el.focus({ preventScroll: true });
    document.execCommand('styleWithCSS', false, true);
    document.execCommand('defaultParagraphSeparator', false, 'div');
    const g = getSelection(), r = document.createRange();
    const pos = at && document.caretPositionFromPoint?.(at.clientX, at.clientY);
    if (type != null) { r.selectNodeContents(el); g.removeAllRanges(); g.addRange(r); document.execCommand('insertText', false, type); }
    else if (all) { r.selectNodeContents(el); g.removeAllRanges(); g.addRange(r); }
    else if (pos && el.contains(pos.offsetNode)) { r.setStart(pos.offsetNode, pos.offset); r.collapse(true); g.removeAllRanges(); g.addRange(r); }
    else { r.selectNodeContents(el); r.collapse(false); g.removeAllRanges(); g.addRange(r); }
    el.oninput = () => { const q = this.doc.get(id); if (q?.type === 'note') this.fitNote(q, this.nodes.get(id)); if (q?.type === 'text' && el.textContent.length < 4000) this.commitText(); else this.saveText(); this.drawOver(); };
    el.onblur = () => this.saveText.flush();
    this.caret.start();
    this.selChanged();
  }
  readText(ed = this.editing) { const t = ed.el.innerHTML; return clean(t === '<br>' || t === '<div><br></div>' ? '' : t); }
  commitText() {
    const ed = this.editing; if (!ed) return;
    const i = this.doc.get(ed.id); if (!i) return;
    const t = this.readText();
    if (ed.cell) {
      if ((i.cells[ed.cell.r]?.[ed.cell.c]?.t || '') === t) return;
      const cells = i.cells.map((r) => r.slice()); cells[ed.cell.r][ed.cell.c] = { ...cells[ed.cell.r][ed.cell.c], t };
      return this.doc.run('Typing', () => this.doc.set(ed.id, { cells }), `t:${ed.id}:${ed.cell.r}:${ed.cell.c}`);
    }
    if ((i.text || '') !== t || i.type === 'text') this.doc.run('Typing', () => this.doc.set(ed.id, { text: t }), 't:' + ed.id);
  }
  stopEdit() {
    const ed = this.editing; if (!ed) return;
    this.saveText.cancel(); this.commitText();
    this.editing = null;
    this.caret.stop(ed.el); ed.el.contentEditable = 'false'; ed.el.oninput = ed.el.onblur = null;
    ed.el.blur(); getSelection().removeAllRanges();
    this.nodes.get(ed.id)?.classList.remove('editing');
    const last = this.doc.undos.at(-1); if (last?.key?.startsWith('t:')) last.key = null;
    const i = this.doc.get(ed.id);
    if (i?.type === 'text' && !plain(i.text)) this.app.ops.remove([ed.id]);
    this.selChanged();
  }

  dbl(ev) {
    // Pointer capture retargets the event to the canvas, so look at what is under it.
    const e = { target: document.elementFromPoint(ev.clientX, ev.clientY) || ev.target, clientX: ev.clientX, clientY: ev.clientY };
    if (this.mode) return this.mode.dbl?.(e, this.toWorldPt(e));
    if (this.editing || e.target.closest('[data-h]')) return;
    const id = this.hit(e); if (!id) return;
    const i = this.doc.get(id), g = this.groupOf(i);
    if (g) { this.scope = g; this.sel.clear(); this.select([id]); return; }
    if (i.type === 'table') { const c = e.target.closest('.cell'); if (c) this.edit(id, { cell: { r: +c.dataset.r, c: +c.dataset.c }, at: e }); return; }
    if (hasText(i)) return this.edit(id, { at: e });
    if (i.type === 'image' && !i.lock) return this.app.crop(id);
    if (i.type === 'video') return this.play(id);
    if (i.type === 'model') return this.app.spin(id);
    if (i.type === 'link') return window.roam.openUrl(i.url);
    if (i.type === 'line') return;
    this.app.quickLook([id]);
  }
  play(id) { const v = this.nodes.get(id)?.querySelector('video'); if (!v) return; this.wake(v, this.doc.get(id)); if (v.paused) { v.controls = true; v.play().catch(() => this.app.toast('This video format can’t be played here. Try opening it instead.')); } else { v.pause(); v.controls = false; } }
  context(e) {
    if (this.mode) return this.mode.context?.(e, this.toWorldPt(e));
    if (this.editing?.el.contains(e.target)) return this.app.menuAt(e, 'text');
    const id = this.hit(e);
    if (id && !this.sel.has(id)) this.select([id]);
    if (!id && !this.sel.size) return this.app.menuAt(e, 'canvas');
    const c = e.target.closest('.cell');
    if (c && !this.cells) { this.cells = { id, r0: +c.dataset.r, c0: +c.dataset.c, r1: +c.dataset.r, c1: +c.dataset.c }; this.selChanged(); }
    this.app.menuAt(e, id ? 'item' : 'canvas');
  }
  setMode(m) { if (this.mode === m) return; const old = this.mode; this.mode = null; old?.exit?.(); this.mode = m; this.el.dataset.mode = m?.name || ''; this.pointer(); if (m) { this.stopEdit(); } this.drawOver(); this.app.onMode?.(); }

  pointer() { this.el.style.cursor = this.mode?.cursor || ''; }

  /* ---------- overlay ---------- */
  drawOver() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; this.paintOver(); }); }
  paintOver() {
    const z = this.view.z, S = (p) => this.toScreen(p), out = [], ui = [];
    const line = (a, b, c) => out.push(s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: c }));
    const boxPath = (i, g = 0) => 'M' + [[-g, -g], [i.w + g, -g], [i.w + g, i.h + g], [-g, i.h + g]].map(([x, y]) => { const p = S(toWorld(i, x, y)); return `${r2(p.x)} ${r2(p.y)}`; }).join('L') + 'Z';
    const dot = (p, cls, data, extra = {}) => ui.push(h('div', { class: 'hd ' + cls, data, style: { left: p.x + 'px', top: p.y + 'px', ...extra } }));

    if (!this.mode) {
      const sel = this.selected, busy = !!this.drag?.on, ed = !!this.editing, units = this.units(sel);
      if (this.scope) { const b = union(this.doc.order.filter((i) => i.g?.includes(this.scope)).map((i) => this.box(i))); if (b) out.push(s('path', { d: boxPath({ ...b }, 8 / z), class: 'scope' })); }
      const thin = []; if (sel.length > 1) for (const u of units) { const b = u.length > 1 ? union(u.map((i) => this.box(i))) : null; if (u[0].type !== 'line' || b) thin.push(boxPath(b || u[0])); else out.push(s('path', { d: route(u[0], this.ctx.get).d, transform: `translate(${this.view.x} ${this.view.y}) scale(${z})`, class: 'selline', 'stroke-width': 1.5 / z })); }
      if (thin.length) out.push(s('path', { d: thin.join(''), class: 'selbox thin' }));
      const locked = sel.some((i) => i.lock), ro = this.doc.readOnly;
      if (sel.length === 1 && sel[0].type === 'line') {
        const i = sel[0], g = route(i, this.ctx.get);
        out.push(s('path', { d: g.d, transform: `translate(${this.view.x} ${this.view.y}) scale(${z})`, class: 'selline', 'stroke-width': 1.5 / z }));
        if (!locked && !ro) { dot(S(g.a), i.from ? 'end on' : 'end', { h: 'end', k: 'a', id: i.id }); dot(S(g.b), i.to ? 'end on' : 'end', { h: 'end', k: 'b', id: i.id }); dot(S(g.mid), 'bend', { h: 'bend', id: i.id }); }
      } else if (sel.length) {
        const one = sel.length === 1 ? sel[0] : null, b = one || { ...union(sel.map((i) => this.box(i))), r: 0 };
        out.push(s('path', { d: boxPath(b), class: 'selbox' }));
        const at = (x, y) => S(toWorld(b, x, y));
        if (locked) { const p = at(b.w / 2, 0); ui.push(h('button', { class: 'lockchip', data: { h: 'unlock' }, title: 'Locked. Click to unlock.', 'aria-label': 'Unlock', style: { left: p.x + 'px', top: p.y + 'px' } }, icon('i:lock-simple-fill', 14))); }
        else if (!ed && !ro && b.w * z + b.h * z > 16) {
          const small = b.w * z < 44 || b.h * z < 44, kinds = one?.type === 'text' ? ['nw', 'ne', 'se', 'sw', 'e', 'w'] : ['nw', 'ne', 'se', 'sw', ...(small || (one && this.keepRatio([one]) && one.ratio !== false) || (!one && sel.some((i) => i.r || i.type === 'text')) ? [] : ['n', 'e', 's', 'w'])];
          for (const k of kinds) { const x = k.includes('e') ? b.w : k.includes('w') ? 0 : b.w / 2, y = k.includes('s') ? b.h : k.includes('n') ? 0 : b.h / 2; dot(at(x, y), k.length > 1 ? 'c' : 'm', { h: 'size', k }, { cursor: cursorFor(k, b.r) }); }
          if (one?.type !== 'table') { const p = at(b.w / 2, b.h + 26 / z); dot(p, 'rot', { h: 'rot' }); ui.at(-1).append(icon('i:arrow-clockwise', 13)); }
          if (one?.type === 'shape' && !one.d) (SHAPES[one.shape]?.dots || []).forEach((q, k) => { const [x, y] = q.at(one.w, one.h, { ...SHAPES[one.shape].p, ...one.p }); dot(at(one.flipX ? one.w - x : x, one.flipY ? one.h - y : y), 'dotg', { h: 'dot', k, id: one.id }); });
          if (one && this.prefs.connectors && canConnect(one) && !busy) for (const k of ['n', 'e', 's', 'w']) { const [fx, fy, dx, dy] = SIDES[k], off = (k === 's' && one.type !== 'table' ? 50 : 24) / z, p = at(fx * b.w + dx * off, fy * b.h + dy * off); dot(p, 'conn', { h: 'conn', k, id: one.id }, { transform: `translate(-50%,-50%) rotate(${{ n: -90, e: 0, s: 90, w: 180 }[k] + (one.r || 0)}deg)` }); ui.at(-1).append(icon('i:arrow-right', 14)); ui.at(-1).title = 'Drag to connect, click to add a linked copy'; }
        }
        if (one?.type === 'table') this.app.tables.overlay(one, ui, out, S);
      }
      if (busy && this.port !== undefined && this.port !== null) { const i = this.doc.get(this.port.id); if (i) for (const k of ['n', 'e', 's', 'w', 'c']) { const p = S(anchor(i, k)); out.push(s('circle', { cx: p.x, cy: p.y, r: 5, class: 'port' + (k === this.port.side ? ' on' : '') })); } }
      for (const g of this.guides) {
        if (g.a && g.v != null) { const [a, b] = g.a === 'x' ? [{ x: g.v, y: g.lo }, { x: g.v, y: g.hi }] : [{ x: g.lo, y: g.v }, { x: g.hi, y: g.v }]; line(S(a), S(b), 'guide'); }
        else if (g.gaps) for (const [p, q] of g.gaps) { const v = g.a === 'x'; const m = v ? (Math.max(p.y, q.y) + Math.min(p.y + p.h, q.y + q.h)) / 2 : (Math.max(p.x, q.x) + Math.min(p.x + p.w, q.x + q.w)) / 2; line(S(v ? { x: p.x + p.w, y: m } : { x: m, y: p.y + p.h }), S(v ? { x: q.x, y: m } : { x: m, y: q.y }), 'guide gap'); }
        else if (g.size) for (const q of [g.f, g.o]) { const v = g.size === 'w'; line(S(v ? { x: q.x, y: q.y + q.h } : { x: q.x + q.w, y: q.y }), S(v ? { x: q.x + q.w, y: q.y + q.h } : { x: q.x + q.w, y: q.y + q.h }), 'guide size'); }
      }
      if (this.marq) { const a = S(this.marq); out.push(s('rect', { x: a.x, y: a.y, width: this.marq.w * z, height: this.marq.h * z, class: 'marq' })); }
      if (this.tip && sel.length) { const b = this.boxAll(this.sel), p = S({ x: b.x + b.w / 2, y: b.y }); ui.push(h('div', { class: 'tipchip', style: { left: p.x + 'px', top: p.y - 26 + 'px' } }, this.tip)); }
    } else this.mode.overlay?.({ out, ui, S, z, dot });
    for (const m of this.found || []) { const i = this.doc.get(m.id); if (i) out.push(s('path', { d: boxPath(this.box(i).w ? { ...this.box(i) } : i, 4 / z), class: 'found' + (m === this.foundNow ? ' now' : '') })); }
    this.svg.replaceChildren(...out);
    this.ui.replaceChildren(...ui);
    this.app.placeBar?.();
  }
}
const cursorFor = (k, r = 0) => { const a = { n: 0, ne: 45, e: 90, se: 135, s: 180, sw: 225, w: 270, nw: 315 }[k] + (r || 0); return ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'][Math.round(a / 45) % 4]; };
// True when only the words in one table cell differ.
const sameButText = (a, b, at) => a.cells.every((r, y) => r === b.cells[y] || r.every((c, x) => c === b.cells[y]?.[x] || (y === at.r && x === at.c && JSON.stringify({ ...c, t: '' }) === JSON.stringify({ ...b.cells[y]?.[x], t: '' }))));
export const sum = (a) => r2(a.reduce((x, y) => x + y, 0));
export function cellBox(t, r, c) { if (r >= t.rows.length || c >= t.cols.length) return null; return { x: t.x + sum(t.cols.slice(0, c)), y: t.y + sum(t.rows.slice(0, r)), w: t.cols[c], h: t.rows[r] }; }
export { inkOn, css, textStyle, pathBounds, OPP, describe, uid };
