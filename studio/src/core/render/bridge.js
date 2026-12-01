// bridge.js: graph → render köprüsü (ADR-0018 §5). Store'a abone olur (ADR-0017 §3) ve düğümleri operatör
// örneklerine eşler:
//   - object/signal düğümü eklenince manifest.create(ctx); nesneler düğüm başına bir Group altında program sahnesine,
//     sıra state.order (Group.renderOrder = sıra indeksi; three Group'un renderOrder'ını alt nesnelere grup sırası
//     olarak uygular).
//   - Parametre değişince setParams(params, changed); ilk çağrı create'ten hemen sonra tüm anahtarlarla.
//   - Bağlama (ADR-0019 §1): params = taban (store) + bağlı parametrelerin çözülmüş değerleri (core/signals).
//     Çözüm yalnız köprüde yaşar; store'a, geçmişe, otomatik kayda hiçbir şey yazılmaz. Sinyal yok → taban.
//     setParams yalnız çözülmüş değer değişince, `changed` yalnız değişen anahtarlar, params donmuş.
//   - enabled:false → grup görünmez, update çağrılmaz, ctx.opacity 0.
//   - Kaldırılınca dispose + sahneden çıkış. Async create sonuçlanmadan silinen düğümün örneği dispose edilir.
//   - create/setParams/update atarsa düğüm 'error' olur, bir kez console.warn, grubu gizlenir; diğerleri etkilenmez.
//   - Operatörü eksik düğüm ('missing') ve 'operator' türü (ayrılmış): örnek yok, çizilmez.
//   - origin 'load' → tam yeniden kurulum.
//   - Varlıklar (ADR-0020 §9–10, plan S4/S5): context.assets `forNode` sunuyorsa her operatör düğümüne kendi
//     ctx.assets sarmalayıcısı verilir (durumu düğüm kimliğiyle yazar; künye iletisi state.assets'ten). Düğüm silinince
//     (operatör dispose'undan SONRA) sarmalayıcı kalan başvuruları ve yer tutucuları bırakır. Eksik varlık sonradan
//     içe aktarılınca (assets.refresh) durumu 'missing' olan düğüm yeniden kurulur.
// Değişiklikler immer'in yapısal paylaşımıyla (referans eşitliği) bulunur; yamalar okunmaz.
//
// Yalnız `three` çekirdeği (Group) ve `three/tsl` (uniform) içe aktarılır: Node'da (Vitest) WebGPU'suz çalışır.

import { Group } from 'three';
import { uniform } from 'three/tsl';
import { createRegistry } from '../graph/spec.js';
import { createEvaluator } from '../signals/evaluate.js';

const has = Object.hasOwn;

/**
 * @param {object} o
 * @param {{ state: object, subscribe(fn): () => void }} o.store ADR-0017 §3 store
 * @param {{ get(type: string): object | undefined }} o.registry operatör kaydı (manifest)
 * @param {import('three').Object3D} o.scene program sahnesi
 * @param {object} o.context operatör bağlamının ortak kısmı: { renderer, space, assets, face } (opacity köprüden)
 * @param {object} o.config platform config (objectParams.opacity.default)
 * @param {(msg: string, err: unknown) => void} [o.warn]
 * @param {() => number} [o.clock] ms saati (bridge.stats; testte sahte)
 * @param {Record<string, object>} [o.inputs] girdi sağlayıcıları ({ audio }); yalnız manifest `needs` ile isteyen
 *   operatörün ctx.inputs'una girer (ADR-0019 §2)
 */
export function createBridge({
  store,
  registry,
  scene,
  context,
  config,
  warn = (m, e) => console.warn(m, e),
  clock = () => performance.now(),
  inputs = {},
}) {
  /** @type {Map<string, Entry>} */
  const entries = new Map();
  const opacityDefault = config.objectParams.opacity.default;
  // Bağlama belirtimleri (hedef [min,max], kaynak çıkış aralığı) graph kaydından: bağlantılar ona göre doğrulandı
  const graph = store.registry ?? createRegistry(registry, { config });
  const evaluator = createEvaluator({ entryOf: (type) => graph.entry(type), config });
  /** Kaynak sinyalin bu kareki çıkışları (yoksa null → bağlı parametre taban değer). */
  const outputsOf = (id) => entries.get(id)?.outputs ?? null;
  let state = null;
  let disposed = false;
  let updateMs = 0;

  /** Uygulanan (çözülmüş) parametrelerden opaklık; hazır değilse taban. */
  function opacityOf(entry) {
    const node = entry.node;
    if (!node.enabled) return 0;
    const params = entry.applied ?? node.params;
    const v = params && has(params, 'opacity') ? params.opacity : opacityDefault;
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

  function callSetParams(entry, params, changed) {
    if (entry.status !== 'ready' || typeof entry.instance.setParams !== 'function') return;
    try {
      entry.instance.setParams(params, changed);
    } catch (err) {
      fail(entry, 'setParams', err);
    }
  }

  /**
   * Çözülmüş parametreleri uygular: yalnız değişince setParams(donmuş, changed); opaklık uniform'u çözülmüşten.
   * @param {number} dt yumuşatma adımı (store değişiminde 0: yumuşatma ilerlemez)
   */
  function apply(entry, dt) {
    if (entry.status === 'ready') {
      const { params, changed } = evaluator.resolve(entry.node, outputsOf, dt, entry.applied);
      if (changed.length) {
        entry.applied = params;
        callSetParams(entry, params, changed);
      }
    }
    entry.opacity.value = opacityOf(entry);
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
    const { params } = evaluator.resolve(entry.node, outputsOf, 0, null);
    entry.applied = params;
    entry.opacity.value = opacityOf(entry);
    callSetParams(entry, params, Object.keys(params ?? {}));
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
      applied: null, // son setParams'a verilen (çözülmüş) parametreler
      outputs: null, // sinyal: bu kareki read() sonucu (donmuş) ya da null
      opacity: uniform(0),
      assets: null, // düğüme bağlı ctx.assets sarmalayıcısı (context.assets.forNode)
    };
    entry.opacity.value = opacityOf(entry);
    entries.set(node.id, entry);
    scene.add(group);

    const manifest = node.kind === 'operator' ? undefined : registry.get(node.type);
    if (!manifest || manifest.kind !== node.kind) return entry; // eksik operatör / ayrılmış tür: çizilmez

    entry.status = 'pending';
    const wanted = {};
    for (const need of manifest.needs ?? []) if (has(inputs, need)) wanted[need] = inputs[need];
    if (typeof context.assets?.forNode === 'function') {
      entry.assets = context.assets.forNode(node.id, {
        opacity: entry.opacity,
        describe: (assetId) => (state?.assets && has(state.assets, assetId) ? state.assets[assetId] : null),
        values: () => Object.values(entry.node.params ?? {}),
        onRetry: () => scheduleRetry(node.id),
      });
    }
    const ctx = Object.freeze({
      ...context,
      opacity: entry.opacity,
      ...(entry.assets ? { assets: entry.assets.api } : {}),
      ...(Object.keys(wanted).length ? { inputs: Object.freeze(wanted) } : {}),
    });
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
    entry.outputs = null;
    entry.status = 'removed';
    // Operatör kendi bırakmalarını yaptıktan sonra: kalan varlık başvuruları ve yer tutucular
    if (entry.assets) {
      try {
        entry.assets.dispose();
      } catch (err) {
        warn(`[köprü] ${entry.node.type} düğümü ${entry.id}: varlık bırakma hatası.`, err);
      }
      entry.assets = null;
    }
  }

  /** Eksik varlığı gelen düğümü yeniden kurar (mikro görevde; aynı düğüm için bir kez). */
  const retrying = new Set();
  function scheduleRetry(id) {
    if (retrying.has(id)) return;
    retrying.add(id);
    queueMicrotask(() => {
      retrying.delete(id);
      if (disposed || !entries.has(id) || !state || !has(state.nodes, id)) return;
      remove(id);
      add(state.nodes[id], state.order.indexOf(id));
    });
  }

  function update(entry, next) {
    const prev = entry.node;
    entry.node = next;
    if (prev.enabled !== next.enabled && entry.status === 'ready') entry.group.visible = next.enabled;
    apply(entry, 0);
    if (entry.assets && prev.params !== next.params) entry.assets.sync();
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
    const relinked = next.connections !== prev.connections;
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
    // Bağlantı eklendi/silindi/eşleme değişti (undo/redo dahil): hedefler hemen yeni çözüme (ya da tabana) geçer
    if (relinked) for (const e of entries.values()) apply(e, 0);
  }

  function onChange({ state: next, origin }) {
    if (disposed) return;
    const prev = state;
    state = next;
    if (origin === 'load' || !prev) {
      clear();
      evaluator.reset();
      evaluator.sync(next);
      build(next);
    } else {
      evaluator.sync(next);
      sync(next, prev);
    }
  }

  state = store.state;
  evaluator.sync(state);
  build(state);
  const unsubscribe = store.subscribe(onChange);

  /** Sinyalin bu kareki çıkışları: read() → donmuş kopya; null / nesne değil / hata → null (sinyal yok). */
  function readOutputs(entry) {
    const inst = entry.instance;
    if (typeof inst.read !== 'function') return null;
    let r;
    try {
      r = inst.read();
    } catch (err) {
      fail(entry, 'read', err);
      return null;
    }
    if (r === null || typeof r !== 'object') return null;
    return Object.isFrozen(r) ? r : Object.freeze({ ...r });
  }

  /** Bağlı ya da bağı yeni kalkmış düğüm çözülür; diğerleri (taban zaten uygulandı) atlanır. */
  const needsResolve = (e) => evaluator.isBound(e.id) || e.applied !== e.node.params;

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
     * Kare (ADR-0019 §1): sinyaller topolojik sırada (gelen bağlantıları çöz → setParams → update → read) →
     * nesneler state.order sırasında (çöz → setParams → update). Zincir aynı karede yayılır. Girdi sağlayıcılarının
     * update'i (ses) bundan önce, render ve bileşim sonra (çağıranda).
     * @param {{dt:number, now:number, outAspect:number}} frame dt ve now saniye
     */
    update(frame) {
      const t0 = clock();
      const dt = frame.dt;
      for (const id of evaluator.signals) {
        const e = entries.get(id);
        if (!e) continue;
        if (e.status !== 'ready' || !e.node.enabled) {
          e.outputs = null;
          continue;
        }
        if (needsResolve(e)) apply(e, dt);
        runUpdate(e, frame);
        e.outputs = e.status === 'ready' ? readOutputs(e) : null;
      }
      for (const id of state.order) {
        const e = entries.get(id);
        if (!e || e.node.kind !== 'object' || e.status !== 'ready' || !e.node.enabled) continue;
        if (needsResolve(e)) apply(e, dt);
        runUpdate(e, frame);
      }
      updateMs = clock() - t0;
    },

    /**
     * Düğümün son uygulanan (çözülmüş, donmuş) parametreleri; örnek yoksa null. Taban için store.state kullanın.
     * F6 Inspector "canlı değer" ve e2e buradan okur.
     */
    resolved(id) {
      return entries.get(id)?.applied ?? null;
    },

    /** Sinyal düğümünün bu kareki çıkışları (donmuş) ya da null (sinyal yok / devre dışı / hata / hazır değil). */
    outputs(id) {
      return entries.get(id)?.outputs ?? null;
    },

    /** Sinyal değerlendirme sırası (topolojik). */
    signalOrder() {
      return evaluator.signals;
    },

    /** Teşhis: son kare süresi (ms, operatör update'leri dahil), sıra kurulum sayısı, bütçe (config). */
    stats() {
      return { updateMs, orderBuilds: evaluator.builds, budgetMs: config.signals?.budgetMs };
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
