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
//   - Düğüm başına görünüm (F9b-4 T78, bodyView.js): `viewFor(id)` her beden düğümüne kendi ctx.body'sini (kendi H uniform'ları,
//     camAspect, doku düğümleri, inside, gain) verir; görünüm bir kaynağa bağlanır: kamera (varsayılan) ya da görsel düğümü
//     (T79, bodySources.js; `setNodes` girdisindeki `source`). Gövde quad'ı Σ (light × opacity × view.inside × view.gain).
//     Paylaşımlı kamera düğümleri (`ctx`, projParts, outsideDist) postfx için kalır. Bayat kamera yalnız kamera kaynaklı
//     görünümün gain'ini 0 yapar; görsel kaynaklı görünüm kamerasız çalışır.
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
import { createField } from './bodyFields.js';
import { createBodySources } from './bodySources.js';
import {
  applyHomography,
  maskToWorldPoint,
  ellipseContains,
  snapToEdgeOnMask,
  makeStoreView,
  makeDistView,
  createBodyView,
} from './bodyView.js';

// Saf eşlemeler bodyView.js'e taşındı (F9b-4 T78); import yolları değişmesin diye buradan da dışa aktarılır.
export { applyHomography, maskToWorldPoint, ellipseContains, snapToEdgeOnMask };

const IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);
const DIR_EPS = 1e-3; // yön dönüşümü için sonlu fark adımı (maske uzayı; legacy ile aynı; bodyView.js ile aynı değer)
const BODY_RENDER_ORDER = -1000; // gövde quad'ı her düğüm grubunun altında (Group.renderOrder = sıra ≥ 0)
const BUILTIN_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/; // uygulama içi varlık adı: yol/URL yok
const BUILTIN_DIR = Object.freeze({ texture: 'textures', gltf: 'models' });

// --- Saf mantık ------------------------------------------------------------------------------------

/** Bayat vision: hiç kare yoksa (null) bayat sayılmaz (kamera hiç başlamadı; maske de boş). */
export function isStale(now, lastAt, staleMs) {
  return typeof lastAt === 'number' && Number.isFinite(lastAt) && now - lastAt > staleMs;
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
 * @param {object} [o.loaders] { perlin(url), texture(url, repeat), gltf(url), schedule, cancel, rasterize(img, cfg), buildField(rgba, config, {thr}) } (testte/entegrasyonda enjekte)
 * @param {{ acquire: Function } | null} [o.assets] varlık kirası (render/assets.js `acquire`): görsel kaynaklı beden maskesi için; yoksa görsel kaynak 'missing'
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
  assets = null,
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
  let lastUpdateAt = -1; // önceki update() saati (ms): ana iş parçacığı duraklaması algısı
  let nodes = []; // { id, light, opacity } (açık beden düğümleri)
  let lights = []; // light'ı olanlar (derleme anahtarı): { id, light, opacity, view }
  const views = new Map(); // düğüm kimliği → bodyView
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
    return a.length === b.length && a.every((l, i) => l.id === b[i].id && l.light === b[i].light && l.view === b[i].view);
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
    // Her ışık kendi görünümünün kapsamı ve kapısıyla çarpılır; görünümü olmayan (viewFor çağrılmamış) paylaşımlı kamerayı kullanır.
    let sum = null;
    for (const l of lights) {
      const t = l.light.mul(l.opacity).mul(l.view ? l.view.inside : inside).mul(l.view ? l.view.gain : U.gain);
      sum = sum ? sum.add(t) : t;
    }
    material.colorNode = sum;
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
  const storeView = makeStoreView(() => mask);
  const distView = makeDistView(() => dist);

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

  // ---- Kamera kaynağı + düğüm başına görünümler (bodyView.js)
  // Kamera alanları (mask/dist dokuları, H) body.update'te güncellenir; kameraya bağlı görünümler her karede bunları kendi
  // uniform/doku düğümlerine atar (`view.sync()`). Görünümler doku sahibi değildir (kamera dokuları paylaşılır).
  const cameraSource = Object.freeze({
    kind: 'camera',
    mask: () => mask,
    dist: () => dist,
    H: () => calibration.Heff ?? IDENTITY,
    Hinv,
    aspect: camAspectValue,
    faceEllipse: () => inputs.faceEllipse?.() ?? null,
    textures: () => ({ mask: maskField.texture, dist: distField.texture, distOut: distOutField.texture }),
  });

  /** Bayat kamera yalnız kamera kaynaklı görünümü kapatır (kurulum/bağlama anında da uygulanır: ilk karede bayat ışık yok). */
  const gainFor = (v) => (v.source.kind === 'camera' && stale ? 0 : 1);

  /** Düğümün görünümü (yoksa kameraya bağlı olarak kurulur; aynı kimlik aynı görünümü verir). */
  function viewFor(nodeId) {
    let v = views.get(nodeId);
    if (!v || v.disposed) {
      v = createBodyView({
        id: nodeId,
        shared: { maskLo: U.maskLo, maskHi: U.maskHi },
        defaultAspect,
        spawnMargin: vision.spawnMargin,
        outAspect: () => outAspect,
        perlin: () => perlin,
        source: cameraSource,
      });
      views.set(nodeId, v);
      v.gain.value = gainFor(v);
    }
    return v;
  }
  // Görsel kaynakları (bodySources.js): görsel düğümü başına bir kaynak, çok görünüm paylaşır; bırakma gecikmeli.
  const sources = createBodySources({
    config,
    assets,
    outAspect: () => outAspect,
    notify,
    schedule,
    cancel,
    ...(loaders.rasterize ? { rasterize: loaders.rasterize } : {}),
    ...(loaders.buildField ? { build: loaders.buildField } : {}),
  });

  /**
   * Görünümü kaynağa bağlar: görsel (`{ kind: 'image', ... }`) ya da kamera (`null`). Yalnız doku/uniform ataması (derleme yok).
   * Görsel kaynak hazır değilken ('loading' | 'missing') boş maske verir; kameraya DÖNÜLMEZ.
   */
  function applySource(nodeId, spec) {
    if (spec && spec.kind === 'image') {
      const v = viewFor(nodeId);
      v.bind(sources.use(nodeId, spec));
      v.gain.value = gainFor(v);
      return;
    }
    const v = views.get(nodeId);
    if (!v || v.disposed) return;
    sources.drop(nodeId);
    v.bind(cameraSource);
    v.gain.value = gainFor(v);
  }

  /** Düğüm kalkınca (köprü): görünüm bırakılır. Gövde quad'ı bir sonraki setNodes'ta (listede yok) yeniden derlenir. */
  function releaseView(nodeId) {
    sources.drop(nodeId);
    const v = views.get(nodeId);
    if (!v) return;
    views.delete(nodeId);
    v.dispose();
  }

  // ---- Kare
  function setHomography() {
    const H = calibration.Heff ?? IDENTITY;
    U.H0.value.set(H[0], H[1], H[2]);
    U.H1.value.set(H[3], H[4], H[5]);
    U.H2.value.set(H[6], H[7], H[8]);
  }

  let uploadSeen = -1;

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
    if (mask.version !== uploadSeen) {
      uploadSeen = mask.version;
      inputs.maskUploaded?.(mask.stamp ?? null); // F21 ölçümü: yeni maske sürümü yükleme için ilk kez görüldü
    }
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
    /** Paylaşımlı kamera ctx.body (donmuş): görünümü olmayan çağıranlar ve testler için. Köprü düğümlere `viewFor(id).ctx` verir. */
    ctx,
    /** Düğüm başına görünüm: `{ id, ctx, inside, gain, maskTex, distTex, distOutTex, bind(source), sync(), source, dispose() }`. */
    viewFor(nodeId) {
      return viewFor(nodeId);
    },
    releaseView,
    /** Görünümün kaynak durumu: 'camera' | 'ready' | 'loading' | 'missing' | null (görünüm yok). */
    sourceStatus(nodeId) {
      const v = views.get(nodeId);
      if (!v || v.disposed) return null;
      return v.source.kind === 'image' ? (sources.status(nodeId) ?? 'missing') : 'camera';
    },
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
     * Açık beden düğümleri (köprü; her değişimde, dönüşüm animasyonunda kare başı da olabilir: ucuz yol):
     * `[{ id, light?: Node, opacity: Node, source?: ImageSourceSpec | null }]`, graph sırasıyla.
     * `light`'lı kümenin kimliği/sırası değişince gövde quad'ı yeniden derlenir; yalnız opaklık değişimi derlemez.
     * `source` (görünümün maske kaynağı; çözümleyici köprüde, T82):
     *   - `null`: kamera (varsayılan beden); görsel kaynaktan dönülürse görünüm kameraya yeniden bağlanır;
     *   - `{ kind: 'image', nodeId, assetId, x, y, height, rotation? }`: görsel düğümünün maskesi. `nodeId` kaynak kimliğidir
     *     (aynı `nodeId` aynı kaynağı paylaşır); `assetId` değişince alan yeniden üretilir; `x, y, height, rotation` (dünya
     *     birimi/derece) her çağrıda yalnız H/Hinv'i günceller. `assetId` boş/çözülemezse kaynak 'missing' (boş maske,
     *     kameraya dönülmez, tek uyarı). Görünümü olmayan düğüm için görünüm kurulur;
     *   - `undefined` (anahtar yok): bağlama değişmez (eski çağıranlar).
     * Durum: `sourceStatus(id)`.
     */
    setNodes(list) {
      if (disposed) return;
      nodes = list.slice();
      for (const n of nodes) if (n.source !== undefined) applySource(n.id, n.source);
      const next = nodes.filter((n) => n.light).map((n) => ({ id: n.id, light: n.light, opacity: n.opacity, view: views.get(n.id) ?? null }));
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
      // Ana iş parçacığı staleMs'ten uzun durduysa (shader derlemesi vb.) yüz kaynağı yeni kareyi bu karenin bileşiminde görür:
      // bu karede "bayat" okuması belirsizdir, önceki karar korunur (yanlış söndürme + uyarı olmasın). Kamera gerçekten durduysa
      // sonraki karede yine bayat çıkar (güvenlik kuralı gevşemez).
      const selfGap = lastUpdateAt >= 0 ? now - lastUpdateAt : 0;
      lastUpdateAt = now;
      const s = isStale(now, inputs.lastFrameAt?.() ?? null, vision.staleMs);
      stale = s && selfGap > vision.staleMs ? stale : s;
      U.gain.value = stale ? 0 : 1;
      for (const v of views.values()) v.gain.value = gainFor(v);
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
      for (const v of views.values()) v.sync();
    },

    /** Teşhis/test: yeniden derleme sayısı, açık düğüm ve ışık sayısı, bayatlık. */
    stats() {
      return { rebuilds, nodes: nodes.length, lights: lights.length, stale, attached, views: views.size, sources: sources.stats() };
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
      for (const v of views.values()) v.dispose();
      views.clear();
      sources.dispose();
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
