// One DOM node per item. The same code draws the live board, library
// thumbnails, scene previews and the print/export pages.
import { h, s, css, inkOn, assetUrl, icon, r2, plain, aabb, union } from './util.js';
import { shapePath, shapeDeco, SHAPES, mapPath } from './shapes.js';
import { inkPath, PENS } from './ink.js';
import { route, endShape } from './lines.js';
import { animated, draw, fit, frame, frameNow } from './pics.js';

const POS = new Set(['x', 'y', 'r', 'z', 'g', 'lock', 'alt', 'ratio', 'attach', 'by']);
const FONT = 'var(--marker),"Segoe Print","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif';
export const DEFAULT_FONT = FONT;
const dashOf = (i) => (i.dash === 'dash' ? `${i.sw * 3 + 3} ${i.sw * 2 + 3}` : i.dash === 'dot' ? `0.1 ${i.sw * 2 + 2}` : null);

// The ink tones inside the marker letters need room. On small text they are finer than a pixel and only make it look soft,
// so letters under 40 screen pixels use the same shapes in solid ink. Both fonts have the same widths: nothing moves.
const SMALL = 40;
export function plainSmall(root, z) { const k = z * devicePixelRatio; for (const t of root.querySelectorAll('.hand')) t.classList.toggle('small', t.fs * k < SMALL); }

export function textStyle(el, i, on) {
  const t = el.style; el.classList.add('hand'); el.fs = (i.size || 18) * (i.fit || 1);
  t.fontFamily = i.font ? `"${String(i.font).replace(/["\\;]/g, '')}",${FONT}` : FONT;
  t.fontSize = `${el.fs}px`;
  t.color = i.color && i.color !== 'auto' ? i.color : on;
  t.fontWeight = i.b ? '700' : '400';
  t.fontStyle = i.i ? 'italic' : '';
  t.textDecorationLine = [i.u && 'underline', i.s && 'line-through'].filter(Boolean).join(' ');
  t.textAlign = i.align || (i.type === 'text' ? 'left' : 'center');
}
const strokeAttrs = (i) => ({ stroke: css(i.stroke), 'stroke-width': i.stroke && i.stroke !== 'none' ? i.sw ?? 2 : 0, 'stroke-dasharray': dashOf(i), 'stroke-linejoin': 'round', 'stroke-linecap': i.dash === 'dot' ? 'round' : 'butt' });
const svgBox = (i, ...k) => s('svg', { class: 'art', width: r2(i.w), height: r2(i.h), viewBox: `0 0 ${r2(i.w)} ${r2(i.h)}`, overflow: 'visible' }, ...k);
export const maskPath = (i) => (i.mask ? shapePath({ ...i.mask, w: i.w, h: i.h }) : null);
export const fileKind = (ext) => ({ doc: 'i:file-doc', docx: 'i:file-doc', xls: 'i:file-xls', xlsx: 'i:file-xls', csv: 'i:file-csv', ppt: 'i:file-ppt', pptx: 'i:file-ppt', zip: 'i:file-zip', txt: 'i:file-text', md: 'i:file-text', js: 'i:file-code', py: 'i:file-code', html: 'i:file-code' })[ext] || 'i:file';
export const bytes = (n) => (n > 1e9 ? (n / 1e9).toFixed(1) + ' GB' : n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round((n || 0) / 1e3)) + ' KB');
const badge = (ic, t) => h('div', { class: 'badge' }, icon(ic, 14), t);

// How large the longest side of the whole picture must be, in pixels, to be sharp on screen. Crop and stretching included.
export const picSize = (i, z) => (z ? Math.max(i.w / (i.crop?.w || 1) / (i.nw || 1), i.h / (i.crop?.h || 1) / (i.nh || 1)) * Math.max(i.nw || 1, i.nh || 1) * z * devicePixelRatio : Infinity);
const make = {
  note(el, i) {
    el.style.setProperty('--fill', css(i.fill));
    const t = h('div', { class: 'txt' });
    t.innerHTML = i.text || '';
    textStyle(t, i, inkOn(i.fill));
    el.append(h('div', { class: 'paper' }), h('div', { class: 'tw' + (i.valign === 'top' ? ' top' : '') }, t));
  },
  text(el, i) {
    const t = h('div', { class: 'txt' });
    t.innerHTML = i.text || '';
    textStyle(t, i, inkOn(i.fill));
    el.classList.toggle('auto', !!i.auto);
    if (i.fill && i.fill !== 'none') el.style.background = css(i.fill);
    el.append(t);
  },
  shape(el, i) {
    const deco = shapeDeco(i), a = strokeAttrs(i);
    const g = s('g', { 'fill-opacity': i.op ?? 1, transform: i.flipX || i.flipY ? `translate(${i.flipX ? i.w : 0} ${i.flipY ? i.h : 0}) scale(${i.flipX ? -1 : 1} ${i.flipY ? -1 : 1})` : null },
      s('path', { class: 'hit', d: shapePath(i), fill: i.open ? 'none' : css(i.fill), ...a }), deco && s('path', { d: deco, fill: 'none', ...a }));
    el.append(svgBox(i, g));
    if (i.shadow) el.classList.add('shadow');
    const t = h('div', { class: 'txt' });
    t.innerHTML = i.text || '';
    textStyle(t, i, inkOn(i.fill, i.op));
    el.append(h('div', { class: 'tw' + (i.valign === 'top' ? ' top' : i.valign === 'bottom' ? ' bottom' : '') }, t));
  },
  line(el, i, ctx) {
    const g = route(i, ctx.get, i.from || i.to ? 5 : 0), sw = i.sw ?? 2;
    const A = endShape(i.start, g.a, g.ta, sw), B = endShape(i.end, g.b, g.tb, sw);
    let d = g.d;
    const mv = (p, t, c) => `${r2(p.x + t.x * c)} ${r2(p.y + t.y * c)}`;
    if (A?.cut) d = d.replace(/^M\S+ [^LCQ]+/, 'M' + mv(g.a, g.ta, A.cut));
    if (B?.cut) d = d.replace(/-?[\d.]+ -?[\d.]+$/, mv(g.b, g.tb, B.cut));
    const c = css(i.stroke || 'auto');
    const cap = (e) => e && s('path', { d: e.d, fill: e.fill ? c : 'none', stroke: c, 'stroke-width': e.fill ? 0 : sw, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' });
    el.append(s('svg', { class: 'art', width: 1, height: 1, overflow: 'visible' }, s('g', { opacity: i.op ?? 1 },
      s('path', { class: 'grab', d: g.d, fill: 'none', stroke: 'transparent', 'stroke-width': Math.max(sw + 12, 16) }),
      s('path', { d, fill: 'none', stroke: c, 'stroke-width': sw, 'stroke-dasharray': dashOf({ ...i, sw }), 'stroke-linejoin': 'round', 'stroke-linecap': i.dash === 'dot' ? 'round' : 'butt' }), cap(A), cap(B))));
    if (i.shadow) el.classList.add('shadow');
  },
  ink(el, i) {
    const d = inkPath(i), f = { pencil: 'url(#tx-pencil)', crayon: 'url(#tx-crayon)', water: 'url(#tx-water)' }[i.tool];
    const c = css(i.color || 'auto');
    const kids = [s('path', { class: 'hit', d, fill: c, 'fill-rule': i.tool === 'fill' ? 'evenodd' : null, filter: f })];
    if (i.tool === 'water') kids.push(s('path', { d, fill: 'none', stroke: c, 'stroke-width': Math.max(1, i.size * 0.08), opacity: 0.45, filter: f }));
    el.append(s('svg', { class: 'art', width: r2(i.w), height: r2(i.h), viewBox: `0 0 ${i.vw} ${i.vh}`, preserveAspectRatio: 'none', overflow: 'visible' }, s('g', { opacity: (i.op ?? 1) * (PENS[i.tool]?.op ?? 1) }, kids)));
    el.classList.toggle('mix', i.tool === 'marker');
  },
  image(el, i, ctx) {
    const k = i.crop || { x: 0, y: 0, w: 1, h: 1 }, m = maskPath(i);
    const hold = animated(i) && (i.pause || !ctx.live); // a moving picture that stands still on its chosen frame
    const img = h(hold ? 'canvas' : 'img', { ...(hold ? { role: 'img', 'aria-label': i.alt || i.name || 'Picture' } : { alt: i.alt || '', decoding: ctx.live ? 'async' : 'auto' }), draggable: false, style: { width: `${100 / k.w}%`, height: `${100 / k.h}%`, left: `${(-k.x / k.w) * 100}%`, top: `${(-k.y / k.h) * 100}%`, transform: i.flipX || i.flipY ? `scale(${i.flipX ? -1 : 1},${i.flipY ? -1 : 1})` : '' } });
    if (hold) { const n = i.still || 0, b = frameNow(i.asset, n); b ? draw(img, b) : ctx.wait(frame(i.asset, n).then((q) => draw(img, q)).catch(() => {})); } else if (i.asset) fit(img, i, picSize(i, ctx.scale?.()), ctx.live ? null : ctx.wait);
    const box = h('div', { class: 'pic', style: { borderRadius: m ? 0 : `${i.radius || 0}px`, clipPath: m ? `path("${m}")` : '' } }, img);
    el.append(box);
    if (i.stroke && i.stroke !== 'none') el.append(svgBox(i, s('path', { d: m || shapePath({ shape: 'round', p: { r: (i.radius || 0) / Math.min(i.w, i.h) }, w: i.w, h: i.h }), fill: 'none', ...strokeAttrs(i) })));
    if (i.shadow) el.classList.add('shadow');
  },
  video(el, i, ctx) {
    const v = h('video', { src: assetUrl(i.asset) + (ctx.live ? '' : '#t=0.1'), preload: 'metadata', playsInline: true, loop: !!i.loop, style: { borderRadius: `${i.radius || 0}px` } });
    el.append(v, h('div', { class: 'play' }, icon('i:play-fill', 28)));
    v.addEventListener('play', () => el.classList.add('playing'));
    v.addEventListener('pause', () => el.classList.remove('playing'));
    if (i.shadow) el.classList.add('shadow');
  },
  audio(el, i, ctx) {
    el.append(h('div', { class: 'card row' }, h('div', { class: 'disc' }, icon('i:music-notes', 22)), h('div', { class: 'grow' }, h('b', {}, i.name || 'Audio'), ctx.live ? h('audio', { src: assetUrl(i.asset), controls: true, controlslist: 'nodownload noplaybackrate' }) : h('small', {}, 'Audio'))));
  },
  file(el, i) {
    const ext = (i.name || '').split('.').pop().toLowerCase();
    el.append(h('div', { class: 'card file' }, icon(fileKind(ext), 44), h('b', {}, i.name || 'File'), h('small', {}, `${ext.toUpperCase()} · ${bytes(i.bytes)}`)));
  },
  pdf(el, i, ctx) {
    const c = h('div', { class: 'sheet' });
    el.append(c, badge('i:file-pdf', i.pages ? `${i.pages} ${i.pages === 1 ? 'page' : 'pages'}` : 'PDF'));
    ctx.wait(import('./viewers.js').then((v) => v.pdfPage(i.asset, 1, 900)).then((cv) => c.replaceChildren(cv)).catch(() => c.append(icon('i:file-pdf', 48))));
  },
  model(el, i, ctx) {
    const c = h('div', { class: 'scene3d' });
    el.append(c, badge('i:cube', i.name || '3D object'));
    ctx.wait(import('./viewers.js').then((v) => v.drawModel(i, c)).catch(() => c.append(icon('i:cube', 48))));
  },
  link(el, i) {
    let host = ''; try { host = new URL(i.url).hostname.replace(/^www\./, ''); } catch { /* leave blank */ }
    el.append(h('div', { class: 'card link' }, i.asset ? h('div', { class: 'cover', style: { backgroundImage: `url("${assetUrl(i.asset)}")` } }) : h('div', { class: 'cover none' }, icon('i:link', 30)), h('div', { class: 'meta' }, h('b', {}, i.title || i.url || 'Link'), h('small', {}, host || i.url || ''))));
  },
  table(el, i) {
    const st = i.style || 'header';
    el.classList.add('ts-' + st);
    const g = h('div', { class: 'grid', style: { gridTemplateColumns: i.cols.map((c) => c + 'px').join(' '), gridTemplateRows: i.rows.map((r) => r + 'px').join(' ') } });
    i.rows.forEach((_, r) => i.cols.forEach((_, c) => {
      const q = i.cells[r]?.[c] || {};
      const hd = (r === 0 && /header|band/.test(st)) || (c === 0 && st === 'side') || ((c === 0 || r === 0) && st === 'both');
      const t = h('div', { class: 'ct' });
      t.innerHTML = q.t || '';
      const cell = h('div', { class: `cell${hd ? ' th' : ''}${r % 2 ? ' odd' : ''}`, data: { r, c } }, t);
      if (q.fill && q.fill !== 'none') { cell.style.background = css(q.fill); }
      textStyle(t, { size: q.size || i.size || 16, font: q.font || i.font, color: q.color || i.color, b: q.b ?? hd, i: q.i, u: q.u, s: q.s, align: q.align || i.align || 'left' }, q.fill && q.fill !== 'none' ? inkOn(q.fill) : hd ? 'var(--th-ink)' : 'var(--ink)');
      g.append(cell);
    }));
    el.append(g);
  },
};

export function place(el, i) {
  if (i.type === 'line') { el.style.transform = ''; return; }
  el.style.transform = `translate(${r2(i.x)}px,${r2(i.y)}px)${i.r ? ` rotate(${r2(i.r)}deg)` : ''}`;
  if (!(i.type === 'text')) { el.style.width = r2(i.w) + 'px'; el.style.height = r2(i.h) + 'px'; }
  else { el.style.width = i.auto ? '' : r2(i.w) + 'px'; el.style.transformOrigin = `${r2(i.w / 2)}px ${r2(i.h / 2)}px`; }
}
export function create(i, ctx) {
  const el = h('div', { class: `item t-${i.type}`, data: { id: i.id } });
  if (ctx.live) { el.tabIndex = -1; el.setAttribute('role', 'group'); }
  fill(el, i, ctx);
  return el;
}
export const describe = (i) => i.alt || { note: 'Sticky note', text: 'Text', shape: SHAPES[i.shape]?.n || i.name || 'Shape', line: 'Line', ink: 'Drawing', image: 'Picture', video: 'Video', audio: 'Audio', file: 'File', pdf: 'PDF', link: 'Link', model: '3D object', table: 'Table' }[i.type] + (i.text ? `: ${plain(i.text).slice(0, 80)}` : i.name ? `: ${i.name}` : '');
function fill(el, i, ctx) {
  el.className = `item t-${i.type}`;
  el.style.background = '';
  el.replaceChildren();
  make[i.type](el, i, ctx); const z = ctx.scale?.(); if (z) plainSmall(el, z);
  place(el, i);
  if (ctx.live) el.setAttribute('aria-label', describe(i));
}
const STAY = { video: ['asset', 'loop', 'radius', 'shadow'], audio: ['asset', 'name'], pdf: ['asset', 'pages'], link: ['asset', 'title', 'url'], file: ['name', 'bytes'], model: ['asset', 'view', 'w', 'h', 'name'] };
export function update(el, i, prev, ctx) {
  let deep = false;
  const keys = STAY[i.type];
  if (keys) deep = keys.some((k) => JSON.stringify(i[k]) !== JSON.stringify(prev[k]));
  else for (const k of new Set([...Object.keys(i), ...Object.keys(prev)])) if (!POS.has(k) && i[k] !== prev[k]) { deep = true; break; }
  if (deep || i.type === 'line') fill(el, i, ctx); else place(el, i);
}

// Box around an item as drawn, lines included.
export const boxOf = (i, get) => (i.type === 'line' ? route(i, get, i.from || i.to ? 5 : 0).box : aabb(i));

// A detached, still copy of (part of) a board.
export function still(items, { box, width, height, pad = 0, cls = '', full } = {}) {
  const map = new Map(items.map((i) => [i.id, i])), get = (id) => map.get(id), waits = [];
  const list = items.filter((i) => i.type !== 'scene' && i.type !== 'bg').sort((a, b) => a.z - b.z);
  const b = box || union(list.map((i) => boxOf(i, get))) || { x: 0, y: 0, w: 800, h: 500 };
  const k = Math.min((width - 2 * pad) / Math.max(b.w, 1), (height - 2 * pad) / Math.max(b.h, 1), box ? Infinity : 1);
  const world = h('div', { class: 'world still' });
  world.style.transform = `translate(${r2(width / 2 - (b.x + b.w / 2) * k)}px,${r2(height / 2 - (b.y + b.h / 2) * k)}px) scale(${k})`;
  const ctx = { get, live: false, wait: (p) => waits.push(p), scale: () => (full ? 0 : k) };
  for (const i of list) { try { world.append(create(i, ctx)); } catch (e) { console.warn('skipped', i.type, e); } }
  const el = h('div', { class: 'stillbox ' + cls, style: { width: width + 'px', height: height + 'px' } }, world);
  el.ready = async () => {
    await Promise.allSettled(waits);
    await Promise.all([...el.querySelectorAll('img')].map((m) => m.decode().catch(() => {})));
    await Promise.all([...el.querySelectorAll('video')].map((v) => new Promise((res) => {
      const go = () => { const c = h('canvas', { width: v.videoWidth || 16, height: v.videoHeight || 9, style: v.style.cssText }); try { c.getContext('2d').drawImage(v, 0, 0); } catch { /* blank */ } v.replaceWith(c); res(); };
      v.preload = 'auto'; if (v.readyState >= 2) go(); else { v.addEventListener('loadeddata', go, { once: true }); v.addEventListener('error', res, { once: true }); setTimeout(res, 5000); }
    })));
  };
  return el;
}
export { mapPath };
