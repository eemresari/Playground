// params.test.js: Inspector'ın saf yardımcıları (src/ui/params.js; F6 T3b, U-UI-1..2).
// parseParamInput/parseRangeInput/titleFor F5 kabuğundan taşındı (shell-helpers.test.js ile aynı davranış).
import { describe, it, expect } from 'vitest';
import { createEditSession, dragToValue, parseParamInput, parseRangeInput, snapValue, stepValue, titleFor, uiSettings } from '../../../src/ui/params.js';
import { createStore } from '../../../src/core/graph/index.js';
import { config, registry } from '../core/fixtures.js';

const S = uiSettings(config);
const X = { type: 'number', min: -3, max: 3, step: 0.01, default: 0, label: 'Konum X' }; // shape.x
const W = { type: 'number', min: 0.005, max: 6, step: 0.01, default: 0.5, label: 'Genişlik' }; // shape.width
const ROT = { type: 'number', min: -180, max: 180, step: 1, unit: '°', label: 'Döndürme' };

describe('uiSettings', () => {
  it('config.ui bölümlerini okur (yedek yok; sayılar src/config.js\'te)', () => {
    expect(S.slider.shiftMultiplier).toBeGreaterThan(1);
    expect(S.slider).toBe(config.ui.slider);
    const c = { ...config, ui: { ...config.ui, slider: { ...config.ui.slider, shiftMultiplier: 5 } } };
    const s = uiSettings(c);
    expect(s.slider.shiftMultiplier).toBe(5);
    expect(s.slider.defaultSteps).toBe(S.slider.defaultSteps);
    expect(s.signalColors.lfo).toBe('sig-lfo');
    expect(s.signalColors.audio).toBe('sig-audio');
  });
});

describe('U-UI-1 adım, ondalık, konum', () => {

  it('snapValue: ızgara 0 tabanlı, ondalık artığı yok, -0 yok', () => {
    expect(snapValue(W, 0.51, S.slider)).toBe(0.51);
    expect(snapValue(X, 0.1 + 0.2, S.slider)).toBe(0.3);
    expect(Object.is(snapValue(X, -0.001, S.slider), 0)).toBe(true);
    expect(snapValue(ROT, 44.6, S.slider)).toBe(45);
  });

});

describe('dragToValue (göreli sürükleme)', () => {
  it('başlangıç + dxFrac × aralık, ızgaraya oturur', () => {
    expect(dragToValue(X, 0.5, 0.25, S.slider)).toBe(snapValue(X, 0.5 + 0.25 * (X.max - X.min), S.slider));
    expect(dragToValue(ROT, 0, 0.125, S.slider)).toBe(snapValue(ROT, 0.125 * (ROT.max - ROT.min), S.slider));
  });
  it('dx 0 başlangıç değerini korur (ızgaradaysa)', () => {
    expect(dragToValue(X, 0.3, 0, S.slider)).toBe(0.3);
  });
  it('uçlarda kırpar (iki yönde)', () => {
    expect(dragToValue(X, X.min + 0.01, -5, S.slider)).toBe(X.min);
    expect(dragToValue(X, X.max - 0.01, 5, S.slider)).toBe(X.max);
  });
  it('sonlu olmayan kayma başlangıç değerini döndürür', () => {
    expect(dragToValue(X, 0.4, NaN, S.slider)).toBe(0.4);
  });
});

describe('U-UI-2 düzenleme oturumu / coalesce anahtarı', () => {

  it('gerçek store: klavye oturumu (touch) ×50 tek adım; geri al sonrası aynı anahtar yeni adım açar', () => {
    const store = createStore({ registry, config });
    const { id } = store.dispatch({ type: 'node.add', operator: 'box' });
    const before = store.history.undo;
    const s = createEditSession(id, 'x');
    let v = 0;
    for (let i = 0; i < 50; i++) {
      v = stepValue(X, v, 1, {}, S.slider);
      store.dispatch({ type: 'node.setParam', id, key: 'x', value: v }, { coalesceKey: s.touch(i * 10, S.slider.keySessionMs) });
    }
    expect(store.history.undo).toBe(before + 1);
    expect(store.state.nodes[id].params.x).toBe(0.5);
    store.undo();
    expect(store.state.nodes[id].params.x).toBe(0);
    store.dispatch({ type: 'node.setParam', id, key: 'x', value: 0.2 }, { coalesceKey: s.touch(600, S.slider.keySessionMs) });
    expect(store.history.undo).toBe(before + 1);
    expect(store.canRedo).toBe(false);
  });
});
