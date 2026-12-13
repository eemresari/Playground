// bind/actions.js: bağ düzenleme eylemleri (DOM yok, store alır; Vitest ile sınanır). ADR-0040.
//
// Menü/Inspector bu işlevleri çağırır: tek yerde komut + coalesceKey kuralı. Aynı oturum+alan anahtarı art arda
// yazımları tek geri al adımında toplar; kaynak değişimi (remove + add) aynı anahtarla tek adım olur.
import { candidateSources } from './model.js';

/** Birleştirme anahtarı: `bind:<oturum>:<alan>` (ör. alt ucu sürüklemek `bind:3:lo`). */
export const bindKey = (session, field) => `bind:${session}:${field}`;

/** Kaynak değişimi anahtarı: `bind:<oturum>:src:<n>` (her değişim ayrı geri al adımı). */
export const sourceKey = (session, n) => `bind:${session}:src:${n}`;

/**
 * Çipten yeni bağ: `connection.add`.
 * @param {{ dispatch: Function }} store
 * @param {string} nodeId hedef düğüm
 * @param {string} param hedef parametre
 * @param {{ node: string, output: string }} from kaynak
 * @param {object} [map] eşleme (verilmezse şema varsayılanı)
 * @param {string} [coalesceKey]
 * @returns {{ ok: true, id: string } | { ok: false, error: object }}
 */
export function bindFromChip(store, nodeId, param, from, map, coalesceKey) {
  const command = { type: 'connection.add', from: { node: from.node, output: from.output }, to: { node: nodeId, param } };
  if (map) command.map = map;
  return store.dispatch(command, coalesceKey ? { coalesceKey } : undefined);
}

/**
 * Eşleme yaması: `connection.setMap` (yalnız verilen alanlar değişir).
 * @param {{ dispatch: Function }} store
 * @param {string} connId
 * @param {object} patch kısmi eşleme (range, smooth, curve, invert, gain, colors)
 * @param {string} [coalesceKey]
 */
export function commitMap(store, connId, patch, coalesceKey) {
  return store.dispatch({ type: 'connection.setMap', id: connId, map: patch }, coalesceKey ? { coalesceKey } : undefined);
}

/**
 * Bağın kaynağını değiştirir: eski bağın eşlemesi (renk ve kazanç dahil), hedefi ve türü korunur. Aynı kaynak → noop.
 * `connection.remove` + `connection.add` aynı coalesceKey ile tek geri al adımıdır. Komuttan ÖNCE aday denetimi yapılır
 * (`candidateSources`, eski bağ yok sayılarak: menüdeki aday listesiyle aynı kural); geçmezse hiçbir komut gönderilmez.
 * Beklenmedik add reddinde remove geri alınır (yedek; redo yığınında artık kalabilir).
 * @param {{ state: object, dispatch: Function, undo: Function }} store
 * @param {string} connId
 * @param {{ node: string, output: string }} from yeni kaynak
 * @param {string} [coalesceKey]
 * @returns {{ ok: true, id: string, noop?: true } | { ok: false, error: object }}
 */
export function switchSource(store, connId, from, coalesceKey) {
  const old = store.state.connections[connId];
  if (!old) return { ok: false, error: { code: 'unknown-connection', message: `bilinmeyen bağlantı: ${connId}`, path: 'id' } };
  if (old.from.node === from.node && old.from.output === from.output) return { ok: true, id: connId, noop: true };
  if (!old.kind || old.kind === 'signal') {
    const groups = candidateSources(store.state, store.registry, old.to.node, old.to.param, undefined, connId);
    const ok = groups.some((g) => g.node === from.node && g.outputs.some((o) => o.key === from.output));
    if (!ok) return { ok: false, error: { code: 'invalid-source', message: 'bu kaynak bağlanamaz', path: 'from' } };
  }
  const opts = coalesceKey ? { coalesceKey } : undefined;
  const map = old.map ? structuredClone(old.map) : undefined;
  const removed = store.dispatch({ type: 'connection.remove', id: connId }, opts);
  if (!removed.ok) return removed;
  const command = { type: 'connection.add', from: { node: from.node, output: from.output }, to: { node: old.to.node, param: old.to.param } };
  if (old.kind && old.kind !== 'signal') command.kind = old.kind;
  if (map) command.map = map;
  const added = store.dispatch(command, opts);
  if (!added.ok) {
    store.undo();
    return added;
  }
  return { ok: true, id: added.id };
}
