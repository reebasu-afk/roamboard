import { _electron } from 'playwright';
import fs from 'fs';
import os from 'os';
import path from 'path';
export const root = path.resolve(import.meta.dirname, '..');
export const shots = process.env.SHOTS || fs.mkdtempSync(path.join(os.tmpdir(), 'roam-shots-'));
export async function launch(name = 'a', { dark, dir = fs.mkdtempSync(path.join(os.tmpdir(), `roam-${name}-`)), args = [] } = {}) {
  const app = await _electron.launch({ args: [root, '--no-sandbox', ...args], env: { ...process.env, ROAM_DATA: dir, ROAM_SAVE_DIR: dir }, colorScheme: dark ? 'dark' : 'light' });
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.stack || e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${m.text()} ${m.location().url || ''}`); });
  await page.waitForFunction(() => window.__app?.homeView?.main.children.length > 0);
  return { app, page, dir, errors, shot: (n) => page.screenshot({ path: path.join(shots, n + '.png') }) };
}
