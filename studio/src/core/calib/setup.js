// setup.js: kurulum ayarı (kullanıcı ayarı, proje dosyasına girmez; ADR-0023). Saf: three/DOM/platform yok; saklama `main.js`'te
// enjekte edilen `settings` ile (anahtar `config.setup.settingsKey`), burası yalnız şema, doğrulama ve dışa/içe aktarma metni.
//
// Biçim (sürüm 1; `format` ve `version` zorunlu: başka dosya, ör. eski kalibrasyon JSON'u, kurulum sayılmaz): { format: 'studyo.kurulum', version: 1, camera { deviceId }, segmentation { model, maskLo, maskHi, emaAlpha,
//   brightness, contrast, crop { enabled, margin, minSize, smooth, edgePx } }, calibration | null, latencyMs | null }.
// `calibration` bölümü `Calibration.toJSON()` biçimidir (H yok: `Calibration.fromJSON` noktalardan yeniden hesaplar; dosyadaki H,
// ör. eski uygulamadan, bilinmeyen alan olarak atılır). Eksik bölüm varsayılana düşer; bozuk bölüm ya da sürüm → yok sayılır
// (`readSetup`: varsayılan + uyarı metni). Doğrulama: noktalar sonlu ve [0,1] içinde, ≥ minPairs, çözüm tekil değil,
// otomatikte errorPx ≤ `calibration.auto.maxErrorPx`.
// İsteğe bağlı `projector: { displayId }` (F8b2 T25a; sihirbazın seçtiği projektör ekranı, tam sayı kimlik): sürüm 1 kalır; yoksa varsayılan
// kurulumda ALAN YOKTUR, bozuksa yok sayılır (diğer bölümler korunur); varsa yazma/dışa aktarmada korunur.

import * as v from 'valibot';
import { runSchema } from '../graph/schema.js';
import { solveHomography } from './homography.js';

const num = v.pipe(v.number(), v.finite());
const nonneg = v.pipe(num, v.minValue(0));
const unit = v.pipe(num, v.minValue(0), v.maxValue(1));
const fraction = v.pipe(num, v.gtValue(0), v.maxValue(1)); // (0, 1]
const positive = v.pipe(num, v.gtValue(0));
const size = v.object({ w: nonneg, h: nonneg });

/** Varsayılan kurulum (config'ten): kamera varsayılan, segmentasyon/eşik eski değerler, kalibrasyon ve gecikme yok. */
export function defaultSetup(config) {
  const S = config.inputs.vision.segmentation;
  return {
    format: config.setup.format,
    version: config.setup.version,
    camera: { deviceId: null },
    segmentation: {
      model: S.model,
      maskLo: config.mask.lo,
      maskHi: config.mask.hi,
      emaAlpha: config.mask.emaAlpha,
      brightness: S.brightness,
      contrast: S.contrast,
      crop: { ...S.crop },
    },
    calibration: null,
    latencyMs: null,
  };
}

/** Kurulum şeması (valibot). Çıktı normalleşmiştir: eksik bölüm varsayılan, bilinmeyen alan atılmış, `format` ve `version` yazılı. */
export function createSetupSchema(config) {
  const C = config.calibration;
  const defaults = () => defaultSetup(config);

  const camera = v.object({ deviceId: v.nullable(v.pipe(v.string(), v.minLength(1))) });
  const segmentation = v.pipe(
    v.object({
      model: v.pipe(v.string(), v.minLength(1)),
      maskLo: unit,
      maskHi: unit,
      emaAlpha: fraction,
      brightness: positive,
      contrast: positive,
      crop: v.object({ enabled: v.boolean(), margin: nonneg, minSize: fraction, smooth: fraction, edgePx: nonneg }),
    }),
    v.check((s) => s.maskLo < s.maskHi, 'maskLo, maskHi\'den küçük olmalı'),
  );

  const projector = v.object({ displayId: v.pipe(v.number(), v.integer(), v.minValue(0)) });
  const points = v.array(v.tuple([unit, unit]));
  const calibration = v.pipe(
    v.object({
      version: v.literal(1, 'kalibrasyon sürümü 1 olmalı'),
      proj: points,
      cam: points,
      nudge: v.optional(
        v.object({ x: num, y: num, scale: v.pipe(num, v.minValue(C.nudge.scaleMin)) }),
        () => ({ x: 0, y: 0, scale: 1 }),
      ),
      errorPx: v.optional(nonneg, 0),
      screen: size,
      camSize: size,
      method: v.picklist(['manuel', 'otomatik', 'dosya']),
      date: v.optional(v.string(), ''),
    }),
    v.check((c) => c.proj.length === c.cam.length, 'proj ve cam aynı sayıda nokta içermeli'),
    v.check((c) => c.proj.length >= C.minPairs, `en az ${C.minPairs} nokta çifti gerekli`),
    v.check((c) => solveHomography(c.proj, c.cam, C.singularRelDet) !== null, 'kalibrasyon noktaları dejenere'),
    v.check((c) => c.method !== 'otomatik' || c.errorPx <= C.auto.maxErrorPx, `otomatik kalibrasyon hatası ${C.auto.maxErrorPx} px'i aşıyor`),
  );

  return v.pipe(
    v.object({
      format: v.literal(config.setup.format, 'Playground kurulum ayarı değil'),
      version: v.literal(config.setup.version, `kurulum sürümü ${config.setup.version} olmalı`),
      camera: v.optional(camera, () => defaults().camera),
      segmentation: v.optional(segmentation, () => defaults().segmentation),
      calibration: v.optional(v.nullable(calibration), null),
      latencyMs: v.optional(v.nullable(nonneg), null),
      projector: v.fallback(v.optional(projector), undefined), // bozuk bölüm yok sayılır
    }),
    v.transform((s) => ({
      format: config.setup.format,
      version: config.setup.version,
      camera: s.camera,
      segmentation: s.segmentation,
      calibration: s.calibration,
      latencyMs: s.latencyMs,
      ...(s.projector ? { projector: { displayId: s.projector.displayId } } : {}),
    })),
  );
}

const schemas = new WeakMap(); // config nesnesi başına tek şema
function schemaFor(config) {
  let s = schemas.get(config);
  if (!s) schemas.set(config, (s = createSetupSchema(config)));
  return s;
}

/** Kısmi bölümleri varsayılanın üstüne bindirir (bölüm başına yüzeysel; `segmentation.crop` dahil). Doğrulamaz. */
export function makeSetup(parts, config) {
  const d = defaultSetup(config);
  const seg = parts?.segmentation;
  return {
    ...d,
    ...parts,
    format: d.format,
    version: d.version,
    camera: { ...d.camera, ...parts?.camera },
    segmentation: { ...d.segmentation, ...seg, crop: { ...d.segmentation.crop, ...seg?.crop } },
  };
}

/**
 * Değeri doğrular (ayar deposundan ya da içe aktarılan JSON'dan).
 * @returns {{ ok: true, value: object } | { ok: false, errors: Array<{ code: string, message: string, path: string }> }}
 */
export function parseSetup(value, config) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    return { ok: false, errors: [{ code: 'invalid', message: 'nesne bekleniyordu', path: '' }] };
  }
  return runSchema(schemaFor(config), value, 'invalid');
}

/**
 * Ayar deposundan okunan ham değer → kullanılacak kurulum. Yok (null/undefined) → varsayılan, uyarı yok;
 * bozuk/uyumsuz → varsayılan + tek uyarı metni (çağıran `notify` ile gösterir). Bozuk değer SİLİNMEZ (sonraki kayıt onarır).
 * @returns {{ setup: object, warning: string|null }}
 */
export function readSetup(raw, config) {
  if (raw === null || raw === undefined) return { setup: defaultSetup(config), warning: null };
  const r = parseSetup(raw, config);
  if (r.ok) return { setup: r.value, warning: null };
  const e = r.errors[0];
  return { setup: defaultSetup(config), warning: `Kurulum ayarı okunamadı, varsayılan kullanılıyor: ${e.path ? `${e.path}: ` : ''}${e.message}` };
}

/** Dışa aktarma metni: kanonik sıra, UTF-8 JSON, 2 boşluk girinti, sonda "\n". `setup` doğrulanmış (parseSetup/makeSetup) olmalı. */
export function exportSetupText(setup, config) {
  const o = {
    format: config.setup.format,
    version: config.setup.version,
    camera: setup.camera,
    segmentation: setup.segmentation,
    calibration: setup.calibration ?? null,
    latencyMs: setup.latencyMs ?? null,
    ...(setup.projector ? { projector: setup.projector } : {}),
  };
  return `${JSON.stringify(o, null, 2)}\n`;
}

/**
 * İçe aktarma metni → { ok: true, value } | { ok: false, errors }. Boyut sınırı `config.setup.maxBytes` (UTF-8 bayt), sonra JSON, sonra şema.
 * Başarılı `value` normalleşmiştir; kalibrasyon yüklemede `Calibration.fromJSON(value.calibration)` H'yi yeniden hesaplar.
 */
export function importSetupText(text, config) {
  if (typeof text !== 'string') return { ok: false, errors: [{ code: 'invalid', message: 'metin bekleniyordu', path: '' }] };
  if (new TextEncoder().encode(text).length > config.setup.maxBytes) {
    return { ok: false, errors: [{ code: 'too-large', message: `dosya çok büyük (en çok ${config.setup.maxBytes} bayt)`, path: '' }] };
  }
  let value;
  try {
    value = JSON.parse(text);
  } catch (err) {
    return { ok: false, errors: [{ code: 'parse', message: `JSON okunamadı: ${err.message}`, path: '' }] };
  }
  return parseSetup(value, config);
}
