const { clipboard, app, BrowserWindow, ipcMain, protocol, dialog, shell, net, nativeTheme, session } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const { Readable } = require('stream');
const { zipSync, unzipSync, strToU8, strFromU8 } = require('./fflate.js');
const { Store, ASSET } = require('./store.js');
const { Updates, PAGE } = require('./update.js');

const UI = path.join(__dirname, '../../build-ui');
const MIME = {
  html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', ogv: 'video/ogg', mkv: 'video/x-matroska',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac', aac: 'audio/aac', pdf: 'application/pdf',
  txt: 'text/plain; charset=utf-8', wasm: 'application/wasm', ttf: 'font/ttf', woff2: 'font/woff2', bcmap: 'application/octet-stream',
};
// Files Windows may open directly. Anything else is only shown in its folder,
// because a board can come from someone else.
const SAFE_OPEN = new Set(('png jpg jpeg gif webp avif bmp mp4 m4v webm mov ogv mkv mp3 wav ogg m4a flac aac pdf txt md csv rtf ' +
  'docx xlsx pptx odt ods odp pages numbers key glb gltf obj stl ply usdz').split(' '));

// --frame-check=<file>: measure how smoothly this computer draws, in a library of its own, then quit. See src/ui/check.js.
const checkFile = process.argv.map((a) => /^--frame-check=(.+)$/.exec(a)?.[1]).find(Boolean) || null;
const own = checkFile ? fs.mkdtempSync(path.join(os.tmpdir(), 'roamboard-check-')) : process.env.ROAM_DATA; // a separate library, beside the usual one
if (own) app.setPath('userData', own);
protocol.registerSchemesAsPrivileged([{ scheme: 'roam', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);

let win, store, updates, quitting = false;
const fileArg = (argv) => argv.slice(1).find((a) => /\.roamboard$/i.test(a) && fs.existsSync(a)) || null;
let launchFile = fileArg(process.argv);

if (!own && !app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', (_e, argv) => {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.focus();
  const f = fileArg(argv);
  if (f) win.webContents.send('open-file', f);
});

async function serve(req) {
  const url = new URL(req.url);
  let file, headers = {};
  const parts = decodeURIComponent(url.pathname).split('/').filter(Boolean);
  if (parts[0] === 'small') {
    file = store.smallPath(parts[1], +parts[2]); if (!file) return new Response(null, { status: 404 });
    headers = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'max-age=31536000, immutable' };
  } else if (parts[0] === 'asset') {
    if (!ASSET.test(parts[1] || '')) return new Response(null, { status: 404 });
    file = store.assetPath(parts[1]);
    // A file from a board must never run as a page of the app.
    headers = { 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:", 'Cache-Control': 'max-age=31536000, immutable' };
  } else {
    file = path.join(UI, ...(parts.length ? parts : ['index.html']));
    if (!file.startsWith(UI + path.sep)) return new Response(null, { status: 404 });
  }
  let stat;
  try { stat = await fsp.stat(file); } catch { return new Response(null, { status: 404 }); }
  headers['Content-Type'] = MIME[path.extname(file).slice(1).toLowerCase()] || 'application/octet-stream';
  headers['Accept-Ranges'] = 'bytes';
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
  let start = 0, end = stat.size - 1, status = 200;
  if (m && (m[1] || m[2]) && stat.size) {
    if (m[1]) { start = +m[1]; if (m[2]) end = Math.min(end, +m[2]); } else start = Math.max(0, stat.size - +m[2]);
    if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${stat.size}` } });
    status = 206;
    headers['Content-Range'] = `bytes ${start}-${end}/${stat.size}`;
  }
  headers['Content-Length'] = String(Math.max(0, end - start + 1));
  if (!stat.size) return new Response('', { status, headers });
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status, headers });
}

const bg = () => (nativeTheme.shouldUseDarkColors ? '#1b1d1e' : '#ecebe8');
const winState = () => ({ max: win.isMaximized(), full: win.isFullScreen() });

function createWindow() {
  const s = store.index.settings.window || {};
  win = new BrowserWindow({
    width: s.width || 1320, height: s.height || 860, minWidth: 720, minHeight: 520, show: false,
    title: 'Roamboard', backgroundColor: bg(), icon: path.join(UI, 'icon.png'),
    titleBarStyle: 'hidden', // the page draws its own window buttons
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: true },
  });
  win.removeMenu();
  if (s.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type === 'keyDown' && i.key === 'F12' && !app.isPackaged) win.webContents.toggleDevTools();
  });
  // Give the page a moment to save what is being typed before closing.
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    quitting = true;
    const b = win.getNormalBounds();
    store.index.settings.window = { width: b.width, height: b.height, maximized: win.isMaximized() };
    let done = false;
    const finish = async () => { if (done) return; done = true; await store.saveIndex().catch(() => {}); await store.idle(); win.destroy(); };
    ipcMain.once('flushed', finish);
    setTimeout(finish, 4000);
    win.webContents.send('flush');
  });
  for (const e of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(e, () => win.webContents.send('win', winState()));
  win.on('closed', () => { win = null; app.quit(); });
  win.loadURL('roam://app/index.html' + (checkFile ? '?check' : ''));
}

async function askSave(name, filters) {
  if (process.env.ROAM_SAVE_DIR) return path.join(process.env.ROAM_SAVE_DIR, name);
  const r = await dialog.showSaveDialog(win, { defaultPath: name.replace(/[<>:"/\\|?*]/g, ' ').trim(), filters });
  return r.canceled ? null : r.filePath;
}

const web = (u) => { const x = new URL(u); if (!/^(https?|mailto):$/.test(x.protocol)) throw new Error('Only web and mail links can be opened.'); return x.href; };
const decodeEntities = (s) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => {
  if (e[0] === '#') return String.fromCodePoint(Math.min(0x10ffff, e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) || 32);
  return { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }[e] || m;
});

async function readCapped(res, cap) {
  const chunks = []; let n = 0;
  for await (const c of res.body) { chunks.push(c); n += c.length; if (n > cap) break; }
  return Buffer.concat(chunks);
}

const api = {
  index: () => store.index,
  loadBoard: (id) => store.loadBoard(id),
  saveBoard: (b) => store.saveBoard(b),
  saveText: (id, text) => store.saveText(id, text),
  patchBoard: (id, p) => store.patchBoard(id, p),
  patchFolder: (id, p) => store.patchFolder(id, p),
  purgeBoard: (id) => store.purgeBoard(id),
  async checked(r) { await fsp.writeFile(path.resolve(checkFile), JSON.stringify({ version: app.getVersion(), gpu: app.getGPUFeatureStatus(), ...r }, null, 1)); quitting = true; app.quit(); },
  settings: (p) => { if (p) { Object.assign(store.index.settings, p); store.saveIndex(); } return store.index.settings; },
  addAsset: (buf, ext) => store.addAsset(Buffer.from(buf), ext),
  readAsset: (name) => fsp.readFile(store.assetPath(name)),
  async openAsset(name, title) {
    const src = store.assetPath(name);
    const ext = path.extname(src).slice(1);
    const dir = path.join(app.getPath('temp'), 'roamboard', name.slice(0, 12));
    await fsp.mkdir(dir, { recursive: true });
    const base = String(title || 'file').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\.[^.]*$/, '').slice(0, 80) || 'file';
    const out = path.join(dir, `${base}.${ext}`);
    await fsp.copyFile(src, out);
    if (!SAFE_OPEN.has(ext)) { shell.showItemInFolder(out); return 'shown'; }
    const err = await shell.openPath(out);
    if (err) shell.showItemInFolder(out);
    return 'opened';
  },
  async saveAssetAs(name, title) {
    const p = await askSave(title || name);
    if (p) await fsp.copyFile(store.assetPath(name), p);
    return !!p;
  },
  openUrl: (u) => shell.openExternal(web(u)),
  update: (what) => (what === 'page' ? shell.openExternal(PAGE) : what ? updates[{ check: 'check', get: 'get', install: 'install' }[what]]() : updates.state()),
  async linkPreview(u) {
    const url = web(u);
    const out = { url, title: '', desc: '', image: null };
    if (!url.startsWith('http')) return out;
    const signal = AbortSignal.timeout(9000);
    const res = await net.fetch(url, { signal, credentials: 'omit' });
    const type = res.headers.get('content-type') || '';
    if (!res.ok || !type.includes('html')) return out;
    const html = (await readCapped(res, 1.5e6)).toString('utf8');
    const metas = {};
    for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
      const k = /(?:property|name)\s*=\s*["']?([^"'\s>]+)/i.exec(tag)?.[1]?.toLowerCase();
      const v = /content\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(tag);
      if (k && v && !metas[k]) metas[k] = decodeEntities(v[1] ?? v[2]);
    }
    out.title = (metas['og:title'] || decodeEntities(/<title[^>]*>([^<]*)/i.exec(html)?.[1] || '')).trim().slice(0, 200);
    out.desc = (metas['og:description'] || metas.description || '').trim().slice(0, 300);
    const img = metas['og:image'] || metas['twitter:image'];
    if (img) try {
      const r = await net.fetch(new URL(img, url).href, { signal, credentials: 'omit' });
      const t = (r.headers.get('content-type') || '').split(';')[0];
      const ext = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/avif': 'avif' }[t];
      if (r.ok && ext) out.image = await store.addAsset(await readCapped(r, 12e6), ext);
    } catch { /* a preview without a picture is fine */ }
    return out;
  },
  hasSmall: (name, level) => { const f = store.smallPath(name, level); return !!f && fs.existsSync(f); },
  saveSmall: (name, level, buf) => store.addSmall(name, level, buf),
  // A picture whose address was pasted.
  async fetchImage(u) {
    const url = web(u); if (!url.startsWith('http')) return null; const r = await net.fetch(url, { signal: AbortSignal.timeout(30000), credentials: 'omit' });
    const ext = { 'image/gif': 'gif', 'image/webp': 'webp', 'image/apng': 'png', 'image/png': 'png', 'image/avif': 'avif' }[(r.headers.get('content-type') || '').split(';')[0]];
    if (!r.ok || !ext) return null; const cap = 80e6, data = await readCapped(r, cap); return data.length > cap ? null : { ext, data };
  },
  // Some apps put the whole GIF on the clipboard, next to a flat picture.
  clipGif() { for (const f of ['image/gif', 'GIF']) try { const b = clipboard.readBuffer(f); if (b.subarray(0, 4).toString('latin1') === 'GIF8') return b; } catch { /* not there */ } return null; },
  async pickFiles({ filters, multi = true } = {}) {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile', ...(multi ? ['multiSelections'] : [])], filters });
    return Promise.all((r.canceled ? [] : r.filePaths).map(async (p) => ({ name: path.basename(p), data: await fsp.readFile(p) })));
  },
  async savePDF(name) {
    const p = await askSave(name, [{ name: 'PDF', extensions: ['pdf'] }]);
    if (!p) return false;
    await fsp.writeFile(p, await win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { marginType: 'none' } }));
    return p;
  },
  pagePDF: () => win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true, margins: { marginType: 'none' } }),
  async saveBytes(name, data, ext) {
    const p = await askSave(name, [{ name: ext.toUpperCase(), extensions: [ext] }]);
    if (p) await fsp.writeFile(p, Buffer.from(data));
    return p || false;
  },
  printPage: () => new Promise((res) => win.webContents.print({ printBackground: true }, (ok, why) => res(ok || why))),
  async exportBoard(board) {
    const p = await askSave(`${board.title || 'Untitled'}.roamboard`, [{ name: 'Roamboard board', extensions: ['roamboard'] }]);
    if (!p) return false;
    const text = JSON.stringify(board);
    const files = { 'board.json': strToU8(text) };
    for (const [n] of text.matchAll(/[a-f0-9]{64}\.[a-z0-9]{1,8}/g))
      if (!files['assets/' + n] && store.hasAsset(n)) files['assets/' + n] = [new Uint8Array(await fsp.readFile(store.assetPath(n))), { level: 0 }];
    await fsp.writeFile(p, zipSync(files));
    return p;
  },
  async importBoard(file) {
    if (!file) {
      const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Roamboard board', extensions: ['roamboard'] }] });
      if (r.canceled) return null;
      file = r.filePaths[0];
    }
    let z, board;
    try { z = unzipSync(new Uint8Array(await fsp.readFile(file))); board = JSON.parse(strFromU8(z['board.json'])); } catch { throw new Error('That file is not a Roamboard board, or it is damaged.'); }
    for (const [k, v] of Object.entries(z)) {
      const n = k.replace(/^assets\//, '');
      if (k.startsWith('assets/') && ASSET.test(n) && (await store.addAsset(Buffer.from(v), n.split('.')[1])) !== n) throw new Error('A picture or file in that board is damaged.');
    }
    return board;
  },
  fullscreen: (v) => { win.setFullScreen(v ?? !win.isFullScreen()); return win.isFullScreen(); },
  setTheme(t) { nativeTheme.themeSource = t; win.setBackgroundColor(bg()); },
  win(what) {
    if (what === 'minimize') win.minimize();
    else if (what === 'maximize') win.isMaximized() ? win.unmaximize() : win.maximize();
    else if (what === 'close') return void win.close();
    return winState();
  },
  launchFile: () => { const f = launchFile; launchFile = null; return f; },
};

ipcMain.handle('api', async (e, name, args) => {
  if (e.sender !== win?.webContents || !Object.hasOwn(api, name)) throw new Error('Not allowed');
  return api[name](...args);
});

app.whenReady().then(async () => {
  store = new Store(app.getPath('userData'));
  protocol.handle('roam', serve);
  const allow = new Set(['media', 'local-fonts', 'clipboard-read', 'clipboard-sanitized-write', 'fullscreen']);
  session.defaultSession.setPermissionRequestHandler((_w, p, cb) => cb(allow.has(p)));
  session.defaultSession.setPermissionCheckHandler((_w, p) => allow.has(p));
  nativeTheme.themeSource = store.index.settings.theme || 'dark';
  await store.purgeExpired().catch(() => {});
  updates = new Updates({ store, tell: (s) => win?.webContents.send('update', s), close: () => win?.close() });
  createWindow(); if (!checkFile) updates.start();
  setTimeout(() => store.collectAssets().catch(() => {}), 20000);
});
app.on('window-all-closed', () => app.quit());
