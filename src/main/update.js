// Updates: ask GitHub for the newest release, fetch its installer, check it, and hand over to it.
// The request says nothing about the person or their boards. Nothing is fetched or installed before a click.
const { app, net } = require('electron');
const { createHash } = require('crypto');
const { spawn } = require('child_process');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');

const REPO = 'https://github.com/reebasu-afk/roamboard/', DAY = 864e5, FILE = 'Roamboard-Setup.exe';
const TEST = !app.isPackaged && process.env.ROAM_UPDATE_API; // a stand-in for GitHub, only when run from source
const API = TEST || 'https://api.github.com/repos/reebasu-afk/roamboard/releases/latest';
const FILES = TEST ? new URL('/', TEST).href : REPO + 'releases/download/';

const parts = (v) => /^v?(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v || '')?.slice(1).map(Number);
const newer = (a, b) => { const x = parts(a), y = parts(b); if (!x || !y) return false; const i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
// Only a complete description of a newer version counts: where its installer is, how big, and its fingerprint.
const sound = (r) => !!r && newer(r.version, app.getVersion()) && String(r.url).startsWith(FILES) && r.size > 0 && r.size < 1e9 && /^[0-9a-f]{64}$/.test(r.sha) ? r : null;
function read(j) {
  const a = (j.assets || []).find((x) => x.name === FILE);
  return a ? sound({ version: String(j.tag_name).replace(/^v/, ''), url: a.browser_download_url, size: a.size, sha: String(a.digest).replace(/^sha256:/, '') }) : null;
}

class Updates {
  constructor({ store, tell, close }) {
    Object.assign(this, { store, tell, close, able: !!TEST || (app.isPackaged && process.platform === 'win32') });
    this.dir = path.join(app.getPath('userData'), 'updates'); this.file = path.join(this.dir, FILE);
    const s = store.index.settings; this.found = sound(s.update); this.phase = this.found ? 'new' : 'none';
    if (s.updating) { this.last = { version: s.updating, ok: !newer(s.updating, app.getVersion()) }; delete s.updating; store.saveIndex(); }
  }
  start() {
    if (!this.able) return;
    this.tidy(); setTimeout(() => this.tidy(), 20000).unref(); // the installer that has just started the app may still be closing
    const due = () => { const s = this.store.index.settings, ago = Date.now() - (s.updateAt || 0); if (s.ui?.updates !== false && !(ago >= 0 && ago < DAY)) this.check().catch(() => {}); };
    setTimeout(due, TEST ? 0 : 6000).unref(); setInterval(due, 36e5).unref();
  }
  tidy() { if (this.phase === 'none' || this.phase === 'new') fsp.rm(this.dir, { recursive: true, force: true }).catch(() => {}); }
  state() { return { able: this.able, now: app.getVersion(), phase: this.phase, version: this.found?.version, done: this.done, why: this.why, last: this.last }; }
  set(phase, more) { Object.assign(this, { phase, why: undefined, done: 0 }, more); this.tell(this.state()); }

  // Resolves to the state; throws if GitHub could not be asked.
  async check() {
    if (!this.able || !['none', 'new', 'failed'].includes(this.phase)) return this.state();
    const res = await net.fetch(API, { signal: AbortSignal.timeout(15000), credentials: 'omit', cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
    if (!res.ok && res.status !== 404) throw new Error('GitHub did not answer.'); // 404: no release is published
    const found = res.ok ? read(await res.json()) : null, s = this.store.index.settings;
    s.updateAt = Date.now(); s.update = found; this.store.saveIndex();
    if (['none', 'new', 'failed'].includes(this.phase)) { this.found = found; this.set(found ? 'new' : 'none'); }
    return this.state();
  }

  async get() {
    if (!this.found || !['new', 'failed'].includes(this.phase)) return;
    const { url, size, sha } = this.found; let out, idle;
    this.set('loading');
    try {
      await fsp.rm(this.dir, { recursive: true, force: true }); await fsp.mkdir(this.dir, { recursive: true });
      const d = await fsp.statfs(this.dir).catch(() => null); if (d && d.bavail * d.bsize < size + 9e8) throw Object.assign(new Error(), { say: 'There is not enough free space. An update needs about 1 GB.' });
      const stop = new AbortController(), alive = () => { clearTimeout(idle); idle = setTimeout(() => stop.abort(), 30000); }; alive();
      const res = await net.fetch(url, { signal: stop.signal, credentials: 'omit', cache: 'no-store' }); if (!res.ok) throw new Error('HTTP ' + res.status);
      const sum = createHash('sha256'); let n = 0; out = await fsp.open(this.file, 'w');
      for await (const c of res.body) {
        alive(); n += c.length; if (n > size) break;
        sum.update(c); await out.writeFile(c);
        const done = Math.floor(n / size * 100); if (done !== this.done) { this.done = done; this.tell(this.state()); }
      }
      await out.close(); out = null;
      if (n !== size || sum.digest('hex') !== sha) throw Object.assign(new Error(), { say: 'The download arrived damaged and was deleted.' });
      this.set('ready');
    } catch (e) {
      await out?.close().catch(() => {}); await fsp.rm(this.dir, { recursive: true, force: true }).catch(() => {});
      this.set('failed', { why: e.say || 'The download stopped. Check the internet connection.' });
    } finally { clearTimeout(idle); }
  }

  // The installer starts first and waits for this window to close. If Windows refuses to start it, the app simply stays open.
  async install() {
    if (this.phase !== 'ready') return;
    this.set('installing');
    try {
      const sum = createHash('sha256'); for await (const c of fs.createReadStream(this.file)) sum.update(c);
      if (sum.digest('hex') !== this.found.sha) throw new Error('changed');
      if (TEST) await fsp.chmod(this.file, 0o755);
      const p = spawn(this.file, ['/S', '/RUN'], { cwd: app.getPath('temp'), detached: true, stdio: 'ignore' });
      await new Promise((ok, no) => { p.once('spawn', ok); p.once('error', no); }); p.unref();
    } catch { return this.set('failed', { why: 'Windows did not start the installer.' }); }
    this.store.index.settings.updating = this.found.version; await this.store.saveIndex(); this.close();
  }
}
module.exports = { Updates, newer, PAGE: REPO + 'releases/latest' };
