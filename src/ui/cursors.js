// A pointer for every tool. Pens show a round tip in their own size and color.
import { PENS } from './ink.js';

const url = (w, h, hx, hy, body, back = 'crosshair') => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}") ${Math.round(hx)} ${Math.round(hy)}, ${back}`;
// Dark line on a light halo, so it reads on every board color.
const two = (d, w = 1.7, fill = 'none') => `<g fill="${fill}" stroke-linecap="round" stroke-linejoin="round"><path d="${d}" stroke="#fff" stroke-width="${w + 2.4}"/><path d="${d}" stroke="#1d1d1c" stroke-width="${w}"/></g>`;
const PLUS = 'M9 2V16M2 9H16';
const small = { rect: 'M18 18H29V28H18Z', ellipse: 'M23.5 17.5a5.6 5.6 0 1 0 .01 0Z', line: 'M18 28L29 18', arrow: 'M18 28L29 18M22.5 18H29V24.5', table: 'M17 18H30V28H17ZM17 23H30M23.5 18V28', shape: 'M23.5 17L30 28H17Z' };

export const BIG = 62; // wider than this, the browser refuses the image and the board draws the ring instead
export const ERASER = [6, 12, 22, 40, 70];
export function ring(px, color, op = 1, squash) {
  const d = Math.max(4, Math.min(px, BIG * 2)), n = Math.max(Math.ceil(d) + 6, 20), c = n / 2, turn = squash != null ? ` transform="rotate(${-squash} ${c} ${c})"` : '', el = (r, x) => `<ellipse cx="${c}" cy="${c}" rx="${r}" ry="${squash != null ? Math.max(1.5, r * 0.22) : r}"${turn} ${x}/>`;
  return url(n, n, c, c, el(d / 2, `fill="${color}" fill-opacity="${op}"`) + el(d / 2 + 1.6, 'fill="none" stroke="#fff" stroke-opacity=".9" stroke-width="1.3"') + el(d / 2 + 0.6, 'fill="none" stroke="#1d1d1c" stroke-opacity=".85" stroke-width="1"')
    + (d < 10 || squash != null ? `<circle cx="${c}" cy="${c}" r="${n / 2 - 2}" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="2.2"/><circle cx="${c}" cy="${c}" r="${n / 2 - 2}" fill="none" stroke="#1d1d1c" stroke-opacity=".8" stroke-width="1"/>` : '')); // fine tips get a second ring, to stay easy to find
}
const hollow = (r) => { const n = Math.ceil(r * 2) + 6, c = n / 2; return url(n, n, c, c, `<circle cx="${c}" cy="${c}" r="${r}" fill="#fff" fill-opacity=".22" stroke="#fff" stroke-width="3"/><circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#1d1d1c" stroke-width="1.3"/>`); };

// `auto` is what the automatic color looks like on this board.
export function inkCursor(st, auto) {
  const t = st.tool, p = PENS[t];
  if (t === 'eraser') { const r = st.erase === 'object' ? 5 : ERASER[st.sizes.eraser ?? 1]; return r > BIG ? 'none' : hollow(r); }
  if (t === 'lasso') return url(32, 32, 7, 25, `<path d="M7 25c-3-3-3-8 2-13s14-6 17-1-2 11-9 12-10-1-10 2Z" fill="none" stroke="#fff" stroke-width="4"/><path d="M7 25c-3-3-3-8 2-13s14-6 17-1-2 11-9 12-10-1-10 2Z" fill="none" stroke="#1d1d1c" stroke-width="1.6" stroke-dasharray="3.4 2.6"/><circle cx="7" cy="25" r="2.6" fill="#1d1d1c" stroke="#fff" stroke-width="1.4"/>`);
  const color = !st.color || st.color === 'auto' ? auto : st.color.slice(0, 7);
  if (t === 'fill') return url(32, 32, 5, 26, two('M14 5L25 16L16 25Q14 27 12 25L7 20Q5 18 7 16L16 7', 1.7, '#fff') + `<path d="M7.5 17.5H23.4L16 25Q14 27 12 25L7 20Q6 18.6 7.5 17.5Z" fill="${color}"/><path d="M5 26q-3-4 0-7q3 3 0 7Z" fill="${color}" stroke="#1d1d1c" stroke-width=".9"/>`);
  return ring(p.sizes[st.sizes[t] ?? 1], color, Math.max(0.35, (st.op ?? 1) * p.op), t === 'reed' ? st.angle : null);
}
export function placeCursor(kind, fill) {
  if (kind === 'text') return url(32, 32, 9, 13, two('M5 3H8Q9 3 9 5V21Q9 23 8 23H5M13 3H10Q9 3 9 5V21Q9 23 10 23H13', 1.5) + two('M18 20H28M23 20V29', 1.8), 'text');
  if (kind === 'note') return url(32, 32, 4, 4, `<path d="M4 4H26V19L19 26H4Z" fill="${fill}" stroke="#fff" stroke-width="3.4" stroke-linejoin="round"/><path d="M4 4H26V19L19 26H4Z" fill="${fill}" stroke="#1d1d1c" stroke-width="1.3" stroke-linejoin="round"/><path d="M26 19H19V26Z" fill="#0003" stroke="#1d1d1c" stroke-width="1.1" stroke-linejoin="round"/>`);
  return url(32, 32, 9, 9, two(PLUS, 1.4) + two(small[kind] || small.shape, 1.5));
}
export const penCursor = url(32, 32, 4, 4, two('M4 4L8 20L15 27L27 15L20 8Z', 1.5, '#fff') + '<path d="M4 4L14 14" stroke="#1d1d1c" stroke-width="1.4"/><circle cx="15.5" cy="15.5" r="2" fill="#1d1d1c"/>');
