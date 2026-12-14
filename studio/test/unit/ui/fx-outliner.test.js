// fx-outliner.test.js: F10a1 T92 arayüz saf mantığı (ADR-0030; K194-K196). Sahte fx manifestiyle, DOM/GPU yok.
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { displayIds, fxIds, fxRows, outlinerRows, activeFxCount, fxLimitHint } from '../../../src/ui/outliner-model.js';
import { groupParamKeys } from '../../../src/ui/controls/noderef.js';
import { config, registry as baseRegistry, rng, fixedNow } from '../core/fixtures.js';

const noop = () => ({ build: (input) => input, setParams() {}, dispose() {} });
const fx = (id, name, extra = {}) => ({
  id, kind: 'fx', name, description: 'test', tags: ['efekt'], fx: { black: 'zero' },
  params: { amount: { type: 'number', min: 0, max: 1, default: 0.5, label: 'Miktar' } },
  create: noop, ...extra,
});
const fxManifests = [fx('sepyaFx', 'Sepya'), fx('filmFx', 'Film'), fx('izFx', 'İz')];
const registry = new Map([...baseRegistry, ...fxManifests.map((m) => [m.id, m])]);
const newStore = () => createStore({ registry, config, random: rng(7), now: fixedNow });
const add = (store, operator) => {
  const r = store.dispatch({ type: 'node.add', operator });
  expect(r.ok, JSON.stringify(r.error)).toBe(true);
  return r.id;
};
const deps = { hasOperator: (t) => registry.has(t), signalColors: {}, maxDots: 3 };


describe('K195 fxIds / outlinerRows: nesne ve fx listeleri ayrı', () => {
  it('fx uygulanma sırasıyla (order artan), object listesine karışmaz', () => {
    const s = newStore();
    const a = add(s, 'sepyaFx');
    const box = add(s, 'box');
    const b = add(s, 'filmFx');
    expect(fxIds(s.state)).toEqual([a, b]);
    expect(displayIds(s.state)).toEqual([box]);
    expect(outlinerRows(s.state, deps).map((r) => r.id)).toEqual([box]);
    expect(fxRows(s.state, deps).map((r) => [r.id, r.name, r.enabled, r.missing])).toEqual([
      [a, s.state.nodes[a].name, true, false], [b, s.state.nodes[b].name, true, false],
    ]);
  });

});

describe('activeFxCount / fxLimitHint (config.fx.maxActive)', () => {
  const max = config.fx.maxActive;
  it('yalnız enabled sayılır (mix sınırı etkilemez; render fxEligible ile aynı)', () => {
    const s = newStore();
    const a = add(s, 'sepyaFx');
    const b = add(s, 'filmFx');
    add(s, 'izFx');
    expect(activeFxCount(s.state)).toBe(3);
    s.dispatch({ type: 'node.setEnabled', id: a, enabled: false });
    s.dispatch({ type: 'node.setParam', id: b, key: 'mix', value: 0 });
    expect(activeFxCount(s.state)).toBe(2);
  });
});

describe('fx.gate: kapalı gate sayılmaz (F15c3)', () => {
  const gated = fx('gateFx', 'Gate', { fx: { black: 'zero', gate: 'ac' }, params: { ac: { type: 'bool', default: false, label: 'Aç' } } });
  const reg = new Map([...registry, [gated.id, gated]]);
  it('activeFxCount / fxLimitHint gate false iken saymaz, true olunca sayar', () => {
    const s = createStore({ registry: reg, config, random: rng(7), now: fixedNow });
    const a = s.dispatch({ type: 'node.add', operator: 'gateFx' }).id;
    for (const op of ['sepyaFx', 'filmFx', 'izFx']) s.dispatch({ type: 'node.add', operator: op });
    expect(activeFxCount(s.state, reg)).toBe(3);
    expect(activeFxCount(s.state)).toBe(4); // registry yoksa gate yok sayılır
    s.dispatch({ type: 'node.setParam', id: a, key: 'ac', value: true });
    expect(activeFxCount(s.state, reg)).toBe(4);
    expect(fxLimitHint(s.state, 3, reg)).toMatch(/4 aktif/);
    s.dispatch({ type: 'node.setParam', id: a, key: 'ac', value: false });
    expect(fxLimitHint(s.state, 3, reg)).toBeNull();
  });
});

describe('K196 Inspector: mix temel grubun ilk satırı', () => {
  const specs = {
    amount: { type: 'number', group: 'temel' },
    mix: { type: 'number', group: 'temel' },
    adv: { type: 'number', group: 'gelismis' },
  };
  it('mix yoksa (nesne) sıra değişmez', () => {
    const { mix, ...rest } = specs;
    expect(groupParamKeys(['amount', 'adv'], rest).basic).toEqual(['amount']);
  });
});

describe('F19b2 fx satırı hedef alt metni (fxRows.target / targetWarn)', () => {
  it('hedefsiz: "Tüm çıktı"; hedefli: nesne adı; boş küme: "Hedef yok" + uyarı', () => {
    const s = newStore();
    const box = add(s, 'box');
    const a = add(s, 'sepyaFx');
    const b = add(s, 'filmFx');
    const c = add(s, 'izFx');
    expect(s.dispatch({ type: 'node.setTargets', id: b, targets: [box] }).ok).toBe(true);
    expect(s.dispatch({ type: 'node.setTargets', id: c, targets: [] }).ok).toBe(true);
    const rows = fxRows(s.state, deps);
    expect(rows.map((r) => [r.id, r.target, r.targetWarn])).toEqual([
      [a, 'Tüm çıktı', false], [b, s.state.nodes[box].name, false], [c, 'Hedef yok', true],
    ]);
  });
});
