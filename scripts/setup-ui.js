// setup/marker-setup.woff2 holds only the letters on the little board: pyftsubset assets/marker/marker-latin-bold.woff2 --text="…" --flavor=woff2 --layout-features='*'
// Puts the fonts, icons and logo into setup/setup.html, so that the setup window is one file.
const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
const b64 = (f) => fs.readFileSync(path.join(root, f)).toString('base64'), icon = (n) => [...fs.readFileSync(path.join(root, 'node_modules/@phosphor-icons/core/assets/regular', n + '.svg'), 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('');
const LOGO = /stroke-opacity[\s\S]*?<path d="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'assets/icon.svg'), 'utf8'))[1];
exports.page = () => fs.readFileSync(path.join(root, 'setup/setup.html'), 'utf8')
  .replace('/*FONTS*/', () => `@font-face{font-family:"Roam Marker";font-weight:700;src:url(data:font/woff2;base64,${b64('setup/marker-setup.woff2')})}`)
  .replaceAll('"LOGO"', () => `"${LOGO}"`)
  .replace('/*ICONS*/{}', () => JSON.stringify(Object.fromEntries(['cursor', 'note', 'text-t', 'shapes', 'scribble', 'image', 'folder', 'folder-open'].map((n) => [n, icon(n)]))));
if (require.main === module) fs.writeFileSync(process.argv[2], exports.page());
