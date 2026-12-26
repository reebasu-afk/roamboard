// The strip of formatting tools beside a selection, the shape picker and the drawing tray.
import { glide } from './glass.js';
import { animated } from './pics.js';
import { h, s, icon, btn, css, COLORS, debounce } from './util.js';
import { pop, menu, swatches, slider, seg, closePops } from './ui.js';
import { SHAPES, shapePath } from './shapes.js';
import { ENDS, END_NAMES, endShape } from './lines.js';
import { HOLDS, PENS } from './ink.js';
import { hasText } from './board.js';
import { accepts } from './ops.js';

let LIB; const lib = () => (LIB ||= import('./gen/library.json').then((m) => m.default));
const mini = (d, box = '0 0 1000 1000', a = 1) => s('svg', { viewBox: box, width: a >= 1 ? 34 : 34 * a, height: a >= 1 ? 34 / a : 34, preserveAspectRatio: 'none' }, s('path', { d, fill: 'currentColor' }));

export function shapePicker(app, { onpick, lines = true, pen = true } = {}) {
  const grid = h('div', { class: 'pgrid' }), q = h('input', { type: 'search', placeholder: 'Search 1,300 shapes', 'aria-label': 'Search shapes' }), cats = h('div', { class: 'pcats' });
  const cell = (label, art, o) => h('button', { type: 'button', class: 'pcell', title: label, 'aria-label': label, onclick: () => { closePops(); const r = [o.shape || o.n, ...(app.prefs.recentShapes || []).filter((x) => x !== (o.shape || o.n))].slice(0, 12); app.setPrefs({ recentShapes: r }); onpick(o); } }, art);
  const param = (k) => { const w = { arrow: 40, darrow: 40, pill: 40, callout: 38, process: 40, half: 40, cloud: 40, thought: 40 }[k] || 32, hh = { arrow: 26, darrow: 24, pill: 20, half: 20, callout: 26, process: 26, cloud: 30, thought: 28 }[k] || 32; return cell(SHAPES[k].n, s('svg', { viewBox: `-2 -2 ${w + 4} ${hh + 10}`, width: 38, height: 38 }, s('path', { d: shapePath({ shape: k, w, h: hh }), fill: 'currentColor' }), SHAPES[k].deco && s('path', { d: SHAPES[k].deco(w, hh, SHAPES[k].p || {}), fill: 'none', stroke: 'var(--panel)', 'stroke-width': 1.5 })), { shape: k }); };
  const line = (label, d, o) => cell(label, s('svg', { viewBox: '0 0 38 38', width: 38, height: 38 }, s('path', { d, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })), { line: o });
  const FLOW = ['rect', 'pill', 'diamond', 'parallelogram', 'process', 'wave', 'cylinder', 'hexagon', 'page', 'cloud'];
  let cat = 'Basic', all = [], shown = 0, list = [];
  const more = () => { const n = list.slice(shown, shown + 90); shown += n.length; grid.append(...n.map((o) => cell(o.n, mini(o.d, undefined, o.a), o))); };
  grid.addEventListener('scroll', () => { if (list.length > shown && grid.scrollTop + grid.clientHeight > grid.scrollHeight - 200) more(); });
  const draw = () => {
    grid.replaceChildren(); grid.scrollTop = 0; shown = 0; list = []; const t = q.value.trim().toLowerCase();
    for (const b of cats.children) b.classList.toggle('on', !t && b.dataset.c === cat);
    if (t) { grid.append(...Object.keys(SHAPES).filter((k) => SHAPES[k].n.toLowerCase().includes(t)).map(param)); const w = t.split(/\s+/); list = all.filter((o) => w.every((x) => (o.n + ' ' + o.t).toLowerCase().includes(x))).sort((a, b) => b.n.startsWith(t) - a.n.startsWith(t)); more(); if (!grid.children.length) grid.append(h('p', { class: 'hint full' }, `No shapes match “${q.value}”. Try a simpler word.`)); return; }
    if (cat === 'Basic') {
      if (pen) grid.append(h('button', { type: 'button', class: 'pwide', onclick: () => { closePops(); app.pen(); } }, icon('i:pen-nib', 18), 'Draw your own with the pen'));
      if (lines) grid.append(line('Line', 'M6 32L32 6', { route: 'straight' }), line('Arrow', 'M6 32L32 6M20 6L32 6L32 18', { route: 'straight', end: 'arrow' }), line('Curved line', 'M5 30C14 4 24 34 33 8', { route: 'curve' }), line('Curved arrow', 'M5 30C14 4 24 34 32 9M23 11L32 8L34 18', { route: 'curve', end: 'arrow' }), line('Elbow arrow', 'M5 30L19 30L19 9L32 9M25 3L32 9L25 15', { route: 'elbow', end: 'arrow' }));
      const rec = (app.prefs.recentShapes || []).slice(0, 5).map((n) => (SHAPES[n] ? null : all.find((o) => o.n === n))).filter(Boolean);
      grid.append(...Object.keys(SHAPES).map(param)); if (rec.length) grid.append(h('h4', { class: 'full' }, 'Used recently'), ...rec.map((o) => cell(o.n, mini(o.d, undefined, o.a), o)));
    } else if (cat === 'Flowchart') grid.append(...FLOW.map(param));
    else { list = all.filter((o) => o.c === cat); more(); }
  };
  const setCats = () => cats.replaceChildren(...['Basic', 'Flowchart', ...new Set(all.map((o) => o.c))].map((c) => h('button', { type: 'button', data: { c }, onclick: () => { cat = c; q.value = ''; draw(); } }, c)));
  q.addEventListener('input', debounce(draw, 80)); setCats(); draw(); lib().then((l) => { all = l; setCats(); draw(); });
  return h('div', { class: 'picker' }, q, h('div', { class: 'pbody' }, cats, grid));
}

const DASH = [{ v: 'solid', d: null, l: 'Solid' }, { v: 'dash', d: '7 5', l: 'Dashed' }, { v: 'dot', d: '0.1 6', l: 'Dotted' }];
export function strokePanel(app, i, { none = true } = {}) {
  const box = h('div', { class: 'panel' }), line = i.type === 'line', now = () => app.board.editable.find((x) => x.type === i.type) || i;
  const set = (p) => { app.ops.each('Line style', (x) => (accepts(x.type, 'stroke') ? { ...('sw' in p && (!x.stroke || x.stroke === 'none') ? { stroke: 'auto' } : {}), ...(('stroke' in p) && !x.sw ? { sw: 2 } : {}), ...p } : null), 'stroke:' + Object.keys(p)); };
  const draw = () => { const c = now(); box.replaceChildren(h('div', { class: 'seg' }, DASH.map((d) => h('button', { type: 'button', class: 'btn ' + ((c.dash || 'solid') === d.v ? 'on' : ''), title: d.l, 'aria-label': d.l, onclick: () => { set({ dash: d.v === 'solid' ? undefined : d.v }); draw(); } }, s('svg', { width: 46, height: 16 }, s('line', { x1: 4, x2: 42, y1: 8, y2: 8, stroke: 'currentColor', 'stroke-width': 2.5, 'stroke-dasharray': d.d, 'stroke-linecap': d.v === 'dot' ? 'round' : 'butt' }))))), slider('Thickness', c.sw ?? 2, { min: 0.5, max: 40, step: 0.5, on: (v) => set({ sw: v }) }), swatches(c.stroke || 'none', (v) => { set({ stroke: v }); draw(); }, { none: none && !line, soft: false })); };
  draw(); return box;
}
export const FONTS = ['', 'Segoe UI', 'Segoe Print', 'Segoe Script', 'Arial', 'Bahnschrift', 'Calibri', 'Cambria', 'Candara', 'Comic Sans MS', 'Consolas', 'Constantia', 'Corbel', 'Courier New', 'Franklin Gothic Medium', 'Gabriola', 'Georgia', 'Impact', 'Ink Free', 'Sitka Text', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Verdana'];
let sysFonts;
async function fonts() { if (!sysFonts) try { sysFonts = [...new Set((await window.queryLocalFonts()).map((f) => f.family))].sort((a, b) => a.localeCompare(b)); } catch { sysFonts = []; } return sysFonts.length ? ['', ...sysFonts] : FONTS; }

export function renderBar(app) { fillBar(app); app.placeBar(); }
function fillBar(app) {
  const b = app.board, el = app.barEl; if (!b || !el) return;
  const sel = b.selected, ed = b.editing; el.replaceChildren();
  if (!sel.length || b.mode || b.doc.readOnly || (b.drag && b.drag.on)) { el.hidden = true; return; }
  el.hidden = false;
  const O = app.ops, locked = sel.every((i) => i.lock), first = sel.find((i) => !i.lock) || sel[0], types = new Set(sel.map((i) => i.type)), only = types.size === 1 ? first.type : null, one = sel.length === 1 ? first : null;
  const cells = b.cells && first.type === 'table' && !ed;
  const add = (...k) => el.append(...k.filter(Boolean)), sep = () => el.lastChild && el.lastChild.className !== 'vr' && el.append(h('i', { class: 'vr' }));
  if (locked) { add(btn({ ic: 'i:lock-simple-open', label: 'Unlock', onclick: () => O.lock(false) }), btn({ ic: 'i:dots-three', title: 'More', onclick: (e) => app.menuAt(e.currentTarget, 'item') })); return; }
  const chip = (title, color, open, cls = '') => h('button', { type: 'button', class: 'btn chip ' + cls, title, 'aria-label': title, onclick: open }, h('i', { style: { '--c': css(color || 'none') }, class: color && color !== 'none' ? '' : 'none' }));
  const cur = cells || ed?.cell ? { ...(first.cells[(ed?.cell || app.tables.range()).r ?? app.tables.range().r0]?.[(ed?.cell || {}).c ?? app.tables.range().c0] || {}) } : first;

  if (!ed && accepts(first.type, 'fill') && first.type !== 'text') add(chip('Fill', first.fill, (e) => pop(e.currentTarget, fillPanel(app, first), { label: 'Fill' })));
  if (cells) add(chip('Cell color', cur.fill, (e) => pop(e.currentTarget, h('div', { class: 'panel' }, swatches(cur.fill || 'none', (c) => app.tables.styleCells({ fill: c === 'none' ? undefined : c }), { none: true })))));
  if (only === 'ink') add(chip('Color', first.color, (e) => pop(e.currentTarget, h('div', { class: 'panel' }, swatches(first.color, (c) => O.each('Recolor', { color: c }, 'inkc')), slider('Opacity', (first.op ?? 1) * 100, { min: 5, unit: '%', on: (v) => O.each('Opacity', { op: v / 100 }, 'inkop') })))));
  if (!ed && accepts(first.type, 'stroke')) add(chip(first.type === 'line' ? 'Line style' : 'Border', first.stroke, (e) => pop(e.currentTarget, strokePanel(app, first), { label: 'Border' }), 'ringed'));
  if (only === 'line') {
    const art = (k, flip) => { const e = endShape(k, { x: 6, y: 9 }, { x: 1, y: 0 }, 1.5); return s('svg', { width: 34, height: 18, style: flip ? 'transform:scaleX(-1)' : '' }, s('path', { d: `M${6 + (e?.cut || 0)} 9L32 9`, stroke: 'currentColor', 'stroke-width': 2 }), e && s('path', { d: e.d, fill: e.fill ? 'currentColor' : 'none', stroke: 'currentColor', 'stroke-width': e.fill ? 0 : 1.8 })); };
    const panel = () => { const box = h('div', { class: 'panel ends' }), draw = () => { const c = b.selected[0]; box.replaceChildren(...['start', 'end'].map((k) => h('div', {}, h('h4', {}, k === 'start' ? 'Start' : 'End'), h('div', { class: 'endgrid' }, ENDS.map((n) => h('button', { type: 'button', class: 'btn' + ((c[k] || 'none') === n ? ' on' : ''), title: END_NAMES[n], 'aria-label': END_NAMES[n], onclick: () => { O.each('Line ends', { [k]: n === 'none' ? undefined : n }); draw(); } }, art(n, k === 'end'))))))); }; draw(); return box; };
    add(btn({ ic: 'i:arrow-right', title: 'Line ends', onclick: (e) => pop(e.currentTarget, panel()) }), seg([{ v: 'straight', ic: 'i:line-segment', t: 'Straight' }, { v: 'curve', ic: 'i:bezier-curve', t: 'Curved' }, { v: 'elbow', ic: 'i:path', t: 'Cornered' }], first.route || 'straight', (v) => { O.each('Line route', { route: v, bend: undefined }); }));
  }
  const texty = ed || cells || sel.some(hasText) || only === 'table';
  if (texty && !(only === 'shape' && !first.text && !ed)) {
    sep(); const on = (k) => (ed ? document.queryCommandState({ b: 'bold', i: 'italic', u: 'underline', s: 'strikeThrough' }[k]) : !!cur[k]);
    const size = Math.round(((cur.size || first.size || 18) * b.view.z ** 0) * 10) / 10;
    add(btn({ label: cur.font || first.font || 'Marker', cls: 'font', title: 'Font', onclick: async (e) => { const t = e.currentTarget, list = await fonts(); menu(t, list.map((f) => ({ l: f || 'Marker', on: f === (cur.font || first.font || '') || null, style: f ? `font-family:"${f}"` : '', run: () => app.fmt('font', f || undefined) })), { side: 'start' }); } }),
      btn({ ic: 'i:minus', title: 'Smaller', key: 'Ctrl+Alt+-', onclick: () => app.fmt('step', -1) }), btn({ label: String(size), cls: 'num', title: 'Font size', onclick: (e) => menu(e.currentTarget, [10, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 80, 96, 144].map((n) => ({ l: String(n), on: n === size || null, run: () => app.fmt('size', n) }))) }), btn({ ic: 'i:plus', title: 'Larger', key: 'Ctrl+Alt+=', onclick: () => app.fmt('step', 1) }),
      btn({ ic: 'i:text-b', title: 'Bold', key: 'Ctrl+B', on: on('b'), onclick: () => app.fmt('b') }),
      btn({ ic: 'i:text-aa', title: 'Text style', onclick: (e) => pop(e.currentTarget, textPanel(app, cur, first), { label: 'Text style' }) }));
  }
  if (first.type === 'table' && !ed) { sep(); add(btn({ ic: 'i:table', title: 'Table style and size', onclick: (e) => pop(e.currentTarget, tablePanel(app)) })); }
  if (!ed && one && ['image', 'video', 'pdf', 'file', 'audio', 'model'].includes(one.type)) {
    sep();
    if (animated(one)) add(btn({ ic: one.pause ? 'i:play' : 'i:pause', title: one.pause ? 'Play' : 'Pause on the still frame', onclick: () => app.media.playPause(one.id) }), btn({ ic: 'i:film-strip', title: 'Choose still frame', onclick: (e) => app.media.frames(one.id, e.currentTarget) }));
    if (one.type === 'image') add(btn({ ic: 'i:crop', title: 'Crop', key: 'Ctrl+Shift+M', onclick: () => app.crop(one.id) }), btn({ ic: 'i:image', title: 'Picture options', onclick: (e) => menu(e.currentTarget, app.imageMenu(one)) }));
    if (one.type === 'video') add(btn({ ic: 'i:play', title: 'Play or pause', onclick: () => b.play(one.id) }));
    if (one.type === 'model') add(btn({ ic: 'i:cube-focus', label: 'Turn', onclick: () => app.spin(one.id) }));
    if (one.type !== 'image') add(btn({ ic: 'i:swap', title: 'Replace', onclick: () => app.media.replace(one.id) }));
    add(btn({ ic: 'i:eye', title: 'Preview', key: 'Space', onclick: () => app.quickLook([one.id]) }));
  }
  if (!ed && one?.type === 'link') { sep(); add(btn({ ic: 'i:arrow-square-out', label: 'Open', onclick: () => window.roam.openUrl(one.url) }), btn({ ic: 'i:pencil-simple', title: 'Edit link', onclick: () => app.editLink(one.id) }), btn({ ic: 'i:arrows-clockwise', title: 'Refresh preview', onclick: () => app.media.refreshLink(one.id) })); }
  if (!ed) { sep(); add(btn({ ic: 'i:stack', title: 'Arrange', onclick: (e) => pop(e.currentTarget, arrangePanel(app), { label: 'Arrange' }) }), btn({ ic: 'i:trash', title: 'Delete', key: 'Del', onclick: () => O.remove() }), btn({ ic: 'i:dots-three', title: 'More', onclick: (e) => app.menuAt(e.currentTarget, 'item') })); }
}
function fillPanel(app, i) {
  const box = h('div', { class: 'panel' }), O = app.ops, draw = () => { const c = app.board.editable.find((x) => x.type === i.type) || i; box.replaceChildren(swatches(c.fill, (v, live) => { O.each('Fill', (x) => (accepts(x.type, 'fill') ? { fill: v } : null), 'fill'); if (i.type === 'note') app.setPrefs({ lastNote: v }); if (!live) draw(); }, { none: i.type !== 'note', note: i.type === 'note' }), ...(i.type === 'shape' ? [slider('Opacity', (c.op ?? 1) * 100, { unit: '%', on: (v) => O.each('Opacity', (x) => (x.type === 'shape' ? { op: v / 100 } : null), 'op') })] : [])); }; draw(); return box;
}
function textPanel(app, cur, i) {
  const box = h('div', { class: 'panel' }), ed = () => app.board.editing, st = (k, c) => (ed() ? document.queryCommandState(c) : !!now()[k]);
  const now = () => { const q = app.doc.get(i.id) || i, g = app.board.cells && app.tables.range(); return g ? { ...q, ...q.cells[g.r0]?.[g.c0] } : q; };
  const draw = () => { const c = now(); box.replaceChildren(
    h('div', { class: 'seg' }, btn({ ic: 'i:text-b', title: 'Bold', on: st('b', 'bold'), onclick: () => { app.fmt('b'); draw(); } }), btn({ ic: 'i:text-italic', title: 'Italic', on: st('i', 'italic'), onclick: () => { app.fmt('i'); draw(); } }), btn({ ic: 'i:text-underline', title: 'Underline', on: st('u', 'underline'), onclick: () => { app.fmt('u'); draw(); } }), btn({ ic: 'i:text-strikethrough', title: 'Strikethrough', on: st('s', 'strikeThrough'), onclick: () => { app.fmt('s'); draw(); } })),
    seg([{ v: 'left', ic: 'i:text-align-left', t: 'Align left' }, { v: 'center', ic: 'i:text-align-center', t: 'Center' }, { v: 'right', ic: 'i:text-align-right', t: 'Align right' }], c.align || (i.type === 'text' || i.type === 'table' ? 'left' : 'center'), (v) => { app.fmt('align', v); draw(); }),
    i.type === 'note' || i.type === 'shape' ? seg([{ v: 'top', ic: 'i:align-top', t: 'Top' }, { v: 'middle', ic: 'i:align-center-vertical', t: 'Middle' }, ...(i.type === 'shape' ? [{ v: 'bottom', ic: 'i:align-bottom', t: 'Bottom' }] : [])], c.valign || 'middle', (v) => { app.ops.textStyle({ valign: v }); draw(); }) : '',
    seg([{ v: 'none', ic: 'i:minus', t: 'No list' }, { v: 'bullet', ic: 'i:list-bullets', t: 'Bullets' }, { v: 'dash', ic: 'i:list-dashes', t: 'Dashes' }, { v: 'number', ic: 'i:list-numbers', t: 'Numbers' }], null, (v) => app.fmt('list', v)),
    h('h4', {}, 'Text color'), swatches(c.color || 'auto', (v, live) => { app.fmt('color', v); if (!live) draw(); }, { soft: false }),
    i.type === 'shape' ? h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !c.fixed, onchange: (e) => app.ops.each('Resize text with shape', { fixed: e.target.checked ? undefined : true }) }), 'Resize text with the shape') : ''); }; draw(); return box;
}
function tablePanel(app) {
  const box = h('div', { class: 'panel' }), T = app.tables, draw = () => { const t = T.current(); if (!t) return closePops(); const num = (l, v, f) => { const n = h('input', { type: 'number', min: '1', max: '200', 'aria-label': l, onchange: () => { f(+n.value || 1); draw(); } }); n.value = v; return h('label', { class: 'numf' }, l, n); };
    box.replaceChildren(h('h4', {}, 'Style'), h('div', { class: 'tstyles' }, [['plain', 'Plain'], ['header', 'Header row'], ['side', 'Header column'], ['both', 'Both headers'], ['band', 'Striped']].map(([k, l]) => h('button', { type: 'button', class: 'tst ts-' + k + ((t.style || 'header') === k ? ' on' : ''), title: l, 'aria-label': l, onclick: () => { app.ops.each('Table style', { style: k }); draw(); } }, Array.from({ length: 9 }, () => h('i'))))), num('Rows', t.rows.length, (v) => T.resizeTo(v, T.current().cols.length)), num('Columns', t.cols.length, (v) => T.resizeTo(T.current().rows.length, v)), h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: t.autogrow !== false, onchange: (e) => app.ops.each('Grow cells', { autogrow: e.target.checked ? undefined : false }) }), 'Grow cells to fit attached items'), h('div', { class: 'seg' }, btn({ label: 'Even rows', onclick: () => T.even('r') }), btn({ label: 'Even columns', onclick: () => T.even('c') }))); }; draw(); return box;
}
function arrangePanel(app) {
  const O = app.ops, b = app.board, box = h('div', { class: 'panel arrange' });
  const draw = () => {
    const its = b.editable, one = its.length === 1 && its[0].type !== 'line' ? its[0] : null, us = b.units(its).length, act = (ic, title, f, off) => btn({ ic, title, disabled: off, onclick: () => { f(); draw(); } });
    const num = (l, k, u = '') => { const n = h('input', { type: 'number', step: '1', 'aria-label': l, onchange: () => { O.setGeom(k, +n.value); draw(); } }); n.value = Math.round((k === 'r' ? one.r || 0 : one[k]) * 10) / 10; return h('label', { class: 'numf' }, l, n, u); };
    box.replaceChildren(h('div', { class: 'seg' }, act('i:arrow-line-up', 'Bring to front', () => O.order('front')), act('i:arrow-up', 'Bring forward', () => O.order('forward')), act('i:arrow-down', 'Send backward', () => O.order('backward')), act('i:arrow-line-down', 'Send to back', () => O.order('back'))),
      us > 1 ? h('div', { class: 'seg' }, act('i:align-left', 'Align left edges', () => O.align('left')), act('i:align-center-horizontal', 'Align centers', () => O.align('center')), act('i:align-right', 'Align right edges', () => O.align('right')), act('i:align-top', 'Align top edges', () => O.align('top')), act('i:align-center-vertical', 'Align middles', () => O.align('middle')), act('i:align-bottom', 'Align bottom edges', () => O.align('bottom'))) : '',
      us > 1 ? h('div', { class: 'seg' }, act('i:split-horizontal', 'Space evenly across', () => O.distribute('h'), us < 3), act('i:split-vertical', 'Space evenly down', () => O.distribute('v'), us < 3), btn({ label: 'Group', onclick: () => { O.group(); draw(); } })) : '',
      its.some((i) => i.g) ? btn({ label: 'Ungroup', cls: 'line wide', onclick: () => { O.ungroup(); draw(); } }) : '',
      its.filter((i) => i.type === 'shape').length > 1 ? h('div', {}, h('h4', {}, 'Combine shapes'), h('div', { class: 'seg' }, [['unite', 'Join', 'i:unite'], ['intersect', 'Overlap only', 'i:intersect'], ['subtract', 'Cut out', 'i:subtract'], ['exclude', 'Remove overlap', 'i:exclude']].map(([k, t, ic]) => btn({ ic, title: t, onclick: () => { O.combine(k); closePops(); } })))) : '',
      one ? h('div', { class: 'geo' }, num('X', 'x'), num('Y', 'y'), num('W', 'w'), num('H', 'h'), one.type !== 'table' ? num('Turn', 'r', '°') : '') : '',
      its.some((i) => i.type === 'shape' || i.type === 'image') ? h('div', { class: 'seg' }, act('i:flip-horizontal', 'Flip left to right', () => O.flip('h')), act('i:flip-vertical', 'Flip top to bottom', () => O.flip('v')), act('i:arrow-clockwise', 'Turn 90°', () => O.rotateBy(90))) : '',
      h('div', { class: 'seg' }, btn({ ic: 'i:lock-simple', label: 'Lock', onclick: () => { O.lock(true); closePops(); } }), btn({ ic: 'i:copy', label: 'Duplicate', onclick: () => { O.duplicate(); closePops(); } })));
  }; draw(); return box;
}

/* ---------- drawing tray ---------- */
export function renderDraw(app) {
  const el = app.drawEl, m = app.board?.mode; if (!el) return;
  if (!m?.ink) { el.hidden = true; el.replaceChildren(); return; }
  el.hidden = false; const st = m.st, T = m.tool, tool = (k, ic, title) => btn({ ic, title, key: app.cmd['d_' + k].k, cls: 'dt', on: T === k, onclick: () => m.set({ tool: k }) });
  const sizes = PENS[T] || T === 'eraser' ? h('div', { class: 'sizes' }, [0, 1, 2, 3, 4].map((k) => h('button', { type: 'button', class: 'nib' + ((st.sizes[T] ?? 1) === k ? ' on' : ''), 'aria-label': `Size ${k + 1} of 5`, title: `Size ${k + 1} of 5`, onclick: () => m.set({ sizes: { ...st.sizes, [T]: k } }) }, h('i', { style: { width: 5 + k * 4 + 'px', height: 5 + k * 4 + 'px' } })))) : null;
  const sw = (c) => h('button', { type: 'button', class: 'sw' + (st.color === c ? ' on' : ''), style: { '--c': css(c) }, 'aria-label': c === 'auto' ? 'Automatic color' : c, title: c === 'auto' ? 'Automatic' : c, onclick: () => { m.picked.size ? m.recolor(c) : 0; m.set({ color: c }); } });
  const kids = [h('div', { class: 'drow' }, tool('lasso', 'i:lasso', 'Select strokes'), ...Object.entries(PENS).map(([k, p]) => tool(k, p.ic, p.n)), tool('fill', 'i:paint-bucket', 'Fill an enclosed area'), tool('eraser', 'i:eraser', 'Eraser'), h('i', { class: 'vr' }), btn({ ic: 'i:wave-sine', title: 'Line smoothing', onclick: (e) => pop(e.currentTarget, h('div', { class: 'panel' }, slider('Smoothing', st.smooth ?? 50, { min: 0, unit: '%', on: (v) => { st.smooth = v; app.setPrefs({ ink: st }); } }), h('p', { class: 'hint' }, 'Takes the shake out of a line and keeps its shape. To get a straight line or an arrow, hold still at the end of the stroke.')), { side: 'up' }) }), btn({ ic: 'i:arrow-bend-up-right', title: 'When I hold at the end of a stroke', on: (st.hold || 'auto') !== 'off', onclick: (e) => menu(e.currentTarget, [{ head: 'Hold at the end of a stroke to make' }, ...Object.entries(HOLDS).map(([k, l]) => ({ l, on: (st.hold || 'auto') === k, run: () => m.set({ hold: k }) }))], { side: 'up' }) }), btn({ label: 'Done', cls: 'solid', onclick: () => app.board.setMode(null) }))];
  if (T === 'eraser') kids.unshift(h('div', { class: 'drow' }, seg([{ v: 'pixel', l: 'Part of a stroke' }, { v: 'object', l: 'Whole strokes' }], st.erase, (v) => m.set({ erase: v })), st.erase === 'pixel' && sizes));
  else if (T === 'lasso') kids.unshift(h('div', { class: 'drow' }, m.picked.size ? [...COLORS.slice(0, 1), ...COLORS.slice(4)].map(sw) : h('span', { class: 'hint' }, 'Click a stroke, or draw a loop around several.'), m.picked.size ? [btn({ ic: 'i:copy', title: 'Duplicate', onclick: () => m.duplicate() }), btn({ label: 'Merge', onclick: () => m.merge() }), btn({ label: 'Separate', onclick: () => m.separate() }), btn({ ic: 'i:trash', title: 'Delete', onclick: () => m.remove() })] : null));
  else kids.unshift(h('div', { class: 'drow' }, sizes, sizes && h('i', { class: 'vr' }), [...COLORS.slice(0, 1), ...COLORS.slice(4)].map(sw), btn({ ic: 'i:palette', title: 'More colors and opacity', onclick: (e) => pop(e.currentTarget, h('div', { class: 'panel' }, swatches(st.color, (c) => m.set({ color: c })), slider('Opacity', (st.op ?? 1) * 100, { min: 5, unit: '%', on: (v) => { st.op = v / 100; app.setPrefs({ ink: st }); } }), T === 'reed' && slider('Nib angle', st.angle, { min: 0, max: 175, step: 5, unit: '°', on: (v) => { st.angle = v; app.setPrefs({ ink: st }); } })), { side: 'up' }) })));
  el.replaceChildren(...kids); glide(el, el.querySelector('.dt.on'), { drop: true });
}
