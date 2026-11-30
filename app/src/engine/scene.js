// scene.js — sahne = aktif katmanlar (sıra, açık/kapalı, opaklık, parametreler) + platform önizleme/maske ayarları.
// Son işlem (bloom vb.) ayarları da sahneye girer (v3; eski kayıtlarda yoksa varsayılan).
// Her değişiklikte localStorage'a (gecikmeli) yazılır; JSON olarak dışa/içe aktarılır.
// Yüz koruma AÇIK/KAPALI bilgisi kaydedilmez: açılışta her zaman açık (göz güvenliği). Kamera/model ayrı anahtarlarda.

import { config } from '../config.js';
import { assignDeep, clone } from './params.js';

const PLATFORM_KEYS = ['view', 'mirror', 'desaturate', 'gain', 'ambient', 'checkVideo', 'brightness', 'contrast', 'emaAlpha', 'invert', 'maskLo', 'maskHi'];
const FACE_KEYS = ['dim', 'scaleX', 'aspectY', 'spawnMargin'];
// Yüz ayarları panelden doğrudan config.face'e yazılır; varsayılanlar modül yüklenirken saklanır.
const FACE_DEFAULTS = Object.fromEntries(FACE_KEYS.map((k) => [k, config.face[k]]));

const platformDefaults = () => ({
  view: config.preview.view,
  mirror: config.preview.mirror,
  desaturate: config.preview.desaturate,
  gain: config.preview.gain,
  ambient: config.preview.ambient,
  checkVideo: config.calibration.checkVideo,
  brightness: config.input.brightness,
  contrast: config.input.contrast,
  emaAlpha: config.mask.emaAlpha,
  invert: config.mask.invert,
  maskLo: config.mask.lo,
  maskHi: config.mask.hi,
});

export class SceneStore {
  #timer = 0;
  #loading = false;

  /** @param {import('./engine.js').Engine} engine */
  constructor(engine) {
    this.engine = engine;
    engine.on('params', () => this.schedule());
    engine.on('layers', () => this.schedule());
  }

  snapshot() {
    const e = this.engine;
    const pick = (o, keys) => Object.fromEntries(keys.map((k) => [k, o[k]]));
    return {
      app: 'gommage-projection',
      version: 3,
      date: new Date().toISOString(),
      platform: pick(e.params, PLATFORM_KEYS),
      face: pick(config.face, FACE_KEYS),
      postfx: clone(e.postfx.params),
      layers: e.layers.serialize(),
    };
  }

  schedule() {
    if (this.#loading) return;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.save(), config.scene.saveDelayMs);
  }

  save() {
    try {
      localStorage.setItem(config.scene.storageKey, JSON.stringify(this.snapshot()));
    } catch {
      /* yok say */
    }
  }

  load() {
    try {
      const s = localStorage.getItem(config.scene.storageKey);
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  }

  /** Sahneyi uygular: platform ayarları + katmanlar baştan kurulur. */
  async apply(data) {
    const e = this.engine;
    this.#loading = true;
    try {
      if (data?.platform) {
        // v1 kayıtları eski varsayılan desatürasyonu (0.85, siyah-beyaz önizleme) taşır → yeni varsayılan kullanılsın.
        const skip = (data.version ?? 1) < 2 ? ['desaturate'] : [];
        for (const k of PLATFORM_KEYS) {
          if (skip.includes(k)) continue;
          if (k in data.platform && typeof data.platform[k] === typeof e.params[k]) e.params[k] = data.platform[k];
        }
      }
      if (data?.face) assignDeep(config.face, pickKnown(data.face, FACE_KEYS));
      // ADR-0006: kayıttaki dim yüz korumayı zayıflatamaz (geçersizse varsayılan, sonra [dimMin, 1]).
      const dim = Number.isFinite(config.face.dim) ? config.face.dim : FACE_DEFAULTS.dim;
      config.face.dim = Math.min(1, Math.max(config.face.dimMin, dim));
      // Son işlem: önce varsayılan, sonra kayıttaki (eski kayıtta alan yoksa varsayılan kalır)
      assignDeep(e.postfx.params, clone(config.postfx));
      if (data?.postfx && typeof data.postfx === 'object') assignDeep(e.postfx.params, data.postfx);
      e.postfx.apply();
      e.params.frozen = false;
      e.applyParams();
      e.layers.clear();
      const layers = Array.isArray(data?.layers) ? data.layers : config.scene.defaultLayers.map((id) => ({ id }));
      for (const l of layers) await e.layers.add(l.id, l);
    } finally {
      this.#loading = false;
    }
    e.emit('params');
    e.emit('layers');
    this.save();
  }

  async restoreOrDefault() {
    await this.apply(this.load() ?? {});
  }

  /** Her şeyi varsayılana döndürür: platform ayarları, yüz koruma ayarları, varsayılan katmanlar. */
  async resetAll() {
    await this.apply({ platform: platformDefaults(), face: FACE_DEFAULTS, layers: config.scene.defaultLayers.map((id) => ({ id })) });
  }

  download() {
    const blob = new Blob([JSON.stringify(this.snapshot(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'sahne.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  upload() {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'application/json,.json';
      input.onchange = async () => {
        try {
          const f = input.files?.[0];
          if (!f) return resolve(false);
          const data = JSON.parse(await f.text());
          if (!data || !Array.isArray(data.layers)) throw new Error('Geçersiz sahne dosyası');
          await this.apply(data);
          resolve(true);
        } catch (e) {
          reject(e);
        }
      };
      input.click();
    });
  }
}

function pickKnown(o, keys) {
  return Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
}
