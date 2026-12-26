import { getStroke } from 'perfect-freehand';
import { r2, dist, boundsOf, clamp } from './util.js';

export const PENS = {
  pen: { n: 'Pen', ic: 'i:pen', sizes: [2, 4, 7, 11, 18], op: 1 },
  fountain: { n: 'Fountain pen', ic: 'i:pen-nib', sizes: [4, 7, 11, 17, 26], op: 1 },
  marker: { n: 'Highlighter', ic: 'i:highlighter', sizes: [10, 18, 28, 42, 64], op: 0.4 },
  pencil: { n: 'Pencil', ic: 'i:pencil-simple', sizes: [2, 4, 7, 12, 20], op: 0.85 },
  crayon: { n: 'Crayon', ic: 'i:pencil', sizes: [6, 10, 16, 24, 36], op: 0.95 },
  water: { n: 'Watercolor', ic: 'i:paint-brush', sizes: [14, 24, 38, 60, 90], op: 0.45 },
  reed: { n: 'Reed pen', ic: 'i:feather', sizes: [6, 10, 16, 24, 36], op: 1, angle: 40 },
};

const outline = (o) => {
  if (o.length < 3) return '';
  let d = `M${r2(o[0][0])} ${r2(o[0][1])}Q`;
  for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; d += `${r2(a[0])} ${r2(a[1])} ${r2((a[0] + b[0]) / 2)} ${r2((a[1] + b[1]) / 2)} `; }
  return d + 'Z';
};
export const triples = (pts) => { const o = []; for (let i = 0; i < pts.length; i += 3) o.push([pts[i], pts[i + 1], pts[i + 2]]); return o; };

export const HOLDS = {
  auto: 'Arrow that follows my stroke', straight: 'Straight arrow', curve: 'Curved arrow', elbow: 'Angled arrow', both: 'Two-way arrow', line: 'Line without a head', keep: 'My own stroke with an arrowhead', off: 'Do nothing',
};
// What a stroke turns into when the pen rests at its end: a line item, a tidied shape, or the stroke itself with a head.
export function held(ps, how) {
  const a = ps[0], z = ps.at(-1), L = Math.hypot(z[0] - a[0], z[1] - a[1]); let len = 0, hi = 0, lo = 0;
  for (let k = 1; k < ps.length; k++) len += Math.hypot(ps[k][0] - ps[k - 1][0], ps[k][1] - ps[k - 1][1]);
  if (len < 24 || how === 'off') return null;
  if (how === 'auto' && L < len * 0.35) { const pts = recognise(ps); return pts ? { pts } : { tip: true }; }
  if (how === 'keep' || L < 12) return { tip: true };
  // How far the stroke bows to each side of the straight line between its ends.
  for (const p of ps) { const d = ((p[1] - a[1]) * (z[0] - a[0]) - (p[0] - a[0]) * (z[1] - a[1])) / L; hi = Math.max(hi, d); lo = Math.min(lo, d); }
  const bow = (hi > -lo ? hi : lo) / L, other = Math.min(hi, -lo) / L, straight = Math.abs(bow) < 0.07;
  if (how === 'auto' && !straight && (other > 0.08 || Math.abs(bow) > 0.75)) return { tip: true }; // waves and loops keep their own path
  const route = how === 'elbow' ? 'elbow' : how === 'straight' || (how !== 'curve' && straight) ? 'straight' : 'curve';
  return { line: { route, ...(route === 'curve' && { bend: r2(Math.abs(bow) < 0.03 ? 0.2 : Math.max(-0.9, Math.min(0.9, bow))) }), ...(how !== 'line' && { end: 'arrow' }), ...(how === 'both' && { start: 'arrow' }) } };
}
// Arrowhead for a freehand stroke, pointing the way its last stretch runs.
function tipPath(ps, z) {
  const e = ps.at(-1), k = tipSize(z); let b = ps[0];
  for (let n = ps.length - 1; n >= 0; n--) if (Math.hypot(ps[n][0] - e[0], ps[n][1] - e[1]) > k * 0.9) { b = ps[n]; break; }
  const d = Math.hypot(e[0] - b[0], e[1] - b[1]) || 1, x = (e[0] - b[0]) / d, y = (e[1] - b[1]) / d, P = (u, v) => `${r2(e[0] + x * u * k - y * v * k)} ${r2(e[1] + y * u * k + x * v * k)}`;
  return `M${P(0.75, 0)}L${P(-0.6, 0.62)}L${P(-0.6, -0.62)}Z`;
}
const tipSize = (z) => 7 + z * 2.2;

export function inkPath(i) {
  if (i.d) return i.d;
  if (i.tip) return inkPath({ ...i, tip: false }) + tipPath(triples(i.pts), i.size);
  const ps = triples(i.pts), z = i.size;
  if (i.tool === 'reed') {
    // A flat nib at a fixed angle: sweep a line segment along the stroke.
    const a = ((i.angle ?? 40) * Math.PI) / 180, nx = (Math.cos(a) * z) / 2, ny = (-Math.sin(a) * z) / 2, t = Math.max(0.6, z * 0.06);
    let d = '';
    const q = ps.length === 1 ? [ps[0], [ps[0][0] + 0.1, ps[0][1] + 0.1, 0.5]] : ps;
    for (let k = 1; k < q.length; k++) {
      const [x0, y0] = q[k - 1], [x1, y1] = q[k];
      let quad = [[x0 - nx, y0 - ny], [x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny]];
      if ((x1 - x0) * ny - (y1 - y0) * nx > 0) quad.reverse();
      d += 'M' + quad.map((p) => `${r2(p[0])} ${r2(p[1])}`).join('L') + 'Z';
    }
    const [ex, ey] = q[0];
    return d + `M${r2(ex - nx - t)} ${r2(ey - ny)}L${r2(ex + nx)} ${r2(ey + ny - t)}L${r2(ex + nx + t)} ${r2(ey + ny)}L${r2(ex - nx)} ${r2(ey - ny + t)}Z`;
  }
  const real = i.pressure, opt = {
    pen: { thinning: real ? 0.35 : 0, smoothing: 0.6, streamline: 0.35 },
    fountain: { thinning: 0.72, smoothing: 0.6, streamline: 0.4, start: { taper: z * 1.5 }, end: { taper: z * 2.5 } },
    marker: { thinning: 0, smoothing: 0.6, streamline: 0.4 },
    pencil: { thinning: real ? 0.5 : 0.25, smoothing: 0.4, streamline: 0.25 },
    crayon: { thinning: real ? 0.35 : 0.1, smoothing: 0.4, streamline: 0.25 },
    water: { thinning: 0.35, smoothing: 0.7, streamline: 0.5 },
  }[i.tool] || {};
  return outline(getStroke(ps, { size: z, simulatePressure: !real, last: true, ...opt }));
}

// Pack raw world points into an ink item.
export function inkItem(ps, o) {
  const pad = o.tip ? tipSize(o.size) : o.size / 2 + 1, b = boundsOf(ps.map((p) => ({ x: p[0], y: p[1] })));
  const x = b.x - pad, y = b.y - pad, w = b.w + pad * 2, H = b.h + pad * 2;
  return { type: 'ink', ...o, x, y, w, h: H, vw: w, vh: H, r: 0, pts: ps.flatMap((p) => [r2(p[0] - x), r2(p[1] - y), Math.round(p[2] * 1000) / 1000]) };
}
// Stroke points in world space (rotation and scaling applied).
export function inkWorld(i, toWorld) {
  return triples(i.pts || []).map(([x, y, p]) => { const q = toWorld(i, (x / i.vw) * i.w, (y / i.vh) * i.h); return [q.x, q.y, p]; });
}

// Takes the shake out of a hand-drawn line: every point moves toward the average of its close neighbors, but never far, so
// curves, corners and the lean of a line stay as they were drawn. `reach` is how wide it looks, in the units of the points.
export function smoothed(ps, reach) {
  if (!(reach > 0) || ps.length < 5) return ps;
  const at = [0]; for (let k = 1; k < ps.length; k++) at.push(at[k - 1] + Math.hypot(ps[k][0] - ps[k - 1][0], ps[k][1] - ps[k - 1][1]));
  const len = at.at(-1), most = reach * 0.7;
  return ps.map((p, k) => {
    const g = Math.min(reach, at[k] / 2, (len - at[k]) / 2); if (g < reach * 0.05) return p; // both ends stay where they are
    let X = 0, Y = 0, W = 0; const add = (n) => { const d = (at[n] - at[k]) / g, w = Math.exp(-d * d / 2) * ((at[Math.min(n + 1, at.length - 1)] - at[Math.max(n - 1, 0)]) || 1e-6); X += ps[n][0] * w; Y += ps[n][1] * w; W += w; };
    for (let n = k; n >= 0 && at[k] - at[n] < g * 2.5; n--) add(n); for (let n = k + 1; n < ps.length && at[n] - at[k] < g * 2.5; n++) add(n);
    const dx = X / W - p[0], dy = Y / W - p[1], d = Math.hypot(dx, dy), s = d > most ? most / d : 1; return [p[0] + dx * s, p[1] + dy * s, p[2]];
  });
}
export function thin(ps, tol) {
  if (ps.length < 3) return ps;
  const keep = new Uint8Array(ps.length); keep[0] = keep[ps.length - 1] = 1;
  const st = [[0, ps.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let m = 0, mi = 0;
    const [ax, ay] = ps[a], dx = ps[b][0] - ax, dy = ps[b][1] - ay, L = Math.hypot(dx, dy);
    for (let k = a + 1; k < b; k++) { const d = L ? Math.abs((ps[k][0] - ax) * dy - (ps[k][1] - ay) * dx) / L : Math.hypot(ps[k][0] - ax, ps[k][1] - ay); if (d > m) { m = d; mi = k; } }
    if (m > tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return ps.filter((_, k) => keep[k]);
}

// Pixel eraser: the runs of a stroke that stay outside the eraser circle.
export function cut(ps, c, r) {
  const dense = [];
  ps.forEach((p, k) => {
    if (k) { const q = ps[k - 1], n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / Math.max(1, r / 3)); for (let j = 1; j < n; j++) dense.push([q[0] + ((p[0] - q[0]) * j) / n, q[1] + ((p[1] - q[1]) * j) / n, q[2] + ((p[2] - q[2]) * j) / n]); }
    dense.push(p);
  });
  const runs = [[]]; let hit = false;
  for (const p of dense) if (Math.hypot(p[0] - c.x, p[1] - c.y) < r) { hit = true; if (runs.at(-1).length) runs.push([]); } else runs.at(-1).push(p);
  return hit ? runs.filter((q) => q.length > 1).map((q) => thin(q, 0.3)) : null;
}
export function near(ps, c, r) {
  for (let k = 0; k < ps.length; k++) {
    const [x, y] = ps[k];
    if (Math.hypot(x - c.x, y - c.y) < r) return true;
    if (k) { const [a, b] = ps[k - 1], dx = x - a, dy = y - b, L = dx * dx + dy * dy; if (L) { const t = clamp(((c.x - a) * dx + (c.y - b) * dy) / L, 0, 1); if (Math.hypot(a + t * dx - c.x, b + t * dy - c.y) < r) return true; } }
  }
  return false;
}

// Snap a hand-drawn stroke to a line, oval, rectangle, triangle or polygon.
export function recognise(ps) {
  if (ps.length < 4) return null;
  const P = ps.map((p) => ({ x: p[0], y: p[1] })), b = boundsOf(P), D = Math.hypot(b.w, b.h);
  let len = 0; for (let k = 1; k < P.length; k++) len += dist(P[k], P[k - 1]);
  if (D < 12) return null;
  const a = P[0], z = P.at(-1), mk = (q) => q.map((p) => [p.x, p.y, 0.5]);
  const dense = (q) => { const o = []; q.forEach((p, k) => { if (k) { const u = q[k - 1], n = Math.max(1, Math.round(dist(p, u) / 6)); for (let j = 1; j <= n; j++) o.push({ x: u.x + ((p.x - u.x) * j) / n, y: u.y + ((p.y - u.y) * j) / n }); } else o.push(p); }); return o; };
  if (dist(a, z) / len > 0.93) {
    const e = { ...z }; if (Math.abs(z.y - a.y) < D * 0.06) e.y = a.y; else if (Math.abs(z.x - a.x) < D * 0.06) e.x = a.x;
    return mk(dense([a, e]));
  }
  if (dist(a, z) > D * 0.25) return null;
  let area = 0; P.forEach((p, k) => { const q = P[(k + 1) % P.length]; area += p.x * q.y - q.x * p.y; }); area = Math.abs(area / 2);
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  let err = 0; for (const p of P) err += Math.abs(Math.hypot((p.x - cx) / (b.w / 2), (p.y - cy) / (b.h / 2)) - 1);
  err /= P.length;
  let c = thin([...ps, ps[0]], D * 0.075).slice(0, -1).map((p) => ({ x: p[0], y: p[1] }));
  while (c.length > 3 && dist(c[0], c.at(-1)) < D * 0.18) c.pop();
  const oval = () => { const w = Math.abs(b.w - b.h) < D * 0.09 ? (b.w + b.h) / 2 : b.w, H = w === b.w ? b.h : w; return mk(Array.from({ length: 65 }, (_, k) => ({ x: cx + (w / 2) * Math.cos((k / 64) * Math.PI * 2), y: cy + (H / 2) * Math.sin((k / 64) * Math.PI * 2) }))); };
  if (err < 0.09 && (c.length > 4 || err < 0.06)) return oval();
  if (c.length === 4 && area / (b.w * b.h) > 0.82) { const q = [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y }, { x: b.x + b.w, y: b.y + b.h }, { x: b.x, y: b.y + b.h }]; return mk(dense([...q, q[0]])); }
  if (c.length >= 3 && c.length <= 6) {
    let peri = 0; c.forEach((p, k) => (peri += dist(p, c[(k + 1) % c.length])));
    if (Math.abs(peri - len) / len < 0.12) return mk(dense([...c, c[0]]));
  }
  return err < 0.16 ? oval() : null;
}

// Fill tool: rasterise what is on screen, flood from the click, trace the edge.
// `paint(ctx)` draws the strokes as opaque ink. Returns path data in canvas pixels, or null.
export function floodPath(w, h, x, y, paint) {
  const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d', { willReadFrequently: true });
  paint(g);
  const px = g.getImageData(0, 0, w, h).data, on = new Uint8Array(w * h), st = [Math.floor(y) * w + Math.floor(x)];
  if (px[st[0] * 4 + 3] > 110) return null;
  while (st.length) {
    const p = st.pop(); if (on[p] || px[p * 4 + 3] > 110) continue;
    const X = p % w, Y = (p / w) | 0;
    if (!X || !Y || X === w - 1 || Y === h - 1) return null; // leaked out: not enclosed
    on[p] = 1; st.push(p - 1, p + 1, p - w, p + w);
  }
  // Grow two pixels so the fill tucks under the ink.
  for (let n = 0; n < 2; n++) { const add = []; for (let p = w; p < on.length - w; p++) if (!on[p] && (on[p - 1] || on[p + 1] || on[p - w] || on[p + w])) add.push(p); for (const p of add) on[p] = 1; }
  // Walk the pixel borders, keeping the inside on the right.
  const at = (X, Y) => X >= 0 && Y >= 0 && X < w && Y < h && on[Y * w + X], next = new Map(), W = w + 1;
  const add = (a, b) => (next.get(a) ? next.get(a).push(b) : next.set(a, [b]));
  for (let Y = 0; Y < h; Y++) for (let X = 0; X < w; X++) if (at(X, Y)) {
    const p = Y * W + X;
    if (!at(X, Y - 1)) add(p, p + 1); if (!at(X + 1, Y)) add(p + 1, p + 1 + W); if (!at(X, Y + 1)) add(p + 1 + W, p + W); if (!at(X - 1, Y)) add(p + W, p);
  }
  let d = '';
  while (next.size) {
    const s0 = next.keys().next().value; let p = s0; const loop = [];
    do { const q = next.get(p), n = q.pop(); if (!q.length) next.delete(p); loop.push([p % W, (p / W) | 0]); p = n; } while (p !== s0 && next.has(p));
    if (loop.length < 8) continue;
    const half = loop.length >> 1, t = [...thin(loop.slice(0, half + 1), 0.9), ...thin([...loop.slice(half), loop[0]], 0.9).slice(1, -1)];
    d += 'M' + t.map((q) => q.join(' ')).join('L') + 'Z';
  }
  return d || null;
}
