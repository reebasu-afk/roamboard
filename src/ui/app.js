import { h, icon, btn, uid, debounce, plain, r2, safeUrl } from './util.js';
import { Doc, vet } from './doc.js';
import { Board, hasText } from './board.js';
import { makeOps } from './ops.js';
import { makeTables } from './tables.js';
import { makeMedia } from './media.js';
import { Ink, Pen, Points, Crop, Spin, Place, Hand } from './modes.js';
import { route } from './lines.js';
import { renderBar, renderDraw, shapePicker } from './bar.js';
import { Scenes, Find } from './panels.js';
import { Home } from './home.js';
import { makeCommands, MENUS, TOOL_IDS } from './commands.js';
import { exportPNG } from './print.js';
import * as ui from './ui.js';
import { Dock, OPENS, edges } from './dock.js';
import { glass, glide } from './glass.js';
import { windowButtons } from './frame.js';
import { Wheel } from './wheel.js';
import { animated } from './pics.js';
import { BG_ID, BACKGROUNDS, LOOKS, applyLook, backgroundPanel, findBg, isLens, isLight, lookOf, lookPanel, lookTiles, paintSurface, same, shapeStyle, STYLES, warm } from './skin.js';
import { updateRow } from './update.js';

const roam = window.roam;
const DEFAULTS = { theme: 'dark', look: 'night', style: 'lens', glass: 55, dock: 'bottom', dockRoll: true, brushed: true, grid: true, snapGrid: false, connectors: true, centerGuides: true, edgeGuides: true, sizing: true, spacing: true, updates: true, presets: {}, recentShapes: [], ink: { tool: 'pen', color: 'auto', op: 1, sizes: {}, angle: 40, smooth: 50, hold: 'auto', erase: 'pixel' } };

class App {
  async start() {
    await Promise.all(['', '700 '].flatMap((w) => ['a', 'Ā', 'Я'].map((t) => document.fonts.load(w + '20px "Roam Marker"', t)))).catch(() => {}); // text is measured, so the face must be ready first
    this.index = await roam.index();
    this.prefs = { ...DEFAULTS, ...this.index.settings.ui }; this.prefs.ink = { ...DEFAULTS.ink, ...this.prefs.ink };
    if (!this.prefs.v6) { Object.assign(this.prefs, { v6: true, look: 'night', style: 'lens', theme: 'dark' }); roam.setTheme('dark'); roam.settings({ ui: this.prefs, theme: 'dark' }); } // 0.6 moved everyone to Clear lens, once
    this.toast = ui.toast; this.dialog = ui.dialog; this.closePopovers = () => ui.closePops();
    this.savePrefs = debounce(() => roam.settings({ ui: this.prefs, theme: this.prefs.theme }), 300);
    this.ops = makeOps(this); this.tables = makeTables(this); this.media = makeMedia(this); this.scenes = new Scenes(this); this.finder = new Find(this);
    this.cmd = makeCommands(this); this.keys = new Map(); for (const c of Object.values(this.cmd)) for (const k of [c.k, c.k2]) if (k && k !== 'Space' && k !== 'Enter') this.keys.set(k, c);
    this.aheadSoon = debounce(() => { const b = this.board; if (b?.sel.size === 1 && !b.drag) this.media.ahead(b.selected[0]); }, 160); this.saveSoon = debounce(() => (this.board?.drag?.on ? this.saveSoon() : this.save()), 450); // never in the middle of a stroke or a move
    this.barSoon = debounce(() => { this.barLater.cancel(); renderBar(this); }, 0); this.barLater = debounce(() => renderBar(this), 160); // while typing, the format bar waits for a pause
    this.root = document.getElementById('app'); this.homeView = new Home(this); this.shell(); windowButtons(); this.applyPrefs(); setTimeout(warm, 1500);
    this.events(); this.home();
    roam.on('update', (u) => this.updated(u)); roam.update().then((u) => { this.updated(u); if (u.last) this.toast(u.last.ok ? `Roamboard is now version ${u.now}` : `The update to ${u.last.version} did not go through. You can try again.`, 6000); });
    roam.on('flush', async () => { try { this.board?.stopEdit(); this.doc?.commit(); if (this.board) this.board.setMode(null); this.savePrefs.flush(); await this.save(true); } finally { roam.flushed(); } });
    roam.on('open-file', (f) => this.importFile(f));
    const f = await roam.launchFile(); if (f) this.importFile(f);
  }

  /* ---------- frame ---------- */
  shell() {
    this.titleEl = h('input', { class: 'title', 'aria-label': 'Board name', maxlength: 120, spellcheck: false, onchange: () => this.rename(this.titleEl.value), onkeydown: (e) => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') { if (e.key === 'Escape') this.titleEl.value = this.doc.title; this.titleEl.blur(); this.board.el.focus(); } } });
    this.star = btn({ ic: 'i:star', title: 'Favorite', onclick: () => this.toggleFav() }); this.stat = h('span', { class: 'stat' });
    const U = (id, ic) => btn({ ic, title: this.cmd[id].l, key: this.cmd[id].k, onclick: () => this.run(id), 'data-c': id });
    this.undoB = U('undo', 'i:arrow-u-up-left'); this.redoB = U('redo', 'i:arrow-u-up-right'); this.exportB = btn({ ic: 'i:export', label: 'Export', cls: 'solid', onclick: () => ui.menu(this.exportB, this.items(['exportBoard', 'pdf', 'png']), { side: 'end' }) });
    this.menuB = btn({ ic: 'i:list', title: 'Menu', key: 'Alt', onclick: () => this.mainMenu(this.menuB) });
    this.top = h('header', { class: 'top' }, h('div', { class: 'topl glass' }, btn({ ic: 'i:caret-left', title: 'All boards', onclick: () => this.home() }), this.menuB, this.titleEl, this.star, this.stat), h('div', { class: 'topr glass' }, this.undoB, this.redoB, btn({ ic: 'i:magnifying-glass', title: 'Find', key: 'Ctrl+F', onclick: () => this.run('find') }), this.exportB));
    const R = (ic, label, run, id, c) => btn({ ic, title: label, key: c && this.cmd[c].k, cls: 'tool', onclick: run, 'data-t': id }), arm = (k) => () => (this.board.mode?.kind === k ? this.board.setMode(null) : this.arm(k));
    this.shapeB = R('i:shapes', 'Shapes and lines', () => this.openShapes(true), 'shape', 't_shape');
    this.rail = h('nav', { class: 'rail', 'aria-label': 'Add to board' }, R('i:cursor', 'Select', () => this.run('select'), 'select', 'select'), R('i:hand', 'Move around the board', () => (this.board.mode?.name === 'hand' ? this.board.setMode(null) : this.hand()), 'hand', 'hand'), h('i', { class: 'vr' }), R('i:note', 'Sticky note', arm('note'), 'note', 't_note'), R('i:text-t', 'Text box', arm('text'), 'text', 't_text'), this.shapeB, R('i:scribble', 'Draw', () => (this.board.mode?.ink ? this.board.setMode(null) : this.draw()), 'draw', 't_draw'), R('i:table', 'Table', arm('table'), 'table', 't_table'), R('i:image', 'Pictures and files', (e) => ui.menu(e.currentTarget, this.items(['media', 'file', 'link', '-', 'camera', 'scan']), { side: this.toolSide }), 'media'), h('i', { class: 'vr' }), R('i:flow-arrow', 'Connectors', () => this.run('connectors'), 'connectors'));
    this.zoomB = btn({ label: '100%', cls: 'num', title: 'Zoom', onclick: (e) => ui.menu(e.currentTarget, this.items(['zoomIn', 'zoomOut', 'zoom100', '-', 'fit', 'fitSel']), { side: 'up' }) });
    this.gridB = btn({ ic: 'i:grid-four', title: 'Background lines', onclick: () => this.run('grid') });
    this.lookB = btn({ ic: 'i:palette', title: 'Appearance', onclick: () => this.appearance() });
    this.barEl = h('div', { class: 'bar', role: 'toolbar', 'aria-label': 'Format', hidden: true }); this.drawEl = h('div', { class: 'tray', role: 'toolbar', 'aria-label': 'Drawing tools', hidden: true }); this.modeEl = h('div', { class: 'modebar', hidden: true });
    for (const e of [this.barEl, this.drawEl, this.rail, this.top]) e.addEventListener('mousedown', (x) => { if (!x.target.closest('input')) x.preventDefault(); });
    document.addEventListener('mousedown', (e) => { if (e.target.closest('.pop') && !e.target.closest('input,select,textarea')) e.preventDefault(); });
    this.stage = h('div', { class: 'stage' }); this.empty = h('div', { class: 'blank' }, h('b', {}, 'Start anywhere'), h('span', {}, 'Pick a tool, paste something, or drop files here.'));
    this.boardView = h('div', { class: 'boardview' }, this.top, this.stage, this.rail, this.barEl, this.drawEl, this.modeEl, this.finder.el, this.scenes.list, h('div', { class: 'botl' }, this.scenes.nav, h('div', { class: 'chipbar' }, btn({ ic: 'i:minus', title: 'Zoom out', key: 'Ctrl+-', onclick: () => this.run('zoomOut') }), this.zoomB, btn({ ic: 'i:plus', title: 'Zoom in', key: 'Ctrl+=', onclick: () => this.run('zoomIn') }))), h('div', { class: 'botr chipbar' }, this.gridB, this.lookB));
    for (const e of this.boardView.querySelectorAll('.glass,.chipbar,.bar,.tray,.modebar,.scenelist,.findbar,.rail')) glass(e); glass(this.homeView.side); this.dock = new Dock(this);
  }
  applyPrefs() {
    const p = this.prefs, c = document.documentElement.classList; c.toggle('brushed', !!p.brushed); c.toggle('lightcanvas', !!p.lightCanvas); applyLook(p); this.dock.place(); this.paintBg(); this.gridB.classList.toggle('on', p.grid); this.rail.querySelector('[data-t=connectors]').classList.toggle('on', p.connectors); this.homeView.el.classList.toggle('noside', !!p.hideSide); this.board?.paintView();
  }
  /* ---------- background ---------- */
  get bg() { return this.doc?.get(BG_ID) || lookOf(this.prefs).bg; }
  setBg(v, live) { if (v && !this.prefs.grid && v.p !== 'plain') this.setPrefs({ grid: true }); this.doc.run('Background', () => (v ? this.doc.put({ id: BG_ID, type: 'bg', z: 0, c: v.c, p: v.p, t: v.t || 'none' }) : this.doc.del(BG_ID)), live && 'bg'); this.paintBg(); }
  paintBg() { if (!this.doc) return; for (const e of [this.board?.el, this.empty]) if (e) paintSurface(e, this.bg); const r = document.documentElement; r.style.setProperty('--mk', isLight(this.bg) ? '#232322' : '#fbfaf6'); r.style.setProperty('--bgc', this.bg.c === 'mat' ? 'var(--mat0)' : this.bg.c); this.board?.paintView(); this.board?.pointer(); if (this.scenes?.open) this.scenes.draw(); }
  // The minimize, maximize and close buttons are drawn by Windows. Their color follows what is behind them.
  bgMenu() {
    const own = this.doc.get(BG_ID), off = this.doc.readOnly;
    return [{ l: 'Same as theme', on: !own, off, run: () => this.setBg(null) }, '-', ...BACKGROUNDS.map((b) => (b === '-' ? b : { l: b[0], off, on: !!own && same(own, b[1]), run: () => this.setBg(b[1]) })), '-', { l: 'Color and pattern…', off, run: () => ui.pop(this.gridB, backgroundPanel(this), { side: 'end', label: 'Background' }) }];
  }
  lookMenu() { return Object.entries(LOOKS).map(([k, L]) => ({ l: L.n, on: lookOf(this.prefs) === L, run: () => this.setLook(k) })); }
  get toolSide() { return OPENS[this.dock.side]; }
  appearance() { if (!this.board) return this.settings(); ui.pop(this.lookB, lookPanel(this), { side: 'end', label: 'Appearance' }); }
  setMode(v) { this.setPrefs({ theme: v }); roam.setTheme(v); }
  setLook(k) { this.setPrefs({ look: k }); if (!this.board) this.homeView.draw(); else if (this.doc.get(BG_ID)) this.toast('This board has its own background. Right-click it and choose Background, Same as theme to change that too.', 6000); }
  setPrefs(p) { Object.assign(this.prefs, p); this.savePrefs(); this.applyPrefs(); }
  busy(t) { const e = glass(h('div', { class: 'toast busy', role: 'status' }, h('i', { class: 'spin' }), t), true); document.body.append(e); return () => e.remove(); }
  info() { return this.doc && this.index.boards[this.doc.id]; }

  /* ---------- boards ---------- */
  async store(data, extra = {}) { const id = uid(), now = Date.now(); const b = { ...data, id, meta: { ...data.meta, sync: undefined } }; await roam.saveBoard(b); await roam.patchBoard(id, { title: b.title || 'Untitled', created: now, modified: now, ...extra }); this.index = await roam.index(); return id; }
  async create(extra, bg) { const id = await this.store({ title: 'Untitled', items: bg ? [{ id: BG_ID, type: 'bg', z: 0, t: 'none', ...bg }] : [] }, extra); return this.open(id); }
  async open(id) {
    await this.leave(); const d = await roam.loadBoard(id); if (!d) return this.toast('This board could not be read. Its file may be damaged.', 6000);
    if (d.meta) delete d.meta.sync; // left by 0.10 and 0.11, which could share boards online
    await roam.patchBoard(id, { opened: Date.now() }); this.index = await roam.index(); this.show(new Doc({ ...d, id, title: this.index.boards[id].title }));
    if (!d.meta?.view && this.doc.items.size) this.board.fitAll();
  }
  show(doc) {
    this.doc = doc; this.rail._at = null; this.dock.unroll(true); this.board = new Board(this, doc); this.lastClick = null; this.pasteN = 0; this.scenes.at = -1; this.scenes.open = false;
    this.paintBg(); this.stage.replaceChildren(this.empty, this.board.el); this.root.replaceChildren(this.boardView); this.root.classList.remove('athome'); setTimeout(() => requestIdleCallback(() => this.wheel.warm()), 700); this.dock.place(); this.titleEl.value = doc.title;
    if (!doc.meta.view) { const s = this.board.size; this.board.setView({ x: s.w / 2, y: s.h / 2, z: 1 }); }
    this.board.el.addEventListener('pointerup', (e) => { if (!this.board.hit(e)) this.lastClick = this.board.toWorldPt(e); }); this.drops(this.board.el);
    this.board.remeasure(); this.scenes.draw(); this.syncTop(); this.onView(); renderBar(this); this.onMode(); this.board.el.focus({ preventScroll: true });
    document.fonts.ready.then(() => this.board?.drawOver());
  }
  async leave() {
    if (!this.board) return true;
    this.finder.hide(); if (this.board.mode) this.board.setMode(null); this.board.stopEdit(); this.doc.commit(); await this.save(true); this.board.destroy(); this.board = null; this.doc = null; ui.closePops(); return true;
  }
  async home() { await this.leave(); document.title = 'Roamboard'; this.root.replaceChildren(this.homeView.el); this.root.classList.add('athome'); this.homeView.sel.clear(); await this.homeView.refresh(); }
  // Dirty tracking keeps "Date changed" honest: looking around does not count as a change.
  async save(force) {
    this.saveSoon.cancel(); const { doc, board } = this; if (!doc || !board) return;
    const moved = JSON.stringify(doc.meta.view) !== JSON.stringify(board.view); if (!this.dirty && !(force && moved)) return;
    const was = this.dirty; this.dirty = false; doc.meta.view = { ...board.view };
    try { await roam.saveText(doc.id, doc.toText()); if (was) { const p = { title: doc.title, modified: Date.now() }; await roam.patchBoard(doc.id, p); Object.assign(this.index.boards[doc.id] ||= { id: doc.id }, p); } this.stat.textContent = ''; } catch (e) { this.dirty = true; this.stat.textContent = 'Not saved'; this.toast('This board could not be saved. Check that the disk is not full. ' + e.message, 7000); }
  }
  async rename(t) { t = t.trim() || 'Untitled'; this.titleEl.value = t; if (t === this.doc.title) return; this.doc.title = t; this.dirty = true; document.title = t; await this.save(); }
  async toggleFav() { const b = this.info(); b.favorite = !b.favorite; await roam.patchBoard(b.id, { favorite: b.favorite }); this.syncTop(); }
  async dupBoard() { this.board.stopEdit(); await this.save(true); const id = await this.store({ ...this.doc.toJSON(), title: this.doc.title + ' copy' }, { folder: this.info()?.folder }); await this.open(id); }
  async importFile(path) {
    const done = this.busy('Opening board');
    try { const d = await roam.importBoard(path); if (!d) return; await this.leave(); const id = await this.store({ title: String(d.title || 'Untitled').slice(0, 120), meta: d.meta?.view ? { view: d.meta.view } : {}, items: (d.items || []).map(vet).filter(Boolean) }); await this.open(id); this.board.fitAll(); } catch (e) { this.toast(e.message.replace(/^.*?Error: /, ''), 5000); } finally { done(); }
  }
  async exportBoard(id) { this.board?.stopEdit(); if (this.doc) await this.save(true); const d = this.doc && !id ? this.doc.toJSON() : await roam.loadBoard(id); const f = await roam.exportBoard({ ...d, id: undefined, meta: { ...d.meta, sync: undefined } }); if (f) this.toast('Board exported. Anyone with Roamboard can open the file.', 5000); }

  /* ---------- keeping the frame in step ---------- */
  onDoc(ids, why) {
    if (why === 'commit') { this.dirty = true; this.saveSoon(); }
    this.empty.hidden = this.doc.order.length > 0;
    if (ids.some((i) => i && (this.doc.get(i)?.type === 'scene' || !this.doc.get(i))) || (this.scenes.open && why === 'commit')) this.sceneSoon ||= setTimeout(() => { this.sceneSoon = 0; this.scenes.draw(); }, 200);
    if (why !== 'edit') { this.syncTop(); this.board?.editing ? this.barLater() : this.barSoon(); }
  }
  onSelect() { if (this.board?.typeInto && !this.board.sel.has(this.board.typeInto)) this.board.typeInto = null; this.barSoon(); if (this.board?.sel.size === 1) this.aheadSoon(); }
  onMode() {
    const m = this.board?.mode; if (m?.ink && this.scenes.open && innerWidth <= 1080) this.scenes.toggle(false); renderDraw(this); this.barSoon(); const lit = m?.ink ? 'draw' : m?.name === 'hand' ? 'hand' : m?.name === 'place' ? (m.kind === 'line' ? 'shape' : m.kind) : m ? '' : 'select'; for (const t of this.rail.querySelectorAll('.tool:not([data-t=connectors])')) t.classList.toggle('on', t.dataset.t === lit); this.dock.sync(); if (!this.dock.rolled) this.lit();
    const T = { pen: 'Click to add points, drag to curve. Click the first point to close, or press Enter to leave it open.', points: 'Drag points to reshape. Double-click a point to switch between a corner and a curve.', crop: 'Drag the picture or the frame.', spin: 'Drag to turn the object.', place: { note: 'Click where the note should go.', text: 'Click where the text should start, or drag to set its width.', table: 'Click where the table should go.', line: 'Drag from start to end. Ends stick to items they touch.' }[m?.kind] || 'Click to place the shape, or drag to size it.' }[m?.name]; this.modeEl.hidden = !T;
    if (T) this.modeEl.replaceChildren(h('span', {}, T), ...(m.name === 'crop' ? [btn({ ic: 'i:magnifying-glass-minus', title: 'Smaller picture', onclick: () => m.zoom(1 / 1.15) }), btn({ ic: 'i:magnifying-glass-plus', title: 'Larger picture', onclick: () => m.zoom(1.15) }), btn({ label: 'Show all', onclick: () => m.reset() })] : []), btn({ label: m.name === 'place' ? 'Cancel' : 'Done', cls: m.name === 'place' ? 'line' : 'solid', onclick: () => (m.name === 'pen' ? m.finish(false) : m.done ? m.done() : this.board.setMode(null)) }));
  }
  lit() { glide(this.rail, this.rail.querySelector('.tool.on:not([data-t=connectors])'), { drop: true }); }
  onView() { if (!this.board) return; this.zoomB.querySelector('span').textContent = Math.round(this.board.view.z * 100) + '%'; }
  syncTop() {
    if (!this.doc) return; const ro = this.doc.readOnly; this.undoB.disabled = ro || !this.doc.undos.length; this.redoB.disabled = ro || !this.doc.redos.length; const fav = !!this.info()?.favorite; this.star.replaceChildren(icon(fav ? 'i:star-fill' : 'i:star')); this.star.classList.toggle('faved', fav); this.star.setAttribute('aria-pressed', fav);
    this.titleEl.readOnly = ro; this.boardView.classList.toggle('ro', ro); document.title = this.doc.title;
    this.empty.hidden = this.doc.order.length > 0;
  }
  placeBar() {
    const el = this.barEl, b = this.board; if (!b || el.hidden || !b.sel.size) return; const q = b.boxAll(b.sel); if (!q) return;
    const a = b.toScreen(q), z = b.view.z, st = this.stage.getBoundingClientRect(), W = el.offsetWidth, H = el.offsetHeight, sd = this.dock.side, L = sd === 'left' ? 84 : 12, R = sd === 'right' ? 84 : 12, low = sd === 'bottom' ? 86 : 66, top = this.dock.low ? 132 : 62, table = b.selected[0]?.type === 'table';
    let y = st.top + a.y - H - (table ? 34 : b.prefs.connectors ? 42 : 18); if (y < st.top + top) { const under = st.top + a.y + q.h * z + 74; y = under + H < innerHeight - low ? under : st.top + top; }
    el.style.transform = `translate(${Math.round(Math.max(L, Math.min(innerWidth - W - R, st.left + a.x + (q.w * z) / 2 - W / 2)))}px,${Math.round(Math.min(y, innerHeight - H - low))}px)`;
  }
  assetReady(name) { if (!this.board) return; for (const [id, el] of this.board.nodes) { const i = this.doc.get(id); if (i?.asset === name) { el.item = { ...i, asset: '' }; this.board.refresh(el, i); } } }

  /* ---------- actions ---------- */
  run(id) { const c = this.cmd[id]; if (!c.if || c.if()) c.run(); }
  items(list) { return list.map((x) => { if (x === '-' || !x) return x; if (typeof x === 'object') return x.sub && Array.isArray(x.sub) ? { ...x, sub: this.items(x.sub) } : x; const c = this.cmd[x]; return { l: c.l, k: (c.k || c.hint)?.replace('ArrowLeft', '←').replace('ArrowRight', '→').replace('ArrowUp', '↑').replace('ArrowDown', '↓').replace('Delete', 'Del'), on: c.on ? c.on() : null, ic: c.ic, off: c.if ? !c.if() : false, run: c.run }; }); }
  mainMenu(a) { ui.menu(a, this.items(MENUS.main(this)), { side: 'start' }); }
  imageMenu(i) { return [...(animated(i) ? [{ l: i.pause ? 'Play' : 'Pause on the still frame', run: () => this.media.playPause(i.id) }, { l: 'Choose still frame…', run: () => this.media.frames(i.id, this.barEl.querySelector('[title="Choose still frame"]') || { x: innerWidth / 2, y: innerHeight / 3 }) }, '-'] : []), { l: 'Replace…', run: () => this.media.replace(i.id) }, { l: 'Original size', run: () => this.media.originalSize(i.id) }, { l: 'Remove background', run: () => this.media.removeBackground(i.id) }, '-', { l: 'Mask with shape', sub: [{ l: 'None', on: !i.mask, run: () => this.ops.each('Mask', { mask: undefined }) }, '-', ...['ellipse', 'round', 'diamond', 'hexagon', 'star', 'heart', 'cloud', 'drop'].map((s) => ({ l: { ellipse: 'Oval', round: 'Rounded rectangle', diamond: 'Diamond', hexagon: 'Hexagon', star: 'Star', heart: 'Heart', cloud: 'Cloud', drop: 'Drop' }[s], on: i.mask?.shape === s, run: () => this.ops.each('Mask', { mask: { shape: s } }) }))] }, ...this.items(['shadow', 'corners']), '-', { l: 'Save a copy…', run: () => roam.saveAssetAs(i.asset, i.name || 'Picture.png') }]; }
  menuAt(e, kind, data) {
    const at = e instanceof Element ? e : { x: e.clientX, y: e.clientY }, b = this.board, m = b.mode; let l;
    if (kind === 'canvas') { this.dropAt = null; const p = e.clientX != null ? b.toWorldPt(e) : null; this.lastClick = p; l = this.items(MENUS.canvas(this)).map((x) => (x.run && ['Sticky note', 'Text box', 'Table', 'Photo or video…', 'Shape or line…'].includes(x.l) ? { ...x, run: () => { this.dropAt = p; x.run(); } } : x)); }
    else if (kind === 'text') l = [{ l: 'Cut', k: 'Ctrl+X', run: () => document.execCommand('cut') }, { l: 'Copy', k: 'Ctrl+C', run: () => document.execCommand('copy') }, { l: 'Paste', k: 'Ctrl+V', run: () => this.pasteMenu() }, '-', ...this.items(['bold', 'italic', 'underline'])];
    else if (kind === 'strokes') l = [{ l: 'Duplicate', run: () => m.duplicate() }, { l: 'Merge', run: () => m.merge() }, { l: 'Separate', run: () => m.separate() }, '-', { l: 'Delete', danger: true, run: () => m.remove() }];
    else if (kind === 'point') { const s = data.mid; l = s ? [{ l: 'Add a point here', run: () => m.dbl(e, b.toWorldPt(e)) }] : [{ l: 'Corner', run: () => m.smooth(data.s, data.k, false) }, { l: 'Smooth curve', run: () => m.smooth(data.s, data.k, true) }, '-', { l: 'Delete point', run: () => m.removePoint() }]; }
    else {
      const s = b.selected, i = s[0], one = s.length === 1 ? i : null; if (!i) return;
      l = this.items([one && i.type === 'image' ? { l: 'Picture', sub: this.imageMenu(i) } : null, one && i.type === 'shape' ? { l: 'Change shape…', run: () => this.changeShape(at) } : null, one && i.type === 'shape' && !i.lock ? 'editable' : null, this.cmd.breakApart.if() ? 'breakApart' : null, ...(this.tables.current() && b.cells ? ['rowAbove', 'rowBelow', 'colBefore', 'colAfter', 'delRow', 'delCol'] : []), i.asset && i.type !== 'link' ? 'preview' : null, one?.asset && i.type !== 'link' ? { l: 'Open in its app', run: () => this.openAsset(i) } : null, s.length > 1 ? 'connect' : null, '-', 'cut', 'copy', 'paste', 'duplicate', 'del', '-', 'front', 'forward', 'backward', 'back', '-', s.length > 1 ? 'group' : null, s.some((q) => q.g) ? 'ungroup' : null, s.some((q) => q.lock) ? 'unlock' : 'lock', 'ratio', this.cmd.shadow.if() ? 'shadow' : null, '-', 'copyStyle', 'pasteStyle', one ? 'saveStyle' : null, '-', one ? 'describe' : null, 'pngSel'].filter(Boolean));
    }
    ui.menu(at, l, { side: 'start' });
  }
  async openAsset(i) { if ((await roam.openAsset(i.asset, i.name)) === 'shown') this.toast('This kind of file is shown in its folder, not opened, in case it isn’t safe.', 5000); }
  openShapes(arm) { if (arm) this.dropAt = null; ui.pop(this.shapeB, shapePicker(this, { onpick: (o) => (arm ? (o.line ? this.arm('line', o.line) : this.arm('shape', o)) : o.line ? this.ops.line(o.line) : this.ops.shape(o)) }), { side: this.toolSide, cls: 'wide', label: 'Shapes' }); }
  changeShape(at) { const p = at instanceof Element ? at.getBoundingClientRect() : at; ui.pop({ x: p.x, y: p.y }, shapePicker(this, { lines: false, pen: false, onpick: (o) => this.ops.changeShape(o) }), { cls: 'wide' }); }
  // After pulling a connector into empty space: choose what goes at the end of it.
  pickNext(line, p, side, from) {
    const s = this.board.toScreen(p), r = this.stage.getBoundingClientRect(); let picked = false; const src = this.doc.get(from);
    ui.pop({ x: s.x + r.left + 10, y: s.y + r.top + 10 }, shapePicker(this, { lines: false, pen: false, onpick: (o) => {
      picked = true; if (!this.doc.get(line)) return; const w = src.type === 'shape' ? Math.min(src.w, 260) : 150, H = o.d ? w / (o.a || 1) : src.type === 'shape' && !o.d ? src.h * (w / src.w) : 100, op = { n: 's', s: 'n', e: 'w', w: 'e' }[side], [ox, oy] = { w: [0, H / 2], e: [w, H / 2], n: [w / 2, 0], s: [w / 2, H] }[op];
      const st = src.type === 'shape' ? { fill: src.fill, stroke: src.stroke, sw: src.sw, size: src.size, color: src.color } : { ...shapeStyle(this.bg), size: 18 };
      const id = this.doc.run('Add shape', () => { const n = this.doc.put({ type: 'shape', r: 0, x: p.x - ox, y: p.y - oy, w, h: H, ...st, ...(o.d ? { d: o.d, name: o.n } : { shape: o.shape }) }); this.doc.set(line, { to: { id: n.id, side: op } }); return n.id; }); this.board.select([id]);
    } }), { cls: 'wide', onclose: () => { if (!picked && this.doc?.get(line)) this.board.select([line]); } });
  }
  // Pick a tool: the pointer changes, and the next click or drag on the board uses it.
  arm(kind, o) { this.board.stopEdit(); this.board.clear(); this.board.setMode(new Place(this, kind, o)); }
  hand() { this.board.stopEdit(); this.board.setMode(new Hand(this)); }
  draw(tool) { const b = this.board; if (!b.mode?.ink) { b.stopEdit(); b.clear(); b.setMode(new Ink(this)); } if (tool) b.mode.set({ tool }); }
  tip(d) { const m = this.board.mode, s = m.st.sizes; m.set({ sizes: { ...s, [m.tool]: Math.max(0, Math.min(4, (s[m.tool] ?? 1) + d)) } }); }
  renderDraw() { renderDraw(this); }
  pen() { this.board.clear(); this.board.setMode(new Pen(this)); }
  editPoints(id) { this.board.select([id]); this.board.setMode(new Points(this, id)); }
  crop(id) { if (this.doc.readOnly || this.doc.get(id)?.type !== 'image') return; this.board.select([id], { expand: false }); this.board.setMode(new Crop(this, id)); }
  spin(id) { if (!this.doc.readOnly) this.board.setMode(new Spin(this, id)); }
  quickLook(ids) { if (!this.media.look(ids)) { const i = this.doc.get(ids[0]); if (i?.type === 'link') roam.openUrl(i.url); } }
  routeOf(i) { return route(i, this.board.ctx.get, i.from || i.to ? 5 : 0); }
  undo() { this.board.stopEdit(); const ids = this.doc.undo(); if (ids?.length && !this.board.mode) this.board.select(ids, { expand: false }); }
  redo() { this.board.stopEdit(); const ids = this.doc.redo(); if (ids?.length && !this.board.mode) this.board.select(ids, { expand: false }); }
  async linkDialog() { const v = await ui.ask({ title: 'Add a link', placeholder: 'https://', ok: 'Add' }); if (v?.trim()) this.media.addLink(v.trim()); }
  async editLink(id) { const i = this.doc.get(id), v = await ui.ask({ title: 'Edit link', value: i.url }); const u = v && safeUrl(/^[a-z]+:/i.test(v) ? v : 'https://' + v); if (v && !u) return this.toast('That does not look like a web address.'); if (u && u !== i.url) { this.doc.run('Edit link', () => this.doc.set(id, { url: u, title: undefined, asset: undefined })); this.media.refreshLink(id); } }
  async describe() { const i = this.board.selected[0], v = await ui.ask({ title: 'Description', value: i.alt || '', multi: true, hint: 'Read aloud by screen readers, and found by search.' }); if (v != null) this.doc.run('Description', () => this.doc.set(i.id, { alt: v.trim().slice(0, 2000) || undefined })); }
  saveSelection() { return exportPNG(this, this.board.boxAll(this.board.sel), this.doc.title + ' - selection'); }
  async pasteMenu() {
    if (this.board.editing) { const t = await navigator.clipboard.readText(); return document.execCommand('insertText', false, t); }
    try { const dt = new DataTransfer(); for (const it of await navigator.clipboard.read()) for (const t of it.types) { const b = await it.getType(t); if (t.startsWith('image/')) dt.items.add(new File([b], 'Pasted picture.' + t.split('/')[1].replace('jpeg', 'jpg'), { type: t })); else dt.setData(t, await b.text()); } if (this.lastCopy && dt.getData('text/plain') === this.lastCopy.text) dt.setData('application/x-roamboard', this.lastCopy.data); await this.ops.pasteData(dt); } catch { this.toast('Use Ctrl+V to paste.'); }
  }
  // Formatting goes to the text being edited, or to everything selected.
  fmt(kind, v) {
    const b = this.board, ed = b.editing; if (!b || this.doc.readOnly) return;
    const ex = (c, a) => { document.execCommand('styleWithCSS', false, true); document.execCommand(c, false, a); };
    const range = getSelection(), some = ed && !range.isCollapsed && ed.el.contains(range.anchorNode);
    if (ed && 'bius'.includes(kind) && kind.length === 1) { ex({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[kind]); b.saveText(); return this.barSoon(); }
    if (some && kind === 'color') { ex('foreColor', v === 'auto' ? '#010203' : v); if (v === 'auto') ed.el.querySelectorAll('[style]').forEach((e) => { if (e.style.color === 'rgb(1, 2, 3)') e.style.color = ''; }); b.saveText(); return undefined; }
    if (some && kind === 'font' && v) { ex('fontName', v); b.saveText(); return this.barSoon(); }
    if (some && (kind === 'size' || kind === 'step')) { const i = this.doc.get(ed.id), base = parseFloat(getComputedStyle(ed.el).fontSize), n = range.anchorNode.nodeType === 3 ? range.anchorNode.parentElement : range.anchorNode, now = parseFloat(getComputedStyle(n).fontSize) / base, to = kind === 'size' ? v / (i.size || 18) : now * (v > 0 ? 1.15 : 1 / 1.15); ex('fontSize', 7); ed.el.querySelectorAll('[style*="xxx-large"]').forEach((e) => { e.style.fontSize = r2(to) + 'em'; e.querySelectorAll('[style*="font-size"]').forEach((q) => (q.style.fontSize = '')); }); b.saveText(); return this.barSoon(); }
    if (ed && kind === 'list') { if (v === 'none') { const l = range.anchorNode?.parentElement?.closest('ol,ul'); ex(l?.tagName === 'OL' ? 'insertOrderedList' : 'insertUnorderedList'); } else { const tag = v === 'number' ? 'OL' : 'UL', cur = range.anchorNode && (range.anchorNode.closest?.('ol,ul') || range.anchorNode.parentElement?.closest('ol,ul')); if (cur?.tagName !== tag) ex(v === 'number' ? 'insertOrderedList' : 'insertUnorderedList'); const l = getSelection().anchorNode?.parentElement?.closest('ol,ul') || ed.el.querySelector(tag); if (l) l.style.listStyleType = { bullet: 'disc', dash: '"–  "', number: 'decimal' }[v]; } b.saveText(); return undefined; }
    const c = b.cells && !ed ? this.tables.range() : null, s = c ? { ...b.selected[0], ...b.selected[0]?.cells?.[c.r0]?.[c.c0] } : b.editable.find((i) => hasText(i) || i.type === 'table'); if (!s) return;
    if (ed?.cell && kind !== 'list') { b.commitText(); const cell = this.doc.get(ed.id).cells[ed.cell.r][ed.cell.c], p = kind === 'step' ? { size: r2((cell.size || s.size || 16) * (v > 0 ? 1.12 : 1 / 1.12)) } : { [kind]: v }; return this.tables.styleCells(p); }
    if (kind === 'list') return this.ops.list(v);
    if (kind === 'step') { if (c) return this.tables.eachCell('Text size', (q) => ({ size: Math.max(4, r2((q.size || s.size || 16) * (v > 0 ? 1.12 : 1 / 1.12))) })); return this.ops.each('Text size', (i) => (hasText(i) || i.type === 'table' ? { size: Math.max(4, r2((i.size || 18) * (v > 0 ? 1.12 : 1 / 1.12))) } : null), 'size'); }
    if ('bius'.includes(kind) && kind.length === 1) return this.ops.textStyle({ [kind]: s[kind] ? undefined : true });
    this.ops.textStyle({ [kind]: v === 'auto' ? undefined : v });
  }

  /* ---------- settings and help ---------- */
  settings(tab = 'look') {
    const p = this.prefs;
    const row = (l, el, small) => h('label', { class: 'setr' }, h('span', {}, l, small && h('small', {}, small)), el), group = (l, el, small) => h('div', { class: 'setr' }, h('span', {}, l, small && h('small', {}, small)), el);
    const sw = (k, l, small) => row(l, h('input', { type: 'checkbox', class: 'sw2', role: 'switch', checked: !!p[k], onchange: (e) => this.setPrefs({ [k]: e.target.checked }) }), small), set = (...k) => h('div', { class: 'set' }, k);
    const seg = (o, v, f) => ui.seg(Object.entries(o).map(([v, l]) => ({ v, l })), v, (x) => { f(x); draw(); });
    const T = {
      look: ['Appearance', 'i:palette', () => [set(h('div', {}, lookTiles(this, draw))), set(group('Glass', seg(STYLES, isLens(p) ? 'lens' : 'smoked', (v) => this.setPrefs({ style: v }))), ui.slider('Clarity', p.glass ?? 55, { step: 5, unit: '%', on: (v) => this.setPrefs({ glass: v }) }), group('Windows and menus', seg({ dark: 'Dark', light: 'Light', system: 'System' }, p.theme, (v) => this.setMode(v)))), set(group('Toolbar', edges(this, draw), 'You can also drag it to any side.'), sw('dockRoll', 'Roll up when not in use', 'It shrinks to the tool you are using, and opens when the mouse comes close.'))]],
      board: ['Board', 'i:squares-four', () => [set(sw('brushed', 'Marker ink in text', 'Letters look drawn with a marker.'), sw('lightCanvas', 'Lighter cutting mat', 'Used when windows and menus are dark.')), set(sw('grid', 'Background lines'), sw('snapGrid', 'Snap to grid'), sw('connectors', 'Connector handles', 'Pull a line out of a selected item.')), set(sw('centerGuides', 'Center guides'), sw('edgeGuides', 'Edge guides'), sw('sizing', 'Match sizes'), sw('spacing', 'Match spacing')), Object.keys(p.presets || {}).length ? set(group('Saved styles', btn({ label: 'Reset', cls: 'line', onclick: (e) => { this.setPrefs({ presets: {} }); e.currentTarget.disabled = true; } }))) : null]],
      about: ['Help', 'i:info', () => [set(h('p', { class: 'hint' }, 'Your boards are stored only on this PC. Roamboard has no account and sends no usage data.')), set(updateRow(this, group), this.upd?.able && sw('updates', 'Look for new versions', 'Asks GitHub once a day. Nothing about you or your boards is sent.')), set(group('Keyboard shortcuts', btn({ label: 'Show', cls: 'line', onclick: () => this.shortcuts() })), group('Open-source licenses', btn({ label: 'Show', cls: 'line', onclick: async () => { const t = await (await fetch('third-party-licenses.txt')).text(); ui.dialog({ title: 'Open-source licenses', body: h('pre', { class: 'lic', tabIndex: 0 }, t) }); } })))]],
    };
    const page = h('div', { class: 'page' }), tabs = h('div', { class: 'tabs', role: 'tablist' }, Object.entries(T).map(([k, [l, ic]]) => h('button', { type: 'button', class: 'tab', role: 'tab', data: { k }, onclick: () => { tab = k; page.scrollTop = 0; draw(); } }, icon(ic, 18), l)));
    const draw = () => { page.replaceChildren(h('h3', {}, T[tab][0]), ...T[tab][2]().filter(Boolean)); for (const b of tabs.children) if (b.dataset.k) { const on = b.dataset.k === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); } glide(tabs, tabs.querySelector('.on')); };
    draw(); ui.dialog({ title: 'Settings', cls: 'setd', body: [tabs, page], actions: [{ label: 'Done', primary: true }], onclose: () => { this.drawSettings = null; } }); draw();
    this.drawSettings = () => { if (tab === 'about') draw(); };
  }
  updated(u) { this.upd = u; this.homeView.drawUpdate(); this.drawSettings?.(); }
  shortcuts() { const G = { Tools: TOOL_IDS, Boards: ['newBoard', 'openFile', 'dupBoards', 'print', 'viewGrid', 'viewList', 'sidebar', 'find', 'present'], Edit: ['undo', 'redo', 'cut', 'copy', 'paste', 'duplicate', 'dupR', 'dupL', 'dupU', 'dupD', 'del', 'all'], Text: ['bold', 'italic', 'underline', 'bigger', 'smaller', 'left', 'center', 'right', 'colors', 'copyStyle', 'pasteStyle'], Arrange: ['front', 'forward', 'backward', 'back', 'group', 'ungroup', 'lock', 'unlock', 'crop'], View: ['zoomIn', 'zoomOut', 'zoom100', 'fit', 'fitSel', 'full'] }; const row = (l, k) => h('div', {}, h('span', {}, l), h('kbd', {}, k)); ui.dialog({ title: 'Keyboard shortcuts', body: h('div', { class: 'keys' }, Object.entries(G).map(([t, l]) => h('section', {}, h('h4', {}, t), this.items(l).map((x) => row(x.l, x.k)))), h('section', {}, h('h4', {}, 'Moving around'), row('Tool wheel', 'Hold Alt'), row('Menu', 'Tap Alt'), row('Pan', 'Space + drag'), row('Zoom', 'Ctrl + scroll'), row('Next or previous item', 'Tab'), row('Nudge', 'Arrow keys'), row('Drag out a copy', 'Alt + drag'), row('Ignore guides while moving', 'Ctrl + drag'), row('Edit text', 'Enter'), row('Preview', 'Space'))), actions: [{ label: 'Done', primary: true }] }); }

  /* ---------- keys, clipboard, drops ---------- */
  events() {
    this.wheel = new Wheel(this);
    document.addEventListener('pointerdown', (e) => { if (!e.target.closest('.pop') && !e.target.closest('.open')) ui.closePops(); }, true);
    document.addEventListener('keydown', (e) => this.key(e));
    document.addEventListener('keyup', (e) => { if (e.key === 'Alt' && this.altDown && this.board && !this.board.drag && !document.querySelector('dialog[open],.ql')) { e.preventDefault(); if (ui.popOpen()) ui.closePops(); else { this.mainMenu(this.menuB); document.querySelector('.menu button')?.focus(); } } this.altDown = false; });
    document.addEventListener('pointerdown', () => { this.altDown = false; }, true);
    document.addEventListener('selectionchange', () => { if (this.board?.editing) this.barLater(); });
    const typing = (e) => e.target.closest?.('input,textarea,select,dialog') || (this.board?.editing && this.board.editing.el.contains(document.activeElement));
    for (const t of ['copy', 'cut']) document.addEventListener(t, (e) => { if (!this.board || typing(e) || !getSelection().isCollapsed) return; if (this.board.mode) return; const c = this.board.cells; if (t === 'cut' && this.doc.readOnly) return; if (c ? this.tables.copyCells(e.clipboardData, t === 'cut') : this.ops.copyData(e.clipboardData, t === 'cut')) { e.preventDefault(); this.lastCopy = { text: e.clipboardData.getData('text/plain'), data: e.clipboardData.getData('application/x-roamboard') }; this.lastClick = null; this.pasteN = 0; } });
    document.addEventListener('paste', (e) => {
      if (!this.board) return; const ed = this.board.editing, dt = e.clipboardData;
      if (ed && ed.el.contains(document.activeElement)) { e.preventDefault(); const t = dt.getData('text/plain'); if (t) document.execCommand('insertText', false, t); return; }
      if (typing(e)) return; e.preventDefault(); if (this.board.cells && !dt.files.length && this.tables.pasteCells(dt.getData('text/plain'))) return; this.ops.pasteData(dt);
    });
    window.addEventListener('dragover', (e) => e.preventDefault()); window.addEventListener('drop', (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => /\.roamboard$/i.test(x.name)); if (!this.board && f) this.importFile(roam.pathForFile(f)); });
    window.addEventListener('blur', () => { if (this.board) this.board.space = false; });
  }
  drops(el) { el.addEventListener('drop', (e) => { if (e.dataTransfer.types.includes('text/x-scene')) return; e.preventDefault(); e.stopPropagation(); if (this.doc.readOnly) return; const at = this.board.toWorldPt(e), dt = e.dataTransfer, files = [...dt.files]; if (files.length) return this.media.addFiles(files, at); this.dropAt = at; this.ops.fromText(dt.getData('text/uri-list') || dt.getData('text/plain'), dt.getData('text/uri-list') ? '' : dt.getData('text/html')); }); }
  combo(e) {
    // Layouts with an AltGr key report Ctrl+Alt as AltGraph; read the physical letter instead.
    if (e.getModifierState('AltGraph')) return 'Ctrl+Alt+' + (e.shiftKey ? 'Shift+' : '') + (/^Key/.test(e.code) ? e.code.slice(3) : { Minus: '-', Equal: '=' }[e.code] || e.key);
    const k = e.key.length === 1 ? e.key.toUpperCase() : e.key; return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k; }
  key(e) {
    if (e.target.closest?.('dialog')) return; const b = this.board;
    if (b && this.scenes.key(e)) return e.preventDefault();
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.key === 'Alt' && !e.repeat && !e.ctrlKey) { this.altDown = true; if (!b?.editing) this.wheel.wait(); } else this.altDown = false;
    const ed = b?.editing, inText = ed && ed.el.contains(document.activeElement);
    if (inText) {
      if (e.isComposing) return;
      if (e.key === 'Escape') { e.preventDefault(); const c = ed.cell; b.stopEdit(); if (!c && this.doc.get(ed.id)) b.select([ed.id]); return b.el.focus({ preventScroll: true }); }
      if (e.key === 'Tab') { e.preventDefault(); if (ed.cell) return this.tables.next(0, e.shiftKey ? -1 : 1); const n = getSelection().anchorNode, li = (n?.nodeType === 3 ? n.parentElement : n)?.closest('li'); if (li) { document.execCommand(e.shiftKey ? 'outdent' : 'indent'); const p = getSelection().anchorNode?.parentElement?.closest('ul,ol'), o = p?.parentElement?.closest('ul,ol'); if (o) p.style.listStyleType = o.style.listStyleType; } else if (!e.shiftKey) document.execCommand('insertText', false, '\u2003'); return b.saveText(); }
      if (e.key === 'Enter' && ed.cell && !e.shiftKey && !e.altKey) { e.preventDefault(); return this.tables.next(1, 0); }
      if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); return b.stopEdit(); }
      if (e.ctrlKey && (e.key === ']' || e.key === '[')) { e.preventDefault(); document.execCommand(e.key === ']' ? 'indent' : 'outdent'); return b.saveText(); }
    }
    if (b?.mode && !inText && b.mode.key?.(e)) return e.preventDefault();
    if (inText && e.getModifierState('AltGraph')) return;
    let c = this.keys.get(this.combo(e)); if (c?.tool && (!b || inText || e.repeat && !/^thi/.test(c.id) || b.cells || b.drag || (b.typeInto && b.sel.has(b.typeInto)))) c = null; if (c && !b && c.if && !c.if()) c = null;
    if (c && !(inText && !/^(Ctrl|F\d)/.test(c.k)) && !(inText && ['undo', 'redo', 'cut', 'copy', 'paste', 'all', 'duplicate', 'lock', 'group'].includes(c.id)) && !c.native) { if (e.key === 'Backspace' && !b) return; if (b?.mode && !c.tool && !/^(undo|redo|zoom|fit|full|newBoard|grid|settings|shortcuts)/.test(c.id)) return e.preventDefault(); e.preventDefault(); if (!e.repeat || /zoom|undo|redo|bigger|smaller/.test(c.id)) this.run(c.id); return; }
    if (inText) return;
    if (!b) { const hv = this.homeView; if (e.key === 'Delete' && this.root.contains(hv.el)) hv.remove(); if (e.ctrlKey && e.key === 'a') { e.preventDefault(); hv.list.forEach((x) => hv.sel.add(x.id)); hv.mark(); } return; }
    if (e.code === 'Space' && !e.target.closest('button')) { e.preventDefault(); if (e.repeat) return; if (b.sel.size && this.cmd.preview.if()) return this.run('preview'); b.space = true; b.el.classList.add('grab'); return; }
    if (e.target.closest('button') && ['Enter', ' ', 'Tab'].includes(e.key)) return;
    if (e.key === 'Escape') { if (b.cancelDrag()) return; if (ui.popOpen()) return ui.closePops(); if (b.cells) { b.cells = null; return b.selChanged(); } b.typeInto = null; if (b.scope) { const s = b.scope; b.scope = null; b.select(this.doc.order.filter((i) => i.g?.includes(s)).slice(0, 1).map((i) => i.id)); return; } return b.clear(); }
    const ar = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (ar && !e.ctrlKey && !e.altKey) { e.preventDefault(); if (b.cells) return this.tables.move(ar[1], ar[0], e.shiftKey); if (!b.sel.size) return b.setView({ ...b.view, x: b.view.x - ar[0] * 60, y: b.view.y - ar[1] * 60 }); const s = this.prefs.snapGrid ? 24 : e.shiftKey ? 10 : 1; return this.ops.nudge(ar[0] * s, ar[1] * s); }
    if (e.key === 'Tab' && !b.mode) { const l = this.doc.order; if (!l.length || document.activeElement !== b.el) return; e.preventDefault(); if (b.cells) return this.tables.move(0, e.shiftKey ? -1 : 1); const n = l.findIndex((i) => b.sel.has(i.id)), i = l[(n + (e.shiftKey ? -1 : 1) + l.length) % l.length]; b.select([i.id]); const q = b.box(i), v = b.visible; if (q.x < v.x || q.y < v.y || q.x + q.w > v.x + v.w || q.y + q.h > v.y + v.h) b.fitRect(q, { pad: 160, max: b.view.z }); return; }
    if (b.cells && !this.doc.readOnly && !e.ctrlKey && !e.altKey) { const g = this.tables.range(), at = { cell: { r: g.r0, c: g.c0 } }; if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); return b.edit(b.cells.id, at); } if (e.key.length === 1) { e.preventDefault(); return b.edit(b.cells.id, { ...at, type: e.key }); } }
    if ((e.key === 'Enter' || e.key === 'F2') && b.sel.size === 1) { e.preventDefault(); const i = b.selected[0]; if (hasText(i)) b.edit(i.id); else if (i.type === 'image') this.crop(i.id); return; }
    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !b.mode && b.sel.size === 1 && hasText(b.selected[0]) && !plain(b.selected[0].text)) { e.preventDefault(); b.typeInto = null; b.edit(b.selected[0].id, { type: e.key }); }
  }
}
const app = new App();
if (navigator.webdriver || localStorage.roamDebug) window.__app = app;
app.start().then(async () => { if (location.search === '?check') { const { frameCheck } = await import('./check.js'); await window.roam.checked(await frameCheck(app).catch((e) => ({ error: e.stack }))); } }).catch((e) => { console.error(e); document.body.append(h('p', { class: 'fatal' }, 'Roamboard could not start: ' + e.message)); });

