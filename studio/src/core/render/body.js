// body.js: gövde katmanı (ADR-0021 §2-3, ADR-0022 B2). Kamera uzayındaki maske ve kenar alanını (CPU: mask/dist; T5)
// program sahnesine bağlar:
//   - maske, iç ve dış uzaklık R8 DataTexture (boyut değişince yeni doku + gecikmeli bırakma);
//   - homografi uniform'ları (kalibrasyonun etkin H'si): her projektör pikseli için maskUV = H · projUV, kamera kapsamı dışı 0;
//   - gövde quad'ı: program sahnesinin en altında, tam çıktıyı kaplar, rengi = Σ (operatör.light × ctx.opacity).
//     Yalnız `needs: ['body']` ve açık düğümlerden; düğüm eklenince/silinince/`enabled` değişince quad yeniden derlenir
//     (sayaç: stats().rebuilds), opaklık uniform'dur. Hiç beden düğümü yokken quad sahnede DEĞİLDİR (çıktı bayt bayt aynı).
//   - Yüz kısması burada UYGULANMAZ: güvenlik bileşimi (safety.js) son geçiştir ve tüm program görüntüsünü kısar (ADR-0018 §4).
//   - Bayat vision (ADR-0022 B2): `inputs.lastFrameAt()` `staleMs`ten eskiyse gövde ışığı 0 (tek uyarı), kareler dönünce geri.
//   - ctx.body + ctx.builtin (operatöre; köprü yalnız `needs: ['body']` olana verir) ve maskToWorld ailesi.
// CPU işi (uzaklık alanı, doku yükleme) yalnız beden düğümü varken yapılır (ADR-0021 §2 öneri A).
//
// Kaynaklar (mask, dist, calibration, inputs) enjekte edilir; createBody onları üretmez (T5/T4 ve main.js). Beklenen arayüz:
//   mask: { width, height, cpu: Float32Array, bytes?: Uint8Array, version, bbox: {empty,x0,y0,x1,y1}, hasMask }  (maske uzayı u sağa, v aşağı)
//   dist: { width, height, bytes, outBytes, dist: Float32Array, scale, update(mask, thr), sample(u,v), outward(u,v,aspect,out) }
//   calibration: { Heff, HinvEff }  (3x3 satır düzeninde 9'lu dizi; proj→cam ve cam→proj, ince ayar dahil; yoksa birim)
//   inputs: { camAspect?(): number, faceEllipse?(): {cx,cy,rx,ry}|null  (kamera/maske uzayı, rx en-boy düzeltilmiş),
//             lastFrameAt?(): number|null  (son yeni kamera karesi/maske zamanı, `clock` ile aynı saatte ms; null = hiç kare yok) }
// Operatörlere yazma yolu yoktur: ctx.body donmuştur; kısma/güvenlik uniform'una erişim verilmez.

import * as THREE from 'three/webgpu';
import { texture, uv, vec2, vec3, float, uniform, dot, step, smoothstep, time } from 'three/tsl';

const IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const DIR_EPS = 1e-3; // yön dönüşümü için sonlu fark adımı (maske uzayı; legacy ile aynı)
const BODY_RENDER_ORDER = -1000; // gövde quad'ı her düğüm grubunun altında (Group.renderOrder = sıra ≥ 0)
const BUILTIN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/; // uygulama içi varlık adı: yol/URL yok
const BUILTIN_DIR = Object.freeze({ texture: 'textures', gltf: 'models' });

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

/** Bayat vision: hiç kare yoksa (null) bayat sayılmaz (kamera hiç başlamadı; maske de boş). */
export function isStale(now, lastAt, staleMs) {
  return typeof lastAt === 'number' && Number.isFinite(lastAt) && now - lastAt > staleMs;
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

// --- Boş kaynaklar (kamera/vision bağlanmadan) --------------------------------------------------------

function emptyMask() {
  return { width: 1, height: 1, cpu: new Float32Array(1), bytes: new Uint8Array(1), version: 0, hasMask: false, bbox: { empty: true, x0: 0, y0: 0, x1: 1, y1: 1 } };
}
function emptyDist() {
  return {
    width: 1,
    height: 1,
    bytes: new Uint8Array(1),
    outBytes: new Uint8Array(1),
    dist: new Float32Array(1),
    scale: 0,
    sample: () => 0,
    outward(_u, _v, _aspect, out) {
      out.x = 0;
      out.y = 0;
      return out;
    },
  };
}

// --- GPU dokusu (R8) --------------------------------------------------------------------------------

function makeR8(data, w, h) {
  const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/** Boyut/veri dizisi değişince yeni doku (eskisi gecikmeli bırakılır), aynı dizide sürüm değişince needsUpdate. */
function createField(schedule, delayMs) {
  let tex = makeR8(new Uint8Array(1), 1, 1);
  let version = null;
  const pending = new Map(); // zamanlayıcı → bırakılmayı bekleyen eski doku
  return {
    get texture() {
      return tex;
    },
    /** @returns {boolean} doku nesnesi değişti mi (texture düğümünün .value'su güncellenmeli) */
    sync(w, h, data, ver) {
      const img = tex.image;
      if (data !== img.data || w !== img.width || h !== img.height) {
        const old = tex;
        tex = makeR8(data, w, h);
        version = ver;
        const t = schedule(() => {
          pending.delete(t);
          old.dispose();
        }, delayMs);
        pending.set(t, old);
        return true;
      }
      if (ver !== version) {
        version = ver;
        tex.needsUpdate = true;
      }
      return false;
    },
    /** Bekleyen zamanlayıcılar iptal edilir; bekleyen eski dokular ve geçerli doku hemen bırakılır. */
    dispose(cancel) {
      for (const [t, old] of pending) {
        cancel(t);
        old.dispose();
      }
      pending.clear();
      tex.dispose();
    },
  };
}

// --- Perlin / uygulama içi varlık ------------------------------------------------------------------

function defaultBase() {
  return (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
}

/** perlin.webp: GPU dokusu (tekrarlı, veri) + CPU kopyası (R kanalı 0..1). Tek yükleme; CPU kopyası aynı görüntüden. */
async function loadPerlinDefault(url) {
  const tex = await new THREE.TextureLoader().loadAsync(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  const img = tex.image;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, w, h).data;
  const data = new Float32Array(w * h);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4] / 255;
  return { texture: tex, cpu: { data, width: w, height: h } };
}

async function loadBuiltinTextureDefault(url, repeat) {
  const tex = await new THREE.TextureLoader().loadAsync(url);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (repeat) tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = false;
  return tex;
}

// --- Gövde katmanı ----------------------------------------------------------------------------------

/**
 * @param {object} o
 * @param {object} o.config platform config (mask, distanceField, safety.vision, inputs.camera)
 * @param {{ scene: THREE.Scene, outAspect: number }} o.program program sahnesi (createProgram)
 * @param {object} [o.mask] maske deposu (bkz. dosya başı)
 * @param {object} [o.dist] kenar alanı
 * @param {{ Heff: number[], HinvEff: number[] }} [o.calibration]
 * @param {object} [o.inputs] { camAspect, faceEllipse, lastFrameAt }
 * @param {(level: string, msg: string) => void} [o.notify] kullanıcıya uyarı (bayat vision: tek)
 * @param {() => number} [o.clock] ms saati (inputs.lastFrameAt ile aynı saat)
 * @param {object} [o.loaders] { perlin(url), texture(url, repeat), gltf(url), schedule, cancel } (testte/entegrasyonda enjekte)
 * @param {string} [o.baseUrl] varlık taban adresi (varsayılan BASE_URL)
 */
export function createBody({
  config,
  program,
  mask: maskIn,
  dist: distIn,
  calibration: calibIn,
  inputs: inputsIn,
  notify = (level, msg) => console.warn(msg),
  clock = () => performance.now(),
  loaders = {},
  baseUrl,
}) {
  let mask = maskIn ?? emptyMask();
  let dist = distIn ?? emptyDist();
  let calibration = calibIn ?? { Heff: IDENTITY, HinvEff: IDENTITY };
  let inputs = inputsIn ?? {};
  const base = (baseUrl ?? defaultBase()).replace(/\/?$/, '/');
  const schedule = loaders.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = loaders.cancel ?? ((t) => clearTimeout(t));
  const defaultAspect = config.inputs.camera.width / config.inputs.camera.height;
  const vision = config.safety.vision;

  let disposed = false;
  let outAspect = program.outAspect;
  let rebuilds = 0;
  let stale = false;
  let staleWarned = false;
  let nodes = []; // { id, light, opacity } (açık beden düğümleri)
  let lights = []; // light'ı olanlar (derleme anahtarı)
  let distVersion = -1;
  let distThr = NaN;
  let distGen = 0; // dist.update sayısı: uzaklık dokuları her güncellemede yeniden yüklenir
  const maskCache = { arr: null, version: -1 };
  const hp = { x: 0, y: 0, w: 1 };
  const wq = { x: 0, y: 0 };

  // ---- Uniform'lar ve dokular
  const U = {
    H0: uniform(new THREE.Vector3(1, 0, 0)), // H: proj → cam (satır vektörleri)
    H1: uniform(new THREE.Vector3(0, 1, 0)),
    H2: uniform(new THREE.Vector3(0, 0, 1)),
    maskLo: uniform(config.mask.lo),
    maskHi: uniform(config.mask.hi),
    camAspect: uniform(defaultAspect),
    gain: uniform(1), // bayat vision: 0
  };
  const maskField = createField(schedule, config.mask.disposeDelayMs);
  const distField = createField(schedule, config.mask.disposeDelayMs);
  const distOutField = createField(schedule, config.mask.disposeDelayMs);
  // Paylaşılan texture düğümleri: operatör .sample(uv) ile örnekler; doku değişince (boyut) .value güncellenir.
  const maskTexNode = texture(maskField.texture);
  const distTexNode = texture(distField.texture);
  const distOutTexNode = texture(distOutField.texture); // silüet dışı uzaklık (son işlem hale sınırı)

  /**
   * Projektör uv'si (v aşağı) → maske uv'si (H) ve kamera kapsamı. Gövde quad'ı ve son işlem ortak kullanır.
   * Kameranın görmediği bölge 0 (texture kenar tekrarı taşmasın). Yüz kısması YOK (güvenlik bileşimi).
   */
  function projParts(projUV) {
    const projH = vec3(projUV, 1); // homojen
    const hw = dot(U.H2, projH);
    const maskUV = vec2(dot(U.H0, projH), dot(U.H1, projH)).div(hw);
    const inside = step(0, maskUV.x).mul(step(maskUV.x, 1)).mul(step(0, maskUV.y)).mul(step(maskUV.y, 1)).mul(step(0, hw));
    return { maskUV, inside };
  }

  /** Maske uv'si → silüet dışı uzaklık (kare yüksekliği; gövdede ya da gövde yokken 0). */
  const outsideDist = (maskUV) => distOutTexNode.sample(maskUV).r.mul(config.distanceField.outsideRange);

  // Gövde quad'ı: tüm projektör çıktısı. Her projektör pikseli için maske H üzerinden okunur. Yalnız ışık varken sahnede.
  const { maskUV, inside } = projParts(vec2(uv().x, float(1).sub(uv().y))); // projektör uzayı, v aşağı
  const maskRaw = maskTexNode.sample(maskUV).r;
  const nodesTsl = Object.freeze({
    maskUV,
    maskTex: maskTexNode,
    distTex: distTexNode,
    mask: smoothstep(U.maskLo, U.maskHi, maskRaw),
    maskLo: U.maskLo,
    maskHi: U.maskHi,
    camAspect: U.camAspect,
    time,
  });
  let material = null;
  let quad = null;
  let attached = false;

  function ensureQuad() {
    if (quad) return;
    material = new THREE.MeshBasicNodeMaterial();
    quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    quad.renderOrder = BODY_RENDER_ORDER;
    quad.name = 'body';
  }

  function sameLights(a, b) {
    return a.length === b.length && a.every((l, i) => l.id === b[i].id && l.light === b[i].light);
  }

  function rebuildQuad() {
    if (lights.length === 0) {
      if (attached) {
        program.scene.remove(quad);
        attached = false;
      }
      return;
    }
    ensureQuad();
    let sum = null;
    for (const l of lights) {
      const t = l.light.mul(l.opacity);
      sum = sum ? sum.add(t) : t;
    }
    material.colorNode = sum.mul(inside).mul(U.gain);
    material.needsUpdate = true;
    rebuilds++;
    if (!attached) {
      program.scene.add(quad);
      attached = true;
    }
  }

  // ---- Kaynak yardımcıları
  const camAspectValue = () => {
    const a = inputs.camAspect?.();
    return Number.isFinite(a) && a > 0 ? a : defaultAspect;
  };
  const maskThreshold = () => (U.maskLo.value + U.maskHi.value) / 2;
  const Hinv = () => calibration.HinvEff ?? IDENTITY;

  function maskToWorld(u, v, out) {
    return maskToWorldPoint(Hinv(), outAspect, u, v, out, hp);
  }
  function maskDirToWorld(u, v, n, aspect, baseP, out) {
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
  }
  const snapToEdge = (u, v, n, aspect, outsetPx, maxPx, out) =>
    snapToEdgeOnMask(mask, maskThreshold(), u, v, n, aspect, outsetPx, maxPx, out);
  const faceContains = (u, v, margin = vision.spawnMargin) =>
    ellipseContains(inputs.faceEllipse?.() ?? null, u, v, camAspectValue(), margin);

  // ---- Perlin + uygulama içi varlık
  let perlin = null;
  let loadP = null;
  const perlinUrl = `${base}${BUILTIN_DIR.texture}/perlin.webp`;
  /**
   * Beden operatörü kurulmadan önce çağrılır (köprü): perlin dokusu bir kez yüklenir. Yükleme hatası reddetmez
   * (tek uyarı; `ctx.body.perlin` null kalır, onu isteyen operatör kendi create'inde hata verir, diğerleri etkilenmez).
   */
  function load() {
    loadP ??= Promise.resolve()
      .then(() => (loaders.perlin ?? loadPerlinDefault)(perlinUrl))
      .then(
        (p) => {
          if (disposed) {
            p?.texture?.dispose?.();
            return;
          }
          perlin = Object.freeze({ texture: p.texture, cpu: p.cpu });
        },
        (err) => {
          notify('warn', `Beden efektleri için perlin dokusu yüklenemedi: ${err?.message ?? err}`);
        },
      );
    return loadP;
  }

  function builtinUrl(kind, name) {
    if (typeof name !== 'string' || !BUILTIN_NAME.test(name)) throw new TypeError(`Geçersiz uygulama içi varlık adı: ${String(name)}`);
    return `${base}${BUILTIN_DIR[kind]}/${name}`;
  }
  /** Uygulama içi varlık (public/textures, public/models). Her çağrı yeni nesne: sahibi (operatör) dispose eder. */
  const builtin = Object.freeze({
    texture: (name, { repeat = false } = {}) =>
      Promise.resolve().then(() => (loaders.texture ?? loadBuiltinTextureDefault)(builtinUrl('texture', name), repeat)),
    gltf: (name) =>
      Promise.resolve().then(() => {
        const url = builtinUrl('gltf', name);
        if (typeof loaders.gltf !== 'function') throw new Error('Uygulama içi model yükleyicisi bağlı değil (loaders.gltf).');
        return loaders.gltf(url);
      }),
  });

  // ---- Operatöre salt okunur görünümler: ham Mask/DistanceField örneği (update, setFrozen, fillTestMask, emaAlpha ...)
  // verilmez; yalnız okuma alanları ve örnekleme işlevleri. Getter'lar kaynak değişse/yeniden boyutlansa da güncel kalır.
  // (Float32Array/Uint8Array içerikleri JS'te dondurulamaz: dizileri yazmamak sözleşmedir, ADR-0021 §3.)
  const bboxView = Object.freeze({
    get empty() {
      return mask.bbox.empty;
    },
    get x0() {
      return mask.bbox.x0;
    },
    get y0() {
      return mask.bbox.y0;
    },
    get x1() {
      return mask.bbox.x1;
    },
    get y1() {
      return mask.bbox.y1;
    },
  });
  const storeView = Object.freeze({
    get width() {
      return mask.width;
    },
    get height() {
      return mask.height;
    },
    get cpu() {
      return mask.cpu;
    },
    get version() {
      return mask.version;
    },
    get hasMask() {
      return mask.hasMask;
    },
    bbox: bboxView,
  });
  const distView = Object.freeze({
    get width() {
      return dist.width;
    },
    get height() {
      return dist.height;
    },
    get dist() {
      return dist.dist;
    },
    get scale() {
      return dist.scale;
    },
    sample: (u, v) => dist.sample(u, v),
    outward: (u, v, aspect, out) => dist.outward(u, v, aspect, out),
  });

  // ---- ctx.body (operatöre; donmuş; getter'lar kaynak değişse de güncel kalır)
  const ctx = Object.freeze({
    ...nodesTsl,
    store: storeView,
    dist: distView,
    get perlin() {
      return perlin;
    },
    maskToWorld,
    maskDirToWorld,
    snapToEdge,
    faceContains,
    maskThreshold,
    camAspectValue: camAspectValue,
    outAspect: () => outAspect,
  });

  // ---- Kare
  function setHomography() {
    const H = calibration.Heff ?? IDENTITY;
    U.H0.value.set(H[0], H[1], H[2]);
    U.H1.value.set(H[3], H[4], H[5]);
    U.H2.value.set(H[6], H[7], H[8]);
  }

  function maskBytes() {
    if (mask.bytes instanceof Uint8Array && mask.bytes.length === mask.width * mask.height) return mask.bytes;
    const n = mask.width * mask.height;
    if (maskCache.arr?.length !== n) {
      maskCache.arr = new Uint8Array(n);
      maskCache.version = -1;
    }
    if (maskCache.version !== mask.version) {
      maskCache.version = mask.version;
      const a = maskCache.arr;
      for (let i = 0; i < n; i++) a[i] = (mask.cpu[i] * 255 + 0.5) | 0;
    }
    return maskCache.arr;
  }

  function syncTextures() {
    const thr = maskThreshold();
    if (mask.version !== distVersion || thr !== distThr) {
      distVersion = mask.version;
      distThr = thr;
      dist.update?.(mask, thr);
      distGen++;
    }
    if (maskField.sync(mask.width, mask.height, maskBytes(), mask.version) || maskTexNode.value !== maskField.texture) {
      maskTexNode.value = maskField.texture;
    }
    const dv = distGen;
    if (distField.sync(dist.width, dist.height, dist.bytes, dv) || distTexNode.value !== distField.texture) {
      distTexNode.value = distField.texture;
    }
    if (distOutField.sync(dist.width, dist.height, dist.outBytes, dv) || distOutTexNode.value !== distOutField.texture) {
      distOutTexNode.value = distOutField.texture;
    }
  }

  return {
    /** Operatöre verilen ctx.body (donmuş). Köprü yalnız `needs: ['body']` düğümlerine verir. */
    ctx,
    /** Operatöre verilen ctx.builtin (donmuş). */
    builtin,
    /** Paylaşılan düğüm yardımcıları (postfx). */
    projParts,
    outsideDist,
    load,
    maskToWorld,
    maskDirToWorld,
    snapToEdge,
    faceContains,
    maskThreshold,

    /** Kaynakları sonradan bağlar (kamera/vision kurulunca; düğüm kurulmadan önce). */
    setSources({ mask: m, dist: d, calibration: c, inputs: i } = {}) {
      if (m) mask = m;
      if (d) dist = d;
      if (c) calibration = c;
      if (i) inputs = i;
      distVersion = -1;
      distThr = NaN;
    },

    /**
     * Açık beden düğümleri (köprü; her değişimde): `[{ id, light?: Node, opacity: Node }]`, graph sırasıyla.
     * `light`'lı kümenin kimliği/sırası değişince gövde quad'ı yeniden derlenir; yalnız opaklık değişimi derlemez.
     */
    setNodes(list) {
      if (disposed) return;
      nodes = list.slice();
      const next = nodes.filter((n) => n.light).map((n) => ({ id: n.id, light: n.light, opacity: n.opacity }));
      if (sameLights(lights, next)) return;
      lights = next;
      rebuildQuad();
    },

    /** En az bir açık beden düğümü var mı (postfx ve CPU işi bunun şartı). */
    get active() {
      return nodes.length > 0;
    },

    /** Bayat vision şu an ışığı kapatıyor mu. */
    get stale() {
      return stale;
    },

    /**
     * Kare başı (main: vision.update ve mask/dist'ten sonra, bridge.update'ten önce).
     * @param {{ outAspect?: number }} [frame]
     */
    update(frame = {}) {
      if (disposed) return;
      outAspect = frame.outAspect ?? program.outAspect;
      const now = clock();
      stale = isStale(now, inputs.lastFrameAt?.() ?? null, vision.staleMs);
      U.gain.value = stale ? 0 : 1;
      if (stale && nodes.length > 0 && !staleWarned) {
        staleWarned = true;
        notify('warn', 'Kamera kareleri kesildi: beden ışığı kapatıldı (kareler dönünce açılır).');
      } else if (!stale) {
        staleWarned = false;
      }
      if (nodes.length === 0) return; // beden düğümü yok: CPU/GPU işi yok
      if (quad) quad.scale.set(outAspect, 1, 1);
      setHomography();
      U.camAspect.value = camAspectValue();
      syncTextures();
    },

    /** Teşhis/test: yeniden derleme sayısı, açık düğüm ve ışık sayısı, bayatlık. */
    stats() {
      return { rebuilds, nodes: nodes.length, lights: lights.length, stale, attached };
    },

    /** Test/teşhis: homografi uniform'ları ve opaklık kapısı. */
    get uniforms() {
      return U;
    },
    /** Gövde quad'ı (yoksa null). */
    get quad() {
      return quad;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (attached) program.scene.remove(quad);
      attached = false;
      quad?.geometry.dispose();
      material?.dispose();
      maskField.dispose(cancel);
      distField.dispose(cancel);
      distOutField.dispose(cancel);
      perlin?.texture?.dispose?.();
      perlin = null;
    },
  };
}
