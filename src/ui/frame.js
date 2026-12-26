// Minimize, maximize and close, as one glass pill in the corner. A highlight follows the mouse from button to button.
import { btn, h } from './util.js';
import { glass, glide } from './glass.js';

export function windowButtons() {
  const run = (what) => window.roam.win(what).then(show), B = (ic, title, what) => btn({ ic, title, tabIndex: -1, onclick: () => run(what), 'data-w': what });
  const box = h('div', { class: 'win', role: 'group', 'aria-label': 'Window' }); let big;
  const show = (s) => {
    if (!s) return; document.documentElement.classList.toggle('fullscreen', s.full); document.documentElement.classList.toggle('maximized', s.max); if (big === s.max) return; big = s.max;
    box.replaceChildren(B('i:minus', 'Minimize', 'minimize'), big ? B('i:arrows-in-simple', 'Restore', 'maximize') : B('i:arrows-out-simple', 'Maximize', 'maximize'), B('i:x', 'Close', 'close')); at = null; box.classList.remove('hot');
  };
  // By position, because an open dialog takes the mouse away from everything outside it.
  const hit = (e) => { const r = box.getBoundingClientRect(), more = big ? 14 : 0; if (!r.width || e.clientX < r.left || e.clientX > r.right + more || e.clientY < r.top - more || e.clientY > r.bottom) return null; return box.querySelectorAll('.btn')[Math.max(0, Math.min(2, Math.floor((e.clientX - r.left - 5) / 44)))]; };
  let at = null; const over = (b) => {
    if (b === at) return; at?.classList.remove('at'); if (!at) box._at = null; at = b; box.classList.toggle('hot', !!b); if (!b) return;
    b.classList.add('at'); box.classList.toggle('bad', b.dataset.w === 'close'); glide(box, b, { drop: true });
  };
  document.addEventListener('pointermove', (e) => over(hit(e)), { passive: true, capture: true }); document.documentElement.addEventListener('pointerleave', () => over(null)); addEventListener('blur', () => over(null));
  for (const t of ['pointerdown', 'mousedown', 'click']) document.addEventListener(t, (e) => { const b = !e.button && document.querySelector('dialog[open]') && hit(e); if (!b) return; e.preventDefault(); e.stopImmediatePropagation(); if (t === 'click') run(b.dataset.w); }, true);
  window.roam.on('win', show); run(); document.body.append(glass(box));
}
