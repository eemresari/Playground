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

  it('fx create({ assets }) ile kurulur, sahneye nesne eklenmez, setParams mix dahil çağrılır', async () => {
    const { bridge, scene, registry, add } = setup();
    const a = add('fxA');
    await tick();
    const m = registry.get('fxA');
    expect(m.create).toHaveBeenCalledTimes(1);
    const ctx = m.create.mock.calls[0][0];
    expect(Object.keys(ctx).filter((k) => k !== 'assets')).toEqual([]);
    expect(scene.children.length).toBe(0);
    const inst = bridge.get(a).instance;
    expect(inst.setParams).toHaveBeenCalledTimes(1);
    expect(inst.setParams.mock.calls[0][0]).toMatchObject({ amount: 1, mix: 1 });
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

  it('fx durumları order içinde nesne ve sinyal düğümleriyle karışsa da yalnız fx listelenir', async () => {
    const { bridge, fx, add } = setup();
    add('duz');
    const a = add('fxA');
    add('lfo');
    await tick();
    bridge.update(frame);
    expect(last(fx).map((h) => h.id)).toEqual([a]);
  });

  it('enabled ve mix halka listesine yansır; kapalı düğümün örneği güncellenmez zincirde enabled:false', async () => {
    const { bridge, store, fx, add } = setup();
    const a = add('fxA');
    await tick();
    store.dispatch({ type: 'node.setParam', id: a, key: 'mix', value: 0.25 });
    store.dispatch({ type: 'node.setEnabled', id: a, enabled: false });
    bridge.update(frame);
    expect(last(fx)[0]).toMatchObject({ id: a, enabled: false, mix: 0.25 });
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

  it('silme: örnek dispose edilir ve zincir boşalır; sonra alıcıya tekrar dokunulmaz', async () => {
    const { bridge, store, fx, add } = setup();
    const a = add('fxA');
    await tick();
    bridge.update(frame);
    const inst = bridge.get(a).instance;
    store.dispatch({ type: 'node.remove', id: a });
    expect(inst.dispose).toHaveBeenCalledTimes(1);
    bridge.update(frame);
    expect(last(fx)).toEqual([]);
    const n = fx.setChain.mock.calls.length;
    bridge.update(frame);
    expect(fx.setChain.mock.calls.length).toBe(n);
  });

  it('kare başına en çok bir setChain; hata atan setParams düğümü zincirden çıkarır, kalan çalışır', async () => {
    const bad = fxOp('fxBad', { setParams: vi.fn(() => { throw new Error('x'); }) });
    const { bridge, fx, add } = setup([bad, fxOp('fxA'), duz, lfo]);
    add('fxBad');
    const a = add('fxA');
    await tick();
    bridge.update(frame);
    expect(fx.setChain).toHaveBeenCalledTimes(1);
    expect(last(fx).map((h) => h.id)).toEqual([a]);
  });

  it('köprü dispose: örnekler dispose edilir ve zincir boşaltılır', async () => {
    const { bridge, fx, add } = setup();
    const a = add('fxA');
    await tick();
    bridge.update(frame);
    const inst = bridge.get(a).instance;
    bridge.dispose();
    expect(inst.dispose).toHaveBeenCalledTimes(1);
    expect(last(fx)).toEqual([]);
  });

  it('fx alıcısı verilmediyse fx düğümü kurulur ama güvenle yok sayılır', async () => {
    const { bridge, add } = setup(undefined, false);
    const a = add('fxA');
    await tick();
    expect(() => bridge.update(frame)).not.toThrow();
    expect(bridge.get(a).status).toBe('ready');
  });
});
