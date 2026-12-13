// bridge.js: çıktı efekti (`kind: 'fx'`) düğümleri (F10a1 T91; ADR-0030). Sahte fx manifestleri, gerçek store, sahte zincir alıcısı.
import { describe, it, expect, vi } from 'vitest';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

function fxOp(id, extra = {}, fxDecl = { black: 'zero' }) {
  return {
    id, kind: 'fx', name: id, description: 't', fx: fxDecl,
    params: { amount: { type: 'number', min: 0, max: 10, default: 1, label: 'Miktar' } },
    create: vi.fn(() => ({ build: vi.fn(), setParams: vi.fn(), update: vi.fn(), dispose: vi.fn(), ...extra })),
  };
}
const duz = {
  id: 'duz', kind: 'object', name: 'duz', description: 't',
  params: { a: { type: 'number', min: 0, max: 10, default: 1, label: 'A' } },
  create: vi.fn(() => ({ objects: [new Object3D()], setParams: vi.fn(), dispose: vi.fn() })),
};
const lfo = {
  id: 'lfo', kind: 'signal', name: 'lfo', description: 't', params: {}, outputs: { value: { label: 'D', min: 0, max: 1 } },
  create: () => ({ setParams() {}, read: () => ({ value: 0.5 }), dispose() {} }),
};

function setup(manifests = [fxOp('fxA'), fxOp('fxB', {}, { black: 'halo', feedback: true }), duz, lfo], withFx = true) {
  const registry = new Map(manifests.map((m) => [m.id, m]));
  const store = createStore({ registry, config, random: rng(3), now: fixedNow });
  const fx = { setChain: vi.fn(), update: vi.fn() };
  const scene = new Scene();
  const bridge = createBridge({
    store, registry, scene, config, warn: vi.fn(),
    context: Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) }),
    ...(withFx ? { fx } : {}),
  });
  const add = (operator) => {
    const r = store.dispatch({ type: 'node.add', operator });
    expect(r.ok).toBe(true);
    return r.id;
  };
  return { store, bridge, fx, scene, add, registry };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const frame = { dt: 0.016, now: 1, outAspect: 16 / 9 };
const last = (fx) => fx.setChain.mock.calls.at(-1)[0];

describe('U-FXBRIDGE çıktı efekti düğümleri', () => {
  it('fx düğümü yokken zincir alıcısına hiç dokunulmaz', async () => {
    const { bridge, fx, add } = setup();
    add('duz');
    await tick();
    bridge.update(frame);
    bridge.update(frame);
    expect(fx.setChain).not.toHaveBeenCalled();
    expect(fx.update).not.toHaveBeenCalled();
  });

  it('zincir sırası state.order sırasıdır; node.move sonraki karede sırayı değiştirir', async () => {
    const { bridge, store, fx, add } = setup();
    const a = add('fxA');
    const b = add('fxB');
    await tick();
    bridge.update(frame);
    expect(last(fx).map((h) => h.id)).toEqual([a, b]);
    expect(last(fx)[1]).toMatchObject({ black: 'halo', feedback: true, enabled: true, mix: 1 });
    expect(last(fx)[0]).toMatchObject({ black: 'zero', feedback: false });
    expect(fx.update).toHaveBeenCalledWith(frame);
    expect(store.dispatch({ type: 'node.move', id: b, index: 0 }).ok).toBe(true);
    bridge.update(frame);
    expect(last(fx).map((h) => h.id)).toEqual([b, a]);
  });

  it('sinyale bağlı mix çözülmüş değerle gelir', async () => {
    const { bridge, store, fx, add } = setup();
    const a = add('fxA');
    const s = add('lfo');
    await tick();
    const r = store.dispatch({ type: 'connection.add', from: { node: s, output: 'value' }, to: { node: a, param: 'mix' } });
    if (!r.ok) throw new Error(JSON.stringify(r));
    bridge.update(frame);
    bridge.update(frame);
    expect(last(fx)[0].mix).toBeCloseTo(0.5, 5);
  });

});

// K15 (F19b1 E3; ADR-0042): hedefli fx — grup taşıma + geri dönüş + sayaçlar. Sahte alıcı: katman sahnesi gerçek Scene.
function layerSetup(opts = {}) {
  const base = setup([fxOp('fxA'), fxOp('fxB'), duz, lfo]);
  const layerScenes = new Map();
  const fx = {
    setChain: vi.fn(),
    update: vi.fn(),
    setLayers: vi.fn((specs) => {
      for (const sp of specs) if (!layerScenes.has(sp.key)) layerScenes.set(sp.key, new Scene());
    }),
    sceneOf: vi.fn((key) => (opts.noRing ? null : (layerScenes.get(key) ?? null))),
    layerStats: vi.fn(() => ({ active: layerScenes.size, rings: 0 })),
  };
  const registry = base.registry;
  const store = createStore({ registry, config, random: rng(3), now: fixedNow });
  const scene = new Scene();
  const bridge = createBridge({
    store, registry, scene, config, warn: vi.fn(), fx,
    context: Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) }),
  });
  const add = (operator, extra = {}) => {
    const r = store.dispatch({ type: 'node.add', operator, ...extra });
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.id;
  };
  return { store, bridge, fx, scene, add, layerScenes };
}
const lastSpecs = (fx) => fx.setLayers.mock.calls.at(-1)[0];

describe('K15 hedefli fx: grup taşıma ve geri dönüş', () => {
  it('hedefli fx global zincire girmez; hedef grup katman sahnesine taşınır (renderOrder/visible korunur); taban nesnesi kalır', async () => {
    const { bridge, fx, scene, add, layerScenes } = layerSetup();
    const a = add('duz');
    const b = add('duz');
    const f = add('fxA', { targets: [a] });
    await tick();
    bridge.update(frame);
    expect(fx.setChain).not.toHaveBeenCalled();
    expect(lastSpecs(fx)).toHaveLength(1);
    expect(lastSpecs(fx)[0].items.map((i) => i.id)).toEqual([f]);
    expect(fx.update).toHaveBeenCalledWith(frame);
    const ga = bridge.get(a).group;
    const gb = bridge.get(b).group;
    expect(ga.parent).toBe(layerScenes.get(a));
    expect(gb.parent).toBe(scene);
    expect(ga.renderOrder).toBe(0);
    expect(ga.visible).toBe(true);
    expect(bridge.stats().layers).toMatchObject({ active: 1, skipped: 0 });
    bridge.update(frame);
    expect(ga.parent).toBe(layerScenes.get(a)); // idempotent
  });

  it('fx silinince / devre dışı kalınca / hedef kümesi değişince grup taban sahneye döner', async () => {
    const { bridge, store, fx, scene, add } = layerSetup();
    const a = add('duz');
    const f = add('fxA', { targets: [a] });
    await tick();
    bridge.update(frame);
    const ga = bridge.get(a).group;
    expect(ga.parent).not.toBe(scene);
    expect(store.dispatch({ type: 'node.setEnabled', id: f, enabled: false }).ok).toBe(true);
    bridge.update(frame);
    expect(ga.parent).toBe(scene);
    expect(ga.renderOrder).toBe(0);
    expect(fx.setLayers.mock.calls.at(-1)[0]).toEqual([]);
    expect(store.dispatch({ type: 'node.setEnabled', id: f, enabled: true }).ok).toBe(true);
    bridge.update(frame);
    expect(ga.parent).not.toBe(scene);
    expect(store.dispatch({ type: 'node.remove', id: f }).ok).toBe(true);
    bridge.update(frame);
    expect(ga.parent).toBe(scene);
  });

  it('halka kurulamadıysa (sceneOf null) nesneler tabanda kalır; hedefli fx yokken alıcıya hiç dokunulmaz', async () => {
    const { bridge, fx, scene, add } = layerSetup({ noRing: true });
    const a = add('duz');
    await tick();
    bridge.update(frame);
    expect(fx.setLayers).not.toHaveBeenCalled();
    expect(bridge.stats().layers).toEqual({ active: 0, rings: 0, skipped: 0 });
    add('fxA', { targets: [a] });
    bridge.update(frame);
    expect(fx.setLayers).toHaveBeenCalled();
    expect(bridge.get(a).group.parent).toBe(scene);
  });

  it('maxLayers aşımı atlanır: grup tabanda, stats.layers.skipped sayar', async () => {
    const { bridge, scene, add } = layerSetup();
    const objs = Array.from({ length: 4 }, () => add('duz'));
    objs.forEach((o) => add('fxA', { targets: [o] }));
    await tick();
    bridge.update(frame);
    expect(bridge.get(objs[3]).group.parent).toBe(scene);
    expect(bridge.get(objs[0]).group.parent).not.toBe(scene);
    expect(bridge.stats().layers.skipped).toBe(1);
  });

  it('mix sinyale bağlıysa taban 0 olsa da katman kalır (sökülüp kurulmaz); bağsız mix=0 katmanı kurmaz', async () => {
    const { bridge, store, fx, add } = layerSetup();
    const a = add('duz');
    const f = add('fxA', { targets: [a], params: { mix: 0 } });
    const s = add('lfo');
    await tick();
    bridge.update(frame);
    expect(fx.setLayers).not.toHaveBeenCalled();
    const r = store.dispatch({ type: 'connection.add', from: { node: s, output: 'value' }, to: { node: f, param: 'mix' } });
    if (!r.ok) throw new Error(JSON.stringify(r));
    bridge.update(frame);
    bridge.update(frame);
    expect(lastSpecs(fx)[0].items[0].mix).toBeCloseTo(0.5, 5);
    const calls = fx.setLayers.mock.calls.length;
    for (let i = 0; i < 5; i++) bridge.update(frame);
    expect(fx.setLayers.mock.calls.slice(calls).every((c) => c[0].length === 1)).toBe(true);
  });

  it('node.setTargets null↔dizi geçişinde aynı fx örneği iki zincirde birden bulunmaz', async () => {
    const { bridge, store, fx, add } = layerSetup();
    const a = add('duz');
    const f = add('fxA');
    const g = add('fxB', { targets: [a] });
    let globalIds = [];
    let layerIds = [];
    const overlaps = [];
    const check = () => overlaps.push(globalIds.filter((id) => layerIds.includes(id)));
    const origChain = fx.setChain;
    const origLayers = fx.setLayers;
    fx.setChain = vi.fn((list) => {
      origChain(list);
      globalIds = list.map((x) => x.id);
      check();
    });
    fx.setLayers = vi.fn((specs) => {
      origLayers(specs);
      layerIds = specs.flatMap((sp) => sp.items.map((x) => x.id));
      check();
    });
    await tick();
    bridge.update(frame);
    expect([globalIds, layerIds]).toEqual([[f], [g]]);
    expect(store.dispatch({ type: 'node.setTargets', id: f, targets: [a] }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setTargets', id: g, targets: null }).ok).toBe(true);
    bridge.update(frame);
    expect([globalIds, layerIds]).toEqual([[g], [f]]);
    expect(store.dispatch({ type: 'node.setTargets', id: f, targets: null }).ok).toBe(true);
    bridge.update(frame);
    expect(new Set([...globalIds, ...layerIds])).toEqual(new Set([f, g]));
    expect(layerIds).toEqual([]);
    expect(overlaps.every((o) => o.length === 0)).toBe(true);
  });
});
