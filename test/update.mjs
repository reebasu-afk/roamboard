// The update path against a stand-in for GitHub, up to the installer being started. Pass a path to test a packaged app.asar.
import assert from 'assert/strict';
import { _electron } from 'playwright';
import { createHash } from 'crypto'; import fs from 'fs'; import http from 'http'; import os from 'os'; import path from 'path';
const target = process.argv[2] || path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roam-u-')), ran = path.join(dir, 'ran.txt'), index = path.join(dir, 'index.json');
const now = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version, next = '99.1.0';
const good = Buffer.concat([Buffer.from(`#!/bin/sh\necho "$@" > ${ran}\nexit 0\n`), Buffer.alloc(3e6, '#')]);
let release, body = good, asked = [];
const srv = http.createServer((q, r) => {
  asked.push({ url: q.url, headers: q.headers });
  if (q.url === '/latest') { if (!release) { r.statusCode = release === null ? 404 : 500; return r.end('{}'); } return r.end(JSON.stringify(release)); }
  if (q.url === '/moved') return r.end(body); r.writeHead(302, { Location: '/moved' }); r.end(); // GitHub sends downloads on to another address
}); await new Promise((ok) => srv.listen(0, '127.0.0.1', ok)); const base = `http://127.0.0.1:${srv.address().port}`;
const make = (tag, more = {}) => ({ tag_name: tag, assets: [{ name: 'other.zip' }, { name: 'Roamboard-Setup.exe', size: good.length, digest: 'sha256:' + createHash('sha256').update(good).digest('hex'), browser_download_url: `${base}/v/Roamboard-Setup.exe`, ...more }] });
const open = async (env = {}) => { const app = await _electron.launch({ args: [target, '--no-sandbox'], env: { ...process.env, ROAM_DATA: dir, ROAM_UPDATE_API: `${base}/latest`, ...env } }); const page = await app.firstWindow(); await page.waitForFunction(() => window.__app?.upd); return { app, page }; };
const set = (f) => { const j = JSON.parse(fs.readFileSync(index)); f(j.settings); fs.writeFileSync(index, JSON.stringify(j)); };
const card = (p) => p.locator('.upd'), settle = (p) => p.waitForTimeout(500), state = (p) => p.evaluate(() => window.roam.update()), check = (p) => p.evaluate(() => window.roam.update('check').then((s) => s.phase, () => 'error'));
const ok = (t) => console.log('ok   ' + t);

release = make('v' + now); let a = await open(); await settle(a.page); assert.equal(await card(a.page).count(), 0); assert.equal(asked.length, 1);
{ const { headers } = asked[0], text = JSON.stringify(headers); assert.ok(!headers.cookie && !headers.referer && !headers.authorization); assert.ok(!text.includes(os.hostname()) && !text.includes(os.userInfo().username), text); }
for (const [r, want] of [[make('v0.1.0'), 'none'], [null, 'none'], [undefined, 'error'], [make('v' + next, { digest: null }), 'none'], [make('v' + next, { browser_download_url: 'https://example.com/Roamboard-Setup.exe' }), 'none'], [make('next'), 'none'], [{ tag_name: 'v' + next }, 'none'], [make('v' + next), 'new']]) { release = r; assert.equal(await check(a.page), want, JSON.stringify(r)); }
ok('only a newer, complete release counts');
await a.app.close(); asked = []; a = await open(); await settle(a.page); assert.equal(asked.length, 0); await card(a.page).getByText(`Version ${next} is out`).waitFor(); assert.ok(!fs.existsSync(path.join(dir, 'updates')));
if (process.env.SHOTS) await a.page.screenshot({ path: path.join(process.env.SHOTS, 'update-new.png') });
ok('asks once a day, remembers the answer, downloads nothing by itself');

for (const b of [Buffer.from(good).fill('x', 5000, 5010), good.subarray(0, 1e6), Buffer.concat([good, good])]) { body = b; await card(a.page).locator('.solid').click(); await card(a.page).getByText('damaged').waitFor(); assert.ok(!fs.existsSync(path.join(dir, 'updates'))); }
if (process.env.SHOTS) await a.page.screenshot({ path: path.join(process.env.SHOTS, 'update-failed.png') });
ok('a damaged download is thrown away');

body = good; await card(a.page).getByText('Try again').click(); await card(a.page).getByText(`Version ${next} is ready`).waitFor(); assert.ok(!fs.existsSync(ran));
if (process.env.SHOTS) await a.page.screenshot({ path: path.join(process.env.SHOTS, 'update-ready.png') });
await a.page.evaluate(() => window.__app.settings('about')); await a.page.locator('.setd').getByText('Restart now').waitFor(); if (process.env.SHOTS) { await settle(a.page); await a.page.screenshot({ path: path.join(process.env.SHOTS, 'update-settings.png') }); }
await a.page.keyboard.press('Escape'); await a.page.click('.side .btn.wide'); await a.page.waitForSelector('.viewport'); await a.page.click('[data-t=note]'); await a.page.keyboard.press('Enter'); await a.page.keyboard.type('still here');
const gone = a.app.waitForEvent('close'); a.page.evaluate(() => { window.roam.update('install'); }).catch(() => {}); await gone; await new Promise((f) => setTimeout(f, 300));
assert.equal(fs.readFileSync(ran, 'utf8').trim(), '/S /RUN'); ok('restart saves, starts the installer and closes');

a = await open(); await a.page.getByText(`The update to ${next} did not go through`).waitFor(); await a.page.waitForSelector('.bcard .t-note'); assert.match(await a.page.textContent('.bcard .t-note'), /still here/); await settle(a.page); assert.ok(!fs.existsSync(path.join(dir, 'updates'))); await a.app.close();
set((s) => { s.updating = now; s.update = null; }); a = await open(); await a.page.getByText(`Roamboard is now version ${now}`).waitFor(); await a.app.close();
a = await open(); await settle(a.page); assert.equal(await a.page.locator('.toast').count(), 0); ok('says once how the update went, and cleans up');

release = make('v' + now); await a.page.evaluate(() => window.__app.settings('about')); await a.page.getByText('Check now').click(); await a.page.getByText('This is the newest version.').waitFor(); await a.page.getByLabel(/Look for new versions/).uncheck(); await settle(a.page); await a.app.close();
set((s) => { delete s.updateAt; }); asked = []; a = await open(); await settle(a.page); assert.equal(asked.length, 0); await a.app.close(); ok('can be switched off, and asked by hand');
a = await open({ ROAM_UPDATE_API: '' }); assert.equal((await state(a.page)).able, false); await a.app.close(); ok('does nothing where it cannot install');
srv.close(); fs.rmSync(dir, { recursive: true, force: true });
