// Scenes, presenting, and find in board.
import { h, btn, icon, plain, inside } from './util.js';
import { menu, ask } from './ui.js';
import { still } from './render.js';
import { paintSurface } from './skin.js';
import { exportPDF, print } from './print.js';

export class Scenes {
  constructor(app) { this.app = app; this.at = -1; this.open = false; this.list = h('div', { class: 'scenelist', hidden: true }); this.nav = h('div', { class: 'chipbar' }); }
  get all() { return this.app.doc?.scenes || []; }
  draw() {
    const n = this.all.length, ro = this.app.doc?.readOnly;
    this.nav.replaceChildren(btn({ ic: 'i:film-strip', label: n ? `${this.at >= 0 && this.at < n ? this.at + 1 + ' / ' : ''}${n}` : 'Scenes', title: 'Scenes', on: this.open, onclick: () => this.toggle() }), ...(n ? [btn({ ic: 'i:caret-left', title: 'Previous scene', onclick: () => this.go(this.at - 1) }), btn({ ic: 'i:caret-right', title: 'Next scene', onclick: () => this.go(this.at + 1) })] : []));
    this.list.hidden = !this.open; if (!this.open) return;
    const top = this.list.querySelector('.rows')?.scrollTop || 0, items = this.app.doc.order;
    const rows = h('div', { class: 'rows' }, this.all.map((sc, k) => {
      const t = still(items.filter((i) => i.type === 'line' || (i.x < sc.x + sc.w && i.x + i.w > sc.x && i.y < sc.y + sc.h && i.y + i.h > sc.y)), { box: sc, width: 212, height: 120 });
      const row = h('div', { class: 'scene' + (k === this.at ? ' on' : ''), draggable: !ro, data: { k } }, h('button', { type: 'button', class: 'go', 'aria-label': `Go to ${sc.name}`, onclick: () => this.go(k) }, paintSurface(t, this.app.bg, { k: 212 / sc.w, texture: true })), h('footer', {}, h('span', {}, `${k + 1}. ${sc.name}`), btn({ ic: 'i:dots-three', title: 'Scene options', onclick: (e) => this.menu(e.currentTarget, sc, k) })));
      row.addEventListener('dragstart', (e) => { this.dragK = k; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/x-scene', sc.id); });
      row.addEventListener('dragover', (e) => { if (this.dragK == null) return; e.preventDefault(); row.classList.toggle('below', this.dragK < k); row.classList.add('over'); });
      row.addEventListener('dragleave', () => row.classList.remove('over'));
      row.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); row.classList.remove('over'); this.move(this.dragK, k); this.dragK = null; });
      row.addEventListener('dragend', () => { this.dragK = null; });
      return row;
    }));
    this.list.replaceChildren(h('header', {}, h('b', {}, 'Scenes'), btn({ ic: 'i:presentation', title: 'Present from the first scene', disabled: !n, onclick: () => this.present() }), btn({ ic: 'i:dots-three', title: 'More', disabled: !n, onclick: (e) => menu(e.currentTarget, [{ l: 'Export scenes as PDF…', run: () => exportPDF(this.app, this.all) }, { l: 'Print scenes…', run: () => print(this.app, this.all) }]) })), n ? rows : h('p', { class: 'hint' }, 'Move and zoom until the part you want fills the window, then add it as a scene.'), !ro && btn({ ic: 'i:plus', label: 'Add this view as a scene', cls: 'solid wide', onclick: () => this.add() }));
    rows.scrollTop = top;
  }
  toggle(v = !this.open) { this.open = v; this.draw(); }
  add() { const v = this.app.board.visible, k = this.all.length + 1; this.app.doc.run('Add scene', () => this.app.doc.put({ type: 'scene', name: `Scene ${k}`, ...v })); this.at = this.all.length - 1; this.draw(); this.list.querySelector('.scene:last-child')?.scrollIntoView(); }
  move(a, b) { if (a === b || a == null) return; const l = this.all, it = l.splice(a, 1)[0]; l.splice(b, 0, it); this.app.doc.run('Reorder scenes', () => l.forEach((s, k) => this.app.doc.set(s.id, { z: k + 1 }))); this.at = b; this.draw(); }
  go(k) { const n = this.all.length; if (!n) return; this.at = (k + n) % n; const s = this.all[this.at]; this.app.board.fitRect(s, { pad: 0, max: 10, ms: 420 }); this.draw(); }
  menu(a, sc, k) {
    const { app } = this, d = app.doc, ro = d.readOnly, v = app.board.visible, same = ['x', 'y', 'w', 'h'].every((q) => Math.abs(sc[q] - v[q]) < 1);
    menu(a, [{ l: 'Rename…', off: ro, run: async () => { const n = await ask({ title: 'Rename scene', value: sc.name }); if (n?.trim()) d.run('Rename scene', () => d.set(sc.id, { name: n.trim().slice(0, 80) })); } }, { l: 'Replace with this view', off: ro || same, run: () => d.run('Replace scene', () => d.set(sc.id, v)) }, '-', { l: 'Export scene as PDF…', run: () => exportPDF(app, [sc]) }, { l: 'Print scene…', run: () => print(app, [sc]) }, '-', { l: 'Delete scene', danger: true, off: ro, run: () => { d.run('Delete scene', () => d.del(sc.id)); if (this.at >= k) this.at--; this.draw(); } }]);
  }
  async present() {
    if (!this.all.length) return; const { app } = this; app.board.clear(); app.board.setMode(null); this.toggle(false); document.body.classList.add('presenting'); await window.roam.fullscreen(true); this.presenting = true;
    setTimeout(() => this.go(0), 250); app.toast('Use the arrow keys to move between scenes, Esc to finish');
  }
  stopPresent() { this.presenting = false; document.body.classList.remove('presenting'); window.roam.fullscreen(false); }
  key(e) { if (!this.presenting) return false; if (e.key === 'Escape') this.stopPresent(); else if (['ArrowRight', 'ArrowDown', ' ', 'PageDown', 'Enter'].includes(e.key)) this.go(Math.min(this.all.length - 1, this.at + 1)); else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) this.go(Math.max(0, this.at - 1)); else return false; return true; }
}

/* ---------- find ---------- */
export const itemText = (i) => [i.text && plain(i.text), i.alt, i.name && i.type !== 'shape' ? i.name : '', i.title, i.url, i.type === 'table' && i.cells.map((r) => r.map((c) => plain(c.t)).join(' ')).join(' ')].filter(Boolean).join('\n');
// Replace the nth match (or all, when n is null) inside text nodes, leaving formatting alone.
export function swapText(html, find, to, n = null) {
  const d = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html').body, w = document.createTreeWalker(d, NodeFilter.SHOW_TEXT), f = find.toLowerCase(); let seen = 0, count = 0, t;
  while ((t = w.nextNode())) { let out = '', p = 0, k; const low = t.data.toLowerCase(); while ((k = low.indexOf(f, p)) >= 0) { const hit = n == null || seen === n; seen++; out += t.data.slice(p, k) + (hit ? to : t.data.slice(k, k + f.length)); count += hit; p = k + f.length; } t.data = out + t.data.slice(p); }
  return { html: d.innerHTML, count, total: seen };
}
export class Find {
  constructor(app) { this.app = app; this.el = h('div', { class: 'findbar', hidden: true, role: 'search' }); }
  show() {
    if (!this.app.board) return; this.app.board.stopEdit();
    if (!this.el.hidden) return this.q.select();
    this.q = h('input', { type: 'search', placeholder: 'Find in this board', 'aria-label': 'Find in this board', oninput: () => this.search() }); this.n = h('span', { class: 'count' });
    this.r = h('input', { placeholder: 'Replace with', 'aria-label': 'Replace with' }); const row = h('div', { class: 'row', hidden: true }, this.r, btn({ label: 'Replace', onclick: () => this.replace() }), btn({ label: 'All', title: 'Replace all', onclick: () => this.replaceAll() }));
    this.el.replaceChildren(h('div', { class: 'row' }, icon('i:magnifying-glass', 16), this.q, this.n, btn({ ic: 'i:caret-up', title: 'Previous', onclick: () => this.step(-1) }), btn({ ic: 'i:caret-down', title: 'Next', onclick: () => this.step(1) }), h('label', { class: 'check' }, h('input', { type: 'checkbox', disabled: this.app.doc.readOnly, onchange: (e) => { row.hidden = !e.target.checked; if (e.target.checked) this.r.focus(); } }), 'Replace'), btn({ label: 'Done', onclick: () => this.hide() })), row);
    this.el.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') this.hide(); if (e.key === 'Enter' && e.target === this.q) { e.preventDefault(); this.step(e.shiftKey ? -1 : 1); } if (e.key === 'Enter' && e.target === this.r) { e.preventDefault(); this.replace(); } };
    this.el.hidden = false; this.q.focus();
  }
  hide() { this.el.hidden = true; const b = this.app.board; if (b) { b.found = null; b.foundNow = null; b.drawOver(); b.el.focus({ preventScroll: true }); } }
  collect() {
    const t = this.q.value.trim().toLowerCase(), out = []; if (!t) return out;
    for (const i of this.app.doc.order) {
      const scan = (html, cell) => { const n = swapText(html || '', t, '', -1).total; for (let k = 0; k < n; k++) out.push({ id: i.id, cell, n: k }); return n; };
      if (i.type === 'table') i.cells.forEach((r, y) => r.forEach((c, x) => scan(c.t, { r: y, c: x }))); else if (!(i.text && scan(i.text)) && [i.alt, i.title, i.url, i.type !== 'shape' && i.name].some((v) => v && String(v).toLowerCase().includes(t))) out.push({ id: i.id, meta: true });
    }
    return out;
  }
  search(keep = 0) { this.hits = this.collect(); this.k = Math.min(keep, Math.max(0, this.hits.length - 1)); this.mark(); }
  mark() { const b = this.app.board, m = this.hits[this.k]; b.found = this.hits; b.foundNow = m; this.n.textContent = this.q.value.trim() ? (this.hits.length ? `${this.k + 1} of ${this.hits.length}` : 'No matches') : ''; if (m) { const q = b.box(this.app.doc.get(m.id)); if (!inside(b.visible, q)) b.fitRect(q, { pad: 160, max: Math.max(b.view.z, 0.8) }); } b.drawOver(); }
  step(d) { if (!this.hits?.length) return this.search(); this.k = (this.k + d + this.hits.length) % this.hits.length; this.mark(); }
  put(m, n) { const d = this.app.doc, i = d.get(m.id), f = this.q.value.trim(), to = this.r.value; if (m.meta || i.lock) return 0; if (m.cell) { const c = i.cells[m.cell.r][m.cell.c], r = swapText(c.t, f, to, n); const cells = i.cells.map((q) => q.slice()); cells[m.cell.r][m.cell.c] = { ...c, t: r.html }; d.set(m.id, { cells }); return r.count; } const r = swapText(i.text, f, to, n); d.set(m.id, { text: r.html }); return r.count; }
  replace() { const m = this.hits?.[this.k]; if (!m) return; const k = this.k; this.app.doc.run('Replace', () => this.put(m, m.n)); this.search(k); }
  replaceAll() { if (!this.hits?.length) return; let c = 0; this.app.doc.run('Replace all', () => { for (const m of this.hits) if (!m.n) c += this.put(m, null); }); this.search(); this.app.toast(`${c} ${c === 1 ? 'replacement' : 'replacements'} made`); }
}
