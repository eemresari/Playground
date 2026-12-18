// model.js: çalışma durumu (ADR-0017 §1), dosya nesnesine kanonik dönüşüm ve paylaşılan bağlam (kayıt + şemalar).
// Saf: three/DOM/platform yok.
//
// state = { version, meta: { name, created, tur? }, nodes: { [id]: Node }, order: [id...], connections: { [id]: Connection },
//           assets: { [id]: Asset }, surfaces: Surface[] }
// Node = { id, type, kind, name, enabled, params, targets?: string[], surface?: string }   (`targets` yalnız fx: yok = tüm çıktı, [] = atıl; ADR-0042;
//   `surface` yalnız object/fx: yok = ana katman, yoksa yüzey kimliği; ADR-0046)
// Surface = { id, name, enabled, opacity, corners: number[8], mask: number[]|null, aspect, quality }   (sıra = liste sırası; ADR-0046)
// Connection = { id, kind: 'signal'|'palette', from: { node, output }, to: { node, param }, map?: { range, smooth, curve, invert, gain?, colors? } }
//   (`palette` bağında `map` yok: palet düğümünün cN rengine doğrudan başvuru; ADR-0037)
// Asset = { kind, name, mime, bytes }   (anahtar: sha256 kimliği; ADR-0020 §7). Başvurulmayan girdi durumda kalabilir
//   (sil → geri al künyeyi korusun); kanonik yazıcı yalnız başvurulanları yazar (§8).
import { freeze } from 'immer';
import { createRegistry } from './spec.js';
import { createBaseSchemas, createFileSchema, graphSizeError, isPlainObject, runSchema } from './schema.js';
import { own } from './rules.js';

/** Kayıt kaynağı verilmediğinde (boş kayıt: tüm türler "eksik") önbellek anahtarı. */
const NO_REGISTRY = Object.freeze({});

/** Komut ve yükleme hatası. path: nokta yolu (`nodes.n_ab12.params.x`, komut alanı için `value`). */
export class GraphError extends Error {
  constructor(code, message, path = '') {
    super(message);
    this.name = 'GraphError';
    this.code = code;
    this.path = path;
  }
  toJSON() {
    return { code: this.code, message: this.message, path: this.path };
  }
}

/** Boş proje. `now` testte sabitlenir. */
export function createEmptyState({ config, now = () => new Date(), name = config.project.defaultName, tur }) {
  return {
    version: config.project.version,
    meta: { name, created: now().toISOString(), ...(tur !== undefined ? { tur } : {}) },
    nodes: {},
    order: [],
    connections: {},
    assets: {},
    surfaces: [],
  };
}

/** Nesneyi derin dondurur (immer `freeze`). */
export const freezeDeep = (obj) => freeze(obj, true);

const modelCache = new WeakMap(); // config → WeakMap(registry kaynağı → model)

/**
 * Kayıt + config için paylaşılan bağlam (önbellekli): store, dosya okuma/yazma ve otomatik kayıt aynı şemaları kullanır.
 * @returns {{ config, registry, base, connection, ids, fileSchema }}
 */
export function getModel(registrySource, config) {
  const key = registrySource ?? NO_REGISTRY; // kaynak yoksa boş kayıt (tüm türler "eksik")
  let byRegistry = modelCache.get(config);
  if (!byRegistry) modelCache.set(config, (byRegistry = new WeakMap()));
  let model = byRegistry.get(key);
  if (!model) {
    const connection = config.connection; // bağlantı eğrileri ve smooth aralığı: src/config.js
    model = {
      config,
      registry: createRegistry(registrySource ?? null, { config }),
      connection,
      ids: config.ids, // kimlik önekleri ve uzunluğu: src/config.js
      base: createBaseSchemas(config, connection),
    };
    model.fileSchema = createFileSchema(model);
    byRegistry.set(key, model);
  }
  return model;
}

/** Kanonik düğüm: sabit anahtar sırası; kayıtlı türde parametreler belirtim sırasıyla, eksik operatörde olduğu gibi. */
function canonicalNode(node, model) {
  const entry = model.registry.entry(node.type);
  const params = entry
    ? Object.fromEntries(entry.keys.filter((k) => Object.hasOwn(node.params, k)).map((k) => [k, node.params[k]]))
    : Object.fromEntries(Object.entries(node.params));
  // `targets` yalnız tanımlıysa yazılır (ADR-0042 §1; alanı olmayan eski dosya bayt bayt aynı, sürüm artmaz).
  return { id: node.id, type: node.type, kind: node.kind, name: node.name, enabled: node.enabled, params, ...(node.targets !== undefined ? { targets: [...node.targets] } : {}),
    // `surface` yalnız tanımlıysa yazılır (ADR-0046 §2; yüzeysiz düğüm bayt bayt aynı)
    ...(node.surface !== undefined ? { surface: node.surface } : {}) };
}

const canonicalSurface = (s) => ({
  id: s.id,
  name: s.name,
  enabled: s.enabled,
  opacity: s.opacity,
  corners: [...s.corners],
  mask: s.mask === null || s.mask === undefined ? null : [...s.mask],
  aspect: s.aspect,
  quality: s.quality,
});

function canonicalConnection(c) {
  if (c.kind === 'palette') {
    // Palet bağı: eşleme yok (ADR-0037 §3)
    return { id: c.id, kind: c.kind, from: { node: c.from.node, output: c.from.output }, to: { node: c.to.node, param: c.to.param } };
  }
  return {
    id: c.id,
    kind: c.kind,
    from: { node: c.from.node, output: c.from.output },
    to: { node: c.to.node, param: c.to.param },
    map: {
      range: [c.map.range[0], c.map.range[1]],
      smooth: c.map.smooth,
      curve: c.map.curve,
      invert: c.map.invert,
      // `gain` yalnız tanımlıysa yazılır (ADR-0040 §3; eski dosya bayt bayt aynı, sürüm artmaz).
      ...(c.map.gain !== undefined ? { gain: c.map.gain } : {}),
      // `colors` yalnız renk bağlarında var; yoksa anahtar yazılmaz (eski dosya bayt bayt aynı).
      ...(c.map.colors ? { colors: [c.map.colors[0], c.map.colors[1]] } : {}),
    },
  };
}

/**
 * Başvurulan varlık kimlikleri (ADR-0020 §8): bilinen operatörlerin `asset` parametre değerleri ve eksik operatörlü
 * düğümlerin metin değerlerinden tabloda bulunanlar (eksik operatör düğümü değişmeden yazılır; künyesi kaybolmaz).
 * @param {Iterable<object>} nodes
 * @param {object} assets  tablo sözlüğü (kimlik → künye)
 * @returns {Set<string>}
 */
export function referencedAssetIds(nodes, assets, model) {
  const out = new Set();
  if (!assets) return out;
  for (const node of nodes) {
    const entry = model.registry.entry(node.type);
    const keys = entry ? Object.keys(entry.assetParams) : Object.keys(node.params);
    for (const k of keys) {
      const value = own(node.params, k);
      if (typeof value === 'string' && value !== '' && own(assets, value)) out.add(value);
    }
  }
  return out;
}

const canonicalAsset = (id, a) => ({ id, kind: a.kind, name: a.name, mime: a.mime, bytes: a.bytes });

/**
 * Çalışma durumu → dosya nesnesi (kanonik anahtar sırası; düğümler `order` sırasıyla, bağlantılar ve varlıklar
 * kimliğe göre sıralı: sil → geri al gibi ekleme sırasını değiştiren işlemler aynı baytları verir). `assets` her zaman
 * yazılır (boşsa []), yalnız başvurulan girdiler.
 */
export function toFileObject(state, model) {
  const nodes = state.order.map((id) => state.nodes[id]);
  const table = state.assets ?? {};
  return {
    format: model.config.project.format,
    version: state.version,
    meta: { name: state.meta.name, created: state.meta.created, ...(state.meta.tur !== undefined ? { tur: state.meta.tur } : {}) },
    nodes: nodes.map((node) => canonicalNode(node, model)),
    connections: Object.keys(state.connections)
      .sort(compareIds)
      .map((id) => canonicalConnection(state.connections[id])),
    assets: [...referencedAssetIds(nodes, table, model)].sort(compareIds).map((id) => canonicalAsset(id, table[id])),
    surfaces: (state.surfaces ?? []).map(canonicalSurface),
  };
}

/** Kimlik sırası: UTF-16 kod birimi (yerel ayardan bağımsız, her platformda aynı). */
const compareIds = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Doğrulanmış dosya nesnesi → çalışma durumu (sözlükler `Object.fromEntries`: `constructor` vb. kendi anahtarı olur). */
export function fromFileObject(file) {
  return {
    version: file.version,
    meta: { name: file.meta.name, created: file.meta.created, ...(file.meta.tur !== undefined ? { tur: file.meta.tur } : {}) },
    nodes: Object.fromEntries(file.nodes.map((n) => [n.id, n])),
    order: file.nodes.map((n) => n.id),
    connections: Object.fromEntries(file.connections.map((c) => [c.id, c])),
    assets: Object.fromEntries((file.assets ?? []).map((a) => [a.id, { kind: a.kind, name: a.name, mime: a.mime, bytes: a.bytes }])),
    surfaces: (file.surfaces ?? []).map((s) => ({ ...s })),
  };
}

const STATE_KEYS = ['version', 'meta', 'nodes', 'order', 'connections', 'assets', 'surfaces'];

/**
 * Çalışma durumunu dosya şemasıyla doğrular (store.load). Önce sözlük/sıra tutarlılığı, sonra aynı dosya şeması;
 * hata yolları dizin yerine kimlikle (`nodes.<id>.params.x`).
 * @returns {{ ok: true } | { ok: false, errors: { code, message, path }[] }}
 */
export function validateState(state, model) {
  const fail = (code, message, path) => ({ ok: false, errors: [{ code, message, path }] });
  if (!isPlainObject(state)) return fail('invalid', 'durum nesne olmalı', '');
  for (const k of Object.keys(state)) if (!STATE_KEYS.includes(k)) return fail('invalid', `bilinmeyen alan: "${k}"`, k);
  for (const k of STATE_KEYS) if (!Object.hasOwn(state, k)) return fail('invalid', `eksik alan: "${k}"`, k);
  const { nodes, order, connections, assets, surfaces } = state;
  if (!isPlainObject(nodes)) return fail('invalid', 'nodes nesne olmalı', 'nodes');
  if (!isPlainObject(connections)) return fail('invalid', 'connections nesne olmalı', 'connections');
  if (!isPlainObject(assets)) return fail('invalid', 'assets nesne olmalı', 'assets');
  if (!Array.isArray(order)) return fail('invalid', 'order dizi olmalı', 'order');
  if (!Array.isArray(surfaces)) return fail('invalid', 'surfaces dizi olmalı', 'surfaces');
  const tooMany = graphSizeError(order.length, Object.keys(connections).length, model.config.project);
  if (tooMany) return fail(tooMany.code, tooMany.message, tooMany.path);
  const seen = new Set();
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (!own(nodes, id)) return fail('invalid', `order'da var olmayan düğüm: ${id}`, `order.${i}`);
    if (seen.has(id)) return fail('invalid', `order'da yinelenen düğüm: ${id}`, `order.${i}`);
    seen.add(id);
  }
  for (const id of Object.keys(nodes)) {
    if (!seen.has(id)) return fail('invalid', `düğüm order'da yok: ${id}`, `nodes.${id}`);
    if (!isPlainObject(nodes[id]) || nodes[id].id !== id) return fail('invalid', `düğüm kimliği anahtarla aynı olmalı: ${id}`, `nodes.${id}.id`);
  }
  for (const id of Object.keys(connections)) {
    if (!isPlainObject(connections[id]) || connections[id].id !== id) {
      return fail('invalid', `bağlantı kimliği anahtarla aynı olmalı: ${id}`, `connections.${id}.id`);
    }
  }
  const assetIds = Object.keys(assets);
  for (const id of assetIds) {
    // Durumdaki künyede kimlik alanı yok (anahtar kimliktir); dosya şemasıyla doğrulamak için eklenir
    if (!isPlainObject(assets[id]) || Object.hasOwn(assets[id], 'id')) return fail('invalid', `varlık künyesi { kind, name, mime, bytes } olmalı: ${id}`, `assets.${id}`);
  }
  const file = {
    format: model.config.project.format,
    version: state.version,
    meta: state.meta,
    nodes: order.map((id) => nodes[id]),
    connections: Object.keys(connections).map((id) => connections[id]),
    assets: assetIds.map((id) => ({ id, ...assets[id] })),
    surfaces,
  };
  const r = runSchema(model.fileSchema, file);
  if (r.ok) return { ok: true };
  const connIds = Object.keys(connections);
  const errors = r.errors.map((e) => {
    const parts = e.path.split('.');
    if (parts[0] === 'nodes' && parts.length > 1) parts[1] = order[Number(parts[1])];
    else if (parts[0] === 'connections' && parts.length > 1) parts[1] = connIds[Number(parts[1])];
    else if (parts[0] === 'assets' && parts.length > 1) parts[1] = assetIds[Number(parts[1])];
    else if (parts[0] === 'surfaces' && parts.length > 1) parts[1] = surfaces[Number(parts[1])]?.id ?? parts[1];
    else if (parts[0] === 'format') return { ...e, path: '' };
    return { ...e, path: parts.join('.') };
  });
  return { ok: false, errors };
}
