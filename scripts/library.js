// Turn Phosphor's MIT-licensed icons into (1) the shape library, as absolute
// M/L/C/Z paths on a 0..1000 grid, and (2) the small icon set for the interface.
const fs = require('fs');
const path = require('path');
const paper = require('paper/dist/paper-core');
const { icons } = require('@phosphor-icons/core');
const root = path.join(__dirname, '..');
const src = path.join(root, 'node_modules/@phosphor-icons/core/assets');
const gen = path.join(root, 'src/ui/gen');
fs.mkdirSync(gen, { recursive: true });
paper.setup(new paper.Size(10, 10));
const read = (n, w) => [...fs.readFileSync(path.join(src, w, w === 'regular' ? `${n}.svg` : `${n}-${w}.svg`), 'utf8').matchAll(/ d="([^"]+)"/g)].map((m) => m[1]).join('');

const CATS = [['Animals', (i) => i.tags.includes('animals') || i.tags.includes('pets') || /^(bird|butterfly|cat|cow|dog|fish|horse|rabbit|bug|paw|shrimp|egg-crack)/.test(i.name)],
  ['Nature', 'nature'], ['Weather', 'weather'],
  ['Food', (i) => i.tags.some((t) => /^(food|drink|beverages?|fruits?|vegetables?|restaurants?|meals?|dining|cooking|dessert|snacks?|bakery)$/.test(t))],
  ['People', 'people'], ['Places and travel', 'maps & travel'], ['Games', 'games'], ['Health', 'health & wellness'], ['Objects', 'objects'], ['Work', 'office'],
  ['Shopping', 'commerce'], ['Money', 'finances'], ['Technology', 'technology & development'], ['Media', 'media'], ['Communication', 'communications'], ['Arrows', 'arrows'], ['Symbols', 'system']];
const lib = [], seen = new Set();
const r = (n) => Math.round(n);
for (const [cat, test] of CATS) for (const i of icons) {
  if (seen.has(i.name) || i.categories.includes('brands') || /logo|ny-times|airplay|bug-droid|app-store|apple-pod|google|usb$/.test(i.name) || /^(spinner|dots|text-|cursor)/.test(i.name)) continue;
  if (!(typeof test === 'string' ? i.categories.includes(test) : test(i))) continue;
  seen.add(i.name);
  const p = new paper.CompoundPath(read(i.name, 'fill'));
  const b = p.bounds, s = 1000 / Math.max(b.width, b.height);
  const kx = 1000 / b.width, ky = 1000 / b.height;
  const X = (q) => r((q.x - b.x) * kx) + ' ' + r((q.y - b.y) * ky);
  let d = '';
  for (const c of p.children) {
    if (!c.segments.length) continue;
    d += 'M' + X(c.firstSegment.point);
    for (const k of c.curves) d += k.hasHandles() ? `C${X(k.point1.add(k.handle1))} ${X(k.point2.add(k.handle2))} ${X(k.point2)}` : 'L' + X(k.point2);
    d += 'Z';
  }
  p.remove();
  lib.push({ n: i.name.replace(/-/g, ' '), c: cat, a: +(b.width / b.height).toFixed(3), t: i.tags.filter((t) => t[0] !== '*').join(' '), d });
}
fs.writeFileSync(path.join(gen, 'library.json'), JSON.stringify(lib));
const used = [...new Set([...fs.readdirSync(path.join(root, 'src/ui')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(root, 'src/ui', f), 'utf8')).join('\n').matchAll(/['"`]i:([a-z0-9-]+)['"`]/g)].map((m) => m[1]))];
const ui = {}, missing = [];
for (const n of used) { const fill = n.endsWith('-fill'), base = fill ? n.slice(0, -5) : n; try { ui[n] = read(base, fill ? 'fill' : 'regular'); } catch { missing.push(n); } }
if (missing.length) { console.error('No such icon: ' + missing.join(', ')); process.exit(1); }
fs.writeFileSync(path.join(gen, 'icons.json'), JSON.stringify(ui));
console.log(`${lib.length} library shapes, ${used.length} interface icons`);
