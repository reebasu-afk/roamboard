// Pictures, video, files, links, the camera and Quick Look.
import { h, icon, btn, assetUrl, extOf, clamp, safeUrl, center } from './util.js';
import { bytes, fileKind } from './render.js';
import { pop, slider } from './ui.js';
import { animated, countFrames, draw, frame, frameCount } from './pics.js';

// Addresses that are likely to be moving pictures. Copying one in a browser puts only its current frame on the clipboard, so the rest has to come from the address.
const MOVES = /\.(gif|webp|apng|avif)(?:[?#]|$)|^data:image\/(gif|webp|apng|avif)|giphy|tenor|[?&=/](gif|webp)\b/i;

const IMG = /^(png|jpe?g|gif|webp|avif|bmp|svg|ico)$/, VID = /^(mp4|m4v|webm|mov|ogv|mkv)$/, AUD = /^(mp3|wav|ogg|m4a|flac|aac)$/, MOD = /^(glb|gltf|obj|stl|ply|usdz|usda|usdc|usd)$/;
export const loadImg = (src) => new Promise((ok, no) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => no(new Error('That picture could not be read.')); m.src = src; });
const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/bmp': 'bmp', 'image/avif': 'avif' };

export function makeMedia(app) {
  const doc = () => app.doc, bd = () => app.board;
  /* ---------- Quick Look: the item grows out of its place on the board, and goes back to it ---------- */
  const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches; let leaving = null, away = null;
  // The full picture is read ahead as soon as one is selected, so that it is sharp from the first moment of the animation.
  let ready = null; const ahead = (i) => { if (i?.type !== 'image' || !i.asset || ready?.asset === i.asset) return; const img = new Image(), src = assetUrl(i.asset), r = (ready = { asset: i.asset, src, img, ok: false }); img.src = src; img.decode().then(() => { r.ok = true; }, () => {}); };
  const lift = (i) => { away?.classList.remove('away'); away = i ? bd()?.nodes.get(i.id) : null; away?.classList.add('away'); }; // the item itself is out of sight meanwhile
  // A picture or video in a frame that has its final size from the start. The copy that is already on the board shows first, so nothing has to load.
  const framed = (i) => {
    const el = bd().nodes.get(i.id), z = bd().view.z, c = (i.type === 'image' && i.crop) || { w: 1, h: 1 }, r = i.nw && i.nh ? i.nw / i.nh : i.w / c.w / (i.h / c.h), W = Math.max(i.nw || (i.w / c.w) * z, (i.w / c.w) * z), url = assetUrl(i.asset); let m;
    if (i.type === 'video') {
      const v = el?.querySelector('video'); m = h('video', { src: url, controls: true, autoplay: true, playsInline: true }); if (v?.videoWidth) { try { const p = h('canvas'); draw(p, { width: v.videoWidth, height: v.videoHeight }, v); m.poster = p.toDataURL('image/jpeg', 0.9); } catch { /* no first picture */ } if (v.currentTime && !v.ended) m.currentTime = v.currentTime; v.pause(); }
    } else {
      const now = el?.querySelector('.pic>img')?.getAttribute('src'); m = h('img', { src: now || url, alt: i.alt || '', style: { scale: `${i.flipX ? -1 : 1} ${i.flipY ? -1 : 1}` } });
      if (now && now !== url) { const n = ready?.src === url ? ready.img : h('img', { src: url }); if (ready?.src === url && ready.ok) m.src = url; else n.decode().then(() => { m.src = url; }, () => {}); }
    }
    return h('div', { class: 'ql-pic', style: { aspectRatio: String(r), width: `min(100%, ${W}px, calc((100vh - 100px) * ${r}))` } }, m);
  };
  // Moves what is shown between its place on the board and the middle of the window.
  async function flight(i0, stage, back, head, way) {
    const i = doc()?.get(i0.id), b = bd(), pic = stage.querySelector('.ql-pic'), it = pic || stage, open = way === 'open', time = open ? 440 : 300, ease = open ? 'cubic-bezier(.22,1,.3,1)' : 'cubic-bezier(.4,0,.2,1)', all = [];
    const go = (e, k, o = {}) => { const from = getComputedStyle(e).opacity, a = e.animate(open ? k : { ...k, ...(k.opacity && { opacity: [from, 0] }) }, { duration: time, easing: ease, fill: open ? 'none' : 'forwards', ...o }); all.push(a.finished.catch(() => {})); return a; };
    go(back, { opacity: open ? [0, 1] : [1, 0] }, { easing: 'ease-out' }); go(head, { opacity: open ? [0, 1] : [1, 0] }, { duration: open ? 300 : 160, easing: 'ease-out' });
    const f = it.getBoundingClientRect(), v = b?.el.getBoundingClientRect();
    if (!i || !b || way === 'fade' || calm() || !f.width) { go(it, { opacity: open ? [0, 1] : [1, 0] }, { duration: 180 }); await Promise.all(all); return; }
    const z = b.view.z, c = (i.type === 'image' && i.crop) || { x: 0, y: 0, w: 1, h: 1 }, m = b.toScreen({ x: i.x + i.w / 2, y: i.y + i.h / 2 }), a = ((i.r || 0) * Math.PI) / 180, w = (i.w / c.w) * z, H = (i.h / c.h) * z;
    // While it still moves, the frame starts from where it is now.
    const w0 = it.offsetWidth, h0 = it.offsetHeight, sr = stage.getBoundingClientRect(), fx = pic ? sr.left + it.offsetLeft + w0 / 2 : f.left + f.width / 2, fy = pic ? sr.top + it.offsetTop + h0 / 2 : f.top + f.height / 2;
    const ox = (0.5 - c.x - c.w / 2) * w, oy = (0.5 - c.y - c.h / 2) * H, x = v.left + m.x + ox * Math.cos(a) - oy * Math.sin(a) - fx, y = v.top + m.y + ox * Math.sin(a) + oy * Math.cos(a) - fy;
    const sx = pic ? w / w0 : Math.min(w / w0, H / h0), sy = pic ? H / h0 : sx, seen = m.x > -w && m.y > -H && m.x < v.width + w && m.y < v.height + H, turn = i.r > 180 ? i.r - 360 : i.r || 0;
    const there = { transform: `translate(${x}px,${y}px) rotate(${turn}deg) scale(${sx},${sy})`, ...(pic && { clipPath: `inset(${c.y * 100}% ${(1 - c.x - c.w) * 100}% ${(1 - c.y - c.h) * 100}% ${c.x * 100}% round ${((i.radius || 0) * z) / sx}px)` }) }, here = { transform: 'translate(0px,0px) rotate(0deg) scale(1,1)', ...(pic && { clipPath: 'inset(0% 0% 0% 0% round 0px)' }) };
    if (!pic || !seen) { const small = seen ? there : { transform: 'scale(.92)' }; it.animate(open ? [{ ...small, opacity: 0 }, { ...here, opacity: 1 }] : [{ opacity: 1 }, { ...small, opacity: 0 }], { duration: time, easing: ease, fill: open ? 'none' : 'forwards' }); }
    else { const cs = getComputedStyle(it), now = it.getAnimations().length ? { transform: cs.transform, clipPath: cs.clipPath } : here; it.animate(open ? [there, here] : [now, there], { duration: time, easing: ease, fill: open ? 'none' : 'forwards' }); }
    await Promise.all(all);
  }

  const M = {
    ahead,
    // Store a file and describe it as an item, without placing it.
    async item(name, buf, type = '') {
      const ext = extOf(name) || MIME_EXT[type] || 'bin', asset = await window.roam.addAsset(buf, ext), base = { r: 0, name, asset, bytes: buf.byteLength ?? buf.length };
      const k = clamp(1 / bd().view.z, 0.4, 4), vis = bd().visible, room = Math.min(420 * k, vis.w * 0.6);
      try {
        if (IMG.test(ext)) { const m = await loadImg(assetUrl(asset)), W = m.naturalWidth || 300, H = m.naturalHeight || 200, s = Math.min(1 * k, room / Math.max(W, H)); const n = await countFrames(buf, ext); return { ...base, type: 'image', w: W * s, h: H * s, nw: W, nh: H, ...(n > 1 ? { frames: n } : {}) }; }
        if (VID.test(ext)) { const v = document.createElement('video'); v.preload = 'metadata'; v.src = assetUrl(asset); await new Promise((ok, no) => { v.onloadedmetadata = ok; v.onerror = no; setTimeout(no, 8000); }); if (v.videoWidth) { const s = Math.min(k, room / Math.max(v.videoWidth, v.videoHeight)); return { ...base, type: 'video', w: v.videoWidth * s, h: v.videoHeight * s, nw: v.videoWidth, nh: v.videoHeight }; } }
        if (AUD.test(ext) || VID.test(ext)) return { ...base, type: 'audio', w: 330 * k, h: 92 * k };
        if (ext === 'pdf') { const d = await (await import('./viewers.js')).pdfDoc(asset), v = (await d.getPage(1)).getViewport({ scale: 1 }), s = (300 * k) / Math.max(v.width, v.height); return { ...base, type: 'pdf', w: v.width * s, h: v.height * s, pages: d.numPages }; }
        if (MOD.test(ext)) return { ...base, type: 'model', w: 280 * k, h: 280 * k };
      } catch { /* unreadable: keep it as a plain file */ }
      return { ...base, type: 'file', w: 190 * k, h: 170 * k };
    },
    // The whole moving picture behind what was copied, or null if it is an ordinary picture.
    async moving(src) {
      if (!src || !MOVES.test(src)) return null; let got;
      const done = app.busy('Getting the animation');
      try { if (/^data:/i.test(src)) { const b = await (await fetch(src)).blob(); got = { ext: MIME_EXT[b.type], data: new Uint8Array(await b.arrayBuffer()) }; } else got = await window.roam.fetchImage(src); } catch { got = null; } finally { done(); }
      if (!got?.ext || (await countFrames(got.data, got.ext)) < 2) return null; let name = ''; try { name = decodeURIComponent(new URL(src).pathname.split('/').pop()).replace(/\.\w+$/, '').slice(0, 60); } catch { /* no name */ }
      return { name: `${/^data:/i.test(src) || !name ? 'Animation' : name}.${got.ext}`, data: got.data, size: got.data.length, type: '' };
    },
    playPause(id) { const i = doc().get(id); doc().run(i.pause ? 'Play' : 'Pause', () => doc().set(id, { pause: i.pause ? undefined : true })); },
    // Pick the frame a moving picture shows while it stands still, and in exports and previews.
    async frames(id, anchor) {
      const i = doc().get(id); let n; try { n = await frameCount(i.asset); } catch { return app.toast('This picture has no frames to choose from.'); }
      let k = Math.min(i.still || 0, n - 1), turn = 0; const N = Math.min(8, n), at = Array.from({ length: N }, (_, q) => Math.round((q * (n - 1)) / Math.max(1, N - 1)));
      const go = async (v) => { k = clamp(v, 0, n - 1); mark(); const t = ++turn; await frame(i.asset, k).catch(() => {}); if (t !== turn || !doc()?.get(id)) return; doc().run('Still frame', () => doc().set(id, { still: k, pause: true }), 'still' + id); };
      const sl = slider('Frame', k + 1, { min: 1, max: n, on: (v) => go(v - 1) }), out = sl.querySelector('output'), r = sl.querySelector('input');
      const cells = at.map((f) => { const c = h('canvas'); frame(i.asset, f).then((b) => draw(c, b)).catch(() => {}); return h('button', { type: 'button', title: `Frame ${f + 1}`, 'aria-label': `Frame ${f + 1}`, onclick: () => go(f) }, c); });
      const mark = () => { r.value = k + 1; out.textContent = `${k + 1} of ${n}`; const near = at.reduce((a, f, q) => (Math.abs(f - k) < Math.abs(at[a] - k) ? q : a), 0); cells.forEach((c, q) => c.classList.toggle('on', q === near)); };
      const el = pop(anchor, h('div', { class: 'panel frames' }, h('h4', {}, 'Still frame'), h('div', { class: 'strip' }, cells), sl, h('div', { class: 'steps' }, btn({ ic: 'i:caret-left', title: 'Previous frame', onclick: () => go(k - 1) }), btn({ ic: 'i:caret-right', title: 'Next frame', onclick: () => go(k + 1) }), btn({ ic: 'i:play', label: 'Play', cls: 'solid', onclick: () => { turn++; app.closePopovers(); if (doc().get(id).pause) M.playPause(id); } }))), { label: 'Still frame', side: 'up' }); // above the bar, so the picture stays in view
      mark(); return el;
    },
    async addFiles(files, at) {
      if (doc().readOnly) return [];
      const own = files.find((f) => /\.roamboard$/i.test(f.name)); if (own && files.length === 1) return app.importFile(window.roam.pathForFile(own));
      const made = [], done = app.busy(files.length > 1 ? `Adding ${files.length} files` : 'Adding file');
      try { for (const f of files) { if (f.size > 1.5e9) { app.toast(`${f.name} is too large. The limit is 1.5 GB.`); continue; } made.push(await M.item(f.name || 'Picture', f.data || new Uint8Array(await f.arrayBuffer()), f.type)); } } catch (e) { app.toast('That file could not be added. ' + e.message); } finally { done(); }
      return M.placeAll(made, at);
    },
    placeAll(made, at) {
      if (!made.length) return [];
      const m = at || app.dropAt || bd().middle(); app.dropAt = null; const G = 24 / bd().view.z;
      const cols = Math.ceil(Math.sqrt(made.length)), W = Math.max(...made.map((i) => i.w)), rows = []; for (let k = 0; k < made.length; k += cols) rows.push(made.slice(k, k + cols));
      const H = rows.reduce((t, r) => t + Math.max(...r.map((i) => i.h)) + G, -G); let y = m.y - H / 2; const total = Math.min(cols, made.length) * (W + G) - G;
      const ids = doc().run(made.length > 1 ? 'Add files' : 'Add file', () => { const out = []; for (const r of rows) { const rh = Math.max(...r.map((i) => i.h)); r.forEach((i, k) => out.push(doc().put({ ...i, x: m.x - total / 2 + k * (W + G) + (W - i.w) / 2, y: y + (rh - i.h) / 2 }).id)); y += rh + G; } bd().attachDrop(out); return out; });
      bd().select(ids); return ids;
    },
    async choose(kind) {
      const filters = { media: [{ name: 'Pictures and videos', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg', 'mp4', 'm4v', 'webm', 'mov', 'mkv'] }] }[kind];
      const f = await window.roam.pickFiles({ filters }); if (f.length) await M.addFiles(f);
    },
    async addLink(raw) {
      const url = safeUrl(/^[a-z]+:/i.test(raw) ? raw : 'https://' + raw); if (!url) return app.toast('That does not look like a web address.');
      const k = clamp(1 / bd().view.z, 0.4, 4), id = app.ops.insert('Add link', { type: 'link', url, title: '', w: 260 * k, h: 190 * k, r: 0 });
      if (id) await M.refreshLink(id, true); return id;
    },
    async refreshLink(id, quiet) {
      const i = doc().get(id); if (!i) return; const d = doc();
      try { const p = await window.roam.linkPreview(i.url); if (d.get(id)) d.run('Link preview', () => d.set(id, { title: p.title || undefined, asset: p.image || undefined })); if (!p.title && !quiet) app.toast('This page has no preview.'); } catch { if (!quiet) app.toast('Could not reach that page. Check your connection.'); }
    },
    async replace(id) {
      const [f] = await window.roam.pickFiles({ multi: false }); if (!f) return;
      const n = await M.item(f.name, f.data), i = doc().get(id), w = i.w, H = n.type === 'image' || n.type === 'video' || n.type === 'pdf' ? (w * n.h) / n.w : n.type === i.type ? i.h : n.h, c = center(i);
      const { r, g, z, lock, alt, shadow, radius, stroke, sw, dash } = i;
      doc().run('Replace', () => doc().set(id, { ...Object.fromEntries(Object.keys(i).map((k) => [k, undefined])), ...n, id, r, g, z, lock, alt, shadow, radius, stroke, sw, dash, w, h: H, x: c.x - w / 2, y: c.y - H / 2 }));
      bd().renderAll();
    },
    originalSize(id) { const i = doc().get(id), k = i.crop || { w: 1, h: 1 }, c = center(i), w = (i.nw || i.w) * k.w, H = (i.nh || i.h) * k.h; doc().run('Original size', () => doc().set(id, { w, h: H, x: c.x - w / 2, y: c.y - H / 2 })); },
    // Clear everything connected to the picture's border that looks like the border.
    async removeBackground(id) {
      const i = doc().get(id), done = app.busy('Removing background');
      try {
        const m = animated(i) ? await frame(i.asset, i.still || 0) : await loadImg(assetUrl(i.asset)), mw = m.naturalWidth || m.width, mh = m.naturalHeight || m.height, k = Math.min(1, 6000 / Math.max(mw, mh)), w = Math.max(1, Math.round(mw * k)), H = Math.max(1, Math.round(mh * k));
        const cv = new OffscreenCanvas(w, H), g = cv.getContext('2d', { willReadFrequently: true }); g.drawImage(m, 0, 0, w, H);
        const D = g.getImageData(0, 0, w, H), p = D.data, seen = new Uint8Array(w * H), q = new Int32Array(w * H); let a = 0, z = 0;
        const add = (n) => { if (!seen[n]) { seen[n] = 1; q[z++] = n; } };
        // The four corners and edge middles vote on the background colour.
        const at = (x, y) => { const n = (y * w + x) * 4; return [p[n], p[n + 1], p[n + 2]]; }, pts = [at(0, 0), at(w - 1, 0), at(0, H - 1), at(w - 1, H - 1), at(w >> 1, 0), at(w >> 1, H - 1), at(0, H >> 1), at(w - 1, H >> 1)], d2 = (u, v) => (u[0] - v[0]) ** 2 + (u[1] - v[1]) ** 2 + (u[2] - v[2]) ** 2;
        const bgc = pts.map((c) => [c, pts.filter((o) => d2(c, o) < 1600).length]).sort((u, v) => v[1] - u[1])[0][0], T = 46 * 46, S = 16 * 16;
        const like = (n) => { const o = n * 4; return p[o + 3] < 8 || (p[o] - bgc[0]) ** 2 + (p[o + 1] - bgc[1]) ** 2 + (p[o + 2] - bgc[2]) ** 2 < T; };
        const step = (n, m2) => { if (seen[m2]) return; const o = n * 4, r = m2 * 4; if (like(m2) || ((p[o] - p[r]) ** 2 + (p[o + 1] - p[r + 1]) ** 2 + (p[o + 2] - p[r + 2]) ** 2 < S / 4 && (p[r] - bgc[0]) ** 2 + (p[r + 1] - bgc[1]) ** 2 + (p[r + 2] - bgc[2]) ** 2 < T * 2.2)) add(m2); };
        for (let x = 0; x < w; x++) { if (like(x)) add(x); if (like((H - 1) * w + x)) add((H - 1) * w + x); } for (let y = 0; y < H; y++) { if (like(y * w)) add(y * w); if (like(y * w + w - 1)) add(y * w + w - 1); }
        while (a < z) { const n = q[a++], x = n % w; if (x) step(n, n - 1); if (x < w - 1) step(n, n + 1); if (n >= w) step(n, n - w); if (n < w * (H - 1)) step(n, n + w); }
        if (z < w * H * 0.01 || z > w * H * 0.995) return app.toast('No plain background found. This works best when the background is mostly one color.');
        for (let k2 = 0; k2 < z; k2++) p[q[k2] * 4 + 3] = 0;
        // Soften the cut edge by one pixel.
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < w - 1; x++) { const n = y * w + x; if (!seen[n]) { const c = seen[n - 1] + seen[n + 1] + seen[n - w] + seen[n + w]; if (c) p[n * 4 + 3] = Math.min(p[n * 4 + 3], 255 - c * 55); } }
        g.putImageData(D, 0, 0);
        const asset = await window.roam.addAsset(new Uint8Array(await (await cv.convertToBlob({ type: 'image/png' })).arrayBuffer()), 'png');
        doc().run('Remove background', () => doc().set(id, { asset, nw: w, nh: H, frames: undefined, still: undefined, pause: undefined }));
      } catch (e) { app.toast('The background could not be removed. ' + e.message); } finally { done(); }
    },
    async camera(scan) {
      let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 } } }); } catch { return app.toast('No camera is available. Check that one is connected and that Windows allows desktop apps to use it.'); }
      const v = h('video', { autoplay: true, playsInline: true, muted: true, class: 'cam' }); v.srcObject = st;
      const d = app.dialog({ title: scan ? 'Scan a document' : 'Take a photo', body: h('div', {}, v, scan && h('p', { class: 'hint' }, 'Hold the page flat and fill the frame. The scan is cleaned up to black on white.')), actions: [{ label: 'Cancel' }, { label: scan ? 'Scan' : 'Take photo', primary: true, run: async () => {
        const c = h('canvas', { width: v.videoWidth, height: v.videoHeight }), g = c.getContext('2d'); g.drawImage(v, 0, 0);
        if (scan) { const D = g.getImageData(0, 0, c.width, c.height), p = D.data; for (let n = 0; n < p.length; n += 4) { const y = clamp(((p[n] * 0.3 + p[n + 1] * 0.59 + p[n + 2] * 0.11) - 70) * 1.9, 0, 255); p[n] = p[n + 1] = p[n + 2] = y; } g.putImageData(D, 0, 0); }
        const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92)); M.placeAll([await M.item(scan ? 'Scan.jpg' : 'Photo.jpg', new Uint8Array(await b.arrayBuffer()), 'image/jpeg')]);
      } }], onclose: () => st.getTracks().forEach((t) => t.stop()) });
      return d;
    },

    /* ---------- Quick Look ---------- */
    look(ids) {
      const its = ids.map((id) => doc().get(id)).filter((i) => i?.asset && i.type !== 'link'); if (!its.length) return false;
      let n = 0, timer = 0, page = 1, shut = false; const stage = h('div', { class: 'ql-stage' }), name = h('b', {}), info = h('span', { class: 'ql-info' }), back = h('div', { class: 'ql-back' });
      const close = async () => {
        if (shut) return; shut = true; clearInterval(timer); document.removeEventListener('keydown', key, true); const full = !!document.fullscreenElement; if (full) document.exitFullscreen(); for (const v of box.querySelectorAll('video,audio')) v.pause();
        const done = () => { if (leaving === done) leaving = null; box.remove(); lift(null); }; leaving = done; box.classList.add('bye'); bd()?.el.focus({ preventScroll: true }); await flight(its[n], stage, back, head, full ? 'fade' : 'close'); if (leaving === done) done();
      };
      const go = async (d) => { n = (n + d + its.length) % its.length; page = 1; const p = show(); lift(its[n]); if (!calm()) stage.animate({ transform: [`translateX(${d * 48}px)`, 'none'], opacity: [0, 1] }, { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1)' }); await p; };
      const show = async () => {
        const i = its[n]; name.textContent = i.alt || i.name || 'Item'; info.textContent = its.length > 1 ? `${n + 1} of ${its.length}` : ''; stage.replaceChildren();
        if (i.type === 'image' || i.type === 'video') stage.append(framed(i));
        else if (i.type === 'audio') stage.append(h('audio', { src: assetUrl(i.asset), controls: true, autoplay: true }));
        else if (i.type === 'model') { const c = h('div', { class: 'ql-3d' }), v = await import('./viewers.js'); stage.append(c); const q = { ...i, view: [...(i.view || [0.6, 0.35])], w: 820, h: 620 }; await v.drawModel(q, c); c.onpointerdown = (e) => { c.setPointerCapture(e.pointerId); c.onpointermove = (m) => { q.view[0] -= m.movementX * 0.01; q.view[1] = clamp(q.view[1] + m.movementY * 0.01, -1.5, 1.5); v.drawModel(q, c, 1.3); }; c.onpointerup = () => { c.onpointermove = null; }; }; }
        else if (i.type === 'pdf') { const v = await import('./viewers.js'), list = h('div', { class: 'ql-pdf', tabIndex: 0 }); stage.append(list); for (let k = 1; k <= (i.pages || 1) && its[n] === i && list.isConnected; k++) list.append(await v.pdfPage(i.asset, k, 1200)); }
        else if (/\.(txt|md|csv|json|log|js|py|html|css|xml)$/i.test(i.name || '') && i.bytes < 2e6) stage.append(h('pre', { tabIndex: 0 }, await (await fetch(assetUrl(i.asset))).text()));
        else stage.append(h('div', { class: 'ql-file' }, icon(fileKind(extOf(i.name)), 90), h('b', {}, i.name), h('span', {}, bytes(i.bytes))));
      };
      const play = () => { if (timer) { clearInterval(timer); timer = 0; } else { if (!document.fullscreenElement) box.requestFullscreen?.(); timer = setInterval(() => go(1), 4000); } pb.classList.toggle('on', !!timer); };
      const key = (e) => { const k = e.key; if (!['Escape', ' ', 'ArrowLeft', 'ArrowRight'].includes(k)) return; if ((k === ' ') && /VIDEO|AUDIO|BUTTON/.test(e.target.tagName)) return; e.preventDefault(); e.stopPropagation(); if (k === 'Escape' || k === ' ') close(); else if (its.length > 1) go(k === 'ArrowLeft' ? -1 : 1); };
      const pb = btn({ ic: 'i:play', title: 'Play slideshow', onclick: play });
      const head = h('header', {}, btn({ ic: 'i:x', title: 'Close', onclick: close }), its.length > 1 && btn({ ic: 'i:caret-left', title: 'Previous', onclick: () => go(-1) }), its.length > 1 && btn({ ic: 'i:caret-right', title: 'Next', onclick: () => go(1) }), name, info, h('i', { class: 'sp' }), its.length > 1 && pb, btn({ ic: 'i:corners-out', title: 'Full screen', onclick: () => (document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen()) }), btn({ ic: 'i:download-simple', title: 'Save a copy', onclick: () => window.roam.saveAssetAs(its[n].asset, its[n].name) }), btn({ label: 'Open', cls: 'solid', onclick: () => window.roam.openAsset(its[n].asset, its[n].name) })), box = h('div', { class: 'ql', role: 'dialog', 'aria-label': 'Quick Look' }, back, head, stage);
      box.addEventListener('pointerdown', (e) => { if (e.target === stage || e.target === box) close(); });
      leaving?.(); document.body.append(box); document.addEventListener('keydown', key, true); show(); box.querySelector('button').focus(); flight(its[0], stage, back, head, 'open'); lift(its[0]); return true;
    },
  };
  return M;
}
