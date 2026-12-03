// vision-model.test.js: F8b1 T19a Vision katman modeli (saf). U-VZ-1..13 çekirdeği, katman görünürlüğü.
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createVisionModel, layerVisibility, parseStored } from '../../../src/ui/vision-model.js';

const KEY = config.ui.vision.settingsKey;
const memSettings = (init = {}) => {
  const m = new Map(Object.entries(init).map(([k, v]) => [k, JSON.parse(JSON.stringify(v))]));
  return { get: (k) => (m.has(k) ? JSON.parse(JSON.stringify(m.get(k))) : null), set: vi.fn((k, v) => (m.set(k, JSON.parse(JSON.stringify(v))), true)), raw: m };
};
// F9b-3: açılış görünümü Düzenle oldu; F8b1 testleri kamera katmanını eski varsayılan (Çıktı) görünümünden sınar, görünümü açıkça ayarlar.
const make = (settings = memSettings(), onMask = vi.fn(), view = 'output') => {
  const model = createVisionModel({ settings, config, onMask, console: { warn: vi.fn() } });
  if (view) model.setView(view);
  return { settings, onMask, model };
};

describe('katman listesi', () => {
  it('8 katman, sıra Kamera, Kırpma, Maske, Kenar alanı, İskelet, El, Yüz koruma, Sahne; yalnız Yüz koruma kilitli', () => {
    const { model } = make();
    const l = model.layers();
    expect(l.map((x) => x.id)).toEqual(['kamera', 'kirpma', 'maske', 'kenar', 'iskelet', 'el', 'yuzKoruma', 'sahne']);
    expect(l.map((x) => x.locked)).toEqual([false, false, false, false, false, false, true, false]);
    expect(l.map((x) => x.opacity)).toEqual([0.4, 1, 0.5, 0.55, 1, 1, 1, 1]);
    expect(model.layer('x')).toBeNull();
  });
  it('yuzKoruma kapatılamaz: setVisible/setOpacity/toggleIndex etkisiz, kayda yazılmaz', () => {
    const { model, settings } = make();
    expect(model.setVisible('yuzKoruma', false)).toBe(false);
    expect(model.setOpacity('yuzKoruma', 0)).toBe(false);
    expect(model.toggleIndex(7)).toBeNull(); // Shift+8: yok (Shift+7 = Sahne)
    expect(model.layer('yuzKoruma')).toMatchObject({ visible: true, opacity: 1, locked: true });
    model.setVisible('kamera', false);
    expect(Object.keys(settings.raw.get(KEY).layers)).not.toContain('yuzKoruma');
    expect(Object.keys(model.snapshot().layers)).not.toContain('yuzKoruma');
  });
  it('toggleIndex 0..5 Kamera…El katmanını çevirir, değişen kimliği döner', () => {
    const { model } = make();
    expect(model.toggleIndex(0)).toBe('kamera');
    expect(model.layer('kamera').visible).toBe(false);
    expect(model.toggleIndex(0)).toBe('kamera');
    expect(model.toggleIndex(5)).toBe('el');
    expect(model.toggleIndex(9)).toBeNull();
  });
  it('setOpacity [0,1] aralığına kenetlenir; sayı olmayan reddedilir', () => {
    const { model } = make();
    model.setOpacity('kenar', 2);
    expect(model.layer('kenar').opacity).toBe(1);
    model.setOpacity('kenar', -1);
    expect(model.layer('kenar').opacity).toBe(0);
    expect(model.setOpacity('kenar', NaN)).toBe(false);
  });
});

describe('durum, seçim ve abonelik', () => {
  it('açılış görünümü config.ui.preview.defaultView (edit); geçersiz görünüm reddedilir; görünüm kalıcı değil', () => {
    const { model, settings } = make(undefined, undefined, null);
    expect(config.ui.preview.defaultView).toBe('edit');
    expect(model.view()).toBe('edit');
    expect(model.setView('mask')).toBe(true);
    expect(model.setView('nope')).toBe(false);
    expect(settings.set).not.toHaveBeenCalled();
    expect(make(settings, undefined, null).model.view()).toBe('edit');
  });
  it('select: bilinmeyen kimlik reddedilir; null seçimi kaldırır; seçim kalıcı değil', () => {
    const { model, settings } = make();
    expect(model.select('zzz')).toBe(false);
    expect(model.select('maske')).toBe(true);
    expect(model.selected()).toBe('maske');
    expect(model.select(null)).toBe(true);
    expect(settings.set).not.toHaveBeenCalled();
  });
  it('subscribe: yalnız gerçek değişimde bildirir, snapshot verir, çıkış çalışır', () => {
    const { model } = make();
    const fn = vi.fn();
    const off = model.subscribe(fn);
    model.setVisible('kamera', true); // zaten açık
    expect(fn).not.toHaveBeenCalled();
    model.setVisible('kamera', false);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn.mock.calls[0][0].layers.kamera.visible).toBe(false);
    off();
    model.setMirror(false);
    expect(fn).toHaveBeenCalledTimes(1);
  });
  it('snapshot donmuş, yuzKoruma yok, view ve selected içerir', () => {
    const { model } = make();
    const s = model.snapshot();
    expect(Object.isFrozen(s)).toBe(true);
    expect(s).toMatchObject({ version: 1, layout: 'katman', mirror: true, scope: 'hepsi', view: 'output', selected: null });
  });
});

describe('maske parametreleri', () => {
  it('emaAlpha [0,05; 1] aralığına kenetlenir ve onMask çağrılır; invert boolean', () => {
    const { model, onMask } = make();
    model.setMaskParam('emaAlpha', 0);
    expect(model.maskParam('emaAlpha')).toBe(config.ui.vision.mask.emaMin);
    expect(onMask).toHaveBeenLastCalledWith('emaAlpha', 0.05);
    model.setMaskParam('emaAlpha', 5);
    expect(model.maskParam('emaAlpha')).toBe(1);
    expect(model.setMaskParam('invert', 'evet')).toBe(false);
    model.setMaskParam('invert', true);
    expect(onMask).toHaveBeenLastCalledWith('invert', true);
    expect(model.setMaskParam('bilinmeyen', 1)).toBe(false);
  });
  it('varsayılan config.mask değerlerinde onMask açılışta çağrılmaz; kayıtlı değer açılışta uygulanır', () => {
    const a = make();
    expect(a.onMask).not.toHaveBeenCalled();
    const s = memSettings({ [KEY]: { version: 1, layout: 'katman', mirror: true, scope: 'hepsi', layers: {}, mask: { emaAlpha: 0.2, invert: true } } });
    const b = make(s);
    expect(b.onMask).toHaveBeenCalledWith('emaAlpha', 0.2);
    expect(b.onMask).toHaveBeenCalledWith('invert', true);
  });
});

describe('kalıcılık', () => {
  it('katman durumu, ayna, kapsam ve düzen yenilemede aynı kalır', () => {
    const settings = memSettings();
    const a = make(settings).model;
    a.setVisible('el', false);
    a.setOpacity('maske', 0.3);
    a.setMirror(false);
    a.setScope('secili');
    const b = make(settings).model;
    expect(b.layer('el').visible).toBe(false);
    expect(b.layer('maske').opacity).toBe(0.3);
    expect(b.mirror()).toBe(false);
    expect(b.scope()).toBe('secili');
  });
  it('sürüm farklı ya da biçim bozuk: varsayılan + tek uyarı', () => {
    for (const bad of [{ version: 99, layers: {} }, 'x', [], 42]) {
      const warn = vi.fn();
      const m = createVisionModel({ settings: memSettings({ [KEY]: bad }), config, console: { warn } });
      m.setView('output'); // Düzenle'de kamera varsayılan kapalı (editCamera); eski varsayılan görünümde hepsi açık
      expect(m.layers().every((l) => l.visible)).toBe(true);
      expect(m.mirror()).toBe(true);
      expect(warn).toHaveBeenCalledTimes(1);
    }
  });
  it('kayıt yoksa uyarı yok; yuzKoruma ve bilinmeyen katmanlar kayıttan okunmaz; geçersiz alan tek başına onarılır', () => {
    const warn = vi.fn();
    expect(createVisionModel({ settings: memSettings(), config, console: { warn } }).layers()).toHaveLength(8);
    expect(warn).not.toHaveBeenCalled();
    const p = parseStored({ version: 1, layout: 'hat', mirror: 'x', scope: 'cikti', layers: { yuzKoruma: { visible: false }, kamera: { visible: false, opacity: 9 }, ghost: { visible: false } }, mask: { emaAlpha: -3, invert: 1 } }, config.ui.vision);
    expect(p.layers).toEqual({ kamera: { visible: false, opacity: 1 } });
    expect(p).toMatchObject({ layout: null, mirror: null, scope: 'cikti', mask: { emaAlpha: 0.05 } });
  });
  it('proje/geri al dışı: yalnız settings.set çağrılır (store yok)', () => {
    const { model, settings } = make();
    model.setVisible('kamera', false);
    expect(settings.set).toHaveBeenCalledWith(KEY, expect.objectContaining({ version: 1 }));
  });
});

describe('K123 Düzenle: kamera görünüm-yerel (editCamera)', () => {
  it('varsayılan: Düzenle\'de kamera kapalı (config.ui.edit.cameraDefault), diğer görünümlerde açık; görünümler arası bağımsız', () => {
    const { model } = make(undefined, undefined, 'edit');
    expect(config.ui.edit.cameraDefault).toBe(false);
    expect(model.layer('kamera').visible).toBe(false);
    expect(model.visibility().kamera).toBe(false);
    for (const v of ['simulation', 'mask', 'align']) {
      model.setView(v);
      expect(model.layer('kamera').visible).toBe(true);
      expect(model.visibility().kamera).toBe(true);
    }
    model.setView('output');
    expect(model.layer('kamera').visible).toBe(true);
    expect(model.visibility().kamera).toBe(false); // Çıktı kamerasız (eski kural)
  });
  it('Düzenle\'de setVisible/toggleIndex(0) yalnız editCamera\'yı değiştirir; layers.kamera ve snapshot dışı görünümler etkilenmez', () => {
    const { model, settings } = make(undefined, undefined, 'edit');
    expect(model.toggleIndex(0)).toBe('kamera');
    expect(model.layer('kamera').visible).toBe(true);
    expect(model.visibility().kamera).toBe(true);
    expect(model.snapshot().layers.kamera.visible).toBe(true);
    expect(model.setVisible('kamera', true)).toBe(false);
    expect(model.setVisible('kamera', false)).toBe(true);
    expect(settings.raw.get(KEY)).toMatchObject({ editCamera: false });
    expect(settings.raw.get(KEY).layers.kamera.visible).toBe(true);
    model.setView('simulation');
    expect(model.layer('kamera').visible).toBe(true);
    // diğer görünümde değişiklik editCamera'yı etkilemez
    model.setVisible('kamera', false);
    model.setView('edit');
    expect(model.layer('kamera').visible).toBe(false);
    model.toggleIndex(0);
    model.setView('mask');
    expect(model.layer('kamera').visible).toBe(false); // layers.kamera Maske'de kapalı kaldı
    expect(settings.raw.get(KEY).editCamera).toBe(true);
    expect(settings.raw.get(KEY).layers.kamera.visible).toBe(false);
  });
  it('eski kayıt (editCamera yok) → false, uyarı yok; editCamera kaydı yeniden yüklemede korunur; geçersiz tür yok sayılır', () => {
    const warn = vi.fn();
    const old = { version: 1, layout: 'katman', mirror: true, scope: 'hepsi', layers: {}, mask: {} };
    const m = createVisionModel({ settings: memSettings({ [KEY]: old }), config, console: { warn } });
    expect(m.view()).toBe('edit');
    expect(m.layer('kamera').visible).toBe(false);
    expect(warn).not.toHaveBeenCalled();
    expect(parseStored({ ...old, editCamera: 'x' }, config.ui.vision).editCamera).toBeNull();
    const settings = memSettings();
    const a = make(settings, undefined, 'edit').model;
    a.setVisible('kamera', true);
    const b = make(settings, undefined, 'edit').model;
    expect(b.layer('kamera').visible).toBe(true);
  });
});

describe('düzen (Vision paneli)', () => {
  it('yalnız available düzen (katman) kabul; B/C/D reddedilir; kayıtlı geçersiz düzen katman olur', () => {
    const { model } = make();
    expect(model.layout()).toBe('katman');
    for (const id of ['hat', 'mozaik', 'karisik', 'nope']) expect(model.setLayout(id)).toBe(false);
    expect(model.layout()).toBe('katman');
    const m = createVisionModel({ settings: memSettings({ [KEY]: { version: 1, layout: 'mozaik', layers: {} } }), config, console: { warn: vi.fn() } });
    expect(m.layout()).toBe('katman');
  });
});

describe('layerVisibility (görünüm × kapsam)', () => {
  const defs = config.ui.vision.layers;
  const allOn = Object.fromEntries(defs.map((d) => [d.id, { visible: true }]));
  it('yuzKoruma her görünüm ve kapsamda true', () => {
    for (const view of config.ui.preview.views) for (const scope of config.ui.vision.scopes) expect(layerVisibility(view, scope, null, allOn, defs).yuzKoruma).toBe(true);
  });
  it('kamera Çıktı\'da kapalı, diğer görünümlerde açık; maske yalnız mask görünümünde', () => {
    expect(layerVisibility('output', 'hepsi', null, allOn, defs)).toMatchObject({ kamera: false, maske: false, iskelet: true });
    expect(layerVisibility('simulation', 'hepsi', null, allOn, defs)).toMatchObject({ kamera: true, maske: false });
    expect(layerVisibility('mask', 'hepsi', null, allOn, defs)).toMatchObject({ kamera: true, maske: true });
    expect(layerVisibility('align', 'hepsi', null, allOn, defs)).toMatchObject({ kamera: true, maske: false });
  });
  it('kullanıcı kapattıysa her görünümde kapalı; secili yalnız seçiliyi; cikti yalnız yuzKoruma', () => {
    const st = { ...allOn, kamera: { visible: false } };
    expect(layerVisibility('mask', 'hepsi', null, st, defs).kamera).toBe(false);
    const sel = layerVisibility('mask', 'secili', 'maske', allOn, defs);
    expect(Object.entries(sel).filter(([, v]) => v).map(([k]) => k).sort()).toEqual(['maske', 'sahne', 'yuzKoruma']); // sahne kapsamdan etkilenmez (F9b-1)
    const out = layerVisibility('mask', 'cikti', null, allOn, defs);
    expect(Object.entries(out).filter(([, v]) => v).map(([k]) => k).sort()).toEqual(['sahne', 'yuzKoruma']);
  });
  it('K85/K86 sahne: görünüm ve kapsamdan bağımsız, yalnız kullanıcı görünürlüğü; Shift+7 (index 6) sahneyi değiştirir', () => {
    for (const view of config.ui.preview.views) for (const scope of config.ui.vision.scopes) expect(layerVisibility(view, scope, null, allOn, defs).sahne).toBe(true);
    expect(layerVisibility('mask', 'hepsi', null, { ...allOn, sahne: { visible: false } }, defs).sahne).toBe(false);
    const { model } = make();
    expect(model.layer('sahne').visible).toBe(true);
    expect(model.toggleIndex(6)).toBe('sahne');
    expect(model.layer('sahne').visible).toBe(false);
  });
  it('K86 eski kayıt (sahne yok) → sahne açık, uyarı yok; sahne:false kaydı korunur', () => {
    const warn = vi.fn();
    const old = { version: 1, layout: 'katman', mirror: true, scope: 'hepsi', layers: { kamera: { visible: false, opacity: 0.2 } }, mask: {} };
    expect(createVisionModel({ settings: memSettings({ [KEY]: old }), config, console: { warn } }).layer('sahne')).toMatchObject({ visible: true, opacity: 1 });
    expect(warn).not.toHaveBeenCalled();
    const off = { ...old, layers: { sahne: { visible: false } } };
    expect(createVisionModel({ settings: memSettings({ [KEY]: off }), config, console: { warn } }).layer('sahne').visible).toBe(false);
    expect(parseStored(off, config.ui.vision).layers).toEqual({ sahne: { visible: false } });
  });
  it('model.visibility() modelin görünüm/kapsam/seçimini kullanır', () => {
    const { model } = make();
    model.setView('mask');
    expect(model.visibility()).toMatchObject({ kamera: true, maske: true, yuzKoruma: true });
    model.setVisible('maske', false);
    expect(model.visibility().maske).toBe(false);
  });
});
