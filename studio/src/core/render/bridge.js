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
//   - Girdiler (ADR-0019 §2, ADR-0021 §3-4): manifest `needs` ile istenen sağlayıcı ctx.inputs'a girer (audio, hand, pose, lyrics;
//     camera yalnız { status, size } görünümüyle: video öğesi operatöre verilmez). `needs: ['body']` ise ctx.body (maske,
//     doku düğümleri, CPU maske/uzaklık, maskToWorld ailesi, perlin) ve ctx.builtin (uygulama içi doku/model) eklenir;
//     create'ten önce perlin yüklenir (async). Açık beden düğümlerinin `light` düğümleri gövde quad'ına toplanır
//     (body.setNodes: eklenince/silinince/enabled değişince/hata olunca yeniden derleme; opaklık uniform).
//   - Çıktı efekti (`kind: 'fx'`, ADR-0030): ctx'siz `create({ assets })` (assets yalnız köprü sarmalayıcısı varsa); grup sahneye
//     eklenmez, nesne üretmez. Kare başında (update, bir kez) açık + hazır fx düğümleri `state.order` sırasıyla
//     `fx.setChain([{ id, instance, enabled, gate, gateValue, mix (çözülmüş), black, feedback }])` ile `o.fx` alıcısına verilir; ardından `fx.update(frame)`
//     (örnek update'ini fx.js yürütür, köprü çağırmaz). Hiç fx düğümü yoksa alıcıya dokunulmaz. Örnek dispose'u köprüde.
//   - Hedefli çıktı efekti (`fx.targets` dizisi, ADR-0042; F19b1 E3): global zincire GİRMEZ; `planFxLayers` (yalnız graph/fx kümesi
//     değişince yeniden hesaplanır, kare başı değil; mix sinyale bağlıysa fx etkin sayılır) katmanlara böler. Alıcı `setLayers(
//     [{ key, items }])` + `sceneOf(key)` + `layerStats()` sunuyorsa hedef nesnelerin Group'u katman sahnesine taşınır; katman
//     kalkınca/atlanınca/halkası kurulamayınca taban sahneye geri döner (renderOrder/visible korunur). Gövde quad'ı ve bodyLight
//     nesneleri (ışık veren beden efektleri) asla taşınmaz. Hedefli fx yokken alıcıya `setLayers` ile hiç dokunulmaz.
//   - Yüzey (ADR-0046; F20a2 Y8): `surfaces` alıcısı (render/surfaces.js createSurfaces) varsa `node.surface` taşıyan nesnelerin Group'u
//     `surfaces.sceneOf(id)` sahnesine taşınır (bodyLight asla; yüzey önceliklidir, ADR-0042 katmanına girmez). Yüzey silinince/kapanınca/
//     sahne yoksa grup ana sahneye döner. Durum değişiminde sıra: gruplar geri alınır → `surfaces.sync` → yeni yerlere taşınır (graph
//     değişimi onChange'de hemen, fx öğeleri taze). Yüzeydeki nesnenin `ctx.space.outAspect()` ve `frame.outAspect` değeri yüzey en-boyudur
//     (düğüm başına `space`; yüzey yoksa program en-boyu). `kind: 'fx'` + `surface` → yalnız o yüzeyin zincirine (`fxBySurface`);
//     tüm-çıktı zincirine ve katman planına girmez. `surfaces` yokken (null) hiçbir davranış değişmez. `surfaces.update(frame)` köprüde.
//   - trigger(id) / reset(id) / phase(id): düğümün örneğine (yoksa güvenle reddedilir); canTrigger/canReset(id): saf erişimci (F8b2).
// Değişiklikler immer'in yapısal paylaşımıyla (referans eşitliği) bulunur; yamalar okunmaz.
//
// Yalnız `three` çekirdeği (Group) ve `three/tsl` (uniform) içe aktarılır: Node'da (Vitest) WebGPU'suz çalışır.

import { Group } from 'three';
import { uniform } from 'three/tsl';
import { createRegistry } from '../graph/spec.js';
import { planFxLayers } from '../graph/fxTargets.js';
import { isResident } from './surfacePlan.js';
import { createEvaluator } from '../signals/evaluate.js';

const has = Object.hasOwn;

/** `needs: ['camera']` görünümü (ADR-0021 §4): yalnız { status, size }; video öğesi ve denetim operatöre verilmez. */
function cameraView(src) {
  return Object.freeze({
    get status() {
      return src.status;
    },
    get size() {
      return src.size;
    },
  });
}

/**
 * @param {object} o
 * @param {{ state: object, subscribe(fn): () => void }} o.store ADR-0017 §3 store
 * @param {{ get(type: string): object | undefined }} o.registry operatör kaydı (manifest)
 * @param {import('three').Object3D} o.scene program sahnesi
 * @param {object} o.context operatör bağlamının ortak kısmı: { renderer, space, assets, face } (opacity köprüden)
 * @param {object} o.config platform config (objectParams.opacity.default)
 * @param {(msg: string, err: unknown) => void} [o.warn]
 * @param {() => number} [o.clock] ms saati (bridge.stats; testte sahte)
 * @param {Record<string, object>} [o.inputs] girdi sağlayıcıları ({ audio, hand, pose, camera }); yalnız manifest `needs`
 *   ile isteyen operatörün ctx.inputs'una girer (ADR-0019 §2). `camera` salt okunur { status, size } görünümüne daraltılır
 * @param {{ setChain(list: object[]): void, update(frame: object): void } | null} [o.fx] çıktı efekti zinciri alıcısı
 *   (render/index.js `r.fx`; tembel: ilk boş olmayan listeye dek GPU nesnesi yok). Yoksa fx düğümleri kurulur ama zincire girmez
 * @param {object | null} [o.surfaces] yüzey alıcısı (render/surfaces.js): `sync(surfaces, fxBySurface)`, `sceneOf(id)`, `aspectOf(id)`, `update(frame)`.
 *   Yoksa `surface` alanı yok sayılır (nesneler ana sahnede, yüzeyli fx zincire girmez)
 * @param {object | null} [o.body] gövde katmanı (render/body.js createBody): ctx.body/builtin, load(), setNodes(). Yoksa
 *   `needs: ['body']` operatörleri ctx.body almaz (kurulumları kendi create'lerinde hata verir, yalıtılır)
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
  body = null,
  fx = null,
  surfaces = null,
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

  // --- Yüzey (ADR-0046; Y8) ---
  /** Yüzeye taşınmış gruplar: nesne kimliği → yüzey sahnesi. Yüzey grubun taban değil katmandan da önce sahibidir. */
  const surfaceMoved = new Map();
  let surfaceDirty = true; // graph (yüzeyler/düğümler/sıra) ya da giriş kümesi değişti: tam yerleştirme gerekir
  let surfaceKey = { surfaces: null, nodes: null, order: null };
  let surfaceFxIds = new Set(); // son gönderilen yüzey fx halkaları (kimlik)
  let surfaceLive = false; // son `surfaces.sync` boş olmayan listeyle yapıldı (boşalınca bir kez daha sync gerekir)
  /** Kapalı (ya da sınır dışı) yüzeyin nesneleri: sahneye bağlı olmayan tutucu; çizilmez. `visible`/`renderOrder` grupta aynen kalır. */
  const parkGroup = new Group();
  parkGroup.name = 'SurfaceParked';

  /** Nesnenin yüzey kimliği (ADR-0046 §2): yalnız `object`, bodyLight değil; yoksa undefined. */
  function surfaceOf(e) {
    const node = e.node;
    if (!surfaces || node.kind !== 'object' || node.surface === undefined) return undefined;
    return graph.entry(node.type)?.bodyLight === true ? undefined : node.surface;
  }

  /** İçerik en-boyu: yüzey kaynak tutuyorsa yüzeyin, değilse (yüzeyli değil, devre dışı, sahne yok) `fallback()`. */
  function aspectFor(e, fallback) {
    const sid = surfaceOf(e);
    if (sid !== undefined) {
      const a = surfaces.aspectOf(sid); // sync sonrası program en-boyu hesabı dahil
      if (Number.isFinite(a)) return a;
      const s = state?.surfaces?.find((x) => x.id === sid); // sync'ten önce (create anı): graph'tan
      if (s && s.aspect > 0) return s.aspect; // kapalı yüzey de en-boyunu korur (nesne park halinde)
    }
    return fallback();
  }

  /** Düğüm başına `ctx.space` (ana katman düğümünde program en-boyu aynen). */
  function nodeSpace(entry, base) {
    return Object.freeze({ ...base, outAspect: () => aspectFor(entry, () => base.outAspect()) });
  }

  /** Yüzeydeki nesneye yüzey en-boyuyla kare; yüzeyli değilse kare aynen. */
  function frameFor(e, frame) {
    if (surfaceOf(e) === undefined) return frame;
    const a = aspectFor(e, () => frame.outAspect);
    return a === frame.outAspect ? frame : { ...frame, outAspect: a };
  }

  /** Uygulanan (çözülmüş) parametrelerden opaklık; hazır değilse taban. */
  function opacityOf(entry) {
    const node = entry.node;
    if (!node.enabled) return 0;
    const params = entry.applied ?? node.params;
    const v = params && has(params, 'opacity') ? params.opacity : opacityDefault;
    return Number.isFinite(v) ? v : opacityDefault;
  }

  const finiteOr = (v, d) => (Number.isFinite(v) ? v : d);

  /**
   * Beden düğümünün maske kaynağı (F9b-4 T82; ADR-0027): `params.source` boş/yok ya da çözülemezse `null` (kamera);
   * değilse hedef görsel düğümün manifest beyanlarından (`maskSource.asset`, `edit.pos/rotation/size.h`; anahtar adı
   * sabit yazılmaz) `{ kind:'image', nodeId, assetId, x, y, height, rotation }`. Dönüşüm değerleri çözülmüş
   * (`applied`, sinyale bağlıysa izlenen) parametrelerden; hedef `enabled:false` olsa da kaynak kullanılır (K167).
   * Not: `entry.applied` kapalı düğümde yalnız mağaza değişiminde (update → apply) yenilenir; kapalı görselin sinyale
   * bağlı x/y/rotation'ı kare başı izlenmez (kabul: kapalı düğüm donar), taban değerler yine geçerlidir.
   */
  function sourceOf(e) {
    const ref = e.node.params?.source;
    if (typeof ref !== 'string' || ref === '' || !state || !has(state.nodes, ref)) return null;
    const target = state.nodes[ref];
    const m = registry.get(target.type);
    const ms = m?.maskSource;
    const edit = m?.edit;
    if (!ms || !edit?.pos || !edit.size?.h || m.kind !== target.kind) return null;
    const params = entries.get(ref)?.applied ?? target.params ?? {};
    return {
      kind: 'image',
      nodeId: ref,
      assetId: params[ms.asset],
      x: finiteOr(params[edit.pos[0]], 0),
      y: finiteOr(params[edit.pos[1]], 0),
      height: finiteOr(params[edit.size.h], 0),
      rotation: edit.rotation ? finiteOr(params[edit.rotation], 0) : 0,
    };
  }

  /** En az bir açık beden düğümü görsel kaynaklı mı (son syncBody'den; kare başı dönüşüm izlemesinin şartı). */
  let imageSources = 0;

  /**
   * Açık, hazır beden düğümlerini (graph sırasıyla) gövde katmanına bildirir. Gövde quad'ı yalnız `light`'lı kümenin
   * kimliği değişince derlenir; opaklık değişimi ve kaynak dönüşümü (x/y/yükseklik/dönme) buradan geçse de derlemez.
   */
  function syncBody() {
    if (!body || disposed || !state) return;
    const list = [];
    let images = 0;
    for (const id of state.order) {
      const e = entries.get(id);
      if (!e || !e.needsBody) continue;
      if (e.status !== 'ready' || !e.node.enabled) {
        e.imageSource = false;
        continue;
      }
      const source = sourceOf(e);
      e.imageSource = source !== null;
      if (e.imageSource) images++;
      list.push({ id, light: e.instance?.light ?? null, opacity: e.opacity, source });
    }
    imageSources = images;
    body.setNodes(list);
  }

  function fail(entry, phase, err) {
    entry.status = 'error';
    entry.error = err;
    entry.group.visible = false;
    if (!entry.warned) {
      entry.warned = true;
      warn(`[köprü] ${entry.node.type} düğümü ${entry.id}: ${phase} hatası; düğüm devre dışı.`, err);
    }
    syncBody();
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
    syncBody();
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
      needsBody: false, // manifest needs 'body' ve gövde katmanı bağlı
      imageSource: false, // görsel kaynaklı beden düğümü (bayat kamera grubu kapatmaz; syncBody günceller)
    };
    entry.opacity.value = opacityOf(entry);
    entries.set(node.id, entry);
    surfaceDirty = true;
    const isFx = node.kind === 'fx';
    if (!isFx) scene.add(group); // fx çıktı geçişidir: sahneye nesne eklenmez

    const manifest = node.kind === 'operator' ? undefined : registry.get(node.type);
    if (!manifest || manifest.kind !== node.kind) return entry; // eksik operatör / ayrılmış tür: çizilmez

    entry.status = 'pending';
    const needs = manifest.needs ?? [];
    const wanted = {};
    for (const need of needs) if (has(inputs, need)) wanted[need] = need === 'camera' ? cameraView(inputs[need]) : inputs[need];
    entry.needsBody = Boolean(body) && needs.includes('body');
    if (typeof context.assets?.forNode === 'function') {
      entry.assets = context.assets.forNode(node.id, {
        opacity: entry.opacity,
        describe: (assetId) => (state?.assets && has(state.assets, assetId) ? state.assets[assetId] : null),
        values: () => Object.values(entry.node.params ?? {}),
        onRetry: () => scheduleRetry(node.id),
      });
    }
    const space = surfaces && context.space ? nodeSpace(entry, context.space) : null;
    const ctx = isFx
      ? Object.freeze({ ...(entry.assets ? { assets: entry.assets.api } : {}) }) // ADR-0030 §1: yalnız { assets }
      : Object.freeze({
        ...context,
        ...(space ? { space } : {}),
        opacity: entry.opacity,
        ...(entry.assets ? { assets: entry.assets.api } : {}),
        ...(Object.keys(wanted).length ? { inputs: Object.freeze(wanted) } : {}),
        // Her beden düğümü kendi görünümünü alır (F9b-4 T78); viewFor'u olmayan (sahte) gövde paylaşımlı ctx'e düşer.
        ...(entry.needsBody ? { body: typeof body.viewFor === 'function' ? body.viewFor(node.id).ctx : body.ctx, builtin: body.builtin } : {}),
      });
    const create = () => {
      let result;
      try {
        result = manifest.create(ctx);
      } catch (err) {
        fail(entry, 'create', err);
        return;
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
    };
    if (entry.needsBody && typeof body.load === 'function') {
      // Beden operatörü: perlin dokusu hazır olmadan kurulmaz (yükleme hatası reddetmez; ctx.body.perlin null kalır)
      Promise.resolve(body.load()).then(
        () => {
          if (!disposed && entries.get(entry.id) === entry) create();
        },
        (err) => {
          if (!disposed && entries.get(entry.id) === entry) fail(entry, 'create', err);
        },
      );
    } else {
      create();
    }
    return entry;
  }

  function remove(id) {
    const entry = entries.get(id);
    if (!entry) return;
    entries.delete(id);
    movedGroups.delete(id);
    surfaceMoved.delete(id);
    surfaceDirty = true;
    entry.group.removeFromParent();
    if (entry.instance) {
      for (const o of entry.instance.objects ?? []) o.removeFromParent();
      safeDispose(entry, entry.instance);
    }
    entry.instance = null;
    entry.outputs = null;
    entry.status = 'removed';
    syncBody();
    if (entry.needsBody) body.releaseView?.(id); // quad görünümsüz kümeyle yeniden derlendikten sonra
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
    syncBody();
    if (surfaces && ((state.surfaces?.length ?? 0) > 0 || surfaceLive || surfaceMoved.size > 0 || surfaceFxIds.size > 0)) {
      surfaceDirty = true;
      syncSurfaces(collectFx(0).bySurface); // yüzey/atama değişimi hemen: gruplar geri → sync → yeni yerler (sorunda kare beklemez)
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
      entry.instance.update(surfaces ? frameFor(entry, frame) : frame);
    } catch (err) {
      fail(entry, 'update', err);
    }
  }

  /**
   * Çıktı efekti zinciri (ADR-0030): `state.order` sırasında hazır `fx` düğümleri; `enabled` ve çözülmüş `mix` halka listesine girer
   * (atlama kararı fx.js'te). Kare başına BİR kez çağrılır (derleme en çok 1/kare). Hiç fx yokken alıcıya dokunulmaz; son fx silinince
   * bir kez boş liste gider (zincir boşalır). Dönüş: gönderilen halka sayısı.
   */
  let fxPushed = false;
  let layersPushed = false;
  let layerIds = new Set(); // son gönderilen katman halkaları (kimlik)
  let globalIds = new Set(); // son gönderilen tüm-çıktı halkaları (kimlik)
  /** Katman sahnesine taşınmış hedef grupları: nesne kimliği → katman sahnesi (taban sahnedekiler yok). */
  const movedGroups = new Map();
  /** Hedefli fx planı: yalnız graph (nodes/order/connections) değişince yeniden hesaplanır. */
  let planned = { nodes: null, order: null, connections: null, plan: { layers: [], skipped: [], global: [] }, skippedFx: 0 };
  function currentPlan() {
    if (!state) return planned;
    if (planned.nodes === state.nodes && planned.order === state.order && planned.connections === state.connections) return planned;
    const mixBound = new Set();
    for (const c of Object.values(state.connections)) if (c.to?.param === 'mix') mixBound.add(c.to.node);
    const plan = planFxLayers(state, graph, { ...config.fx, isMixBound: (id) => mixBound.has(id) });
    const skippedFx = plan.skipped.reduce((n, k) => n + k.fx.length, 0);
    planned = { nodes: state.nodes, order: state.order, connections: state.connections, plan, skippedFx };
    return planned;
  }

  /** İstenen taşımaları uygular (idempotent); listede olmayan taşınmış gruplar taban sahneye döner. */
  function moveGroups(want) {
    for (const [id, target] of want) {
      const e = entries.get(id);
      if (e.group.parent !== target) target.add(e.group); // Object3D.add önceki ebeveynden çıkarır; renderOrder/visible grupta kalır
      movedGroups.set(id, target);
    }
    for (const id of [...movedGroups.keys()]) {
      if (want.has(id)) continue;
      const e = entries.get(id);
      movedGroups.delete(id);
      if (e && !surfaceMoved.has(id) && e.group.parent !== scene) scene.add(e.group); // yüzeye geçmiş grup yüzeyde kalır
    }
  }

  /** Hedefli fx'ler: katman kümesi alıcıya, hedef gruplar katman sahnelerine. Dönüş: gönderilen halka sayısı. */
  function pushLayers(items) {
    if (typeof fx.setLayers !== 'function') return 0;
    const { plan } = currentPlan();
    const specs = [];
    let rings = 0;
    for (const layer of plan.layers) {
      const layerItems = layer.fx.map((id) => items.get(id)).filter(Boolean);
      if (layerItems.length === 0) continue;
      specs.push({ key: layer.key, items: layerItems });
      rings += layerItems.length;
    }
    if (specs.length === 0 && !layersPushed) return 0;
    fx.setLayers(specs);
    layersPushed = specs.length > 0;
    layerIds = new Set(specs.flatMap((sp) => sp.items.map((it) => it.id)));
    const want = new Map();
    for (const spec of specs) {
      const target = fx.sceneOf(spec.key);
      if (!target) continue; // halkası kurulamadı: nesneler tabanda kalır
      const layer = plan.layers.find((l) => l.key === spec.key);
      for (const id of layer.targets) {
        const e = entries.get(id);
        if (!e || (e.status !== 'ready' && e.status !== 'pending') || graph.entry(e.node.type)?.bodyLight === true) continue;
        if (e.node.surface !== undefined && surfaces) continue; // yüzey önceliklidir (savunma: kural yüzeyli hedefi zaten reddeder)
        want.set(id, target);
      }
    }
    moveGroups(want);
    return rings;
  }

  /**
   * Kare başı fx öğeleri: tüm-çıktı (`list`), hedefli (`targeted`: fx kimliği → öğe), yüzeyli (`bySurface`: yüzey kimliği → öğeler).
   * Çözülmüş `mix` yalnız burada; `dt` yumuşatma adımı (store değişiminde 0).
   */
  function collectFx(dt) {
    const list = [];
    const targeted = new Map(); // hedefli fx kimliği → halka öğesi (planlayıcı hangilerini katmana alacağına karar verir)
    const bySurface = new Map();
    for (const id of state.order) {
      const e = entries.get(id);
      if (!e || e.node.kind !== 'fx' || e.status !== 'ready') continue;
      if (e.node.enabled && needsResolve(e)) apply(e, dt);
      if (e.status !== 'ready') continue; // setParams attı
      const cur = e.applied ?? e.node.params;
      const m = cur?.mix;
      const manifest = registry.get(e.node.type);
      const gate = manifest.fx.gate; // isteğe bağlı bool parametre anahtarı (F15c3): false iken halka zincire girmez
      const item = {
        id,
        instance: e.instance,
        enabled: e.node.enabled,
        gate,
        gateValue: gate === undefined ? undefined : cur?.[gate] === true,
        mix: Number.isFinite(m) ? m : (config.fxParams?.mix?.default ?? 1),
        black: manifest.fx.black,
        feedback: manifest.fx.feedback === true,
      };
      if (e.node.surface !== undefined) {
        // Yüzeyli fx yalnız yüzey zincirine girer (ADR-0046); alıcı yoksa hiçbir zincire girmez
        if (!bySurface.has(e.node.surface)) bySurface.set(e.node.surface, []);
        bySurface.get(e.node.surface).push(item);
      } else if (Array.isArray(e.node.targets)) targeted.set(id, item);
      else list.push(item);
    }
    return { list, targeted, bySurface };
  }

  /**
   * Yüzey uzlaştırması (Y8). Graph (yüzeyler/düğümler/sıra) değiştiyse tam yol: gruplar ana sahneye geri alınır → `surfaces.sync` →
   * gruplar `sceneOf(yüzey)` sahnelerine taşınır (sahne yoksa ana sahnede kalır). Değişmediyse yalnız `sync` (idempotent; fx öğeleri
   * her kare taze), hiçbir grup taşınmaz.
   */
  function syncSurfaces(bySurface) {
    if (!surfaces || !state || disposed) return;
    const list = state.surfaces ?? [];
    // Yüzeysiz proje (ve geride yüzey kalıntısı yok): kare başına hiçbir ayırma/iş yok (F20 öncesiyle aynı)
    if (list.length === 0 && !surfaceLive && surfaceMoved.size === 0 && surfaceFxIds.size === 0) {
      surfaceDirty = false;
      surfaceKey = { surfaces: list, nodes: state.nodes, order: state.order };
      return;
    }
    const dirty = surfaceDirty || surfaceKey.surfaces !== list || surfaceKey.nodes !== state.nodes || surfaceKey.order !== state.order;
    let known = null; // listedeki tüm yüzey kimlikleri
    let resident = null; // kaynak tutabilenler (etkin ve sınır içi)
    /** Nesnenin yeri: yüzey sahnesi; kapalı/sınır dışı yüzey → park (çizilmez); silinmiş/yüzeysiz/sahne yok → null (ana katman). */
    const targetOf = (e) => {
      const sid = surfaceOf(e);
      if (sid === undefined) return null;
      const t = surfaces.sceneOf(sid);
      if (t) return t;
      return known.has(sid) && !resident.has(sid) ? parkGroup : null;
    };
    if (dirty) {
      known = new Set(list.map((x) => x.id));
      resident = new Set(list.filter(isResident).slice(0, config.surface?.maxSurfaces ?? Infinity).map((x) => x.id));
      // Yalnız yeri değişecek/bırakılacak yüzeydeki gruplar geri alınır (sürükleme sırasında aynı yerdekiler yerinde kalır)
      for (const [id, target] of [...surfaceMoved]) {
        const e = entries.get(id);
        if (e && (e.status === 'ready' || e.status === 'pending') && targetOf(e) === target) continue;
        if (e && e.group.parent !== scene) scene.add(e.group);
        surfaceMoved.delete(id);
      }
    }
    surfaces.sync(list, bySurface);
    surfaceLive = list.length > 0;
    surfaceFxIds = new Set([...(bySurface?.values() ?? [])].flatMap((items) => items.map((it) => it.id)));
    if (!dirty) return;
    for (const id of state.order) {
      const e = entries.get(id);
      if (!e || (e.status !== 'ready' && e.status !== 'pending')) continue;
      if (surfaceOf(e) === undefined) continue;
      const target = targetOf(e);
      if (!target) continue; // silinmiş/yüzey sahnesi kurulamadı: nesne ana katmanda
      if (e.group.parent !== target) target.add(e.group);
      surfaceMoved.set(id, target);
    }
    surfaceDirty = false;
    surfaceKey = { surfaces: list, nodes: state.nodes, order: state.order };
  }

  function pushFx(dt) {
    if (!state || (!fx && !surfaces)) return 0;
    const { list, targeted, bySurface } = collectFx(dt);
    // Yüzeyden tüm-çıktıya/katmana geçen fx: önce yüzey zincirinden bırakılır (aynı örnek iki zincirde bulunmasın)
    if (surfaces && surfaceFxIds.size > 0 && (list.some((it) => surfaceFxIds.has(it.id)) || [...targeted.keys()].some((id) => surfaceFxIds.has(id)))) {
      syncSurfaces(bySurface);
    }
    let n = 0;
    if (fx) {
      // Hedefli ↔ tüm-çıktı geçişi (node.setTargets null↔dizi): aynı örnek iki zincirde birden kurulmasın diye önce geçenler eski
      // zincirinden bırakılır (adım 1), sonra tam listeler gider (adım 2).
      const toLayer = [...targeted.keys()].some((id) => globalIds.has(id));
      const toGlobal = list.some((it) => layerIds.has(it.id));
      if (toLayer || toGlobal) {
        pushGlobal(list.filter((it) => !layerIds.has(it.id)));
        pushLayers(new Map([...targeted].filter(([id]) => !globalIds.has(id))));
      }
      n = pushLayers(targeted);
      pushGlobal(list);
      n += list.length;
    }
    syncSurfaces(bySurface); // yüzeye geçen fx, eski zincirinden bırakıldıktan sonra yüzeye girer
    return n;
  }

  function pushGlobal(list) {
    if (list.length === 0 && !fxPushed) return;
    fx.setChain(list);
    fxPushed = list.length > 0;
    globalIds = new Set(list.map((it) => it.id));
  }

  function callAction(id, name, needsEnabled) {
    const e = typeof id === 'string' ? entries.get(id) : undefined;
    if (!e || e.status !== 'ready' || typeof e.instance[name] !== 'function') return false;
    if (needsEnabled && !e.node.enabled) return false;
    try {
      e.instance[name]();
      return true;
    } catch (err) {
      fail(e, name, err);
      return false;
    }
  }

  /** Saf erişimci: düğüm hazır + açık + operatörde `name` var mı (UI düğme durumu; çağırmaz). */
  function canAction(id, name) {
    const e = typeof id === 'string' ? entries.get(id) : undefined;
    return Boolean(e && e.status === 'ready' && e.node.enabled && typeof e.instance[name] === 'function');
  }

  // Kaynak durum görünümü (Inspector, salt okunur): durum gövdeden; panel ui.tick'te status() okur.
  const bodySourceView = Object.freeze({
    /** Beden efekt düğümünün maske kaynağı durumu: 'camera' | 'ready' | 'loading' | 'missing' | null (beden düğümü değil / görünüm yok). */
    status(effectNodeId) {
      const e = typeof effectNodeId === 'string' ? entries.get(effectNodeId) : undefined;
      if (!body || !e || !e.needsBody || typeof body.sourceStatus !== 'function') return null;
      return body.sourceStatus(effectNodeId) ?? null;
    },
  });

  return {
    bodySourceView,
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
      // Bayat vision (ADR-0022 B2): gövde quad'ının ışığı gain 0 ile kapanır (body.js); beden operatörlerinin kendi nesneleri
      // (parçacıklar vb.) de gizlenir. Kareler dönünce (body.stale false) kendiliğinden geri görünür. Kaynak bazlı (K164):
      // yalnız kamera kaynaklı düğümler kapanır; görsel kaynaklı düğüm bayat/yok kamerada görünür kalır.
      if (body) {
        const stale = body.stale === true;
        for (const e of entries.values()) {
          if (e.needsBody && e.status === 'ready') e.group.visible = e.node.enabled && !(stale && !e.imageSource);
        }
      }
      for (const id of state.order) {
        const e = entries.get(id);
        if (!e || e.node.kind !== 'object' || e.status !== 'ready' || !e.node.enabled) continue;
        if (needsResolve(e)) apply(e, dt);
        runUpdate(e, frame);
      }
      // Çıktı efektleri: çözülmüş parametreler + sıra zincire; ardından örnek update'leri (fx.js yürütür)
      if (pushFx(dt) > 0) fx.update(frame);
      if (surfaces && surfaceFxIds.size > 0) surfaces.update(frame); // yüzey fx örneklerini besler (fx.js)
      // Görsel kaynaklı beden düğümü varken: görselin çözülmüş (sinyale bağlı olabilen) dönüşümü kare başı gövdeye iner
      // (setNodes ucuz yol; quad yalnız light kümesi değişince derlenir). Görsel kaynak yokken ek iş yok.
      if (imageSources > 0) syncBody();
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

    /**
     * Düğümün `trigger()`'ını çağırır (yalnız hazır ve açık düğüm; legacy: devre dışı katman tetiklenmez).
     * @returns {boolean} çağrıldı mı (geçersiz kimlik, hazır değil, kapalı, trigger yok, hata → false)
     */
    trigger(id) {
      return callAction(id, 'trigger', true);
    },

    /** Düğümün `reset()`'ini çağırır (kapalı düğüm de sıfırlanır; legacy ile aynı). @returns {boolean} */
    reset(id) {
      return callAction(id, 'reset', false);
    },

    /** Düğüm şimdi tetiklenebilir mi (hazır + açık + operatörde `trigger` var)? Geçersiz kimlik false. */
    canTrigger(id) {
      return canAction(id, 'trigger');
    },

    /**
     * Operatör yeteneği (açık/kapalı fark etmez; örnek hazırsa): `{ trigger, reset }` (UI düğmelerinin var/yok kararı).
     * Geçersiz kimlik ya da hazır olmayan düğüm → ikisi de false.
     */
    supports(id) {
      const e = typeof id === 'string' ? entries.get(id) : undefined;
      const ready = Boolean(e && e.status === 'ready' && e.instance);
      return { trigger: ready && typeof e.instance.trigger === 'function', reset: ready && typeof e.instance.reset === 'function' };
    },

    /** Düğüm şimdi sıfırlanabilir mi (hazır + açık + operatörde `reset` var)? Geçersiz kimlik false. */
    canReset(id) {
      return canAction(id, 'reset');
    },

    /** Düğümün evresi (`phase()`; yoksa ''); geçersiz kimlik ya da hata → ''. */
    phase(id) {
      const e = entries.get(id);
      if (!e || e.status !== 'ready' || typeof e.instance.phase !== 'function') return '';
      try {
        const p = e.instance.phase();
        return typeof p === 'string' ? p : '';
      } catch (err) {
        fail(e, 'phase', err);
        return '';
      }
    },

    /** Sinyal değerlendirme sırası (topolojik). */
    signalOrder() {
      return evaluator.signals;
    },

    /** Teşhis: son kare süresi (ms, operatör update'leri dahil), sıra kurulum sayısı, bütçe (config). */
    stats() {
      // layers (F19b1): hedefli fx katmanları — active kurulu katman, rings kurulu halka (alıcıdan), skipped sınır aşımıyla atlanan fx
      const ls = fx?.layerStats?.() ?? { active: 0, rings: 0 };
      return {
        updateMs,
        orderBuilds: evaluator.builds,
        budgetMs: config.signals?.budgetMs,
        bodyRebuilds: body?.stats?.().rebuilds ?? 0,
        layers: { active: ls.active, rings: ls.rings, skipped: currentPlan().skippedFx },
      };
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
      body?.setNodes?.([]);
      if (fxPushed) fx.setChain([]); // örnekler yukarıda dispose edildi: zincir kendi kaynaklarını bırakır
      fxPushed = false;
      if (layersPushed) fx.setLayers([]);
      layersPushed = false;
      movedGroups.clear();
      surfaceMoved.clear();
      if (surfaces && surfaceFxIds.size > 0) surfaces.sync(state?.surfaces ?? [], null); // örnekler dispose edildi: yüzey zincirleri boşalır
      surfaceFxIds = new Set();
    },
  };
}
