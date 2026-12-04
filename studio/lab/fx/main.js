// lab/fx/main.js: T88, three 0.181.2 `three/addons/tsl/display/*` düğümlerinin doku girdili çıktı efekti (fx) olarak doğrulaması.
// Uygulamaya girmez (build girdisi değil). Her düğüm için: tek başına, 4'lü zincirde (ortada), siyah girdi → çıktı sınıfı,
// kare süresi, konsol hatası. Sonuç `window.lab.ready` (JSON). Sürücü: lab/fx/run.mjs.
import * as THREE from 'three/webgpu';
import { texture, texture3D, uv, uniform, vec2, vec3, vec4, float, length, step, convertToTexture } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { afterImage } from 'three/addons/tsl/display/AfterImageNode.js';
import { rgbShift } from 'three/addons/tsl/display/RGBShiftNode.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
import { film } from 'three/addons/tsl/display/FilmNode.js';
import { sobel } from 'three/addons/tsl/display/SobelOperatorNode.js';
import { dotScreen } from 'three/addons/tsl/display/DotScreenNode.js';
import { lut3D } from 'three/addons/tsl/display/Lut3DNode.js';
import { gaussianBlur } from 'three/addons/tsl/display/GaussianBlurNode.js';
import { anamorphic } from 'three/addons/tsl/display/AnamorphicNode.js';
import { lensflare } from 'three/addons/tsl/display/LensflareNode.js';
import { sepia } from 'three/addons/tsl/display/Sepia.js';
import { bleach } from 'three/addons/tsl/display/BleachBypass.js';
import { hashBlur } from 'three/addons/tsl/display/hashBlur.js';
import { boxBlur } from 'three/addons/tsl/display/boxBlur.js';

const W = 640;
const H = 360;
const FRAMES = 30; // süre ölçümü kare sayısı
const WARM = 6; // geri beslemeli düğümler ve ilk kare için ısınma
const EPS = 0.5 / 255; // 8-bit çıkışta 0'a yuvarlanan eşik
const NEAR = 6; // px: "silüet çevresi" (halo ayrımı)
const FAR = 120; // px: uzak kuyruk (blackFloor için)

// --- konsol hatası yakalama (vaka başına) ---
let errs = [];
for (const k of ['error', 'warn']) {
  const orig = console[k].bind(console);
  console[k] = (...a) => { errs.push(`${k}: ${a.map(String).join(' ')}`.slice(0, 220)); orig(...a); };
}
addEventListener('error', (e) => errs.push(`error: ${e.message}`.slice(0, 220)));
addEventListener('unhandledrejection', (e) => errs.push(`rejection: ${e.reason}`.slice(0, 220)));

const half = (h) => {
  const s = h & 0x8000 ? -1 : 1;
  const e = (h >> 10) & 0x1f;
  const f = h & 0x3ff;
  if (e === 0) return s * 2 ** -14 * (f / 1024);
  if (e === 31) return f ? NaN : s * Infinity;
  return s * 2 ** (e - 15) * (1 + f / 1024);
};
/** RGBA piksel dizisi → Float32Array (Uint16 yarım, Float32, Uint8 → /255). */
function toFloat(a) {
  if (a instanceof Float32Array) return a;
  const out = new Float32Array(a.length);
  if (a instanceof Uint16Array) for (let i = 0; i < a.length; i++) out[i] = half(a[i]);
  else for (let i = 0; i < a.length; i++) out[i] = a[i] / 255;
  return out;
}

// --- renderer ---
const canvas = document.getElementById('c');
const renderer = new THREE.WebGPURenderer({ canvas, antialias: false });
await renderer.init();
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);

const mkRT = (w, h, type = THREE.HalfFloatType) => new THREE.RenderTarget(w, h, { type, depthBuffer: false });
const srcRT = mkRT(W, H);
const outRT = mkRT(W, H);
const out8 = mkRT(W, H, THREE.UnsignedByteType);

const blit = (rt, node) => {
  const m = new THREE.NodeMaterial();
  m.depthTest = false;
  m.depthWrite = false;
  m.fragmentNode = node;
  const q = new THREE.QuadMesh(m);
  renderer.setRenderTarget(rt);
  q.render(renderer);
  renderer.setRenderTarget(null);
  m.dispose();
};
// Kaynak içerik: HDR disk (merkez, yarıçap 0.12·H) + parlak nokta; ya da tümüyle siyah.
const sceneNode = () => {
  const p = uv().sub(0.5).mul(vec2(W / H, 1));
  const disk = step(length(p), 0.12);
  const dot = step(length(uv().sub(vec2(0.2, 0.3)).mul(vec2(W / H, 1))), 0.02);
  return vec4(vec3(1.5, 1.0, 0.6).mul(disk).add(vec3(4, 4, 4).mul(dot)), 1);
};
const drawSource = (black) => blit(srcRT, black ? vec4(0, 0, 0, 1) : sceneNode());

// Kaynak desteği (girdi > 0) ve çevre maskeleri (CPU)
let support = null;
function dilate(mask, r) {
  const tmp = new Uint8Array(W * H);
  const res = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (let k = Math.max(0, x - r); k <= Math.min(W - 1, x + r) && !v; k++) v = mask[y * W + k];
    tmp[y * W + x] = v;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let v = 0;
    for (let k = Math.max(0, y - r); k <= Math.min(H - 1, y + r) && !v; k++) v = tmp[k * W + x];
    res[y * W + x] = v;
  }
  return res;
}
let nearMask = null;
let farMask = null;
async function prepareMasks() {
  drawSource(false);
  const f = toFloat(await renderer.readRenderTargetPixelsAsync(srcRT, 0, 0, W, H));
  support = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) support[i] = f[i * 4] > 0 || f[i * 4 + 1] > 0 || f[i * 4 + 2] > 0 ? 1 : 0;
  nearMask = dilate(support, NEAR);
  farMask = dilate(support, FAR);
}

async function stats(rt) {
  const f = toFloat(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, W, H));
  let max = 0;
  let maxNear = 0; // silüet çevresi (NEAR px) DIŞINDAKİ en büyük değer
  let maxFar = 0; // FAR px dışı
  let bad = 0; // NaN/Inf
  let neg = 0; // negatif (< -1e-4): 8-bit çıkışta 0'a kırpılır
  let sum = 0;
  let max8 = 0;
  for (let i = 0; i < W * H; i++) {
    for (let c = 0; c < 3; c++) {
      const v = f[i * 4 + c];
      if (!Number.isFinite(v)) { bad++; continue; }
      if (v < -1e-4) { neg++; continue; }
      max = Math.max(max, v);
      sum += v;
      max8 = Math.max(max8, Math.round(Math.min(v, 1) * 255));
      if (!nearMask[i]) maxNear = Math.max(maxNear, v);
      if (!farMask[i]) maxFar = Math.max(maxFar, v);
    }
  }
  // yön ölçümü: orta satırda / orta sütunda disk dışı enerji
  const cx = W / 2 | 0;
  const cy = H / 2 | 0;
  const R = 0.12 * H + 4;
  let sx = 0;
  let sy = 0;
  for (let x = 0; x < W; x++) if (Math.abs(x - cx) > R) sx += f[(cy * W + x) * 4];
  for (let y = 0; y < H; y++) if (Math.abs(y - cy) > R) sy += f[(y * W + cx) * 4];
  return { max, maxNear, maxFar, bad, neg, mean: sum / (W * H * 3), max8, spreadX: sx, spreadY: sy };
}

// --- düğüm tanımları ---
const lutTex = (lift, warm) => {
  const n = 16;
  const d = new Uint8Array(n * n * n * 4);
  for (let b = 0; b < n; b++) for (let g = 0; g < n; g++) for (let r = 0; r < n; r++) {
    const i = ((b * n + g) * n + r) * 4;
    const c = [r / (n - 1), g / (n - 1), b / (n - 1)];
    const v = c.map((x, k) => Math.min(1, lift + (1 - lift) * x * (warm ? [1.1, 1.0, 0.85][k] : 1)));
    d[i] = v[0] * 255; d[i + 1] = v[1] * 255; d[i + 2] = v[2] * 255; d[i + 3] = 255;
  }
  const t = new THREE.Data3DTexture(d, n, n, n);
  t.format = THREE.RGBAFormat;
  t.type = THREE.UnsignedByteType;
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.ClampToEdgeWrapping;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
};
const LUTS = { warm: lutTex(0, true), lifted: lutTex(0.04, false) };
const res = uniform(new THREE.Vector2(W, H));
const px = uniform(8);

// additive: düğüm yalnız ışık üretir (bloom/anamorphic/lensflare) → fx sarmalayıcı `girdi + düğüm.rgb`
const CASES = [
  { id: 'bloom', sig: 'bloom(node, strength=1, radius=0, threshold=0) → BloomNode', additive: true, make: (i) => bloom(i, 1, 0.5, 0.1) },
  { id: 'afterImage', sig: 'afterImage(node, damp=0.96) → AfterImageNode (geri besleme; boyut=drawingBuffer)', make: (i) => afterImage(i, uniform(0.9)) },
  { id: 'rgbShift', sig: 'rgbShift(node, amount=0.005, angle=0) → RGBShiftNode', make: (i) => rgbShift(i, 0.005, 0) },
  { id: 'chromaticAberration', sig: 'chromaticAberration(node, strength=1, center=null, scale=1.1); center AÇIKÇA verilmeli', make: (i) => chromaticAberration(i, 1.0, vec2(0.5, 0.5), 1.1) },
  { id: 'chromaticAberration-null', sig: 'chromaticAberration(node) varsayılan center=null (0.181.2 hatası: nodeObject(null) → build)', make: (i) => chromaticAberration(i, 1.0, null, 1.1) },
  { id: 'film', sig: 'film(inputNode, intensityNode=null, uvNode=null) (nodeProxy)', make: (i) => film(i, uniform(1)) },
  { id: 'sobel', sig: 'sobel(node) → SobelOperatorNode', make: (i) => sobel(i) },
  { id: 'dotScreen', sig: 'dotScreen(node, angle=1.57, scale=1) → DotScreenNode', make: (i) => dotScreen(i, 1.57, 1) },
  { id: 'lut3D', sig: 'lut3D(node, lutTextureNode, size, intensity) → Lut3DNode (Data3DTexture + texture3D)', make: (i) => lut3D(i, texture3D(LUTS.warm), 16, uniform(1)) },
  { id: 'lut3D-lifted', sig: 'lut3D, siyahı 0.04 kaldıran LUT (lifts sınıfı kontrolü)', make: (i) => lut3D(i, texture3D(LUTS.lifted), 16, uniform(1)) },
  { id: 'gaussianBlur', sig: 'gaussianBlur(node, directionNode, sigma, {premultipliedAlpha, resolutionScale})', make: (i) => gaussianBlur(i, uniform(new THREE.Vector2(4, 4)), 4) },
  { id: 'gaussianBlur-yon', sig: 'gaussianBlur, yönlü: directionNode=uniform(vec2(6,0))', dir: true, make: (i) => gaussianBlur(i, uniform(new THREE.Vector2(6, 0)), 4) },
  { id: 'anamorphic', sig: 'anamorphic(node, threshold=.9, scale=3, samples=32) → AnamorphicNode', additive: true, make: (i) => anamorphic(i, uniform(0.5), uniform(3), 16) },
  { id: 'lensflare', sig: 'lensflare(node, {ghostTint, threshold, ghostSamples, ghostSpacing, ghostAttenuationFactor, downSampleRatio})', additive: true, make: (i) => lensflare(i, {}) },
  { id: 'sepia', sig: 'sepia(color) Fn (piksel düzeyi, düğüm değil)', make: (i) => sepia(i) },
  { id: 'bleach', sig: 'bleach(color, opacity=1) Fn (piksel düzeyi)', make: (i) => bleach(i, 1) },
  { id: 'bleach-clamp', sig: 'bleach(vec4(girdi.rgb.clamp(0,1), a)) : HDR girdide negatif değeri önleme denemesi', make: (i) => bleach(vec4(i.rgb.clamp(0, 1), i.a), 1) },
  { id: 'hashBlur', sig: 'hashBlur(textureNode, bluramount=0.1, {repeats=45, premultipliedAlpha}) Fn', make: (i) => hashBlur(i, float(0.05), { repeats: float(16) }) },
  { id: 'boxBlur', sig: 'boxBlur(textureNode, {size=1, separation=1, premultipliedAlpha}) Fn', make: (i) => boxBlur(i, { size: 2, separation: 2 }) },
  {
    id: 'pixelation', sig: 'kendi TSL: uv nicemleme, convertToTexture(node).sample(floor(uv*res/px+.5)*px/res)',
    make: (i) => {
      const t = convertToTexture(i);
      const q = uv().mul(res).div(px).floor().add(0.5).mul(px).div(res);
      return t.sample(q);
    },
  },
];
const NEIGH = ['rgbShift', 'chromaticAberration', 'film', 'sepia', 'dotScreen'];
const byId = Object.fromEntries(CASES.map((c) => [c.id, c]));
const baseId = (id) => id.split('-')[0];

/** Vaka düğümünü girdi düğümüne uygular (additive ise girdi + ışık). */
function apply(c, input, owned) {
  const n = c.make(input);
  owned.push(n);
  return c.additive ? input.add(vec4(n.rgb, 0)) : n;
}
function buildChain(ids, owned) {
  let cur = texture(srcRT.texture);
  for (const id of ids) cur = apply(byId[id], cur, owned);
  return cur;
}
const disposeAll = (owned) => { for (const n of owned) { try { n.dispose?.(); } catch { /* yut */ } } };

async function runChain(ids, { black, rt = outRT, frames = FRAMES, time = true }) {
  errs = [];
  const owned = [];
  const r = { ids };
  const t0 = performance.now();
  try {
    drawSource(black);
    const node = buildChain(ids, owned);
    const m = new THREE.NodeMaterial();
    m.depthTest = false;
    m.depthWrite = false;
    m.fragmentNode = node;
    const q = new THREE.QuadMesh(m);
    const draw = () => { renderer.setRenderTarget(rt); q.render(renderer); renderer.setRenderTarget(null); };
    for (let k = 0; k < WARM; k++) draw();
    await renderer.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1);
    r.firstMs = +(performance.now() - t0).toFixed(1);
    if (time) {
      const t1 = performance.now();
      for (let k = 0; k < frames; k++) draw();
      await renderer.readRenderTargetPixelsAsync(rt, 0, 0, 1, 1);
      r.ms = +((performance.now() - t1) / frames).toFixed(2);
    }
    Object.assign(r, await stats(rt));
    m.dispose();
  } catch (e) {
    r.exception = String(e?.message ?? e).slice(0, 220);
  }
  disposeAll(owned);
  r.errs = [...new Set(errs)].slice(0, 4);
  return r;
}

const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' && !Number.isInteger(v) ? +v.toPrecision(4) : v]));

async function main() {
  await prepareMasks();
  const only = new URLSearchParams(location.search).get('only'); // ?only=e → yalnız (e) geri besleme probu
  const res = { w: W, h: H, eps: EPS, near: NEAR, far: FAR, cases: [] };
  if (!only) res.baseline = round(await runChain([], { black: false, time: false })); // kaynak aynen (kontrol)
  for (const c of only ? [] : CASES) {
    const row = { id: c.id, sig: c.sig };
    row.scene = round(await runChain([c.id], { black: false }));
    row.black = round(await runChain([c.id], { black: true, time: false }));
    const neigh = NEIGH.filter((n) => n !== baseId(c.id)).slice(0, 3);
    const ids4 = [neigh[0], c.id, neigh[1], neigh[2]];
    row.chain4 = ids4.join('>');
    row.chain4Scene = round(await runChain(ids4, { black: false }));
    row.chain4Black = round(await runChain(ids4, { black: true, time: false }));
    // sınıf (yalnız siyah girdi + disk çevresi): lifts = siyah girdi > 0; halo = çevre dışında ışık; zero
    const lift = row.black.max > EPS / 2;
    const halo = row.scene.maxNear > EPS / 2;
    row.class = lift ? 'lifts' : halo ? 'halo' : 'zero';
    if (c.dir) row.directional = row.scene.spreadX > 3 * row.scene.spreadY;
    res.cases.push(row);
  }
  // F8 zinciri (platform postfx emsali) ve uzun zincir (tüm düğümler art arda, tek fragment zinciri)
  const f8 = ['afterImage', 'bloom', 'anamorphic', 'film'];
  const all = CASES.map((c) => c.id).filter((i) => !['lut3D-lifted', 'gaussianBlur-yon', 'chromaticAberration-null', 'bleach-clamp'].includes(i));
  if (!only) res.f8 = { scene: round(await runChain(f8, { black: false })), black: round(await runChain(f8, { black: true, time: false })) };
  if (!only) res.f8_8bit = round(await runChain(f8, { black: true, rt: out8, time: false }));
  if (!only) res.all = { ids: all, scene: round(await runChain(all, { black: false })), black: round(await runChain(all, { black: true, time: false })) };
  if (!only) { // neg kaynağı: bleach'siz / dotScreen'siz uzun zincir
    const noB = all.filter((i) => i !== 'bleach');
    const noBD = noB.filter((i) => i !== 'dotScreen');
    res.allNoBleach = round(await runChain(noB, { black: false, time: false }));
    res.allNoBleachDot = round(await runChain(noBD, { black: false, time: false }));
  }
  if (!only) res.all_8bit = round(await runChain(all, { black: true, rt: out8, time: false }));

  // (e) afterImage geri besleme hedefi: boyut değişimi. Geri besleme RT'si renderer.getDrawingBufferSize'a göre boyutlanır.
  {
    errs = [];
    const e = {};
    const owned = [];
    try {
      drawSource(false);
      const node = afterImage(texture(srcRT.texture), uniform(0.96));
      owned.push(node);
      const m = new THREE.NodeMaterial();
      m.fragmentNode = node;
      m.depthTest = false;
      const q = new THREE.QuadMesh(m);
      const draw = (rt) => { renderer.setRenderTarget(rt); q.render(renderer); renderer.setRenderTarget(null); };
      for (let k = 0; k < 10; k++) draw(outRT);
      e.before = round(await stats(outRT));
      // geri besleme sönümü: siyaha geç, kare kare en büyük değer (beklenen 4·0.96^k)
      drawSource(true);
      e.decay = [];
      for (let k = 0; k < 4; k++) {
        draw(outRT);
        const ff = toFloat(await renderer.readRenderTargetPixelsAsync(outRT, 0, 0, W, H));
        let mm = 0;
        for (let i = 0; i < W * H * 4; i += 4) mm = Math.max(mm, ff[i], ff[i + 1], ff[i + 2]);
        e.decay.push(+mm.toFixed(3));
      }
      drawSource(false);
      for (let k = 0; k < 10; k++) draw(outRT);
      // siyah kaynağa geç ve boyutu değiştir (çıktı RT'si, kaynak RT'si, drawingBuffer): geçmiş sıfırlanıyor mu
      const W2 = 800;
      const H2 = 450;
      const big = mkRT(W2, H2);
      renderer.setSize(W2, H2, false);
      srcRT.setSize(W2, H2);
      drawSource(true);
      for (let k = 0; k < 1; k++) draw(big);
      const f = toFloat(await renderer.readRenderTargetPixelsAsync(big, 0, 0, W2, H2));
      let mx = 0;
      let bad = 0;
      for (let i = 0; i < W2 * H2 * 4; i += 4) for (let c = 0; c < 3; c++) { const v = f[i + c]; if (!Number.isFinite(v)) bad++; else mx = Math.max(mx, v); }
      e.afterResizeBlackMax = mx;
      e.afterResizeBad = bad;
      // boyut sabitken geçmiş ne kadar yaşar (kontrol): siyaha geçtikten sonra 1. kare
      renderer.setSize(W, H, false);
      srcRT.setSize(W, H);
      drawSource(false);
      for (let k = 0; k < 10; k++) draw(outRT);
      drawSource(true);
      draw(outRT);
      const f2 = toFloat(await renderer.readRenderTargetPixelsAsync(outRT, 0, 0, W, H));
      let m2 = 0;
      for (let i = 0; i < W * H * 4; i += 4) m2 = Math.max(m2, f2[i], f2[i + 1], f2[i + 2]);
      e.sameSizeAfterBlackMax = m2; // siyaha geçişte kalan iz (boyut değişmeden)
      // çıkış hedefi farklı boyutta, drawingBuffer sabit: geri besleme drawingBuffer'a bağlı mı
      const small = mkRT(W / 2, H / 2);
      draw(small);
      e.smallTargetOk = true;
      big.dispose(); small.dispose(); m.dispose();
    } catch (x) {
      e.exception = String(x?.message ?? x).slice(0, 220);
    }
    disposeAll(owned);
    // rAF hızlı probe: kare başına bir çizim (gerçek döngü gibi); sönüm ve boyut değişimi sonrası geçmiş
    try {
      const raf = () => new Promise((r) => requestAnimationFrame(r));
      const maxOf = async (rt, w, h) => { const ff = toFloat(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, w, h)); let mm = 0; for (let i = 0; i < w * h * 4; i += 4) mm = Math.max(mm, ff[i], ff[i + 1], ff[i + 2]); return +mm.toFixed(3); };
      drawSource(false);
      const n2 = afterImage(texture(srcRT.texture), uniform(0.9));
      const m2 = new THREE.NodeMaterial(); m2.fragmentNode = n2; m2.depthTest = false;
      const q2 = new THREE.QuadMesh(m2);
      const d2 = (rt) => { renderer.setRenderTarget(rt); q2.render(renderer); renderer.setRenderTarget(null); };
      for (let k = 0; k < 8; k++) { await raf(); d2(outRT); }
      drawSource(true);
      e.rafDecay = [];
      for (let k = 0; k < 6; k++) { await raf(); d2(outRT); e.rafDecay.push(await maxOf(outRT, W, H)); } // beklenen 4·0.9^k
      drawSource(false);
      for (let k = 0; k < 8; k++) { await raf(); d2(outRT); }
      // boyut değişimi: drawingBuffer + kaynak + çıkış 800x450; siyah kaynak
      const W2 = 800; const H2 = 450;
      const big = mkRT(W2, H2);
      renderer.setSize(W2, H2, false); srcRT.setSize(W2, H2);
      drawSource(true);
      e.rafResize = [];
      for (let k = 0; k < 4; k++) { await raf(); d2(big); e.rafResize.push(await maxOf(big, W2, H2)); }
      // yalnız çıkış hedefi küçük, drawingBuffer 800x450
      const small = mkRT(W / 2, H / 2);
      d2(small); e.smallMax = await maxOf(small, W / 2, H / 2);
      renderer.setSize(W, H, false); srcRT.setSize(W, H);
      big.dispose(); small.dispose(); m2.dispose(); n2.dispose();
    } catch (x) { e.rafException = String(x?.message ?? x).slice(0, 200); }
    e.errs = [...new Set(errs)].slice(0, 4);
    res.resize = round(e);
    renderer.setSize(W, H, false);
  }
  return res;
}

window.lab = { ready: main().catch((e) => ({ fatal: String(e?.stack ?? e).slice(0, 500) })) };
window.lab.ready.then((r) => { document.getElementById('out').textContent = JSON.stringify(r).slice(0, 400) + '...'; });
