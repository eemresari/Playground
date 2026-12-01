// model.js: çalışma durumu (ADR-0017 §1), dosya nesnesine kanonik dönüşüm ve paylaşılan bağlam (kayıt + şemalar).
// Saf: three/DOM/platform yok.
//
// state = { version, meta: { name, created }, nodes: { [id]: Node }, order: [id...], connections: { [id]: Connection } }
// Node = { id, type, kind, name, enabled, params }
// Connection = { id, kind: 'signal', from: { node, output }, to: { node, param }, map: { range, smooth, curve, invert } }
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
export function createEmptyState({ config, now = () => new Date(), name = config.project.defaultName }) {
  return {
    version: config.project.version,
    meta: { name, created: now().toISOString() },
    nodes: {},
    order: [],
    connections: {},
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
  return { id: node.id, type: node.type, kind: node.kind, name: node.name, enabled: node.enabled, params };
}

function canonicalConnection(c) {
  return {
    id: c.id,
    kind: c.kind,
    from: { node: c.from.node, output: c.from.output },
    to: { node: c.to.node, param: c.to.param },
    map: { range: [c.map.range[0], c.map.range[1]], smooth: c.map.smooth, curve: c.map.curve, invert: c.map.invert },
  };
}

/**
 * Çalışma durumu → dosya nesnesi (kanonik anahtar sırası; düğümler `order` sırasıyla, bağlantılar kimliğe göre
 * sıralı: sil → geri al gibi ekleme sırasını değiştiren işlemler aynı baytları verir).
 */
export function toFileObject(state, model) {
  return {
    format: model.config.project.format,
    version: state.version,
    meta: { name: state.meta.name, created: state.meta.created },
    nodes: state.order.map((id) => canonicalNode(state.nodes[id], model)),
    connections: Object.keys(state.connections)
      .sort(compareIds)
      .map((id) => canonicalConnection(state.connections[id])),
  };
}

/** Kimlik sırası: UTF-16 kod birimi (yerel ayardan bağımsız, her platformda aynı). */
const compareIds = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Doğrulanmış dosya nesnesi → çalışma durumu (sözlükler `Object.fromEntries`: `constructor` vb. kendi anahtarı olur). */
export function fromFileObject(file) {
  return {
    version: file.version,
    meta: { name: file.meta.name, created: file.meta.created },
    nodes: Object.fromEntries(file.nodes.map((n) => [n.id, n])),
    order: file.nodes.map((n) => n.id),
    connections: Object.fromEntries(file.connections.map((c) => [c.id, c])),
  };
}

const STATE_KEYS = ['version', 'meta', 'nodes', 'order', 'connections'];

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
  const { nodes, order, connections } = state;
  if (!isPlainObject(nodes)) return fail('invalid', 'nodes nesne olmalı', 'nodes');
  if (!isPlainObject(connections)) return fail('invalid', 'connections nesne olmalı', 'connections');
  if (!Array.isArray(order)) return fail('invalid', 'order dizi olmalı', 'order');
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
  const file = {
    format: model.config.project.format,
    version: state.version,
    meta: state.meta,
    nodes: order.map((id) => nodes[id]),
    connections: Object.keys(connections).map((id) => connections[id]),
  };
  const r = runSchema(model.fileSchema, file);
  if (r.ok) return { ok: true };
  const connIds = Object.keys(connections);
  const errors = r.errors.map((e) => {
    const parts = e.path.split('.');
    if (parts[0] === 'nodes' && parts.length > 1) parts[1] = order[Number(parts[1])];
    else if (parts[0] === 'connections' && parts.length > 1) parts[1] = connIds[Number(parts[1])];
    else if (parts[0] === 'format') return { ...e, path: '' };
    return { ...e, path: parts.join('.') };
  });
  return { ok: false, errors };
}
