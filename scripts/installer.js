// Wrap dist/win-unpacked in an installer. Uses the makensis that electron-builder downloads.
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const root = path.join(__dirname, '..'), v = require('../package.json').version;
const caches = [process.env.ELECTRON_BUILDER_CACHE, path.join(os.homedir(), '.cache/electron-builder'), process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'electron-builder/Cache')].filter((d) => d && fs.existsSync(d));
let dir;
const look = (d, n) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) if (!dir && e.isDirectory()) { const p = path.join(d, e.name); if (fs.existsSync(path.join(p, 'Include/MUI2.nsh'))) dir = p; else if (n) look(p, n - 1); } };
caches.forEach((d) => look(d, 3));
if (!dir) throw new Error('makensis not found. Run electron-builder with the nsis target once to download it.');
const bin = path.join(dir, { win32: 'Bin/makensis.exe', darwin: 'mac/makensis' }[process.platform] || 'linux/makensis');
const D = process.platform === 'win32' ? '/D' : '-D', out = path.join(root, 'dist'), app = path.join(out, 'win-unpacked'), icon = path.join(root, 'assets/icon.ico');

// The setup window: one page, shown by a small .NET Framework program (built with the .NET SDK, on any system).
fs.writeFileSync(path.join(out, 'setup.html'), require('./setup-ui.js').page());
const built = path.join(out, 'setup-build'), show = path.join(out, 'setup-window'); for (const d of [built, show]) fs.rmSync(d, { recursive: true, force: true });
execFileSync('dotnet', ['build', path.join(root, 'setup/window/Setup.csproj'), '-c', 'Release', '-o', built, '--nologo', '-v', 'q', `-p:Version=${v}`], { stdio: 'inherit', env: { ...process.env, DOTNET_CLI_TELEMETRY_OPTOUT: '1' } });
fs.mkdirSync(show); for (const f of ['Roamboard Setup.exe', 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll']) fs.copyFileSync(path.join(built, f), path.join(show, f));
fs.copyFileSync(['WebView2Loader.dll', 'runtimes/win-x64/native/WebView2Loader.dll'].map((f) => path.join(built, f)).find((f) => fs.existsSync(f)), path.join(show, 'WebView2Loader.dll'));

// What the app consists of, by name, so that removing it never touches anything else.
const top = fs.readdirSync(app, { withFileTypes: true }), size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0), bytes = size(app);
fs.writeFileSync(path.join(out, 'files.nsh'), top.map((e) => `${e.isDirectory() ? 'RMDir /r' : 'Delete'} "\${HERE}\\${e.name}"`).join('\n') + '\n');
const defs = {
  VER: v, APP: app, WINDOW: show, LIST: path.join(out, 'files.nsh'), ICON: icon, OUT: path.join(out, `Roamboard-Setup-${v}.exe`),
  ICONFILE: `icon-${require('crypto').createHash('sha256').update(fs.readFileSync(icon)).digest('hex').slice(0, 8)}.ico`,
  WRITES: bytes * 2, NEED: Math.ceil(bytes * 1.1), KB: Math.round(bytes / 1024), // the installer unpacks to a temporary file first, so it writes everything twice
};
execFileSync(bin, [...Object.entries(defs).map(([k, x]) => `${D}${k}=${x}`), ...(process.env.QUICK ? [`${D}QUICK`] : []), path.join(__dirname, 'installer.nsi')], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, NSISDIR: dir } });
