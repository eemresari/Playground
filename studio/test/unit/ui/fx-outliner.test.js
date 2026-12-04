// fx-outliner.test.js: F10a1 T92 arayüz saf mantığı (ADR-0030; K194-K196). Sahte fx manifestiyle, DOM/GPU yok.
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import {
  displayIds, fxIds, fxRows, outlinerRows, activeFxCount, fxLimitHint, moveIndexForAsc, libraryGroups, flattenGroups, LIBRARY_GROUPS,
} from '../../../src/ui/outliner-model.js';
import { groupParamKeys } from '../../../src/ui/controls/noderef.js';
import { dropParams } from '../../../src/ui/edit/edit-model.js';
import { config, manifests, registry as baseRegistry, rng, fixedNow } from '../core/fixtures.js';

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

  it('fx yokken boş', () => {
    const s = newStore();
    add(s, 'box');
    expect(fxIds(s.state)).toEqual([]);
    expect(fxRows(s.state, deps)).toEqual([]);
  });
});

describe('K195 moveIndexForAsc: sürükle = node.move, tek geri al', () => {
  const order = ['x', 'a', 'o', 'b', 'c']; // x/o nesne ya da sinyal (araya karışmış)
  const display = ['a', 'b', 'c'];
  const apply = (id, index) => {
    const o = order.filter((k) => k !== id);
    o.splice(index, 0, id);
    return o.filter((k) => display.includes(k));
  };
  it('son satır en üste (aralık 0)', () => {
    expect(apply('c', moveIndexForAsc({ order, display, id: 'c', gap: 0 }))).toEqual(['c', 'a', 'b']);
  });
  it('ilk satır sona (aralık N)', () => {
    expect(apply('a', moveIndexForAsc({ order, display, id: 'a', gap: 3 }))).toEqual(['b', 'c', 'a']);
  });
  it('ortaya (aralık 2: b ile c arası)', () => {
    expect(apply('a', moveIndexForAsc({ order, display, id: 'a', gap: 2 }))).toEqual(['b', 'a', 'c']);
  });
  it('yer değişmiyorsa null; geçersiz aralık null', () => {
    expect(moveIndexForAsc({ order, display, id: 'b', gap: 1 })).toBeNull();
    expect(moveIndexForAsc({ order, display, id: 'b', gap: 2 })).toBeNull();
    expect(moveIndexForAsc({ order, display, id: 'b', gap: 9 })).toBeNull();
    expect(moveIndexForAsc({ order, display, id: 'zz', gap: 0 })).toBeNull();
  });
  it('gerçek store: tek undo ile eski sıra, nesne sırası değişmez', () => {
    const s = newStore();
    const box = add(s, 'box');
    const a = add(s, 'sepyaFx');
    const b = add(s, 'filmFx');
    const c = add(s, 'izFx');
    const index = moveIndexForAsc({ order: s.state.order, display: fxIds(s.state), id: c, gap: 0 });
    const undo0 = s.history.undo;
    expect(s.dispatch({ type: 'node.move', id: c, index }).ok).toBe(true);
    expect(fxIds(s.state)).toEqual([c, a, b]);
    expect(displayIds(s.state)).toEqual([box]);
    expect(s.history.undo).toBe(undo0 + 1);
    expect(s.undo()).toBe(true);
    expect(fxIds(s.state)).toEqual([a, b, c]);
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
  it('mix değeri ya da bağlantısı sayımı değiştirmez', () => {
    const state = {
      order: ['f', 'l'],
      nodes: { f: { kind: 'fx', enabled: true, params: { mix: 0 } }, l: { kind: 'signal', enabled: true, params: {} } },
      connections: { c1: { to: { node: 'f', param: 'mix' }, from: { node: 'l', output: 'out' } } },
    };
    expect(activeFxCount(state)).toBe(1);
    state.connections = {};
    expect(activeFxCount(state)).toBe(1);
  });
  it('sınır aşılınca tek satır ipucu, yoksa null', () => {
    const state = { order: [], nodes: {}, connections: {} };
    for (let i = 0; i < max + 1; i++) {
      state.order.push(`f${i}`);
      state.nodes[`f${i}`] = { kind: 'fx', enabled: true, params: { mix: 1 } };
    }
    expect(fxLimitHint(state, max)).toMatch(new RegExp(`${max + 1} aktif.*en çok ${max}`));
    state.nodes.f0.enabled = false;
    expect(fxLimitHint(state, max)).toBeNull();
    expect(fxLimitHint(state, 0)).toBeNull();
  });
});

describe('K194 Kütüphane "Çıktı efektleri" grubu', () => {
  const all = [...manifests, ...fxManifests];
  it('grup tanımı ve kart sayısı = fx manifestleri; mevcut gruplar aynen', () => {
    expect(LIBRARY_GROUPS.map((g) => g.id)).toEqual(['objects', 'signals', 'fx']);
    const g = libraryGroups(all).find((x) => x.id === 'fx');
    expect(g.label).toBe('Çıktı efektleri');
    expect(g.items.map((m) => m.id)).toEqual(fxManifests.map((m) => m.id));
    expect(libraryGroups(all).find((x) => x.id === 'objects').items.every((m) => m.kind === 'object')).toBe(true);
    expect(flattenGroups(libraryGroups(all)).some((m) => m.kind === 'fx')).toBe(true);
  });
  it('arama fx kartlarını da süzer (Türkçe katlama)', () => {
    const g = libraryGroups(all, 'iz').find((x) => x.id === 'fx');
    expect(g.items.map((m) => m.id)).toEqual(['izFx']);
    expect(libraryGroups(all, 'sepya').map((x) => x.id)).toEqual(['fx']);
  });
  it('fx konum almaz: edit bildirmediği için bırakma parametresi boş', () => {
    expect(dropParams({ manifest: fxManifests[0] }, { x: 0.3, y: -0.2 }, 1.78, {})).toEqual({});
  });
});

describe('K196 Inspector: mix temel grubun ilk satırı', () => {
  const specs = {
    amount: { type: 'number', group: 'temel' },
    mix: { type: 'number', group: 'temel' },
    adv: { type: 'number', group: 'gelismis' },
  };
  it('mix manifest sırasından bağımsız ilk', () => {
    expect(groupParamKeys(['amount', 'mix', 'adv'], specs)).toEqual({ basic: ['mix', 'amount'], advanced: ['adv'] });
  });
  it('mix yoksa (nesne) sıra değişmez', () => {
    const { mix, ...rest } = specs;
    expect(groupParamKeys(['amount', 'adv'], rest).basic).toEqual(['amount']);
  });
});
