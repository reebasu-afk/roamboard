// Closing the window mid-sentence must not lose text. Pass a path to test a packaged app.asar.
import assert from 'assert/strict';
import { _electron } from 'playwright';
import fs from 'fs'; import os from 'os'; import path from 'path';
const target = process.argv[2] || path.resolve(import.meta.dirname, '..'), dir = fs.mkdtempSync(path.join(os.tmpdir(), 'roam-r-'));
const open = async () => { const app = await _electron.launch({ args: [target, '--no-sandbox'], env: { ...process.env, ROAM_DATA: dir } }); const page = await app.firstWindow(); await page.waitForFunction(() => window.__app?.homeView?.main.children.length > 0); return { app, page }; };
let a = await open(); await a.page.click('.side .btn.solid'); await a.page.waitForSelector('.viewport'); await a.page.click('[data-t=note]'); await a.page.keyboard.press('Enter'); await a.page.keyboard.type('unsaved words'); await a.app.close();
a = await open(); await a.page.waitForSelector('.bcard .t-note'); await a.page.dblclick('.bcard'); await a.page.waitForSelector('.viewport .t-note'); assert.equal(await a.page.textContent('.viewport .t-note'), 'unsaved words'); await a.app.close(); console.log('ok   text survives closing the window');

// What was picked in the setup window is taken over once, and never again.
const pick = path.join(dir, 'setup.json'), now = () => a.page.evaluate(() => { const p = window.__app.prefs; return [p.look, p.dock]; });
fs.writeFileSync(pick, JSON.stringify({ look: 'wood', dock: 'left' })); a = await open(); assert.deepEqual(await now(), ['wood', 'left']); await a.app.close(); assert.ok(!fs.existsSync(pick)); a = await open(); assert.deepEqual(await now(), ['wood', 'left']); await a.app.close();
fs.writeFileSync(pick, '{"look":"../x","dock":5}'); a = await open(); assert.deepEqual(await now(), ['wood', 'left']); await a.app.close();
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'roam-n-')); fs.writeFileSync(path.join(empty, 'setup.json'), JSON.stringify({ look: 'white', dock: 'top' }));
{ const app = await _electron.launch({ args: [target, '--no-sandbox'], env: { ...process.env, ROAM_DATA: empty } }); const page = await app.firstWindow(); await page.waitForFunction(() => window.__app?.homeView?.main.children.length > 0); assert.deepEqual(await page.evaluate(() => [window.__app.prefs.look, window.__app.prefs.dock]), ['white', 'top']); await app.close(); }
console.log('ok   the choices from the setup window arrive in the app');
