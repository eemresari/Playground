// SceneStore: motor taklidi ile (Engine DOM/GPU ister). Yüz koruma (ADR-0006/1) ve sahne sözleşmesi sınanır.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { SceneStore } from '../../src/engine/scene.js';
import { config } from '../../src/config.js';
import { makeStorage } from './_helpers.js';

const FACE_SNAPSHOT = structuredClone(config.face);
const POSTFX_DEFAULT = structuredClone(config.postfx);

function fakeEngine() {
  const handlers = {};
  const added = [];
  const e = {
    params: {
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
      frozen: true,
    },
    postfx: { params: structuredClone(config.postfx), apply: vi.fn() },
    layers: {
      clear: vi.fn(() => (added.length = 0)),
      add: vi.fn(async (id, state) => void added.push({ id, ...state })),
      serialize: vi.fn(() => added.map((l) => ({ id: l.id, enabled: true, opacity: 1, params: {} }))),
    },
    applyParams: vi.fn(),
    emit: vi.fn(),
    on: (n, fn) => ((handlers[n] ??= []).push(fn)),
    added,
    handlers,
  };
  return e;
}

describe('scene', () => {
  let storage;
  beforeEach(() => {
    storage = makeStorage();
    vi.stubGlobal('localStorage', storage);
    vi.useFakeTimers();
  });
  afterEach(() => {
    // config.face yerinde değişir: testler arası sızmasın
    Object.assign(config.face, FACE_SNAPSHOT);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('U-SCN-1 snapshot().face enabled içermez (yüz koruma kaydedilmez)', () => {
    const s = new SceneStore(fakeEngine());
    const snap = s.snapshot();
    expect('enabled' in snap.face).toBe(false);
    expect(Object.keys(snap.face).sort()).toEqual(['aspectY', 'dim', 'scaleX', 'spawnMargin']);
    // Kaydedilen JSON'da da yok
    s.save();
    const saved = JSON.parse(storage.getItem(config.scene.storageKey));
    expect('enabled' in saved.face).toBe(false);
    expect(saved.version).toBe(3);
  });

  it('U-SCN-2 apply({face:{enabled:false}}) sonrası config.face.enabled === true', async () => {
    expect(config.face.enabled).toBe(true);
    const s = new SceneStore(fakeEngine());
    const okDim = (config.face.dimMin + 1) / 2; // [dimMin, 1] içinde geçerli bir değer
    await s.apply({ face: { enabled: false, dim: okDim }, layers: [] });
    expect(config.face.enabled).toBe(true); // enabled yok sayıldı
    expect(config.face.dim).toBe(okDim); // bilinen anahtar uygulanır
    // Sahne dosyası başka yoldan da kapatamaz
    await s.apply({ face: { enabled: false }, platform: {}, layers: [] });
    expect(config.face.enabled).toBe(true);
  });

  it('U-SCN-2c kayıttaki face.dim yüz korumayı zayıflatamaz: [dimMin, 1] aralığına kırpılır (ADR-0006)', async () => {
    const s = new SceneStore(fakeEngine());
    for (const dim of [0, -1, config.face.dimMin - 0.01]) {
      await s.apply({ face: { dim }, layers: [] });
      expect(config.face.dim).toBe(config.face.dimMin);
    }
    await s.apply({ face: { dim: 5 }, layers: [] });
    expect(config.face.dim).toBe(1);
    await s.apply({ face: { dim: Number.NaN }, layers: [] });
    expect(config.face.dim).toBe(FACE_SNAPSHOT.dim);
  });

  it('U-SCN-2b resetAll yüz ayarlarını modül yüklenirkenki varsayılana döndürür', async () => {
    const s = new SceneStore(fakeEngine());
    config.face.dim = 0.1;
    config.face.scaleX = 1.5;
    await s.resetAll();
    expect(config.face.dim).toBe(FACE_SNAPSHOT.dim);
    expect(config.face.scaleX).toBe(FACE_SNAPSHOT.scaleX);
    expect(config.face.enabled).toBe(true);
  });

  it('U-SCN-3 v1 kaydında desaturate atlanır; v2+ kaydında uygulanır', async () => {
    const e = fakeEngine();
    const s = new SceneStore(e);
    const old = config.preview.desaturate;
    await s.apply({ version: 1, platform: { desaturate: 0.85, gain: 2.5 }, layers: [] });
    expect(e.params.desaturate).toBe(old); // v1: atlandı
    expect(e.params.gain).toBe(2.5); // diğer anahtarlar uygulanır
    await s.apply({ version: 2, platform: { desaturate: 0.85 }, layers: [] });
    expect(e.params.desaturate).toBe(0.85);
    // version alanı yoksa v1 sayılır
    e.params.desaturate = old;
    await s.apply({ platform: { desaturate: 0.4 }, layers: [] });
    expect(e.params.desaturate).toBe(old);
  });

  it('U-SCN-3b platform: tür uyuşmazlığı ve bilinmeyen anahtar atlanır', async () => {
    const e = fakeEngine();
    const s = new SceneStore(e);
    const gain = e.params.gain;
    await s.apply({ version: 3, platform: { gain: 'çok', bilinmeyen: 1 }, layers: [] });
    expect(e.params.gain).toBe(gain);
    expect('bilinmeyen' in e.params).toBe(false);
  });

  it('U-SCN-4 postfx eksik kayıtta varsayılan', async () => {
    const e = fakeEngine();
    e.postfx.params.bloom.enabled = false;
    e.postfx.params.bloom.strength = 9;
    e.postfx.params.film.enabled = true;
    const s = new SceneStore(e);
    await s.apply({ version: 3, platform: {}, layers: [] }); // postfx alanı yok
    expect(e.postfx.params).toEqual(POSTFX_DEFAULT);
    expect(e.postfx.apply).toHaveBeenCalled();
    // Kısmi postfx: verilen alan uygulanır, kalanı varsayılan
    await s.apply({ version: 3, postfx: { bloom: { strength: 0.9 } }, layers: [] });
    expect(e.postfx.params.bloom.strength).toBe(0.9);
    expect(e.postfx.params.bloom.enabled).toBe(POSTFX_DEFAULT.bloom.enabled);
    expect(e.postfx.params.film).toEqual(POSTFX_DEFAULT.film);
  });

  it('U-SCN-5 layers yoksa config.scene.defaultLayers', async () => {
    const e = fakeEngine();
    const s = new SceneStore(e);
    await s.apply({});
    expect(e.layers.clear).toHaveBeenCalled();
    expect(e.added.map((l) => l.id)).toEqual(config.scene.defaultLayers);
    await s.apply({ layers: 'bozuk' });
    expect(e.added.map((l) => l.id)).toEqual(config.scene.defaultLayers);
    // Boş dizi kayıt boş sahnedir (varsayılana dönmez)
    await s.apply({ layers: [] });
    expect(e.added).toHaveLength(0);
  });

  it('U-SCN-5b apply: katman durumunu add\'e iletir, frozen sıfırlanır, params/layers yayımlanır, kaydedilir', async () => {
    const e = fakeEngine();
    const s = new SceneStore(e);
    await s.apply({ layers: [{ id: 'gommage', opacity: 0.5 }, { id: 'silhouetteGlow' }] });
    expect(e.layers.add).toHaveBeenNthCalledWith(1, 'gommage', { id: 'gommage', opacity: 0.5 });
    expect(e.layers.add).toHaveBeenNthCalledWith(2, 'silhouetteGlow', { id: 'silhouetteGlow' });
    expect(e.params.frozen).toBe(false);
    expect(e.applyParams).toHaveBeenCalled();
    expect(e.emit).toHaveBeenCalledWith('params');
    expect(e.emit).toHaveBeenCalledWith('layers');
    expect(storage.getItem(config.scene.storageKey)).not.toBeNull();
  });

  it('U-SCN-6 load: kayıt yok/bozuk JSON → null; kayıt gidiş-dönüşü', async () => {
    const s = new SceneStore(fakeEngine());
    expect(s.load()).toBeNull();
    storage.setItem(config.scene.storageKey, '{bozuk');
    expect(s.load()).toBeNull();
    storage.setItem(config.scene.storageKey, JSON.stringify({ version: 3, layers: [] }));
    expect(s.load()).toEqual({ version: 3, layers: [] });
  });

  it('U-SCN-7 schedule: saveDelayMs sonra tek kez kaydeder; apply sırasında tetiklenmez', async () => {
    const e = fakeEngine();
    const s = new SceneStore(e);
    const spy = vi.spyOn(storage, 'setItem');
    e.handlers.params.forEach((f) => f());
    e.handlers.layers.forEach((f) => f());
    expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(config.scene.saveDelayMs - 1);
    expect(spy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2);
    expect(spy).toHaveBeenCalledTimes(1); // iki olay tek kayıt
    // apply sırasında (#loading) schedule çalışmaz
    spy.mockClear();
    e.layers.add.mockImplementationOnce(async () => {
      s.schedule();
    });
    await s.apply({ layers: [{ id: 'gommage' }] });
    const callsAfterApply = spy.mock.calls.length; // apply'ın kendi save()'i
    vi.advanceTimersByTime(config.scene.saveDelayMs + 1);
    expect(spy.mock.calls.length).toBe(callsAfterApply);
  });
});
