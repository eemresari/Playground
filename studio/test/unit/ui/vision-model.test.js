// vision-model.test.js: F8b1 T19a Vision katman modeli (saf). U-VZ-1..13 çekirdeği, katman görünürlüğü.
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createVisionModel, layerVisibility } from '../../../src/ui/vision-model.js';
import { LAYOUT_CARDS } from '../../../src/ui/vision-panel-model.js';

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
    expect(LAYOUT_CARDS.katman.hint).toBe('Maske görünümünde sağ sütunda katman listesi.'); // C4a metni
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
});

describe('K123 Düzenle: kamera görünüm-yerel (editCamera)', () => {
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
});

describe('layerVisibility (görünüm × kapsam)', () => {
  const defs = config.ui.vision.layers;
  const allOn = Object.fromEntries(defs.map((d) => [d.id, { visible: true }]));
  it('model.visibility() modelin görünüm/kapsam/seçimini kullanır', () => {
    const { model } = make();
    model.setView('mask');
    expect(model.visibility()).toMatchObject({ kamera: true, maske: true, yuzKoruma: true });
    model.setVisible('maske', false);
    expect(model.visibility().maske).toBe(false);
  });
});

describe('layerVisibility yüz koruma', () => {
  const defs = config.ui.vision.layers;
  const allOn = Object.fromEntries(defs.map((d) => [d.id, { visible: true }]));
  it('yuzKoruma her görünüm ve kapsamda true', () => {
    for (const view of config.ui.preview.views) for (const scope of config.ui.vision.scopes) expect(layerVisibility(view, scope, null, allOn, defs).yuzKoruma).toBe(true);
  });
});
