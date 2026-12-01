// assets.js: operatörlere verilen yerel varlık yükleyicileri (ctx.assets; ADR-0018 §3, ADR-0020 §9). F6a: font (MSDF
// atlası). F6b: kullanıcı varlıkları (görsel, video, GLB) + yer tutucu + düğüm başına varlık durumu (S5).
// Varlıklar yerelde (ADR-0006): URL'yi enjekte edilen `resolveUrl(id)` verir (main.js → platform.assets.url; çekirdek
// platformu içe aktarmaz, ADR-0016 §2), çalışma anında dış ağ yok. `GLTFLoader`, `DRACOLoader`, `MeshoptDecoder` ve
// `VideoTexture` yalnız bu dosyada (K40).
//
// Kaynak modeli (ADR-0020 §9, plan S4):
//   - doku: kimlik başına PAYLAŞIMLI, başvuru sayımlı; son bırakan GPU kaynağını siler.
//   - video: her istek kendi <video> öğesi + VideoTexture (düğüm başına; muted, loop, playsInline, crossOrigin).
//   - gltf: ayrıştırma kimlik başına paylaşımlı (geometri/doku); her istek kendi klonu, materyaller NodeMaterial'a
//     çevrilip düğüme özel, opaklık × ctx.opacity.
//   - URL: kimlik başına başvuru sayımlı; son kaynak bırakılınca `releaseUrl(id)` (tarayıcıda blob URL bırakılır).
//   - Söz çözülmeden bırakılan istek: sonuç gelince kaynağı hemen bırakılır (sızıntı yok); söz yine çözülür.
// Hata eşleme: URL null → 'missing'; çözme/yükleme hatası ya da zaman aşımı → 'decode'; görsel boyutu aşımı → 'too-large'.
// Ayarlar config.assets'ten (src/config.js). Yükleyiciler enjekte edilebilir (Node'da Vitest).

import {
  FileLoader,
  LoadingManager,
  NoColorSpace,
  SRGBColorSpace,
  TextureLoader,
  VideoTexture,
  LineBasicNodeMaterial,
  MeshBasicNodeMaterial,
  MeshLambertNodeMaterial,
  MeshPhongNodeMaterial,
  MeshPhysicalNodeMaterial,
  MeshStandardNodeMaterial,
  PointsNodeMaterial,
} from 'three/webgpu';
import { materialOpacity } from 'three/tsl';
import { clone as cloneHierarchy } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { createPlaceholder } from './placeholder.js';

function defaultBase() {
  return (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
}

const trimSlashes = (s) => String(s).replace(/^\/+|\/+$/g, '');

/** Varlık hatası: `code` ∈ missing | decode | too-large | unsupported (ADR-0020 §9); `key` config.assets.messages anahtarı. */
export class AssetError extends Error {
  /**
   * @param {'missing'|'decode'|'too-large'|'unsupported'} code
   * @param {string} message
   * @param {{ key?: string, vars?: Record<string, unknown>, cause?: unknown, timeout?: boolean }} [o]
   */
  constructor(code, message, { key, vars, cause, timeout } = {}) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = 'AssetError';
    this.code = code;
    this.key = key ?? code;
    this.vars = vars ?? {};
    if (timeout) this.timeout = true;
  }
}

/** Herhangi bir hatayı AssetError'a çevirir (bilinmeyen → 'decode'). */
export function toAssetError(err) {
  if (err instanceof AssetError) return err;
  const msg = err?.message ?? (typeof err?.type === 'string' ? `${err.type} olayı` : String(err));
  return new AssetError('decode', msg, { cause: err });
}

/** `{ad}` yer tutucularını doldurur; bilinmeyen yer tutucu olduğu gibi kalır. */
export function fillMessage(template, vars) {
  return String(template).replace(/\{(\w+)\}/g, (m, k) => (vars[k] === undefined || vars[k] === null ? m : String(vars[k])));
}

/**
 * Zaman aşımı (DRACOLoader CSP/wasm hatasında söz döndürmeden asılır: T10b). Kaybeden söz yutulur (işlenmemiş ret yok).
 * @template T @param {Promise<T>} p @returns {Promise<T>}
 */
function withTimeout(p, ms, what) {
  if (!(ms > 0) || !Number.isFinite(ms)) return p;
  p.catch(() => {});
  let t;
  const timeout = new Promise((_, reject) => {
    t = setTimeout(() => reject(new AssetError('decode', `${what}: ${ms} ms zaman aşımı`, { timeout: true })), ms);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(t));
}

const GLB_MAGIC = 0x46546c67; // 'glTF'
const GLB_JSON = 0x4e4f534a; // 'JSON'

/**
 * GLB'nin JSON bölümünü ayrıştırmadan ÖNCE denetler: sürüm 2, JSON okunur, `buffers[].uri` / `images[].uri` yalnız izinli
 * şemalarla (config.assets.gltfUriSchemes; dış URI'ye istek hiç atılmaz, K30). Aykırılıkta AssetError('decode').
 * @param {ArrayBuffer} buffer @param {string[]} schemes örn. ['data:', 'blob:']
 */
export function scanGlb(buffer, schemes) {
  const bad = (m) => new AssetError('decode', `GLB: ${m}`);
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 20) throw bad('çok kısa');
  const dv = new DataView(buffer);
  if (dv.getUint32(0, true) !== GLB_MAGIC) throw bad('imza yok');
  if (dv.getUint32(4, true) !== 2) throw bad('sürüm 2 değil');
  const len = dv.getUint32(12, true);
  if (dv.getUint32(16, true) !== GLB_JSON || 20 + len > buffer.byteLength) throw bad('JSON bölümü yok');
  let json;
  try {
    json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, len)));
  } catch (err) {
    throw new AssetError('decode', 'GLB: JSON okunamadı', { cause: err });
  }
  if (!json || typeof json !== 'object') throw bad('JSON nesne değil');
  const allowed = (uri) => schemes.some((s) => uri.toLowerCase().startsWith(s));
  for (const list of [json.buffers, json.images]) {
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (typeof item?.uri === 'string' && !allowed(item.uri)) throw bad('GLB dışı kaynak (izinsiz URI)');
    }
  }
  return json;
}

// GLTFLoader'ın ürettiği klasik materyaller → NodeMaterial karşılığı (WebGPURenderer'ın StandardNodeLibrary eşlemesiyle aynı)
const NODE_MATERIALS = {
  MeshStandardMaterial: MeshStandardNodeMaterial,
  MeshPhysicalMaterial: MeshPhysicalNodeMaterial,
  MeshBasicMaterial: MeshBasicNodeMaterial,
  MeshLambertMaterial: MeshLambertNodeMaterial,
  MeshPhongMaterial: MeshPhongNodeMaterial,
  PointsMaterial: PointsNodeMaterial,
  LineBasicMaterial: LineBasicNodeMaterial,
};
const COPY_SKIP = new Set(['id', 'uuid', 'type', '_listeners']);

/**
 * Klasik materyali düğüme özel NodeMaterial'a çevirir ve opaklığını `opacity` (ctx.opacity) ile çarpar.
 * Kopya three'nin `NodeLibrary.fromMaterial`'ıyla aynıdır (kendi alanlarının for-in kopyası: renk, haritalar, pürüzlülük,
 * alphaTest, side, depthWrite…); kimlik alanları kopyalanmaz. Opaklık: `(opacityNode ?? materialOpacity) × opacity`
 * (materialOpacity = opacity × alphaMap). Şeffaf geçişte çizilir ki opaklık < 1 boru hattı değişmeden çalışsın.
 * @param {import('three').Material} source
 * @param {object} [opacity] TSL düğümü
 */
export function toNodeMaterial(source, opacity) {
  let m;
  if (source.isNodeMaterial) {
    m = source.clone();
  } else {
    const Cls = NODE_MATERIALS[source.type] ?? (source.isMeshStandardMaterial ? MeshStandardNodeMaterial : null);
    if (Cls) {
      m = new Cls();
      for (const key in source) if (!COPY_SKIP.has(key)) m[key] = source[key];
    } else {
      // GLTFLoader bunları üretmez; savunma: renk + doku ile ışıksız
      m = new MeshBasicNodeMaterial({ color: source.color ?? 0xffffff, map: source.map ?? null, side: source.side });
    }
  }
  m.name = source.name ?? '';
  if (opacity) m.opacityNode = (source.opacityNode ?? materialOpacity).mul(opacity);
  m.transparent = true;
  m.needsUpdate = true;
  return m;
}

/** Klonu kurar: hiyerarşi (iskelet bağları dahil) yeni, geometri/doku paylaşımlı, materyaller düğüme özel. */
function cloneScene(source, opacity) {
  const scene = cloneHierarchy(source);
  const made = new Map();
  const conv = (mat) => {
    let n = made.get(mat);
    if (!n) {
      n = toNodeMaterial(mat, opacity);
      made.set(mat, n);
    }
    return n;
  };
  scene.traverse((o) => {
    if (!o.material) return;
    o.material = Array.isArray(o.material) ? o.material.map(conv) : conv(o.material);
  });
  return { scene, materials: [...made.values()] };
}

/** Ayrıştırılmış GLTF'nin geometri, materyal ve dokularını bırakır. */
function disposeGltf(gltf) {
  const textures = new Set();
  gltf.scene?.traverse((o) => {
    o.geometry?.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      for (const v of Object.values(m)) if (v?.isTexture) textures.add(v);
      m.dispose();
    }
  });
  for (const t of textures) {
    t.dispose();
    t.image?.close?.(); // ImageBitmap
  }
}

/** <video> öğesini durdurur ve çözücüsünü bırakır. */
function closeVideo(v) {
  if (!v) return;
  try {
    v.pause?.();
    v.removeAttribute?.('src');
    v.load?.();
  } catch {
    /* öğe zaten kapalı */
  }
}

/** Varsayılan video açıcı: sessiz, döngülü, satır içi, CORS-temiz; ilk kare + oynatma `timeoutMs` içinde. */
async function openVideoDefault(url, { timeoutMs }) {
  const v = document.createElement('video');
  v.crossOrigin = 'anonymous'; // T10b: yoksa doku tainted, copyExternalImageToTexture SecurityError
  v.muted = true;
  v.defaultMuted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  const ready = new Promise((resolve, reject) => {
    const done = () => {
      v.removeEventListener('loadeddata', ok);
      v.removeEventListener('error', bad);
    };
    const ok = () => {
      done();
      resolve();
    };
    const bad = () => {
      done();
      reject(new AssetError('decode', `video açılamadı (${v.error?.code ?? '?'} ${v.error?.message ?? ''})`.trim()));
    };
    v.addEventListener('loadeddata', ok);
    v.addEventListener('error', bad);
  });
  v.src = url;
  try {
    await withTimeout(ready.then(() => v.play()), timeoutMs, 'video');
  } catch (err) {
    closeVideo(v);
    throw err;
  }
  return v;
}

/**
 * @param {object} o
 * @param {object} o.config platform config.assets (+ isteğe bağlı baseUrl)
 * @param {(id: string) => Promise<string|null>|string|null} [o.resolveUrl] varlık URL'si; null → 'missing'
 * @param {(id: string) => void} [o.releaseUrl] kimliğin son kaynağı bırakılınca
 * @param {(url: string) => Promise<object>} [o.loadJson] font atlas JSON yükleyici
 * @param {(url: string) => Promise<import('three').Texture>} [o.loadTexture] font atlas PNG yükleyici
 * @param {object} [o.loaders] kullanıcı varlığı yükleyicileri (testte sahte):
 *   image(url) → Promise<Texture>; video(url, { timeoutMs }) → Promise<HTMLVideoElement>;
 *   videoTexture(video) → Texture; gltf(url) → Promise<{ scene, animations }>
 * @param {(msg: string, err?: unknown) => void} [o.warn]
 */
export function createAssets({ config, resolveUrl, releaseUrl, loadJson, loadTexture, loaders = {}, warn }) {
  const c = config;
  const base = (c.baseUrl ?? defaultBase()).replace(/\/?$/, '/');
  const fontIdRe = new RegExp(c.fontIdPattern);
  const idRe = new RegExp(c.idPattern ?? '^[0-9a-f]{64}$');
  const schemes = (c.gltfUriSchemes ?? ['data:', 'blob:']).map((s) => String(s).toLowerCase());
  const videoTimeoutMs = c.video?.startTimeoutMs;
  // Çözme zaman aşımı (DRACOLoader hata durumunda asılabilir)
  const decodeTimeoutMs = c.decodeTimeoutMs;
  const maxDimension = c.image?.maxDimension ?? Infinity;
  // rVFC bu süre gelmezse kare başı yedek doku güncellemesi
  const frameFallbackMs = c.video.frameFallbackMs;
  const say = warn ?? ((m, e) => console.warn(m, e));
  const kindOfLease = { texture: 'image', video: 'video', gltf: 'model' };

  const json =
    loadJson ??
    (async (url) => {
      const loader = new FileLoader();
      loader.setResponseType('json');
      return loader.loadAsync(url);
    });
  const png = loadTexture ?? ((url) => new TextureLoader().loadAsync(url));

  /** @type {Map<string, Promise<{ id: string, font: object, texture: import('three').Texture }>>} */
  const fonts = new Map();
  const loaded = new Set();
  let disposed = false;

  // ---- URL başvuruları -------------------------------------------------------------------------------------------
  // Bir kimliğin URL'si, onu kullanan uçuştaki yüklemeler (img, fetch, <video> açılışı) yerleşmeden bırakılmaz:
  // tarayıcı adaptörü releaseUrl'de blob URL'yi iptal eder; iptal edilmiş URL'yi isteyen yükleyici konsola
  // "Failed to load resource" yazar (E84b yarışı). Başvuru 0'a inince bırakma, uçuştaki iş bitene ertelenir.
  /** @type {Map<string, { refs: number, inflight: number, promise: Promise<string|null>, empty: boolean }>} */
  const urls = new Map();
  function resolveInto(u, id) {
    u.empty = false;
    u.inflight++; // çözüm sürerken de bırakılmaz (platform URL'yi sonradan üretip önbelleğe koyabilir)
    u.promise = Promise.resolve()
      .then(() => (resolveUrl ? resolveUrl(id) : null))
      .then((url) => {
        if (!url) u.empty = true;
        return url || null;
      });
    u.promise
      .catch(() => {})
      .finally(() => {
        u.inflight--;
        freeUrl(id, u);
      });
  }
  function acquireUrl(id) {
    let u = urls.get(id);
    if (!u) {
      u = { refs: 0, inflight: 0, promise: null, empty: false };
      resolveInto(u, id);
      urls.set(id, u);
    } else if (u.empty) {
      resolveInto(u, id); // önceki çözüm boştu: eksik varlık sonradan içe aktarılmış olabilir, yeniden sor
    }
    u.refs++;
    return u.promise;
  }
  function freeUrl(id, u) {
    if (u.refs > 0 || u.inflight > 0 || urls.get(id) !== u) return;
    urls.delete(id);
    try {
      releaseUrl?.(id);
    } catch (err) {
      say(`[assets] URL bırakılamadı: ${id}`, err);
    }
  }
  function releaseUrlRef(id) {
    const u = urls.get(id);
    if (!u) return;
    u.refs = Math.max(0, u.refs - 1);
    freeUrl(id, u);
  }
  /**
   * URL'yi kullanacak bir yükleme başlıyor (kira anında, URL çözülmeden önce): bitene kadar URL bırakılmaz. Dönen
   * işlev yükleme yerleşince bir kez çağrılır; başvuru kalmadıysa URL o an bırakılır.
   */
  function beginUse(id) {
    const u = urls.get(id);
    if (!u) return () => {};
    u.inflight++;
    let done = false;
    return () => {
      if (done) return;
      done = true;
      u.inflight--;
      freeUrl(id, u);
    };
  }
  /** URL'yi alır; yoksa 'missing'. */
  async function urlOrMissing(promise) {
    let url;
    try {
      url = await promise;
    } catch (err) {
      throw new AssetError('decode', `varlık adresi alınamadı: ${err?.message ?? err}`, { cause: err });
    }
    if (!url) throw new AssetError('missing', 'varlık depoda yok');
    return url;
  }

  // ---- Paylaşımlı önbellek girdisi (doku, gltf) ------------------------------------------------------------------
  /**
   * Kimlik başına tek yükleme; girdi bir URL başvurusu tutar. Son başvuru bırakılınca (ya da yükleme başarısızsa)
   * önbellekten düşer; geç gelen sonuç hemen bırakılır.
   */
  function sharedEntry(map, id, load, disposeValue) {
    let e = map.get(id);
    if (e) return e;
    e = { refs: 0, value: null, dead: false, urlHeld: true };
    const entry = e;
    const urlP = acquireUrl(id);
    const endUse = beginUse(id);
    const end = () => {
      if (map.get(id) === entry) map.delete(id);
      if (entry.urlHeld) {
        entry.urlHeld = false;
        releaseUrlRef(id);
      }
    };
    entry.promise = urlOrMissing(urlP).then(load);
    entry.promise.catch(() => {}).finally(endUse); // yükleme sürerken URL bırakılmaz (E84b)
    entry.promise.then(
      (v) => {
        if (entry.dead) disposeValue(v);
        else entry.value = v;
      },
      () => {
        entry.dead = true;
        end();
      },
    );
    entry.drop = () => {
      if (entry.dead) return;
      entry.dead = true;
      end();
      if (entry.value) disposeValue(entry.value);
      entry.value = null;
    };
    map.set(id, entry);
    return entry;
  }

  // ---- Doku ------------------------------------------------------------------------------------------------------
  /** @type {Map<string, object>} */
  const textures = new Map();
  const loadImage =
    loaders.image ??
    ((url) => {
      const l = new TextureLoader();
      l.setCrossOrigin('anonymous'); // three varsayılanı; açıkça (T10b)
      return l.loadAsync(url);
    });
  async function loadTextureAsset(url) {
    let texture;
    try {
      texture = await loadImage(url);
    } catch (err) {
      throw toAssetError(err);
    }
    const img = texture.image ?? {};
    const width = img.naturalWidth || img.videoWidth || img.width || 0;
    const height = img.naturalHeight || img.videoHeight || img.height || 0;
    if (width > maxDimension || height > maxDimension) {
      texture.dispose();
      throw new AssetError('too-large', `görsel ${width}×${height} > ${maxDimension}`, { key: 'dimension', vars: { limit: maxDimension } });
    }
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return { texture, width, height };
  }

  // ---- GLTF ------------------------------------------------------------------------------------------------------
  /** @type {Map<string, object>} */
  const gltfs = new Map();
  let kitP = null;
  let draco = null;
  /** GLTFLoader + DRACOLoader + MeshoptDecoder tembel yüklenir (Meshopt modülü içe aktarılırken wasm derler). */
  function kit() {
    kitP ??= Promise.all([
      import('three/examples/jsm/loaders/GLTFLoader.js'),
      import('three/examples/jsm/loaders/DRACOLoader.js'),
      import('three/examples/jsm/libs/meshopt_decoder.module.js'),
    ]).then(([g, d, m]) => ({ GLTFLoader: g.GLTFLoader, DRACOLoader: d.DRACOLoader, MeshoptDecoder: m.MeshoptDecoder }));
    kitP.catch(() => {
      kitP = null;
    });
    return kitP;
  }
  function dracoLoader(DRACOLoader) {
    if (!draco) {
      // Kendi LoadingManager'ı yok (varsayılan): çözücü dosyaları URL değiştiricisine takılmaz
      draco = new DRACOLoader();
      draco.setDecoderPath(`${base}${trimSlashes(c.decoders?.dracoDir ?? 'decoders/draco')}/`);
      draco.setDecoderConfig({ type: 'wasm' }); // JS yedeği kullanılmaz (ADR-0020 §5)
    }
    return draco;
  }
  function resetDraco() {
    try {
      draco?.dispose();
    } catch {
      /* işçi zaten yok */
    }
    draco = null;
  }
  const allowedUri = (u) => schemes.some((s) => String(u).toLowerCase().startsWith(s));
  async function parseGltfDefault(url) {
    let buffer;
    try {
      const res = await fetch(url);
      if (!res.ok) throw new AssetError(res.status === 404 ? 'missing' : 'decode', `GLB okunamadı (HTTP ${res.status})`);
      buffer = await res.arrayBuffer();
    } catch (err) {
      throw toAssetError(err);
    }
    scanGlb(buffer, schemes);
    const { GLTFLoader, DRACOLoader, MeshoptDecoder } = await kit();
    const manager = new LoadingManager();
    // GLB içinden yalnız data:/blob: (gömülü tampon/görsel); gerisi yükleme hatası (ADR-0020 §5)
    manager.setURLModifier((u) => {
      if (allowedUri(u)) return u;
      throw new AssetError('decode', 'GLB dışı kaynak (izinsiz URI)');
    });
    const loader = new GLTFLoader(manager);
    loader.setDRACOLoader(dracoLoader(DRACOLoader));
    loader.setMeshoptDecoder(MeshoptDecoder);
    try {
      return await withTimeout(loader.parseAsync(buffer, ''), decodeTimeoutMs, 'GLB çözme');
    } catch (err) {
      if (err?.timeout) resetDraco(); // asılı işçi: sonraki yükleme temiz başlasın
      throw toAssetError(err);
    }
  }
  const parseGltf = loaders.gltf ?? parseGltfDefault;
  async function loadGltfAsset(url) {
    try {
      const g = await parseGltf(url);
      if (!g?.scene) throw new AssetError('decode', 'GLB sahnesi yok');
      return g;
    } catch (err) {
      throw toAssetError(err);
    }
  }

  // ---- Video -----------------------------------------------------------------------------------------------------
  const openVideo = loaders.video ?? openVideoDefault;
  const makeVideoTexture = loaders.videoTexture ?? ((v) => new VideoTexture(v));

  // ---- Kiralar ---------------------------------------------------------------------------------------------------
  /** @type {Set<object>} etkin (bırakılmamış) kiralar */
  const leases = new Set();

  function rejectedLease(kind, id, owner, err) {
    const promise = Promise.reject(err);
    promise.catch(() => {});
    return { kind, id, owner, promise, release() {} };
  }

  /**
   * Bir varlığı kiralar. Dönen `promise` sonucu verir; `release()` başvuruyu bırakır (bir kez; söz çözülmeden de).
   * @param {'texture'|'video'|'gltf'} kind
   * @param {string} id varlık kimliği (sha256)
   * @param {{ owner?: string, opacity?: object }} [o]
   */
  function acquire(kind, id, { owner = null, opacity = null } = {}) {
    if (disposed) return rejectedLease(kind, id, owner, new AssetError('decode', 'assets kapatıldı'));
    if (typeof id !== 'string' || !idRe.test(id)) {
      return rejectedLease(kind, id, owner, new AssetError('missing', `geçersiz varlık kimliği: ${String(id).slice(0, 80)}`));
    }
    const lease = { kind, id, owner, released: false, promise: null, release: null };
    leases.add(lease);
    let finish = () => {};

    if (kind === 'texture') {
      const e = sharedEntry(textures, id, loadTextureAsset, (v) => v.texture.dispose());
      e.refs++;
      lease.promise = e.promise;
      finish = () => {
        if (--e.refs === 0) e.drop();
      };
    } else if (kind === 'gltf') {
      const e = sharedEntry(gltfs, id, loadGltfAsset, disposeGltf);
      e.refs++;
      let made = null;
      lease.promise = e.promise.then((g) => {
        made = cloneScene(g.scene, opacity);
        if (lease.released) for (const m of made.materials) m.dispose();
        return { scene: made.scene, animations: g.animations ?? [] };
      });
      finish = () => {
        if (made) for (const m of made.materials) m.dispose();
        made?.scene.removeFromParent();
        if (--e.refs === 0) e.drop();
      };
    } else if (kind === 'video') {
      const urlP = acquireUrl(id);
      const endUse = beginUse(id);
      lease.video = null;
      lease.texture = null;
      lease.promise = urlOrMissing(urlP)
        .then(async (url) => {
          // Açılış sürerken URL bırakılmaz (beginUse); kira bu sırada bırakıldıysa öğe URL'den ÖNCE kapatılır
          let video;
          try {
            video = await openVideo(url, { timeoutMs: videoTimeoutMs });
          } catch (err) {
            throw toAssetError(err);
          }
          if (lease.released) {
            closeVideo(video);
            return { texture: null, video, width: video.videoWidth || 0, height: video.videoHeight || 0 };
          }
          const texture = makeVideoTexture(video);
          texture.colorSpace = SRGBColorSpace;
          lease.video = video;
          lease.texture = texture;
          lease.seenVersion = texture.version;
          lease.seenTime = video.currentTime;
          lease.frameAt = 0;
          return { texture, video, width: video.videoWidth || 0, height: video.videoHeight || 0 };
        });
      lease.promise.catch(() => {}).finally(endUse); // açılış yerleşince (öğe kapandıysa kapandıktan sonra)
      finish = () => {
        closeVideo(lease.video); // önce src kaldırılır + load(), sonra URL bırakılır
        lease.texture?.dispose();
        lease.video = null;
        lease.texture = null;
        releaseUrlRef(id);
      };
    } else {
      leases.delete(lease);
      return rejectedLease(kind, id, owner, new AssetError('unsupported', `bilinmeyen varlık türü: ${kind}`));
    }

    lease.promise.catch(() => {});
    lease.release = () => {
      if (lease.released) return;
      lease.released = true;
      leases.delete(lease);
      finish();
    };
    return lease;
  }

  // ---- Düğüm durumu (S5) -----------------------------------------------------------------------------------------
  /** @type {Map<string, Readonly<{ state: string, id: string, code?: string, message?: string }>>} */
  const statuses = new Map();
  let revision = 0;
  const sameStatus = (a, b) =>
    a === b || (a && b && a.state === b.state && a.id === b.id && a.code === b.code && a.message === b.message);
  function setStatus(nodeId, s) {
    const prev = statuses.get(nodeId) ?? null;
    if (sameStatus(prev, s ?? null)) return;
    if (s) statuses.set(nodeId, Object.freeze({ ...s }));
    else statuses.delete(nodeId);
    revision++;
  }

  /** Durum iletisi: config.assets.messages[key] + { name, kind, limit, size }. */
  function messageFor(err, id, info) {
    const tpl = c.messages?.[err.key] ?? c.messages?.[err.code];
    const kind = info?.kind ?? null;
    const vars = {
      name: info?.name ?? `${id.slice(0, 8)}…`,
      kind: (kind && c.kindLabels?.[kind]) || 'Varlık',
      ...err.vars,
    };
    return tpl ? fillMessage(tpl, vars) : err.message;
  }

  /** @type {Set<object>} açık düğüm sarmalayıcıları */
  const wrappers = new Set();

  /**
   * Düğüme bağlı `ctx.assets` (köprü kurar ve düğüm silinince `dispose` eder). Her istekte düğümün durumunu yazar
   * (S5): son etkin isteğin durumu; başarısız istek bırakılsa da kimlik düğümün parametre değerlerinde kaldıkça durum
   * görünür kalır (`values`). Düğüm kapanınca kalan başvuruları ve yer tutucuları kendisi bırakır.
   * @param {string} nodeId
   * @param {object} [o]
   * @param {object} [o.opacity] ctx.opacity (TSL uniform)
   * @param {(id: string) => ({ name?: string, kind?: string, bytes?: number } | null)} [o.describe] künye (ileti için)
   * @param {() => Iterable<unknown>} [o.values] düğümün güncel parametre değerleri
   * @param {() => void} [o.onRetry] eksik varlık sonradan geldiğinde (refresh) çağrılır
   */
  function forNode(nodeId, { opacity = null, describe = null, values = null, onRetry = null } = {}) {
    /** @type {{ id: string, kind: string, lease: object, status: object }[]} */
    const recs = [];
    let sticky = null; // bırakılmış ama başarısız son istek
    const placeholders = new Set();
    let closed = false;

    const wanted = (id) => {
      if (!values) return false;
      for (const v of values()) if (v === id) return true;
      return false;
    };
    function current() {
      if (recs.length) return recs[recs.length - 1].status;
      return sticky && wanted(sticky.id) ? sticky : null;
    }
    function publish() {
      if (!closed) setStatus(nodeId, current());
    }

    function request(kind, id) {
      if (closed) return Promise.reject(new AssetError('decode', 'düğüm kapatıldı'));
      const lease = acquire(kind, id, { owner: nodeId, opacity });
      const rec = { id, kind, lease, status: { state: 'loading', id } };
      recs.push(rec);
      sticky = null;
      publish();
      return lease.promise.then(
        (v) => {
          rec.status = { state: 'ok', id };
          publish();
          return v;
        },
        (err) => {
          const e = toAssetError(err);
          const message = messageFor(e, id, describe?.(id) ?? { kind: kindOfLease[kind] });
          rec.status = { state: e.code === 'missing' ? 'missing' : 'error', id, code: e.code, message };
          // Başarısız kira kaynak tutmaz: hemen bırakılır (video URL'si dahil). Kayıt durum için kalır; operatörün
          // release(id)'si kaydı düşürür (kira bırakma tekrarlanmaz) ve durum kimlik değerde kaldıkça görünür.
          lease.release();
          publish();
          throw new AssetError(e.code, message, { key: e.key, vars: e.vars, cause: err });
        },
      );
    }

    /** Kaydı düşürür, kirasını bırakır; başarısızsa durumu kalıcı (sticky) tutar. */
    function drop(i) {
      const [rec] = recs.splice(i, 1);
      rec.lease.release();
      if (rec.status.state === 'missing' || rec.status.state === 'error') sticky = rec.status;
    }

    const api = Object.freeze({
      font: (id) => font(id),
      /** @returns {Promise<{ texture, width, height }>} paylaşımlı, başvuru sayımlı, SRGB */
      texture: (id) => request('texture', id),
      /** @returns {Promise<{ texture, video, width, height }>} düğüme özel <video>, oynatma başlamış */
      video: (id) => request('video', id),
      /** @returns {Promise<{ scene, animations }>} klon; materyaller düğüme özel NodeMaterial, opaklık × ctx.opacity */
      gltf: (id) => request('gltf', id),
      /** Bu düğümün `id` için en eski etkin isteğini bırakır (söz çözülmeden de). */
      release(id) {
        const i = recs.findIndex((r) => r.id === id);
        if (i < 0) return;
        drop(i);
        publish();
      },
      /**
       * Yüklenen varlık operatörde kullanılamadı (örn. boş model): durum `error` ('decode' iletisi) ve kira bırakılır.
       * `release(id)` yerine çağrılır (ikisi birden gerekmez; sonradan release boş işlemdir).
       */
      fail(id, err) {
        let i = -1;
        for (let k = recs.length - 1; k >= 0; k--) if (recs[k].id === id) { i = k; break; }
        if (i < 0) return;
        const rec = recs[i];
        const e = err instanceof AssetError ? err : new AssetError('decode', String(err?.message ?? err ?? ''), { cause: err });
        rec.status = { state: 'error', id, code: e.code, message: messageFor(e, id, describe?.(id) ?? { kind: kindOfLease[rec.kind] }) };
        drop(i);
        publish();
      },
      /** Çerçeve + çapraz (config.assets.placeholder), opaklık × ctx.opacity; `setSize(w, h)`, `dispose()`. */
      placeholder({ width, height } = {}) {
        const fallbackH = 1;
        const h = Number.isFinite(height) && height > 0 ? height : fallbackH;
        const w = Number.isFinite(width) && width > 0 ? width : h * (c.placeholder?.aspect ?? 16 / 9);
        const mesh = createPlaceholder({ width: w, height: h, config: c.placeholder, opacity });
        const own = mesh.dispose;
        mesh.dispose = () => {
          placeholders.delete(mesh);
          own();
        };
        if (!closed) placeholders.add(mesh);
        return mesh;
      },
    });

    const wrapper = {
      api,
      nodeId,
      /** Parametre değişti: kalıcı hata durumunun görünürlüğü yeniden hesaplanır. */
      sync: publish,
      /** Eksik varlık şimdi var: son durumu 'missing' ve kimliği listede ise onRetry. */
      retryIfMissing(ids) {
        const s = closed ? null : current();
        if (s && s.state === 'missing' && ids.has(s.id)) onRetry?.();
      },
      dispose() {
        if (closed) return;
        for (const r of recs.splice(0)) r.lease.release();
        for (const p of [...placeholders]) p.dispose();
        sticky = null;
        setStatus(nodeId, null);
        closed = true;
        wrappers.delete(wrapper);
      },
    };
    wrappers.add(wrapper);
    return wrapper;
  }

  // ---- Font (F6a) ------------------------------------------------------------------------------------------------
  /**
   * MSDF font atlası: BMFont JSON + PNG dokusu. Aynı kimlik önbellekten döner; hata önbelleğe girmez.
   * @param {string} id atlas adı (public/fonts/msdf/<id>.{json,png}), örn. 'manrope-700'
   * @returns {Promise<{ id: string, font: object, texture: import('three').Texture }>}
   */
  function font(id) {
    if (disposed) return Promise.reject(new Error('assets kapatıldı'));
    if (typeof id !== 'string' || !fontIdRe.test(id)) return Promise.reject(new TypeError(`geçersiz font kimliği: ${String(id)}`));
    let p = fonts.get(id);
    if (!p) {
      const url = `${base}${trimSlashes(c.fontDir)}/${id}`;
      p = Promise.all([json(`${url}.json`), png(`${url}.png`)]).then(([f, texture]) => {
        // MSDF kanalları veri: renk dönüşümü yok (median(r,g,b) doğrusal okunmalı)
        texture.colorSpace = NoColorSpace;
        texture.needsUpdate = true;
        if (disposed) texture.dispose();
        else loaded.add(id);
        return { id, font: f, texture };
      });
      p.catch(() => fonts.delete(id));
      fonts.set(id, p);
    }
    return p;
  }

  const api = {
    font,
    acquire,
    forNode,
    /** Uygulama içi model (ctx.builtin.gltf; GLTFLoader yalnız burada, K40): ayrıştırılmış, önbelleksiz, sahibi dispose eder. */
    builtinGltf: (url) => loadGltfAsset(url),

    /** Yüklenmiş font kimlikleri (test/stats). */
    get loadedFonts() {
      return [...loaded];
    },

    /** Düğümün varlık durumu (S5) ya da null. */
    status(nodeId) {
      return statuses.get(nodeId) ?? null;
    },
    /** Her durum değişiminde artar (paneller ui.tick'te karşılaştırır). */
    get revision() {
      return revision;
    },

    /**
     * Eksik varlıklar artık depoda (içe aktarma sonrası): durumu 'missing' olup kimliği listede olan düğümler
     * yeniden kurulur (köprünün onRetry'ı). Aynı içerik = aynı kimlik → yeniden bağlama komutu gerekmez (ADR-0020 §10).
     * @param {string|string[]} ids
     */
    refresh(ids) {
      // Boş çözülmüş URL önbelleği acquireUrl'de zaten yeniden sorulur (u.empty)
      const set = new Set(Array.isArray(ids) ? ids : [ids]);
      for (const w of [...wrappers]) w.retryIfMissing(set);
    },

    /**
     * Kare başı (render döngüsü): requestVideoFrameCallback gelmeyen videolarda (belge dışı öğe vb.) yedek doku
     * güncellemesi. Video sayısı kadar sabit iş.
     * @param {number} nowMs
     */
    tick(nowMs) {
      for (const l of leases) {
        if (l.kind !== 'video' || !l.texture || !l.video) continue;
        const v = l.video;
        const t = l.texture;
        if (t.version !== l.seenVersion) {
          l.seenVersion = t.version;
          l.frameAt = nowMs;
          l.seenTime = v.currentTime;
          continue;
        }
        if (nowMs - l.frameAt < frameFallbackMs || v.readyState < 2 || v.currentTime === l.seenTime) continue;
        l.seenTime = v.currentTime;
        t.needsUpdate = true;
        l.seenVersion = t.version;
      }
    },

    /** Kaynak sayaçları (K39): paylaşımlı doku, etkin video, gltf ayrıştırma, etkin kira, URL. */
    stats() {
      let videos = 0;
      for (const l of leases) if (l.kind === 'video') videos++;
      return { textures: textures.size, videos, gltf: gltfs.size, refs: leases.size, urls: urls.size };
    },

    /** Düğümün son etkin videosunun oynatma bilgisi (test kancası) ya da null. */
    videoInfo(nodeId) {
      let last = null;
      for (const l of leases) if (l.kind === 'video' && l.owner === nodeId && l.video) last = l;
      if (!last) return null;
      const v = last.video;
      return {
        id: last.id,
        currentTime: v.currentTime,
        duration: v.duration,
        paused: v.paused,
        playbackRate: v.playbackRate,
        readyState: v.readyState,
        loop: v.loop,
        muted: v.muted,
        width: v.videoWidth,
        height: v.videoHeight,
        frames: last.texture?.version ?? 0, // her yeni kare needsUpdate → version++
      };
    },

    /** Tüm önbelleği ve kiraları bırakır. Renderer kapanırken çağrılır; sonrasında yükleyiciler reddeder. */
    async dispose() {
      disposed = true;
      for (const w of [...wrappers]) w.dispose();
      for (const l of [...leases]) l.release();
      for (const e of [...textures.values(), ...gltfs.values()]) e.drop();
      statuses.clear();
      resetDraco();
      const all = [...fonts.values()];
      fonts.clear();
      loaded.clear();
      for (const p of all) (await p.catch(() => null))?.texture.dispose();
    },
  };
  return api;
}
