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

  it('K17 parametre değişimi → setParams yalnız değişen anahtarla; aynı değer yazımı çağrı üretmez', () => {
    const { store, obj } = setup();
    const id = add(store, 'obj');
    const inst = obj.made[0];
    inst.setParams.mockClear();
    store.dispatch({ type: 'node.setParam', id, key: 'a', value: 5 });
    expect(inst.setParams).toHaveBeenCalledTimes(1);
    expect(inst.setParams.mock.calls[0][1]).toEqual(['a']);
    expect(inst.setParams.mock.calls[0][0].a).toBe(5);
    inst.setParams.mockClear();
    store.dispatch({ type: 'node.setParams', id, values: { a: 5, b: 9 } }); // a aynı, b değişti
    expect(inst.setParams.mock.calls.flatMap((c) => c[1])).toEqual(['b']);
    inst.setParams.mockClear();
    store.dispatch({ type: 'node.rename', id, name: 'Yeni ad' }); // parametre yok
    store.dispatch({ type: 'node.setEnabled', id, enabled: false }); // parametre yok
    expect(inst.setParams).not.toHaveBeenCalled();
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

  it('K17 köprü kurulurken store\'da var olan düğümler de kurulur', () => {
    const obj = makeOp('obj', 'object');
    const registry = new Map([['obj', obj.manifest]]);
    const store = createStore({ registry, config, random: rng(3), now: fixedNow });
    add(store, 'obj');
    add(store, 'obj');
    const scene = new Scene();
    const bridge = createBridge({ store, registry, scene, context: {}, config });
    expect(bridge.size).toBe(2);
    expect(scene.children).toHaveLength(2);
    expect(obj.manifest.create).toHaveBeenCalledTimes(2);
  });
});

describe('U-BRIDGE: opacity, enabled, order', () => {
  it('opacity parametresi ctx.opacity uniform\'una akar; yoksa config varsayılanı', () => {
    const { store, bridge } = setup();
    const id = add(store, 'obj');
    expect(bridge.get(id).opacity.value).toBe(config.objectParams.opacity.default);
    store.dispatch({ type: 'node.setParam', id, key: 'opacity', value: 0.25 });
    expect(bridge.get(id).opacity.value).toBeCloseTo(0.25, 10);
  });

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

  it('enabled:false olarak eklenen düğüm de kurulur (create + setParams) ama görünmez', () => {
    const obj = makeOp('obj', 'object');
    const registry = new Map([['obj', obj.manifest]]);
    const store = createStore({ registry, config, random: rng(5), now: fixedNow });
    const id = add(store, 'obj');
    store.dispatch({ type: 'node.setEnabled', id, enabled: false });
    const scene = new Scene();
    const bridge = createBridge({ store, registry, scene, context: {}, config });
    expect(obj.made).toHaveLength(1);
    expect(bridge.get(id).group.visible).toBe(false);
    expect(bridge.get(id).opacity.value).toBe(0);
  });

  it('group.renderOrder state.order indeksidir; node.move ve geri al günceller', () => {
    const { store, bridge } = setup();
    const a = add(store, 'obj');
    const b = add(store, 'obj');
    const c = add(store, 'sig');
    const ro = () => [a, b, c].map((id) => bridge.get(id).group.renderOrder);
    expect(ro()).toEqual([0, 1, 2]);
    store.dispatch({ type: 'node.move', id: c, index: 0 });
    expect(store.state.order).toEqual([c, a, b]);
    expect(ro()).toEqual([1, 2, 0]);
    store.undo();
    expect(ro()).toEqual([0, 1, 2]);
  });

  it('update: önce sinyaller sonra nesneler, her biri state.order sırasında; kare nesnesi aynen geçer', () => {
    const calls = [];
    const mk = (id, kind) =>
      makeOp(id, kind, {
        create: () => ({ objects: [], setParams() {}, update: (f) => calls.push([id, f]), dispose() {} }),
      });
    const ops = [mk('o1', 'object'), mk('s1', 'signal')];
    const { store, bridge } = setup({ ops });
    add(store, 'o1');
    add(store, 's1');
    const o2 = add(store, 'o1');
    store.dispatch({ type: 'node.move', id: o2, index: 0 });
    const frame = { dt: 0.02, now: 123, outAspect: 2 };
    bridge.update(frame);
    expect(calls.map((c) => c[0])).toEqual(['s1', 'o1', 'o1']);
    expect(calls.every((c) => c[1] === frame)).toBe(true);
  });
});

describe('U-BRIDGE: eksik operatör', () => {
  it('köprü kaydında olmayan tür ve kind uyuşmazlığı: status missing, create çağrılmaz, nesne yok, diğer düğümler çalışır', () => {
    const obj = makeOp('obj', 'object');
    const sig = makeOp('sig', 'signal');
    const ghost = makeOp('ghost', 'object');
    const storeRegistry = new Map([obj, sig, ghost].map((o) => [o.manifest.id, o.manifest]));
    const lying = { ...sig.manifest, id: 'sig', kind: 'object' }; // köprü kaydında kind farklı
    const bridgeRegistry = new Map([['obj', obj.manifest], ['sig', lying]]);
    const store = createStore({ registry: storeRegistry, config, random: rng(2), now: fixedNow });
    const scene = new Scene();
    const bridge = createBridge({ store, registry: bridgeRegistry, scene, context: {}, config });
    const g = add(store, 'ghost');
    const s = add(store, 'sig');
    const o = add(store, 'obj');
    expect(bridge.get(g).status).toBe('missing');
    expect(bridge.get(s).status).toBe('missing');
    expect(bridge.get(g).instance).toBeNull();
    expect(bridge.get(g).group.children).toHaveLength(0);
    expect(ghost.manifest.create).not.toHaveBeenCalled();
    expect(sig.manifest.create).not.toHaveBeenCalled();
    expect(bridge.get(o).status).toBe('ready');
    expect(() => bridge.update({ dt: 0, now: 0, outAspect: 1 })).not.toThrow();
    store.dispatch({ type: 'node.remove', id: g });
    expect(bridge.get(g)).toBeNull();
  });

  it('store.load: kayıtta olmayan operatörlü düğüm (dosyadan gelen) missing olur ve çizilmez', () => {
    const { store, bridge, scene } = setup();
    const id = add(store, 'obj');
    const loaded = structuredClone(store.state);
    loaded.nodes.ghost1 = { id: 'ghost1', type: 'yok-operator', kind: 'object', name: 'Hayalet', enabled: true, params: { zzz: 1 } };
    loaded.order = [...loaded.order, 'ghost1'];
    const r = store.load(loaded);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(bridge.get('ghost1').status).toBe('missing');
    expect(bridge.get(id).status).toBe('ready');
    expect(scene.children).toHaveLength(2);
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

  it('create bitince örnek sahneye girer, setParams tüm anahtarlarla çağrılır; bekleme sırasında status pending', async () => {
    const d = deferredOp();
    const { store, bridge } = setup({ ops: [d.op] });
    const id = add(store, 'obj');
    expect(bridge.get(id).status).toBe('pending');
    const inst = d.inst();
    d.pending[0].resolve(inst);
    await flush();
    expect(bridge.get(id).status).toBe('ready');
    expect(bridge.get(id).group.children).toContain(inst.objects[0]);
    expect(inst.setParams).toHaveBeenCalledTimes(1);
    expect(inst.dispose).not.toHaveBeenCalled();
  });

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

  it('sil + geri al: eski (iptal edilen) create sonucu atılır, yalnız yeni create örneği kalır', async () => {
    const d = deferredOp();
    const { store, bridge } = setup({ ops: [d.op] });
    const id = add(store, 'obj');
    store.dispatch({ type: 'node.remove', id });
    store.undo();
    expect(d.pending).toHaveLength(2);
    const stale = d.inst();
    const fresh = d.inst();
    d.pending[1].resolve(fresh);
    d.pending[0].resolve(stale); // geç gelen eski sonuç
    await flush();
    expect(stale.dispose).toHaveBeenCalledTimes(1);
    expect(fresh.dispose).not.toHaveBeenCalled();
    expect(bridge.get(id).instance).toBe(fresh);
    expect(bridge.get(id).group.children).toEqual(fresh.objects);
  });

  it('köprü dispose edildikten sonra biten create: örnek dispose edilir, sahne boş', async () => {
    const d = deferredOp();
    const { store, scene, bridge } = setup({ ops: [d.op] });
    add(store, 'obj');
    bridge.dispose();
    const inst = d.inst();
    d.pending[0].resolve(inst);
    await flush();
    expect(inst.dispose).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
  });

  it('async create reddedilirse düğüm error olur (bir uyarı); diğer düğümler etkilenmez', async () => {
    const d = deferredOp();
    const ok = makeOp('ok', 'object');
    const { store, bridge, warn } = setup({ ops: [d.op, ok] });
    const bad = add(store, 'obj');
    const good = add(store, 'ok');
    d.pending[0].reject(new Error('doku yüklenemedi'));
    await flush();
    expect(bridge.get(bad).status).toBe('error');
    expect(bridge.get(bad).error.message).toBe('doku yüklenemedi');
    expect(bridge.get(bad).group.visible).toBe(false);
    expect(bridge.get(good).status).toBe('ready');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/create hatası/);
  });

  it('silinmiş düğümün reddedilen create\'i uyarı ya da hata üretmez', async () => {
    const d = deferredOp();
    const { store, warn } = setup({ ops: [d.op] });
    const id = add(store, 'obj');
    store.dispatch({ type: 'node.remove', id });
    d.pending[0].reject(new Error('geç hata'));
    await flush();
    expect(warn).not.toHaveBeenCalled();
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

  it('create örnek nesnesi döndürmezse (undefined) düğüm error olur', () => {
    const none = makeOp('none', 'object', { create: () => undefined });
    const { store, bridge } = setup({ ops: [none] });
    const id = add(store, 'none');
    expect(bridge.get(id).status).toBe('error');
    expect(bridge.get(id).error).toBeInstanceOf(TypeError);
  });

  it('setParams atarsa düğüm error olur (grup gizli), uyarı bir kez; sonraki parametre değişimi tekrar uyarmaz', () => {
    const op = makeOp('obj', 'object', {
      create: () => ({
        objects: [new Object3D()],
        setParams: vi.fn(() => {
          throw new Error('kötü parametre');
        }),
        dispose: vi.fn(),
      }),
    });
    const other = makeOp('ok', 'object');
    const { store, bridge, warn } = setup({ ops: [op, other] });
    const id = add(store, 'obj');
    const okId = add(store, 'ok');
    expect(bridge.get(id).status).toBe('error');
    expect(bridge.get(id).group.visible).toBe(false);
    store.dispatch({ type: 'node.setParam', id, key: 'a', value: 7 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(bridge.get(okId).status).toBe('ready');
    expect(() => store.dispatch({ type: 'node.remove', id })).not.toThrow();
  });

  it('update atarsa düğüm error olur ve bir daha çağrılmaz; diğer düğümlerin update\'i sürer', () => {
    const upd = vi.fn(() => {
      throw new Error('çizim hatası');
    });
    const bad = makeOp('bad', 'object', { create: () => ({ objects: [], setParams() {}, update: upd, dispose() {} }) });
    const good = makeOp('good', 'object');
    const { store, bridge, warn } = setup({ ops: [bad, good] });
    const b = add(store, 'bad');
    add(store, 'good');
    bridge.update({ dt: 0, now: 0, outAspect: 1 });
    bridge.update({ dt: 0, now: 1, outAspect: 1 });
    expect(upd).toHaveBeenCalledTimes(1);
    expect(bridge.get(b).status).toBe('error');
    expect(good.made[0].update).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('dispose atarsa uyarılır ama silme tamamlanır (grup sahneden çıkar, diğer düğümler sürer)', () => {
    const op = makeOp('obj', 'object', {
      create: () => ({ objects: [], setParams() {}, dispose: () => { throw new Error('dispose hatası'); } }),
    });
    const { store, scene, bridge, warn } = setup({ ops: [op] });
    const id = add(store, 'obj');
    const group = bridge.get(id).group;
    expect(() => store.dispatch({ type: 'node.remove', id })).not.toThrow();
    expect(scene.children).not.toContain(group);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/dispose/);
  });
});

describe('U-BRIDGE: load ve köprü dispose', () => {
  it('store.load → mevcut tüm örnekler dispose edilir, yeni durum baştan kurulur, sahnede yalnız yeni gruplar', () => {
    const { store, scene, bridge, obj } = setup();
    add(store, 'obj');
    add(store, 'obj');
    const olds = [...obj.made];
    expect(olds).toHaveLength(2);
    const other = createStore({ registry: store.registry, config, random: rng(99), now: fixedNow });
    const keep = add(other, 'obj', { params: { a: 9 } });
    expect(store.load(other.state).ok).toBe(true);
    for (const o of olds) expect(o.dispose).toHaveBeenCalledTimes(1);
    expect(bridge.size).toBe(1);
    expect(scene.children).toHaveLength(1);
    expect(obj.made).toHaveLength(3);
    expect(obj.made[2].setParams.mock.calls[0][0].a).toBe(9);
    expect(bridge.get(keep).status).toBe('ready');
    expect(bridge.get(keep).group.renderOrder).toBe(0);
  });

  it('load boş projeyle: sahne boşalır; load geri alınamaz (geçmiş sıfır) ve köprü ek çağrı yapmaz', () => {
    const { store, scene, obj } = setup();
    add(store, 'obj');
    store.load(store.emptyState());
    expect(scene.children).toHaveLength(0);
    expect(obj.made[0].dispose).toHaveBeenCalledTimes(1);
    expect(store.canUndo).toBe(false);
  });

  it('bridge.dispose: tüm örnekler dispose, sahne boş, abonelik kalkar (sonraki komutlar etkisiz), iki kez çağrı güvenli', () => {
    const { store, scene, bridge, obj } = setup();
    add(store, 'obj');
    add(store, 'obj');
    bridge.dispose();
    for (const o of obj.made) expect(o.dispose).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
    expect(bridge.size).toBe(0);
    add(store, 'obj');
    expect(obj.manifest.create).toHaveBeenCalledTimes(2);
    expect(() => bridge.dispose()).not.toThrow();
    expect(() => bridge.update({ dt: 0, now: 0, outAspect: 1 })).not.toThrow();
  });
});
