// Smoothness check, started with `Roamboard.exe --frame-check=<file>`. It uses an empty, temporary library, moves a sample
// board around in every way, and writes how long each picture took to reach the screen. Nothing of the user's is opened.
const next = () => new Promise((r) => requestAnimationFrame(r)), rest = (ms) => new Promise((r) => setTimeout(r, ms));

export async function frameCheck(app) {
  const begin = []; let run = true; (async () => { let t = await next(); while (run) { const u = await next(); begin.push(+(u - t).toFixed(1)); t = u; } })();
  await app.homeView.create(); await rest(2500); run = false; // the wheel is prepared in here
  const b = app.board, d = app.doc, el = b.el, out = { 'opening a board, frames over 12 ms': begin.map((v, k) => [k, v]).filter((q) => q[1] > 12) }, W = innerWidth, H = innerHeight, id = (k) => 'check' + String(k).padStart(4, '0');
  d.run('Sample', () => {
    for (let k = 0; k < 400; k++) {
      const i = { id: id(k), x: (k % 25) * 210, y: Math.floor(k / 25) * 170, w: 160, h: 120, z: k + 1 }, t = k % 5;
      if (t === 0) d.put({ ...i, type: 'note', fill: '#e8d46a', text: 'A note with some words, number ' + k });
      else if (t === 1) d.put({ ...i, type: 'text', size: 18, text: 'Text on the board that runs over a few lines, number ' + k });
      else if (t === 2) d.put({ ...i, type: 'shape', shape: 'rect', fill: '#446688', stroke: '#ffffff', sw: 2, text: 'Shape' });
      else if (t === 3) d.put({ ...i, type: 'ink', tool: 'pen', size: 4, color: 'auto', vw: 160, vh: 120, pts: Array.from({ length: 120 }, (_, q) => [q * 1.3, 60 + 40 * Math.sin(q / 9), 0.5]).flat() });
      else d.put({ id: i.id, z: i.z, type: 'line', x1: i.x, y1: i.y, x2: i.x + 100, y2: i.y + 100, sw: 2, stroke: 'auto', end: 'arrow', from: { id: id(k - 2), side: 'e' } });
    }
  });
  const send = (type, x, y, o) => el.dispatchEvent(new (type === 'wheel' ? WheelEvent : PointerEvent)(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, pointerId: 1, pointerType: 'mouse', button: type === 'pointermove' ? -1 : 0, buttons: 1, ...o }));
  const time = async (name, n, step) => {
    await rest(600); await next(); let t = await next(); const all = [];
    for (let k = 0; k < n; k++) { step(k); const u = await next(); all.push(u - t); t = u; }
    const each = n < 30 ? { each: all.map((v) => +v.toFixed(1)) } : {};
    all.sort((a, c) => a - c); const at = (q) => +all[Math.min(n - 1, Math.floor(n * q))].toFixed(1);
    out[name] = { typical: at(0.5), slow: at(0.95), worst: at(1), over20ms: all.filter((v) => v > 20).length, frames: n, ...each };
  };
  const moves = async (tag) => {
    b.setView({ x: 40, y: 80, z: 0.7 });
    await time('still' + tag, 60, () => { app.stage.style.outline = `1px solid rgb(0 0 0/${Math.random() * 0.01})`; });
    await time('pan' + tag, 180, (k) => send('wheel', W / 2, H / 2, { deltaX: k < 90 ? 14 : -14, deltaY: k < 90 ? 9 : -9 }));
    await time('zoom' + tag, 180, (k) => send('wheel', W / 2, H / 2, { deltaY: k % 60 < 30 ? -5 : 5, ctrlKey: true }));
  };
  await moves('');
  const i = d.get(id(55)), p = b.toScreen({ x: i.x + 40, y: i.y + 40 });
  b.nodes.get(i.id).dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse', buttons: 1 }));
  await time('move one', 90, (k) => send('pointermove', p.x + k * 3, p.y + k)); send('pointerup', p.x, p.y);
  b.clear(); app.run('draw'); send('pointerdown', 200, H / 2);
  await time('draw', 240, (k) => send('pointermove', 200 + k * 2, H / 2 + 100 * Math.sin(k / 12))); send('pointerup', 200, H / 2); b.setMode(null);
  app.wheel.at = { x: W / 2, y: H / 2, over: el };
  await time('wheel opens', 24, (k) => { if (!k) app.wheel.open(); });
  app.wheel.close(); await rest(500); app.wheel.at = { x: W / 2, y: H / 2, over: el };
  await time('wheel opens again', 24, (k) => { if (!k) app.wheel.open(); });
  await time('wheel', 120, (k) => { app.wheel.at = { x: W / 2 + 120 * Math.sin(k / 9), y: H / 2 - 120 * Math.cos(k / 9) }; app.wheel.move(); });
  const haze = [...document.querySelectorAll('.haze')]; for (const q of haze) q.style.display = 'none';
  await time('wheel, no blur behind it', 60, (k) => { app.wheel.at = { x: W / 2 + 120 * Math.sin(k / 9), y: H / 2 - 120 * Math.cos(k / 9) }; app.wheel.move(); });
  for (const q of haze) q.style.display = '';
  await time('wheel closes', 20, (k) => { if (!k) app.wheel.close(); });
  app.setPrefs({ glass: 0 }); await moves(', solid glass'); // for comparison: what the glass itself costs
  return { size: `${W} x ${H} at ${devicePixelRatio}`, ...out };
}
