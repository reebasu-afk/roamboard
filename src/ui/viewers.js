// Heavy viewers, loaded only when a board has a PDF or 3D object.
import { h, assetUrl, extOf } from './util.js';

let pdfLib;
const docs = new Map();
export async function pdfDoc(asset) {
  pdfLib ||= import('pdfjs-dist/build/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = 'roam://app/pdf.worker.mjs'; return m; });
  const lib = await pdfLib;
  if (!docs.has(asset)) docs.set(asset, lib.getDocument({ url: assetUrl(asset), cMapUrl: 'roam://app/pdf/cmaps/', cMapPacked: true, standardFontDataUrl: 'roam://app/pdf/standard_fonts/', wasmUrl: 'roam://app/pdf/wasm/' }).promise);
  return docs.get(asset);
}
export async function pdfPage(asset, n, width) {
  const p = await (await pdfDoc(asset)).getPage(n), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: width / v0.width });
  const c = h('canvas', { width: Math.round(v.width), height: Math.round(v.height) });
  await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
  return c;
}
export async function pdfToPng(bytes, width) {
  await pdfDoc.lib; pdfLib ||= import('pdfjs-dist/build/pdf.min.mjs').then((m) => { m.GlobalWorkerOptions.workerSrc = 'roam://app/pdf.worker.mjs'; return m; });
  const d = await (await pdfLib).getDocument({ data: bytes }).promise;
  const p = await d.getPage(1), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: width / v0.width });
  const c = h('canvas', { width: Math.round(v.width), height: Math.round(v.height) });
  await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: v }).promise;
  return new Promise((r) => c.toBlob(r));
}

let gl;
const models = new Map();
async function three() {
  const T = await import('three');
  gl ||= (() => { const r = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.toneMapping = T.ACESFilmicToneMapping; return r; })();
  return T;
}
async function load(asset) {
  if (models.has(asset)) return models.get(asset);
  const p = (async () => {
    const T = await three(), ext = extOf(asset), buf = (await fetch(assetUrl(asset))).arrayBuffer();
    let o;
    const solid = (g) => { g.computeVertexNormals?.(); return new T.Mesh(g, new T.MeshStandardMaterial({ color: g.hasAttribute?.('color') ? '#ffffff' : '#b4b2ac', vertexColors: !!g.hasAttribute?.('color'), roughness: 0.6 })); };
    if (ext === 'glb' || ext === 'gltf') { const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'); o = (await new GLTFLoader().parseAsync(await buf, '')).scene; }
    else if (ext === 'obj') { const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'); o = new OBJLoader().parse(new TextDecoder().decode(await buf)); }
    else if (ext === 'stl') { const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js'); o = solid(new STLLoader().parse(await buf)); o.rotation.x = -Math.PI / 2; }
    else if (ext === 'ply') { const { PLYLoader } = await import('three/examples/jsm/loaders/PLYLoader.js'); o = solid(new PLYLoader().parse(await buf)); }
    else { const { USDLoader } = await import('three/examples/jsm/loaders/USDLoader.js'); o = new USDLoader().parse(await buf); }
    const root = new T.Group(); root.add(o);
    const b = new T.Box3().setFromObject(root), c = b.getCenter(new T.Vector3()), z = b.getSize(new T.Vector3()).length() || 1;
    o.position.sub(c); root.scale.setScalar(2 / z);
    const sc = new T.Scene(); sc.add(root, new T.HemisphereLight('#ffffff', '#96948f', 2.2));
    const d = new T.DirectionalLight('#ffffff', 2.4); d.position.set(3, 5, 4); sc.add(d);
    return { sc, T };
  })();
  models.set(asset, p);
  return p;
}
// view: [yaw, pitch] in radians
export async function drawModel(i, box, res = 2, most = 1600) {
  const { sc, T } = await load(i.asset);
  const [yaw, pitch] = i.view || [0.6, 0.35], w = Math.max(40, i.w), H = Math.max(40, i.h);
  const cam = new T.PerspectiveCamera(32, w / H, 0.1, 50), d = 4.1 / Math.min(1, w / H);
  cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(0, 0, 0);
  const k = Math.min(res, most / Math.max(w, H));
  gl.setSize(Math.round(w * k), Math.round(H * k), false);
  gl.render(sc, cam);
  let c = box.querySelector('canvas');
  if (!c) { c = h('canvas', {}); box.replaceChildren(c); }
  c.width = gl.domElement.width; c.height = gl.domElement.height;
  c.getContext('2d').drawImage(gl.domElement, 0, 0);
}
