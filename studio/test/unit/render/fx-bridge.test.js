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

// F20a2 Y8 (ADR-0046): yüzey köprüsü. Sahte yüzey alıcısı (sahne + en-boy), gerçek store/Scene.
function surfaceSetup() {
  const objOp = (id, extra = {}) => ({
    id, kind: 'object', name: id, description: 't', params: {}, ...extra,
    create: vi.fn((ctx) => ({ objects: [new Object3D()], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn(), ctx })),
  });
  const registry = new Map([objOp('o1'), objOp('o2'), fxOp('fxA'), fxOp('fxB')].map((m) => [m.id, m]));
  const real = createStore({ registry, config, random: rng(3), now: fixedNow });
  // Köprü o2'yi beden ışığı sayar (kural katmanı ise sayma: kural yüzeyli bodyLight'ı reddeder, köprü savunması ayrıca sınanır)
  const store = {
    get state() { return real.state; },
    subscribe: real.subscribe,
    registry: { ...real.registry, entry: (t) => (t === 'o2' ? { ...real.registry.entry(t), bodyLight: true } : real.registry.entry(t)) },
  };
  const scenes = new Map();
  const lastBy = { current: null };
  const surfaces = {
    sync: vi.fn((list, by) => {
      const live = new Set(list.filter((s) => s.enabled !== false).map((s) => s.id));
      for (const id of live) if (!scenes.has(id)) scenes.set(id, new Scene());
      for (const id of [...scenes.keys()]) if (!live.has(id)) scenes.delete(id);
      lastBy.current = by;
    }),
    sceneOf: (id) => scenes.get(id) ?? null,
    aspectOf: (id) => (scenes.has(id) ? 2 : null),
    update: vi.fn(),
  };
  const fx = { setChain: vi.fn(), update: vi.fn(), setLayers: vi.fn(), sceneOf: vi.fn(() => null), layerStats: vi.fn(() => ({ active: 0, rings: 0 })) };
  const scene = new Scene();
  const bridge = createBridge({
    store, registry, scene, config, warn: vi.fn(), fx, surfaces,
    context: Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) }),
  });
  const run = (c) => {
    const r = real.dispatch(c);
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.id;
  };
  return { real, bridge, scene, scenes, surfaces, fx, lastBy, run, add: (operator) => run({ type: 'node.add', operator }), addSurface: () => run({ type: 'surface.add' }) };
}

describe('Y8 yüzey köprüsü (ADR-0046)', () => {
  it('yüzeyli nesne yüzey sahnesine taşınır ve düğüm başına outAspect yüzey en-boyudur; ana katman düğümü etkilenmez', async () => {
    const { bridge, scene, scenes, run, add, addSurface } = surfaceSetup();
    const sid = addSurface();
    const a = add('o1');
    const b = add('o1');
    await tick();
    run({ type: 'node.setSurface', id: a, surface: sid });
    expect(bridge.get(a).group.parent).toBe(scenes.get(sid));
    expect(bridge.get(b).group.parent).toBe(scene);
    bridge.update(frame);
    bridge.update(frame);
    expect(bridge.get(a).group.parent).toBe(scenes.get(sid)); // idempotent
    expect(bridge.get(a).instance.ctx.space.outAspect()).toBe(2);
    expect(bridge.get(b).instance.ctx.space.outAspect()).toBe(16 / 9);
    expect(bridge.get(a).instance.update.mock.calls.at(-1)[0].outAspect).toBe(2);
    expect(bridge.get(b).instance.update.mock.calls.at(-1)[0].outAspect).toBe(16 / 9);
  });

  it.each(['remove', 'unassign'])('yüzey %s olunca nesne ana sahneye döner (renderOrder/visible korunur)', async (how) => {
    const { bridge, scene, scenes, run, add, addSurface } = surfaceSetup();
    const sid = addSurface();
    const a = add('o1');
    await tick();
    run({ type: 'node.setSurface', id: a, surface: sid });
    const g = bridge.get(a).group;
    expect(g.parent).toBe(scenes.get(sid));
    const prevScene = scenes.get(sid);
    if (how === 'remove') run({ type: 'surface.remove', id: sid });
    else run({ type: 'node.setSurface', id: a, surface: null });
    expect(g.parent).toBe(scene);
    expect(prevScene.children).not.toContain(g);
    expect(g.visible).toBe(true);
    expect(bridge.get(a).instance.ctx.space.outAspect()).toBe(16 / 9);
  });

  it('kapalı yüzey: nesne çizilmez (ana sahnede de değil, park), visible/renderOrder korunur; açılınca yüzey sahnesine, silinince ana sahneye döner', async () => {
    const { bridge, scene, scenes, surfaces, run, add, addSurface } = surfaceSetup();
    const sid = addSurface();
    const a = add('o1');
    await tick();
    run({ type: 'node.setSurface', id: a, surface: sid });
    const g = bridge.get(a).group;
    g.renderOrder = 7;
    const prevScene = scenes.get(sid);
    run({ type: 'surface.update', id: sid, patch: { aspect: 2 } });
    run({ type: 'surface.update', id: sid, patch: { enabled: false } });
    expect(g.parent).not.toBe(scene);
    expect(g.parent).not.toBe(prevScene);
    expect(g.parent?.parent ?? null).toBeNull(); // sahneye bağlı olmayan tutucu
    expect(scene.children).not.toContain(g);
    expect(g.visible).toBe(true);
    expect(g.renderOrder).toBe(7);
    expect(bridge.get(a).instance.ctx.space.outAspect()).toBe(2); // yüzey en-boyu korunur
    bridge.update(frame);
    bridge.update(frame);
    expect(g.parent).not.toBe(scene); // kare başına da sızmaz
    run({ type: 'surface.update', id: sid, patch: { enabled: true } });
    expect(g.parent).toBe(scenes.get(sid));
    expect(g.renderOrder).toBe(7);
    run({ type: 'surface.update', id: sid, patch: { enabled: false } });
    run({ type: 'surface.remove', id: sid });
    expect(g.parent).toBe(scene);
    expect(surfaces).toBeTruthy();
  });

  it('bodyLight nesne asla taşınmaz; yüzeyli fx tüm-çıktı zincirine ve katman planına girmez, yüzey zincirine girer', async () => {
    const { bridge, scene, scenes, fx, surfaces, lastBy, run, add, addSurface } = surfaceSetup();
    const sid = addSurface();
    const light = add('o2');
    const f = add('fxA');
    const g = add('fxB');
    await tick();
    run({ type: 'node.setSurface', id: light, surface: sid }); // kural katmanı gerçek registry'de bodyLight görmez; köprü savunması
    run({ type: 'node.setSurface', id: f, surface: sid });
    bridge.update(frame);
    expect(bridge.get(light).group.parent).toBe(scene);
    expect(scenes.has(sid)).toBe(true);
    expect(fx.setChain.mock.calls.at(-1)[0].map((h) => h.id)).toEqual([g]);
    expect(fx.setLayers).not.toHaveBeenCalled();
    expect(lastBy.current.get(sid).map((h) => h.id)).toEqual([f]);
    expect(surfaces.update).toHaveBeenCalledWith(frame);
    // yüzeyden çıkınca tüm-çıktı zincirine geçer, yüzey zincirinden düşer
    run({ type: 'node.setSurface', id: f, surface: null });
    bridge.update(frame);
    expect(new Set(fx.setChain.mock.calls.at(-1)[0].map((h) => h.id))).toEqual(new Set([f, g]));
    expect(lastBy.current.get(sid) ?? []).toEqual([]);
  });

  it('fx yüzey A\'dan B\'ye tek değişimde taşınınca yalnız B zincirine girer; A zinciri tek sync içinde boşalır', async () => {
    const { bridge, surfaces, lastBy, run, add, addSurface } = surfaceSetup();
    const sa = addSurface();
    const sb = addSurface();
    const f = add('fxA');
    await tick();
    run({ type: 'node.setSurface', id: f, surface: sa });
    bridge.update(frame);
    expect(lastBy.current.get(sa).map((h) => h.id)).toEqual([f]);
    const before = surfaces.sync.mock.calls.length;
    run({ type: 'node.setSurface', id: f, surface: sb });
    bridge.update(frame);
    expect(surfaces.sync.mock.calls.length).toBeGreaterThan(before);
    // sync çağrısı hem bırakanı (A boş) hem ekleyeni (B) tek haritada verir: yüzey modülü bırakanı önce uygular
    expect(lastBy.current.get(sa) ?? []).toEqual([]);
    expect(lastBy.current.get(sb).map((h) => h.id)).toEqual([f]);
  });
});
