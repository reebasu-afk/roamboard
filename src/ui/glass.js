// Glass that behaves like a thick, rounded pane: it bends what is behind it near its edge, softens what is just
// outside it, and has no outline. Only when the mouse comes close does the nearest part of the rim catch some light.
import { h } from './util.js';

const HALO = 14, REACH = 26, NS = 'http://www.w3.org/2000/svg'; // both in pixels: width of the soft area outside, and how far away the rim notices the mouse
const live = new Map(); // element -> { filter, key }
const still = matchMedia('(prefers-reduced-motion:reduce)');
const smooth = (t) => t * t * (3 - 2 * t);
let defs, seq = 0;

const draw = (img) => { const c = h('canvas', { width: img.width, height: img.height }); c.getContext('2d').putImageData(img, 0, 0); return c.toDataURL(); };
// Two pictures for one size of pane: how far each point is bent (red across, green down), and how the pane fades outside its edge.
function maps(w, h0, r) {
  const W = w + HALO * 2, H = h0 + HALO * 2, k = W * H > 60000 ? 2 : 1, cw = Math.ceil(W / k), ch = Math.ceil(H / k), kx = W / cw, ky = H / ch;
  const bend = new ImageData(cw, ch), fade = new ImageData(cw, ch), B = bend.data, F = fade.data, edge = Math.min(26, Math.min(w, h0) * 0.42), hx = w / 2 - r, hy = h0 / 2 - r;
  // All four quarters are mirror images, so one is worked out and written four times.
  for (let j = 0; j * 2 < ch; j++) for (let i = 0; i * 2 < cw; i++) {
    const ax = W / 2 - (i + 0.5) * kx - hx, ay = H / 2 - (j + 0.5) * ky - hy, ox = Math.max(ax, 0), oy = Math.max(ay, 0), len = Math.hypot(ox, oy);
    const d = len + Math.min(Math.max(ax, ay), 0) - r; // distance to the edge, negative inside
    let nx = 0, ny = 0; if (len > 0) { nx = ox / len; ny = oy / len; } else if (ax > ay) nx = 1; else ny = 1; // towards the edge
    const t = d <= 0 ? Math.max(0, 1 + d / edge) : 0, m = t * t * Math.min(1, -d / 1.5) * 127; // strongest close to the edge, and nothing right on it, so no line shows there
    const f = d <= 0 ? 255 : 255 * smooth(Math.max(0, 1 - d / HALO)) * 0.5, I = cw - 1 - i, J = ch - 1 - j;
    for (let q = 0; q < 4; q++) { const n = ((q & 2 ? J : j) * cw + (q & 1 ? I : i)) * 4; B[n] = 127.5 + (q & 1 ? -nx : nx) * m; B[n + 1] = 127.5 + (q & 2 ? -ny : ny) * m; B[n + 2] = 128; B[n + 3] = 255; F[n + 3] = f; }
  }
  return { W, H, bend: draw(bend), fade: draw(fade), scale: edge * 1.5 };
}
// The same bend for a ring, or a disc when r0 is 0. It is the same all the way round, so any piece of the ring can be cut from it.
const rings = new Map();
export function ringLens(r0, r1) {
  const key = r0 + ' ' + r1; let id = rings.get(key); if (id) return id; const W = r1 * 2, k = 2, n = Math.ceil(W / k), img = new ImageData(n, n), edge = Math.min(26, (r1 - r0) * 0.42);
  for (let j = 0, q = 0; j < n; j++) for (let i = 0; i < n; i++, q += 4) {
    const x = (i + 0.5) * k - r1, y = (j + 0.5) * k - r1, r = Math.hypot(x, y) || 1, out = r1 - r, inn = r0 ? r - r0 : 1e9, d = Math.min(out, inn), t = d > 0 ? Math.max(0, 1 - d / edge) : 0, m = t * t * Math.min(1, d / 1.5) * (out < inn ? 1 : -1);
    img.data[q] = 127.5 - (x / r) * m * 127; img.data[q + 1] = 127.5 - (y / r) * m * 127; img.data[q + 2] = 128; img.data[q + 3] = 255;
  }
  id = `url(#${filter({ W, H: W, bend: draw(img), scale: edge * 1.5 }).id})`; rings.set(key, id); return id;
}
// A new name each time, because the browser keeps using what it drew for the old one.
function filter(m) {
  const f = document.createElementNS(NS, 'filter'), S = (n, a) => { const e = document.createElementNS(NS, n); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); f.append(e); };
  for (const [k, v] of Object.entries({ id: 'lens' + ++seq, x: 0, y: 0, width: m.W, height: m.H, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' })) f.setAttribute(k, v);
  S('feImage', { href: m.bend, x: 0, y: 0, width: m.W, height: m.H, preserveAspectRatio: 'none', result: 'm' }); S('feDisplacementMap', { in: 'SourceGraphic', in2: 'm', scale: m.scale, xChannelSelector: 'R', yChannelSelector: 'G' });
  if (!defs) { defs = document.createElementNS(NS, 'svg'); defs.setAttribute('width', 0); defs.setAttribute('height', 0); defs.style.position = 'absolute'; defs.setAttribute('aria-hidden', 'true'); document.body.append(defs); }
  defs.append(f); return f;
}
const cache = new Map();
function cut(el) {
  const g = live.get(el), w = el.offsetWidth, h0 = el.offsetHeight;
  if (!w || !h0) { if (!el.isConnected && g.once) { ro.unobserve(el); g.filter?.remove(); live.delete(el); } return; }
  const r = Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, w / 2, h0 / 2), key = `${w} ${h0} ${r}`; if (g.key === key) return; g.key = key;
  let m = cache.get(key); if (!m) { m = maps(w, h0, r); cache.set(key, m); if (cache.size > 60) cache.delete(cache.keys().next().value); }
  const f = filter(m); el.style.setProperty('--bend', `url(#${f.id})`); el.style.setProperty('--fade', `url(${m.fade})`); g.filter?.remove(); g.filter = f;
}
const ro = new ResizeObserver((es) => { for (const e of es) if (live.has(e.target)) cut(e.target); });
// `once` is for panes that are thrown away when they close.
export function glass(el, once) { if (live.has(el)) return el; el.classList.add('gl'); live.set(el, { once }); ro.observe(el, { box: 'border-box' }); return el; }

/* ---------- light on the rim ---------- */
let at = null, due = 0;
function light() {
  due = 0;
  for (const [el, g] of live) {
    let near = 0, q; if (at && el.isConnected && (q = el.getBoundingClientRect()).width) near = smooth(Math.max(0, 1 - Math.hypot(Math.max(q.left - at.x, 0, at.x - q.right), Math.max(q.top - at.y, 0, at.y - q.bottom)) / REACH));
    if (near < 0.01) { if (g.near) { g.near = 0; el.style.setProperty('--near', '0'); } continue; }
    g.near = near; el.style.setProperty('--near', near.toFixed(3)); el.style.setProperty('--mx', Math.round(at.x - q.left) + 'px'); el.style.setProperty('--my', Math.round(at.y - q.top) + 'px');
  }
}
const ask = () => { due ||= requestAnimationFrame(light); };
document.addEventListener('pointermove', (e) => { at = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }; ask(); }, { passive: true, capture: true });
document.documentElement.addEventListener('pointerleave', () => { at = null; ask(); });

/* ---------- the highlight behind whatever is switched on ---------- */
// It slides from the old place to the new one. The leading edge sets off faster than the trailing one, so it stretches a little on the way.
// `quick` is for lists that follow the mouse. `drop` makes it swell like a drop of glass, and enlarge the icons that it passes.
const EASE = 'cubic-bezier(.3,1.12,.4,1)', SIDE = ['left', 'top', 'right', 'bottom'];
export function glide(box, target, { from, quick, drop } = {}) {
  const p = (box._pill ||= h('i', { class: 'pill', 'aria-hidden': 'true' })); if (p.parentNode !== box) box.prepend(p);
  p.hidden = !target; if (!target) { box._at = null; return; }
  const spot = (e) => { let l = 0, t = 0; for (let n = e; n && n !== box; n = n.offsetParent) { l += n.offsetLeft; t += n.offsetTop; } return { left: l, top: t, right: box.clientWidth - l - e.offsetWidth, bottom: box.clientHeight - t - e.offsetHeight }; };
  if (!target.offsetWidth) return; const b = spot(target), a = from ? spot(from) : box._at; box._at = b; const now = {}; if (a) { const c = p.getAnimations().length && !from && getComputedStyle(p); for (const k in b) now[k] = c ? parseFloat(c[k]) : a[k]; }
  for (const x of p.getAnimations()) x.cancel();
  // Measured from the left and top, so that the highlight keeps its size when the list grows with the window.
  p.style.left = b.left + 'px'; p.style.top = b.top + 'px'; p.style.right = `calc(100% - ${box.clientWidth - b.right}px)`; p.style.bottom = `calc(100% - ${box.clientHeight - b.bottom}px)`;
  if (!a || still.matches || SIDE.every((k) => Math.abs(now[k] - b[k]) < 0.5)) return;
  const [lead, trail] = quick ? [70, 130] : [230, 400];
  for (const k in b) if (now[k] !== b[k]) p.animate({ [k]: [now[k] + 'px', b[k] + 'px'] }, { duration: b[k] < now[k] ? lead : trail, easing: quick ? 'cubic-bezier(.2,.8,.3,1)' : EASE });
  if (drop) swell(box, p, spot);
}
// Sizes are set frame by frame. The browser would stretch a picture of the icon if it ran the animation itself, and that looks soft.
function swell(box, p, spot) {
  cancelAnimationFrame(box._roll); p.animate({ boxShadow: ['0 0 0 0 var(--pill)', '0 0 0 4px var(--pill)', '0 0 0 0 var(--pill)'] }, { duration: 420, easing: 'ease-in-out' });
  const list = [...box.querySelectorAll('.btn>.ic')].map((ic) => { const q = spot(ic.parentNode); return { ic, x: q.left + ic.parentNode.offsetWidth / 2, y: q.top + ic.parentNode.offsetHeight / 2 }; }), t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, Math.max(0, t - t0) / 420), c = getComputedStyle(p), [l, u, r, b] = SIDE.map((q) => parseFloat(c[q])), x = (l + box.clientWidth - r) / 2, y = (u + box.clientHeight - b) / 2, power = 0.24 * Math.sin(Math.PI * k);
    for (const i of list) i.ic.style.scale = k < 1 ? String(1 + power * smooth(Math.max(0, 1 - Math.hypot(i.x - x, i.y - y) / 46))) : '';
    if (k < 1 && box.isConnected) box._roll = requestAnimationFrame(step); else for (const i of list) i.ic.style.scale = '';
  };
  box._roll = requestAnimationFrame(step);
}
