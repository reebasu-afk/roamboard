// The board library: folders, search, sorting, favorites, recently deleted.
import { h, icon, btn, uid, ago, debounce } from './util.js';
import { glide } from './glass.js';
import { menu, seg, ask, confirm, toast } from './ui.js';
import { still } from './render.js';
import { BACKGROUNDS, findBg, lookOf, paintSurface } from './skin.js';
import { itemText } from './panels.js';
import { vet } from './doc.js';
import { updateCard } from './update.js';

// Surfaces offered for a new board, next to the one from the theme.
const STARTS = [['Whiteboard', 'White with dots'], ['Squared paper'], ['Blueprint', 'Blueprint plan'], ['Kraft paper'], ['Wooden board'], ['Blackboard', 'Black with dots']].map(([l, n = l]) => [l, BACKGROUNDS.find((b) => b[0] === n)[1]]);
const SECTIONS = [['all', 'All boards', 'i:squares-four'], ['recent', 'Recent', 'i:clock'], ['favorites', 'Favorites', 'i:star']];
export class Home {
  constructor(app) {
    this.app = app; this.where = 'all'; this.sel = new Set(); this.cache = new Map(); this.q = '';
    this.side = h('nav', { class: 'side', 'aria-label': 'Boards and folders' }); this.navs = h('div', { class: 'navs' }); this.upd = h('div', { class: 'updw' }); this.main = h('main', { class: 'lib', tabIndex: -1 }); this.el = h('div', { class: 'home' }, this.side, this.main);
    this.io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { this.io.unobserve(e.target); this.thumb(e.target); } }, { root: this.main, rootMargin: '300px' });
    this.main.addEventListener('click', (e) => { if (e.target === this.main || e.target.classList.contains('grid')) { this.sel.clear(); this.mark(); } });
    this.main.addEventListener('contextmenu', (e) => { if (e.target.closest('.bcard,.brow,.fcard')) return; e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, [{ l: 'New board', run: () => this.create() }, { l: 'New folder…', run: () => this.newFolder() }, { l: 'Open a board file…', run: () => app.importFile() }]); });
  }
  get ix() { return this.app.index; }
  get folder() { return this.where.startsWith('f:') ? this.where.slice(2) : null; }
  boards() { return Object.values(this.ix.boards); }
  kids(id) { return Object.values(this.ix.folders).filter((f) => !f.deleted && (f.parent || null) === (id || null)).sort((a, b) => a.name.localeCompare(b.name)); }
  // A folder counts as deleted when it or anything above it is.
  gone(fid) { for (let f = this.ix.folders[fid], n = 0; f && n < 50; f = this.ix.folders[f.parent], n++) if (f.deleted) return true; return false; }
  live() { return this.boards().filter((b) => !b.deleted && !(b.folder && this.gone(b.folder))); }
  async refresh() { this.app.index = await window.roam.index(); this.draw(); }
  go(w) { this.where = w; this.sel.clear(); this.draw(); }

  drawSide() {
    const item = (key, label, ic, extra = {}) => {
      const b = h('button', { type: 'button', class: 'nav' + (this.where === key ? ' on' : ''), style: { paddingLeft: 12 + (extra.depth || 0) * 16 + 'px' }, onclick: () => this.go(key), oncontextmenu: extra.menu && ((e) => { e.preventDefault(); extra.menu({ x: e.clientX, y: e.clientY }); }) }, icon(ic, 18), h('span', {}, label), extra.n != null && h('small', {}, extra.n));
      if (extra.drop !== undefined) { b.addEventListener('dragover', (e) => { if (!this.dragging) return; e.preventDefault(); b.classList.add('over'); }); b.addEventListener('dragleave', () => b.classList.remove('over')); b.addEventListener('drop', (e) => { e.preventDefault(); b.classList.remove('over'); this.moveTo(this.dragging, extra.drop); this.dragging = null; }); }
      if (extra.fid) { b.draggable = true; b.addEventListener('dragstart', (e) => { this.dragging = { folder: extra.fid }; e.dataTransfer.setData('text/x-folder', extra.fid); }); b.addEventListener('dragend', () => { this.dragging = null; }); }
      return b;
    };
    const live = this.live(), tree = (pid, depth) => this.kids(pid).flatMap((f) => [item('f:' + f.id, f.name, this.where === 'f:' + f.id ? 'i:folder-open' : 'i:folder', { depth, drop: f.id, fid: f.id, n: live.filter((b) => b.folder === f.id).length || null, menu: (a) => this.folderMenu(a, f) }), ...tree(f.id, depth + 1)]);
    this.side.replaceChildren(h('div', { class: 'brand' }, h('img', { src: 'icon.png', alt: '', width: 26, height: 26 }), 'Roamboard'), btn({ ic: 'i:plus', label: 'New board', cls: 'solid wide', key: 'Ctrl+N', onclick: () => this.create() }), this.navs, this.upd, h('footer', {}, btn({ ic: 'i:gear-six', label: 'Settings', onclick: () => this.app.settings() }), btn({ ic: 'i:arrow-square-in', label: 'Open', title: 'Open a board file', onclick: () => this.app.importFile() })));
    this.navs.replaceChildren(...[SECTIONS.map(([k, l, ic]) => item(k, l, ic, k === 'all' ? { drop: null } : {})), item('deleted', 'Recently deleted', 'i:trash'), h('div', { class: 'fhead' }, 'Folders', btn({ ic: 'i:folder-plus', title: 'New folder', onclick: () => this.newFolder() })), tree(null, 0), this.kids(null).length ? null : h('p', { class: 'hint' }, 'Drag boards here once you add a folder.')].flat(9).filter(Boolean)); glide(this.navs, this.navs.querySelector('.nav.on'));
    this.el.classList.toggle('noside', !!this.app.prefs.hideSide);
  }
  drawUpdate() { const c = updateCard(this.app.upd); this.upd.replaceChildren(...(c ? [c] : [])); }
  async draw() {
    this.drawSide(); const v = this.app.prefs.libView || 'grid', sort = this.app.prefs.sort || 'modified', asc = this.app.prefs.sortAsc ?? false, f = this.folder && this.ix.folders[this.folder];
    if (this.folder && (!f || this.gone(this.folder))) return this.go('all');
    const title = f ? f.name : this.where === 'deleted' ? 'Recently deleted' : SECTIONS.find((s) => s[0] === this.where)[1];
    let list = this.where === 'deleted' ? this.boards().filter((b) => b.deleted) : this.live(), folders = [];
    if (this.where === 'recent') list = list.filter((b) => b.opened).sort((a, b) => b.opened - a.opened).slice(0, 30);
    else { if (this.where === 'favorites') list = list.filter((b) => b.favorite); if (f) { list = list.filter((b) => b.folder === f.id); folders = this.kids(f.id); } if (this.where === 'deleted') folders = Object.values(this.ix.folders).filter((x) => x.deleted); const cmp = { title: (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }), modified: (a, b) => a.modified - b.modified, created: (a, b) => a.created - b.created }[sort]; list.sort((a, b) => (asc ? 1 : -1) * cmp(a, b)); }
    const tok = (this.token = {}), t = this.q.trim().toLowerCase(), s = this.search || (this.search = h('input', { type: 'search', placeholder: 'Search boards', 'aria-label': 'Search boards', oninput: debounce(() => { this.q = this.search.value; this.draw(); }, 160) }));
    if (t) { const hits = []; for (const b of list) if (b.title.toLowerCase().includes(t) || (await this.text(b)).includes(t)) hits.push(b); if (tok !== this.token) return; list = hits; folders = folders.filter((x) => x.name.toLowerCase().includes(t)); }
    this.list = list; this.io.disconnect();
    const cards = (l) => h('div', { class: v === 'grid' ? 'grid' : 'rowsv' }, l.map((b) => this.card(b, v)));
    let body; if (this.app.prefs.groups && this.where !== 'recent') { const by = new Map(), key = (b) => { const d = Date.now() - b.modified; return d < 864e5 ? 'Today' : d < 7 * 864e5 ? 'This week' : d < 31 * 864e5 ? 'This month' : 'Earlier'; }; for (const b of list) { const k = key(b); by.has(k) ? by.get(k).push(b) : by.set(k, [b]); } body = [...by].map(([k, l]) => [h('h3', { class: 'ghead' }, k), cards(l)]); } else body = [cards(list)];
    const typing = document.activeElement === s, empty = !list.length && !folders.length;
    this.main.replaceChildren(h('header', { class: 'libhead' }, btn({ ic: 'i:sidebar-simple', title: 'Show or hide sidebar', key: 'Ctrl+Alt+S', onclick: () => this.app.run('sidebar') }), h('h1', {}, title, list.length ? h('small', {}, list.length) : null), h('i', { class: 'sp' }), h('div', { class: 'search' }, icon('i:magnifying-glass', 18), s), btn({ ic: 'i:sort-ascending', title: 'Sort and group', onclick: (e) => menu(e.currentTarget, this.sortMenu(), { side: 'end' }) }), seg([{ v: 'grid', ic: 'i:squares-four', t: 'Pictures', k: 'Ctrl+1' }, { v: 'list', ic: 'i:list', t: 'List', k: 'Ctrl+2' }], v, (x) => this.app.run(x === 'grid' ? 'viewGrid' : 'viewList'))), this.where === 'all' && !t && !empty ? this.starts() : '', this.where === 'deleted' && !empty ? h('p', { class: 'hint pad' }, 'Boards stay here for 30 days, then they are removed for good.') : '', folders.length ? h('div', { class: 'grid fgrid' }, folders.map((x) => this.folderCard(x))) : '', ...(empty ? [h('div', { class: 'empty' }, h('b', {}, t ? `No boards match “${this.q}”` : { deleted: 'Nothing here', favorites: 'No favorites yet', recent: 'No boards opened yet' }[this.where] || (f ? 'This folder is empty' : 'Start your first board')), h('p', { class: 'hint' }, t ? 'Search looks at titles, text, links and descriptions.' : { deleted: 'Boards you delete can be recovered from here for 30 days.', favorites: 'Use the star on a board to keep it here.' }[this.where] || 'A board has room for notes, drawings, pictures, files and diagrams, in every direction.'), !t && !['deleted', 'favorites'].includes(this.where) && btn({ label: 'New board', cls: 'solid', onclick: () => this.create() }))] : body.flat()));
    if (typing) { s.focus(); }
    this.mark();
  }
  starts() {
    const one = (l, bg, add) => { const t = h('div', { class: 'thumb' }, add && icon('i:plus', 24)); paintSurface(t, bg || lookOf(this.app.prefs).bg, { k: 0.4, texture: true }); return h('button', { type: 'button', class: 'start', title: add ? 'New board' : `New board, ${l.toLowerCase()}`, onclick: () => this.create(bg) }, t, h('span', {}, l)); };
    return h('div', { class: 'starts', role: 'group', 'aria-label': 'Start a new board' }, one('New board', null, true), STARTS.map(([l, bg]) => one(l, bg)));
  }
  sortMenu() { const p = this.app.prefs, S = (k, l) => ({ l, on: (p.sort || 'modified') === k, run: () => { this.app.setPrefs({ sort: k }); this.draw(); } }); return [S('modified', 'Date changed'), S('created', 'Date created'), S('title', 'Name'), '-', { l: 'Ascending', on: !!p.sortAsc, run: () => { this.app.setPrefs({ sortAsc: true }); this.draw(); } }, { l: 'Descending', on: !p.sortAsc, run: () => { this.app.setPrefs({ sortAsc: false }); this.draw(); } }, '-', { l: 'Show in groups', on: !!p.groups, run: () => { this.app.setPrefs({ groups: !p.groups }); this.draw(); } }]; }
  async load(b) { const c = this.cache.get(b.id); if (c?.m === b.modified) return c; const d = await window.roam.loadBoard(b.id), items = (d?.items || []).map(vet).filter(Boolean), n = { m: b.modified, items, t: items.map(itemText).join('\n').toLowerCase() }; this.cache.set(b.id, n); return n; }
  async text(b) { return (await this.load(b)).t; }
  async thumb(el) { const b = this.ix.boards[el.dataset.id]; if (!b) return; const { items } = await this.load(b); paintSurface(el, findBg(items) || lookOf(this.app.prefs).bg, { k: 0.4, texture: true }); el.replaceChildren(still(items, { width: el.clientWidth || 240, height: el.clientHeight || 150, pad: 12 })); }
  card(b, v) {
    const th = h('div', { class: 'thumb', data: { id: b.id } }); this.io.observe(th);
    const el = h('div', { class: v === 'grid' ? 'bcard' : 'brow', tabIndex: 0, role: 'button', draggable: !b.deleted, data: { bid: b.id }, 'aria-label': `${b.title}, changed ${ago(b.modified)}` }, th, h('div', { class: 'cap' }, h('b', {}, b.title || 'Untitled'), h('small', {}, b.deleted ? `${Math.max(1, Math.ceil(30 - (Date.now() - b.deleted) / 864e5))} days left` : ago(b.modified))), !b.deleted && h('div', { class: 'acts' }, btn({ ic: b.favorite ? 'i:star-fill' : 'i:star', title: b.favorite ? 'Remove from favorites' : 'Add to favorites', cls: b.favorite ? 'faved' : '', onclick: (e) => { e.stopPropagation(); this.patch([b.id], { favorite: !b.favorite }); } }), btn({ ic: 'i:dots-three', title: 'More', onclick: (e) => { e.stopPropagation(); if (!this.sel.has(b.id)) { this.sel.clear(); this.sel.add(b.id); this.mark(); } this.boardMenu(e.currentTarget, b); } })));
    el.querySelector('.acts')?.addEventListener('dblclick', (e) => e.stopPropagation());
    el.addEventListener('click', (e) => { e.stopPropagation(); if (e.ctrlKey) this.sel.has(b.id) ? this.sel.delete(b.id) : this.sel.add(b.id); else if (e.shiftKey && this.lastK) { const ids = this.list.map((x) => x.id), [a, z] = [ids.indexOf(this.lastK), ids.indexOf(b.id)].sort((x, y) => x - y); ids.slice(a, z + 1).forEach((x) => this.sel.add(x)); } else { this.sel.clear(); this.sel.add(b.id); } this.lastK = b.id; this.mark(); });
    el.addEventListener('dblclick', () => this.open(b));
    el.addEventListener('keydown', (e) => { if (e.target !== el) return; if (e.key === 'Enter') { e.preventDefault(); this.open(b); } if (e.key === ' ') { e.preventDefault(); this.sel.clear(); this.sel.add(b.id); this.mark(); } });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!this.sel.has(b.id)) { this.sel.clear(); this.sel.add(b.id); this.mark(); } this.boardMenu({ x: e.clientX, y: e.clientY }, b); });
    el.addEventListener('dragstart', (e) => { if (!this.sel.has(b.id)) { this.sel.clear(); this.sel.add(b.id); this.mark(); } this.dragging = { boards: [...this.sel] }; e.dataTransfer.setData('text/x-board', b.id); }); el.addEventListener('dragend', () => { this.dragging = null; });
    return el;
  }
  folderCard(f) {
    const n = this.boards().filter((b) => b.folder === f.id && !b.deleted).length, open = () => { if (!f.deleted) this.go('f:' + f.id); };
    const el = h('button', { type: 'button', class: 'fcard', ondblclick: open, onclick: () => { if (!f.deleted) open(); }, oncontextmenu: (e) => { e.preventDefault(); this.folderMenu({ x: e.clientX, y: e.clientY }, f); } }, icon('i:folder', 26), h('span', {}, h('b', {}, f.name), h('small', {}, `${n} ${n === 1 ? 'board' : 'boards'}`)));
    el.addEventListener('dragover', (e) => { if (this.dragging && !f.deleted) { e.preventDefault(); el.classList.add('over'); } }); el.addEventListener('dragleave', () => el.classList.remove('over')); el.addEventListener('drop', (e) => { e.preventDefault(); this.moveTo(this.dragging, f.id); }); return el;
  }
  mark() { this.main.querySelectorAll('[data-bid]').forEach((e) => e.classList.toggle('sel', this.sel.has(e.dataset.bid))); }
  open(b) { if (b.deleted) return toast('Recover this board to open it.'); this.app.open(b.id); }
  create(bg) { const f = this.folder; return this.app.create({ folder: f || undefined }, bg); }
  async patch(ids, p) { for (const id of ids) await window.roam.patchBoard(id, typeof p === 'function' ? p(this.ix.boards[id]) : p); await this.refresh(); }
  folderChoices(run, not) { const tree = (pid, d) => this.kids(pid).filter((f) => f.id !== not).flatMap((f) => [{ l: '\u2003'.repeat(d) + f.name, run: () => run(f.id) }, ...tree(f.id, d + 1)]); return [{ l: 'Top level', run: () => run(null) }, '-', ...tree(null, 0)]; }
  boardMenu(a, b) {
    const ids = [...this.sel], many = ids.length > 1;
    if (b.deleted) return menu(a, [{ l: 'Recover to', sub: this.folderChoices((f) => this.patch(ids, { deleted: undefined, folder: f || undefined })) }, '-', { l: 'Delete for good…', danger: true, run: () => this.remove() }]);
    menu(a, [!many && { l: 'Open', run: () => this.open(b) }, !many && { l: 'Rename…', run: () => this.rename(b.id) }, { l: 'Duplicate', k: 'Ctrl+Shift+D', run: () => this.duplicate() }, { l: b.favorite ? 'Remove from favorites' : 'Add to favorites', run: () => this.patch(ids, { favorite: !b.favorite }) }, { l: 'Move to', sub: this.folderChoices((f) => this.moveTo({ boards: ids }, f)) }, many && { l: 'New folder from selection…', run: () => this.newFolder(null, ids) }, !many && { l: 'Export board…', run: () => this.app.exportBoard(b.id) }, '-', { l: many ? `Delete ${ids.length} boards` : 'Delete', k: 'Del', danger: true, run: () => this.remove() }]);
  }
  folderMenu(a, f) {
    if (f.deleted) return menu(a, [{ l: 'Recover to', sub: this.folderChoices(async (p) => { await window.roam.patchFolder(f.id, { deleted: undefined, parent: p || undefined }); this.refresh(); }, f.id) }, '-', { l: 'Delete for good…', danger: true, run: () => this.purgeFolder(f) }]);
    menu(a, [{ l: 'New folder inside…', run: () => this.newFolder(f.id) }, { l: 'Rename…', run: async () => { const n = await ask({ title: 'Rename folder', value: f.name }); if (n?.trim()) { await window.roam.patchFolder(f.id, { name: n.trim() }); this.refresh(); } } }, { l: 'Move to', sub: this.folderChoices((p) => this.moveTo({ folder: f.id }, p), f.id) }, '-', { l: 'Delete folder and its boards', danger: true, run: async () => { await window.roam.patchFolder(f.id, { deleted: Date.now() }); await this.refresh(); toast(`${f.name} moved to Recently deleted`); } }]);
  }
  under(fid) { return [fid, ...Object.values(this.ix.folders).filter((f) => f.parent === fid).flatMap((f) => this.under(f.id))]; }
  async purgeFolder(f) { const fs = this.under(f.id), bs = this.boards().filter((b) => fs.includes(b.folder)); if (!(await confirm({ title: `Delete ${f.name} for good?`, text: `${bs.length} ${bs.length === 1 ? 'board' : 'boards'} inside will be removed too. This can’t be undone.`, ok: 'Delete for good', danger: true }))) return; for (const b of bs) await window.roam.purgeBoard(b.id); for (const x of fs) await window.roam.patchFolder(x, null); this.refresh(); }
  async newFolder(parent = this.folder, ids) { const n = await ask({ title: 'New folder', placeholder: 'Folder name', ok: 'Create' }); if (!n?.trim()) return; const id = uid(); await window.roam.patchFolder(id, { name: n.trim().slice(0, 80), parent: parent || undefined }); for (const b of ids || []) await window.roam.patchBoard(b, { folder: id }); this.refresh(); }
  async moveTo(what, fid) {
    if (!what) return;
    if (what.boards) return this.patch(what.boards, { folder: fid || undefined });
    if (fid && this.under(what.folder).includes(fid)) return toast('A folder can’t go inside itself.');
    await window.roam.patchFolder(what.folder, { parent: fid || undefined }); this.refresh();
  }
  async rename(id) { const n = await ask({ title: 'Rename board', value: this.ix.boards[id].title }); if (!n?.trim()) return; const d = await window.roam.loadBoard(id); if (d) await window.roam.saveBoard({ ...d, title: n.trim() }); await this.patch([id], { title: n.trim(), modified: Date.now() }); }
  async duplicate() { for (const id of this.sel) { const b = this.ix.boards[id], d = await window.roam.loadBoard(id); if (d) await this.app.store({ ...d, title: `${b.title} copy` }, { folder: b.folder }); } this.refresh(); }
  async remove() {
    const ids = [...this.sel]; if (!ids.length) return;
    if (this.where === 'deleted') { if (!(await confirm({ title: ids.length > 1 ? `Delete ${ids.length} boards for good?` : 'Delete this board for good?', text: 'This can’t be undone.', ok: 'Delete for good', danger: true }))) return; for (const id of ids) await window.roam.purgeBoard(id); this.sel.clear(); return this.refresh(); }
    this.sel.clear(); await this.patch(ids, { deleted: Date.now() }); toast(ids.length > 1 ? `${ids.length} boards moved to Recently deleted` : 'Board moved to Recently deleted');
  }
}
