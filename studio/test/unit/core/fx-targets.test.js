// fx-targets.test.js: core/graph/fxTargets.js (ADR-0042; F19b1 K13-K14): hedef kuralları ve katman planı.
import { describe, it, expect } from 'vitest';
import { createStore, planFxLayers, layerKey, targetable, checkFxTargets } from '../../../src/core/graph/index.js';
import { fxRegistry as registry, config, rng, fixedNow } from './fixtures.js';

function scene() {
  const store = createStore({ registry, config, random: rng(5), now: fixedNow });
  const add = (operator, extra = {}) => {
    const r = store.dispatch({ type: 'node.add', operator, ...extra });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    return r.id;
  };
  return { store, add };
}
const caps = { maxLayers: 3, maxLayerRings: 6 };
const plan = (store, c = caps) => planFxLayers(store.state, store.registry, c);

describe('fxTargets: targetable / layerKey / checkFxTargets', () => {
  it('layerKey sıra ve tekrardan bağımsız', () => {
    expect(layerKey(['b', 'a'])).toBe(layerKey(['a', 'b', 'a']));
    expect(layerKey([])).toBe('');
    expect(layerKey(['a'])).not.toBe(layerKey(['a', 'b']));
  });

  it('targetable: object evet; fx, signal, bodyLight, eksik düğüm hayır; eksik operatörlü object evet', () => {
    const { store, add } = scene();
    const box = add('box');
    const lfo = add('lfo');
    const fx = add('blur');
    const body = add('bodyfx');
    const s = store.state.nodes;
    expect(targetable(s[box], store.registry)).toBe(true);
    expect(targetable(s[lfo], store.registry)).toBe(false);
    expect(targetable(s[fx], store.registry)).toBe(false);
    expect(targetable(s[body], store.registry)).toBe(false);
    expect(targetable(undefined, store.registry)).toBe(false);
    expect(targetable({ kind: 'object', type: 'yok' }, store.registry)).toBe(true);
    expect(targetable(s[box], (t) => registry.get(t) && { bodyLight: false })).toBe(true);
  });

  it('checkFxTargets: targets yok → null; kendisi → kind', () => {
    const ctx = { nodeOf: () => undefined, entryOf: () => undefined, others: [] };
    expect(checkFxTargets({ id: 'f' }, ctx)).toBeNull();
    const node = { id: 'f', targets: ['f'] };
    expect(checkFxTargets(node, { ...ctx, nodeOf: () => ({ kind: 'fx', type: 'blur' }) })?.code).toBe('fx-target-kind');
  });
});

describe('K13 planFxLayers: katman kümeleme ve sınırlar', () => {
  it('aynı küme (sıra önemsiz) tek katman, fx sırası state.order; katman sırası ilk fx indeksine göre', () => {
    const { store, add } = scene();
    const a = add('box');
    const b = add('box');
    const c = add('box');
    const f1 = add('blur', { targets: [c] });
    const f2 = add('blur', { targets: [a, b] });
    const f3 = add('blur', { targets: [c] });
    const f4 = add('blur', { targets: [b, a] });
    const g = add('blur');
    const p = plan(store);
    expect(p.layers.map((l) => l.fx)).toEqual([[f1, f3], [f2, f4]]);
    expect(p.layers[0].targets).toEqual([c]);
    expect(p.layers[1].key).toBe(layerKey([a, b]));
    expect(p.skipped).toEqual([]);
    expect(p.global).toEqual([g]);
  });

  it('devre dışı / mix=0 / gate kapalı fx katman kurmaz; hedefler tabanda kalır', () => {
    const { store, add } = scene();
    const a = add('box');
    const b = add('box');
    const f1 = add('blur', { targets: [a] });
    const f2 = add('blur', { targets: [b], params: { mix: 0 } });
    const f3 = add('gated', { targets: [a], params: { on: false } });
    expect(plan(store).layers.map((l) => l.fx)).toEqual([[f1]]);
    store.dispatch({ type: 'node.setEnabled', id: f1, enabled: false });
    expect(plan(store).layers).toEqual([]);
    store.dispatch({ type: 'node.setParam', id: f3, key: 'on', value: true });
    expect(plan(store).layers.map((l) => l.fx)).toEqual([[f3]]);
    expect(f2).toBeTruthy();
  });

  it('devre dışı hedef katman hedefinden düşer; hiç hedef kalmazsa katman kurulmaz', () => {
    const { store, add } = scene();
    const a = add('box');
    const b = add('box');
    const f = add('blur', { targets: [a, b] });
    store.dispatch({ type: 'node.setEnabled', id: a, enabled: false });
    expect(plan(store).layers).toEqual([{ key: layerKey([a, b]), targets: [b], fx: [f] }]);
    store.dispatch({ type: 'node.setEnabled', id: b, enabled: false });
    expect(plan(store).layers).toEqual([]);
  });

  it('maxLayers=3 aşımı: 4. katman atlanır + skipped', () => {
    const { store, add } = scene();
    const boxes = [add('box'), add('box'), add('box'), add('box')];
    const fx = boxes.map((b) => add('blur', { targets: [b] }));
    const p = plan(store);
    expect(p.layers.map((l) => l.fx)).toEqual(fx.slice(0, 3).map((f) => [f]));
    expect(p.skipped).toEqual([{ key: boxes[3], targets: [boxes[3]], fx: [fx[3]], reason: 'maxLayers' }]);
  });

  it('maxLayerRings=6 aşımı: kalan halkalar atlanır + skipped; sığmayan katman hiç kurulmaz', () => {
    const { store, add } = scene();
    const a = add('box');
    const b = add('box');
    const first = Array.from({ length: 5 }, () => add('blur', { targets: [a] }));
    const second = [add('blur', { targets: [b] }), add('blur', { targets: [b] })];
    const p = plan(store);
    expect(p.layers.map((l) => l.fx)).toEqual([first, [second[0]]]);
    expect(p.skipped).toEqual([{ key: b, targets: [b], fx: [second[1]], reason: 'maxLayerRings' }]);
    const p0 = plan(store, { maxLayers: 3, maxLayerRings: 5 });
    expect(p0.layers.map((l) => l.fx)).toEqual([first]);
    expect(p0.skipped[0].fx).toEqual(second);
  });
});

describe('K14 planFxLayers: atıl [] ve tüm-çıktı sayımı', () => {
  it('[] hiç katman/halka üretmez, halka bütçesini yemez; global de değildir', () => {
    const { store, add } = scene();
    const a = add('box');
    const idle = Array.from({ length: 8 }, () => add('blur', { targets: [] }));
    const f = add('blur', { targets: [a] });
    const p = plan(store);
    expect(p.layers).toEqual([{ key: a, targets: [a], fx: [f] }]);
    expect(p.skipped).toEqual([]);
    expect(p.global).toEqual([]);
    expect(idle).toHaveLength(8);
  });

  it('tüm-çıktı fx\'ler katman bütçesine sayılmaz (global listede; maxActive render\'ın işi)', () => {
    const { store, add } = scene();
    const a = add('box');
    const globals = Array.from({ length: 8 }, () => add('blur'));
    const f = add('blur', { targets: [a] });
    const p = plan(store, { maxLayers: 3, maxLayerRings: 1 });
    expect(p.layers.map((l) => l.fx)).toEqual([[f]]);
    expect(p.global).toEqual(globals);
    expect(p.skipped).toEqual([]);
  });

  it('mix=0 fx halka kurmaz; mix sinyale BAĞLIYSA (isMixBound) taban 0 olsa da etkin sayılır', () => {
    const { store, add } = scene();
    const a = add('box');
    const f = add('blur', { targets: [a], params: { mix: 0 } });
    expect(plan(store).layers).toEqual([]);
    const bound = (id) => id === f;
    expect(plan(store, { ...caps, isMixBound: bound }).layers).toEqual([{ key: a, targets: [a], fx: [f] }]);
    expect(plan(store, { ...caps, isMixBound: () => false }).layers).toEqual([]);
  });

  it('eksik operatörlü fx halka kurmaz', () => {
    const { store, add } = scene();
    const a = add('box');
    const f = add('blur', { targets: [a] });
    const p = planFxLayers(store.state, (t) => (t === 'blur' ? undefined : store.registry.entry(t)), caps);
    expect(p.layers).toEqual([]);
    expect(p.global).toEqual([]);
    expect(f).toBeTruthy();
  });
});

describe('bodyLight manifest işareti (ADR-0042 §6, E1 doğrulaması e)', () => {
  it('beş beden efekti (fromLegacyEffect) bodyLight; başka hiçbir operatör değil', async () => {
    const { operators } = await import('../../../src/operators/registry.js');
    const body = [...operators.values()].filter((m) => m.bodyLight === true).map((m) => m.id).sort();
    expect(body).toEqual(['cyberScan', 'gommage', 'hologram', 'neonGlitch', 'silhouetteGlow']);
  });
});
