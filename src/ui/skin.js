// Board backgrounds, theme presets and the marker texture.
// A background is { c: 'mat' | '#rrggbb', p: pattern, t?: texture } and is stored on the board
// as one item with a fixed id, so undo, sharing, copies and files all carry it.
import { h, btn, lum } from './util.js';
import { seg, slider, swatches } from './ui.js';
import { edges } from './dock.js';

export const BG_ID = 'board-background';
export const PATTERNS = { mat: 'Cutting mat', dots: 'Dots', squares: 'Squares', lines: 'Lines', plain: 'Plain' };
export const TEXTURES = { none: 'Smooth', wood: 'Wood grain', paper: 'Paper fibers' };
export const BACKGROUNDS = [
  ['Night blue with dots', { c: '#0e1f29', p: 'dots' }], ['Night blue, plain', { c: '#0e1f29', p: 'plain' }], '-',
  ['Graphite grid', { c: '#1b1d1e', p: 'squares' }], ['Graphite, plain', { c: '#1b1d1e', p: 'plain' }], '-',
  ['Grey cutting mat', { c: 'mat', p: 'mat' }], ['Grey, plain', { c: 'mat', p: 'plain' }], '-',
  ['White with dots', { c: '#ffffff', p: 'dots' }], ['White, plain', { c: '#ffffff', p: 'plain' }], ['Black with dots', { c: '#0e0e0e', p: 'dots' }], ['Black, plain', { c: '#0e0e0e', p: 'plain' }], '-',
  ['Squared paper', { c: '#f7f5ef', p: 'squares' }], ['Lined paper', { c: '#f7f5ef', p: 'lines' }], ['Kraft paper', { c: '#c4a680', p: 'plain', t: 'paper' }], ['Blueprint plan', { c: '#27486b', p: 'squares' }], ['Wooden board', { c: '#6a4a35', p: 'plain', t: 'wood' }],
];
const at = (n) => BACKGROUNDS.find((b) => b[0] === n)[1];
// tint: color of the glass in dark windows, wash: a hint of color in the window frame, or frame: its exact color,
// accent: color of whatever is switched on, and the ink on it.
export const LOOKS = {
  night: { n: 'Night blue', bg: at('Night blue with dots'), tint: '13 33 44', frame: '#0e1f29', accent: ['#c4e6f3', '#0b202b'] },
  graphite: { n: 'Graphite', bg: at('Graphite grid'), wash: '#1b1d1e' },
  mat: { n: 'Cutting mat', bg: at('Grey cutting mat'), tint: '43 43 42' },
  white: { n: 'Whiteboard', bg: at('White with dots') },
  black: { n: 'Blackboard', bg: at('Black with dots'), tint: '24 24 24' },
  plan: { n: 'Blueprint', bg: at('Blueprint plan'), tint: '22 42 64', wash: '#27689f' },
  kraft: { n: 'Kraft paper', bg: at('Kraft paper'), tint: '54 43 32', wash: '#b98a4e' },
  wood: { n: 'Wooden board', bg: at('Wooden board'), tint: '48 33 24', wash: '#8a5a3c' },
};
export const STYLES = { lens: 'Clear lens', smoked: 'Smoked' };
export const isLens = (prefs) => prefs.style !== 'smoked';
export const lookOf = (prefs) => LOOKS[prefs.look] || LOOKS.night;
export const same = (a, b) => a.c === b.c && a.p === b.p && (a.t || 'none') === (b.t || 'none');
export const isLight = (bg) => bg.c !== 'mat' && lum(bg.c) > 0.3;
export const findBg = (items) => items.find((i) => i.type === 'bg');
export const noteFill = (bg) => (isLight(bg) ? '#f3e2ab' : ['#1b1d1e', '#0e1f29'].includes(bg.c) ? '#e6bb5e' : bg.c === 'mat' || lum(bg.c) < 0.03 ? '#2a2a29' : '#232a31');
export const shapeStyle = (bg) => ({ fill: isLight(bg) ? '#fbfaf6' : '#2a2a29', stroke: 'auto', sw: 3 });

/* ---------- textures: one seamless tile each, drawn once ---------- */
const TW = 768, TH = 384, tiles = {};
function rng(n) { return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; }; }
function make(kind) {
  const c = h('canvas', { width: TW, height: TH }), g = c.getContext('2d'), R = rng(7);
  // Everything is drawn at its wrapped positions too, so the tile has no seams.
  const wrap = (f) => { for (const x of [-TW, 0, TW]) for (const y of [-TH, 0, TH]) { g.save(); g.translate(x, y); f(); g.restore(); } };
  if (kind === 'wood') {
    const bend = (x, y) => 7 * Math.sin((x / TW) * 2 * Math.PI + (y / TH) * 2 * Math.PI) + 3 * Math.sin((x / TW) * 4 * Math.PI + 1.3);
    for (let y = 0; y < TH; y += 2 + R() * 5) {
      const dark = R() < 0.62, a = 0.04 + R() * 0.15, lw = 0.6 + R() * 2.6;
      wrap(() => { g.strokeStyle = dark ? `rgba(25,12,4,${a})` : `rgba(255,226,190,${a * 0.6})`; g.lineWidth = lw; g.beginPath(); for (let x = 0; x <= TW; x += 16) g.lineTo(x, y + bend(x, y)); g.stroke(); });
    }
    for (let k = 0; k < 420; k++) { const x = R() * TW, y = R() * TH, l = 8 + R() * 34, a = 0.08 + R() * 0.16; wrap(() => { g.strokeStyle = `rgba(20,9,3,${a})`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y + bend(x, y)); g.lineTo(x + l, y + bend(x + l, y)); g.stroke(); }); }
    g.fillStyle = 'rgba(12,5,1,.5)'; g.fillRect(0, 0, TW, 1.6); g.fillStyle = 'rgba(255,226,190,.13)'; g.fillRect(0, 1.6, TW, 1.4); // joint between two planks
  } else {
    for (let k = 0; k < 1500; k++) { const x = R() * TW, y = R() * TH, t = R() * 6.3, l = 3 + R() * 13, dark = R() < 0.6, a = 0.05 + R() * 0.13, q = (R() - 0.5) * 6; wrap(() => { g.strokeStyle = dark ? `rgba(70,42,14,${a})` : `rgba(255,248,232,${a})`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + (Math.cos(t) * l) / 2 + q, y + (Math.sin(t) * l) / 2, x + Math.cos(t) * l, y + Math.sin(t) * l); g.stroke(); }); }
  }
  return c;
}
const tile = (k) => (tiles[k] ||= make(k)), urls = {};
const tileUrl = (k) => (urls[k] ||= tile(k).toDataURL());
// Made while nothing else is going on, so that Settings and new boards open at once.
export const warm = () => ['wood', 'paper'].forEach((k) => requestIdleCallback(() => tileUrl(k)));

// Give any element the look of a board surface. `k` is its scale, for textures.
export function paintSurface(el, bg, { k, texture } = {}) {
  el.classList.toggle('lightmat', isLight(bg));
  bg.c === 'mat' ? el.style.removeProperty('--mat') : el.style.setProperty('--mat', bg.c);
  if (!texture) return el;
  const t = bg.t && bg.t !== 'none';
  if (t) { el.style.background = `url(${tileUrl(bg.t)}) 0 0/${TW * k}px ${TH * k}px,var(--mat)`; } else el.style.background = bg.p === 'plain' ? 'var(--mat)' : '';
  return el;
}

// One row of dots is drawn once and stamped for every row: a large window has over ten thousand of them.
let strip;
function dotRow(q, r, w, ink, cols, rows) {
  strip ||= h('canvas'); strip.width = Math.ceil(w * r); strip.height = Math.ceil(2 * r); const c = strip.getContext('2d');
  c.scale(r, r); c.fillStyle = ink; cols((u) => c.fillRect(u - 1, 0, 2, 2)); q.imageSmoothingEnabled = false; rows((v) => q.drawImage(strip, 0, Math.round((v - 1) * r) / r, strip.width / r, strip.height / r));
}
const E = 18; // width of the printed scale
// The board surface itself, on one canvas: layered CSS gradients made panning several times slower.
export function drawSurface(c, { w, h: H }, view, g, GRID, bg, on) {
  const r = devicePixelRatio || 1, { x, y, z } = view; if (!w || !H) return;
  if (c.width !== Math.round(w * r) || c.height !== Math.round(H * r)) { c.width = Math.round(w * r); c.height = Math.round(H * r); }
  const q = c.getContext('2d'), light = isLight(bg), X = Math.round(x), Y = Math.round(y), ink = light ? '#232322' : '#fbfaf6', boost = light ? 1.15 : 1;
  q.setTransform(r, 0, 0, r, 0, 0); q.globalAlpha = 1; q.clearRect(0, 0, w, H);
  if (bg.t && bg.t !== 'none') {
    const p = q.createPattern(tile(bg.t), 'repeat'), s = Math.max(z, 0.35); // far out, stop shrinking before it turns to noise
    p.setTransform(new DOMMatrix([s, 0, 0, s, x, y])); q.fillStyle = p; q.fillRect(0, 0, w, H);
  }
  if (!on || bg.p === 'plain') return;
  q.fillStyle = q.strokeStyle = ink; q.lineWidth = 1;
  const cols = (step, f) => { for (let k = Math.ceil(-X / step); X + k * step < w; k++) f(Math.round(X + k * step)); }, rows = (step, f) => { for (let k = Math.ceil(-Y / step); Y + k * step < H; k++) f(Math.round(Y + k * step)); };
  const lines = (step, a) => { q.globalAlpha = a * boost; cols(step, (v) => q.fillRect(v, 0, 1, H)); rows(step, (v) => q.fillRect(0, v, w, 1)); };
  if (bg.p === 'dots') { q.globalAlpha = 0.3; dotRow(q, r, w, ink, (f) => cols(g, f), (f) => rows(g, f)); return; }
  if (bg.p === 'lines') { q.globalAlpha = 0.17 * boost; rows(g * 1.5, (v) => q.fillRect(0, v, w, 1)); return; }
  if (bg.p === 'squares') { const q1 = !light && bg.c !== 'mat' && lum(bg.c) < 0.03 ? 0.5 : 1; lines(g, 0.1 * q1); lines(g * 5, 0.13 * q1); return; }
  // Cutting mat: grid, 45 and 60 degree lines, and a scale along two edges with one number per heavy line.
  lines(g, 0.07); lines(g * 5, 0.13); q.globalAlpha = 0.11; q.beginPath();
  for (const [m, gap] of [[-1, g * 50], [Math.sqrt(3), g * 50]]) { // slope, and distance between repeats along x
    const at0 = X - Y / m, far = H / m, lo = Math.min(0, far), hi = Math.max(0, far);
    for (let k = Math.ceil((-hi - at0) / gap); at0 + k * gap < w - lo; k++) { q.moveTo(at0 + k * gap, 0); q.lineTo(at0 + k * gap + far, H); }
  }
  q.stroke();
  const per = Math.round(g / z / GRID); q.font = '10px "Segoe UI",sans-serif'; q.textBaseline = 'top';
  q.globalAlpha = 0.5; q.beginPath(); q.moveTo(E, E + 0.5); q.lineTo(w, E + 0.5); q.moveTo(E + 0.5, E); q.lineTo(E + 0.5, H);
  const marks = (o, len, put) => { for (let k = Math.ceil((E - o) / g); o + k * g < len; k++) put(Math.round(o + k * g) + 0.5, k); };
  marks(X, w, (p, k) => { q.moveTo(p, E); q.lineTo(p, E - (k % 5 ? 4 : 9)); }); marks(Y, H, (p, k) => { q.moveTo(E, p); q.lineTo(E - (k % 5 ? 4 : 9), p); });
  q.stroke(); q.globalAlpha = 0.8;
  marks(X, w, (p, k) => { if (k % 5 === 0) q.fillText(Math.abs(k / 5) * per, p + 3, 3); }); marks(Y, H, (p, k) => { if (k % 5 === 0) q.fillText(Math.abs(k / 5) * per, 2, p + 3); });
}

// Window colors for a theme preset, and how clear the glass is.
export function applyLook(prefs) {
  const L = lookOf(prefs), el = document.documentElement, k = Math.max(0, Math.min(100, prefs.glass ?? 55));
  for (const [p, v] of Object.entries({ '--lt': L.tint, '--wash': L.wash, '--lf': L.frame, '--lk': L.accent?.[0], '--lki': L.accent?.[1], '--k': String(k / 100) })) v ? el.style.setProperty(p, v) : el.style.removeProperty(p);
  el.classList.toggle('solidglass', k === 0); el.classList.toggle('smoked', !isLens(prefs));
}
// Each theme as a tiny board with its dock.
export const lookTiles = (app, redraw) => h('div', { class: 'looks' }, Object.entries(LOOKS).map(([k, L]) => { const on = L === lookOf(app.prefs), tile = h('i', { style: { '--dockc': isLight(L.bg) ? '#0000003d' : '#ffffff57' } }); paintSurface(tile, L.bg, { k: 0.3, texture: true }); if (!L.bg.t) tile.style.background = L.bg.c === 'mat' ? '#5c5c59' : L.bg.c; return h('button', { type: 'button', class: 'lookb' + (on ? ' on' : ''), 'aria-pressed': String(on), onclick: () => { app.setLook(k); redraw(); } }, tile, L.n); }));
export function lookPanel(app) {
  const box = h('div', { class: 'panel look' });
  const draw = () => {
    const p = app.prefs;
    box.replaceChildren(h('h4', {}, 'Theme'), lookTiles(app, draw),
      h('h4', {}, 'Glass'), seg(Object.entries(STYLES).map(([v, l]) => ({ v, l })), isLens(p) ? 'lens' : 'smoked', (v) => { app.setPrefs({ style: v }); draw(); }),
      slider('Clarity', p.glass ?? 55, { step: 5, unit: '%', on: (v) => app.setPrefs({ glass: v }) }), h('div', { class: 'lims' }, h('span', {}, 'Solid'), h('span', {}, 'Clear')),
      h('h4', {}, 'Windows and menus'), seg([{ v: 'dark', l: 'Dark' }, { v: 'light', l: 'Light' }, { v: 'system', l: 'System', t: 'Same as Windows' }], p.theme, (v) => { app.setMode(v); draw(); }), h('h4', {}, 'Toolbar'), edges(app, draw));
  };
  draw(); return box;
}

export function backgroundPanel(app) {
  const box = h('div', { class: 'panel' });
  const draw = () => {
    const bg = app.bg, put = (p) => { app.setBg({ ...app.bg, ...p }); draw(); }, opts = (o) => Object.entries(o).map(([v, l]) => ({ v, l }));
    box.replaceChildren(h('h4', {}, 'Color'), swatches(bg.c === 'mat' ? '' : bg.c, (c, live) => { app.setBg({ ...app.bg, c }, live); if (!live) draw(); }, { auto: false }),
      h('h4', {}, 'Pattern'), h('div', { class: 'picks' }, opts(PATTERNS).map((o) => btn({ label: o.l, cls: 'line', on: bg.p === o.v, onclick: () => put({ p: o.v }) }))),
      h('h4', {}, 'Surface'), h('div', { class: 'picks' }, opts(TEXTURES).map((o) => btn({ label: o.l, cls: 'line', on: (bg.t || 'none') === o.v, onclick: () => put({ t: o.v }) }))));
  };
  draw(); return box;
}
