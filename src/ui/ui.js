// Popovers, menus, dialogs, toasts.
import { glass, glide } from './glass.js';
import { h, icon, btn, clamp, COLORS, SOFT, NOTE_COLORS, css } from './util.js';

let pops = [];
export const popOpen = () => pops.length > 0;
export function closePops(from = 0) { for (const p of pops.splice(from).reverse()) { p.el.remove(); p.anchor?.classList?.remove('open'); p.onclose?.(); } }
function put(el, r, side) {
  document.body.append(el);
  const w = el.offsetWidth, H = el.offsetHeight, W = innerWidth, V = innerHeight, m = 8; let x, y;
  if (side === 'right') { x = r.right + 6; y = r.top - 6; if (x + w > W - m) x = r.left - w - 6; }
  else if (side === 'left') { x = r.left - w - 8; y = r.top - 6; if (x < m) x = r.right + 8; }
  else if (side === 'up') { x = r.left + r.width / 2 - w / 2; y = r.top - H - 8; if (y < m) y = r.bottom + 8; }
  else if (side === 'at') { x = r.left; y = r.top; if (x + w > W - m) x -= w; if (y + H > V - m) y = Math.max(m, V - m - H); }
  else { x = side === 'end' ? r.right - w : side === 'start' ? r.left : r.left + r.width / 2 - w / 2; y = r.bottom + 8; if (y + H > V - m && r.top - H - 8 > m) y = r.top - H - 8; }
  el.style.left = clamp(x, m, Math.max(m, W - w - m)) + 'px'; el.style.top = clamp(y, m, Math.max(m, V - H - m)) + 'px';
  el.style.transformOrigin = `${clamp(r.left + r.width / 2 - el.offsetLeft, 0, w)}px ${clamp(r.top + r.height / 2 - el.offsetTop, 0, H)}px`; // it grows out of whatever opened it
}
export function pop(anchor, content, { side, cls = '', onclose, level = 0, label } = {}) {
  const same = pops[level]?.anchor === anchor && anchor instanceof Element; closePops(level); if (same) return null;
  const el = glass(h('div', { class: 'pop ' + cls, role: 'dialog', 'aria-label': label }, h('div', { class: 'in' }, content)), true);
  put(el, anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, top: anchor.y, right: anchor.x, bottom: anchor.y, width: 0, height: 0 }, anchor instanceof Element ? side : side || 'at');
  if (anchor instanceof Element) anchor.classList.add('open');
  pops.push({ el, anchor, onclose }); return el;
}
// items: '-', { l, k, run, on, off, ic, sub }
export function menu(anchor, items, { side, level = 0 } = {}) {
  const el = h('div', { class: 'menu', role: 'menu' });
  const clean = items.filter(Boolean).filter((x, i, a) => x !== '-' || (i && i < a.length - 1 && a[i - 1] !== '-'));
  for (const it of clean) {
    if (it === '-') { el.append(h('hr')); continue; }
    if (it.head) { el.append(h('div', { class: 'mhead' }, it.head)); continue; }
    const b = h('button', { type: 'button', role: it.on != null ? 'menuitemcheckbox' : 'menuitem', 'aria-checked': it.on != null ? String(!!it.on) : null, 'aria-haspopup': it.sub ? 'menu' : null, disabled: it.off, class: it.danger ? 'danger' : '' }, h('i', { class: 'mk' }, it.on ? icon('i:check', 15) : it.ic ? icon(it.ic, 16) : null), h('span', { style: it.style }, it.l), it.k && h('kbd', {}, it.k), it.sub && icon('i:caret-right', 13));
    const sub = () => { closePops(level + 1); menu(b, typeof it.sub === 'function' ? it.sub() : it.sub, { side: 'right', level: level + 1 }); };
    b.addEventListener('pointerenter', () => { if (it.off) return; b.focus({ preventScroll: true }); glide(el, b, { quick: true }); it.sub ? sub() : closePops(level + 1); });
    b.addEventListener('click', () => { if (it.sub) return sub(); closePops(); it.run?.(); });
    b.addEventListener('focus', () => glide(el, b, { quick: true })); el.append(b);
  }
  el.addEventListener('pointerleave', () => { if (el.contains(document.activeElement) && !el.querySelector('.open')) document.activeElement.blur(); if (!el.querySelector('.open')) glide(el, null); });
  el.addEventListener('pointerdown', (e) => e.preventDefault());
  el.addEventListener('keydown', (e) => {
    const all = [...el.querySelectorAll('button:not(:disabled)')], n = all.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') all[(n + 1) % all.length]?.focus(); else if (e.key === 'ArrowUp') all[(n - 1 + all.length) % all.length]?.focus();
    else if (e.key === 'ArrowRight') { if (document.activeElement.getAttribute('aria-haspopup')) { document.activeElement.click(); pops.at(-1).el.querySelector('button')?.focus(); } }
    else if (e.key === 'ArrowLeft' && level) { const a = pops[level].anchor; closePops(level); a.focus(); } else if (e.key === 'Escape') closePops(level); else if (e.key !== 'Enter' && e.key !== ' ') return;
    if (e.key !== 'Enter' && e.key !== ' ') e.preventDefault(); e.stopPropagation();
  });
  const p = pop(anchor, el, { side, cls: 'pmenu', level }); return p;
}
export function toast(text, ms = 3200) {
  document.querySelector('.toast')?.remove(); const t = glass(h('div', { class: 'toast', role: 'status' }, text), true); document.body.append(t); setTimeout(() => t.remove(), ms);
}
export function dialog({ title, body, cls = '', actions = [{ label: 'OK', primary: true }], onclose }) {
  closePops();
  const d = glass(h('dialog', { class: 'dlg ' + cls, 'aria-label': title }, h('div', { class: 'in' }, h('h2', {}, title), body, h('footer', {}, actions.map((a) => btn({ label: a.label, cls: a.danger ? 'solid red' : a.primary ? 'solid' : 'line', onclick: async () => { if ((await a.run?.()) !== false) d.close(); } }))))), true);
  d.addEventListener('close', () => { d.remove(); onclose?.(); });
  d.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); d.querySelector('footer .solid')?.click(); } });
  document.body.append(d); d.showModal(); const f = d.querySelector('input,textarea'); if (f) { f.focus(); f.select?.(); } return d;
}
export const ask = ({ title, value = '', label, ok = 'Save', placeholder, multi, hint }) => new Promise((res) => {
  const f = h(multi ? 'textarea' : 'input', { placeholder, 'aria-label': label || title, rows: multi ? 4 : null }); f.value = value; let out = null;
  dialog({ title, body: h('div', {}, hint && h('p', { class: 'hint' }, hint), f), actions: [{ label: 'Cancel' }, { label: ok, primary: true, run: () => { out = f.value; } }], onclose: () => res(out) });
});
export const confirm = ({ title, text, ok, danger }) => new Promise((res) => { let v = false; dialog({ title, body: h('p', {}, text), actions: [{ label: 'Cancel' }, { label: ok, primary: true, danger, run: () => { v = true; } }], onclose: () => res(v) }); });

export function swatches(cur, pick, { none, note, soft = true, auto = true } = {}) {
  const sw = (c, l) => h('button', { type: 'button', class: 'sw' + (c === cur ? ' on' : '') + (c === 'none' ? ' none' : ''), style: { '--c': css(c) }, title: l || c, 'aria-label': l || c, onclick: () => pick(c) });
  const names = { auto: 'Automatic', '#ffffff': 'White' };
  const custom = h('input', { type: 'color', value: /^#/.test(cur || '') ? cur.slice(0, 7) : '#86725b', 'aria-label': 'Custom color', oninput: () => pick(custom.value, true) });
  return h('div', { class: 'sws' }, note ? NOTE_COLORS.map((c) => sw(c)) : [none && sw('none', 'None'), ...COLORS.slice(auto ? 0 : 1).map((c) => sw(c, names[c])), ...(soft ? SOFT.map((c) => sw(c)) : [])], h('label', { class: 'sw custom', title: 'Custom color' }, icon('i:eyedropper', 15), custom));
}
export function slider(label, v, { min = 0, max = 100, step = 1, unit = '', on }) {
  const out = h('output', {}, Math.round(v * 10) / 10 + unit), r = h('input', { type: 'range', min: String(min), max: String(max), step: String(step), 'aria-label': label, oninput: () => { out.textContent = r.value + unit; on(+r.value); } }); r.value = v; return h('label', { class: 'slide' }, h('span', {}, label), r, out);
}
// Panels are drawn again after every change, so the new control picks up where the highlight of the old one was.
let segFrom = null;
export const seg = (opts, cur, pick) => {
  const k = opts.map((o) => o.v).join(), bs = opts.map((o, n) => btn({ ic: o.ic, label: o.l, title: o.t || o.l, key: o.k, on: o.v === cur, onclick: () => { segFrom = { k, n: opts.findIndex((x) => x.v === cur) }; setTimeout(() => { segFrom = null; }, 60); pick(o.v); } })), el = h('div', { class: 'seg', role: 'group' }, bs);
  const was = segFrom?.k === k ? bs[segFrom.n] : null, on = bs[opts.findIndex((o) => o.v === cur)]; new ResizeObserver((_e, r) => { if (!el.offsetWidth) return; glide(el, on, { from: el._at ? null : was }); }).observe(el); return el;
};
