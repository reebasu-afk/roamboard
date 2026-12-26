// Every action by name, with its label, shortcut and state. Menus and keys read from here.
import { exportPDF, exportPNG, print } from './print.js';
import { hasText } from './board.js';

// Single keys that pick a tool. They work whenever no text is being typed.
const TOOLS = [
  ['select', 'Select', 'V'], ['hand', 'Move around the board', 'H'],
  ['t_note', 'Sticky note', 'N', ['note']], ['t_text', 'Text box', 'T', ['text']], ['t_shape', 'Shapes and lines', 'S'], ['t_rect', 'Rectangle', 'R', ['shape', { shape: 'rect' }]], ['t_oval', 'Oval', 'O', ['shape', { shape: 'ellipse' }]],
  ['t_line', 'Line', 'L', ['line', { route: 'straight' }]], ['t_arrow', 'Arrow', 'A', ['line', { route: 'straight', end: 'arrow' }]], ['t_curve', 'Curved arrow', 'Shift+A', ['line', { route: 'curve', end: 'arrow' }]], ['t_table', 'Table', 'B', ['table']], ['t_media', 'Photo or video', 'I'],
  ['t_draw', 'Draw', 'D'], ['d_pen', 'Pen', 'P', 'pen'], ['d_fountain', 'Fountain pen', 'F', 'fountain'], ['d_marker', 'Highlighter', 'M', 'marker'], ['d_pencil', 'Pencil', 'K', 'pencil'], ['d_crayon', 'Crayon', 'C', 'crayon'], ['d_water', 'Watercolor', 'W', 'water'], ['d_reed', 'Reed pen', 'J', 'reed'],
  ['d_fill', 'Fill an enclosed area', 'G', 'fill'], ['d_eraser', 'Eraser', 'E', 'eraser'], ['d_lasso', 'Select strokes', 'Q', 'lasso'], ['t_pen', 'Shape with pen', 'Shift+P'], ['thinner', 'Thinner tip', '['], ['thicker', 'Thicker tip', ']'],
];
export const TOOL_IDS = TOOLS.map((t) => t[0]);

// Pictures in the menus. A check mark takes their place when something is switched on.
const ICONS = {
  'i:plus': 'newBoard', 'i:squares-four': 'home', 'i:folder-open': 'openFile', 'i:copy': 'dupBoard copy', 'i:star': 'fav', 'i:export': 'exportBoard', 'i:file-pdf': 'pdf', 'i:image': 'png media pngSel', 'i:printer': 'print', 'i:presentation': 'present',
  'i:arrow-u-up-left': 'undo', 'i:arrow-u-up-right': 'redo', 'i:scissors': 'cut', 'i:clipboard': 'paste', 'i:copy-simple': 'duplicate', 'i:trash': 'del', 'i:selection-all': 'all', 'i:magnifying-glass': 'find',
  'i:note': 'note', 'i:text-t': 'text', 'i:shapes': 'shape', 'i:scribble': 'draw', 'i:pen-nib': 'pen', 'i:table': 'table', 'i:file': 'file', 'i:link': 'link', 'i:camera': 'camera', 'i:scan': 'scan', 'i:flow-arrow': 'connect connectors', 'i:film-strip': 'scene showScenes',
  'i:magnifying-glass-plus': 'zoomIn', 'i:magnifying-glass-minus': 'zoomOut', 'i:frame-corners': 'fit', 'i:grid-four': 'grid', 'i:corners-out': 'full', 'i:arrow-line-up': 'front', 'i:arrow-up': 'forward', 'i:arrow-down': 'backward', 'i:arrow-line-down': 'back',
  'i:lock-simple': 'lock', 'i:lock-simple-open': 'unlock', 'i:gear-six': 'settings', 'i:keyboard': 'shortcuts', 'i:pencil-simple': 'describe', 'i:paint-brush': 'copyStyle', 'i:eye': 'preview', 'i:crop': 'crop',
};
export function makeCommands(app) {
  const b = () => app.board, d = () => app.doc, O = app.ops, T = app.tables, P = (k) => app.prefs[k], flip = (k) => app.setPrefs({ [k]: !P(k) });
  const board = () => !!b(), rw = () => board() && !d().readOnly, some = () => rw() && b().editable.length > 0, sel = () => board() && b().sel.size > 0, units = (n) => () => rw() && b().units(b().editable).length >= n, one = (t) => () => rw() && b().sel.size === 1 && (!t || b().selected[0].type === t) && !b().selected[0].lock;
  const C = {
    newBoard: { l: 'New board', k: 'Ctrl+N', run: () => app.create({}) },
    home: { l: 'All boards', if: board, run: () => app.home() },
    openFile: { l: 'Open a board file…', k: 'Ctrl+O', run: () => app.importFile() },
    rename: { l: 'Rename board', if: rw, run: () => app.titleEl.focus() },
    dupBoard: { l: 'Duplicate board', if: board, run: () => app.dupBoard() },
    fav: { l: 'Favorite', if: board, on: () => !!app.info()?.favorite, run: () => app.toggleFav() },
    exportBoard: { l: 'Export board…', if: board, run: () => app.exportBoard() },
    pdf: { l: 'Export as PDF…', if: board, run: () => exportPDF(app) },
    png: { l: 'Export as picture…', if: board, run: () => exportPNG(app) },
    pngSel: { l: 'Save selection as picture…', if: sel, run: () => app.saveSelection() },
    print: { l: 'Print…', k: 'Ctrl+P', if: board, run: () => print(app) },
    pdfScenes: { l: 'Export scenes as PDF…', if: () => board() && d().scenes.length > 0, run: () => exportPDF(app, d().scenes) },
    printScenes: { l: 'Print scenes…', if: () => board() && d().scenes.length > 0, run: () => print(app, d().scenes) },
    present: { l: 'Present scenes', k: 'F5', if: () => board() && d().scenes.length > 0, run: () => app.scenes.present() },
    settings: { l: 'Settings…', k: 'Ctrl+,', run: () => app.settings() },
    shortcuts: { l: 'Keyboard shortcuts', k: 'F1', run: () => app.shortcuts() },
    undo: { l: 'Undo', k: 'Ctrl+Z', if: () => rw() && d().undos.length > 0, run: () => app.undo() },
    redo: { l: 'Redo', k: 'Ctrl+Y', k2: 'Ctrl+Shift+Z', if: () => rw() && d().redos.length > 0, run: () => app.redo() },
    cut: { l: 'Cut', k: 'Ctrl+X', native: true, if: some, run: () => document.execCommand('cut') },
    copy: { l: 'Copy', k: 'Ctrl+C', native: true, if: sel, run: () => document.execCommand('copy') },
    paste: { l: 'Paste', k: 'Ctrl+V', native: true, if: rw, run: () => app.pasteMenu() },
    duplicate: { l: 'Duplicate', k: 'Ctrl+D', if: some, run: () => O.duplicate() },
    dupL: { l: 'Duplicate to the left', k: 'Alt+ArrowLeft', if: some, run: () => O.duplicate('left') }, dupR: { l: 'Duplicate to the right', k: 'Alt+ArrowRight', if: some, run: () => O.duplicate('right') }, dupU: { l: 'Duplicate above', k: 'Alt+ArrowUp', if: some, run: () => O.duplicate('up') }, dupD: { l: 'Duplicate below', k: 'Alt+ArrowDown', if: some, run: () => O.duplicate('down') },
    del: { l: 'Delete', k: 'Delete', k2: 'Backspace', if: some, run: () => (b().cells ? T.clearCells() : O.remove()) },
    all: { l: 'Select all', k: 'Ctrl+A', if: board, run: () => b().select(d().order.filter((i) => !i.lock).map((i) => i.id)) },
    find: { l: 'Find and replace…', k: 'Ctrl+F', run: () => (b() ? app.finder.show() : app.homeView.search.focus()) },
    // insert
    note: { l: 'Sticky note', if: rw, run: () => O.note() }, text: { l: 'Text box', if: rw, run: () => O.text() }, shape: { l: 'Shape or line…', if: rw, run: () => app.openShapes() }, draw: { l: 'Drawing', if: rw, run: () => app.draw() }, pen: { l: 'Shape with pen', if: rw, run: () => app.pen() }, table: { l: 'Table', if: rw, run: () => O.table() },
    media: { l: 'Photo or video…', if: rw, run: () => app.media.choose('media') }, file: { l: 'File…', if: rw, run: () => app.media.choose() }, link: { l: 'Link…', k: 'Ctrl+K', if: rw, run: () => app.linkDialog() }, camera: { l: 'Take a photo…', if: rw, run: () => app.media.camera() }, scan: { l: 'Scan with the camera…', if: rw, run: () => app.media.camera(true) },
    connect: { l: 'Connection line', if: () => rw() && b().selected.filter((i) => i.type !== 'line' && i.type !== 'ink').length > 1, run: () => O.connect() }, scene: { l: 'Scene from this view', if: rw, run: () => { app.scenes.toggle(true); app.scenes.add(); } },
    // format
    bold: { l: 'Bold', k: 'Ctrl+B', if: rw, run: () => app.fmt('b') }, italic: { l: 'Italic', k: 'Ctrl+I', if: rw, run: () => app.fmt('i') }, underline: { l: 'Underline', k: 'Ctrl+U', if: rw, run: () => app.fmt('u') }, strike: { l: 'Strikethrough', if: rw, run: () => app.fmt('s') },
    bigger: { l: 'Bigger text', k: 'Ctrl+Alt+=', k2: 'Ctrl+Alt++', if: rw, run: () => app.fmt('step', 1) }, smaller: { l: 'Smaller text', k: 'Ctrl+Alt+-', if: rw, run: () => app.fmt('step', -1) },
    left: { l: 'Align left', k: 'Ctrl+Shift+[', k2: 'Ctrl+Shift+{', if: rw, run: () => app.fmt('align', 'left') }, center: { l: 'Center', k: 'Ctrl+\\', if: rw, run: () => app.fmt('align', 'center') }, right: { l: 'Align right', k: 'Ctrl+Shift+]', k2: 'Ctrl+Shift+}', if: rw, run: () => app.fmt('align', 'right') },
    bullets: { l: 'Bullets', if: rw, run: () => app.fmt('list', 'bullet') }, dashes: { l: 'Dashes', if: rw, run: () => app.fmt('list', 'dash') }, numbers: { l: 'Numbers', if: rw, run: () => app.fmt('list', 'number') }, nolist: { l: 'No list', if: rw, run: () => app.fmt('list', 'none') },
    colors: { l: 'Colors…', k: 'Ctrl+Shift+C', if: some, run: () => app.barEl.querySelector('.chip')?.click() },
    copyStyle: { l: 'Copy style', k: 'Ctrl+Alt+C', if: sel, run: () => O.copyStyle() }, pasteStyle: { l: 'Paste style', k: 'Ctrl+Alt+V', if: () => some() && !!app.styleClip, run: () => O.pasteStyle() }, saveStyle: { l: 'Use this style for new items', if: one(), run: () => O.saveStyle() },
    editable: { l: 'Edit points', if: one('shape'), run: () => O.makeEditable() }, breakApart: { l: 'Break apart', if: () => rw() && O.canBreak(), run: () => O.breakApart() },
    unite: { l: 'Join shapes', if: () => two(), run: () => O.combine('unite') }, intersect: { l: 'Keep only the overlap', if: () => two(), run: () => O.combine('intersect') }, subtract: { l: 'Cut out the shapes in front', if: () => two(), run: () => O.combine('subtract') }, exclude: { l: 'Remove the overlap', if: () => two(), run: () => O.combine('exclude') },
    crop: { l: 'Crop', k: 'Ctrl+Shift+M', if: one('image'), run: () => app.crop(b().selected[0].id) },
    shadow: { l: 'Shadow', if: () => some() && b().editable.some((i) => ['image', 'video', 'shape', 'line'].includes(i.type)), on: () => board() && !!b().selected[0]?.shadow, run: () => O.toggle('shadow', 'Shadow') },
    corners: { l: 'Round corners', if: () => some() && b().editable.some((i) => ['image', 'video'].includes(i.type)), on: () => board() && !!b().selected[0]?.radius, run: () => O.each('Round corners', (i) => ({ radius: i.radius ? undefined : Math.min(i.w, i.h) * 0.08 })) },
    // arrange
    front: { l: 'Bring to front', k: 'Ctrl+Shift+F', if: some, run: () => O.order('front') }, forward: { l: 'Bring forward', k: 'Ctrl+Alt+Shift+F', if: some, run: () => O.order('forward') }, backward: { l: 'Send backward', k: 'Ctrl+Alt+Shift+B', if: some, run: () => O.order('backward') }, back: { l: 'Send to back', k: 'Ctrl+Shift+B', if: some, run: () => O.order('back') },
    group: { l: 'Group', k: 'Ctrl+G', k2: 'Ctrl+Alt+G', if: units(2), run: () => O.group() }, ungroup: { l: 'Ungroup', k: 'Ctrl+Shift+G', k2: 'Ctrl+Alt+Shift+G', if: () => some() && b().editable.some((i) => i.g), run: () => O.ungroup() },
    lock: { l: 'Lock', k: 'Ctrl+L', if: some, run: () => O.lock(true) }, unlock: { l: 'Unlock', k: 'Ctrl+Alt+L', if: () => rw() && b().selected.some((i) => i.lock), run: () => O.lock(false) },
    ratio: { l: 'Keep proportions', if: some, on: () => board() && b().sel.size > 0 && b().keepRatio(b().selected), run: () => { const v = b().keepRatio(b().editable); O.each('Keep proportions', { ratio: !v }); } },
    flipH: { l: 'Flip left to right', if: some, run: () => O.flip('h') }, flipV: { l: 'Flip top to bottom', if: some, run: () => O.flip('v') }, turn: { l: 'Turn 90°', if: some, run: () => O.rotateBy(90) },
    ...Object.fromEntries([['left', 'Left edges'], ['center', 'Centers'], ['right', 'Right edges'], ['top', 'Top edges'], ['middle', 'Middles'], ['bottom', 'Bottom edges']].map(([k, l]) => ['al_' + k, { l, if: units(2), run: () => O.align(k) }])),
    distH: { l: 'Across', if: units(3), run: () => O.distribute('h') }, distV: { l: 'Down', if: units(3), run: () => O.distribute('v') },
    describe: { l: 'Description…', if: one(), run: () => app.describe() }, preview: { l: 'Preview', k: 'Space', if: () => sel() && b().selected.some((i) => i.asset && i.type !== 'link'), run: () => app.quickLook([...b().sel]) },
    editText: { l: 'Edit text', k: 'Enter', if: () => rw() && b().sel.size === 1 && hasText(b().selected[0]), run: () => b().edit([...b().sel][0]) },
    // table
    rowAbove: { l: 'Add row above', if: () => !!T.current() && !!b().cells, run: () => T.insert('r', T.range().r0) }, rowBelow: { l: 'Add row below', if: () => !!T.current() && !!b().cells, run: () => T.insert('r', T.range().r1 + 1) }, colBefore: { l: 'Add column before', if: () => !!T.current() && !!b().cells, run: () => T.insert('c', T.range().c0) }, colAfter: { l: 'Add column after', if: () => !!T.current() && !!b().cells, run: () => T.insert('c', T.range().c1 + 1) }, delRow: { l: 'Delete row', if: () => !!T.current() && !!b().cells, run: () => T.remove('r') }, delCol: { l: 'Delete column', if: () => !!T.current() && !!b().cells, run: () => T.remove('c') }, evenR: { l: 'Even row heights', if: () => !!T.current(), run: () => T.even('r') }, evenC: { l: 'Even column widths', if: () => !!T.current(), run: () => T.even('c') },
    // view
    zoomIn: { l: 'Zoom in', k: 'Ctrl+=', k2: 'Ctrl++', if: board, run: () => b().zoomStep(1) }, zoomOut: { l: 'Zoom out', k: 'Ctrl+-', if: board, run: () => b().zoomStep(-1) }, zoom100: { l: 'Actual size', k: 'Ctrl+0', if: board, run: () => b().zoomAt(1) }, fit: { l: 'Fit everything', k: 'Ctrl+9', if: board, run: () => b().fitAll() }, fitSel: { l: 'Fit selection', k: 'Ctrl+8', if: sel, run: () => b().fitRect(b().boxAll(b().sel)) },
    grid: { l: 'Background lines', if: board, on: () => P('grid'), run: () => flip('grid') }, snapGrid: { l: 'Snap to grid', on: () => P('snapGrid'), run: () => flip('snapGrid') }, connectors: { l: 'Connectors', on: () => P('connectors'), run: () => flip('connectors') }, showScenes: { l: 'Scenes', if: board, on: () => app.scenes.open, run: () => app.scenes.toggle() },
    centerGuides: { l: 'Center guides', on: () => P('centerGuides'), run: () => flip('centerGuides') }, edgeGuides: { l: 'Edge guides', on: () => P('edgeGuides'), run: () => flip('edgeGuides') }, sizing: { l: 'Matching sizes', on: () => P('sizing'), run: () => flip('sizing') }, spacing: { l: 'Even spacing', on: () => P('spacing'), run: () => flip('spacing') },
    full: { l: 'Full screen', k: 'F11', run: () => window.roam.fullscreen() }, brushed: { l: 'Marker ink in text', on: () => P('brushed'), run: () => flip('brushed') }, lightCanvas: { l: 'Use the lighter mat in dark mode', on: () => P('lightCanvas'), run: () => flip('lightCanvas') },
    sidebar: { l: 'Sidebar', k: 'Ctrl+Alt+S', on: () => !P('hideSide'), run: () => flip('hideSide') }, viewGrid: { l: 'Boards as pictures', k: 'Ctrl+1', if: () => !b(), run: () => { app.setPrefs({ libView: 'grid' }); app.homeView.draw(); } }, viewList: { l: 'Boards in a list', k: 'Ctrl+2', if: () => !b(), run: () => { app.setPrefs({ libView: 'list' }); app.homeView.draw(); } }, dupBoards: { l: 'Duplicate board', k: 'Ctrl+Shift+D', if: () => !b() && app.homeView.sel.size > 0, run: () => app.homeView.duplicate() },
  };
  const two = () => rw() && b().editable.filter((i) => i.type === 'shape').length > 1;
  const own = { select: () => b().setMode(null), hand: () => app.hand(), t_shape: () => app.openShapes(true), t_media: () => app.media.choose('media'), t_draw: () => app.draw(), t_pen: () => app.pen(), thinner: () => app.tip(-1), thicker: () => app.tip(1) };
  for (const [id, l, k, how] of TOOLS) C[id] = { l, k, tool: true, if: id === 'select' || id === 'hand' ? board : /^thi/.test(id) ? () => rw() && !!b().mode?.ink : rw, run: own[id] || (typeof how === 'string' ? () => app.draw(how) : () => app.arm(...how)) };
  for (const [id, t] of [['note', 't_note'], ['text', 't_text'], ['shape', 't_shape'], ['draw', 't_draw'], ['pen', 't_pen'], ['table', 't_table'], ['media', 't_media']]) C[id].hint = C[t].k;
  for (const [ic, l] of Object.entries(ICONS)) for (const k of l.split(' ')) C[k].ic = ic;
  for (const k in C) C[k].id = k;
  return C;
}
export const MENUS = {
  main: (app) => [
    { l: 'Board', ic: 'i:chalkboard-simple', sub: ['newBoard', 'home', 'openFile', '-', 'dupBoard', 'fav', '-', 'exportBoard', 'pdf', 'png', 'print', '-', 'pdfScenes', 'printScenes', 'present'] },
    { l: 'Edit', ic: 'i:pencil-simple', sub: ['undo', 'redo', '-', 'cut', 'copy', 'paste', 'duplicate', 'del', 'all', '-', 'find'] },
    { l: 'Insert', ic: 'i:plus-circle', sub: ['note', 'text', 'shape', 'draw', 'pen', 'table', '-', 'media', 'file', 'link', 'camera', 'scan', '-', 'connect', 'scene'] },
    { l: 'Format', ic: 'i:text-aa', sub: ['colors', { l: 'Text', sub: ['bold', 'italic', 'underline', 'strike', '-', 'bigger', 'smaller', '-', 'left', 'center', 'right', '-', 'bullets', 'dashes', 'numbers', 'nolist'] }, { l: 'Shapes', sub: ['editable', 'breakApart', '-', 'unite', 'intersect', 'subtract', 'exclude'] }, { l: 'Pictures', sub: ['crop', 'shadow', 'corners'] }, { l: 'Table', sub: ['rowAbove', 'rowBelow', 'colBefore', 'colAfter', '-', 'delRow', 'delCol', '-', 'evenR', 'evenC'] }, '-', 'copyStyle', 'pasteStyle', 'saveStyle'] },
    { l: 'Arrange', ic: 'i:stack', sub: ['front', 'forward', 'backward', 'back', '-', { l: 'Align', sub: ['al_left', 'al_center', 'al_right', '-', 'al_top', 'al_middle', 'al_bottom'] }, { l: 'Space evenly', sub: ['distH', 'distV'] }, '-', 'flipH', 'flipV', 'turn', 'ratio', '-', 'group', 'ungroup', 'lock', 'unlock'] },
    { l: 'View', ic: 'i:eye', sub: ['zoomIn', 'zoomOut', 'zoom100', 'fit', 'fitSel', '-', 'grid', 'snapGrid', { l: 'Guides', sub: ['centerGuides', 'edgeGuides', 'sizing', 'spacing'] }, 'connectors', 'showScenes', '-', 'brushed', 'lightCanvas', 'full'] },
    '-', { l: 'Theme', ic: 'i:paint-roller', sub: app.lookMenu() }, { l: 'Background', ic: 'i:grid-four', sub: app.bgMenu() }, { l: 'Toolbar', ic: 'i:layout', sub: app.dock.menu() }, { l: 'Appearance…', ic: 'i:palette', run: () => app.appearance() }, '-', 'settings', 'shortcuts'],
  canvas: (app) => ['paste', '-', 'note', 'text', 'shape', 'table', 'media', '-', 'all', 'fit', '-', { l: 'Background', ic: 'i:grid-four', sub: app.bgMenu() }, { l: 'Theme', ic: 'i:paint-roller', sub: app.lookMenu() }, 'grid', 'snapGrid', 'connectors'],
};
