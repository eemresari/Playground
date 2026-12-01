// import.js: varlık içe aktarma akışı (ADR-0020 §2 ve §7, F6b T13a). Dosya → platform.assets.import → graph komutları:
//   Inspector satırı  : asset.register + node.setParam       (aynı coalesceKey → tek geri al adımı)
//   Bırakma alanı     : (asset.register + node.add) × N      (aynı coalesceKey → tüm dosyalar tek adım, sonuncusu seçilir)
// Önce içe aktarma (async, ilerleme), sonra komutlar tek eşzamanlı salvoda: araya başka yazım girip zinciri bölemez.
// Reddedilen dosya durumu değiştirmez; platform iletisiyle (Türkçe, türe özgü) `notify('warn')` verilir.
// DOM'a dokunmaz; `File` arayüzünü (name, size, slice().arrayBuffer()) kullanır, Vitest'te sahte dosya yeter.
//
// createImportController({ store, platform, selection, config }) → {
//   importInto({ nodeId, key, file }) → Promise<{ ok: true, id, kind } | { ok: false, message }>
//   importDrop(files, { onAdded? })   → Promise<{ added: string[], ids: string[], rejected: { name, message }[], skipped: number }>
//   pending(nodeId, key) → { name, bytes, progress } | null      (progress 0..1)
//   readonly busy: boolean (bırakma içe aktarması sürüyor) · readonly revision: number (her pending değişiminde artar)
//   subscribe(fn) → unsubscribe · dispose()
// }
import { assetCoalesceKey, assetParamKey, classifyDrop, kindFromBytes, limitDropFiles, messageFor, operatorForKind } from './assets-model.js';

let sessionSeq = 0; // modül genelinde artar: yeniden kurulumda anahtarlar çakışmaz

/**
 * @param {object} o
 * @param {object} o.store ADR-0017 store (state, dispatch, registry)
 * @param {{ assets?: object, notify?: (level: string, message: string) => void }} o.platform
 * @param {{ set(id: string|null): void }} [o.selection]
 * @param {object} o.config platform config
 */
export function createImportController({ store, platform, selection = null, config }) {
  const pending = new Map(); // anahtar → { name, bytes, progress, drop }
  const subs = new Set();
  let revision = 0;
  let disposed = false;

  const notify = (level, msg) => platform?.notify?.(level, msg);
  const bump = () => {
    revision += 1;
    for (const fn of [...subs]) fn();
  };
  const slotKey = (nodeId, key) => `${nodeId}:${key}`;

  const failMessage = (err) => (typeof err?.message === 'string' && err.message ? err.message : messageFor(config, 'io', {}, 'Dosya içe aktarılamadı'));

  /** Dosyanın ilk baytlarından tür (uzantıya bakılmaz; ADR-0020 §1). */
  async function sniffKind(file) {
    const head = await file.slice(0, config.assets.sniffBytes).arrayBuffer();
    return kindFromBytes(new Uint8Array(head), config);
  }

  /** platform.assets.import + ilerleme kaydı. Hata fırlatır. */
  async function runImport(file, accept, slot) {
    const api = platform?.assets;
    if (!api || typeof api.import !== 'function') throw new Error('Bu platformda varlık içe aktarma yok');
    pending.set(slot, { name: file.name, bytes: file.size, progress: 0 });
    bump();
    try {
      return await api.import(file, {
        accept,
        onProgress: (p) => {
          const cur = pending.get(slot);
          if (!cur || disposed) return;
          cur.progress = p;
          bump();
        },
      });
    } finally {
      pending.delete(slot);
      if (!disposed) bump();
    }
  }

  const registerCommand = (meta) => ({ type: 'asset.register', id: meta.id, kind: meta.kind, name: meta.name, mime: meta.mime, bytes: meta.bytes });

  function dispatchOrNotify(cmd, coalesceKey, what) {
    const r = store.dispatch(cmd, { coalesceKey });
    if (!r?.ok) notify('warn', `${what}: ${r?.error?.message ?? 'bilinmeyen hata'}`);
    return r;
  }

  async function importInto({ nodeId, key, file }) {
    if (disposed) return { ok: false, message: 'Panel kapandı' };
    const node = store.state.nodes[nodeId];
    const spec = node ? store.registry.entry(node.type)?.specs?.[key] : null;
    if (!node || spec?.type !== 'asset') return { ok: false, message: 'Bu parametre dosya kabul etmiyor' };
    let meta;
    try {
      meta = await runImport(file, spec.accept, slotKey(nodeId, key));
    } catch (err) {
      const message = failMessage(err);
      notify('warn', `${file?.name ?? 'Dosya'}: ${message}`);
      return { ok: false, message };
    }
    if (disposed || !store.state.nodes[nodeId]) return { ok: false, message: 'Nesne artık yok' }; // içe aktarılan dosya depoda kalır
    sessionSeq += 1;
    const ck = assetCoalesceKey(nodeId, sessionSeq);
    const reg = dispatchOrNotify(registerCommand(meta), ck, 'Varlık kaydedilemedi');
    if (!reg.ok) return { ok: false, message: reg.error?.message ?? '' };
    const set = dispatchOrNotify({ type: 'node.setParam', id: nodeId, key, value: meta.id }, ck, 'Dosya atanamadı');
    if (!set.ok) return { ok: false, message: set.error?.message ?? '' };
    return { ok: true, id: meta.id, kind: meta.kind };
  }

  async function importDrop(files, { onAdded = null } = {}) {
    const empty = { added: [], ids: [], rejected: [], skipped: 0 };
    if (disposed) return empty;
    const { accepted, skipped, message: limitMsg } = limitDropFiles(files, config.ui.assets.maxDropFiles);
    if (limitMsg) notify('warn', limitMsg);
    const rejected = [];
    const results = []; // { meta, operator, key }
    const reject = (file, message) => {
      rejected.push({ name: file.name, message });
      notify('warn', `${file.name}: ${message}`);
    };
    sessionSeq += 1;
    const session = sessionSeq;
    let n = 0;
    for (const file of accepted) {
      let kind;
      try {
        kind = await sniffKind(file);
      } catch (err) {
        reject(file, failMessage(err));
        continue;
      }
      const verdict = classifyDrop(file.name, kind, config);
      if (!verdict.ok) {
        reject(file, verdict.message);
        continue;
      }
      const operator = operatorForKind(verdict.kind);
      const key = operator ? assetParamKey(store.registry.entry(operator)?.specs, verdict.kind) : null;
      if (!key) {
        reject(file, `Bu tür için nesne yok: ${verdict.kind}`);
        continue;
      }
      try {
        const meta = await runImport(file, verdict.kind, `drop:${session}:${n++}`);
        results.push({ meta, operator, key });
      } catch (err) {
        reject(file, failMessage(err));
      }
    }
    if (disposed) return { ...empty, rejected, skipped };
    const ck = assetCoalesceKey('drop', session);
    const ids = [];
    const added = [];
    for (const { meta, operator, key } of results) {
      if (!dispatchOrNotify(registerCommand(meta), ck, 'Varlık kaydedilemedi').ok) continue;
      const r = dispatchOrNotify({ type: 'node.add', operator, params: { [key]: meta.id } }, ck, 'Nesne eklenemedi');
      if (!r.ok) continue;
      ids.push(meta.id);
      added.push(r.id);
    }
    if (added.length) {
      const last = added[added.length - 1];
      selection?.set?.(last);
      onAdded?.(last, 'object');
    }
    return { added, ids, rejected, skipped };
  }

  return {
    importInto,
    importDrop,
    pending(nodeId, key) {
      const p = pending.get(slotKey(nodeId, key));
      return p ? { name: p.name, bytes: p.bytes, progress: p.progress } : null;
    },
    get busy() {
      for (const k of pending.keys()) if (k.startsWith('drop:')) return true;
      return false;
    },
    get revision() {
      return revision;
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    dispose() {
      disposed = true;
      subs.clear();
      pending.clear();
    },
  };
}
