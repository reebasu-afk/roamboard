// PDF and PNG show the mat; paper stays white with dark ink.
// PDF, PNG and paper: build still pages, hand them to the browser's print engine.
import { r2 } from './util.js';
import { still } from './render.js';
import { paintSurface } from './skin.js';

const root = () => document.getElementById('print-root');
const MAXPX = 12000; // PDF pages top out near 14,400 points
async function build(app, pages, mat) {
  const st = document.createElement('style'), out = [];
  const items = app.doc.order;
  pages.forEach((p, k) => { st.append(`@page p${k}{size:${r2(p.width)}px ${r2(p.height)}px;margin:0}`); const el = still(items, { ...p, full: true }); el.style.page = `p${k}`; el.classList.add('sheet-page'); if (mat) { el.classList.add('mat'); paintSurface(el, app.bg, { k: p.width / p.box.w, texture: true }); } out.push(el); });
  root().replaceChildren(st, ...out);
  await Promise.all(out.map((e) => e.ready())); await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 60));
}
const clear = () => root().replaceChildren();
const forBox = (b, pad = 40) => { const k = Math.min(1, MAXPX / Math.max(b.w + pad * 2, b.h + pad * 2)); return { box: { x: b.x - pad, y: b.y - pad, w: b.w + pad * 2, h: b.h + pad * 2 }, width: Math.max(40, (b.w + pad * 2) * k), height: Math.max(40, (b.h + pad * 2) * k) }; };
export const scenePage = (s) => { const k = 1280 / Math.max(s.w, s.h); return { box: { x: s.x, y: s.y, w: s.w, h: s.h }, width: s.w * k, height: s.h * k }; };
const paper = (p) => { const wide = p.width > p.height, W = wide ? 1056 : 816, H = wide ? 816 : 1056; return { box: p.box, width: W, height: H, pad: 36 }; };

export async function exportPDF(app, scenes) {
  const b = app.board.contentBox(); if (!scenes && !b) return app.toast('This board is empty, so there is nothing to export.');
  const done = app.busy('Preparing PDF');
  try { await build(app, scenes ? scenes.map(scenePage) : [forBox(b)], true); const f = await window.roam.savePDF(`${app.doc.title}${scenes?.length === 1 ? ' - ' + scenes[0].name : ''}.pdf`); if (f) app.toast('PDF saved'); return f; } catch (e) { app.toast('The PDF could not be saved. ' + e.message); } finally { clear(); done(); }
}
export async function print(app, scenes) {
  const b = app.board.contentBox(); if (!scenes && !b) return app.toast('This board is empty, so there is nothing to print.');
  const done = app.busy('Preparing to print');
  try { await build(app, (scenes ? scenes.map(scenePage) : [forBox(b)]).map(paper)); await window.roam.printPage(); } finally { clear(); done(); }
}
// The PNG is the PDF page drawn to a canvas, so both always match.
export async function exportPNG(app, box, name = app.doc.title) {
  const b = box || app.board.contentBox(); if (!b) return app.toast('There is nothing to export.');
  const done = app.busy('Preparing picture');
  try {
    const p = forBox(b, box ? 12 : 40); await build(app, [p], true);
    const { pdfToPng } = await import('./viewers.js'), bytes = await window.roam.pagePDF(), blob = await pdfToPng(bytes, Math.min(8000, Math.max(800, p.width * 2)));
    const f = await window.roam.saveBytes(`${name}.png`, new Uint8Array(await blob.arrayBuffer()), 'png'); if (f) app.toast('Picture saved'); return f;
  } catch (e) { app.toast('The picture could not be saved. ' + e.message); } finally { clear(); done(); }
}
