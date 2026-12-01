// vision-panel-model.test.js: F8b1 T22 Vision paneli saf eşlemeleri (alt metin, salt-okunur satırlar, yazılabilir denetimler).
import { describe, it, expect } from 'vitest';
import { config } from '../../../src/config.js';
import { layerSubtext, readonlyRows, writableControls, opacityText, SCOPE_LABELS, LAYOUT_CARDS } from '../../../src/ui/vision-panel-model.js';

const stats = { copyMs: { n: 5, p50: 1.24 }, segMs: { n: 10, p50: 5.84 }, poseMs: { n: 3, p50: 9.2 }, handMs: { n: 2, p50: 7 } };
const empty = { copyMs: { n: 0, p50: null }, segMs: { n: 0, p50: null }, poseMs: { n: 0, p50: null }, handMs: { n: 0, p50: null } };

describe('layerSubtext', () => {
  it('Maske: model adı config\'ten + ms', () => {
    expect(layerSubtext('maske', stats, config)).toEqual({ text: `${config.inputs.vision.segmentation.model} · 5.8 ms`, empty: false });
  });
  it('ölçüm yok ya da stats yok: "veri yok" + empty', () => {
    for (const id of ['kamera', 'maske', 'iskelet', 'el']) {
      expect(layerSubtext(id, empty, config)).toEqual({ text: 'veri yok', empty: true });
      expect(layerSubtext(id, null, config).empty).toBe(true);
    }
  });
  it('Kenar alanı ve Kırpma ölçümsüz de metin verir; Yüz koruma "kapatılamaz"', () => {
    expect(layerSubtext('kenar', null, config).text).toBe(`${config.distanceField.width} px`);
    expect(layerSubtext('kirpma', null, config).empty).toBe(false);
    expect(layerSubtext('yuzKoruma', null, config).text).toBe('kapatılamaz');
  });
  it('El: en çok el sayısı + ms; bilinmeyen kimlik veri yok', () => {
    expect(layerSubtext('el', stats, config).text).toBe(`${config.inputs.vision.hand.numHands} el · 7.0 ms`);
    expect(layerSubtext('x', stats, config).empty).toBe(true);
  });
});

describe('readonlyRows / writableControls', () => {
  it('Maske salt-okunur: model, işlemci, eşik, kayıpta tutma (config değerleri)', () => {
    const r = Object.fromEntries(readonlyRows('maske', config).map((x) => [x.label, x.value]));
    expect(r['Eşik']).toBe(`${config.mask.lo} – ${config.mask.hi}`);
    expect(r['Kayıpta tutma']).toBe(`${config.mask.holdMs} ms`);
    expect(r['İşlemci']).toBe(config.inputs.vision.delegate);
  });
  it('yuzKoruma: salt-okunur satır yok, yazılabilir denetim yok', () => {
    expect(readonlyRows('yuzKoruma', config)).toEqual([]);
    expect(writableControls('yuzKoruma', true)).toEqual([]);
  });
  it('yalnız Maske yumuşatma + ters çevir yazılabilir; diğerleri yalnız opaklık', () => {
    expect(writableControls('maske', false)).toEqual(['opacity', 'emaAlpha', 'invert']);
    for (const id of ['kamera', 'kirpma', 'kenar', 'iskelet', 'el']) expect(writableControls(id, false)).toEqual(['opacity']);
  });
});

describe('etiketler', () => {
  it('opacityText %', () => expect(opacityText(0.55)).toBe('%55'));
  it('kapsamlar ve düzen kartları config ile uyumlu', () => {
    expect(Object.keys(SCOPE_LABELS)).toEqual(config.ui.vision.scopes);
    for (const l of config.ui.vision.layouts) expect(LAYOUT_CARDS[l.id]).toBeTruthy();
  });
});
