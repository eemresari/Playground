// lab/surface/main.js: F20a1 Y1. ADR-0046 "Doğrulanacaklar" a-c ve e (d = SONUC-F20.md'de kod taraması).
// Uygulamaya girmez (build girdisi değil). Sonuç `window.lab.ready` (JSON). Sürücü: lab/surface/run.mjs. Not: lab/surface/SONUC-F20.md.
//   a) vertexNode klip konumu (w hilesi) ile perspektif-doğru uv  [yedek: tam ekran dörtgen + H⁻¹]
//   b) ShapeUtils.triangulateShape (≤16 nokta, içbükey)
//   c) kenar kalitesi: kabul / fragment mesafe alanı (SDF) / RT samples
//   e) 4 yüzey × 3 nesne kare süresi + bellek (1080p, 4K)
import * as THREE from 'three/webgpu';
import { Fn, texture, uniform, uniformArray, positionLocal, uv, vec2, vec3, vec4, float, int, Loop, If, min, max, abs, clamp, fwidth, dot, length, select, mix, time } from 'three/tsl';
import { solveHomography, invert } from '../../src/core/calib/homography.js';

const only = new URLSearchParams(location.search).get('only') ?? 'abce';

const errs = [];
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
const r4 = (v) => Math.round(v * 10000) / 10000;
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

let seen = new Set();
const origUpdate = renderer._textures.updateRenderTarget.bind(renderer._textures);
renderer._textures.updateRenderTarget = (rt, ...rest) => { seen.add(rt); return origUpdate(rt, ...rest); };
function rtBytes(rt) {
  const bpp = rt.texture.type === THREE.HalfFloatType ? 8 : rt.texture.type === THREE.FloatType ? 16 : 4;
  return rt.width * rt.height * (bpp + (rt.depthBuffer ? 4 : 0));
}
const seenBytes = () => [...seen].reduce((s, rt) => s + rtBytes(rt), 0);

const rtOf = (w, h, depth = false, samples = 0) => new THREE.RenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: depth, samples });
async function readAll(rt) {
  return toFloat(await renderer.readRenderTargetPixelsAsync(rt, 0, 0, rt.width, rt.height));
}

// ------------------------------------------------------------------ geometri (saf; Y2 surfaceMath.js'in taslağı)
const QUAD_UV = [[0, 0], [1, 0], [1, 1], [0, 1]]; // içerik uv'si: y aşağı, sol-üst başlar
const cornersToH = (corners) => solveHomography(QUAD_UV, corners);
const H3 = (H) => new THREE.Matrix3().set(...H); // satır-öncelikli; TSL mat3 uniform, H·v

function pointInPoly(pts, x, y) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
function distToPoly(pts, x, y) {
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
    const abx = bx - ax, aby = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / (abx * abx + aby * aby || 1)));
    d = Math.min(d, Math.hypot(x - ax - abx * t, y - ay - aby * t));
  }
  return d;
}
const polyArea = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length]; s += x0 * y1 - x1 * y0; } return s / 2; };
const applyHcpu = (H, x, y) => { const w = H[6] * x + H[7] * y + H[8]; return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w, w]; };

/** Çokgen (içerik uv) → üçgen listesi (ShapeUtils). */
function triangulate(pts) {
  const contour = pts.map(([x, y]) => new THREE.Vector2(x, y));
  const faces = THREE.ShapeUtils.triangulateShape(contour, []);
  return faces;
}

/** Üçgenlenmiş maske ağı: position = (u, v, 0) içerik uv'si. Maske yoksa 4 köşe. */
function meshGeometry(pts) {
  const g = new THREE.BufferGeometry();
  const verts = new Float32Array(pts.length * 3);
  pts.forEach(([x, y], i) => { verts[i * 3] = x; verts[i * 3 + 1] = y; });
  const faces = pts.length === 4 && pts === QUAD_UV ? [[0, 1, 2], [0, 2, 3]] : triangulate(pts);
  g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  g.setIndex(faces.flat());
  return g;
}
/** SDF yöntemi: maskenin sınır kutusu (+marj) iki üçgen; maske parça gölgelendiricide. */
function boundsGeometry(pts, margin) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const x0 = Math.min(...xs) - margin, x1 = Math.max(...xs) + margin, y0 = Math.min(...ys) - margin, y1 = Math.max(...ys) + margin;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

// ------------------------------------------------------------------ materyaller
const MAXP = 16;
/**
 * Bükme materyali. mode: 'uv' (hata ayıklama: R=u, G=v, B=1) | 'solid' (beyaz) | 'tex' (içerik hedefi).
 * wTrick: true → klip (X·w, Y·w, 0, w); false → w=1 (köşe başına afin; yanlış, karşılaştırma için).
 * sdf: true → maske ve kenar yumuşatma parça gölgelendiricide (uP köşe listesi, uN sayı).
 */
function warpMaterial({ H, mode = 'tex', contentRT = null, wTrick = true, sdf = false, pts = null, blend = 'none', opacity = null }) {
  const m = new THREE.NodeMaterial();
  const uH = uniform(H3(H));
  const p = positionLocal;
  const h = uH.mul(vec3(p.x, p.y, 1));
  m.vertexNode = wTrick
    ? vec4(h.x.mul(2).sub(h.z), h.z.sub(h.y.mul(2)), 0, h.z)
    : vec4(h.x.div(h.z).mul(2).sub(1), float(1).sub(h.y.div(h.z).mul(2)), 0, 1);
  const cuv = positionLocal.xy; // varying: perspektif-doğru
  let color;
  if (mode === 'uv') color = vec4(cuv.x, cuv.y, 1, 1);
  else if (mode === 'solid') color = vec4(1, 1, 1, 1);
  else color = vec4(texture(contentRT.texture, vec2(cuv.x, float(1).sub(cuv.y))).rgb, 1);
  let uP = null, uN = null;
  if (sdf) {
    uP = uniformArray(Array.from({ length: MAXP }, () => new THREE.Vector4()), 'vec4');
    uN = uniform(0, 'int');
    const base = color;
    color = Fn(() => {
      const dmin = float(1e9).toVar();
      const cross = float(0).toVar();
      Loop({ start: int(0), end: uN, type: 'int' }, ({ i }) => {
        const a = uP.element(i).xy;
        const j = i.add(1).mod(uN);
        const b = uP.element(j).xy;
        const ab = b.sub(a);
        const t = clamp(dot(cuv.sub(a), ab).div(max(dot(ab, ab), 1e-12)), 0, 1);
        dmin.assign(min(dmin, length(cuv.sub(a).sub(ab.mul(t)))));
        const s1 = select(a.y.greaterThan(cuv.y), float(1), float(0));
        const s2 = select(b.y.greaterThan(cuv.y), float(1), float(0));
        const xc = ab.x.mul(cuv.y.sub(a.y)).div(select(abs(ab.y).greaterThan(1e-12), ab.y, float(1e-12))).add(a.x);
        If(abs(s1.sub(s2)).greaterThan(0.5).and(cuv.x.lessThan(xc)), () => { cross.assign(float(1).sub(cross)); });
      });
      const signed = select(cross.greaterThan(0.5), dmin, dmin.negate()).toVar();
      const cov = clamp(signed.div(max(fwidth(signed), 1e-7)).add(0.5), 0, 1);
      return vec4(base.rgb.mul(cov), cov);
    })();
  }
  if (opacity) color = vec4(color.rgb.mul(opacity), color.a);
  m.fragmentNode = color;
  m.depthTest = false;
  m.depthWrite = false;
  m.side = THREE.DoubleSide; // y çevirmesi sarımı tersler (FrontSide çizimi eler); maske sarımı da serbest kalır
  if (blend === 'screen') {
    m.transparent = true;
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcColorFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
  }
  const setPoly = (poly) => {
    uN.value = poly.length;
    for (let i = 0; i < MAXP; i++) { const q = poly[i] ?? poly[0]; uP.array[i].set(q[0], q[1], 0, 0); }
  };
  return { material: m, uH, setH: (HH) => uH.value.set(...HH), setPoly };
}

/** Yedek yöntem B: tam ekran dörtgen, parça başına H⁻¹ ile içerik uv'si (kenar yumuşatma yok). */
function invMaterial({ H, mode = 'tex', contentRT = null, blend = 'none' }) {
  const m = new THREE.NodeMaterial();
  const uHi = uniform(H3(invert(H)));
  const ou = vec3(uv().x, float(1).sub(uv().y), 1); // çıktı uv'si, y aşağı
  const q = uHi.mul(ou);
  const c = q.xy.div(q.z);
  const inside = c.x.greaterThan(0).and(c.x.lessThan(1)).and(c.y.greaterThan(0)).and(c.y.lessThan(1)).and(q.z.greaterThan(0));
  let col;
  if (mode === 'uv') col = vec4(c.x, c.y, 1, 1);
  else col = vec4(texture(contentRT.texture, vec2(c.x, float(1).sub(c.y))).rgb, 1);
  m.fragmentNode = select(inside, col, vec4(0, 0, 0, 0));
  m.depthTest = false;
  m.depthWrite = false;
  if (blend === 'screen') {
    m.transparent = true;
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = THREE.OneFactor;
    m.blendDst = THREE.OneMinusSrcColorFactor;
    m.blendSrcAlpha = THREE.ZeroFactor;
    m.blendDstAlpha = THREE.OneFactor;
  }
  return { material: m, uHi, setH: (HH) => uHi.value.set(...invert(HH)) };
}

const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 10);
cam.position.z = 1;
function drawMesh(mesh, rt, clear = true) {
  const scene = new THREE.Scene();
  scene.add(mesh);
  mesh.frustumCulled = false;
  const prev = renderer.autoClear;
  renderer.autoClear = clear;
  try {
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
  } finally {
    renderer.autoClear = prev;
    renderer.setRenderTarget(null);
  }
}
function drawQuad(material, rt) {
  const q = new THREE.QuadMesh(material);
  renderer.setRenderTarget(rt);
  q.render(renderer);
  renderer.setRenderTarget(null);
}

// ------------------------------------------------------------------ (b) ShapeUtils
function testB() {
  const out = { exported: typeof THREE.ShapeUtils?.triangulateShape === 'function' };
  const star = (n, r0, r1) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2, r = i % 2 ? r0 : r1; return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]; });
  const comb = (teeth) => { // 16 noktalı tarak (içbükey)
    const p = [[0, 1]];
    for (let i = 0; i < teeth; i++) { const x = i / teeth; p.push([x + 0.5 / teeth, 0.45], [x + 1 / teeth, 1]); }
    p.unshift([0, 0]);
    return [[0, 0], [1, 0], ...p.slice(1).reverse()];
  };
  const cases = {
    'L-şekli (6)': [[0, 0], [1, 0], [1, 0.4], [0.4, 0.4], [0.4, 1], [0, 1]],
    'yıldız (10)': star(10, 0.2, 0.5),
    'yıldız (16)': star(16, 0.25, 0.5),
    'tarak (16)': comb(7).slice(0, 16),
    'kare (4)': [[0, 0], [1, 0], [1, 1], [0, 1]],
    'üçgen (3)': [[0, 0], [1, 0], [0.5, 1]],
    'ters sarım L (6)': [[0, 0], [1, 0], [1, 0.4], [0.4, 0.4], [0.4, 1], [0, 1]].reverse(),
    'kendini kesen (kelebek 4)': [[0, 0], [1, 1], [1, 0], [0, 1]],
    'tekrar eden nokta (5)': [[0, 0], [1, 0], [1, 0], [1, 1], [0, 1]],
    'doğrusal nokta (5)': [[0, 0], [0.5, 0], [1, 0], [1, 1], [0, 1]],
  };
  out.cases = {};
  for (const [name, pts] of Object.entries(cases)) {
    const e = {};
    try {
      const faces = triangulate(pts);
      let sum = 0, badIdx = 0;
      for (const f of faces) {
        if (f.some((i) => !(i >= 0 && i < pts.length))) { badIdx++; continue; }
        sum += Math.abs(polyArea(f.map((i) => pts[i])));
      }
      e.n = pts.length;
      e.tris = faces.length;
      e.expectedTris = pts.length - 2;
      e.areaPoly = r4(Math.abs(polyArea(pts)));
      e.areaTris = r4(sum);
      e.badIdx = badIdx;
      e.ok = badIdx === 0 && Math.abs(sum - Math.abs(polyArea(pts))) < 1e-4;
      // indeks tabanı: çıkan indeksler girdi dizisine göre mi (removeDupEndPts etkisi)
      e.maxIndex = faces.length ? Math.max(...faces.flat()) : -1;
    } catch (ex) { e.exception = String(ex.message ?? ex).slice(0, 80); }
    out.cases[name] = e;
  }
  // sarım: ters sarımda çıkan üçgen indeksleri yine asıl dizi indeksleri mi? (sarım değişince ShapeUtils'in kendisi ters çevirir mi)
  const rev = cases['ters sarım L (6)'];
  const f = triangulate(rev.slice());
  out.reverseWindingIndicesOriginal = f.every((t) => t.every((i) => i >= 0 && i < rev.length));
  return out;
}

// ------------------------------------------------------------------ (a) doğruluk
function readXY(buf, W, x, y, flip, H) {
  const yy = flip ? H - 1 - y : y;
  const i = (yy * W + x) * 4;
  return [buf[i], buf[i + 1], buf[i + 2], buf[i + 3]];
}
/** Çıktı ızgarasında (çıktı uv y aşağı) beklenen içerik uv'si ve iç/dış. */
function refUV(Hinv, W, H, x, y) {
  const [u, v, w] = applyHcpu(Hinv, (x + 0.5) / W, (y + 0.5) / H);
  return { u, v, w };
}
async function compareWarp(name, buf, W, H, Hmat, poly, edgeSkip) {
  const Hinv = invert(Hmat);
  const res = {};
  for (const flip of [false, true]) {
    let maxErr = 0, sumErr = 0, n = 0, clsBad = 0, nCls = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = refUV(Hinv, W, H, x, y);
      const inside = r.w > 0 && pointInPoly(poly, r.u, r.v);
      const d = distToPoly(poly, r.u, r.v);
      if (d < edgeSkip) continue; // kenara yakın pikseller sınıflandırmadan hariç
      const px = readXY(buf, W, x, y, flip, H);
      const got = px[2] > 0.5;
      nCls++;
      if (got !== inside) clsBad++;
      if (inside && got) {
        const e = Math.max(Math.abs(px[0] - r.u), Math.abs(px[1] - r.v));
        maxErr = Math.max(maxErr, e); sumErr += e; n++;
      }
    }
    res[flip ? 'flipY' : 'normal'] = { maxErr: r4(maxErr), meanErr: r4(n ? sumErr / n : 0), classified: nCls, classBad: clsBad, inside: n };
  }
  const best = res.normal.maxErr + res.normal.classBad <= res.flipY.maxErr + res.flipY.classBad ? 'normal' : 'flipY';
  return { name, best, ...res[best], other: res[best === 'normal' ? 'flipY' : 'normal'] };
}

async function testA() {
  const W = 480, Hh = 270;
  const out = {};
  const shapes = {
    'yamuk (güçlü perspektif)': [[0.4, 0.1], [0.6, 0.1], [0.95, 0.95], [0.05, 0.95]],
    'eğik dörtgen': [[0.2, 0.2], [0.8, 0.3], [0.7, 0.85], [0.15, 0.7]],
    'hafif': [[0.1, 0.1], [0.9, 0.12], [0.88, 0.9], [0.12, 0.88]],
  };
  const rt = rtOf(W, Hh);
  for (const [sname, corners] of Object.entries(shapes)) {
    const Hmat = cornersToH(corners);
    const poly = QUAD_UV;
    const entry = {};
    // A1: w hilesi, 2 üçgen
    {
      const m = warpMaterial({ H: Hmat, mode: 'uv', wTrick: true });
      drawMesh(new THREE.Mesh(meshGeometry(QUAD_UV), m.material), rt);
      await sync();
      entry.vertexW = await compareWarp('vertexW', await readAll(rt), W, Hh, Hmat, poly, 0.01);
    }
    // negatif: w=1 (köşe başına afin)
    {
      const m = warpMaterial({ H: Hmat, mode: 'uv', wTrick: false });
      drawMesh(new THREE.Mesh(meshGeometry(QUAD_UV), m.material), rt);
      await sync();
      entry.noW = await compareWarp('noW', await readAll(rt), W, Hh, Hmat, poly, 0.01);
    }
    // B: tam ekran dörtgen + H⁻¹
    {
      const m = invMaterial({ H: Hmat, mode: 'uv' });
      drawQuad(m.material, rt);
      await sync();
      entry.fullscreenInv = await compareWarp('fullscreenInv', await readAll(rt), W, Hh, Hmat, poly, 0.01);
    }
    out[sname] = entry;
  }
  // içbükey maske (L): A1 üçgenli ağ ve SDF; iç/dış sınıflandırma + uv doğruluğu
  {
    const Hmat = cornersToH(shapes['eğik dörtgen']);
    const L = [[0, 0], [1, 0], [1, 0.45], [0.45, 0.45], [0.45, 1], [0, 1]];
    const star = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.2 : 0.5; return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]; });
    out.mask = {};
    for (const [mname, poly] of [['L (6)', L], ['yıldız (10)', star]]) {
      const e = {};
      {
        const m = warpMaterial({ H: Hmat, mode: 'uv', wTrick: true });
        drawMesh(new THREE.Mesh(meshGeometry(poly), m.material), rt);
        await sync();
        e.triangulated = await compareWarp('triangulated', await readAll(rt), W, Hh, Hmat, poly, 0.02);
      }
      {
        const m = warpMaterial({ H: Hmat, mode: 'uv', wTrick: true, sdf: true });
        m.setPoly(poly);
        drawMesh(new THREE.Mesh(boundsGeometry(poly, 0.03), m.material), rt);
        await sync();
        // SDF çıktısı rgb × kapsama: B kanalı kapsamayla çarpılmış, eşik 0.5 yine geçerli (iç 1, dış 0)
        e.sdf = await compareWarp('sdf', await readAll(rt), W, Hh, Hmat, poly, 0.02);
      }
      out.mask[mname] = e;
    }
  }
  rt.dispose();
  out.errs = [...new Set(errs)].slice(0, 5);
  return out;
}

// ------------------------------------------------------------------ (c) kenar kalitesi
/** Çıktı pikseli kapsama referansı: 8×8 alt örnek, H⁻¹ ile içerik uv'sinde çokgen içi. */
function refCoverage(Hinv, poly, W, H, x, y) {
  let c = 0;
  const S = 8;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const [u, v, w] = applyHcpu(Hinv, (x + (i + 0.5) / S) / W, (y + (j + 0.5) / S) / H);
    if (w > 0 && pointInPoly(poly, u, v)) c++;
  }
  return c / (S * S);
}
async function edgeMetrics(buf, W, H, Hmat, poly, flip) {
  const Hinv = invert(Hmat);
  let n = 0, sum = 0, max = 0, frac = 0, levels = new Set();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ref = refCoverage(Hinv, poly, W, H, x, y);
    if (ref === 0 || ref === 1) {
      // kenar dışı hızlı geçiş: yalnız piksel okuması yanlışsa yakalansın (iç = 1, dış = 0)
      continue;
    }
    const got = readXY(buf, W, x, y, flip, H)[0];
    const e = Math.abs(got - ref);
    n++; sum += e; max = Math.max(max, e);
    levels.add(Math.round(got * 16));
  }
  void frac;
  return { edgePixels: n, meanAbsErr: r4(n ? sum / n : 0), maxAbsErr: r4(max), distinctLevels: levels.size };
}
async function testC() {
  const W = 640, Hh = 360;
  const out = {};
  const corners = [[0.2, 0.2], [0.8, 0.3], [0.7, 0.85], [0.15, 0.7]];
  const Hmat = cornersToH(corners);
  const star = Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * Math.PI * 2, r = i % 2 ? 0.25 : 0.5; return [0.5 + Math.cos(a) * r, 0.5 + Math.sin(a) * r]; });
  const L = [[0, 0], [1, 0], [1, 0.45], [0.45, 0.45], [0.45, 1], [0, 1]];
  // yön: ilk geçişte belirle (kapsama yönü üst-alt)
  const probe = rtOf(W, Hh);
  {
    const m = warpMaterial({ H: Hmat, mode: 'solid', wTrick: true });
    drawMesh(new THREE.Mesh(meshGeometry(QUAD_UV), m.material), probe);
    await sync();
  }
  const pbuf = await readAll(probe);
  const refAt = (x, y) => refCoverage(invert(Hmat), QUAD_UV, W, Hh, x, y);
  let dn = 0, df = 0;
  for (let y = 0; y < Hh; y += 7) for (let x = 0; x < W; x += 7) { dn += Math.abs(readXY(pbuf, W, x, y, false, Hh)[0] - refAt(x, y)); df += Math.abs(readXY(pbuf, W, x, y, true, Hh)[0] - refAt(x, y)); }
  const flip = df < dn;
  out.readbackFlipY = flip;
  probe.dispose();
  for (const [pname, poly, useBounds] of [['dörtgen', QUAD_UV, false], ['yıldız(10)', star, true], ['L(6)', L, true]]) {
    out[pname] = {};
    const variants = [
      ['kabul (kenar yumuşatma yok, samples 0)', 0, false],
      ['RT samples 4 (MSAA)', 4, false],
      ['parça SDF (samples 0)', 0, true],
    ];
    for (const [vname, samples, sdf] of variants) {
      const rt = rtOf(W, Hh, false, samples);
      try {
        const m = warpMaterial({ H: Hmat, mode: 'solid', wTrick: true, sdf });
        let geom;
        if (sdf) { m.setPoly(poly); geom = boundsGeometry(poly, 0.03); } else geom = meshGeometry(poly);
        drawMesh(new THREE.Mesh(geom, m.material), rt);
        await sync();
        out[pname][vname] = await edgeMetrics(await readAll(rt), W, Hh, Hmat, poly, flip);
      } catch (ex) { out[pname][vname] = { exception: String(ex.message ?? ex).slice(0, 120) }; }
      rt.dispose();
    }
    void useBounds;
  }
  out.errs = [...new Set(errs)].slice(0, 5);
  return out;
}

// ------------------------------------------------------------------ (e) kare süresi + bellek
function contentScene(i) {
  const scene = new THREE.Scene();
  const mk = (geo, col, x, y, ph) => {
    const mat = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    mat.colorNode = vec3(col[0], col[1], col[2]).mul(float(0.6).add(time.mul(1 + ph).sin().mul(0.4)));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, 0);
    mesh.frustumCulled = false;
    scene.add(mesh);
    return mesh;
  };
  mk(new THREE.RingGeometry(0.3, 0.45, 48), [0.9, 0.3, 0.2], -0.6, 0, i);
  mk(new THREE.PlaneGeometry(0.6, 0.6), [0.2, 0.7, 0.9], 0.2, 0.1, i + 1);
  mk(new THREE.CircleGeometry(0.3, 32), [0.9, 0.9, 0.2], 0.9, -0.2, i + 2);
  return scene;
}
const SURF_CORNERS = [
  [[0.04, 0.06], [0.48, 0.1], [0.46, 0.46], [0.06, 0.48]],
  [[0.54, 0.08], [0.96, 0.05], [0.94, 0.45], [0.52, 0.47]],
  [[0.06, 0.54], [0.47, 0.52], [0.45, 0.94], [0.04, 0.95]],
  [[0.53, 0.53], [0.95, 0.55], [0.97, 0.93], [0.5, 0.96]],
];
const SURF_MASK = [[0.05, 0.05], [0.5, 0], [0.95, 0.05], [1, 0.5], [0.95, 0.95], [0.5, 1], [0.05, 0.95], [0, 0.5]]; // 8 nokta

async function measure(W, H, sc) {
  seen = new Set();
  const aspect = 16 / 9;
  const prog = rtOf(W, H, true);
  const baseScene = contentScene(9);
  const N = sc.count ?? 0;
  const cH = Math.min(H, sc.maxContentHeight ?? H);
  const cW = Math.round(cH * aspect);
  const surfs = [];
  const comp = new THREE.Scene();
  for (let i = 0; i < N; i++) {
    const rt = rtOf(cW, cH, true);
    const Hmat = cornersToH(SURF_CORNERS[i % 4]);
    const scene = contentScene(i);
    let mesh, m;
    if (sc.method === 'fullscreen') {
      m = invMaterial({ H: Hmat, mode: 'tex', contentRT: rt, blend: 'screen' });
      mesh = new THREE.QuadMesh(m.material);
    } else if (sc.method === 'sdf') {
      m = warpMaterial({ H: Hmat, mode: 'tex', contentRT: rt, wTrick: true, sdf: true, blend: 'screen', pts: SURF_MASK });
      m.setPoly(SURF_MASK);
      mesh = new THREE.Mesh(boundsGeometry(SURF_MASK, 0.03), m.material);
    } else {
      m = warpMaterial({ H: Hmat, mode: 'tex', contentRT: rt, wTrick: true, blend: 'screen' });
      mesh = new THREE.Mesh(meshGeometry(sc.mask ? SURF_MASK : QUAD_UV), m.material);
    }
    if (sc.method !== 'fullscreen') { mesh.frustumCulled = false; comp.add(mesh); }
    surfs.push({ rt, scene, mesh, m });
  }
  const frame = () => {
    renderer.setRenderTarget(prog);
    renderer.render(baseScene, cam);
    for (const s of surfs) {
      renderer.setRenderTarget(s.rt);
      renderer.render(s.scene, cam);
    }
    const prev = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.setRenderTarget(prog);
      if (sc.method === 'fullscreen') for (const s of surfs) s.mesh.render(renderer);
      else if (surfs.length) renderer.render(comp, cam);
    } finally {
      renderer.autoClear = prev;
      renderer.setRenderTarget(null);
    }
  };
  for (let i = 0; i < 20; i++) frame();
  await sync();
  const ms = [];
  for (let i = 0; i < 90; i++) { const t0 = performance.now(); frame(); await sync(); ms.push(performance.now() - t0); }
  const cpu = [];
  for (let i = 0; i < 30; i++) { const t0 = performance.now(); frame(); cpu.push(performance.now() - t0); await sync(); }
  const res = { W, H, name: sc.name, contentPx: N ? `${cW}x${cH}` : '-', medianMs: r2(median(ms)), p95Ms: r2(pct(ms, 0.95)), cpuRecordMs: r2(median(cpu)), rtMB: Math.round(seenBytes() / 1048576), errs: [...new Set(errs)].slice(0, 2) };
  if (N && sc.verify) { // bileşim gerçekten piksel yazıyor mu
    const b = await readAll(prog);
    let nz = 0;
    for (let i = 0; i < b.length; i += 4) if (b[i] + b[i + 1] + b[i + 2] > 0.01) nz++;
    res.nonzeroFrac = r3(nz / (W * H));
  }
  for (const s of surfs) { s.rt.dispose(); s.m.material.dispose(); }
  prog.dispose();
  return res;
}
async function testE() {
  const scenarios = [
    { name: 'taban (3 nesne, yüzey yok)' },
    { name: '4 yüzey, 4 köşe ağı (w hilesi)', count: 4, method: 'mesh', verify: true },
    { name: '4 yüzey, 8 nokta maske üçgenli', count: 4, method: 'mesh', mask: true },
    { name: '4 yüzey, 8 nokta maske SDF', count: 4, method: 'sdf' },
    { name: '4 yüzey, tam ekran H⁻¹ (yedek)', count: 4, method: 'fullscreen' },
    { name: '8 yüzey, 4 köşe ağı', count: 8, method: 'mesh' },
  ];
  const out = [];
  for (const [W, H] of [[1920, 1080], [3840, 2160]]) {
    for (const s of scenarios) out.push(await measure(W, H, s));
  }
  // 4K'da içerik yüksekliği sınırı
  out.push(await measure(3840, 2160, { name: '4 yüzey, köşe ağı, içerik ≤1080', count: 4, method: 'mesh', maxContentHeight: 1080 }));
  out.push(await measure(3840, 2160, { name: '4 yüzey, SDF, içerik ≤1080', count: 4, method: 'sdf', maxContentHeight: 1080 }));
  return out;
}

const result = { adapter: { vendor: adapter.vendor, architecture: adapter.architecture, description: adapter.description } };
window.lab = {
  ready: (async () => {
    try {
      if (only.includes('b')) result.b = testB();
      if (only.includes('a')) result.a = await testA();
      if (only.includes('c')) result.c = await testC();
      if (only.includes('e')) result.e = await testE();
    } catch (e) {
      result.fatal = `${e.message}\n${e.stack}`.slice(0, 800);
    }
    result.errs = [...new Set(errs)].slice(0, 8);
    return result;
  })(),
};
document.getElementById('out').textContent = 'çalışıyor...';
window.lab.ready.then((r) => { document.getElementById('out').textContent = JSON.stringify(r, null, 1).slice(0, 4000); });
