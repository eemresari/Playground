// bind-model.test.js: "+ Bağla" menüsünün saf modeli (src/ui/bind/model.js; F6 T3b, U-BIND-UI-1..5).
// Aday listesi graph kural modülüyle aynı sonucu vermeli: menüde görünen her seçenek connection.add ile kabul
// edilir, görünmeyen her sinyal çıkışı reddedilir.
import { describe, it, expect } from 'vitest';
import {
  CURVE_LABELS,
  candidateSources,
  chipLabel,
  connectionFor,
  curveOptions,
  defaultMap,
  describeMap,
  isBindable,
  msToSmooth,
  needsAudio,
  outputLevel,
  readMapForm,
  signalColorOf,
  signalOperators,
  smoothToMs,
  sourceLabel,
} from '../../../src/ui/bind/model.js';
import { uiSettings } from '../../../src/ui/params.js';
import { createStore } from '../../../src/core/graph/index.js';
import { config, registry } from '../core/fixtures.js';
import { operators } from '../../../src/operators/registry.js';

const S = uiSettings(config);
const add = (store, operator, extra = {}) => {
  const r = store.dispatch({ type: 'node.add', operator, ...extra });
  expect(r.ok).toBe(true);
  return r.id;
};
const flat = (groups) => groups.flatMap((g) => g.outputs.map((o) => `${g.node}.${o.key}`));

/** Kural modülüyle eşdeğerlik: her sinyal çıkışı için connection.add denemesi (kopya store'da). */
function acceptedByRules(store, target, param) {
  const ok = [];
  for (const id of store.state.order) {
    const n = store.state.nodes[id];
    if (n.kind !== 'signal') continue;
    for (const out of Object.keys(store.registry.entry(n.type)?.outputs ?? {})) {
      const probe = createStore({ registry, config });
      probe.load(store.state);
      const r = probe.dispatch({ type: 'connection.add', from: { node: id, output: out }, to: { node: target, param } });
      if (r.ok) ok.push(`${id}.${out}`);
    }
  }
  return ok;
}

describe('U-BIND-UI-1 aday kaynaklar', () => {
  it('nesne parametresi: sahnedeki tüm sinyal çıkışları, kural modülüyle aynı küme', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    const l1 = add(store, 'lfo');
    const l2 = add(store, 'lfo');
    const groups = candidateSources(store.state, store.registry, box, 'x', S);
    expect(groups.map((g) => g.node)).toEqual([l1, l2]);
    expect(groups[0].outputs.map((o) => o.key)).toEqual(['value', 'phase']);
    expect(groups[0].outputs[0]).toMatchObject({ label: 'Değer', min: 0, max: 1 });
    expect(flat(groups).sort()).toEqual(acceptedByRules(store, box, 'x').sort());
  });

  it('kendisi ve döngü yaratacak kaynak hariç (sinyal → sinyal zinciri)', () => {
    const store = createStore({ registry, config });
    const a = add(store, 'lfo');
    const b = add(store, 'lfo');
    const c = add(store, 'lfo');
    // a → b → c zinciri
    expect(store.dispatch({ type: 'connection.add', from: { node: a, output: 'value' }, to: { node: b, param: 'rate' } }).ok).toBe(true);
    expect(store.dispatch({ type: 'connection.add', from: { node: b, output: 'value' }, to: { node: c, param: 'rate' } }).ok).toBe(true);
    const forA = candidateSources(store.state, store.registry, a, 'depth', S);
    expect(forA.map((g) => g.node)).toEqual([]); // b ve c a'ya bağlanırsa döngü; a kendisi
    expect(flat(forA)).toEqual(acceptedByRules(store, a, 'depth'));
    const forC = candidateSources(store.state, store.registry, c, 'depth', S);
    expect(forC.map((g) => g.node)).toEqual([a, b]);
    expect(flat(forC).sort()).toEqual(acceptedByRules(store, c, 'depth').sort());
  });

  it('zaten bağlı parametre (çift bağlama) ve eksik düğüm → aday yok', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    const l = add(store, 'lfo');
    store.dispatch({ type: 'connection.add', from: { node: l, output: 'value' }, to: { node: box, param: 'x' } });
    expect(candidateSources(store.state, store.registry, box, 'x', S)).toEqual([]);
    expect(candidateSources(store.state, store.registry, 'yok', 'x', S)).toEqual([]);
    expect(candidateSources(store.state, store.registry, box, 'y', S).length).toBe(1);
  });

  it('sinyal yoksa boş; eklenebilir sinyal operatörleri order sırasıyla "<ad> ekle"', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    expect(candidateSources(store.state, store.registry, box, 'x', S)).toEqual([]);
    expect(signalOperators(store.registry)).toEqual([{ type: 'lfo', label: 'LFO ekle' }]);
  });
});

describe('U-BIND-UI-5 bağlanamaz parametre', () => {
  it('enum, renk, metin, bool ve bindable:false sayı: isBindable false, aday üretilmez', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    add(store, 'lfo');
    const specs = store.registry.specs('box');
    for (const k of ['form', 'color', 'label', 'visible', 'seed']) {
      expect(isBindable(specs[k]), k).toBe(false);
      expect(candidateSources(store.state, store.registry, box, k, S), k).toEqual([]);
      expect(acceptedByRules(store, box, k), k).toEqual([]);
    }
    expect(isBindable(specs.x)).toBe(true);
    expect(isBindable(specs.opacity)).toBe(true);
  });
});

describe('U-BIND-UI-2 varsayılan eşleme', () => {
  it('aralık = [min, max], yumuşatma 0, linear, ters yok; store varsayılanıyla aynı', () => {
    const spec = { type: 'number', min: -3, max: 3 };
    expect(defaultMap(spec, config)).toEqual({ range: [-3, 3], smooth: 0, curve: 'linear', invert: false });
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    const l = add(store, 'lfo');
    const r = store.dispatch({ type: 'connection.add', from: { node: l, output: 'value' }, to: { node: box, param: 'x' } });
    expect(store.state.connections[r.id].map).toEqual(defaultMap(store.registry.specs('box').x, config));
    expect(connectionFor(store.state, box, 'x').id).toBe(r.id);
    expect(connectionFor(store.state, box, 'y')).toBeNull();
  });
});

describe('U-BIND-UI-3 smooth ↔ ms', () => {
  const max = config.signals.smoothMaxSec;
  it('ms = smooth × smoothMaxSec × 1000; K7: 200 ms → 0,2', () => {
    expect(smoothToMs(0.2, 1)).toBe(200);
    expect(msToSmooth(200, 1, config.connection.smooth)).toBe(0.2);
    expect(msToSmooth(200, 2, config.connection.smooth)).toBe(0.1);
    expect(smoothToMs(0.08, 1)).toBe(80);
  });
  it('gidiş-dönüş ve kırpma', () => {
    for (const ms of [0, 10, 80, 200, 999, 1000]) {
      expect(smoothToMs(msToSmooth(ms, max, config.connection.smooth), max)).toBe(Math.min(ms, max * 1000));
    }
    expect(msToSmooth(-5, max, config.connection.smooth)).toBe(config.connection.smooth.min);
    expect(msToSmooth(1e9, max, config.connection.smooth)).toBe(config.connection.smooth.max);
    expect(msToSmooth(100, 0, config.connection.smooth)).toBe(0);
  });
});

describe('U-BIND-UI-4 eğri adları', () => {
  it('Türkçe etiket kümesi config.connection.curves ile aynı', () => {
    expect(Object.keys(CURVE_LABELS).sort()).toEqual([...config.connection.curves].sort());
    expect(curveOptions(config).map((o) => o.label)).toEqual(['Doğrusal', 'Yavaş başla', 'Yavaş bit', 'Yumuşak']);
    expect(curveOptions(config).map((o) => o.value)).toEqual([...config.connection.curves]);
  });
});

describe('form ve özet', () => {
  const spec = { type: 'number', min: -3, max: 3, step: 0.01 };
  const form = { lo: '-1', hi: '1,5', ms: '200', curve: 'ease-in', invert: true };

  it('readMapForm: geçerli form → eşleme (store ile kabul edilir)', () => {
    const r = readMapForm(form, spec, config);
    expect(r).toEqual({ ok: true, map: { range: [-1, 1.5], smooth: 0.2, curve: 'ease-in', invert: true } });
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    const l = add(store, 'lfo');
    expect(store.dispatch({ type: 'connection.add', from: { node: l, output: 'value' }, to: { node: box, param: 'x' }, map: r.map }).ok).toBe(true);
  });

  it('readMapForm: boş/aralık dışı/eksi ms/bilinmeyen eğri → alan adıyla hata', () => {
    expect(readMapForm({ ...form, lo: '' }, spec, config)).toMatchObject({ ok: false, field: 'lo' });
    expect(readMapForm({ ...form, hi: 'x' }, spec, config)).toMatchObject({ ok: false, field: 'hi' });
    expect(readMapForm({ ...form, hi: '4' }, spec, config)).toMatchObject({ ok: false, field: 'hi' });
    expect(readMapForm({ ...form, ms: '-1' }, spec, config)).toMatchObject({ ok: false, field: 'ms' });
    expect(readMapForm({ ...form, ms: '' }, spec, config)).toMatchObject({ ok: false, field: 'ms' });
    expect(readMapForm({ ...form, curve: 'zigzag' }, spec, config)).toMatchObject({ ok: false, field: 'curve' });
  });

  it('describeMap: varsayılanlar yazılmaz; tasarım biçimi', () => {
    expect(describeMap(defaultMap(spec, config), spec, config, S)).toBe('tam aralık');
    expect(describeMap({ range: [0.1, 0.9], smooth: 0.08, curve: 'linear', invert: false }, spec, config, S)).toBe('0.10–0.90 · yumuşat 80 ms');
    expect(describeMap({ range: [-3, 3], smooth: 0, curve: 'ease-out', invert: true }, spec, config, S)).toBe('yavaş bit · ters');
  });

  it('chipLabel, sourceLabel (türde tek düğüm → operatör adı, çoksa düğüm adı), renk, seviye', () => {
    const store = createStore({ registry, config });
    const l1 = add(store, 'lfo');
    expect(sourceLabel(store.state, store.registry, l1)).toBe('LFO');
    const l2 = add(store, 'lfo', { name: 'Yavaş' });
    expect(sourceLabel(store.state, store.registry, l1)).toBe(store.state.nodes[l1].name);
    expect(sourceLabel(store.state, store.registry, l2)).toBe('Yavaş');
    expect(chipLabel('LFO', 'Değer')).toBe('LFO · Değer');
    expect(signalColorOf('lfo', S)).toBe('sig-lfo');
    expect(signalColorOf('audio', S)).toBe('sig-audio');
    expect(signalColorOf('box', S)).toBeNull();
    expect(signalColorOf('constructor', S)).toBeNull();
    expect(outputLevel(0.5, { min: 0, max: 1 })).toBe(0.5);
    expect(outputLevel(120, { min: 0, max: 240 })).toBe(0.5);
    expect(outputLevel(5, { min: 0, max: 1 })).toBe(1);
    expect(outputLevel(NaN, { min: 0, max: 1 })).toBe(0);
    expect(outputLevel(1, { min: 1, max: 1 })).toBe(0);
  });
});

describe('K100 needsAudio: Inspector ses Kaynak seçicisi koşulu (manifest needs)', () => {
  it('needs içinde audio olan her manifest true (ses sinyali, görselleştirici); diğerleri false', () => {
    expect(needsAudio({ id: 'x', needs: ['audio'] })).toBe(true);
    expect(needsAudio({ id: 'x', needs: ['body', 'audio'] })).toBe(true);
    expect(needsAudio(operators.get('audio'))).toBe(true);
    expect(needsAudio(operators.get('shape'))).toBe(false);
    expect(needsAudio({ id: 'x', needs: ['hand'] })).toBe(false);
    for (const bad of [{ id: 'x' }, { needs: 'audio' }, { needs: null }, null, undefined]) expect(needsAudio(bad), String(bad)).toBe(false);
  });
});
