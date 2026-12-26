// Bundle the interface into build-ui/.
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'build-ui');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
Promise.all([
  esbuild.build({ entryPoints: [path.join(root, 'src/ui/app.js')], bundle: true, splitting: true, format: 'esm', outdir: out, minify: !process.env.DEV, sourcemap: process.env.DEV ? 'inline' : false, target: 'chrome140', loader: { '.json': 'json' }, legalComments: 'linked' }),
  esbuild.build({ stdin: { contents: "module.exports=require('fflate')", resolveDir: root }, bundle: true, platform: 'node', format: 'cjs', outfile: path.join(root, 'src/main/fflate.js'), minify: true, legalComments: 'linked' }),
]).then(() => {
  for (const f of ['index.html', 'app.css']) fs.copyFileSync(path.join(root, 'src/ui', f), path.join(out, f));
  fs.cpSync(path.join(root, 'assets/marker'), path.join(out, 'fonts'), { recursive: true });
  fs.copyFileSync(path.join(root, 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs'), path.join(out, 'pdf.worker.mjs'));
  for (const f of ['cmaps', 'standard_fonts', 'wasm']) fs.cpSync(path.join(root, 'node_modules/pdfjs-dist', f), path.join(out, 'pdf', f), { recursive: true });
  if (fs.existsSync(path.join(root, 'assets/icon.png'))) fs.copyFileSync(path.join(root, 'assets/icon.png'), path.join(out, 'icon.png'));
  const lic = ['@phosphor-icons/core', '@fontsource/kalam', '@fontsource/caveat', 'paper', 'pdfjs-dist', 'perfect-freehand', 'three', 'fflate'].map((n) => {
    const d = path.join(root, 'node_modules', n);
    const f = fs.readdirSync(d).find((x) => /^licen[sc]e/i.test(x));
    return `${n}\n${'='.repeat(n.length)}\n${f ? fs.readFileSync(path.join(d, f), 'utf8') : 'See package.'}\n`;
  }).join('\n');
  fs.writeFileSync(path.join(out, 'third-party-licenses.txt'), lic);
}).catch((e) => { console.error(e.message); process.exit(1); });
