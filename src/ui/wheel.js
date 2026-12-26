// The tool wheel. Hold Alt over the board and it opens around the mouse, while the board steps back out of focus.
// Six groups sit in the middle. The one the mouse points at unfolds its tools on a band of glass, and colors and sizes on a
// second band beyond it, so a choice is one movement outward. Letting go of Alt takes whatever the mouse is on.
import { h, s, clamp, css, inkOn } from './util.js';
import ICONS from './gen/icons.json';
import { ringLens } from './glass.js';
import { isLight } from './skin.js';

const HUB = 27, CORE = 98, A0 = 104, A1 = 164, B0 = 170, B1 = 206, LOST = 340; // radii in pixels
const STEP = 25, FINE = 10.4, WAIT = 130; // degrees between tools, degrees between colors, and how long Alt is held before it opens
const COLORS = [['auto', 'Automatic'], ['#e6bb5e', 'Yellow'], ['#dc8468', 'Coral'], ['#5d99a0', 'Blue'], ['#93b79e', 'Green']];
const SIZES = ['Thinnest', 'Thin', 'Medium', 'Thick', 'Thickest'], LINE = [1.5, 3, 5, 8, 12], TEXT = [0.75, 1, 1.5, 2.2, 3.2], DOTS = [2.2, 3.6, 5.4, 7.6, 10];
const GROUPS = [
  { n: 'Draw', ic: 'i:scribble', fine: true, tools: [['d_pen', 'i:pen'], ['d_marker', 'i:highlighter'], ['d_pencil', 'i:pencil-simple'], ['d_water', 'i:paint-brush'], ['d_eraser', 'i:eraser']] },
  { n: 'Text', ic: 'i:text-t', fine: true, tools: [['t_text', 'i:text-t'], ['t_note', 'i:note']] },
  { n: 'Shapes', ic: 'i:shapes', fine: true, tools: [['t_rect', 'i:rectangle'], ['t_oval', 'i:circle'], ['w_triangle', 'i:triangle', 'Triangle', 'triangle'], ['w_star', 'i:star', 'Star', 'star']] },
  { n: 'Lines', ic: 'i:flow-arrow', fine: true, back: true, tools: [['t_arrow', 'i:arrow-up-right'], ['t_curve', 'i:arrow-bend-up-right'], ['t_line', 'i:line-segment']] },
  { n: 'Insert', ic: 'i:image', back: true, tools: [['t_media', 'i:image'], ['t_table', 'i:table'], ['link', 'i:link']] },
  { n: 'Select', ic: 'i:cursor', tools: [['select', 'i:cursor'], ['hand', 'i:hand'], ['d_lasso', 'i:lasso']] },
];
const RAD = Math.PI / 180, turnBy = (a, b) => ((((b - a) % 360) + 540) % 360) - 180; // the short way round from a to b
const at = (deg, r) => [Math.sin(deg * RAD) * r, -Math.cos(deg * RAD) * r], P = (deg, r) => at(deg, r).map((n) => n.toFixed(2)).join(' ');
// Groups below and to the left run backwards, so they still read left to right and top to bottom.
const toolAt = (g, k) => (GROUPS[g].back ? -1 : 1) * (k - (GROUPS[g].tools.length - 1) / 2) * STEP;
const fineAt = (g, j) => (GROUPS[g].back ? -1 : 1) * ((j - 4.5) * FINE + (j > 4 ? 2 : -2));
const FINE_SPAN = FINE * 10 + 8;

// A piece of a ring with round corners, from angle a to b, as a path around `o`.
function piece(r0, r1, a, b, c, o = 0) {
  c = Math.max(0, Math.min(c, (r1 - r0) / 2, ((b - a) * RAD * r0) / 2)); const p = (g, r) => { const [x, y] = at(g, r); return `${(x + o).toFixed(2)} ${(y + o).toFixed(2)}`; }, i = c / r0 / RAD, u = c / r1 / RAD, big = b - a > 180 ? 1 : 0;
  return `M${p(a, r0 + c)}L${p(a, r1 - c)}Q${p(a, r1)} ${p(a + u, r1)}A${r1} ${r1} 0 ${big} 1 ${p(b - u, r1)}Q${p(b, r1)} ${p(b, r1 - c)}L${p(b, r0 + c)}Q${p(b, r0)} ${p(b - i, r0)}A${r0} ${r0} 0 ${big} 0 ${p(a + i, r0)}Q${p(a, r0)} ${p(a, r0 + c)}Z`;
}
const arc = (r, a, b) => { if (b - a < 0.3) { a -= 0.15; b += 0.15; } return `M${P(a, r)}A${r} ${r} 0 0 1 ${P(b, r)}`; };
const still = matchMedia('(prefers-reduced-motion:reduce)');
// A value that eases to its target without ever overshooting, and keeps its speed when the target changes on the way.
class Ease {
  constructor(x, w) { this.x = this.t = x; this.w = w; this.v = 0; }
  jump(x) { this.x = this.t = x; this.v = 0; }
  step(dt) { if (still.matches) return this.jump(this.t); const d = this.x - this.t, q = (this.v + this.w * d) * dt, e = Math.exp(-this.w * dt); this.v = (this.v - this.w * q) * e; this.x = this.t + (d + q) * e; if (Math.abs(this.x - this.t) < 0.002 && Math.abs(this.v) < 0.02) this.jump(this.t); }
  get busy() { return this.x !== this.t; }
}

/* ---------- what you see ---------- */
class View {
  constructor(app, c, from, faint) {
    this.app = app; this.faint = faint; this.c = c; this.g = -1; this.k = 0; this.j = null; const E = (x, w) => new Ease(x, w);
    this.e = { p: E(0, 24), turn: E(0, 30), lead: E(0, 40), trail: E(0, 22), span: E(0, 27), fine: E(0, 25), fresh: E(1, 26), tl: E(0, 46), tt: E(0, 24), fl: E(0, 50), ft: E(0, 28), on: E(0, 30), onf: E(0, 34) };
    const haze = [1, 2, 3].map((n) => h('i', { class: 'haze h' + n })), pane = (r0, r) => h('i', { class: 'wpane', style: { width: r * 2 + 'px', height: r * 2 + 'px', left: -r + 'px', top: -r + 'px', '--bend': ringLens(r0, r) } });
    this.panes = [pane(0, CORE), pane(A0, A1), pane(B0, B1)];
    this.light = s('radialGradient', { id: 'wlight', gradientUnits: 'userSpaceOnUse', r: 58 }, s('stop', { 'stop-color': 'var(--glow)' }), s('stop', { offset: 1, 'stop-color': 'var(--glow)', 'stop-opacity': 0 }));
    const g = (cls) => s('g', { class: cls }), pic = (ic) => s('g', { class: 'wic' }, s('path', { d: ICONS[ic.slice(2)], transform: 'translate(-12 -12) scale(.09375)' }));
    this.beam = s('path', { class: 'wlit' }); this.pill = s('path', { class: 'wpill', 'stroke-width': 48 }); this.fpill = s('path', { class: 'wpill', 'stroke-width': 30 });
    this.rims = this.panes.map(() => s('path', { class: 'wrim' })); this.groups = GROUPS.map((q) => ({ el: pic(q.ic), z: E(1, 30) })); this.tools = GROUPS.map((q) => q.tools.map((t) => ({ el: pic(t[1]), z: E(1, 34) }))); this.fines = [...COLORS, ...SIZES].map((_, j) => ({ el: s('circle', { class: j < 5 ? 'wcol' : 'wsize', ...(j < 5 && { fill: css(COLORS[j][0]) }) }), z: E(1, 36) }));
    this.hubC = s('circle', { r: 24 }); this.hubI = s('path', { transform: 'translate(-12 -12) scale(.09375)' }); this.hub = s('g', { class: 'whub' }, this.hubC, this.hubI);
    this.toolG = g(''); this.name = h('div', { class: 'wname', role: 'status' });
    this.svg = s('svg', { class: 'wdraw', width: 440, height: 440, viewBox: '-220 -220 440 440', 'aria-hidden': 'true' }, s('defs', {}, this.light), this.beam, this.pill, this.fpill, this.rims, this.groups.map((q) => q.el), this.toolG, this.fines.map((q) => q.el), this.hub);
    this.el = h('div', { class: 'wheel' + (isLight(app.bg) ? ' bright' : '') + (faint ? ' warm' : ''), style: { '--x': c.x + 'px', '--y': c.y + 'px', '--fx': from.x + 'px', '--fy': from.y + 'px' } }, haze, h('div', { class: 'wmid' + (c.up ? ' up' : '') }, this.panes, this.svg, this.name));
    document.body.append(this.el); this.el.getBoundingClientRect(); this.el.classList.add('in'); this.e.p.t = 1;
  }
  // g: group, k: tool in it, j: color (0 to 4) or size (5 to 9). `on` is false while the mouse is on nothing.
  show({ g, k, j, on }, info) {
    const e = this.e, G = GROUPS[g], first = this.g < 0;
    if (g !== this.g) {
      const to = first ? g * 60 : e.turn.t + turnBy(e.turn.t, g * 60); if (first) for (const q of [e.turn, e.lead, e.trail]) q.jump(to); e.turn.t = to; const ahead = to > e.lead.x; [e.lead.t, e.trail.t] = [to, to]; this.ahead = ahead;
      this.g = g; this.toolG.replaceChildren(...this.tools[g].map((q) => q.el)); e.fresh.jump(first ? 1 : 0); e.fresh.t = 1; e.span.t = G.tools.length * STEP + 4; e.fine.t = G.fine ? FINE_SPAN : 0; if (!first) e.span.x = Math.min(e.span.x, e.span.t * 0.62); e.tl.jump(toolAt(g, k)); e.tt.jump(e.tl.t); this.j = null;
    }
    this.k = k; e.tl.t = e.tt.t = toolAt(g, k); if (j != null) { const f = fineAt(g, j); if (this.j == null) { e.fl.jump(f); e.ft.jump(f); } e.fl.t = e.ft.t = f; } this.j = j; this.on = on; e.on.t = on ? 1 : 0.4; e.onf.t = on && j != null ? 1 : 0;
    this.groups.forEach((q, n) => { q.z.t = n === g ? 1.12 : 1; }); this.tools[g].forEach((q, n) => { q.z.t = n === k && on ? 1.12 : 1; });
    this.fines.forEach((q, n) => { const lit = n < 5 ? info.color === COLORS[n][0] : info.size === n - 5; q.z.t = (n === j ? 1.28 : 1) * (lit && n < 5 ? 1.28 : 1); q.el.classList.toggle('on', lit); q.el.classList.toggle('off', n < 5 && info.plain); });
    this.hubC.style.fill = css(info.hue); this.hubI.style.fill = info.hue === 'auto' ? 'rgb(var(--tc))' : inkOn(info.hue); this.hubI.setAttribute('d', ICONS[info.ic.slice(2)]);
    const key = info.name.join(); if (key !== this.said) { this.said = key; this.name.replaceChildren(h('span', {}, info.name[0]), ...(info.name[1] ? [h('kbd', {}, info.name[1])] : [])); }
    this.go();
  }
  mouse(x, y) { this.light.setAttribute('cx', x); this.light.setAttribute('cy', y); }
  go() { if (!this.raf) { this.last = performance.now(); this.raf = requestAnimationFrame((t) => this.frame(t)); } }
  frame(t) {
    this.raf = 0; const dt = Math.min(0.032, Math.max(0.001, (t - this.last) / 1000)); this.last = t; const e = this.e, all = [...Object.values(e), ...this.groups.map((q) => q.z), ...this.tools[this.g].map((q) => q.z), ...this.fines.map((q) => q.z)]; for (const q of all) q.step(dt);
    if (this.gone && e.p.x < 0.03) return this.el.remove(); this.draw(); if (all.some((q) => q.busy)) this.raf = requestAnimationFrame((n) => this.frame(n));
  }
  draw() {
    const e = this.e, g = this.g, p = e.p.x, grow = this.gone ? 0.9 + 0.1 * p : 0.6 + 0.4 * p, see = clamp(p * (this.gone ? 1 : 1.5), 0, 1) * (this.faint || 1), open = this.gone ? 1 : clamp((p - 0.25) / 0.75, 0, 1), R = (r) => r * grow, T = e.turn.x;
    const put = (q, a, r, o, z = q.z.x) => { const [x, y] = at(a, r); q.el.setAttribute('transform', `translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${(z * (0.7 + 0.3 * o)).toFixed(3)})`); q.el.style.opacity = o.toFixed(3); };
    const s1 = (e.span.x * open) / 2, s2 = (e.fine.x * clamp(open * 1.15 - 0.15, 0, 1)) / 2, shape = [`circle(${R(CORE).toFixed(2)}px)`, s1 > 1 && [R(A0), R(A1), T - s1, T + s1, 18], s2 > 1 && [R(B0), R(B1), T - s2, T + s2, 15]];
    this.panes.forEach((el, n) => { const q = shape[n]; el.style.visibility = q ? '' : 'hidden'; if (!q) return this.rims[n].setAttribute('d', ''); el.style.opacity = see.toFixed(3); el.style.clipPath = n ? `path("${piece(...q, el.offsetWidth / 2 || [CORE, A1, B1][n])}")` : q; this.rims[n].setAttribute('d', n ? piece(q[0] + 0.7, q[1] - 0.7, q[2] + 0.3, q[3] - 0.3, q[4]) : `M0 ${-R(CORE) + 0.7}a${R(CORE) - 0.7} ${R(CORE) - 0.7} 0 1 1 -.01 0Z`); });
    const lo = Math.min(e.lead.x, e.trail.x), hi = Math.max(e.lead.x, e.trail.x); this.beam.setAttribute('d', piece(R(37), R(CORE - 6), lo - 28, hi + 28, 9)); this.beam.style.opacity = see;
    const m = R((A0 + A1) / 2), f = R((B0 + B1) / 2), shown = (off, half, soft) => clamp((half - Math.abs(off) + soft) / (soft * 1.6), 0, 1) * see;
    this.pill.setAttribute('d', arc(m, T + Math.min(e.tl.x, e.tt.x), T + Math.max(e.tl.x, e.tt.x))); this.pill.style.opacity = shown(e.tl.x, s1, 12) * e.fresh.x * e.on.x; this.fpill.setAttribute('d', arc(f, T + Math.min(e.fl.x, e.ft.x), T + Math.max(e.fl.x, e.ft.x))); this.fpill.style.opacity = e.onf.x * see;
    this.groups.forEach((q, n) => put(q, n * 60, R(66), see)); this.tools[g].forEach((q, n) => put(q, T + toolAt(g, n), m, shown(toolAt(g, n), s1, 11) * e.fresh.x));
    this.fines.forEach((q, n) => { put(q, T + fineAt(g, n), f, s2 > 1 ? shown(fineAt(g, n), s2, 6) : 0, 1); q.el.setAttribute('r', ((n < 5 ? 7.5 : DOTS[n - 5]) * q.z.x).toFixed(2)); });
    this.hub.setAttribute('transform', `scale(${(0.6 + 0.4 * see).toFixed(3)})`); this.hub.style.opacity = see; this.rims.forEach((q) => { q.style.opacity = see; });
  }
  close() { this.gone = true; this.el.classList.remove('in'); this.el.classList.add('out'); this.e.p.w = 34; this.e.p.t = 0; this.go(); setTimeout(() => this.el.remove(), 260); }
}

/* ---------- what it does ---------- */
export class Wheel {
  constructor(app) {
    this.app = app; this.at = null; this.view = null; this.last = GROUPS.map(() => 0); this.home = 0; this.pause = 130; const on = (t, f) => document.addEventListener(t, f, { capture: true, passive: false }), stop = (e) => { e.preventDefault(); e.stopPropagation(); };
    on('pointermove', (e) => { this.at = { x: e.clientX, y: e.clientY, over: e.target }; if (this.view) { e.stopPropagation(); this.move(); } });
    on('pointerdown', (e) => { clearTimeout(this.timer); if (!this.view) return; stop(e); this.at = { x: e.clientX, y: e.clientY }; if (this.pick?.on && !e.button) { this.eat = true; return this.take(); } this.close(); if (!e.button) this.pass(e); });
    for (const t of ['pointerup', 'mousedown', 'mouseup', 'click', 'contextmenu', 'dblclick', 'wheel']) on(t, (e) => { if (!this.view && !this.eat) return; stop(e); if (t === 'click' || t === 'pointerup') setTimeout(() => { this.eat = false; }, 0); });
    on('keydown', (e) => { if (e.key === 'Alt') { if (this.view) stop(e); return; } clearTimeout(this.timer); if (this.view) { this.close(); if (e.key === 'Escape') stop(e); } });
    on('keyup', (e) => { if (e.key !== 'Alt') return; clearTimeout(this.timer); if (this.view) { stop(e); this.app.altDown = false; this.pick?.on ? this.take() : this.close(); } });
    window.addEventListener('blur', () => { clearTimeout(this.timer); this.close(); });
    requestIdleCallback(() => [[0, CORE], [A0, A1], [B0, B1]].forEach((r) => ringLens(...r))); // made ahead, so the first time opens as fast as the rest
  }
  // The graphics card needs a moment to prepare this much glass the first time, and each step of the blur
  // needs its own preparation. So the wheel opens and closes once by itself, too faint to see, while nothing is happening.
  warm() {
    const b = this.app.board; if (this.warmed || !b || this.view || b.drag || document.hidden) return; this.warmed = true;
    const c = { x: innerWidth / 2, y: innerHeight / 2 }, v = new View(this.app, c, c, 0.008); v.el.setAttribute('aria-hidden', 'true'); v.name.removeAttribute('role');
    const say = { color: 'auto', size: 1, hue: 'auto', ic: GROUPS[0].tools[0][1], name: ['Tools'] };
    v.show({ g: 0, k: 0, j: 0, on: true }, say); setTimeout(() => v.show({ g: 1, k: 0, j: 6, on: true }, say), 220); setTimeout(() => v.close(), 420);
  }
  // Called when Alt goes down. A short tap still opens the menu.
  wait() {
    clearTimeout(this.timer); const b = this.app.board; if (!b || b.drag || this.app.doc.readOnly || !this.at || !b.el.contains(this.at.over)) return;
    this.timer = setTimeout(() => { if (this.app.board === b && !b.drag && !document.querySelector('dialog[open],.ql,.pop')) { this.app.altDown = false; this.open(); } }, WAIT);
  }
  open() {
    const { x, y } = this.at, m = B1 + 10, up = y + m + 44 > innerHeight, fit = (v, a, n) => clamp(v, a, Math.max(a, n)); this.c = { x: fit(x, m, innerWidth - m), y: up ? fit(y, m + 44, innerHeight - m) : fit(y, m, innerHeight - m - 44), up };
    this.from = { x, y }; this.view = new View(this.app, this.c, this.from); this.view.mouse(x - this.c.x, y - this.c.y); const now = this.now(); this.prev = null; this.set({ g: now?.[0] ?? this.home, k: now?.[1] ?? this.last[this.home], j: null, on: false });
  }
  close() { clearTimeout(this.soon); this.view?.close(); this.view = this.pick = null; }
  // The tool in use, as a group and a place in it.
  now() { const m = this.app.board.mode, id = !m ? null : m.ink ? 'd_' + this.app.prefs.ink.tool : m.name === 'hand' ? 'hand' : m.name === 'place' ? { note: 't_note', text: 't_text', table: 't_table', line: m.o.end ? (m.o.route === 'curve' ? 't_curve' : 't_arrow') : 't_line', shape: { rect: 't_rect', ellipse: 't_oval', triangle: 'w_triangle', star: 'w_star' }[m.o.shape] }[m.kind] : null; for (const [g, G] of GROUPS.entries()) { const k = G.tools.findIndex((t) => t[0] === id); if (k >= 0) return [g, k]; } return null; }
  tool(g) { if (g === 0) { const k = GROUPS[0].tools.findIndex((t) => t[0] === 'd_' + this.app.prefs.ink.tool); if (k >= 0) return k; } return this.last[g]; }
  move() {
    const X = this.at.x - this.c.x, Y = this.at.y - this.c.y; this.view.mouse(X, Y); if (this.from) { if (Math.hypot(this.at.x - this.from.x, this.at.y - this.from.y) < 6) return; this.from = null; }
    const r = Math.hypot(X, Y), a = Math.atan2(X, -Y) / RAD, was = this.prev || { r, a }; this.prev = { r, a }; clearTimeout(this.soon); const p = this.pick, G = GROUPS[p.g], off = turnBy(p.g * 60, a), near = Math.round((((a % 360) + 360) % 360) / 60) % 6, enter = (g) => this.set({ g, k: this.tool(g), j: null, on: true });
    if (r > LOST || r < HUB) return this.set({ ...p, j: null, on: false });
    const outward = r - was.r > Math.abs(turnBy(was.a, a)) * RAD * r * 0.3, rest = (f) => { this.soon = setTimeout(() => this.view && f(), this.pause); };
    if (r < A0 - 3) {
      if (near === p.g) return this.set({ g: near, k: p.on && p.j == null ? p.k : this.tool(near), j: null, on: true });
      // On the way out to a tool the mouse may cross the corner of the next group. Only a rest there opens that one.
      if (p.on && r > 52 && outward) return rest(() => enter(near));
      return enter(near);
    }
    const half = (r > B0 - 3 && G.fine ? FINE_SPAN : G.tools.length * STEP) / 2; if (Math.abs(off) > half + 9) return enter(near);
    const best = (n, f) => { let b = 0; for (let i = 1; i < n; i++) if (Math.abs(f(i) - off) < Math.abs(f(b) - off)) b = i; return b; };
    if (r > B0 - 3 && G.fine) return this.set({ g: p.g, k: p.k, j: best(10, (i) => fineAt(p.g, i)), on: true });
    // The same on the way from a tool to a color: the outer half of the band keeps the tool while the mouse heads out.
    const k = best(G.tools.length, (i) => toolAt(p.g, i)), to = () => this.set({ g: p.g, k, j: null, on: true }); if (G.fine && p.on && k !== p.k && r > (A0 + A1) / 2 && outward) return rest(to); to();
  }
  set(q) {
    const p = this.pick; if (p && p.g === q.g && p.k === q.k && p.j === q.j && p.on === q.on) return; this.pick = q; const ink = this.app.prefs.ink, draw = q.g === 0, [id, ic, own] = GROUPS[q.g].tools[q.k], c = this.app.cmd[id], label = own || c.l.replace(/…$/, ''), T = id.slice(2), now = this.now(), col = q.j != null && q.j < 5;
    const color = draw ? ink.color : null, size = draw ? ink.sizes[T] ?? 1 : null;
    this.view.show(q, { color, size, plain: id === 'd_eraser', hue: col && id !== 'd_eraser' ? COLORS[q.j][0] : draw ? ink.color : 'auto', ic: q.on ? ic : now ? GROUPS[now[0]].tools[now[1]][1] : 'i:cursor', name: !q.on ? ['Point at a tool, then let go of Alt'] : q.j != null ? [`${label}, ${(col ? COLORS[q.j][1] : SIZES[q.j - 5]).toLowerCase()}`] : [label, c?.k] });
  }
  take() {
    const { g, k, j } = this.pick, b = this.app.board, [id, , , shape] = GROUPS[g].tools[k], color = j != null && j < 5 ? COLORS[j][0] : null, size = j > 4 ? j - 5 : null, start = b.toWorldPt({ clientX: this.c.x, clientY: this.c.y }); this.close(); this.last[g] = k; this.home = g;
    if (shape) this.app.arm('shape', { shape }); else this.app.run(id); const m = b.mode;
    if (g === 0) { const I = this.app.prefs.ink; if (m?.ink && j != null) m.set({ ...(color && id !== 'd_eraser' && { color }), ...(size != null && { sizes: { ...I.sizes, [id.slice(2)]: size } }) }); }
    else if (g === 4) { if (id !== 't_table') this.app.dropAt = start; }
    else if (j != null && m?.name === 'place') {
      if (m.kind === 'line') m.o = { ...m.o, ...(color && { stroke: color }), ...(size != null && { sw: LINE[size] }) };
      else if (m.kind === 'shape') m.look = () => ({ ...(color && color !== 'auto' && { fill: color }), ...(size != null && { sw: LINE[size] }) });
      else m.look = (i) => ({ ...(color && color !== 'auto' && { [m.kind === 'note' ? 'fill' : 'color']: color }), ...(size != null && { size: i.size * TEXT[size] }) });
    }
  }
  // Pressing before pointing at anything goes through to the board, so Alt and drag still makes a copy.
  pass(e) { const o = { bubbles: true, cancelable: true, composed: true, pointerId: e.pointerId, pointerType: e.pointerType, isPrimary: true, button: 0, buttons: 1, altKey: true, clientX: e.clientX, clientY: e.clientY }, under = document.elementFromPoint(e.clientX, e.clientY); if (this.app.board.el.contains(under)) under.dispatchEvent(new PointerEvent('pointerdown', o)); }
}
