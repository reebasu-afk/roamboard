// Lines and connection lines: end points, routing and arrowheads.
import { r2, toWorld, center, rot, boundsOf } from './util.js';
import { hitsShape } from './shapes.js';

export const SIDES = { n: [0.5, 0, 0, -1], e: [1, 0.5, 1, 0], s: [0.5, 1, 0, 1], w: [0, 0.5, -1, 0], c: [0.5, 0.5, 0, 0] };
export const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
export const canConnect = (i) => i && i.type !== 'line' && i.type !== 'scene' && i.type !== 'ink';

const memo = new WeakMap();
// A connection point in world space, pulled in to the visible edge of the shape.
export function anchor(i, side) {
  let m = memo.get(i);
  if (!m) memo.set(i, (m = {}));
  if (m[side]) return m[side];
  const [fx, fy, dx, dy] = SIDES[side] || SIDES.c;
  let x = fx * i.w, y = fy * i.h;
  if (i.type === 'shape' && side !== 'c') {
    const cx = i.w / 2, cy = i.h / 2, N = 40, F = (v, W, f) => (f ? W - v : v);
    for (let k = 0; k <= N; k++) {
      const t = k / N, px = x + (cx - x) * t, py = y + (cy - y) * t;
      if (hitsShape(i, F(px + (cx - px) * 0.01, i.w, i.flipX), F(py + (cy - py) * 0.01, i.h, i.flipY))) { x = px; y = py; break; }
    }
  }
  const p = toWorld(i, x, y), d = rot(dx, dy, i.r);
  return (m[side] = { x: p.x, y: p.y, dx: d.x, dy: d.y });
}
// Where a ray from an item's centre leaves its box, for centre connections.
function edgeToward(i, q) {
  const c = center(i), l = rot(q.x - c.x, q.y - c.y, -(i.r || 0));
  if (!l.x && !l.y) return { ...c, dx: 0, dy: 0 };
  let lo = 0, hi = Math.min(l.x ? i.w / 2 / Math.abs(l.x) : 1e9, l.y ? i.h / 2 / Math.abs(l.y) : 1e9);
  if (i.type === 'shape') for (let k = 0; k < 14; k++) { const m = (lo + hi) / 2; hitsShape(i, i.w / 2 + l.x * m * (i.flipX ? -1 : 1), i.h / 2 + l.y * m * (i.flipY ? -1 : 1)) ? (lo = m) : (hi = m); }
  const p = toWorld(i, i.w / 2 + l.x * hi, i.h / 2 + l.y * hi), d = Math.hypot(q.x - c.x, q.y - c.y);
  return { ...p, dx: (q.x - c.x) / d, dy: (q.y - c.y) / d };
}
export function ends(l, get) {
  const A = l.from && get(l.from.id), B = l.to && get(l.to.id);
  let a = { x: l.x1, y: l.y1, dx: 0, dy: 0 }, b = { x: l.x2, y: l.y2, dx: 0, dy: 0 };
  if (A && l.from.side !== 'c') a = anchor(A, l.from.side);
  if (B && l.to.side !== 'c') b = anchor(B, l.to.side);
  if (A && l.from.side === 'c') a = edgeToward(A, B && l.to.side === 'c' ? center(B) : b);
  if (B && l.to.side === 'c') b = edgeToward(B, A && l.from.side === 'c' ? center(A) : a);
  return [a, b];
}
const axis = (v) => (Math.abs(v.dx) >= Math.abs(v.dy) ? { x: Math.sign(v.dx), y: 0 } : { x: 0, y: Math.sign(v.dy) });

// Geometry: { d, a, b, ta, tb, mid } where ta/tb are the outgoing directions at each end.
export function route(l, get, gap = 0) {
  let [a, b] = ends(l, get);
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L;
  if (gap) { // leave a little air between an arrowhead and what it points at
    if (l.from) a = { ...a, x: a.x + (a.dx || ux) * gap, y: a.y + (a.dy || uy) * gap };
    if (l.to) b = { ...b, x: b.x + (b.dx || -ux) * gap, y: b.y + (b.dy || -uy) * gap };
  }
  const f = (...n) => n.map(r2).join(' ');
  if (l.route === 'elbow') {
    const da = a.dx || a.dy ? axis(a) : Math.abs(b.x - a.x) > Math.abs(b.y - a.y) ? { x: Math.sign(b.x - a.x) || 1, y: 0 } : { x: 0, y: Math.sign(b.y - a.y) || 1 };
    const db = b.dx || b.dy ? axis(b) : { x: -da.x, y: -da.y };
    const k = 28, p = { x: a.x + da.x * k, y: a.y + da.y * k }, q = { x: b.x + db.x * k, y: b.y + db.y * k }, t = 0.5 + (l.bend || 0);
    let m;
    if (da.x && db.x) {
      if (da.x === -db.x && (q.x - p.x) * da.x >= 0) { const x = p.x + (q.x - p.x) * t; m = [{ x, y: p.y }, { x, y: q.y }]; }
      else if (da.x === db.x) { const x = da.x > 0 ? Math.max(p.x, q.x) : Math.min(p.x, q.x); m = [{ x, y: p.y }, { x, y: q.y }]; }
      else { const y = p.y + (q.y - p.y) * t; m = [p, { x: p.x, y }, { x: q.x, y }, q]; }
    } else if (da.y && db.y) {
      if (da.y === -db.y && (q.y - p.y) * da.y >= 0) { const y = p.y + (q.y - p.y) * t; m = [{ x: p.x, y }, { x: q.x, y }]; }
      else if (da.y === db.y) { const y = da.y > 0 ? Math.max(p.y, q.y) : Math.min(p.y, q.y); m = [{ x: p.x, y }, { x: q.x, y }]; }
      else { const x = p.x + (q.x - p.x) * t; m = [p, { x, y: p.y }, { x, y: q.y }, q]; }
    } else {
      const c = da.x ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
      const ok = (c.x - a.x) * da.x + (c.y - a.y) * da.y > 0 && (c.x - b.x) * db.x + (c.y - b.y) * db.y > 0;
      m = ok ? [c] : [p, da.x ? { x: p.x, y: q.y } : { x: q.x, y: p.y }, q];
    }
    const ps = [a, ...m, b].filter((v, i, s) => !i || Math.hypot(v.x - s[i - 1].x, v.y - s[i - 1].y) > 0.5);
    let d = `M${f(ps[0].x, ps[0].y)}`;
    for (let i = 1; i < ps.length - 1; i++) {
      const u = ps[i - 1], v = ps[i], w = ps[i + 1], l1 = Math.hypot(v.x - u.x, v.y - u.y), l2 = Math.hypot(w.x - v.x, w.y - v.y), r = Math.min(10, l1 / 2, l2 / 2);
      const s = { x: v.x + ((u.x - v.x) / l1) * r, y: v.y + ((u.y - v.y) / l1) * r }, e = { x: v.x + ((w.x - v.x) / l2) * r, y: v.y + ((w.y - v.y) / l2) * r };
      d += `L${f(s.x, s.y)}Q${f(v.x, v.y, e.x, e.y)}`;
    }
    const n = ps.length; d += `L${f(ps[n - 1].x, ps[n - 1].y)}`;
    const T = (u, v) => { const g = Math.hypot(v.x - u.x, v.y - u.y) || 1; return { x: (v.x - u.x) / g, y: (v.y - u.y) / g }; };
    const i = Math.floor((n - 1) / 2);
    return { d, a, b, ta: T(ps[0], ps[1]), tb: T(ps[n - 1], ps[n - 2]), mid: { x: (ps[i].x + ps[i + 1].x) / 2, y: (ps[i].y + ps[i + 1].y) / 2 }, box: boundsOf(ps) };
  }
  if (l.route === 'curve') {
    // Attached ends leave along their side; loose ends bow by `bend`.
    const k = Math.max(30, L * 0.42), off = (l.bend || 0) * L, nx = -uy * off, ny = ux * off;
    const free = !a.dx && !a.dy && !b.dx && !b.dy;
    const g = free && !l.bend ? L * 0.22 : 0;
    const c1 = a.dx || a.dy ? { x: a.x + a.dx * k + nx, y: a.y + a.dy * k + ny } : { x: a.x + (b.x - a.x) / 3 + nx * 1.33 - uy * g, y: a.y + (b.y - a.y) / 3 + ny * 1.33 + ux * g };
    const c2 = b.dx || b.dy ? { x: b.x + b.dx * k + nx, y: b.y + b.dy * k + ny } : { x: b.x - (b.x - a.x) / 3 + nx * 1.33 - uy * g, y: b.y - (b.y - a.y) / 3 + ny * 1.33 + ux * g };
    const T = (u, v) => { const m = Math.hypot(v.x - u.x, v.y - u.y) || 1; return { x: (v.x - u.x) / m, y: (v.y - u.y) / m }; };
    const B = (t) => { const s = 1 - t; return { x: s * s * s * a.x + 3 * s * s * t * c1.x + 3 * s * t * t * c2.x + t * t * t * b.x, y: s * s * s * a.y + 3 * s * s * t * c1.y + 3 * s * t * t * c2.y + t * t * t * b.y }; };
    return { d: `M${f(a.x, a.y)}C${f(c1.x, c1.y, c2.x, c2.y, b.x, b.y)}`, a, b, ta: T(a, c1), tb: T(b, c2), mid: B(0.5), box: boundsOf(Array.from({ length: 13 }, (_, n) => B(n / 12))) };
  }
  return { d: `M${f(a.x, a.y)}L${f(b.x, b.y)}`, a, b, ta: { x: ux, y: uy }, tb: { x: -ux, y: -uy }, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, box: boundsOf([a, b]) };
}

export const ENDS = ['none', 'arrow', 'open', 'dot', 'ring', 'square', 'diamond', 'bar'];
export const END_NAMES = { none: 'None', arrow: 'Arrow', open: 'Open arrow', dot: 'Dot', ring: 'Ring', square: 'Square', diamond: 'Diamond', bar: 'Bar' };
// p: tip, t: unit direction pointing back along the line. `cut` is how far the line should stop short.
export function endShape(kind, p, t, sw) {
  const k = 5 + sw * 2.6, n = { x: -t.y, y: t.x }, at = (u, v) => `${r2(p.x + t.x * u * k + n.x * v * k)} ${r2(p.y + t.y * u * k + n.y * v * k)}`;
  const circ = (R) => { const r = R * k, c = { x: p.x + t.x * r, y: p.y + t.y * r }; return `M${r2(c.x - r)} ${r2(c.y)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(c.x + r)} ${r2(c.y)}A${r2(r)} ${r2(r)} 0 1 0 ${r2(c.x - r)} ${r2(c.y)}Z`; };
  switch (kind) {
    case 'arrow': return { d: `M${at(0, 0)}L${at(1.5, 0.75)}L${at(1.5, -0.75)}Z`, fill: true, cut: k * 1.2 };
    case 'open': return { d: `M${at(1.3, 0.85)}L${at(0, 0)}L${at(1.3, -0.85)}`, cut: 0 };
    case 'dot': return { d: circ(0.5), fill: true, cut: k * 0.5 };
    case 'ring': return { d: circ(0.5), cut: k };
    case 'square': return { d: `M${at(0, 0.5)}L${at(1, 0.5)}L${at(1, -0.5)}L${at(0, -0.5)}Z`, fill: true, cut: k * 0.5 };
    case 'diamond': return { d: `M${at(0, 0)}L${at(0.75, 0.55)}L${at(1.5, 0)}L${at(0.75, -0.55)}Z`, fill: true, cut: k * 0.7 };
    case 'bar': return { d: `M${at(0, 0.75)}L${at(0, -0.75)}`, cut: 0 };
    default: return null;
  }
}
