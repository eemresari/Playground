// bridge.js: graph → render köprüsü (ADR-0018 §5). Store'a abone olur (ADR-0017 §3) ve düğümleri operatör
// örneklerine eşler:
//   - object/signal düğümü eklenince manifest.create(ctx); nesneler düğüm başına bir Group altında program sahnesine,
//     sıra state.order (Group.renderOrder = sıra indeksi; three Group'un renderOrder'ını alt nesnelere grup sırası
//     olarak uygular).
//   - Parametre değişince setParams(params, changed); ilk çağrı create'ten hemen sonra tüm anahtarlarla.
//   - enabled:false → grup görünmez, update çağrılmaz, ctx.opacity 0.
//   - Kaldırılınca dispose + sahneden çıkış. Async create sonuçlanmadan silinen düğümün örneği dispose edilir.
//   - create/setParams/update atarsa düğüm 'error' olur, bir kez console.warn, grubu gizlenir; diğerleri etkilenmez.
//   - Operatörü eksik düğüm ('missing') ve 'operator' türü (ayrılmış): örnek yok, çizilmez.
//   - origin 'load' → tam yeniden kurulum.
// Değişiklikler immer'in yapısal paylaşımıyla (referans eşitliği) bulunur; yamalar okunmaz.
//
// Yalnız `three` çekirdeği (Group) ve `three/tsl` (uniform) içe aktarılır: Node'da (Vitest) WebGPU'suz çalışır.

import { Group } from 'three';
import { uniform } from 'three/tsl';

const has = Object.hasOwn;

/**
 * @param {object} o
 * @param {{ state: object, subscribe(fn): () => void }} o.store ADR-0017 §3 store
 * @param {{ get(type: string): object | undefined }} o.registry operatör kaydı (manifest)
 * @param {import('three').Object3D} o.scene program sahnesi
 * @param {object} o.context operatör bağlamının ortak kısmı: { renderer, space, assets, face } (opacity köprüden)
 * @param {object} o.config platform config (objectParams.opacity.default)
 * @param {(msg: string, err: unknown) => void} [o.warn]
 */
export function createBridge({ store, registry, scene, context, config, warn = (m, e) => console.warn(m, e) }) {
  /** @type {Map<string, Entry>} */
  const entries = new Map();
  const opacityDefault = config.objectParams.opacity.default;
  let state = null;
  let disposed = false;

  function opacityOf(node) {
    if (!node.enabled) return 0;
    const v = node.params && has(node.params, 'opacity') ? node.params.opacity : opacityDefault;
    return Number.isFinite(v) ? v : opacityDefault;
  }

  function fail(entry, phase, err) {
    entry.status = 'error';
    entry.error = err;
    entry.group.visible = false;
    if (!entry.warned) {
      entry.warned = true;
      warn(`[köprü] ${entry.node.type} düğümü ${entry.id}: ${phase} hatası; düğüm devre dışı.`, err);
    }
  }

  function safeDispose(entry, instance) {
    if (!instance || typeof instance.dispose !== 'function') return;
    try {
      instance.dispose();
    } catch (err) {
      warn(`[köprü] ${entry.node.type} düğümü ${entry.id}: dispose hatası.`, err);
    }
  }

  function callSetParams(entry, changed) {
    if (entry.status !== 'ready' || typeof entry.instance.setParams !== 'function') return;
    try {
      entry.instance.setParams(entry.node.params, changed);
    } catch (err) {
      fail(entry, 'setParams', err);
    }
  }

  function attach(entry, instance) {
    if (disposed || entries.get(entry.id) !== entry) {
      // Düğüm create sonuçlanmadan silindi (ya da köprü kapandı): sahneye girmez.
      safeDispose(entry, instance);
      return;
    }
    if (!instance || typeof instance !== 'object') {
      fail(entry, 'create', new TypeError('create bir örnek nesnesi döndürmedi'));
      return;
    }
    entry.instance = instance;
    entry.status = 'ready';
    for (const o of instance.objects ?? []) entry.group.add(o);
    entry.group.visible = entry.node.enabled;
    callSetParams(entry, Object.keys(entry.node.params ?? {}));
  }

  function add(node, index) {
    const group = new Group();
    group.name = `node:${node.id}`;
    group.renderOrder = index;
    const entry = {
      id: node.id,
      node,
      group,
      status: 'missing',
      instance: null,
      error: null,
      warned: false,
      opacity: uniform(opacityOf(node)),
    };
    entries.set(node.id, entry);
    scene.add(group);

    const manifest = node.kind === 'operator' ? undefined : registry.get(node.type);
    if (!manifest || manifest.kind !== node.kind) return entry; // eksik operatör / ayrılmış tür: çizilmez

    entry.status = 'pending';
    const ctx = Object.freeze({ ...context, opacity: entry.opacity });
    let result;
    try {
      result = manifest.create(ctx);
    } catch (err) {
      fail(entry, 'create', err);
      return entry;
    }
    if (result && typeof result.then === 'function') {
      result.then(
        (instance) => attach(entry, instance),
        (err) => {
          if (!disposed && entries.get(entry.id) === entry) fail(entry, 'create', err);
        },
      );
    } else {
      attach(entry, result);
    }
    return entry;
  }

  function remove(id) {
    const entry = entries.get(id);
    if (!entry) return;
    entries.delete(id);
    entry.group.removeFromParent();
    if (entry.instance) {
      for (const o of entry.instance.objects ?? []) o.removeFromParent();
      safeDispose(entry, entry.instance);
    }
    entry.instance = null;
    entry.status = 'removed';
  }

  function changedKeys(a, b) {
    const out = [];
    for (const k of Object.keys(b)) if (!has(a, k) || !Object.is(a[k], b[k])) out.push(k);
    for (const k of Object.keys(a)) if (!has(b, k)) out.push(k);
    return out;
  }

  function update(entry, next) {
    const prev = entry.node;
    entry.node = next;
    entry.opacity.value = opacityOf(next);
    if (prev.enabled !== next.enabled && entry.status === 'ready') entry.group.visible = next.enabled;
    if (prev.params !== next.params) {
      const changed = changedKeys(prev.params ?? {}, next.params ?? {});
      if (changed.length) callSetParams(entry, changed);
    }
  }

  function applyOrder(order) {
    order.forEach((id, i) => {
      const e = entries.get(id);
      if (e) e.group.renderOrder = i;
    });
  }

  function clear() {
    for (const id of [...entries.keys()]) remove(id);
  }

  function build(s) {
    s.order.forEach((id, i) => {
      if (has(s.nodes, id)) add(s.nodes[id], i);
    });
  }

  function sync(next, prev) {
    if (next.nodes !== prev.nodes) {
      for (const id of [...entries.keys()]) if (!has(next.nodes, id)) remove(id);
      for (const id of Object.keys(next.nodes)) {
        const node = next.nodes[id];
        const entry = entries.get(id);
        if (!entry) add(node, next.order.indexOf(id));
        else if (entry.node !== node) {
          if (entry.node.type !== node.type || entry.node.kind !== node.kind) {
            remove(id); // değişmez alanlar; savunma amaçlı
            add(node, next.order.indexOf(id));
          } else update(entry, node);
        }
      }
    }
    if (next.order !== prev.order) applyOrder(next.order);
  }

  function onChange({ state: next, origin }) {
    if (disposed) return;
    const prev = state;
    state = next;
    if (origin === 'load' || !prev) {
      clear();
      build(next);
    } else {
      sync(next, prev);
    }
  }

  state = store.state;
  build(state);
  const unsubscribe = store.subscribe(onChange);

  function runUpdate(entry, frame) {
    if (entry.status !== 'ready' || !entry.node.enabled || typeof entry.instance.update !== 'function') return;
    try {
      entry.instance.update(frame);
    } catch (err) {
      fail(entry, 'update', err);
    }
  }

  return {
    /**
     * Kare: sinyaller (F7'de topolojik sıra + bağlama çözümü) → nesne update. Render ve bileşim çağıranda.
     * @param {{dt:number, now:number, outAspect:number}} frame
     */
    update(frame) {
      const order = state.order;
      for (const id of order) {
        const e = entries.get(id);
        if (e && e.node.kind === 'signal') runUpdate(e, frame);
      }
      for (const id of order) {
        const e = entries.get(id);
        if (e && e.node.kind === 'object') runUpdate(e, frame);
      }
    },

    /** Düğümün köprü durumu (test/teşhis): { status, group, instance, error } | null */
    get(id) {
      const e = entries.get(id);
      return e ? { status: e.status, group: e.group, instance: e.instance, error: e.error, opacity: e.opacity } : null;
    },

    get size() {
      return entries.size;
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      clear();
    },
  };
}
