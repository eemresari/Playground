// bodySources.js: görsel kaynaklı beden maskesi kayıt defteri (F9b-4 T79, ADR-0027). Bir görsel düğümü, `bodyView` görünümlerine
// KAYNAK olur (kaynak arayüzü: bodyView.js başı). Görsel düğümü başına tek kaynak tutulur (kimlik: düğüm kimliği → varlık kimliği
// `assetId`); aynı düğüme bakan tüm görünümler aynı kaynağı paylaşır. Alan (maske + uzaklık + R8 dokular) YALNIZ varlık değişince
// bir kez üretilir; dönüşüm (x, y, height, rotation) kare başına yalnız H/Hinv hesabıdır (alan yeniden üretilmez).
//
// Durum (`status(viewId)`): 'ready' (alan hazır) | 'loading' (kira/piksel okuma sürüyor; boş maske) | 'missing' (varlık boş/çözülemedi/
// okunamadı; boş maske, kameraya dönülmez, entry başına tek uyarı). 'camera' durumunu gövde (body.js) kendisi bildirir.
// Yaşam döngüsü: görünüm `use` ile kaynağa bağlanır, `drop` ile ayrılır; son görünüm ayrılınca `disposeDelayMs` sonra varlık kirası +
// GPU dokuları bırakılır (arada yeniden kullanılırsa iptal). Piksel okuma: varlık kirası (`assets.acquire('texture', id)`) →
// `texture.image` (HTMLImageElement/ImageBitmap/canvas; drawImage hepsini alır) → `rasterizeImage` (küçültme).
// Saf mantık bodyImage.js'te; bu dosya zamanlama/kira/önbellek ve doku sahipliğidir. Yüz koruma burada YOKTUR (platform, son geçiş).

import { createField } from './bodyFields.js';
import { rasterizeImage, buildImageField, imageHomography, fitSize } from './bodyImage.js';

/**
 * Büyük görseli `maxSide`'a eşzamansız küçültür (`createImageBitmap` resize: çözme + ölçekleme ana iş parçacığı dışında; 4K
 * görselde eşzamanlı `drawImage` tek kareye sığmıyordu, E155). Ortamda yoksa ya da küçültme gerekmiyorsa görselin kendisi döner.
 * `premultiplyAlpha: 'none'`: parlaklık yolu için renkler alfa ile çarpılmaz (bodyImage `alfa × parlaklık` kendisi yapar).
 */
function prepareImage(img, cfg) {
  if (typeof createImageBitmap !== 'function') return img;
  const w = img.naturalWidth || img.width || 1;
  const h = img.naturalHeight || img.height || 1;
  const { width, height } = fitSize(w, h, cfg.maxSide);
  if (width === w && height === h) return img;
  return createImageBitmap(img, { resizeWidth: width, resizeHeight: height, resizeQuality: 'medium', premultiplyAlpha: 'none' });
}

const IDENTITY = Object.freeze([1, 0, 0, 0, 1, 0, 0, 0, 1]);
// Geçersiz dönüşümde (height/aspect/outAspect ≤ 0 ...): her projektör noktasını maske uv'sinin [0,1] dışına (2,2) atan H →
// görünümün `inside`'ı 0 olur (ışık 0; birim matris tam kare ışık verirdi). Alan yeniden üretilmez, geçerli değere dönünce geri gelir.
const REJECT = Object.freeze([0, 0, 2, 0, 0, 2, 0, 0, 1]);

// Boş kaynak (yükleniyor/eksik): tek paylaşılan 1x1 sıfır maske; diziler yazılmaz.
const EMPTY_MASK = Object.freeze({
  width: 1,
  height: 1,
  cpu: new Float32Array(1),
  bytes: new Uint8Array(1),
  version: 0,
  hasMask: false,
  bbox: Object.freeze({ empty: true, x0: 0, y0: 0, x1: 1, y1: 1 }),
});
const EMPTY_DIST = Object.freeze({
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
});

/**
 * Görsel kaynak tanımı (gövdeye `setNodes` girdisinde verilir):
 * @typedef {{ kind: 'image', nodeId: string, assetId: string, x: number, y: number, height: number, rotation?: number }} ImageSourceSpec
 */

/**
 * @param {object} o
 * @param {object} o.config platform config (`bodySource`, `mask`, `distanceField`)
 * @param {{ acquire: (kind: string, id: string, o?: object) => { promise: Promise<{ texture: { image: any } }>, release: () => void } } | null} [o.assets]
 *   varlık kirası (render/assets.js `acquire`); yoksa her görsel 'missing'
 * @param {() => number} o.outAspect çıktı en-boyu (dönüşüm hesabı için)
 * @param {(level: string, msg: string) => void} [o.notify] kullanıcıya uyarı (missing: entry başına tek)
 * @param {(fn: () => void, ms: number) => any} [o.schedule] zamanlayıcı (testte enjekte)
 * @param {(t: any) => void} [o.cancel]
 * @param {() => number} [o.now] ms saati (lastBuildMs ölçümü; testte sahte)
 * @param {(img: any, cfg: object) => { data: ArrayLike<number>, width: number, height: number }} [o.rasterize] piksel okuma (testte sahte)
 * @param {(img: any, cfg: object) => any} [o.prepare] eşzamansız ön küçültme (Promise<ImageBitmap>) ya da görselin kendisi (eşzamanlı yol)
 * @param {(rgba: object, config: object, o: { thr: number }) => { mask: object, dist: object, aspect: number }} [o.build] alan üretimi (testte sahte)
 */
export function createBodySources({
  config,
  assets = null,
  outAspect,
  notify = (level, msg) => console.warn(msg),
  schedule = (fn, ms) => setTimeout(fn, ms),
  cancel = (t) => clearTimeout(t),
  now = () => performance.now(),
  rasterize = (img, cfg) => rasterizeImage(img, cfg),
  prepare = prepareImage,
  build = buildImageField,
}) {
  const delayMs = config.mask.disposeDelayMs;
  const thr = (config.mask.lo + config.mask.hi) / 2;
  const entries = new Map(); // görsel düğüm kimliği → entry
  const viewers = new Map(); // görünüm kimliği → entry (bir görünüm en çok bir kaynak kullanır)
  let disposed = false;
  let builds = 0;
  let lastBuildMs = 0;

  function makeEntry(nodeId) {
    const e = {
      nodeId,
      assetId: null,
      state: 'missing',
      warned: false,
      gen: 0,
      lease: null,
      field: null, // { mask, dist, aspect }
      viewers: new Set(),
      params: { x: 0, y: 0, height: 1, rotation: 0 },
      hKey: null,
      hv: { H: REJECT, Hinv: IDENTITY },
      dropTimer: null,
      maskField: createField(schedule, delayMs),
      distField: createField(schedule, delayMs),
      distOutField: createField(schedule, delayMs),
      source: null,
    };
    const transform = () => {
      const p = e.params;
      const a = e.field?.aspect ?? 1;
      const oa = outAspect();
      const k = e.hKey;
      if (!k || k[0] !== p.x || k[1] !== p.y || k[2] !== p.height || k[3] !== p.rotation || k[4] !== a || k[5] !== oa) {
        e.hKey = [p.x, p.y, p.height, p.rotation, a, oa];
        e.hv = imageHomography({ x: p.x, y: p.y, height: p.height, rotation: p.rotation, aspect: a }, oa);
      }
      return e.hv;
    };
    e.source = Object.freeze({
      kind: 'image',
      nodeId,
      mask: () => e.field?.mask ?? EMPTY_MASK,
      dist: () => e.field?.dist ?? EMPTY_DIST,
      H: () => {
        const t = transform();
        return t.valid ? t.H : REJECT;
      },
      Hinv: () => transform().Hinv,
      aspect: () => e.field?.aspect ?? 1,
      faceEllipse: () => null, // görselde kamera yüzü yok
      textures: () => ({ mask: e.maskField.texture, dist: e.distField.texture, distOut: e.distOutField.texture }),
    });
    return e;
  }

  function warnMissing(e, why) {
    if (e.warned) return;
    e.warned = true;
    notify('warn', `Beden maskesi görseli kullanılamıyor (${e.nodeId}): ${why}. Boş maske kullanılıyor.`);
  }

  function clearField(e) {
    if (!e.field) return;
    e.field = null;
    // boş 1×1 dokular: eski büyük dokular gecikmeli bırakılır (createField.sync)
    e.maskField.sync(1, 1, EMPTY_MASK.bytes, 0);
    e.distField.sync(1, 1, EMPTY_DIST.bytes, 0);
    e.distOutField.sync(1, 1, EMPTY_DIST.outBytes, 0);
  }

  function releaseLease(e) {
    e.gen++; // uçuştaki okuma sonucu atılır
    e.lease?.release();
    e.lease = null;
  }

  /** Varlığı kirala + piksel oku + alan üret. Sonuç gen kontrolüyle uygulanır. */
  function load(e) {
    releaseLease(e);
    clearField(e);
    if (!e.assetId) {
      e.state = 'missing';
      warnMissing(e, 'görsel seçilmemiş');
      return;
    }
    if (!assets?.acquire) {
      e.state = 'missing';
      warnMissing(e, 'varlık yükleyicisi yok');
      return;
    }
    e.state = 'loading';
    e.warned = false;
    const gen = e.gen;
    let lease;
    try {
      lease = assets.acquire('texture', e.assetId, { owner: e.nodeId });
    } catch (err) {
      e.state = 'missing';
      warnMissing(e, err?.message ?? String(err));
      return;
    }
    e.lease = lease;
    lease.promise.then(
      (res) => {
        if (disposed || e.gen !== gen) return;
        const img = res?.texture?.image;
        // Ön küçültme (eşzamansız, ana iş parçacığı dışında): büyük görselin çözülmesi/küçültülmesi kareyi bloklamaz.
        // Başarısızsa özgün görselle eşzamanlı yola düşülür.
        let pre = img;
        if (img) {
          try {
            pre = prepare(img, config.bodySource);
          } catch {
            pre = img;
          }
        }
        if (pre && pre !== img && typeof pre.then === 'function') {
          pre.then(
            (small) => finish(small ?? img, small !== img),
            () => finish(img, false),
          );
        } else {
          finish(pre, false);
        }
      },
      (err) => {
        if (disposed || e.gen !== gen) return;
        e.state = 'missing';
        warnMissing(e, err?.message ?? String(err));
      },
    );

    /** Piksel okuma + alan üretimi (ana iş parçacığı; `lastBuildMs` bu kısmı ölçer). `owned`: ön küçültme bitmap'i kapatılır. */
    function finish(img, owned) {
      try {
        if (disposed || e.gen !== gen) return;
        try {
          if (!img) throw new Error('görsel verisi yok');
          const t0 = now();
          const rgba = rasterize(img, config.bodySource);
          const f = build(rgba, config, { thr });
          e.field = { mask: f.mask, dist: f.dist, aspect: f.aspect };
          e.maskField.sync(f.mask.width, f.mask.height, f.mask.bytes, f.mask.version);
          e.distField.sync(f.dist.width, f.dist.height, f.dist.bytes, 1);
          e.distOutField.sync(f.dist.width, f.dist.height, f.dist.outBytes, 1);
          e.hKey = null;
          e.state = 'ready';
          builds++;
          lastBuildMs = now() - t0;
        } catch (err) {
          clearField(e);
          e.state = 'missing';
          warnMissing(e, err?.message ?? String(err));
        }
      } finally {
        if (owned) img?.close?.();
      }
    }
  }

  function disposeEntry(e) {
    if (e.dropTimer != null) cancel(e.dropTimer);
    e.dropTimer = null;
    releaseLease(e);
    e.field = null;
    e.maskField.dispose(cancel);
    e.distField.dispose(cancel);
    e.distOutField.dispose(cancel);
    e.state = 'missing';
    entries.delete(e.nodeId);
  }

  function detach(viewId) {
    const e = viewers.get(viewId);
    if (!e) return;
    viewers.delete(viewId);
    e.viewers.delete(viewId);
    if (e.viewers.size === 0 && !disposed && e.dropTimer == null) {
      e.dropTimer = schedule(() => {
        e.dropTimer = null;
        if (e.viewers.size === 0) disposeEntry(e);
      }, delayMs);
    }
  }

  return {
    /**
     * Görünüme görsel kaynağı verir (görsel düğümü başına tek kaynak, paylaşımlı). Her çağrı dönüşümü günceller (ucuz);
     * `assetId` değişince alan yeniden üretilir. Aynı görünüm başka düğüme geçerse eski kaynaktan ayrılır.
     * @param {string} viewId görünüm sahibi düğüm kimliği
     * @param {ImageSourceSpec} spec
     * @returns {object} kaynak (bodyView kaynak arayüzü)
     */
    use(viewId, spec) {
      if (disposed) throw new Error('bodySources kapatıldı.');
      const prev = viewers.get(viewId);
      let e = entries.get(spec.nodeId);
      if (prev && prev !== e) detach(viewId);
      if (!e) {
        e = makeEntry(spec.nodeId);
        entries.set(spec.nodeId, e);
        e.assetId = spec.assetId || '';
        e.params = { x: spec.x, y: spec.y, height: spec.height, rotation: spec.rotation ?? 0 };
        e.viewers.add(viewId);
        viewers.set(viewId, e);
        load(e);
        return e.source;
      }
      if (e.dropTimer != null) {
        cancel(e.dropTimer);
        e.dropTimer = null;
      }
      e.viewers.add(viewId);
      viewers.set(viewId, e);
      const p = e.params;
      p.x = spec.x;
      p.y = spec.y;
      p.height = spec.height;
      p.rotation = spec.rotation ?? 0;
      const id = spec.assetId || '';
      if (id !== e.assetId) {
        e.assetId = id;
        load(e);
      }
      return e.source;
    },
    /** Görünümü kaynağından ayırır (görünüm kameraya döndü/kalktı); son görünümse bırakma zamanlanır. */
    drop(viewId) {
      detach(viewId);
    },
    /** Görünümün kaynak durumu: 'ready' | 'loading' | 'missing' | null (görsel kaynağı kullanmıyor). */
    status(viewId) {
      return viewers.get(viewId)?.state ?? null;
    },
    /** Teşhis/test: count = canlı kaynak sayısı, lastBuildMs = son maske+uzaklık üretimi süresi (ms; ölçüm kare/yazma dahil). */
    stats() {
      return { entries: entries.size, viewers: viewers.size, builds, count: entries.size, lastBuildMs };
    },
    dispose() {
      if (disposed) return;
      for (const e of [...entries.values()]) disposeEntry(e);
      viewers.clear();
      disposed = true;
    },
  };
}
