// durum.js: graph durumu + geri al/yinele (Immer produceWithPatches). Saf mantık: DOM/GPU yok, Vitest ile test edilir.
//
// DENEME modelidir (F5 modeli değil). Durum biçimi:
//   { version, nodes: { [id]: düğüm }, connections: { [id]: bağlantı } }
// Çalışma durumu nesne sözlüğüdür (kimlikle O(1) erişim, yama yolu kimliktir); dosya biçimi dizidir (sema.js).
// Her işlem `(draft) => void` tarifidir. Tarif atarsa durum ve geçmiş değişmez (Immer taslağı atar).
import { produceWithPatches, applyPatches, enablePatches, original } from 'immer';
import { projeDurum as cfg } from './config.js';

enablePatches(); // produceWithPatches için bir kez (belge)

// ---- Durum kurma / dosya dönüşümü ----

export function emptyState() {
  return { version: cfg.schemaVersion, nodes: {}, connections: {} };
}

/** Parametre varsayılanlarıyla düğüm üretir. `params` verilenleri üzerine yazar; aralık/ad denetimi yapılır. */
export function makeNode(id, type, name = id, params = {}) {
  const spec = cfg.types[type];
  if (!spec) throw new RangeError(`bilinmeyen tür: ${type}`);
  const full = {};
  for (const [key, p] of Object.entries(spec.params)) full[key] = p.default;
  for (const [key, value] of Object.entries(params)) {
    assertParam(type, key, value);
    full[key] = value;
  }
  return { id, kind: spec.kind, type, name, params: full };
}

export function makeConnection(id, signal, node, param, opts = {}) {
  const c = cfg.connection;
  return {
    id, signal, node, param,
    range: opts.range ?? [...c.range.default],
    smooth: opts.smooth ?? c.smooth.default,
    curve: opts.curve ?? c.curves[0],
    invert: opts.invert ?? false,
  };
}

/** Dosya (diziler) → çalışma durumu (sözlükler). Doğrulama yapmaz: önce sema.js `validateProject`. */
export function fromFile(file) {
  return {
    version: file.version,
    nodes: Object.fromEntries(file.nodes.map((n) => [n.id, n])),
    connections: Object.fromEntries(file.connections.map((c) => [c.id, c])),
  };
}

/** Çalışma durumu → dosya (diziler, ekleme sırası). */
export function toFile(state) {
  return { version: state.version, nodes: Object.values(state.nodes), connections: Object.values(state.connections) };
}

// ---- İşlem tarifleri (draft üzerinde; hepsi tek geçmiş girdisi olur) ----

function assertParam(type, key, value) {
  const p = cfg.types[type]?.params[key];
  if (!p) throw new RangeError(`${type} türünde "${key}" parametresi yok`);
  if (typeof value !== 'number' || !Number.isFinite(value) || value < p.min || value > p.max) {
    throw new RangeError(`${type}.${key} aralık dışı: ${value} (${p.min}..${p.max})`);
  }
}

function need(map, id, what) {
  const item = map[id];
  if (!item) throw new RangeError(`${what} yok: ${id}`);
  return item;
}

export const ops = {
  addNode: (node) => (draft) => {
    if (draft.nodes[node.id]) throw new RangeError(`yinelenen düğüm kimliği: ${node.id}`);
    draft.nodes[node.id] = node;
  },
  /** Düğümü ve ona bağlı bağlantıları tek işlemde siler (tek geri al adımı). */
  removeNode: (id) => (draft) => {
    need(draft.nodes, id, 'düğüm');
    const base = original(draft).connections; // taslak proxy'siz tarama
    for (const cid of Object.keys(base)) {
      if (base[cid].signal === id || base[cid].node === id) delete draft.connections[cid];
    }
    delete draft.nodes[id];
  },
  renameNode: (id, name) => (draft) => {
    need(draft.nodes, id, 'düğüm').name = name;
  },
  setParam: (id, key, value) => (draft) => {
    const node = need(draft.nodes, id, 'düğüm');
    assertParam(node.type, key, value);
    node.params[key] = value;
  },
  connect: (conn) => (draft) => {
    if (draft.connections[conn.id]) throw new RangeError(`yinelenen bağlantı kimliği: ${conn.id}`);
    const from = need(draft.nodes, conn.signal, 'sinyal düğümü');
    const to = need(draft.nodes, conn.node, 'hedef düğüm');
    if (from.kind !== 'signal') throw new RangeError(`${conn.signal} sinyal değil`);
    if (conn.signal === conn.node) throw new RangeError('düğüm kendine bağlanamaz');
    if (!(conn.param in cfg.types[to.type].params)) throw new RangeError(`${to.type} türünde "${conn.param}" parametresi yok`);
    draft.connections[conn.id] = conn;
  },
  disconnect: (id) => (draft) => {
    need(draft.connections, id, 'bağlantı');
    delete draft.connections[id];
  },
  /** Bağlantının aralık/yumuşatma/eğri/ters alanlarından verilenleri değiştirir. */
  setConnection: (id, patch) => (draft) => {
    Object.assign(need(draft.connections, id, 'bağlantı'), patch);
  },
};

// ---- Geri al / yinele ----

/**
 * Geçmişli depo. `apply(tarif, { coalesceKey })`: aynı anahtarla art arda gelen işlemler (ör. kaydırıcı sürükleme)
 * tek geri al adımında birleşir. Boş işlem (yama yok) geçmişe girmez. Yeni işlem yinele yığınını temizler.
 * Girdiler `{ patches, inverse }` düz JSON'dur (`entries()`).
 */
export function createHistory(initial, { limit = cfg.history.limit } = {}) {
  let state = initial;
  const undoStack = [];
  let redoStack = [];
  let lastKey = null; // birleştirme için son işlemin anahtarı (geri al/yinele sonrası null)

  return {
    get state() { return state; },
    get canUndo() { return undoStack.length > 0; },
    get canRedo() { return redoStack.length > 0; },
    get size() { return undoStack.length; },
    entries: () => undoStack.map((e) => ({ patches: e.patches, inverse: e.inverse })),

    apply(recipe, { coalesceKey = null } = {}) {
      const [next, patches, inverse] = produceWithPatches(state, recipe);
      if (patches.length === 0) return false;
      state = next;
      redoStack = [];
      const top = undoStack[undoStack.length - 1];
      if (coalesceKey !== null && coalesceKey === lastKey && top) {
        top.patches = top.patches.concat(patches);
        top.inverse = inverse.concat(top.inverse); // ters yönde: önce yeni değişiklik geri alınır
      } else {
        undoStack.push({ patches, inverse });
        if (undoStack.length > limit) undoStack.shift();
      }
      lastKey = coalesceKey;
      return true;
    },
    undo() {
      const e = undoStack.pop();
      if (!e) return false;
      state = applyPatches(state, e.inverse);
      redoStack.push(e);
      lastKey = null;
      return true;
    },
    redo() {
      const e = redoStack.pop();
      if (!e) return false;
      state = applyPatches(state, e.patches);
      undoStack.push(e);
      lastKey = null;
      return true;
    },
  };
}

/** Yama listesini diske/ağa yazmak için: düz JSON. (`undefined` değer JSON'da kaybolur: durumda `null` kullan.) */
export const patchesToJson = (patches) => JSON.stringify(patches);
export const patchesFromJson = (text) => JSON.parse(text);
export { applyPatches };
