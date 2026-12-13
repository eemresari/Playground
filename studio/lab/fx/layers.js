// lab/fx/layers.js: F19b1 E1. ADR-0042 "Doğrulanacaklar" (a)-(d): nesneye özel efekt katmanı.
// Uygulamaya girmez (build girdisi değil). Sonuç `window.lab.ready` (JSON). Sürücü: lab/fx/layers-run.mjs. Not: lab/fx/SONUC-F19.md.
//   (a) toplamsal bileşim quad'ı program.target'ı silmeden katman hedefini üstüne çizer mi
//   (b) createFx katman hedefiyle + paylaşımlı ara hedef çiftiyle (fx-pool.js) aynı sonucu verir mi
//   (c) Group'u sahneler arası taşımak suru / sivi / reaksiyonDifuzyon / model'i bozar mı
//   (d) 1080p ve 4K'da 3 katman × 2 halka kare süresi + bellek
import * as THREE from 'three/webgpu';
import { texture } from 'three/tsl';
import { uniform } from 'three/tsl';
import { config } from '../../src/config.js';
import { createProgram } from '../../src/core/render/program.js';
import { createFx as createFxStock } from '../../src/core/render/fx.js';
import { createFx as createFxPool } from './fx-pool.js';
import bloomFx from '../../src/operators/bloomFx/index.js';
import bulaniklikFx from '../../src/operators/bulaniklikFx/index.js';
import zoomFx from '../../src/operators/zoomGeriBeslemeFx/index.js';
import suru from '../../src/operators/suru/index.js';
import sivi from '../../src/operators/sivi/index.js';
import reaksiyonDifuzyon from '../../src/operators/reaksiyonDifuzyon/index.js';
import model from '../../src/operators/model/index.js';

const only = new URLSearchParams(location.search).get('only') ?? 'abcd';

let errs = [];
for (const k of ['error', 'warn']) {
  const orig = console[k].bind(console);
  console[k] = (...a) => { errs.push(`${k}: ${a.map(String).join(' ')}`.slice(0, 260)); orig(...a); };
}
addEventListener('error', (e) => errs.push(`error: ${e.message}`.slice(0, 260)));
addEventListener('unhandledrejection', (e) => errs.push(`rejection: ${e.reason}`.slice(0, 260)));

const half = (h) => {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + f / 1024);
};
function toFloat(a) {
  if (a instanceof Float32Array) return a;
  const out = new Float32Array(a.length);
  if (a instanceof Uint16Array) for (let i = 0; i < a.length; i++) out[i] = half(a[i]);
  else for (let i = 0; i < a.length; i++) out[i] = a[i] / 255;
  return out;
}
const r3 = (v) => Math.round(v * 1000) / 1000;
const r2 = (v) => Math.round(v * 100) / 100;
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };

const canvas = document.getElementById('c');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setPixelRatio(1);
renderer.setSize(320, 180, false);
renderer.setClearColor(0x000000, 1);
const device = renderer.backend.device;
const sync = () => device.queue.onSubmittedWorkDone();
const adapter = device.adapterInfo ?? renderer.backend.adapter?.info ?? {};

// --- RT belleği: render edilen her hedefi say (private updateRenderTarget sarmalı; yalnız lab ölçümü) ---
let seen = new Set();
const origUpdate = renderer._textures.updateRenderTarget.bind(renderer._textures);
renderer._textures.updateRenderTarget = (rt, ...rest) => { seen.add(rt); return origUpdate(rt, ...rest); };
function rtBytes(rt) {
  const bpp = rt.texture.type === THREE.HalfFloatType ? 8 : rt.texture.type === THREE.FloatType ? 16 : 4;
  return rt.width * rt.height * (bpp + (rt.depthBuffer ? 4 : 0));
}
const seenBytes = () => [...seen].reduce((s, rt) => s + rtBytes(rt), 0);

const rtOf = (w, h, depth = false) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: depth });
async function readAll(rt) {
  return toFloat(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, rt.width, rt.height));
}
const px = (buf, w, x, y) => { const i = (y * w + x) * 4; return [buf[i], buf[i + 1], buf[i + 2], buf[i + 3]].map(r3); };

function makeCamera(aspect) {
  const c = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, 0, 10);
  c.position.z = 1;
  return c;
}
function quadMesh(cx, cy, w, h, rgb) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(...rgb), depthTest: false, depthWrite: false }));
  m.position.set(cx, cy, 0);
  m.frustumCulled = false;
  return m;
}
/** Katman → program toplamsal bileşim materyali (ADR-0042 madde 3). */
function compositeQuad(layerRT, mode) {
  const mat = new THREE.NodeMaterial();
  mat.fragmentNode = texture(layerRT.texture);
  mat.depthTest = false;
  mat.depthWrite = false;
  mat.transparent = true;
  mat.blending = THREE.CustomBlending;
  mat.blendEquation = THREE.AddEquation;
  mat.blendSrc = THREE.OneFactor;
  mat.blendDst = mode === 'screen' ? THREE.OneMinusSrcColorFactor : THREE.OneFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor; // dst alfası korunur
  mat.blendDstAlpha = THREE.OneFactor;
  return { quad: new THREE.QuadMesh(mat), mat };
}
/** autoClear'ı kapatıp (program.target silinmez) quad'ı çizer, her koşulda geri yükler. */
function drawComposite(c, target) {
  const prev = renderer.autoClear;
  renderer.autoClear = false;
  try {
    renderer.setRenderTarget(target);
    c.quad.render(renderer);
  } finally {
    renderer.autoClear = prev;
    renderer.setRenderTarget(null);
  }
}

const itemOf = (id, mod, inst) => ({ id, instance: inst, enabled: true, mix: 1, black: mod.fx.black, feedback: !!mod.fx.feedback });
const defaultsOf = (mod) => Object.fromEntries(Object.entries(mod.params).map(([k, p]) => [k, p.default]));
function newFx(mod) {
  const inst = mod.create({});
  inst.setParams?.(defaultsOf(mod));
  return inst;
}

// ---------------------------------------------------------------- (a)
async function testA() {
  const W = 640, H = 360, aspect = W / H;
  const prog = createProgram(config);
  prog.setSize(W, H);
  const layerRT = rtOf(W, H, false);
  const camera = prog.camera;
  const res = {};
  // sahne: taban A (-0.9..-0.1) kırmızı 0.8; katman B (-0.4..0.4) yeşil 0.8 (örtüşme -0.4..-0.1); katman-yalnız bölge 0.1..0.4
  const baseScene = prog.scene;
  baseScene.add(quadMesh(-0.5, 0, 0.8, 0.8, [0.8, 0, 0]));
  const layerScene = new THREE.Scene();
  layerScene.add(quadMesh(0, 0, 0.8, 0.8, [0, 0.8, 0]));
  const wx = (x) => Math.round(((x / aspect + 1) / 2) * W);
  const y0 = H / 2;
  const at = (buf, x) => px(buf, W, wx(x), y0);
  const drawBase = () => { renderer.setRenderTarget(prog.target); renderer.render(baseScene, camera); renderer.setRenderTarget(null); };
  const drawLayer = () => { renderer.setRenderTarget(layerRT); renderer.render(layerScene, camera); renderer.setRenderTarget(null); };
  drawBase();
  drawLayer();
  const before = await readAll(prog.target);
  const layerBuf = await readAll(layerRT);
  res.layerRT = { overlap: at(layerBuf, -0.25), layerOnly: at(layerBuf, 0.25), baseOnlyRegion: at(layerBuf, -0.7) };
  res.before = { baseOnly: at(before, -0.7), overlap: at(before, -0.25), layerOnly: at(before, 0.25), empty: at(before, 0.8) };
  for (const mode of ['add', 'screen']) {
    drawBase();
    drawLayer();
    const comp = compositeQuad(layerRT, mode);
    drawComposite(comp, prog.target);
    const after = await readAll(prog.target);
    res[mode] = { baseOnly: at(after, -0.7), overlap: at(after, -0.25), layerOnly: at(after, 0.25), empty: at(after, 0.8) };
    comp.mat.dispose();
  }
  // negatif kontrol: autoClear açık bırakılırsa taban silinir mi
  drawBase();
  drawLayer();
  const comp = compositeQuad(layerRT, 'add');
  renderer.setRenderTarget(prog.target);
  comp.quad.render(renderer); // autoClear true (varsayılan)
  renderer.setRenderTarget(null);
  res.autoClearOpenBaseOnly = at(await readAll(prog.target), -0.7);
  // HDR toplam: 0.8 + 0.8 yeşil/kırmızı kanalları ayrı olduğundan 1'i aşmaz; aynı kanalda 0.8+0.8 için ikinci deney
  baseScene.clear();
  layerScene.clear();
  baseScene.add(quadMesh(0, 0, 0.8, 0.8, [0.8, 0.8, 0.8]));
  layerScene.add(quadMesh(0, 0, 0.8, 0.8, [0.8, 0.8, 0.8]));
  for (const mode of ['add', 'screen']) {
    drawBase();
    drawLayer();
    const c2 = compositeQuad(layerRT, mode);
    drawComposite(c2, prog.target);
    res[`same0.8+0.8_${mode}`] = px(await readAll(prog.target), W, wx(0), y0);
    c2.mat.dispose();
  }
  // varsayılan quad ile kurulan sahne bayrağı: autoClear geri yüklendi mi
  res.autoClearRestored = renderer.autoClear === true;
  const ok = (a, b, e = 0.01) => a.slice(0, 3).every((v, i) => Math.abs(v - b[i]) <= e);
  const A = res.before.baseOnly, B = res.layerRT.layerOnly;
  res.pass = {
    baseKept: ok(res.add.baseOnly, A),
    layerOnly: ok(res.add.layerOnly, B),
    overlapSums: ok(res.add.overlap, [A[0] + B[0], A[1] + B[1], A[2] + B[2]]),
    emptyBlack: ok(res.add.empty, [0, 0, 0]),
    autoClearWipes: res.autoClearOpenBaseOnly[0] < 0.01,
    restored: res.autoClearRestored,
  };
  layerRT.dispose();
  prog.dispose();
  return res;
}

// ---------------------------------------------------------------- (b)
async function testB() {
  const W = 640, H = 360, aspect = W / H;
  const camera = makeCamera(aspect);
  const mk = () => {
    const rt = rtOf(W, H, false);
    return rt;
  };
  const scene = new THREE.Scene();
  scene.add(quadMesh(-0.3, 0.1, 0.5, 0.4, [1.5, 1.2, 0.4]));
  scene.add(quadMesh(0.4, -0.2, 0.2, 0.2, [0.3, 1.4, 1.0]));
  const fill = (rt) => { renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.setRenderTarget(null); };
  const progOf = (rt) => ({ target: rt, width: W, height: H });
  const layersSpec = [
    { name: 'L1', mods: [['bloom', bloomFx], ['blur', bulaniklikFx]] },
    { name: 'L2', mods: [['zoom', zoomFx]] }, // tek halka + geri besleme (blit + fbRT yolu)
  ];
  const run = async (pooled) => {
    const pair = pooled ? [rtOf(W, H), rtOf(W, H)] : null;
    const layers = layersSpec.map((spec) => {
      const rt = mk();
      const prog = progOf(rt);
      const mkFx = pooled ? (o) => createFxPool({ ...o, pingpong: pair, now: () => 0 }) : (o) => createFxStock({ ...o, now: () => 0 });
      const fx = mkFx({ config, program: prog });
      fx.setChain(spec.mods.map(([id, mod]) => itemOf(id, mod, newFx(mod))));
      return { rt, fx };
    });
    const outs = [];
    for (let f = 0; f < 4; f++) {
      for (const L of layers) {
        fill(L.rt);
        L.fx.update({ dt: 1 / 60, now: f / 60 });
        L.fx.render(renderer);
      }
    }
    for (const L of layers) outs.push(await readAll(L.rt));
    const stats = layers.map((L) => L.fx.stats());
    const statsPool = pair ? pair.length : 0;
    for (const L of layers) { L.fx.dispose(); L.rt.dispose(); }
    // paylaşımlı çift, dispose sonrası hâlâ kullanılabilir olmalı (sahibi havuz)
    let pairAlive = null;
    if (pair) {
      renderer.setRenderTarget(pair[0]);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      pairAlive = true;
      pair.forEach((rt) => rt.dispose());
    }
    return { outs, stats, statsPool, pairAlive };
  };
  const a = await run(false);
  const b = await run(true);
  const diff = a.outs.map((o, i) => { let m = 0; for (let k = 0; k < o.length; k++) m = Math.max(m, Math.abs(o[k] - b.outs[i][k])); return r3(m); });
  const maxA = a.outs.map((o) => { let m = 0; for (let k = 0; k < o.length; k++) m = Math.max(m, o[k]); return r3(m); });
  // siyah girdi: katman çıktısı (0,0,0) kalır
  const rtBlack = rtOf(W, H);
  const pair2 = [rtOf(W, H), rtOf(W, H)];
  const fxB = createFxPool({ config, program: progOf(rtBlack), pingpong: pair2, now: () => 0 });
  fxB.setChain([itemOf('bloom', bloomFx, newFx(bloomFx)), itemOf('blur', bulaniklikFx, newFx(bulaniklikFx))]);
  renderer.setRenderTarget(rtBlack);
  renderer.clear();
  renderer.setRenderTarget(null);
  for (let f = 0; f < 3; f++) fxB.render(renderer);
  const blackOut = await readAll(rtBlack);
  let blackMax = 0;
  for (let k = 0; k < blackOut.length; k++) if (k % 4 < 3) blackMax = Math.max(blackMax, Math.abs(blackOut[k]));
  fxB.dispose();
  [rtBlack, ...pair2].forEach((rt) => rt.dispose());
  return { maxDiffStockVsPooled: diff, outMax: maxA, statsStock: a.stats, statsPooled: b.stats, pairAliveAfterFxDispose: b.pairAlive, blackLayerMax: r3(blackMax) };
}

// ---------------------------------------------------------------- (c)
const stubAssets = () => {
  const mat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff });
  const sc = new THREE.Group();
  sc.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 0.5), mat));
  return { gltf: async () => ({ scene: sc }), release() {}, fail() {}, placeholder: () => new THREE.Group() };
};
async function testC() {
  const W = 320, H = 180, aspect = W / H;
  const out = {};
  const mkRT = () => rtOf(W, H, true);
  const prog = createProgram(config);
  prog.setSize(W, H);
  const layerRT = mkRT();
  const layerScene = new THREE.Scene();
  const defs = [['suru', suru], ['sivi', sivi], ['reaksiyonDifuzyon', reaksiyonDifuzyon], ['model', model]];
  for (const [id, mod] of defs) {
    errs = [];
    const entry = { phases: {} };
    const ctx = Object.freeze({
      renderer,
      space: Object.freeze({ outAspect: () => aspect }),
      opacity: uniform(1),
      face: null,
      assets: id === 'model' ? stubAssets() : undefined,
    });
    let inst;
    try {
      inst = await mod.create(ctx);
    } catch (e) {
      out[id] = { exception: String(e.message).slice(0, 200) };
      continue;
    }
    const params = defaultsOf(mod);
    if (id === 'model') params.src = 'stub';
    if (id === 'model') params.spin = 0; // statik: taşıma öncesi/sonrası piksel eşitliği sınanabilir
    inst.setParams(params);
    const group = new THREE.Group();
    for (const o of inst.objects ?? []) group.add(o);
    prog.scene.add(group);
    let t = 0;
    const stepFrame = () => { t += 1 / 60; inst.update?.({ dt: 1 / 60, now: t, outAspect: aspect }); };
    const renderTo = (scene, rt) => { renderer.setRenderTarget(rt); renderer.render(scene, prog.camera); renderer.setRenderTarget(null); };
    const stat = async (rt) => {
      const b = await readAll(rt);
      let sum = 0, nz = 0, mx = 0;
      for (let i = 0; i < b.length; i += 4) { const l = b[i] + b[i + 1] + b[i + 2]; sum += l; if (l > 0.003) nz++; mx = Math.max(mx, b[i], b[i + 1], b[i + 2]); }
      return { sum: r2(sum), nonzero: nz, max: r3(mx), buf: b };
    };
    for (let i = 0; i < 60; i++) { stepFrame(); renderTo(prog.scene, prog.target); }
    await sync();
    const base = await stat(prog.target);
    entry.phases.base = { sum: base.sum, nonzero: base.nonzero, max: base.max };
    // --- tabandan katman sahnesine taşı ---
    layerScene.add(group);
    const t0 = performance.now();
    stepFrame();
    renderTo(layerScene, layerRT);
    await sync();
    entry.firstFrameAfterMoveMs = r2(performance.now() - t0); // yeni RenderObject/boru hattı derlemesi dahil
    for (let i = 0; i < 59; i++) { stepFrame(); renderTo(layerScene, layerRT); }
    await sync();
    const inLayer = await stat(layerRT);
    entry.phases.layer = { sum: inLayer.sum, nonzero: inLayer.nonzero, max: inLayer.max };
    // sim ilerliyor mu (compute çalışıyor): iki kare arası piksel farkı
    stepFrame(); renderTo(layerScene, layerRT);
    await sync();
    const inLayer2 = await stat(layerRT);
    let changed = 0;
    for (let i = 0; i < inLayer.buf.length; i++) if (Math.abs(inLayer.buf[i] - inLayer2.buf[i]) > 1e-3) changed++;
    entry.layerFrameDiffPixels = changed;
    // --- geri taşı ---
    prog.scene.add(group);
    const t1 = performance.now();
    stepFrame(); renderTo(prog.scene, prog.target);
    await sync();
    entry.firstFrameAfterMoveBackMs = r2(performance.now() - t1);
    for (let i = 0; i < 29; i++) { stepFrame(); renderTo(prog.scene, prog.target); }
    await sync();
    const back = await stat(prog.target);
    entry.phases.back = { sum: back.sum, nonzero: back.nonzero, max: back.max };
    // katman sahnesi sonraki karelerde boş mu (nesne hem taban hem katmanda çizilmez)
    entry.layerSceneChildren = layerScene.children.length;
    entry.baseSceneChildren = prog.scene.children.length;
    if (id === 'model') {
      // statik model: aynı kareyi taban ve katmanda çiz, piksel eşit mi (ışık kapsaması sahneden bağımsız)
      renderTo(prog.scene, prog.target);
      const a = await readAll(prog.target);
      layerScene.add(group);
      renderTo(layerScene, layerRT);
      const b = await readAll(layerRT);
      let md = 0;
      for (let i = 0; i < a.length; i++) md = Math.max(md, Math.abs(a[i] - b[i]));
      entry.modelBaseVsLayerMaxDiff = r3(md);
      prog.scene.add(group);
    }
    entry.errs = [...new Set(errs)].slice(0, 5);
    inst.dispose?.();
    prog.scene.remove(group);
    layerScene.remove(group);
    out[id] = entry;
  }
  layerRT.dispose();
  prog.dispose();
  return out;
}

// ---------------------------------------------------------------- (d)
async function measure(W, H, scenario) {
  seen = new Set();
  errs = [];
  const prog = createProgram(config);
  prog.setSize(W, H);
  const aspect = W / H;
  const ops = [];
  const defs = [['suru', suru], ['sivi', sivi], ['rd', reaksiyonDifuzyon]];
  const pos = [[-0.9, 0], [0, 0], [0.9, 0]];
  for (let i = 0; i < defs.length; i++) {
    const [, mod] = defs[i];
    const ctx = Object.freeze({ renderer, space: Object.freeze({ outAspect: () => aspect }), opacity: uniform(1), face: null });
    const inst = await mod.create(ctx);
    inst.setParams({ ...defaultsOf(mod), x: pos[i][0], y: pos[i][1] });
    const group = new THREE.Group();
    for (const o of inst.objects ?? []) group.add(o);
    ops.push({ inst, group });
  }
  const nLayers = scenario.layers;
  const layers = [];
  const pair = nLayers ? [rtOf(W, H), rtOf(W, H)] : null;
  const ringMods = [bloomFx, bulaniklikFx];
  for (let i = 0; i < nLayers; i++) {
    const rt = rtOf(W, H, true);
    const scene = new THREE.Scene();
    const fx = createFxPool({ config, program: { target: rt, width: W, height: H }, pingpong: pair });
    fx.setChain(ringMods.map((m, k) => itemOf(`L${i}r${k}`, m, newFx(m))));
    layers.push({ rt, scene, fx, comp: compositeQuad(rt, 'add') });
    layers[i].scene.add(ops[i].group);
  }
  let wholeFx = null;
  if (scenario.whole) {
    wholeFx = createFxPool({ config, program: prog, pingpong: nLayers ? pair : null });
    const rings = [];
    for (let k = 0; k < scenario.whole; k++) { const m = ringMods[k % 2]; rings.push(itemOf(`W${k}`, m, newFx(m))); }
    wholeFx.setChain(rings);
  }
  for (let i = nLayers; i < ops.length; i++) prog.scene.add(ops[i].group);
  let t = 0;
  const frame = () => {
    t += 1 / 60;
    for (const o of ops) o.inst.update?.({ dt: 1 / 60, now: t, outAspect: aspect });
    for (const L of layers) L.fx.update({ dt: 1 / 60, now: t });
    renderer.setRenderTarget(prog.target);
    renderer.render(prog.scene, prog.camera);
    for (const L of layers) {
      renderer.setRenderTarget(L.rt);
      renderer.render(L.scene, prog.camera);
      L.fx.render(renderer);
      drawComposite(L.comp, prog.target);
    }
    if (wholeFx) { wholeFx.update({ dt: 1 / 60, now: t }); wholeFx.render(renderer); }
    renderer.setRenderTarget(null);
  };
  for (let i = 0; i < 20; i++) frame();
  await sync();
  const ms = [];
  for (let i = 0; i < 90; i++) {
    const t0 = performance.now();
    frame();
    await sync();
    ms.push(performance.now() - t0);
  }
  const mb = seenBytes() / 1048576;
  const rtCount = seen.size;
  const cpuMs = []; // yalnız komut kaydı (CPU)
  for (let i = 0; i < 30; i++) { const t0 = performance.now(); frame(); cpuMs.push(performance.now() - t0); await sync(); }
  const res = { W, H, name: scenario.name, medianMs: r2(median(ms)), p95Ms: r2(pct(ms, 0.95)), cpuRecordMs: r2(median(cpuMs)), rtCount, rtMB: Math.round(mb), errs: [...new Set(errs)].slice(0, 3) };
  for (const L of layers) { L.fx.dispose(); L.rt.dispose(); L.comp.mat.dispose(); }
  wholeFx?.dispose();
  pair?.forEach((rt) => rt.dispose());
  for (const o of ops) o.inst.dispose?.();
  prog.dispose();
  return res;
}

async function testD() {
  const scenarios = [
    { name: 'taban (3 nesne, fx yok)', layers: 0, whole: 0 },
    { name: 'tüm-çıktı 6 halka (bugünkü tavan)', layers: 0, whole: 6 },
    { name: '1 katman × 2 halka', layers: 1, whole: 0 },
    { name: '3 katman × 2 halka', layers: 3, whole: 0 },
    { name: '3 katman × 2 halka + tüm-çıktı 6', layers: 3, whole: 6 },
  ];
  const out = [];
  for (const [W, H] of [[1920, 1080], [3840, 2160]]) for (const s of scenarios) out.push(await measure(W, H, s));
  return out;
}

const result = { adapter: { vendor: adapter.vendor, architecture: adapter.architecture, description: adapter.description }, features: [...device.features].filter((f) => /float|filter/.test(f)) };
window.lab = {
  ready: (async () => {
    try {
      if (only.includes('a')) result.a = await testA();
      if (only.includes('b')) result.b = await testB();
      if (only.includes('c')) result.c = await testC();
      if (only.includes('d')) result.d = await testD();
    } catch (e) {
      result.fatal = `${e.message}\n${e.stack}`.slice(0, 800);
    }
    return result;
  })(),
};
document.getElementById('out').textContent = 'çalışıyor...';
window.lab.ready.then((r) => { document.getElementById('out').textContent = JSON.stringify(r, null, 1).slice(0, 4000); });
