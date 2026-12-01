// params.test.js: Inspector'ın saf yardımcıları (src/ui/params.js; F6 T3b, U-UI-1..2).
// parseParamInput/parseRangeInput/titleFor F5 kabuğundan taşındı (shell-helpers.test.js ile aynı davranış).
import { describe, it, expect } from 'vitest';
import {
  createEditSession,
  decimalsFor,
  decimalsOf,
  formatValue,
  keyToValue,
  paramCoalesceKey,
  parseParamInput,
  parseRangeInput,
  posToValue,
  snapValue,
  stepOf,
  stepValue,
  titleFor,
  uiSettings,
  valueToPos,
} from '../../../src/ui/params.js';
import { createStore } from '../../../src/core/graph/index.js';
import { config, registry } from '../core/fixtures.js';

const S = uiSettings(config);
const X = { type: 'number', min: -3, max: 3, step: 0.01, default: 0, label: 'Konum X' }; // shape.x
const W = { type: 'number', min: 0.005, max: 6, step: 0.01, default: 0.5, label: 'Genişlik' }; // shape.width
const ROT = { type: 'number', min: -180, max: 180, step: 1, unit: '°', label: 'Döndürme' };
const HZ = { type: 'number', min: 0.01, max: 20, step: 0.01, unit: 'Hz', label: 'Hız' };
const OPA = { type: 'number', min: 0, max: 1, label: 'Opaklık' }; // adımsız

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

describe('parseParamInput (taşındı)', () => {
  it('sayı: virgül, kırpma, boş/geçersiz red', () => {
    expect(parseParamInput(X, '0,5')).toEqual({ ok: true, value: 0.5 });
    expect(parseParamInput(X, '99')).toEqual({ ok: true, value: 3 });
    expect(parseParamInput(X, '-99')).toEqual({ ok: true, value: -3 });
    expect(parseParamInput(X, '  ')).toEqual({ ok: false });
    expect(parseParamInput(X, 'abc')).toEqual({ ok: false });
  });
  it('bool, renk, enum, metin', () => {
    expect(parseParamInput({ type: 'bool' }, true)).toEqual({ ok: true, value: true });
    expect(parseParamInput({ type: 'color' }, '#FF0000')).toEqual({ ok: true, value: '#ff0000' });
    expect(parseParamInput({ type: 'color' }, 'red')).toEqual({ ok: false });
    const e = { type: 'enum', options: [{ value: 'rect' }, { value: 2 }] };
    expect(parseParamInput(e, '2')).toEqual({ ok: true, value: 2 });
    expect(parseParamInput(e, 'yok')).toEqual({ ok: false });
    expect(parseParamInput({ type: 'text', maxLength: 3 }, 'İĞŞÜ')).toEqual({ ok: true, value: 'İĞŞ' });
    expect(parseParamInput({ type: 'text', maxLength: 2 }, '🎛️x')).toEqual({ ok: true, value: '🎛️' }); // kod noktası
    expect(parseParamInput({ type: 'nope' }, 'x')).toEqual({ ok: false });
  });
});

describe('parseRangeInput (taşındı)', () => {
  it('boş ya da yalnız boşluk → null', () => {
    for (const raw of ['', '   ', '\t', null, undefined]) expect(parseRangeInput(raw), String(raw)).toBeNull();
  });
  it('sayı değil / sonlu değil → null', () => {
    for (const raw of ['abc', '1..2', 'Infinity', 'NaN', '1e999']) expect(parseRangeInput(raw), raw).toBeNull();
  });
  it('eksi, nokta ve virgül, 0 geçerli', () => {
    expect(parseRangeInput('0')).toBe(0);
    expect(parseRangeInput(' -2.5 ')).toBe(-2.5);
    expect(parseRangeInput('0,75')).toBe(0.75);
  });
});

describe('titleFor (taşındı)', () => {
  it('<proje adı> · Playground', () => {
    expect(titleFor({ meta: { name: 'Prova' } }, config.ui)).toBe('Prova · Playground');
  });
});

describe('U-UI-1 adım, ondalık, konum', () => {
  it('decimalsOf / decimalsFor', () => {
    expect(decimalsOf(0.01, 4)).toBe(2);
    expect(decimalsOf(3.6, 4)).toBe(1);
    expect(decimalsOf(5, 4)).toBe(0);
    expect(decimalsOf(1e-9, 4)).toBe(4);
    expect(decimalsFor(X, S.slider)).toBe(2);
    expect(decimalsFor(ROT, S.slider)).toBe(0);
    expect(stepOf(OPA, S.slider)).toBeCloseTo(1 / S.slider.defaultSteps, 12);
    expect(stepOf({ min: 1, max: 1 }, S.slider)).toBe(1);
  });

  it('valueToPos / posToValue uçlar ve gidiş-dönüş', () => {
    expect(valueToPos(X, -3)).toBe(0);
    expect(valueToPos(X, 3)).toBe(1);
    expect(valueToPos(X, 0)).toBe(0.5);
    expect(valueToPos(X, 99)).toBe(1);
    expect(valueToPos(X, NaN)).toBe(0);
    expect(valueToPos({ min: 2, max: 2 }, 2)).toBe(0);
    expect(posToValue(X, 0, S.slider)).toBe(-3);
    expect(posToValue(X, 1, S.slider)).toBe(3);
    expect(posToValue(X, -1, S.slider)).toBe(-3);
    expect(posToValue(X, 2, S.slider)).toBe(3);
    expect(posToValue(W, 0, S.slider)).toBe(0.005); // ızgara dışı uç korunur
    for (let v = -3; v <= 3; v = Math.round((v + 0.37) * 100) / 100) {
      expect(posToValue(X, valueToPos(X, v), S.slider)).toBeCloseTo(v, 10);
    }
  });

  it('snapValue: ızgara 0 tabanlı, ondalık artığı yok, -0 yok', () => {
    expect(snapValue(W, 0.51, S.slider)).toBe(0.51);
    expect(snapValue(X, 0.1 + 0.2, S.slider)).toBe(0.3);
    expect(Object.is(snapValue(X, -0.001, S.slider), 0)).toBe(true);
    expect(snapValue(ROT, 44.6, S.slider)).toBe(45);
  });

  it('stepValue: K2 — ArrowRight ×50, adım 0,01 → tam 0,50', () => {
    let v = 0;
    for (let i = 0; i < 50; i++) v = stepValue(X, v, 1, {}, S.slider);
    expect(v).toBe(0.5);
  });

  it('stepValue: Shift × çarpan, kırpma, ızgara dışı taban', () => {
    expect(stepValue(X, 0, 1, { shift: true }, S.slider)).toBe(0.01 * S.slider.shiftMultiplier);
    expect(stepValue(X, 2.995, 1, {}, S.slider)).toBe(3);
    expect(stepValue(X, -3, -1, {}, S.slider)).toBe(-3);
    expect(stepValue(W, 0.5, 1, {}, S.slider)).toBe(0.51);
    expect(stepValue(W, 0.005, -1, {}, S.slider)).toBe(0.005);
    expect(stepValue(X, NaN, 1, {}, S.slider)).toBe(-2.99);
  });

  it('keyToValue: oklar, PageUp/Down, Home/End, ilgisiz tuş null', () => {
    expect(keyToValue(X, 0, { key: 'ArrowRight' }, S.slider)).toBe(0.01);
    expect(keyToValue(X, 0, { key: 'ArrowUp' }, S.slider)).toBe(0.01);
    expect(keyToValue(X, 0, { key: 'ArrowLeft' }, S.slider)).toBe(-0.01);
    expect(keyToValue(X, 0, { key: 'ArrowDown', shiftKey: true }, S.slider)).toBe(-0.01 * S.slider.shiftMultiplier);
    expect(keyToValue(X, 0, { key: 'PageUp' }, S.slider)).toBe(0.01 * S.slider.shiftMultiplier);
    expect(keyToValue(X, 0, { key: 'Home' }, S.slider)).toBe(-3);
    expect(keyToValue(X, 0, { key: 'End' }, S.slider)).toBe(3);
    expect(keyToValue(X, 0, { key: 'a' }, S.slider)).toBeNull();
  });

  it('formatValue: ondalık, birim, -0, enum/bool/renk/metin', () => {
    expect(formatValue(X, 0.5, S)).toBe('0.50');
    expect(formatValue(X, -0.001, S)).toBe('0.00');
    expect(formatValue(ROT, 45, S)).toBe('45°');
    expect(formatValue(HZ, 2, S)).toBe('2.00 Hz');
    expect(formatValue(HZ, 2, S, { unit: false })).toBe('2.00');
    expect(formatValue(X, NaN, S)).toBe('—');
    expect(formatValue({ type: 'enum', options: [{ value: 'rect', label: 'Dikdörtgen' }] }, 'rect', S)).toBe('Dikdörtgen');
    expect(formatValue({ type: 'bool' }, true, S)).toBe('Açık');
    expect(formatValue({ type: 'bool' }, false, S)).toBe('Kapalı');
    expect(formatValue({ type: 'color' }, '#FF00AA', S)).toBe('#ff00aa');
    expect(formatValue({ type: 'text' }, 'İĞŞ', S)).toBe('İĞŞ');
  });
});

describe('U-UI-2 düzenleme oturumu / coalesce anahtarı', () => {
  it('anahtar biçimi param:<id>:<anahtar>:<oturum>', () => {
    expect(paramCoalesceKey('n_1', 'x', 7)).toBe('param:n_1:x:7');
  });

  it('aynı oturum aynı anahtar, yeni oturum yeni anahtar; iki kontrol çakışmaz', () => {
    const a = createEditSession('n_1', 'x');
    const b = createEditSession('n_1', 'x');
    expect(a.key).toBeNull();
    const k1 = a.begin();
    expect(k1).toMatch(/^param:n_1:x:\d+$/);
    expect(a.ensure()).toBe(k1);
    expect(a.key).toBe(k1);
    a.end();
    expect(a.key).toBeNull();
    const k2 = a.ensure();
    expect(k2).not.toBe(k1);
    expect(b.begin()).not.toBe(k2);
  });

  it('touch: art arda basışlar ara < gapMs iken aynı oturum, uzun arada yeni oturum', () => {
    const s = createEditSession('n_1', 'x');
    const k1 = s.touch(0, 1000);
    expect(s.touch(500, 1000)).toBe(k1);
    expect(s.touch(1400, 1000)).toBe(k1);
    const k2 = s.touch(2500, 1000);
    expect(k2).not.toBe(k1);
  });

  it('gerçek store: 30 yazım tek oturum → tek geçmiş adımı; geri al tabana döner; yeni oturum ayrı adım', () => {
    const store = createStore({ registry, config });
    const { id } = store.dispatch({ type: 'node.add', operator: 'box' });
    const before = store.history.undo;
    const s = createEditSession(id, 'x');
    s.begin();
    for (let i = 1; i <= 30; i++) store.dispatch({ type: 'node.setParam', id, key: 'x', value: i / 100 }, { coalesceKey: s.key });
    s.end();
    expect(store.history.undo).toBe(before + 1);
    expect(store.state.nodes[id].params.x).toBe(0.3);
    s.begin();
    store.dispatch({ type: 'node.setParam', id, key: 'x', value: 1 }, { coalesceKey: s.key });
    expect(store.history.undo).toBe(before + 2);
    store.undo();
    expect(store.state.nodes[id].params.x).toBe(0.3);
    store.undo();
    expect(store.state.nodes[id].params.x).toBe(0);
  });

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
