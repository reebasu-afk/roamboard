// Pictures on screen. The file that was added is never changed: zoomed in, saved, printed and exported pictures use it.
// For everything smaller, a large picture gets copies in a few sizes, always at least as sharp as the screen can show.
import { assetUrl } from './util.js';

const LEVELS = [640, 1600, 3200], BIG = 1500, known = new Set(), making = new Map(), ext = (a) => a.split('.').pop();
const smallUrl = (a, l) => `roam://app/small/${a}/${l}`;

// The smallest copy that is sharp enough for a picture whose longest side takes `px` screen pixels. 0 is the original.
export function level(i, px) {
  const side = Math.max(i.nw || 0, i.nh || 0); if (side <= BIG || animated(i) || ['svg', 'gif'].includes(ext(i.asset))) return 0;
  const l = LEVELS.find((v) => v >= px * 1.15); return l && side > l * 1.2 ? l : 0;
}
let busy = 0; const line = [];
const turn = (job) => new Promise((ok, no) => { line.push(() => { busy++; job().then(ok, no).finally(() => { busy--; line.shift()?.(); }); }); if (busy < 2) line.shift()(); });
function small(a, l) {
  const k = a + l; if (making.has(k)) return making.get(k);
  const p = turn(async () => {
    if (!(await window.roam.hasSmall(a, l))) {
      const m = new Image(); m.src = assetUrl(a); await m.decode(); const s = l / Math.max(m.naturalWidth, m.naturalHeight), c = new OffscreenCanvas(Math.max(1, Math.round(m.naturalWidth * s)), Math.max(1, Math.round(m.naturalHeight * s))), g = c.getContext('2d');
      g.imageSmoothingQuality = 'high'; g.drawImage(m, 0, 0, c.width, c.height); await window.roam.saveSmall(a, l, new Uint8Array(await (await c.convertToBlob({ type: 'image/webp', quality: 0.96 })).arrayBuffer()));
    }
    known.add(k); return smallUrl(a, l);
  }).finally(() => making.delete(k));
  making.set(k, p); return p;
}
// Point an <img> at the right copy. What it shows now stays until the next one is ready, so nothing blinks.
export function fit(img, i, px, wait) {
  const l = level(i, px); if (img.level === l) return; img.level = l;
  img.onerror = l ? () => { img.onerror = null; known.delete(i.asset + l); img.src = assetUrl(i.asset); } : null; // the small copies can be deleted at any time
  const a = i.asset, was = img.getAttribute('src');
  const show = async (u) => { if (img.getAttribute('src')) { const n = new Image(); n.src = u; await n.decode().catch(() => {}); } if (img.level === l) img.src = u; };
  if (!l) { was ? show(assetUrl(a)) : (img.src = assetUrl(a)); return; }
  if (known.has(a + l)) { was ? show(smallUrl(a, l)) : (img.src = smallUrl(a, l)); return; }
  if (!was && !wait) { const near = LEVELS.find((v) => known.has(a + v)); img.src = near ? smallUrl(a, near) : assetUrl(a); }
  const p = small(a, l).then(show).catch(() => { if (img.level === l) img.src = assetUrl(a); }); wait?.(p);
}

/* ---------- moving pictures ---------- */
export const animated = (i) => i.type === 'image' && !!i.asset && (i.frames > 1 || (i.frames == null && ext(i.asset) === 'gif'));
const TYPE = { gif: 'image/gif', webp: 'image/webp', png: 'image/png', apng: 'image/png', avif: 'image/avif' }, open = new Map(), shots = new Map();
async function decoder(data, type) { const d = new ImageDecoder({ data, type }); await d.tracks.ready; await d.completed; return d; }
export async function countFrames(buf, e) {
  if (!TYPE[e] || !window.ImageDecoder) return 1;
  try { const d = await decoder(buf, TYPE[e]), n = d.tracks.selectedTrack?.frameCount || 1; d.close(); return n; } catch { return 1; }
}
function reader(a) {
  let p = open.get(a); if (p) return p;
  p = fetch(assetUrl(a)).then((r) => r.arrayBuffer()).then((b) => decoder(b, TYPE[ext(a)] || 'image/gif')); open.set(a, p); p.catch(() => open.delete(a));
  if (open.size > 4) { const [k, q] = open.entries().next().value; open.delete(k); q.then((d) => d.close(), () => {}); }
  return p;
}
export const frameCount = async (a) => (await reader(a)).tracks.selectedTrack.frameCount;
export const frameNow = (a, k) => shots.get(a + ' ' + k);
export async function frame(a, k) {
  const id = a + ' ' + k; let b = shots.get(id); if (b) return b;
  const d = await reader(a), { image } = await d.decode({ frameIndex: Math.max(0, Math.min(k, d.tracks.selectedTrack.frameCount - 1)), completeFramesOnly: true });
  b = await createImageBitmap(image); image.close(); shots.set(id, b); if (shots.size > 40) shots.delete(shots.keys().next().value); return b;
}
export function draw(c, b, from = b) { c.width = b.width; c.height = b.height; c.getContext('2d').drawImage(from, 0, 0); }
