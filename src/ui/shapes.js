import paper from 'paper/dist/paper-core';
import { r2, clamp } from './util.js';

paper.setup(new paper.Size(10, 10));
paper.settings.insertItems = false;

/* Parametric shapes. path(w, h, p) returns absolute path data in item space.
   `dots` are the special handles that adjust a shape. */
const TAU = Math.PI * 2;
const poly = (ps) => 'M' + ps.map((p) => `${r2(p[0])} ${r2(p[1])}`).join('L') + 'Z';
const ell = (cx, cy, rx, ry, rev) => {
  const k = 0.5523, f = (...a) => a.map(r2).join(' ');
  return rev
    ? `M${f(cx, cy - ry)}C${f(cx - k * rx, cy - ry, cx - rx, cy - k * ry, cx - rx, cy)}C${f(cx - rx, cy + k * ry, cx - k * rx, cy + ry, cx, cy + ry)}C${f(cx + k * rx, cy + ry, cx + rx, cy + k * ry, cx + rx, cy)}C${f(cx + rx, cy - k * ry, cx + k * rx, cy - ry, cx, cy - ry)}Z`
    : `M${f(cx, cy - ry)}C${f(cx + k * rx, cy - ry, cx + rx, cy - k * ry, cx + rx, cy)}C${f(cx + rx, cy + k * ry, cx + k * rx, cy + ry, cx, cy + ry)}C${f(cx - k * rx, cy + ry, cx - rx, cy + k * ry, cx - rx, cy)}C${f(cx - rx, cy - k * ry, cx - k * rx, cy - ry, cx, cy - ry)}Z`;
};
const rrect = (x, y, w, h, r) => {
  r = Math.min(r, w / 2, h / 2); const k = r * 0.4477;
  const f = (...a) => a.map(r2).join(' ');
  if (r < 0.5) return poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
  return `M${f(x + r, y)}L${f(x + w - r, y)}C${f(x + w - k, y, x + w, y + k, x + w, y + r)}L${f(x + w, y + h - r)}C${f(x + w, y + h - k, x + w - k, y + h, x + w - r, y + h)}L${f(x + r, y + h)}C${f(x + k, y + h, x, y + h - k, x, y + h - r)}L${f(x, y + r)}C${f(x, y + k, x + k, y, x + r, y)}Z`;
};
const arc = (cx, cy, rx, ry, a0, a1, first = 'M') => {
  const n = Math.max(1, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 2))), da = (a1 - a0) / n, k = (4 / 3) * Math.tan(da / 4);
  let d = `${first}${r2(cx + rx * Math.cos(a0))} ${r2(cy + ry * Math.sin(a0))}`;
  for (let i = 0; i < n; i++) {
    const a = a0 + i * da, b = a + da;
    d += 'C' + [cx + rx * (Math.cos(a) - k * Math.sin(a)), cy + ry * (Math.sin(a) + k * Math.cos(a)), cx + rx * (Math.cos(b) + k * Math.sin(b)), cy + ry * (Math.sin(b) - k * Math.cos(b)), cx + rx * Math.cos(b), cy + ry * Math.sin(b)].map(r2).join(' ');
  }
  return d;
};
const ngon = (w, h, n, inner) => {
  const ps = [], m = inner ? n * 2 : n;
  for (let i = 0; i < m; i++) { const a = -Math.PI / 2 + (i / m) * TAU, q = inner && i % 2 ? inner : 1; ps.push([Math.cos(a) * q, Math.sin(a) * q]); }
  const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return ps.map(([x, y]) => [((x - x0) / (x1 - x0)) * w, ((y - y0) / (y1 - y0)) * h]);
};
const frac = (v, a, b) => clamp(v, a, b);

export const SHAPES = {
  rect: { n: 'Rectangle', path: (w, h) => rrect(0, 0, w, h, 0) },
  round: { n: 'Rounded rectangle', p: { r: 0.18 }, path: (w, h, p) => rrect(0, 0, w, h, p.r * Math.min(w, h)), dots: [{ at: (w, h, p) => [p.r * Math.min(w, h), 0], set: (x, y, w, h) => ({ r: frac(x / Math.min(w, h), 0, 0.5) }) }] },
  ellipse: { n: 'Oval', path: (w, h) => ell(w / 2, h / 2, w / 2, h / 2) },
  triangle: { n: 'Triangle', p: { t: 0.5 }, path: (w, h, p) => poly([[w * p.t, 0], [w, h], [0, h]]), dots: [{ at: (w, h, p) => [w * p.t, 0], set: (x, y, w) => ({ t: frac(x / w, 0, 1) }) }] },
  rtriangle: { n: 'Right triangle', path: (w, h) => poly([[0, 0], [w, h], [0, h]]) },
  diamond: { n: 'Diamond', path: (w, h) => poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]) },
  polygon: { n: 'Polygon', p: { n: 5 }, path: (w, h, p) => poly(ngon(w, h, p.n)), dots: [{ at: (w, h, p) => [(w * (p.n - 3)) / 9, h], set: (x, y, w) => ({ n: Math.round(frac((x / w) * 9 + 3, 3, 12)) }) }] },
  hexagon: { n: 'Hexagon', p: { i: 0.25 }, path: (w, h, p) => { const i = p.i * w; return poly([[i, 0], [w - i, 0], [w, h / 2], [w - i, h], [i, h], [0, h / 2]]); }, dots: [{ at: (w, h, p) => [p.i * w, 0], set: (x, y, w) => ({ i: frac(x / w, 0, 0.5) }) }] },
  star: { n: 'Star', p: { n: 5, i: 0.42 }, path: (w, h, p) => poly(ngon(w, h, p.n, p.i)), dots: [
    { at: (w, h, p) => { const q = ngon(w, h, p.n, p.i)[1]; return q; }, set: (x, y, w, h) => ({ i: frac(Math.hypot((x - w / 2) / (w / 2), (y - h / 2) / (h / 2)), 0.1, 0.95) }) },
    { at: (w, h, p) => [(w * (p.n - 3)) / 17, h], set: (x, y, w) => ({ n: Math.round(frac((x / w) * 17 + 3, 3, 20)) }) }] },
  arrow: { n: 'Arrow', p: { h: 0.4, s: 0.5 }, path: (w, h, p) => { const x = w - Math.min(w, p.h * w), a = (h * (1 - p.s)) / 2; return poly([[0, a], [x, a], [x, 0], [w, h / 2], [x, h], [x, h - a], [0, h - a]]); }, dots: [{ at: (w, h, p) => [w - p.h * w, (h * (1 - p.s)) / 2], set: (x, y, w, h) => ({ h: frac(1 - x / w, 0.05, 1), s: frac(1 - (2 * y) / h, 0.05, 1) }) }] },
  darrow: { n: 'Two-way arrow', p: { h: 0.25, s: 0.5 }, path: (w, h, p) => { const k = p.h * w, a = (h * (1 - p.s)) / 2; return poly([[0, h / 2], [k, 0], [k, a], [w - k, a], [w - k, 0], [w, h / 2], [w - k, h], [w - k, h - a], [k, h - a], [k, h]]); }, dots: [{ at: (w, h, p) => [p.h * w, (h * (1 - p.s)) / 2], set: (x, y, w, h) => ({ h: frac(x / w, 0.05, 0.5), s: frac(1 - (2 * y) / h, 0.05, 1) }) }] },
  chevron: { n: 'Chevron', p: { i: 0.3 }, path: (w, h, p) => { const i = p.i * w; return poly([[0, 0], [w - i, 0], [w, h / 2], [w - i, h], [0, h], [i, h / 2]]); }, dots: [{ at: (w, h, p) => [w - p.i * w, 0], set: (x, y, w) => ({ i: frac(1 - x / w, 0.05, 0.9) }) }] },
  tag: { n: 'Tag', p: { i: 0.28 }, path: (w, h, p) => { const i = p.i * w; return poly([[0, 0], [w - i, 0], [w, h / 2], [w - i, h], [0, h]]); }, dots: [{ at: (w, h, p) => [w - p.i * w, 0], set: (x, y, w) => ({ i: frac(1 - x / w, 0.02, 0.95) }) }] },
  callout: { n: 'Callout', p: { x: 0.2, y: 1.28, r: 0.16 }, path: (w, h, p) => {
    const r = Math.min(p.r * Math.min(w, h), w / 2, h / 2), tx = p.x * w, ty = p.y * h, k = r * 0.4477, b = Math.min(w, h) * 0.13, f = (...a) => a.map(r2).join(' ');
    const dx = p.x - 0.5, dy = p.y - 0.5, side = Math.abs(dy) >= Math.abs(dx) ? (dy > 0 ? 's' : 'n') : dx > 0 ? 'e' : 'w';
    const mx = clamp(tx, r + b, w - r - b), my = clamp(ty, r + b, h - r - b), tip = `L${f(tx, ty)}`;
    return `M${f(r, 0)}` + (side === 'n' ? `L${f(mx - b, 0)}${tip}L${f(mx + b, 0)}` : '') + `L${f(w - r, 0)}C${f(w - k, 0, w, k, w, r)}` + (side === 'e' ? `L${f(w, my - b)}${tip}L${f(w, my + b)}` : '') +
      `L${f(w, h - r)}C${f(w, h - k, w - k, h, w - r, h)}` + (side === 's' ? `L${f(mx + b, h)}${tip}L${f(mx - b, h)}` : '') + `L${f(r, h)}C${f(k, h, 0, h - k, 0, h - r)}` + (side === 'w' ? `L${f(0, my + b)}${tip}L${f(0, my - b)}` : '') + `L${f(0, r)}C${f(0, k, k, 0, r, 0)}Z`;
  }, dots: [{ at: (w, h, p) => [p.x * w, p.y * h], set: (x, y, w, h) => ({ x: frac(x / w, -3, 4), y: frac(y / h, -3, 4) }) }, { at: (w, h, p) => [p.r * Math.min(w, h), 0], set: (x, y, w, h) => ({ r: frac(x / Math.min(w, h), 0, 0.5) }) }] },
  thought: { n: 'Thought bubble', p: { x: 0.12, y: 1.2 }, path: (w, h, p) => { const r = Math.min(w, h), tx = p.x * w, ty = p.y * h, e = [w / 2, h / 2]; const ex = tx + (e[0] - tx) * 0.3, ey = ty + (e[1] - ty) * 0.3; return cloud(w, h) + ell(ex, ey, r * 0.07, r * 0.07) + ell(tx, ty, r * 0.04, r * 0.04); }, dots: [{ at: (w, h, p) => [p.x * w, p.y * h], set: (x, y, w, h) => ({ x: frac(x / w, -2, 3), y: frac(y / h, -2, 3) }) }] },
  parallelogram: { n: 'Parallelogram', p: { i: 0.22 }, path: (w, h, p) => { const i = p.i * w; return poly([[i, 0], [w, 0], [w - i, h], [0, h]]); }, dots: [{ at: (w, h, p) => [p.i * w, 0], set: (x, y, w) => ({ i: frac(x / w, 0, 0.95) }) }] },
  trapezoid: { n: 'Trapezoid', p: { i: 0.2 }, path: (w, h, p) => { const i = p.i * w; return poly([[i, 0], [w - i, 0], [w, h], [0, h]]); }, dots: [{ at: (w, h, p) => [p.i * w, 0], set: (x, y, w) => ({ i: frac(x / w, 0, 0.5) }) }] },
  cross: { n: 'Cross', p: { i: 0.33 }, path: (w, h, p) => { const a = p.i * w, b = p.i * h; return poly([[a, 0], [w - a, 0], [w - a, b], [w, b], [w, h - b], [w - a, h - b], [w - a, h], [a, h], [a, h - b], [0, h - b], [0, b], [a, b]]); }, dots: [{ at: (w, h, p) => [p.i * w, p.i * h], set: (x, y, w) => ({ i: frac(x / w, 0.05, 0.48) }) }] },
  ring: { n: 'Ring', p: { i: 0.6 }, path: (w, h, p) => ell(w / 2, h / 2, w / 2, h / 2) + ell(w / 2, h / 2, (w / 2) * p.i, (h / 2) * p.i, true), dots: [{ at: (w, h, p) => [w / 2 + (w / 2) * p.i, h / 2], set: (x, y, w) => ({ i: frac((x - w / 2) / (w / 2), 0.05, 0.96) }) }] },
  pie: { n: 'Pie', p: { a: -0.25, b: 0.5 }, path: (w, h, p) => { let e = p.b; while (e <= p.a) e += 1; return arc(w / 2, h / 2, w / 2, h / 2, p.a * TAU, e * TAU) + `L${r2(w / 2)} ${r2(h / 2)}Z`; }, dots: ['a', 'b'].map((k) => ({ at: (w, h, p) => [w / 2 + (w / 2) * Math.cos(p[k] * TAU), h / 2 + (h / 2) * Math.sin(p[k] * TAU)], set: (x, y, w, h) => ({ [k]: Math.atan2((y - h / 2) / h, (x - w / 2) / w) / TAU }) })) },
  half: { n: 'Half circle', path: (w, h) => arc(w / 2, h, w / 2, h, Math.PI, TAU) + 'Z' },
  cloud: { n: 'Cloud', path: cloud },
  heart: { n: 'Heart', path: (w, h) => { const f = (...a) => a.map((v, i) => r2(v * (i % 2 ? h : w))).join(' '); return `M${f(0.5, 1)}C${f(0.2, 0.78, 0, 0.56, 0, 0.3)}C${f(0, 0.12, 0.12, 0, 0.27, 0)}C${f(0.37, 0, 0.46, 0.06, 0.5, 0.17)}C${f(0.54, 0.06, 0.63, 0, 0.73, 0)}C${f(0.88, 0, 1, 0.12, 1, 0.3)}C${f(1, 0.56, 0.8, 0.78, 0.5, 1)}Z`; } },
  drop: { n: 'Drop', path: (w, h) => { const f = (...a) => a.map((v, i) => r2(v * (i % 2 ? h : w))).join(' '); return `M${f(0.5, 0)}C${f(0.62, 0.22, 1, 0.42, 1, 0.68)}C${f(1, 0.86, 0.78, 1, 0.5, 1)}C${f(0.22, 1, 0, 0.86, 0, 0.68)}C${f(0, 0.42, 0.38, 0.22, 0.5, 0)}Z`; } },
  cylinder: { n: 'Database', p: { i: 0.12 }, path: (w, h, p) => { const e = p.i * h; return arc(w / 2, e, w / 2, e, Math.PI, TAU) + arc(w / 2, h - e, w / 2, e, 0, Math.PI, 'L') + 'Z'; }, deco: (w, h, p) => arc(w / 2, p.i * h, w / 2, p.i * h, Math.PI, 0), dots: [{ at: (w, h, p) => [w / 2, 2 * p.i * h], set: (x, y, w, h) => ({ i: frac(y / h / 2, 0.02, 0.3) }) }] },
  cube: { n: 'Cube', p: { i: 0.25 }, path: (w, h, p) => { const k = p.i * Math.min(w, h); return poly([[0, k], [k, 0], [w, 0], [w, h - k], [w - k, h], [0, h]]); }, deco: (w, h, p) => { const k = p.i * Math.min(w, h); return `M0 ${r2(k)}L${r2(w - k)} ${r2(k)}L${r2(w - k)} ${r2(h)}M${r2(w - k)} ${r2(k)}L${r2(w)} 0`; }, dots: [{ at: (w, h, p) => { const k = p.i * Math.min(w, h); return [w - k, k]; }, set: (x, y, w, h) => ({ i: frac(y / Math.min(w, h), 0.05, 0.8) }) }] },
  page: { n: 'Page', p: { i: 0.24 }, path: (w, h, p) => { const k = p.i * Math.min(w, h); return poly([[0, 0], [w - k, 0], [w, k], [w, h], [0, h]]); }, deco: (w, h, p) => { const k = p.i * Math.min(w, h); return `M${r2(w - k)} 0L${r2(w - k)} ${r2(k)}L${r2(w)} ${r2(k)}`; }, dots: [{ at: (w, h, p) => [w - p.i * Math.min(w, h), 0], set: (x, y, w, h) => ({ i: frac((w - x) / Math.min(w, h), 0.05, 0.8) }) }] },
  wave: { n: 'Document', path: (w, h) => { const f = (...a) => a.map((v, i) => r2(v * (i % 2 ? h : w))).join(' '); return `M0 0L${f(1, 0)}L${f(1, 0.88)}C${f(0.78, 0.7, 0.68, 0.76, 0.5, 0.88)}C${f(0.32, 1, 0.2, 1.04, 0, 0.9)}Z`; } },
  process: { n: 'Subprocess', path: (w, h) => rrect(0, 0, w, h, 0), deco: (w, h) => `M${r2(w * 0.1)} 0L${r2(w * 0.1)} ${r2(h)}M${r2(w * 0.9)} 0L${r2(w * 0.9)} ${r2(h)}` },
  pill: { n: 'Terminator', path: (w, h) => rrect(0, 0, w, h, 1e6) },
  frame: { n: 'Frame', p: { i: 0.12 }, path: (w, h, p) => { const k = p.i * Math.min(w, h); return poly([[0, 0], [w, 0], [w, h], [0, h]]) + poly([[k, k], [k, h - k], [w - k, h - k], [w - k, k]]); }, dots: [{ at: (w, h, p) => { const k = p.i * Math.min(w, h); return [k, k]; }, set: (x, y, w, h) => ({ i: frac(Math.max(x, y) / Math.min(w, h), 0.02, 0.48) }) }] },
  corner: { n: 'Corner', p: { i: 0.35 }, path: (w, h, p) => { const k = p.i * Math.min(w, h); return poly([[0, 0], [k, 0], [k, h - k], [w, h - k], [w, h], [0, h]]); }, dots: [{ at: (w, h, p) => { const k = p.i * Math.min(w, h); return [k, h - k]; }, set: (x, y, w, h) => ({ i: frac(x / Math.min(w, h), 0.05, 0.95) }) }] },
  moon: { n: 'Moon', path: (w, h) => { const f = (...a) => a.map((v, i) => r2(v * (i % 2 ? h : w))).join(' '); return `M${f(0.72, 0)}C${f(0.3, 0, 0, 0.22, 0, 0.5)}C${f(0, 0.78, 0.3, 1, 0.72, 1)}C${f(0.83, 1, 0.93, 0.98, 1, 0.95)}C${f(0.7, 0.87, 0.5, 0.7, 0.5, 0.5)}C${f(0.5, 0.3, 0.7, 0.13, 1, 0.05)}C${f(0.93, 0.02, 0.83, 0, 0.72, 0)}Z`; } },
  bolt: { n: 'Bolt', path: (w, h) => poly([[0.62, 0], [0.1, 0.56], [0.45, 0.56], [0.36, 1], [0.92, 0.38], [0.55, 0.38]].map(([x, y]) => [((x - 0.1) / 0.82) * w, y * h])) },
};
function cloud(w, h) {
  const f = (...a) => a.map((v, i) => r2(v * (i % 2 ? h : w))).join(' ');
  return `M${f(0.22, 0.96)}C${f(0.08, 0.96, 0, 0.84, 0, 0.7)}C${f(0, 0.56, 0.07, 0.46, 0.17, 0.42)}C${f(0.15, 0.24, 0.26, 0.1, 0.4, 0.1)}C${f(0.45, 0.02, 0.54, -0.02, 0.63, 0.02)}C${f(0.75, 0.06, 0.82, 0.2, 0.81, 0.36)}C${f(0.93, 0.38, 1, 0.5, 1, 0.66)}C${f(1, 0.84, 0.92, 0.96, 0.79, 0.96)}Z`;
}

/* ---------- path strings: absolute M, L, C, Z ---------- */
export function mapPath(d, fn) {
  let out = '';
  for (const [, c, args] of d.matchAll(/([MLCZ])([^MLCZ]*)/g)) {
    const n = args.match(/-?[\d.]+(?:e-?\d+)?/g) || [];
    out += c;
    for (let i = 0; i + 1 < n.length; i += 2) { const [x, y] = fn(+n[i], +n[i + 1]); out += (i ? ' ' : '') + r2(x) + ' ' + r2(y); }
  }
  return out;
}
const cache = new WeakMap();
export function shapePath(i) {
  let d = cache.get(i);
  if (d == null) {
    const def = SHAPES[i.shape];
    d = i.d ? mapPath(i.d, (x, y) => [(x / 1000) * i.w, (y / 1000) * i.h]) : (def || SHAPES.rect).path(i.w, i.h, { ...def?.p, ...i.p });
    cache.set(i, d);
  }
  return d;
}
export const shapeDeco = (i) => (i.d ? '' : SHAPES[i.shape]?.deco?.(i.w, i.h, { ...SHAPES[i.shape].p, ...i.p }) || '');
const p2d = new WeakMap(), probe = document.createElement('canvas').getContext('2d');
export function hitsShape(i, x, y) {
  let p = p2d.get(i);
  if (!p) p2d.set(i, (p = new Path2D(shapePath(i))));
  return probe.isPointInPath(p, x, y);
}

/* ---------- editable points ---------- */
// subpaths: [{ closed, pts: [{ x, y, i: [dx, dy], o: [dx, dy] }] }] in item space
export function toSubs(d) {
  const cp = new paper.CompoundPath(d);
  return cp.children.filter((c) => c.segments.length).map((c) => {
    const pts = c.segments.map((g) => ({ x: g.point.x, y: g.point.y, i: [g.handleIn.x, g.handleIn.y], o: [g.handleOut.x, g.handleOut.y] }));
    const a = pts[0], z = pts.at(-1);
    if (c.closed && pts.length > 1 && Math.hypot(a.x - z.x, a.y - z.y) < 0.05) { a.i = z.i; pts.pop(); }
    return { closed: c.closed, pts };
  });
}
export function fromSubs(subs) {
  const f = (...a) => a.map(r2).join(' ');
  return subs.map(({ closed, pts }) => {
    const seg = (a, b) => (a.o[0] || a.o[1] || b.i[0] || b.i[1] ? `C${f(a.x + a.o[0], a.y + a.o[1], b.x + b.i[0], b.y + b.i[1], b.x, b.y)}` : `L${f(b.x, b.y)}`);
    let d = `M${f(pts[0].x, pts[0].y)}`;
    for (let k = 1; k < pts.length; k++) d += seg(pts[k - 1], pts[k]);
    return closed && pts.length > 1 ? d + seg(pts.at(-1), pts[0]) + 'Z' : d;
  }).join('');
}
export function pathBounds(d) { const b = new paper.CompoundPath(d).bounds; return { x: b.x, y: b.y, w: Math.max(b.width, 0.5), h: Math.max(b.height, 0.5) }; }
export const normalise = (d, b) => mapPath(d, (x, y) => [((x - b.x) / b.w) * 1000, ((y - b.y) / b.h) * 1000]);
export function splitAt(subs, si, k) {
  const { pts } = subs[si], a = pts[k], b = pts[(k + 1) % pts.length];
  const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const P0 = [a.x, a.y], P1 = [a.x + a.o[0], a.y + a.o[1]], P2 = [b.x + b.i[0], b.y + b.i[1]], P3 = [b.x, b.y];
  const q0 = mid(P0, P1), q1 = mid(P1, P2), q2 = mid(P2, P3), s0 = mid(q0, q1), s1 = mid(q1, q2), m = mid(s0, s1);
  const curved = a.o[0] || a.o[1] || b.i[0] || b.i[1];
  if (curved) { a.o = [q0[0] - a.x, q0[1] - a.y]; b.i = [q2[0] - b.x, q2[1] - b.y]; }
  const n = curved ? { x: m[0], y: m[1], i: [s0[0] - m[0], s0[1] - m[1]], o: [s1[0] - m[0], s1[1] - m[1]] } : { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, i: [0, 0], o: [0, 0] };
  pts.splice(k + 1, 0, n);
  return k + 1;
}

/* ---------- combine and break apart ---------- */
function worldPath(i) {
  const p = new paper.CompoundPath(shapePath(i));
  if (i.flipX) p.scale(-1, 1, new paper.Point(i.w / 2, i.h / 2));
  if (i.flipY) p.scale(1, -1, new paper.Point(i.w / 2, i.h / 2));
  p.translate(new paper.Point(i.x, i.y));
  if (i.r) p.rotate(i.r, new paper.Point(i.x + i.w / 2, i.y + i.h / 2));
  return p;
}
export function combine(items, op) {
  let acc = worldPath(items[0]);
  for (const i of items.slice(1)) acc = acc[op](worldPath(i));
  if (acc.isEmpty() || !acc.pathData) return null;
  const d = fromSubs(toSubs(acc.pathData));
  const b = pathBounds(d);
  return { x: b.x, y: b.y, w: b.w, h: b.h, d: normalise(d, b) };
}
// Separate parts, keeping holes with the part that contains them.
export function parts(i) {
  const c = worldPath(i).children.map((k) => ({ k, b: k.bounds, area: Math.abs(k.area) })).sort((a, b) => b.area - a.area);
  const out = [];
  for (const q of c) {
    const depth = out.filter((o) => o.outer.contains(q.k.firstSegment.point));
    if (depth.length && !depth[0].holes.some((x) => x.contains(q.k.firstSegment.point))) depth[0].holes.push(q.k);
    else out.push({ outer: q.k, holes: [] });
  }
  return out.map((o) => { const d = fromSubs(toSubs([o.outer, ...o.holes].map((k) => k.pathData).join(''))); const b = pathBounds(d); return { x: b.x, y: b.y, w: b.w, h: b.h, d: normalise(d, b) }; });
}
