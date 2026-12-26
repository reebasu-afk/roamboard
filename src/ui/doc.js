import { clean, isColor, safeUrl, uid } from './util.js';

const eq = (a, b) => a === b || (typeof a === 'object' && a && b && JSON.stringify(a) === JSON.stringify(b));

// Field-level difference between two versions of an item, for undo and redo.
// null in `set` removes the field.
function diff(a, b) {
  if (!b) return null;
  if (!a) return { full: b };
  const set = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!eq(a[k], b[k])) set[k] = b[k] === undefined ? null : b[k];
  return Object.keys(set).length ? { set } : undefined;
}
export function applyDiff(item, d) {
  if (d === null) return null;
  if (d.full) return d.full;
  if (!item) return null;
  const n = { ...item };
  for (const [k, v] of Object.entries(d.set)) if (v === null) delete n[k]; else n[k] = v;
  return n;
}

const TYPES = new Set(['note', 'text', 'shape', 'line', 'ink', 'image', 'video', 'audio', 'file', 'pdf', 'link', 'model', 'table', 'scene', 'bg']);
const off = (i) => i.type === 'scene' || i.type === 'bg'; // kept with the board but not drawn as items
const NUM = ['x', 'y', 'w', 'h', 'r', 'z', 'x1', 'y1', 'x2', 'y2', 'vw', 'vh', 'sw', 'op', 'size', 'fit', 'bend', 'radius', 'nw', 'nh', 'frames', 'still'];
// Items that come from a file or another person are checked field by field.
export function vet(i) {
  if (!i || typeof i !== 'object' || !TYPES.has(i.type) || typeof i.id !== 'string' || !/^[\w-]{4,40}$/.test(i.id)) return null;
  if (i.type === 'bg') return i.id === 'board-background' && (i.c === 'mat' || /^#[0-9a-f]{6}$/i.test(i.c)) ? { id: i.id, type: 'bg', z: 0, c: i.c, p: ['mat', 'dots', 'squares', 'lines', 'plain'].includes(i.p) ? i.p : 'plain', t: ['wood', 'paper'].includes(i.t) ? i.t : 'none' } : null;
  const o = { ...i };
  for (const k of NUM) if (k in o && !Number.isFinite(o[k])) delete o[k];
  if (i.type !== 'line' && ![o.x, o.y, o.w, o.h].every(Number.isFinite)) return null;
  if (i.type === 'line' && ![o.x1, o.y1, o.x2, o.y2].every(Number.isFinite)) return null;
  o.z = Number.isFinite(o.z) ? o.z : 0;
  for (const k of ['fill', 'stroke', 'color']) if (k in o && !isColor(o[k])) delete o[k];
  if ('text' in o) o.text = clean(o.text);
  if ('url' in o) o.url = safeUrl(o.url) || '';
  if ('asset' in o && !/^[a-f0-9]{64}\.[a-z0-9]{1,8}$/.test(o.asset)) delete o.asset;
  if ('d' in o && !/^[MLCZ\d\s.,eE-]*$/.test(o.d)) return null;
  if ('g' in o && !(Array.isArray(o.g) && o.g.every((g) => typeof g === 'string'))) delete o.g;
  if (o.type === 'ink' && !(Array.isArray(o.pts) && o.pts.every(Number.isFinite)) && !o.d) return null;
  if (o.type === 'table') {
    if (!Array.isArray(o.cols) || !Array.isArray(o.rows) || !Array.isArray(o.cells) || !o.cols.concat(o.rows).every(Number.isFinite)) return null;
    o.cells = o.rows.map((_, r) => o.cols.map((_, c) => { const q = o.cells[r]?.[c] || {}; return { ...q, t: clean(q.t || ''), fill: isColor(q.fill) ? q.fill : undefined }; }));
  }
  return o;
}

const texts = new WeakMap();
export class Doc {
  constructor(data) {
    this.id = data.id;
    this.title = data.title || 'Untitled';
    this.meta = data.meta || {};
    this.items = new Map();
    for (const raw of data.items || []) { const i = vet(raw); if (i) this.items.set(i.id, i); }
    this.undos = [];
    this.redos = [];
    this.tx = null;
    this.subs = new Set();
    this.beforeCommit = null;
    this.readOnly = false;
    this.sorted = null; this.rank = null; // items back to front, and their ids in that order
    this.held = null;
  }

  // The saved form. Items are replaced when they change, never altered, so the text of each is made only once.
  toText() {
    const one = (i) => { let t = texts.get(i); if (!t) texts.set(i, (t = JSON.stringify(i))); return t; };
    return `{"id":${JSON.stringify(this.id)},"title":${JSON.stringify(this.title)},"meta":${JSON.stringify(this.meta)},"items":[${[...this.items.values()].map(one).join(',')}]}`;
  }
  toJSON() { return { id: this.id, title: this.title, meta: this.meta, items: [...this.items.values()] }; }
  get(id) { return this.items.get(id); }
  // Back to front, scenes left out.
  get order() {
    this.rank ||= [...this.items.values()].filter((i) => !off(i)).sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1)).map((i) => i.id);
    return (this.sorted ||= this.rank.map((id) => this.items.get(id)));
  }
  get lines() { return (this.lineIds ||= this.order.filter((i) => i.type === 'line').map((i) => i.id)); }
  get scenes() { return [...this.items.values()].filter((i) => i.type === 'scene').sort((a, b) => a.z - b.z); }
  top() { let m = 0; for (const i of this.items.values()) if (!off(i) && i.z > m) m = i.z; return m + 1; }
  subscribe(fn) { this.subs.add(fn); return () => this.subs.delete(fn); }
  // `kept`: nothing was added, removed or restacked, so the order still holds.
  emit(ids, why, kept) {
    this.sorted = null; if (!kept) this.rank = this.lineIds = null;
    if (this.held && why === 'edit') { for (const id of ids) this.held.add(id); return; }
    this.flush();
    for (const f of [...this.subs]) f(ids, why);
  }
  flush() { const h = this.held; if (!h?.size) return; this.held = new Set(); this.emitNow([...h]); }
  emitNow(ids) { for (const f of [...this.subs]) f(ids, 'edit'); }
  // Many edits that belong to one movement are drawn together, once.
  batch(fn) { if (this.held) return fn(); this.held = new Set(); try { return fn(); } finally { const h = this.held; this.held = null; if (h.size) this.emitNow([...h]); } }


  begin(label) { if (this.tx) this.commit(); this.tx = { label, before: new Map() }; }
  touch(id) { const b = this.tx.before; if (!b.has(id)) b.set(id, this.items.get(id) || null); }

  put(item) {
    if (this.readOnly) return item;
    if (!this.tx) return this.run('Change', () => this.put(item));
    item.id ||= uid();
    if (item.z == null) item.z = item.type === 'scene' ? Math.max(0, ...this.scenes.map((q) => q.z)) + 1 : this.top();
    this.touch(item.id);
    this.items.set(item.id, item);
    this.emit([item.id], 'edit');
    return item;
  }
  set(id, patch) {
    const cur = this.items.get(id);
    if (!cur || this.readOnly) return;
    if (!this.tx) return this.run('Change', () => this.set(id, patch));
    this.touch(id);
    const n = { ...cur, ...patch };
    for (const k in patch) if (patch[k] === undefined) delete n[k];
    this.items.set(id, n);
    this.emit([id], 'edit', !('z' in patch) || patch.z === cur.z);
  }
  del(id) {
    if (this.readOnly || !this.items.has(id)) return;
    if (!this.tx) return this.run('Delete', () => this.del(id));
    this.touch(id);
    this.items.delete(id);
    this.emit([id], 'edit');
  }

  run(label, fn, key) {
    if (this.tx) return fn();
    this.begin(label);
    let out;
    try { out = fn(); } catch (e) { this.cancel(); throw e; }
    this.commit(key);
    return out;
  }
  // `key`: consecutive commits with the same key become one undo step.
  commit(key) {
    const t = this.tx;
    if (!t) return;
    this.batch(() => this.beforeCommit?.([...t.before.keys()]));
    this.tx = null;
    const fwd = {}, back = {};
    let any = false;
    for (const [id, was] of t.before) {
      const now = this.items.get(id) || null;
      const f = diff(was, now);
      if (f === undefined || (!was && !now)) continue;
      fwd[id] = f; back[id] = diff(now, was); any = true;
    }
    if (!any) return;
    const last = this.undos.at(-1);
    if (key && last?.key === key && !this.redos.length) {
      for (const id in back) last.back[id] = id in last.back ? merge(back[id], last.back[id]) : back[id];
      for (const id in fwd) last.fwd[id] = id in last.fwd ? merge(last.fwd[id], fwd[id]) : fwd[id];
    } else this.undos.push({ label: t.label, key, fwd, back });
    if (this.undos.length > 400) this.undos.shift();
    this.redos = [];
    this.emit(Object.keys(fwd), 'commit');
  }
  cancel() {
    const t = this.tx;
    if (!t) return;
    this.tx = null;
    for (const [id, was] of t.before) was ? this.items.set(id, was) : this.items.delete(id);
    this.emit([...t.before.keys()], 'cancel');
  }

  apply(patch, why) {
    for (const [id, d] of Object.entries(patch)) {
      const n = applyDiff(this.items.get(id), d);
      n ? this.items.set(id, n) : this.items.delete(id);
    }
    this.emit(Object.keys(patch), why);
  }
  step(from, to, side) {
    if (this.tx) this.commit();
    const e = from.pop();
    if (!e || this.readOnly) return null;
    e.key = null;
    to.push(e);
    this.apply(e[side], 'undo');
    this.emit([], 'commit');
    return Object.keys(e[side]).filter((id) => this.items.has(id) && !off(this.items.get(id)));
  }
  undo() { return this.step(this.undos, this.redos, 'back'); }
  redo() { return this.step(this.redos, this.undos, 'fwd'); }
}

// b applied after a
export function merge(a, b) {
  if (b === null || b.full) return b;
  if (a === null) return null;
  if (a.full) return { full: applyDiff(a.full, b) };
  return { set: { ...a.set, ...b.set } };
}
