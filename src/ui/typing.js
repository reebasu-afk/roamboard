// Typing feel: a caret that glides, and new letters that ease in.
// The text itself is never wrapped or copied, so spelling, undo and input methods work as usual.
import { h, rot } from './util.js';

const STEPS = 12, EASE = 150; // shades on the way to solid; ms a new letter takes
const still = matchMedia('(prefers-reduced-motion: reduce)');
let shades = null, fresh = [], raf = 0;

function tick(now) {
  raf = 0;
  for (const s of shades) s.clear();
  fresh = fresh.filter((f) => {
    const k = (now - f.t) / EASE; if (k >= 1 || f.r.collapsed || !f.r.startContainer.isConnected) return false;
    shades[Math.min(STEPS - 1, Math.max(0, Math.floor((1 - (1 - k) ** 2) * STEPS)))].add(f.r); return true;
  });
  if (fresh.length) raf = requestAnimationFrame(tick);
}
function easeIn(e) {
  if (still.matches || !/^insert(Text|CompositionText)$/.test(e.inputType) || !e.data || e.data.length > 40 || !window.Highlight) return;
  const g = getSelection(), n = g.anchorNode, o = g.anchorOffset; if (!g.isCollapsed || n?.nodeType !== 3) return;
  shades ||= Array.from({ length: STEPS }, (_, k) => { const s = new Highlight(); CSS.highlights.set('in' + k, s); return s; });
  const r = document.createRange(); r.setStart(n, Math.max(0, o - e.data.length)); r.setEnd(n, o);
  if (e.inputType === 'insertCompositionText') fresh = fresh.filter((f) => f.r.compareBoundaryPoints(Range.START_TO_START, r) < 0);
  shades[0].add(r); fresh.push({ r, t: performance.now() }); raf ||= requestAnimationFrame(tick);
}

export class Caret {
  constructor(board) {
    this.b = board; this.el = h('i', { class: 'caret', 'aria-hidden': 'true' });
    this.onSel = () => this.place(); this.onIn = (e) => { easeIn(e); this.place(); };
  }
  start() { this.at = null; const t = this.b.editing.el; t.classList.add('gliding'); document.addEventListener('selectionchange', this.onSel); t.addEventListener('input', this.onIn); t.addEventListener('focus', this.onSel); t.addEventListener('blur', this.onSel); this.place(); }
  stop(t) { t.classList.remove('gliding'); document.removeEventListener('selectionchange', this.onSel); t.removeEventListener('input', this.onIn); t.removeEventListener('focus', this.onSel); t.removeEventListener('blur', this.onSel); this.el.remove(); }
  // Where the browser's own caret would be: middle point on screen, and the element that sets its size.
  find(t) {
    const g = getSelection(); if (!g.rangeCount || !g.isCollapsed || !t.contains(g.anchorNode)) return null;
    const n = g.anchorNode, o = g.anchorOffset, host = n.nodeType === 3 ? n.parentElement : n, mid = (q, x = q.left) => ({ x, y: q.top + q.height / 2, host });
    const rects = g.getRangeAt(0).getClientRects(); if (rects.length) return mid(rects[rects.length - 1]);
    const kid = n.nodeType === 1 && (n.childNodes[o] || n.childNodes[o - 1]);
    if (kid?.nodeName === 'BR') { const q = kid.getBoundingClientRect(); if (q.height) return mid(q); }
    // An empty line has nothing to measure: it starts where its alignment says.
    if (n.nodeType === 1 && !n.textContent) { const q = n.getBoundingClientRect(), al = getComputedStyle(n).textAlign; return q.height ? mid(q, al === 'center' ? q.left + q.width / 2 : al === 'right' ? q.right : q.left) : null; }
    return null;
  }
  place() {
    const ed = this.b.editing; if (!ed || this.busy) return; const t = ed.el, i = this.b.doc.get(ed.id), node = this.b.nodes.get(ed.id); if (!i || !node) return;
    this.busy = true; const f = document.activeElement === t ? this.find(t) : null; this.busy = false;
    if (!f) { t.classList.toggle('gliding', !getSelection().isCollapsed); this.el.remove(); this.at = null; return; }
    t.classList.add('gliding');
    const v = this.b.world.getBoundingClientRect(), z = this.b.view.z, w = { x: (f.x - v.left) / z, y: (f.y - v.top) / z };
    // Rotated items turn about their middle as laid out now, which can be ahead of the stored size.
    const p = i.r ? local(i, w) : { x: w.x - i.x, y: w.y - i.y }, cs = getComputedStyle(f.host), fs = parseFloat(cs.fontSize), H = fs * 1.16, W = Math.max(1.5 / z, fs * 0.055);
    if (this.el.parentNode !== node) { this.at = null; node.append(this.el); }
    const a = this.at, jump = !a || Math.abs(a.y - p.y) > fs * 0.4; if (a && Math.abs(a.x - p.x) < 0.05 && Math.abs(a.y - p.y) < 0.05 && a.fs === fs) return;
    this.at = { ...p, fs };
    const s = this.el.style; s.transition = jump || still.matches ? 'none' : ''; s.width = W + 'px'; s.height = H + 'px'; s.background = cs.color; s.transform = `translate(${p.x - W / 2}px,${p.y - H / 2}px)`;
    for (const n of this.el.getAnimations()) if (n.animationName === 'caret') n.currentTime = 0; // solid while moving, then breathe
  }
}
function local(i, w) { const c = { x: i.x + i.w / 2, y: i.y + i.h / 2 }, d = rot(w.x - c.x, w.y - c.y, -i.r); return { x: d.x + i.w / 2, y: d.y + i.h / 2 }; }
