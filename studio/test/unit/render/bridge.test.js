// bridge.test.js: graph → render köprüsü (K17, U-BRIDGE; ADR-0018 §5). Sahte operatörler, gerçek store, boş THREE.Scene.
// Köprü yalnız `three` çekirdeği ve `three/tsl` içe aktarır: Node'da WebGPU'suz çalışır (R10: geçti).
import { describe, it, expect, vi } from 'vitest';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

/** Sahte operatör: her create çağrısı bir örnek üretir ve `log`'a kaydeder. */
function makeOp(id, kind, { params, outputs, create } = {}) {
  const made = [];
  const manifest = {
    id,
    kind,
    name: id,
    description: 'test',
    params: params ?? {
      a: { type: 'number', min: 0, max: 10, default: 1, label: 'A' },
      b: { type: 'number', min: 0, max: 10, default: 2, label: 'B' },
    },
    ...(kind === 'signal' ? { outputs: outputs ?? { value: { label: 'Değer', min: 0, max: 1 } } } : {}),
    create: vi.fn(
      create ??
        ((ctx) => {
          const inst = {
            ctx,
            objects: [new Object3D()],
            setParams: vi.fn(),
            update: vi.fn(),
            dispose: vi.fn(),
          };
          made.push(inst);
          return inst;
        }),
    ),
  };
  return { manifest, made };
}

function setup({ ops, bridgeRegistry, warn = vi.fn() } = {}) {
  const obj = makeOp('obj', 'object');
  const sig = makeOp('sig', 'signal');
  const all = ops ?? [obj, sig];
  const registry = new Map(all.map((o) => [o.manifest.id, o.manifest]));
  const store = createStore({ registry, config, random: rng(11), now: fixedNow });
  const scene = new Scene();
  const context = Object.freeze({ renderer: { fake: true }, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) });
  const bridge = createBridge({ store, registry: bridgeRegistry ?? registry, scene, context, config, warn });
  return { store, scene, bridge, obj, sig, warn, registry };
}
const add = (store, operator, extra = {}) => {
  const r = store.dispatch({ type: 'node.add', operator, ...extra });
  expect(r.ok, JSON.stringify(r)).toBe(true);
  return r.id;
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('U-BRIDGE: ekle / parametre / sil (K17)', () => {
  it('K17 ekle → create bir kez (donmuş ctx, opacity düğümü) + setParams(tüm anahtarlar); nesneler düğüm grubunda, grup sahnede', () => {
    const { store, scene, bridge, obj } = setup();
    const id = add(store, 'obj');
    expect(obj.manifest.create).toHaveBeenCalledTimes(1);
    const inst = obj.made[0];
    expect(Object.isFrozen(inst.ctx)).toBe(true);
    expect(inst.ctx.renderer).toEqual({ fake: true });
    expect(inst.ctx.opacity).toBe(bridge.get(id).opacity);
    expect(inst.ctx.opacity.value).toBe(1);
    expect(inst.setParams).toHaveBeenCalledTimes(1);
    const [params, changed] = inst.setParams.mock.calls[0];
    expect(params).toEqual(store.state.nodes[id].params);
    expect([...changed].sort()).toEqual(Object.keys(store.state.nodes[id].params).sort());
    const g = bridge.get(id);
    expect(g.status).toBe('ready');
    expect(scene.children).toContain(g.group);
    expect(g.group.children).toContain(inst.objects[0]);
    expect(g.group.visible).toBe(true);
  });

  it('K17 sil → dispose bir kez, grup sahneden çıkar; geri al → yeni create (yeni örnek)', () => {
    const { store, scene, bridge, obj } = setup();
    const id = add(store, 'obj');
    const first = obj.made[0];
    const group = bridge.get(id).group;
    store.dispatch({ type: 'node.remove', id });
    expect(first.dispose).toHaveBeenCalledTimes(1);
    expect(scene.children).not.toContain(group);
    expect(group.parent).toBeNull();
    expect(bridge.get(id)).toBeNull();
    expect(bridge.size).toBe(0);
    expect(store.undo()).toBe(true);
    expect(obj.manifest.create).toHaveBeenCalledTimes(2);
    expect(obj.made[1]).not.toBe(first);
    expect(bridge.get(id).status).toBe('ready');
    expect(first.dispose).toHaveBeenCalledTimes(1);
  });

});

describe('U-BRIDGE: opacity, enabled, order', () => {

  it('enabled:false → grup görünmez, update çağrılmaz, opacity 0; açınca geri döner', () => {
    const { store, bridge, obj } = setup();
    const id = add(store, 'obj');
    store.dispatch({ type: 'node.setParam', id, key: 'opacity', value: 0.6 });
    store.dispatch({ type: 'node.setEnabled', id, enabled: false });
    const e = bridge.get(id);
    expect(e.group.visible).toBe(false);
    expect(e.opacity.value).toBe(0);
    bridge.update({ dt: 0.016, now: 0, outAspect: 16 / 9 });
    expect(obj.made[0].update).not.toHaveBeenCalled();
    store.dispatch({ type: 'node.setEnabled', id, enabled: true });
    expect(bridge.get(id).group.visible).toBe(true);
    expect(bridge.get(id).opacity.value).toBeCloseTo(0.6, 10);
    bridge.update({ dt: 0.016, now: 1, outAspect: 16 / 9 });
    expect(obj.made[0].update).toHaveBeenCalledTimes(1);
  });

});

describe('U-BRIDGE: async create yarışı (K17)', () => {
  /** Çözümü elle verilen async operatör. */
  function deferredOp() {
    const pending = [];
    const op = makeOp('obj', 'object', {
      create: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    });
    const inst = () => ({ objects: [new Object3D()], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() });
    return { op, pending, inst };
  }

  it('create bitmeden silinen düğüm: örnek dispose edilir ve sahneye hiç girmez', async () => {
    const d = deferredOp();
    const { store, scene, bridge } = setup({ ops: [d.op] });
    const id = add(store, 'obj');
    const group = bridge.get(id).group;
    store.dispatch({ type: 'node.remove', id });
    const inst = d.inst();
    d.pending[0].resolve(inst);
    await flush();
    expect(inst.dispose).toHaveBeenCalledTimes(1);
    expect(inst.setParams).not.toHaveBeenCalled();
    expect(group.children).toHaveLength(0);
    expect(scene.children).toHaveLength(0);
    expect(inst.objects[0].parent).toBeNull();
  });

});

describe('U-BRIDGE: hata yalıtımı (K17)', () => {
  it('create atan düğüm diğerlerini bozmaz: error, grup gizli, tek uyarı; sonraki düğümler kurulur', () => {
    const boom = makeOp('boom', 'object', {
      create: () => {
        throw new Error('shader derlenemedi');
      },
    });
    const ok = makeOp('ok', 'object');
    const { store, bridge, scene, warn } = setup({ ops: [boom, ok] });
    const first = add(store, 'ok');
    const bad = add(store, 'boom');
    const last = add(store, 'ok');
    expect(bridge.get(bad).status).toBe('error');
    expect(bridge.get(bad).group.visible).toBe(false);
    expect(bridge.get(first).status).toBe('ready');
    expect(bridge.get(last).status).toBe('ready');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(() => bridge.update({ dt: 0, now: 0, outAspect: 1 })).not.toThrow();
    store.dispatch({ type: 'node.setParam', id: bad, key: 'a', value: 3 }); // error düğüm setParams almaz, atmaz
    store.dispatch({ type: 'node.remove', id: bad });
    expect(scene.children).toHaveLength(2);
    expect(ok.made).toHaveLength(2);
  });

});

