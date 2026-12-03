// bodyView.js: düğüm başına gövde görünümü (F9b-4 T78, ADR-0027 seçenek A). Her beden efekti düğümü kendi `ctx.body`'sini alır:
// kendi homografi uniform'ları (H0..H2, proj → maske), `camAspect`, `maskTex/distTex/distOutTex` düğümleri, `inside` ve `gain`.
// Görünüm bir KAYNAĞA bağlanır (`bind(source)`); bağlama yalnız doku `.value` + uniform ataması yapar (`sync()`), shader yeniden
// derlenmez, efekt yeniden kurulmaz. Şimdilik tek kaynak türü: kamera (body.js); görsel kaynağı T79'da aynı arayüzle gelir.
//
// Kaynak arayüzü (`source`), hepsi işlev (kaynak değişse de güncel kalır):
//   kind: 'camera' | 'image'
//   mask(): { width, height, cpu, version, bbox, hasMask }     dist(): { width, height, dist, scale, sample, outward }
//   H(): 9'lu (proj → maske), Hinv(): 9'lu (maske → proj)      aspect(): maske uzayı en-boyu
//   faceEllipse(): {cx,cy,rx,ry} | null                         textures(): { mask, dist, distOut } (THREE.Texture, R8)
// Operatöre yazma yolu yoktur: ctx donmuştur; gain/yüz kısması/güvenlik uniform'una erişim verilmez (ADR-0006).
//
// Saf eşlemeler (applyHomography, maskToWorldPoint, ellipseContains, snapToEdgeOnMask) buradadır; body.js yeniden dışa aktarır.

import { texture, uv, vec2, vec3, float, uniform, dot, step, smoothstep, time } from 'three/tsl';
import * as THREE from 'three/webgpu';

const DIR_EPS = 1e-3; // yön dönüşümü için sonlu fark adımı (maske uzayı; legacy ile aynı)

// --- Saf mantık ------------------------------------------------------------------------------------

/** H·(x, y, 1) → out {x, y, w}. w ≤ 0 ise nokta "arkada" (geçersiz). (legacy calib/homography.js applyH ile aynı) */
export function applyHomography(H, x, y, out = { x: 0, y: 0, w: 1 }) {
  const w = H[6] * x + H[7] * y + H[8];
  out.w = w;
  out.x = (H[0] * x + H[1] * y + H[2]) / w;
  out.y = (H[3] * x + H[4] * y + H[5]) / w;
  return out;
}

/**
 * Maske uzayı (u sağa, v aşağı) → projektör dünyası (H⁻¹ ile; dikey [-1, 1] y yukarı, yatay [-outAspect, outAspect]).
 * @returns {boolean} nokta projektörün önünde mi (w > 0)
 */
export function maskToWorldPoint(Hinv, outAspect, u, v, out, scratch = { x: 0, y: 0, w: 1 }) {
  applyHomography(Hinv, u, v, scratch);
  if (!(scratch.w > 0)) return false;
  out.x = (2 * scratch.x - 1) * outAspect;
  out.y = 1 - 2 * scratch.y;
  return true;
}

/** (u, v) maske uv'si kamera uzayı elipsinin (1 + margin) katı içinde mi? rx en-boy düzeltilmiş (kare yüksekliği birimi). */
export function ellipseContains(e, u, v, aspect, margin = 0) {
  if (!e || !(e.rx > 0) || !(e.ry > 0)) return false;
  const dx = ((u - e.cx) * aspect) / e.rx;
  const dy = (v - e.cy) / e.ry;
  const k = 1 + margin;
  return dx * dx + dy * dy < k * k;
}

/**
 * Noktayı dışa normal boyunca tam çözünürlüklü maskede yürüterek silüet sınırına taşır (+ outsetPx kadar dışarı).
 * n: en-boy düzeltilmiş birim normal (dist.outward). Sınır bulunamazsa false. (legacy snapToEdge ile aynı)
 */
export function snapToEdgeOnMask(mask, thr, u, v, n, aspect, outsetPx, maxPx, out) {
  const mw = mask.width;
  const mh = mask.height;
  const cpu = mask.cpu;
  const du = n.x / (mh * aspect);
  const dv = n.y / mh; // 1 maske pikseli
  for (let k = 0; k <= maxPx; k++) {
    const x = Math.floor((u + du * k) * mw);
    const y = Math.floor((v + dv * k) * mh);
    if (x < 0 || y < 0 || x >= mw || y >= mh) return false; // kadraj kenarı: gerçek sınır değil
    if (cpu[y * mw + x] <= thr) {
      const t = Math.max(0, k - 0.5 + outsetPx); // k: ilk dış piksel → sınır ≈ k - 0.5
      out.u = u + du * t;
      out.v = v + dv * t;
      return true;
    }
  }
  return false;
}

// --- Operatöre salt okunur görünümler: ham Mask/DistanceField örneği (update, setFrozen, fillTestMask, emaAlpha ...)
// verilmez; yalnız okuma alanları ve örnekleme işlevleri. Getter'lar kaynak değişse/yeniden boyutlansa da güncel kalır.
// (Float32Array/Uint8Array içerikleri JS'te dondurulamaz: dizileri yazmamak sözleşmedir, ADR-0021 §3.)

/** @param {() => object} get güncel maske deposu */
export function makeStoreView(get) {
  const bboxView = Object.freeze({
    get empty() {
      return get().bbox.empty;
    },
    get x0() {
      return get().bbox.x0;
    },
    get y0() {
      return get().bbox.y0;
    },
    get x1() {
      return get().bbox.x1;
    },
    get y1() {
      return get().bbox.y1;
    },
  });
  return Object.freeze({
    get width() {
      return get().width;
    },
    get height() {
      return get().height;
    },
    get cpu() {
      return get().cpu;
    },
    get version() {
      return get().version;
    },
    get hasMask() {
      return get().hasMask;
    },
    bbox: bboxView,
  });
}

/** @param {() => object} get güncel kenar alanı */
export function makeDistView(get) {
  return Object.freeze({
    get width() {
      return get().width;
    },
    get height() {
      return get().height;
    },
    get dist() {
      return get().dist;
    },
    get scale() {
      return get().scale;
    },
    sample: (u, v) => get().sample(u, v),
    outward: (u, v, aspect, out) => get().outward(u, v, aspect, out),
  });
}

// --- Görünüm ----------------------------------------------------------------------------------------

/**
 * @param {object} o
 * @param {string} o.id görünümün sahibi düğüm kimliği
 * @param {{ maskLo: object, maskHi: object }} o.shared platformun paylaşılan eşik uniform'ları (maske eşiği platformundur)
 * @param {number} o.defaultAspect camAspect başlangıcı
 * @param {number} o.spawnMargin faceContains varsayılan payı (config.safety.vision.spawnMargin)
 * @param {() => number} o.outAspect çıktı en-boyu
 * @param {() => object | null} o.perlin ctx.body.perlin (köprü perlin'i yükledikten sonra dolar)
 * @param {object} o.source ilk kaynak (bkz. dosya başı)
 */
export function createBodyView({ id, shared, defaultAspect, spawnMargin, outAspect, perlin, source: source0 }) {
  let source = source0;
  const U = {
    H0: uniform(new THREE.Vector3(1, 0, 0)), // H: proj → maske (satır vektörleri)
    H1: uniform(new THREE.Vector3(0, 1, 0)),
    H2: uniform(new THREE.Vector3(0, 0, 1)),
    camAspect: uniform(defaultAspect),
    gain: uniform(1), // bayat kaynak: 0 (body.update)
  };
  const t0 = source.textures();
  const maskTexNode = texture(t0.mask);
  const distTexNode = texture(t0.dist);
  const distOutTexNode = texture(t0.distOut);

  /** Projektör uv'si (v aşağı) → maske uv'si ve kapsam (body.js projParts ile aynı formül; bu görünümün H'si ile). */
  function projParts(projUV) {
    const projH = vec3(projUV, 1);
    const hw = dot(U.H2, projH);
    const maskUV = vec2(dot(U.H0, projH), dot(U.H1, projH)).div(hw);
    const inside = step(0, maskUV.x).mul(step(maskUV.x, 1)).mul(step(0, maskUV.y)).mul(step(maskUV.y, 1)).mul(step(0, hw));
    return { maskUV, inside };
  }
  const { maskUV, inside } = projParts(vec2(uv().x, float(1).sub(uv().y)));
  const maskNode = smoothstep(shared.maskLo, shared.maskHi, maskTexNode.sample(maskUV).r);

  // ---- CPU erişimcileri (bağlı kaynağı çözer)
  const hp = { x: 0, y: 0, w: 1 };
  const wq = { x: 0, y: 0 };
  const camAspectValue = () => {
    const a = source.aspect();
    return Number.isFinite(a) && a > 0 ? a : defaultAspect;
  };
  const maskThreshold = () => (shared.maskLo.value + shared.maskHi.value) / 2;
  const maskToWorld = (u, v, out) => maskToWorldPoint(source.Hinv(), outAspect(), u, v, out, hp);
  const maskDirToWorld = (u, v, n, aspect, baseP, out) => {
    if (!(n.x || n.y) || !maskToWorld(u + (n.x * DIR_EPS) / aspect, v + n.y * DIR_EPS, wq)) {
      out.x = out.y = 0;
      return out;
    }
    const dx = wq.x - baseP.x;
    const dy = wq.y - baseP.y;
    const l = Math.hypot(dx, dy) || 1;
    out.x = dx / l;
    out.y = dy / l;
    return out;
  };
  const snapToEdge = (u, v, n, aspect, outsetPx, maxPx, out) =>
    snapToEdgeOnMask(source.mask(), maskThreshold(), u, v, n, aspect, outsetPx, maxPx, out);
  const faceContains = (u, v, margin = spawnMargin) => ellipseContains(source.faceEllipse?.() ?? null, u, v, camAspectValue(), margin);

  /** ctx.body: bugünkü paylaşımlı ctx ile aynı şekil, donmuş. */
  const ctx = Object.freeze({
    maskUV,
    maskTex: maskTexNode,
    distTex: distTexNode,
    mask: maskNode,
    maskLo: shared.maskLo,
    maskHi: shared.maskHi,
    camAspect: U.camAspect,
    time,
    store: makeStoreView(() => source.mask()),
    dist: makeDistView(() => source.dist()),
    get perlin() {
      return perlin();
    },
    maskToWorld,
    maskDirToWorld,
    snapToEdge,
    faceContains,
    maskThreshold,
    camAspectValue,
    outAspect,
  });

  /** Kaynağın güncel H'si, en-boyu ve dokuları → uniform/doku ataması (shader yeniden derlenmez). */
  function sync() {
    const H = source.H();
    U.H0.value.set(H[0], H[1], H[2]);
    U.H1.value.set(H[3], H[4], H[5]);
    U.H2.value.set(H[6], H[7], H[8]);
    U.camAspect.value = camAspectValue();
    const t = source.textures();
    if (maskTexNode.value !== t.mask) maskTexNode.value = t.mask;
    if (distTexNode.value !== t.dist) distTexNode.value = t.dist;
    if (distOutTexNode.value !== t.distOut) distOutTexNode.value = t.distOut;
  }
  sync();

  let disposed = false;
  return Object.freeze({
    id,
    ctx,
    /** Gövde quad'ı için: bu görünümün kapsamı (0/1) ve kapısı (bayat kaynak: 0). */
    inside,
    gain: U.gain,
    maskUV,
    maskTex: maskTexNode,
    distTex: distTexNode,
    distOutTex: distOutTexNode,
    projParts,
    uniforms: U,
    get source() {
      return source;
    },
    get disposed() {
      return disposed;
    },
    /** Başka kaynağa bağlar: doku .value + uniform ataması (derleme/yeniden kurma yok). */
    bind(next) {
      if (disposed || !next || next === source) return;
      source = next;
      sync();
    },
    sync,
    /** Görünüm kaynak dokularına sahip değildir (kaynak bırakır); yalnız başvuruyu keser. */
    dispose() {
      disposed = true;
    },
  });
}
