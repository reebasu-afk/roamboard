// Everything on disk: an index of boards and folders, one JSON file per board,
// and a content-addressed asset folder shared by all boards.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const ASSET = /^[a-f0-9]{64}\.[a-z0-9]{1,8}$/;
const ID = /^[A-Za-z0-9_-]{6,40}$/;
const KEEP_DELETED = 30 * 864e5;

class Store {
  constructor(root) {
    this.root = root;
    this.boards = path.join(root, 'boards');
    this.assets = path.join(root, 'assets');
    fs.mkdirSync(this.boards, { recursive: true });
    fs.mkdirSync(this.assets, { recursive: true });
    this.small = path.join(root, 'small'); // screen-size copies of large pictures; safe to delete, they are made again when needed
    this.indexFile = path.join(root, 'index.json');
    this.index = this.readJSON(this.indexFile) || this.rebuildIndex();
    this.index.boards ||= {};
    this.index.folders ||= {};
    this.index.settings ||= {};
    this.writes = new Map();
    this.takeSetup();
  }

  // The surface and toolbar side picked in the setup window, handed over once.
  takeSetup() {
    const file = path.join(this.root, 'setup.json');
    let p; try { p = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return; }
    const ui = this.index.settings.ui || {}, word = (v) => (typeof v === 'string' && /^[a-z]{1,20}$/.test(v) ? v : undefined);
    this.index.settings.ui = { ...(ui.v6 ? {} : { v6: true, style: 'lens', theme: 'dark' }), ...ui, look: word(p?.look) || ui.look || 'night', dock: word(p?.dock) || ui.dock || 'bottom' };
    this.saveIndex().then(() => fsp.rm(file, { force: true })).catch(() => {});
  }

  readJSON(file) {
    for (const f of [file, file + '.bak']) {
      try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { /* try the backup */ }
    }
    return null;
  }

  // Write beside the target, keep the previous version as .bak, then swap in.
  // Writes to one file are queued so that two saves can't interleave.
  write(file, data) {
    const prev = this.writes.get(file) || Promise.resolve();
    const next = prev.catch(() => {}).then(async () => {
      const tmp = file + '.tmp';
      const h = await fsp.open(tmp, 'w');
      try { await h.writeFile(data); await h.sync(); } finally { await h.close(); }
      await fsp.copyFile(file, file + '.bak').catch(() => {});
      await fsp.rename(tmp, file);
    });
    this.writes.set(file, next);
    return next;
  }

  idle() { return Promise.allSettled([...this.writes.values()]); }

  rebuildIndex() {
    const boards = {};
    for (const f of fs.readdirSync(this.boards)) {
      if (!f.endsWith('.json')) continue;
      const b = this.readJSON(path.join(this.boards, f));
      if (b?.id) boards[b.id] = { id: b.id, title: b.title || 'Untitled', created: Date.now(), modified: Date.now() };
    }
    return { boards, folders: {}, settings: {} };
  }

  saveIndex() { return this.write(this.indexFile, JSON.stringify(this.index)); }

  boardFile(id) {
    if (!ID.test(id)) throw new Error('Bad board id');
    return path.join(this.boards, id + '.json');
  }

  loadBoard(id) { return this.readJSON(this.boardFile(id)); }

  async saveBoard(board) {
    await this.write(this.boardFile(board.id), JSON.stringify(board));
  }

  // The page sends large boards as finished text, so that nothing here has to stop and build it.
  async saveText(id, text) {
    if (typeof text !== 'string' || !text.startsWith('{"id":')) throw new Error('Bad board');
    await this.write(this.boardFile(id), text);
  }

  patchBoard(id, patch) {
    if (!ID.test(id)) throw new Error('Bad board id');
    this.index.boards[id] = { ...this.index.boards[id], ...patch, id };
    return this.saveIndex();
  }

  patchFolder(id, patch) {
    if (!ID.test(id)) throw new Error('Bad folder id');
    if (patch === null) delete this.index.folders[id];
    else this.index.folders[id] = { ...this.index.folders[id], ...patch, id };
    return this.saveIndex();
  }

  async purgeBoard(id) {
    const f = this.boardFile(id);
    delete this.index.boards[id];
    await this.saveIndex();
    await Promise.all([f, f + '.bak'].map((p) => fsp.rm(p, { force: true })));
  }

  async purgeExpired() {
    const cutoff = Date.now() - KEEP_DELETED;
    for (const b of Object.values(this.index.boards)) if (b.deleted && b.deleted < cutoff) await this.purgeBoard(b.id);
    for (const f of Object.values(this.index.folders)) if (f.deleted && f.deleted < cutoff) await this.patchFolder(f.id, null);
  }

  // Remove files no board mentions. If any board can't be read, keep everything.
  async collectAssets() {
    const used = new Set();
    for (const f of await fsp.readdir(this.boards)) {
      if (f.endsWith('.tmp')) continue;
      let text;
      try { text = await fsp.readFile(path.join(this.boards, f), 'utf8'); JSON.parse(text); } catch { return; }
      for (const m of text.matchAll(/[a-f0-9]{64}\.[a-z0-9]{1,8}/g)) used.add(m[0]);
    }
    for (const a of await fsp.readdir(this.assets)) {
      if (used.has(a)) continue;
      const p = path.join(this.assets, a);
      const s = await fsp.stat(p);
      if (Date.now() - s.mtimeMs > 864e5) await fsp.rm(p, { force: true });
    }
    for (const f of await fsp.readdir(this.small).catch(() => [])) if (!used.has(f.split('.').slice(0, 2).join('.'))) await fsp.rm(path.join(this.small, f), { force: true });
  }

  smallPath(name, level) { return ASSET.test(name) && [640, 1600, 3200].includes(level) ? path.join(this.small, `${name}.${level}.webp`) : null; }
  async addSmall(name, level, buf) {
    const p = this.smallPath(name, level); if (!p) throw new Error('Bad picture name');
    await fsp.mkdir(this.small, { recursive: true }); const tmp = p + '.' + crypto.randomBytes(4).toString('hex'); await fsp.writeFile(tmp, buf); await fsp.rename(tmp, p);
  }

  assetPath(name) {
    if (!ASSET.test(name)) throw new Error('Bad asset name');
    return path.join(this.assets, name);
  }

  hasAsset(name) { return fs.existsSync(this.assetPath(name)); }

  async addAsset(buf, ext) {
    ext = String(ext || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8) || 'bin';
    const name = crypto.createHash('sha256').update(buf).digest('hex') + '.' + ext;
    const p = path.join(this.assets, name);
    if (!fs.existsSync(p)) {
      const tmp = p + '.' + crypto.randomBytes(4).toString('hex');
      await fsp.writeFile(tmp, buf);
      await fsp.rename(tmp, p);
    }
    return name;
  }
}

module.exports = { Store, ASSET, ID };
