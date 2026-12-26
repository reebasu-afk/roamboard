// The toolbar sits on any side of the window. Drag it by any part, or right-click it.
import { h } from './util.js';
import { closePops, menu } from './ui.js';

const IDLE = 6000, NEAR = 26; // how long nobody uses the toolbar before it rolls up, and how close the mouse has to come to unroll it
const SLOW = 'cubic-bezier(.55,0,.2,1)', EASE = 'cubic-bezier(.3,.9,.3,1)', calm = matchMedia('(prefers-reduced-motion:reduce)');

export const SIDES = { bottom: 'Bottom', top: 'Top', left: 'Left side', right: 'Right side' };
// Which way panels open from the dock.
export const OPENS = { bottom: 'up', top: undefined, left: 'right', right: 'left' };
export const sideOf = (prefs) => (SIDES[prefs.dock] ? prefs.dock : 'bottom');

export class Dock {
  constructor(app) {
    this.app = app; this.el = app.rail; this.el.addEventListener('pointerdown', (e) => this.press(e)); this.el.addEventListener('contextmenu', (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, this.menu()); });
    this.el.addEventListener('click', (e) => { if (this.moved || performance.now() - (this.woke || -1e4) < 200) { e.stopPropagation(); e.preventDefault(); } }, true);
    const ro = new ResizeObserver(() => this.place()); for (const q of ['.topl', '.topr']) ro.observe(app.top.querySelector(q)); addEventListener('resize', () => this.place()); this.idle();
  }
  get side() { return sideOf(this.app.prefs); }
  menu() { return Object.entries(SIDES).map(([k, l]) => ({ l, on: this.side === k, run: () => this.move(k) })).concat('-', { l: 'Roll up when not in use', on: this.app.prefs.dockRoll !== false, run: () => this.app.setPrefs({ dockRoll: this.app.prefs.dockRoll === false }) }); }
  // On top there may be room between the board name and Export. If not, the dock goes just below them.
  place() {
    if (this.rolled && this.app.prefs.dockRoll === false) this.unroll(); const v = this.app.boardView; v.dataset.dock = this.side; this.low = false; if (this.side !== 'top' || !v.isConnected) return;
    const W = v.clientWidth, w = (this.rolled ? this.wide : this.el.offsetWidth) / 2 + 12, a = this.app.top.querySelector('.topl').getBoundingClientRect().right + w, z = this.app.top.querySelector('.topr').getBoundingClientRect().left - w;
    this.low = a > z; v.style.setProperty('--dx', (this.low ? W / 2 : Math.max(a, Math.min(z, W / 2))) + 'px'); v.style.setProperty('--dy', this.low ? '64px' : '4px');
  }
  // Space the dock takes from the board, beyond the usual margin.
  get room() { const s = this.side; return { l: s === 'left' ? 34 : 0, r: s === 'right' ? 34 : 0, t: s === 'top' && this.low ? 90 : 30, b: s === 'bottom' ? 40 : 0 }; }
  move(side) {
    this.unroll(true);
    const { el, app } = this, a = el.getBoundingClientRect(); closePops(); if (side !== this.side) { app.setPrefs({ dock: side }); el._at = null; } el.style.transform = ''; this.place(); app.lit(); app.placeBar();
    const b = el.getBoundingClientRect(); if (matchMedia('(prefers-reduced-motion:reduce)').matches || !a.width) return;
    el.animate({ transform: [`translate(${a.x + a.width / 2 - b.x - b.width / 2}px,${a.y + a.height / 2 - b.y - b.height / 2}px)`, 'none'] }, { duration: 460, easing: 'cubic-bezier(.25,1.15,.4,1)' });
  }

  /* ---------- rolling up ---------- */
  // Left alone for a while, the toolbar rolls up into the tool in use, together with the hint or the drawing tools next to it.
  // It stays where that tool sits, so nothing moves away from under the mouse when it opens again.
  idle() {
    this.poke(); const near = (el, e, d) => { const r = el.getBoundingClientRect(); return r.width > 0 && Math.max(r.left - e.clientX, 0, e.clientX - r.right) <= d && Math.max(r.top - e.clientY, 0, e.clientY - r.bottom) <= d; };
    document.addEventListener('pointermove', (e) => { if (e.buttons || !this.el.isConnected || this.app.wheel?.view) return; if (this.rolled || this.folded) { if (near(this.el, e, NEAR)) this.unroll(); } else if (e.target.closest?.('.rail,.tray,.modebar')) this.poke(); }, { passive: true, capture: true });
    for (const t of ['pointerdown', 'focusin']) for (const el of [this.el, this.app.drawEl, this.app.modeEl]) el.addEventListener(t, () => this.poke());
    this.el.addEventListener('focusin', () => { if (this.rolled && this.el.contains(document.activeElement)) this.unroll(); });
  }
  poke() { clearTimeout(this.timer); this.timer = setTimeout(() => this.roll(), IDLE); }
  get busy() { const a = document.activeElement, all = [this.el, this.app.drawEl, this.app.modeEl]; return document.querySelector('.pop,dialog[open],.wheel,.rail.held') || all.some((e) => e.matches(':hover') || (e.contains(a) && a.matches(':focus-visible'))); }
  // The strips that go with the toolbar. Hints with their own controls stay, because they belong to a job that is not finished.
  get strips() { const m = this.app.board?.mode; return [this.app.drawEl, m?.name === 'place' && this.app.modeEl].filter((e) => e && !e.hidden && e.offsetWidth); }
  roll() {
    const { el, app } = this; if (!app.board || !el.offsetWidth || app.prefs.dockRoll === false) return; if (this.busy) return this.poke();
    const cur = this.current(); if (!this.folded) for (const s of this.strips) this.fold(s, cur, true); this.folded = true; if (this.rolled) return;
    this.wide = el.offsetWidth; const q = this.spot(cur), done = () => { el.classList.remove('rolling'); this.seat(this.current()); };
    this.rolled = true; el.classList.add('rolling'); this.run = this.sweep(q, cur, true); this.run ? (this.run.onfinish = done) : done();
  }
  unroll(now) {
    if (this.folded) { this.folded = false; for (const s of [this.app.drawEl, this.app.modeEl]) if (s.classList.contains('folded')) { s.classList.remove('folded'); if (!s.hidden && !now) this.fold(s, this.el.querySelector('.cur') || this.current(), false); } }
    this.poke(); if (!this.rolled) return; const { el } = this, cur = el.querySelector('.cur') || this.current(); if (this.run) { this.run.onfinish = null; for (const a of this.run.all) a.cancel(); this.run = null; }
    this.rolled = false; this.woke = performance.now(); el.classList.remove('rolled', 'rolling'); el.style.removeProperty('--ox'); el.style.removeProperty('--oy'); cur.classList.remove('cur'); el._at = null; this.app.lit(); if (now) return;
    el.classList.add('rolling'); this.run = this.sweep(this.spot(cur), cur, false); const end = () => { el.classList.remove('rolling'); this.run = null; }; this.run ? (this.run.onfinish = end) : end();
  }
  current() { return this.el.querySelector('.tool.on:not([data-t=connectors])') || this.el.querySelector('.cur') || this.el.querySelector('.tool'); }
  spot(t) { return { x: t.offsetLeft, y: t.offsetTop, w: t.offsetWidth, h: t.offsetHeight, W: this.el.offsetWidth, H: this.el.offsetHeight }; }
  // Rolled up, only this tool is left, and the toolbar is moved so that the tool stays where it was.
  seat(cur) {
    const { el } = this, was = el.classList.contains('rolled') && el.querySelector('.cur'), a = was && el.getBoundingClientRect(); el.classList.remove('rolled'); was && was.classList.remove('cur'); const q = this.spot(cur), upright = this.side === 'left' || this.side === 'right';
    el.style.setProperty('--ox', (upright ? 0 : Math.round(q.x + q.w / 2 - q.W / 2)) + 'px'); el.style.setProperty('--oy', (upright ? Math.round(q.y + q.h / 2 - q.H / 2) : 0) + 'px'); cur.classList.add('cur'); el.classList.add('rolled'); this.run = null; el._at = null; this.app.lit();
    if (!was || was === cur || calm.matches) return; const b = el.getBoundingClientRect(); el.animate({ transform: [`translate(${a.x - b.x}px,${a.y - b.y}px)`, 'none'] }, { duration: 340, easing: 'cubic-bezier(.25,1.1,.4,1)' }); cur.querySelector('.ic').animate({ opacity: [0, 1] }, { duration: 200 });
  }
  // Called when the tool changes. If the toolbar is rolled up it stays so and shows the new tool, and a new hint or tray stays for a while.
  sync() { if (this.folded) { this.folded = false; for (const s of [this.app.drawEl, this.app.modeEl]) s.classList.remove('folded'); } this.poke(); if (this.rolled && !this.run) this.seat(this.current()); }
  // The glass closes around one tool, or opens from it, and the others slide in behind it.
  sweep(q, cur, shut) {
    if (calm.matches) return null; const way = (k) => (shut ? k : k.reverse()), duration = shut ? 420 : 300, o = { duration, easing: EASE, fill: 'both' }, all = [], cx = q.x + q.w / 2, cy = q.y + q.h / 2, far = Math.max(q.W, q.H);
    for (const t of this.el.children) { if (t === cur || t.classList.contains('pill')) continue; const dx = cx - t.offsetLeft - t.offsetWidth / 2, dy = cy - t.offsetTop - t.offsetHeight / 2, d = Math.hypot(dx, dy) / far, k = shut ? (1 - d) * 0.35 : d * 0.35; all.push(t.animate({ translate: way(['0 0', `${dx * 0.45}px ${dy * 0.45}px`]), opacity: way([1, 0]) }, { ...o, duration: duration * 0.6, delay: duration * k })); }
    const main = this.el.animate({ clipPath: way(['inset(0px 0px 0px 0px round 42px)', `inset(${q.y + 8}px ${q.W - q.x - q.w + 8}px ${q.H - q.y - q.h + 8}px ${q.x + 8}px round 28px)`]) }, { ...o, easing: shut ? SLOW : EASE, pseudoElement: '::before' });
    all.push(main); const end = {}; main.all = all; main.addEventListener('finish', () => { for (const a of all) a.cancel(); }, end); return main;
  }
  // A strip closes towards the tool, and opens from it.
  fold(s, cur, shut) {
    const over = () => shut && s.classList.add('folded'); if (calm.matches) return over(); const a = s.getBoundingClientRect(), b = cur.getBoundingClientRect(), x = Math.max(20, Math.min(a.width - 20, b.x + b.width / 2 - a.x)) + 14, up = b.y < a.y, way = (k) => (shut ? k : k.reverse()), o = { duration: shut ? 300 : 260, easing: EASE, fill: 'both' };
    const m = s.animate({ clipPath: way(['inset(0px 0px 0px 0px round 42px)', `inset(${up ? 14 : a.height - 26}px ${a.width + 28 - x - 20}px ${up ? a.height - 26 : 14}px ${x - 20}px round 20px)`]), opacity: way([1, 0]) }, { ...o, easing: shut ? SLOW : EASE, pseudoElement: '::before' }), kids = [s.animate({ boxShadow: way(['var(--sh)', '0 6px 24px #0000']) }, { ...o, duration: o.duration * 0.5 }), ...[...s.children].map((k) => k.animate({ opacity: way([1, 0]), translate: way(['0 0', up ? '0 -10px' : '0 10px']) }, { ...o, duration: o.duration * 0.6, delay: shut ? 0 : o.duration * 0.4 }))];
    m.onfinish = () => { if (shut && this.folded) over(); for (const k of [m, ...kids]) k.cancel(); };
  }
  press(e) {
    if (e.button || !e.isPrimary) return; if (this.rolled) return this.unroll(); this.moved = false; const { el, app } = this, x0 = e.clientX, y0 = e.clientY; let zones = null, to = this.side;
    const lift = () => {
      this.moved = true; closePops(); el.setPointerCapture(e.pointerId); el.classList.add('held'); const v = app.boardView, W = v.clientWidth, H = v.clientHeight, L = Math.max(el.offsetWidth, el.offsetHeight), T = Math.min(el.offsetWidth, el.offsetHeight);
      const box = { bottom: [(W - L) / 2, H - T - 14, L, T], top: [(W - L) / 2, 4, L, T], left: [14, (H - L) / 2, T, L], right: [W - T - 14, (H - L) / 2, T, L] };
      zones = h('div', { class: 'docks' }, Object.entries(box).map(([k, [left, top, width, height]]) => h('i', { data: { k }, style: { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' } }))); v.append(zones);
    };
    const go = (m) => {
      if (m.pointerId !== e.pointerId) return; const dx = m.clientX - x0, dy = m.clientY - y0; if (!zones) { if (Math.hypot(dx, dy) < 8) return; lift(); }
      el.style.transform = `translate(${dx}px,${dy}px)`; const u = m.clientX / innerWidth, w = m.clientY / innerHeight; to = Object.entries({ left: u, right: 1 - u, top: w, bottom: 1 - w }).sort((p, q) => p[1] - q[1])[0][0];
      for (const z of zones.children) z.classList.toggle('on', z.dataset.k === to);
    };
    const end = (keep) => { removeEventListener('pointermove', go); removeEventListener('pointerup', up); removeEventListener('pointercancel', stop); removeEventListener('keydown', esc, true); if (!zones) return; zones.remove(); zones = null; el.classList.remove('held'); this.move(keep ? to : this.side); setTimeout(() => { this.moved = false; }, 0); };
    const up = (m) => { if (m.pointerId === e.pointerId) end(true); }, stop = () => end(false), esc = (k) => { if (k.key === 'Escape' && zones) { k.preventDefault(); k.stopPropagation(); end(false); } };
    addEventListener('pointermove', go); addEventListener('pointerup', up); addEventListener('pointercancel', stop); addEventListener('keydown', esc, true);
  }
}
export function edges(app, redraw) { return h('div', { class: 'edges', role: 'group', 'aria-label': 'Toolbar position' }, Object.entries(SIDES).map(([k, l]) => h('button', { type: 'button', class: `edge ${k}${sideOf(app.prefs) === k ? ' on' : ''}`, title: l, 'aria-label': l, 'aria-pressed': String(sideOf(app.prefs) === k), onclick: () => { app.board ? app.dock.move(k) : app.setPrefs({ dock: k }); redraw(); } }))); }
