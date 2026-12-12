// panel-layout-model.test.js: esnek panel düzeni modeli (ui/panel-layout-model.js, saf; F14b).
import { describe, it, expect } from 'vitest';
import { config } from '../../../src/config.js';
import {
  applyPreset,
  clampWidth,
  defaultPanelState,
  detectPreset,
  layoutMenuItems,
  parsePanelState,
  serializePanelState,
  setSide,
  setWidth,
  toggleHidden,
} from '../../../src/ui/panel-layout-model.js';

const P = config.ui.layout.panel;

describe('panel-layout-model', () => {
  it('preset tablosu tokens.json hazirDuzen ile aynı', () => {
    expect(Object.fromEntries(Object.entries(P.presets).map(([k, v]) => [k, [v.width, v.strip]]))).toEqual({
      dengeli: [340, true],
      genis: [280, false],
      ayar: [460, true],
      odak: [0, false],
    });
  });

  it('varsayılan durum Dengeli, sağda', () => {
    expect(defaultPanelState()).toEqual({ side: 'right', width: 340, hidden: false, strip: true, preset: 'dengeli' });
  });

  it('clampWidth sınırları ve geçersiz girdi', () => {
    expect(clampWidth(100)).toBe(P.minWidth);
    expect(clampWidth(9999)).toBe(P.maxWidth);
    expect(clampWidth(300.4)).toBe(300);
    expect(clampWidth(Number.NaN)).toBe(P.defaultWidth);
    expect(clampWidth(undefined)).toBe(P.defaultWidth);
    expect(clampWidth('400')).toBe(P.defaultWidth);
  });

  it('setWidth kıstırır ve preset eşleşmezse null yapar', () => {
    const s = setWidth(defaultPanelState(), 351);
    expect(s.width).toBe(351);
    expect(s.preset).toBeNull();
    expect(setWidth(s, 1000).width).toBe(P.maxWidth);
  });

  it('setWidth bir preset genişliğine denk gelirse preset geri gelir', () => {
    const s = setWidth(setWidth(defaultPanelState(), 351), 460);
    expect(s.preset).toBe('ayar');
  });

  it('toggleHidden genişliği korur, geri açınca aynı genişlik', () => {
    const a = setWidth(defaultPanelState(), 400);
    const h = toggleHidden(a);
    expect(h.hidden).toBe(true);
    expect(h.width).toBe(400);
    expect(toggleHidden(h)).toEqual(a);
  });

  it('applyPreset her hazır düzeni uygular ve detectPreset aynı kimliği verir', () => {
    for (const id of Object.keys(P.presets)) {
      const s = applyPreset(setWidth(defaultPanelState(), 300), id);
      expect(s.preset).toBe(id);
      expect(detectPreset(s)).toBe(id);
    }
  });

  it('applyPreset odak: sütun gizli, kayıtlı genişlik korunur; bilinmeyen kimlik durumu değiştirmez', () => {
    const a = setWidth(defaultPanelState(), 400);
    const o = applyPreset(a, 'odak');
    expect(o).toMatchObject({ hidden: true, width: 400, strip: false, preset: 'odak' });
    expect(applyPreset(a, 'yok')).toEqual(a);
  });

  it('detectPreset: elle değişen durumda null; saf (girdi değişmez)', () => {
    const a = defaultPanelState();
    const frozen = Object.freeze({ ...a });
    expect(detectPreset({ ...frozen, strip: false })).toBeNull();
    expect(setWidth(frozen, 300)).not.toBe(frozen);
    expect(frozen.width).toBe(340);
  });

  it('setSide taraf değiştirir, geçersizi yok sayar', () => {
    const a = defaultPanelState();
    expect(setSide(a, 'left').side).toBe('left');
    expect(setSide(a, 'top').side).toBe('right');
  });

  it('parse: bozuk / eksik alan varsayılana düşer', () => {
    const d = defaultPanelState();
    expect(parsePanelState(null)).toEqual(d);
    expect(parsePanelState('{bozuk')).toEqual(d);
    expect(parsePanelState([1, 2])).toEqual(d);
    expect(parsePanelState({ side: 'left' })).toMatchObject({ side: 'left', width: 340, hidden: false, strip: true });
    expect(parsePanelState({ side: 'x', width: 9999, hidden: 'evet', strip: false })).toMatchObject({
      side: 'right',
      width: P.maxWidth,
      hidden: false,
      strip: false,
      preset: null,
    });
  });

  it('serialize/parse gidiş-dönüş (nesne ve JSON metni)', () => {
    const s = applyPreset(setSide(setWidth(defaultPanelState(), 420), 'left'), 'odak');
    const ser = serializePanelState(s);
    expect(ser).not.toHaveProperty('preset');
    expect(parsePanelState(ser)).toEqual(s);
    expect(parsePanelState(JSON.stringify(ser))).toEqual(s);
  });
  it('layoutMenuItems: dört hazır düzen, ayraç, iki taraf, gizle; seçili ve disabled doğru', () => {
    const items = layoutMenuItems({ preset: 'genis', side: 'right', columnHidden: false });
    expect(items.map((i) => i.kind)).toEqual(['preset', 'preset', 'preset', 'preset', 'separator', 'side', 'side', 'toggle']);
    expect(items.filter((i) => i.kind === 'preset').map((i) => [i.label, i.checked])).toEqual([
      ['Dengeli', false], ['Geniş', true], ['Ayar', false], ['Odak', false],
    ]);
    const sides = items.filter((i) => i.kind === 'side');
    expect(sides.map((i) => [i.label, i.disabled])).toEqual([['Paneli sola al', false], ['Paneli sağa al', true]]);
    expect(items.at(-1).action).toEqual({ type: 'toggleColumn' });
    expect(items[0].action).toEqual({ type: 'preset', id: 'dengeli' });
  });

  it('layoutMenuItems: sol taraf ve gizli sütun; preset yoksa hiçbiri işaretli değil', () => {
    const items = layoutMenuItems({ preset: null, side: 'left', columnHidden: true });
    expect(items.some((i) => i.checked)).toBe(false);
    expect(items.filter((i) => i.kind === 'side').map((i) => i.disabled)).toEqual([true, false]);
    expect(items.at(-1).label).toBe('Paneli göster');
  });
});
