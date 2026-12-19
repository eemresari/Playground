// commands.js: graph komutları (ADR-0017 §3). Komut düz JSON'dur: { type, ... }. Saf: three/DOM/platform yok.
//
// Hat: komut yükü komut şemasıyla doğrulanır → dokunulan varlığın yeni hali kurulur ve dosya şemasının AYNI varlık
// şemasıyla + rules.js ile doğrulanır (döngü yalnız connection.add'de) → yalnız geçerliyse immer tarifi en küçük
// yazımı yapar. Hata GraphError olarak atılır; store durumu ve geçmişi değiştirmez.
//
// Değişmez alanlar (kural 3): düğümde id/type/kind, bağlantıda id/kind/from/to. Komutlar alan bazında beyaz
// listelidir (strictObject); genel Object.assign yok. Parametre yazımı yalnız belirtimde tanımlı anahtarlara.
//
// node.add'de operatör kimliği `operator` alanındadır (`type` komut adıdır). Ekleme komutlarına isteğe bağlı `id`
// verilebilir (komut günlüğünü / uzaktan komutları yeniden oynatmak için); verilmezse sistem üretir.
//
// fx hedefleri (ADR-0042): `node.add` `targets` kabul eder; `node.setTargets { id, targets | null }` (null alanı kaldırır = tüm çıktı);
// `node.remove` silinen nesneyi tüm fx'lerin `targets`'ından aynı adımda çıkarır (boşalan [] kalır, tüm çıktıya DÖNMEZ).
//
// Varlıklar (ADR-0020 §7): `asset.register { id, kind, name, mime, bytes }` tabloya ekler; aynı kimlik varsa boş işlem
// (yama yok → geçmişe girmez, ad değişmez). İçe aktarma `asset.register` + `node.setParam`/`node.add`'i aynı
// `coalesceKey` ile gönderir → tek geri al adımı. `asset` parametresine yazımda kural 9 (rules.js checkAssetParams).
//
// Yapıştırma (ADR-0043): `nodes.paste { items, offset?, index? }` atomik tek komut (düğümler + bağlar + künyeler = tek geri al adımı). Düğümler
// `node.add`, bağlar `connection.add` tarifleriyle (tüm kurallar) bir çalışma durumuna art arda uygulanır; herhangi biri hata verirse hiçbir şey eklenmez.
// Sonuç `{ ok, id?, ids, skippedNodes, skippedConnections, targetsReset }`.
//
// Yüzeyler (ADR-0046 §3): `surface.add { id?, name?, ...kısmi alanlar }`, `surface.remove { id }` (ona atanmış düğümlerin `surface` alanı aynı adımda düşer),
// `surface.update { id, patch }` (köşe sürüklemesi çağıranın `coalesceKey: surfaceCoalesceKey(id, 'corners')` göndermesiyle tek adım), `surface.reorder { id, index }`,
// `node.setSurface { id, surface | null }` (nesne yüzeye girerken her fx `targets`'ından çıkar; fx yüzeye girerken kendi `targets`'ı silinir),
// `node.add` isteğe bağlı `surface`. Geçerlilik rules.js `checkSurfaces` / `checkNodeSurface` (dosya yüklemesiyle aynı işlev); hata yolu `surfaces.<id>` / `nodes.<id>.surface`.
//
// `node` parametreleri (F9b-4, kural 10): yazımda checkNodeParams; `node.remove` aynı tarifte, silinen düğüme başvuran
// tüm `node` parametrelerini '' yapar (tek geri al adımı).
import * as v from 'valibot';
import { GraphError } from './model.js';
import { nodeSchema, runSchema, PARSE_CONFIG, issuesToErrors, isPlainObject } from './schema.js';
import { checkFxTargets } from './fxTargets.js';
import { planPaste } from './clipboard.js';
import { createSurface } from './surfaces.js';
import { own, checkSurfaces, checkNodeSurface, checkConnection, checkSingleInstance, checkAssetParams, checkNodeParams, createsCycle, signalEdges } from './rules.js';

export const COMMAND_TYPES = Object.freeze([
  'node.add',
  'node.remove',
  'node.rename',
  'node.setParam',
  'node.setParams',
  'node.setEnabled',
  'node.setTargets',
  'node.move',
  'connection.add',
  'connection.remove',
  'connection.setMap',
  'project.rename',
  'asset.register',
  'nodes.paste',
  'surface.add',
  'surface.remove',
  'surface.update',
  'surface.reorder',
  'node.setSurface',
]);

/** Köşe/maske/yüzey alanı sürüklemesi için tek geri al adımı anahtarı (ADR-0040 emsali): dispatch(cmd, { coalesceKey }). */
export const surfaceCoalesceKey = (id, field) => `surface:${id}:${field}`;

const isParamValue = (x) => typeof x === 'boolean' || typeof x === 'string' || typeof x === 'number';
/** -0 → 0 (JSON gidiş-dönüşünde ve toStrictEqual'da ayrışmasın). */
const norm = (x) => (x === 0 ? 0 : x);
/** undefined değerli alanları atar (durumda undefined olmaz, kural 8). */
const defined = (obj) => Object.fromEntries(Object.entries(obj ?? {}).filter(([, x]) => x !== undefined));

const commandSchemaCache = new WeakMap(); // base → şema

/** Komut yükü şeması (yalnız biçim; anlamsal denetim tariflerde). */
export function commandSchema(base) {
  let schema = commandSchemaCache.get(base);
  if (schema) return schema;
  const { id, key, name, operatorId } = base;
  const index = v.pipe(v.number('sıra sayı olmalı'), v.integer('sıra tamsayı olmalı'));
  const value = v.custom(isParamValue, 'değer sayı, true/false ya da metin olmalı');
  const values = v.custom(isPlainObject, 'values nesne olmalı');
  const num = v.number('sayı olmalı');
  const mapPatch = v.strictObject({
    range: v.optional(v.tuple([num, num], 'aralık [a, b] olmalı')),
    smooth: v.optional(num),
    gain: v.optional(num), // aralık denetimi varlık şemasında (ADR-0040 §3)
    curve: v.optional(v.string('eğri metin olmalı')),
    invert: v.optional(v.boolean('invert true/false olmalı')),
    colors: v.optional(v.tuple([v.string('renk metni olmalı'), v.string('renk metni olmalı')], 'colors [hexA, hexB] olmalı')),
  });
  const se = base.surfaceEntry.entries;
  const surfaceFields = {
    enabled: v.optional(se.enabled),
    opacity: v.optional(se.opacity),
    corners: v.optional(se.corners),
    mask: v.optional(se.mask),
    aspect: v.optional(se.aspect),
    quality: v.optional(se.quality),
  };
  const cmd = (type, entries) => v.strictObject({ type: v.literal(type), ...entries });
  schema = v.variant(
    'type',
    [
      cmd('node.add', { operator: operatorId, id: v.optional(id), name: v.optional(name), params: v.optional(values), index: v.optional(index), targets: v.optional(base.targets), surface: v.optional(id) }),
      cmd('node.remove', { id }),
      cmd('node.rename', { id, name }),
      cmd('node.setParam', { id, key, value }),
      cmd('node.setParams', { id, values }),
      cmd('node.setEnabled', { id, enabled: v.boolean('enabled true/false olmalı') }),
      cmd('node.setTargets', { id, targets: v.nullable(base.targets) }),
      cmd('node.setSurface', { id, surface: v.nullable(id) }),
      cmd('node.move', { id, index }),
      cmd('connection.add', {
        id: v.optional(id),
        kind: v.optional(v.picklist(['signal', 'palette'], 'bağlantı türü "signal" ya da "palette" olmalı')),
        from: v.strictObject({ node: id, output: key }),
        to: v.strictObject({ node: id, param: key }),
        map: v.optional(mapPatch),
      }),
      cmd('connection.remove', { id }),
      cmd('connection.setMap', { id, map: mapPatch }),
      cmd('project.rename', { name }),
      cmd('asset.register', { id: base.assetId, ...base.assetFields }),
      cmd('surface.add', { id: v.optional(se.id), name: v.optional(se.name), ...surfaceFields }),
      cmd('surface.remove', { id }),
      cmd('surface.update', { id, patch: v.strictObject({ name: v.optional(se.name), ...surfaceFields }) }),
      cmd('surface.reorder', { id, index }),
      cmd('nodes.paste', {
        items: v.custom(isPlainObject, 'items pano nesnesi olmalı'),
        offset: v.optional(v.strictObject({ dx: num, dy: num })),
        index: v.optional(index),
      }),
    ],
    `bilinmeyen komut; şunlardan biri olmalı: ${COMMAND_TYPES.join(', ')}`,
  );
  commandSchemaCache.set(base, schema);
  return schema;
}

/** Komut biçimini doğrular; geçersizse GraphError('invalid-command'). */
export function checkCommand(command, model) {
  if (!isPlainObject(command)) throw new GraphError('invalid-command', 'komut nesne olmalı', '');
  const r = v.safeParse(commandSchema(model.base), command, PARSE_CONFIG);
  if (!r.success) {
    const [e] = issuesToErrors(r.issues, 'invalid-command');
    throw new GraphError('invalid-command', e.message, e.path);
  }
}

// ---- yardımcılar ----

function needNode(state, id) {
  const node = own(state.nodes, id);
  if (!node) throw new GraphError('not-found', `düğüm yok: ${id}`, 'id');
  return node;
}

function needConnection(state, id) {
  const conn = own(state.connections, id);
  if (!conn) throw new GraphError('not-found', `bağlantı yok: ${id}`, 'id');
  return conn;
}

function needEntry(model, node) {
  const entry = model.registry.entry(node.type);
  if (!entry) throw new GraphError('unknown-operator', `"${node.type}" operatörü yüklü değil; düğüm düzenlenemez`, `nodes.${node.id}.type`);
  return entry;
}

/** Varlığı şemayla doğrula; hata yolu durum içinde (`nodes.<id>.params.x`). */
function validateEntity(schema, value, prefix) {
  const r = runSchema(schema, value, 'invalid-value');
  if (!r.ok) {
    const [e] = r.errors;
    throw new GraphError('invalid-value', e.message, e.path ? `${prefix}.${e.path}` : prefix);
  }
}

/** Parametre değerlerini (anahtar → değer) belirtime karşı kurar; bilinmeyen anahtar → hata. */
function writeParams(entry, target, values, pathPrefix) {
  for (const k of Object.keys(values)) {
    if (!Object.hasOwn(entry.specs, k)) {
      throw new GraphError('unknown-param', `${entry.type} türünde "${k}" parametresi yok`, `${pathPrefix}.${k}`);
    }
    target[k] = norm(values[k]);
  }
}

/** Kural 9: düğümün `asset` parametreleri durumdaki tabloya göre. Hata yolu `nodes.<id>.params.<key>`. */
function checkAssets(state, entry, nodeId, params) {
  if (Object.keys(entry.assetParams).length === 0) return;
  const [e] = checkAssetParams(params, entry.assetParams, (id) => own(state.assets, id));
  if (e) throw new GraphError(e.code, e.message, `nodes.${nodeId}.params.${e.key}`);
}

/** Kural 10: düğümün `node` parametreleri durumdaki düğümlere göre. Hata yolu `nodes.<id>.params.<key>`. */
function checkNodeRefs(state, model, entry, nodeId, params) {
  if (Object.keys(entry.nodeParams).length === 0) return;
  const [e] = checkNodeParams(params, entry.nodeParams, nodeId, (id) => own(state.nodes, id), model.registry.entry);
  if (e) throw new GraphError(e.code, e.message, `nodes.${nodeId}.params.${e.key}`);
}

/** fx hedefleri (ADR-0042): var olan hedeflenebilir nesne + örtüşme kuralı. Hata yolu `nodes.<id>.targets`. */
function checkTargets(state, model, node) {
  const others = [];
  for (const nid of state.order) {
    const n = state.nodes[nid];
    if (nid !== node.id && n.kind === 'fx' && n.targets !== undefined) others.push(n);
  }
  const e = checkFxTargets(node, { nodeOf: (id) => own(state.nodes, id), entryOf: model.registry.entry, others });
  if (e) throw new GraphError(e.code, e.message, `nodes.${node.id}.targets.${e.index}`);
}

/** Yüzey atamasını (ADR-0046 §2) durumdaki yüzey listesine karşı denetler. Hata yolu `nodes.<id>.surface`. */
function checkSurfaceRef(state, model, node) {
  if (node.surface === undefined) return;
  const e = checkNodeSurface(node, new Set((state.surfaces ?? []).map((s) => s.id)), model.registry.entry);
  if (e) throw new GraphError(e.code, e.message, `nodes.${node.id}.surface`);
}

/** Yüzey listesi kuralları (yinelenen kimlik, sayı sınırı, geometri): ilk hata atılır. Hata yolu `surfaces.<id>`. */
function checkSurfaceList(model, list, id) {
  const [e] = checkSurfaces(list, model.config.surface);
  if (e) throw new GraphError(e.code, e.message, `surfaces.${id}${e.field ? `.${e.field}` : ''}`);
}

const needSurface = (state, id) => {
  const index = (state.surfaces ?? []).findIndex((s) => s.id === id);
  if (index < 0) throw new GraphError('not-found', `yüzey yok: ${id}`, 'id');
  return { surface: state.surfaces[index], index };
};

/** Yüzey alanı değeri: -0 → 0, dizi kopyalanır. */
const surfaceValue = (x) => (Array.isArray(x) ? x.map(norm) : typeof x === 'number' ? norm(x) : x);

function checkIndex(i, max, path) {
  if (i < 0 || i > max) throw new GraphError('out-of-range', `sıra 0..${max} aralığında olmalı`, path);
}

function defaultName(state, entry) {
  const used = new Set();
  for (const id of state.order) used.add(state.nodes[id].name);
  for (let n = 1; ; n++) {
    const candidate = `${entry.name} ${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

/** Renk bağı varsayılan uçları: [taban, defaultBlend]; taban zaten defaultBlend ise B = defaultBlendAlt (A=B görünmez bağ olmasın). */
const defaultColors = (base, pal) => [base, String(base).toLowerCase() === pal.defaultBlend.toLowerCase() ? pal.defaultBlendAlt : pal.defaultBlend];
const sameRange = (a, b) => a[0] === b[0] && a[1] === b[1];
const sameColors = (a, b) => (a === undefined || b === undefined ? a === b : a[0] === b[0] && a[1] === b[1]);

function runtimeRuleCtx(state, model) {
  return {
    nodeOf: (id) => own(state.nodes, id),
    entryOf: model.registry.entry,
    palette: model.config.palette,
    isBound: (node, param, exceptId) => {
      for (const cid of Object.keys(state.connections)) {
        const c = state.connections[cid];
        if (cid !== exceptId && c.to.node === node && c.to.param === param) return true;
      }
      return false;
    },
  };
}

function checkConnectionRules(state, model, conn) {
  const err = checkConnection(conn, runtimeRuleCtx(state, model));
  if (err) throw new GraphError(err.code, err.message, `connections.${conn.id}.${err.field}`);
}

// ---- tarifler ----
// prepare(state, cmd, model, ids) → { recipe(draft), id? }. `state` donmuş taban durumdur (vekil yok, hızlı okuma).

const prepare = {
  'node.add'(state, cmd, model, ids) {
    const entry = model.registry.entry(cmd.operator);
    if (!entry) throw new GraphError('unknown-operator', `operatör bulunamadı: ${cmd.operator}`, 'operator');
    const { maxNodes } = model.config.project;
    if (state.order.length >= maxNodes) throw new GraphError('too-many', `en çok ${maxNodes} düğüm olabilir`, 'nodes');
    if (entry.single) {
      // Kural `single-instance` (ADR-0037 §1)
      const existing = state.order.filter((nid) => state.nodes[nid].type === entry.type).length;
      const err = checkSingleInstance(entry, existing);
      if (err) throw new GraphError(err.code, err.message, 'operator');
    }
    let id = cmd.id;
    if (id === undefined) id = ids.next(model.ids.nodePrefix, (x) => Object.hasOwn(state.nodes, x));
    else if (Object.hasOwn(state.nodes, id)) throw new GraphError('duplicate-id', `yinelenen düğüm kimliği: ${id}`, 'id');
    const params = entry.defaults();
    if (cmd.params) writeParams(entry, params, cmd.params, 'params');
    const node = { id, type: entry.type, kind: entry.kind, name: cmd.name ?? defaultName(state, entry), enabled: true, params };
    if (cmd.targets !== undefined) node.targets = [...cmd.targets];
    if (cmd.surface !== undefined) node.surface = cmd.surface;
    validateEntity(nodeSchema(model.base, entry), node, `nodes.${id}`);
    checkSurfaceRef(state, model, node);
    if (node.targets) checkTargets(state, model, node);
    checkAssets(state, entry, id, params);
    checkNodeRefs(state, model, entry, id, params);
    const len = state.order.length;
    const index = cmd.index ?? len;
    checkIndex(index, len, 'index');
    return {
      id,
      recipe(draft) {
        draft.nodes[id] = node;
        if (index === len) draft.order.push(id);
        else draft.order = [...state.order.slice(0, index), id, ...state.order.slice(index)];
      },
    };
  },

  'node.remove'(state, cmd, model) {
    const { id } = needNode(state, cmd.id);
    // Kural 7: giren/çıkan bağlantılar aynı işlemde (tek geri al adımı)
    const linked = Object.keys(state.connections).filter((cid) => {
      const c = state.connections[cid];
      return c.from.node === id || c.to.node === id;
    });
    // Kural 10: silinen düğüme başvuran `node` parametreleri '' olur ("Kamera bedeni"); aynı geri al adımı
    const refs = [];
    for (const nid of state.order) {
      if (nid === id) continue;
      const other = state.nodes[nid];
      const nodeParams = model.registry.entry(other.type)?.nodeParams;
      if (!nodeParams) continue;
      for (const key of Object.keys(nodeParams)) if (own(other.params, key) === id) refs.push([nid, key]);
    }
    // ADR-0042 §7: silinen nesne fx hedeflerinden çıkar; boşalan liste [] kalır (tüm çıktıya dönmez)
    const fxRefs = [];
    for (const nid of state.order) {
      const other = state.nodes[nid];
      if (nid !== id && other.kind === 'fx' && other.targets?.includes(id)) fxRefs.push([nid, other.targets.filter((t) => t !== id)]);
    }
    return {
      recipe(draft) {
        for (const [nid, next] of fxRefs) draft.nodes[nid].targets = next;
        for (const [nid, key] of refs) draft.nodes[nid].params[key] = '';
        for (const cid of linked) delete draft.connections[cid];
        delete draft.nodes[id];
        draft.order = state.order.filter((x) => x !== id);
      },
    };
  },

  'node.rename'(state, cmd, model) {
    const node = needNode(state, cmd.id);
    validateEntity(model.base.name, cmd.name, `nodes.${node.id}.name`);
    return { recipe: (draft) => void (draft.nodes[node.id].name = cmd.name) };
  },

  'node.setParam'(state, cmd, model) {
    return prepare['node.setParams'](state, { type: 'node.setParams', id: cmd.id, values: { [cmd.key]: cmd.value } }, model, null, 'key');
  },

  'node.setParams'(state, cmd, model, _ids, keyPath) {
    const node = needNode(state, cmd.id);
    const entry = needEntry(model, node);
    const params = { ...node.params };
    try {
      writeParams(entry, params, cmd.values, 'values');
    } catch (e) {
      if (keyPath && e instanceof GraphError) e.path = keyPath; // setParam: hatalı alan `key`
      throw e;
    }
    validateEntity(nodeSchema(model.base, entry), { ...node, params }, `nodes.${node.id}`);
    checkAssets(state, entry, node.id, params);
    checkNodeRefs(state, model, entry, node.id, params);
    const keys = Object.keys(cmd.values);
    return {
      recipe(draft) {
        const target = draft.nodes[node.id].params;
        for (const k of keys) target[k] = params[k];
      },
    };
  },

  'node.setEnabled'(state, cmd) {
    const node = needNode(state, cmd.id);
    return { recipe: (draft) => void (draft.nodes[node.id].enabled = cmd.enabled) };
  },

  'node.setTargets'(state, cmd, model) {
    const node = needNode(state, cmd.id);
    const entry = needEntry(model, node);
    if (cmd.targets === null) {
      if (node.targets === undefined) return { recipe: () => {} };
      return { recipe: (draft) => void delete draft.nodes[node.id].targets };
    }
    const next = { ...node, targets: [...cmd.targets] };
    validateEntity(nodeSchema(model.base, entry), next, `nodes.${node.id}`); // fx dışı türde "bilinmeyen alan"
    checkSurfaceRef(state, model, next); // yüzeyli fx nesne hedefi taşıyamaz (surface-targets)
    checkTargets(state, model, next);
    if (node.targets && node.targets.length === next.targets.length && node.targets.every((t, i) => t === next.targets[i])) return { recipe: () => {} };
    return { recipe: (draft) => void (draft.nodes[node.id].targets = next.targets) };
  },

  'node.setSurface'(state, cmd, model) {
    const node = needNode(state, cmd.id);
    const entry = needEntry(model, node);
    if (cmd.surface === null) {
      if (node.surface === undefined) return { recipe: () => {} };
      return { recipe: (draft) => void delete draft.nodes[node.id].surface };
    }
    // fx yüzeye girerken kendi hedefleri silinir (yüzey içinde nesne hedefi Sonra; plan kararı 4)
    const { targets: _dropped, ...rest } = node;
    const next = { ...(node.kind === 'fx' ? rest : node), surface: cmd.surface };
    validateEntity(nodeSchema(model.base, entry), next, `nodes.${node.id}`); // nesne/fx dışı türde "bilinmeyen alan"
    checkSurfaceRef(state, model, next); // surface-unknown, surface-body
    // ADR-0046 §2: yüzeye giren nesne her fx'in targets'ından çıkar (boşalan [] kalır, tüm çıktıya dönmez)
    const fxRefs = [];
    if (node.kind === 'object') {
      for (const nid of state.order) {
        const other = state.nodes[nid];
        if (other.kind === 'fx' && other.targets?.includes(node.id)) fxRefs.push([nid, other.targets.filter((t) => t !== node.id)]);
      }
    }
    const clearTargets = node.kind === 'fx' && node.targets !== undefined;
    if (node.surface === cmd.surface && fxRefs.length === 0 && !clearTargets) return { recipe: () => {} };
    return {
      recipe(draft) {
        for (const [nid, targets] of fxRefs) draft.nodes[nid].targets = targets;
        if (clearTargets) delete draft.nodes[node.id].targets;
        draft.nodes[node.id].surface = cmd.surface;
      },
    };
  },

  'node.move'(state, cmd) {
    const { id } = needNode(state, cmd.id);
    checkIndex(cmd.index, state.order.length - 1, 'index');
    const from = state.order.indexOf(id);
    if (from === cmd.index) return { recipe: () => {} };
    const order = state.order.filter((x) => x !== id);
    order.splice(cmd.index, 0, id);
    return { recipe: (draft) => void (draft.order = order) };
  },

  'connection.add'(state, cmd, model, ids) {
    const { maxConnections } = model.config.project;
    if (Object.keys(state.connections).length >= maxConnections) {
      throw new GraphError('too-many', `en çok ${maxConnections} bağlantı olabilir`, 'connections');
    }
    let id = cmd.id;
    if (id === undefined) id = ids.next(model.ids.connectionPrefix, (x) => Object.hasOwn(state.connections, x));
    else if (Object.hasOwn(state.connections, id)) throw new GraphError('duplicate-id', `yinelenen bağlantı kimliği: ${id}`, 'id');
    const fromNode = own(state.nodes, cmd.from.node);
    const toNode = own(state.nodes, cmd.to.node);
    if (fromNode) needEntry(model, fromNode);
    if (toNode) needEntry(model, toNode);
    const kind = cmd.kind ?? 'signal';
    const conn = { id, kind, from: { ...cmd.from }, to: { ...cmd.to } };
    if (kind === 'palette') {
      // ADR-0037 §3: eşleme yok; kaynak palet, hedef renk parametresi
      if (cmd.map !== undefined) throw new GraphError('map-unexpected', 'palet bağında map olamaz', 'map');
      validateEntity(model.base.connection, conn, `connections.${id}`);
      checkConnectionRules(state, model, conn);
      return { id, recipe: (draft) => void (draft.connections[id] = conn) };
    }
    checkConnectionRules(state, model, conn); // uçlar, kural 4, kendine bağlantı, çift bağlama
    const spec = model.registry.entry(toNode.type).specs[cmd.to.param];
    const c = model.connection;
    if (spec.type === 'color') {
      // ADR-0037 §2: aralık varsayılanı [0,1]; uçlar varsayılanı [hedefin mevcut taban rengi, palette.defaultBlend].
      conn.map = { range: [0, 1], smooth: c.smooth.default, curve: c.curves[0], invert: false, colors: defaultColors(toNode.params[cmd.to.param], model.config.palette), ...defined(cmd.map) };
    } else {
      conn.map = { range: [spec.min, spec.max], smooth: c.smooth.default, curve: c.curves[0], invert: false, ...defined(cmd.map) };
    }
    conn.map.range = conn.map.range.map(norm);
    validateEntity(model.base.connection, conn, `connections.${id}`);
    checkConnectionRules(state, model, conn); // eşleme aralığı
    if (toNode.kind === 'signal') {
      const adj = signalEdges(Object.values(state.connections), (x) => own(state.nodes, x));
      if (createsCycle(adj, conn.from.node, conn.to.node)) {
        throw new GraphError('cycle', 'sinyal bağlantıları döngü oluşturur', `connections.${id}.to`);
      }
    }
    return { id, recipe: (draft) => void (draft.connections[id] = conn) };
  },

  'connection.remove'(state, cmd) {
    const { id } = needConnection(state, cmd.id);
    return { recipe: (draft) => void delete draft.connections[id] };
  },

  'connection.setMap'(state, cmd, model) {
    const conn = needConnection(state, cmd.id);
    if (conn.kind === 'palette') throw new GraphError('map-unexpected', 'palet bağında eşleme yok', 'map');
    needEntry(model, own(state.nodes, conn.to.node));
    const patch = defined(cmd.map);
    const map = { ...conn.map, ...patch };
    if (patch.range) map.range = patch.range.map(norm);
    if (patch.colors) map.colors = [...patch.colors];
    const next = { ...conn, map };
    validateEntity(model.base.connection, next, `connections.${conn.id}`);
    checkConnectionRules(state, model, next);
    const keys = Object.keys(patch).filter((k) => (k === 'range' ? !sameRange(map.range, conn.map.range) : k === 'colors' ? !sameColors(map.colors, conn.map.colors) : map[k] !== conn.map[k]));
    return {
      recipe(draft) {
        const target = draft.connections[conn.id].map;
        for (const k of keys) target[k] = map[k];
      },
    };
  },

  'project.rename'(state, cmd, model) {
    validateEntity(model.base.name, cmd.name, 'meta.name');
    return { recipe: (draft) => void (draft.meta.name = cmd.name) };
  },

  'surface.add'(state, cmd, model, ids) {
    const list = state.surfaces ?? [];
    if (list.length >= model.config.surface.maxSurfaces) throw new GraphError('surface-limit', `en çok ${model.config.surface.maxSurfaces} yüzey olabilir`, 'surfaces');
    let id = cmd.id;
    if (id === undefined) id = ids.next(model.ids.surfacePrefix, (x) => list.some((s) => s.id === x));
    else if (list.some((s) => s.id === id)) throw new GraphError('duplicate-id', `yinelenen yüzey kimliği: ${id}`, 'id');
    const used = new Set(list.map((s) => s.name));
    let name = cmd.name;
    for (let n = list.length + 1; name === undefined; n++) if (!used.has(`Yüzey ${n}`)) name = `Yüzey ${n}`;
    const { type: _t, id: _i, name: _n, ...rest } = cmd;
    const surface = createSurface({ id, name, index: list.length });
    for (const k of Object.keys(rest)) if (rest[k] !== undefined) surface[k] = surfaceValue(rest[k]);
    validateEntity(model.base.surfaceEntry, surface, `surfaces.${id}`);
    checkSurfaceList(model, [...list, surface], id);
    return { id, recipe: (draft) => void draft.surfaces.push(surface) };
  },

  'surface.remove'(state, cmd) {
    needSurface(state, cmd.id);
    // ADR-0046 §3: o yüzeydeki nesne ve fx'ler ana katmana döner (aynı adım). Sahne güvenliği: yüzeyin fx'i tüm çıktıya
    // birden yayılmasın diye `targets: []` (atıl, ADR-0042 planFxLayers boş listeyi atlar) ile döner; kullanıcı hedefi kendisi seçer.
    const users = state.order.filter((nid) => state.nodes[nid].surface === cmd.id);
    return {
      recipe(draft) {
        for (const nid of users) {
          delete draft.nodes[nid].surface;
          if (draft.nodes[nid].kind === 'fx') draft.nodes[nid].targets = [];
        }
        draft.surfaces = state.surfaces.filter((s) => s.id !== cmd.id);
      },
    };
  },

  'surface.update'(state, cmd, model) {
    const { surface, index } = needSurface(state, cmd.id);
    const patch = {};
    for (const k of Object.keys(cmd.patch)) if (cmd.patch[k] !== undefined) patch[k] = surfaceValue(cmd.patch[k]);
    const next = { ...surface, ...patch };
    validateEntity(model.base.surfaceEntry, next, `surfaces.${surface.id}`);
    checkSurfaceList(model, state.surfaces.map((s, i) => (i === index ? next : s)), surface.id);
    const same = (a, b) => (Array.isArray(a) || Array.isArray(b) ? Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]) : a === b);
    const keys = Object.keys(patch).filter((k) => !same(patch[k], surface[k]));
    return {
      recipe(draft) {
        const target = draft.surfaces[index];
        for (const k of keys) target[k] = patch[k];
      },
    };
  },

  'surface.reorder'(state, cmd) {
    const { surface, index: from } = needSurface(state, cmd.id);
    checkIndex(cmd.index, state.surfaces.length - 1, 'index');
    if (from === cmd.index) return { recipe: () => {} };
    const list = state.surfaces.filter((s) => s.id !== surface.id);
    list.splice(cmd.index, 0, surface);
    return { recipe: (draft) => void (draft.surfaces = list) };
  },

  'nodes.paste'(state, cmd, model, ids) {
    const plan = planPaste(state, model.registry, cmd.items, { offset: cmd.offset, index: cmd.index, config: model.config, ids });
    if (!plan.ok) throw new GraphError(plan.error.code, plan.error.message, plan.error.path);
    const work = { ...state, nodes: { ...state.nodes }, order: [...state.order], connections: { ...state.connections }, assets: { ...state.assets } };
    // künyeler (asset.register ile aynı doğrulama; hedefte olmayanlar)
    for (const [id, a] of Object.entries(plan.assets)) {
      const entry = { id, kind: a?.kind, name: a?.name, mime: a?.mime, bytes: norm(a?.bytes) };
      validateEntity(model.base.assetEntry, entry, `items.assets.${id}`);
      work.assets[id] = { kind: entry.kind, name: entry.name, mime: entry.mime, bytes: entry.bytes };
    }
    // 1) düğümler (node.add kuralları: tür, single, sayı sınırı, parametre ve künye denetimi)
    const base = plan.index ?? work.order.length;
    if (plan.nodes.length) checkIndex(base, work.order.length, 'index');
    plan.nodes.forEach((p, k) => {
      const r = prepare['node.add'](work, { type: 'node.add', operator: p.type, id: p.id, name: p.name, params: p.params, index: base + k, ...(p.surface !== undefined ? { surface: p.surface } : {}) }, model, ids);
      r.recipe(work);
      if (!p.enabled) work.nodes[p.id] = { ...work.nodes[p.id], enabled: false };
    });
    // 2) kümedeki başvurular (node parametresi, fx hedefi): hepsi eklendikten sonra
    let targetsReset = 0;
    for (const p of plan.nodes) {
      const entry = model.registry.entry(p.type);
      let next = work.nodes[p.id];
      if (Object.keys(p.links).length) {
        const params = { ...next.params, ...p.links };
        for (const e of checkNodeParams(params, entry.nodeParams, p.id, (x) => own(work.nodes, x), model.registry.entry)) params[e.key] = ''; // geçersiz başvuru boş kalır
        next = { ...next, params };
      }
      if (p.targets !== undefined) {
        next = { ...next, targets: [...p.targets] };
        try {
          checkTargets(work, model, next);
        } catch (e) {
          if (!(e instanceof GraphError) || !(e.code.startsWith('fx-target') || e.code === 'surface-targets')) throw e;
          next = { ...next, targets: [] }; // çakışan hedef: kopya atıl gelir (ADR-0043 §2)
          targetsReset++;
        }
      }
      if (next !== work.nodes[p.id]) {
        validateEntity(nodeSchema(model.base, entry), next, `nodes.${p.id}`);
        work.nodes[p.id] = next;
      }
    }
    // 3) gelen bağlar (connection.add kuralları: döngü, tek bağ/parametre, aralık, palet)
    const newConnections = [];
    let skippedExtra = 0;
    for (const c of plan.connections) {
      const cc = { type: 'connection.add', kind: c.kind, from: c.from, to: c.to, ...(c.map ? { map: c.map } : {}) };
      try {
        const r = prepare['connection.add'](work, cc, model, ids);
        r.recipe(work);
        newConnections.push(r.id);
      } catch (e) {
        if (!(e instanceof GraphError)) throw e;
        skippedExtra++; // bozuk çıkış adı/harita/aralık: bağ atlanır, yapıştırma sürer (kurallar yine tek tek uygulanır)
      }
    }
    const newIds = plan.nodes.map((p) => p.id);
    const result = { ids: newIds, skippedNodes: plan.skipped.nodes, skippedConnections: plan.skipped.connections + skippedExtra, targetsReset };
    return {
      ...(newIds.length ? { id: newIds[0] } : {}),
      result,
      recipe(draft) {
        if (newIds.length === 0) return;
        for (const id of newIds) draft.nodes[id] = work.nodes[id];
        draft.order = work.order;
        for (const id of newConnections) draft.connections[id] = work.connections[id];
        for (const id of Object.keys(plan.assets)) draft.assets[id] = work.assets[id];
      },
    };
  },

  'asset.register'(state, cmd, model) {
    const { id, kind, name, mime, bytes } = cmd;
    const entry = { id, kind, name, mime, bytes: norm(bytes) };
    validateEntity(model.base.assetEntry, entry, `assets.${id}`);
    // Aynı içerik = aynı kimlik: tablodaki künye korunur (boş işlem, geçmişe girmez)
    if (own(state.assets, id)) return { id, recipe: () => {} };
    return { id, recipe: (draft) => void (draft.assets[id] = { kind, name, mime, bytes: entry.bytes }) };
  },
};

/**
 * Komutu doğrular ve tarifini hazırlar. Hata → GraphError.
 * @param {object} state  donmuş taban durum
 * @param {object} command  store'un kopyaladığı komut
 * @returns {{ recipe: (draft: object) => void, id?: string }}
 */
export function prepareCommand(state, command, model, ids) {
  checkCommand(command, model);
  return prepare[command.type](state, command, model, ids);
}
