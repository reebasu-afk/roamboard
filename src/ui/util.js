import ICONS from './gen/icons.json';

export const uid = () => {
  const b = crypto.getRandomValues(new Uint8Array(9));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_');
};
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const r2 = (n) => Math.round(n * 100) / 100;
export const isMac = false;

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') { if (typeof v === 'string') el.style.cssText = v; else for (const [p, q] of Object.entries(v)) if (q != null) p.startsWith('--') ? el.style.setProperty(p, q) : (el.style[p] = q); }
    else if (k === 'data') Object.assign(el.dataset, v);
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list' && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(9).filter((c) => c != null && c !== false));
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
export function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) if (v != null && v !== false) el.setAttribute(k, v);
  el.append(...kids.flat(9).filter(Boolean));
  return el;
}
export const icon = (name, size = 20) => s('svg', { viewBox: '0 0 256 256', width: size, height: size, class: 'ic', 'aria-hidden': 'true' }, s('path', { d: ICONS[name.replace(/^i:/, '')], fill: 'currentColor' }));

export function btn({ ic, label, title, onclick, cls = '', on, disabled, key, ...rest }) {
  const tip = title || label;
  return h('button', { type: 'button', class: `btn ${cls} ${on ? 'on' : ''}`, 'aria-label': tip, title: key ? `${tip} (${key})` : (ic && !label) || (title && title !== label) ? tip : null, 'aria-pressed': on == null ? null : String(!!on), disabled, onclick, ...rest }, ic && icon(ic), label && h('span', {}, label));
}

/* ---------- geometry ---------- */
export const rot = (x, y, deg) => {
  if (!deg) return { x, y };
  const a = (deg * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a);
  return { x: x * c - y * n, y: x * n + y * c };
};
export const center = (i) => ({ x: i.x + i.w / 2, y: i.y + i.h / 2 });
export const toWorld = (i, lx, ly) => { const c = center(i), p = rot(lx - i.w / 2, ly - i.h / 2, i.r); return { x: c.x + p.x, y: c.y + p.y }; };
export const toLocal = (i, x, y) => { const c = center(i), p = rot(x - c.x, y - c.y, -(i.r || 0)); return { x: p.x + i.w / 2, y: p.y + i.h / 2 }; };
export function aabb(i) {
  if (!i.r) return { x: i.x, y: i.y, w: i.w, h: i.h };
  const ps = [[0, 0], [i.w, 0], [i.w, i.h], [0, i.h]].map(([a, b]) => toWorld(i, a, b));
  return boundsOf(ps);
}
export function boundsOf(ps) {
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
  for (const p of ps) { x = Math.min(x, p.x); y = Math.min(y, p.y); X = Math.max(X, p.x); Y = Math.max(Y, p.y); }
  return { x, y, w: X - x, h: Y - y };
}
export function union(rs) {
  if (!rs.length) return null;
  let x = Infinity, y = Infinity, X = -Infinity, Y = -Infinity;
  for (const q of rs) { x = Math.min(x, q.x); y = Math.min(y, q.y); X = Math.max(X, q.x + q.w); Y = Math.max(Y, q.y + q.h); }
  return { x, y, w: X - x, h: Y - y };
}
export const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
export const inside = (o, i) => i.x >= o.x && i.y >= o.y && i.x + i.w <= o.x + o.w && i.y + i.h <= o.y + o.h;
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
// Give an item a new local bounding box without moving its pixels, rotation included.
export function rebox(i, lb) {
  const c = toWorld(i, lb.x + lb.w / 2, lb.y + lb.h / 2);
  return { x: c.x - lb.w / 2, y: c.y - lb.h / 2, w: lb.w, h: lb.h };
}

/* ---------- colour ---------- */
export const NOTE_COLORS = ['#e6bb5e', '#93b79e', '#dc8468', '#5d99a0', '#e8d9b8', '#fbfaf6', '#d6c9b2', '#2a2a29', '#6f6f6b', '#86725b', '#6a7062', '#64707a'];
export const COLORS = ['auto', '#2a2a29', '#6f6f6b', '#a9a9a4', '#ffffff', '#d9d2c3', '#d3b36a', '#c98a4b', '#b5574a', '#8a6a50', '#7f8f6a', '#5f8583', '#5f7894', '#7d6b8f'];
export const SOFT = ['#efece5', '#e2ddd2', '#d8d8d4', '#e6d3cb', '#ead9b8', '#d5dac9', '#cfdad9', '#d3dae2'];
export const css = (c) => (c === 'auto' ? 'var(--ink)' : c === 'none' || !c ? 'none' : c);
export const isColor = (c) => c === 'auto' || c === 'none' || /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c);
export function lum(c) {
  if (!/^#/.test(c || '')) return 1;
  const v = [1, 3, 5].map((k) => { const n = parseInt(c.slice(k, k + 2), 16) / 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
}
// 'auto' text follows what it sits on.
export function inkOn(fill, op = 1) {
  if (!fill || fill === 'none' || op < 0.5) return 'var(--ink)';
  if (fill === 'auto') return 'var(--paper)';
  return lum(fill) > 0.3 ? '#232322' : '#fbfaf6';
}

/* ---------- rich text ---------- */
const TAGS = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'BR', 'DIV', 'P', 'SPAN', 'UL', 'OL', 'LI', 'A', 'FONT', 'SUB', 'SUP']);
const STYLES = ['color', 'font-family', 'font-size', 'font-weight', 'font-style', 'text-decoration', 'text-decoration-line', 'text-align', 'list-style-type'];
const DROP = new Set(['SCRIPT', 'STYLE', 'TEMPLATE', 'NOSCRIPT', 'IFRAME', 'OBJECT', 'SVG', 'MATH', 'TITLE', 'HEAD', 'META', 'LINK']);
// Only an allow-list of tags and styles survives. Used on paste, import and
// everything that arrives from another person.
export function clean(html, { styles = true } = {}) {
  if (!html) return '';
  const src = new DOMParser().parseFromString(String(html), 'text/html').body;
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) to.append(n.data);
      else if (n.nodeType === 1) {
        const tag = n.tagName.toUpperCase();
        if (DROP.has(tag)) continue;
        if (!TAGS.has(tag)) { walk(n, to); if (/^(H[1-6]|TR|SECTION|ARTICLE)$/.test(tag)) to.append(document.createElement('br')); continue; }
        const el = document.createElement(tag);
        if (tag === 'A') { const u = safeUrl(n.getAttribute('href')); if (u) el.setAttribute('href', u); }
        if (tag === 'FONT') { const c = n.getAttribute('color'); if (/^#[0-9a-f]{6}$/i.test(c || '')) el.style.color = c; }
        if (styles) for (const k of STYLES) {
          const v = n.style.getPropertyValue(k);
          if (v && !/url|expression|\\/i.test(v) && !(k === 'font-size' && !/^[\d.]+em$/.test(v))) el.style.setProperty(k, v);
        }
        walk(n, el);
        to.append(el);
      }
    }
  };
  const out = document.createElement('div');
  walk(src, out);
  return out.innerHTML;
}
export function safeUrl(u) {
  try { const x = new URL(String(u)); return /^(https?|mailto):$/.test(x.protocol) ? x.href : null; } catch { return null; }
}
export function plain(html) {
  if (!html) return '';
  const d = new DOMParser().parseFromString(String(html).replace(/<(br|\/div|\/p|\/li)\b[^>]*>/gi, '$&\n'), 'text/html');
  return d.body.textContent.replace(/\n{2,}/g, '\n').trim();
}
export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const debounce = (fn, ms) => {
  let t;
  const f = (...a) => { clearTimeout(t); t = setTimeout(() => { t = 0; fn(...a); }, ms); };
  f.flush = () => { if (t) { clearTimeout(t); t = 0; fn(); } };
  f.cancel = () => { clearTimeout(t); t = 0; };
  return f;
};
export const assetUrl = (name) => `roam://app/asset/${name}`;
export const extOf = (n) => (/\.([a-z0-9]{1,8})$/i.exec(n || '')?.[1] || '').toLowerCase();
export function ago(t) {
  const d = Date.now() - t, day = 864e5;
  if (d < 6e4) return 'Just now';
  if (d < 36e5) return `${Math.floor(d / 6e4)} min ago`;
  const a = new Date(t), b = new Date();
  if (a.toDateString() === b.toDateString()) return a.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d < 6 * day) return a.toLocaleDateString([], { weekday: 'long' });
  return a.toLocaleDateString([], { month: 'short', day: 'numeric', year: a.getFullYear() === b.getFullYear() ? undefined : 'numeric' });
}
