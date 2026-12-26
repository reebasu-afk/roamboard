// A new version of the app: the card in the sidebar, and the line in Settings. The work itself is in src/main/update.js.
import { h, btn } from './util.js';

const act = (what) => () => window.roam.update(what), button = (label, what, cls) => btn({ label, cls, onclick: act(what) });
const say = (u) => ({
  new: [`Version ${u.version} is out`, 'Your boards stay as they are.', 'Update', 'get'],
  loading: [`Downloading ${u.version}`, `${u.done || 0} %`],
  ready: [`Version ${u.version} is ready`, 'Roamboard closes and opens again by itself.', 'Restart now', 'install'],
  installing: [`Installing ${u.version}`, 'Roamboard opens again in a moment.'],
  failed: ['The update did not work', u.why, 'Try again', 'get'],
}[u.phase]);

export function updateCard(u) {
  const s = u && say(u); if (!s) return null;
  return h('section', { class: 'upd', role: u.phase === 'loading' ? null : 'status' }, h('b', {}, s[0]), h('small', {}, s[1]), u.phase === 'loading' && h('progress', { max: 100, value: u.done || 0, 'aria-label': 'Download' }), s[2] && button(s[2], s[3], 'solid'), u.phase === 'failed' && button('Download page', 'page', 'line'));
}
export function updateRow(app, group) {
  const u = app.upd; if (!u) return null; const s = say(u), name = `Version ${u.now}`;
  if (s) return group(name, s[2] ? button(s[2], s[3], 'line') : null, `${s[0]}. ${s[1]}`);
  const check = async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { if ((await window.roam.update('check')).phase === 'none') app.updNote = 'This is the newest version.'; } catch { app.updNote = 'GitHub could not be reached. Try again later.'; }
    app.drawSettings?.(); app.updNote = null;
  };
  return group(name, u.able ? btn({ label: 'Check now', cls: 'line', onclick: check }) : null, app.updNote || '');
}
