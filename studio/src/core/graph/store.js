// store.js: graph deposu (ADR-0017 §3). Saf: three/DOM/platform yok.
//
//   const store = createStore({ registry, config })
//   store.state                               donmuş anlık görüntü
//   store.dispatch(cmd, { coalesceKey? })     → { ok: true, id? } | { ok: false, error: { code, message, path } }
//   store.undo() / store.redo()               → boolean; store.canUndo / store.canRedo
//   store.load(state)                         → { ok: true } | { ok: false, error }; geçmişi sıfırlar
//     (durumda `assets` tablosu zorunlu; kural 9 ve tablo şeması dosya yüklemesiyle aynı: model.validateState)
//   store.subscribe(fn) → unsubscribe;  fn({ state, prev, patches, origin, command })
//     origin: 'dispatch' | 'undo' | 'redo' | 'load'; load'da patches null; undo/redo'da command null
//
// autoFreeze: dışarıdan alınan her nesne (load girdisi, komut) structuredClone ile kopyalanır; çağıranın nesnesi
// dondurulmaz. Durum nesneleri donmuştur.
import { produceWithPatches, enablePatches } from 'immer';
import { config as defaultConfig } from '../../config.js';
import { getModel, createEmptyState, freezeDeep, validateState, GraphError } from './model.js';
import { prepareCommand } from './commands.js';
import { createHistory, applyPatchList } from './history.js';
import { createIdFactory } from './ids.js';

enablePatches(); // bir kez; Map/Set eklentileri kullanılmaz (düz nesne)

const failure = (code, message, path = '') => ({ ok: false, error: { code, message, path } });

/**
 * @param {{ registry?: any, config?: object, random?: () => number, now?: () => Date }} [opts]
 *   registry: operators/registry.js `operators` (Map) ya da createRegistry sonucu; testte sahte manifestler.
 *   random: kimlik üretimi için [0, 1) (testte tohumlu). now: yeni proje tarihi (testte sabit).
 */
export function createStore({ registry, config = defaultConfig, random, now } = {}) {
  const model = getModel(registry, config);
  const ids = createIdFactory({ random, length: model.ids.length, maxAttempts: model.ids.maxAttempts });
  const history = createHistory({ limit: config.history.limit });
  let state = freezeDeep(createEmptyState({ config, now }));
  let listeners = [];

  function emit(event) {
    for (const fn of listeners) {
      try {
        fn(event);
      } catch (err) {
        console.warn('[graph] dinleyici hatası', err);
      }
    }
  }

  function dispatch(command, { coalesceKey } = {}) {
    let cmd;
    try {
      cmd = structuredClone(command);
    } catch {
      return failure('invalid-command', 'komut düz JSON olmalı (kopyalanamadı)');
    }
    let plan;
    try {
      plan = prepareCommand(state, cmd, model, ids);
    } catch (err) {
      if (err instanceof GraphError) return { ok: false, error: err.toJSON() };
      console.warn('[graph] komut hazırlanamadı', err);
      return failure('internal', `iç hata: ${err?.message ?? err}`);
    }
    let next;
    let patches;
    let inverse;
    try {
      [next, patches, inverse] = produceWithPatches(state, plan.recipe);
    } catch (err) {
      console.warn('[graph] komut uygulanamadı', err);
      return failure('internal', `iç hata: ${err?.message ?? err}`);
    }
    const result = { ok: true, ...(plan.id !== undefined ? { id: plan.id } : {}), ...(plan.result ?? {}) }; // plan.result: komuta özel ek alanlar (nodes.paste)
    if (patches.length === 0) return result; // boş işlem: geçmişe girmez, bildirim yok
    const prev = state;
    state = next;
    freezeDeep(patches); // dinleyiciler yamayı değiştiremez
    freezeDeep(inverse);
    history.record({ patches, inverse }, coalesceKey);
    emit({ state, prev, patches, origin: 'dispatch', command: freezeDeep(cmd) });
    return result;
  }

  function step(peek, commit, pick, origin) {
    const entry = peek();
    if (!entry) return false;
    const patches = pick(entry);
    const prev = state;
    state = applyPatchList(state, patches);
    commit();
    emit({ state, prev, patches, origin, command: null });
    return true;
  }

  function load(input) {
    let copy;
    try {
      copy = structuredClone(input);
    } catch {
      return failure('invalid', 'durum düz JSON olmalı (kopyalanamadı)');
    }
    const r = validateState(copy, model);
    if (!r.ok) return { ok: false, error: r.errors[0], errors: r.errors };
    const prev = state;
    state = freezeDeep(copy);
    history.clear();
    emit({ state, prev, patches: null, origin: 'load', command: null });
    return { ok: true };
  }

  return {
    get state() {
      return state;
    },
    get canUndo() {
      return history.canUndo;
    },
    get canRedo() {
      return history.canRedo;
    },
    /** Geçmiş boyu (test ve arayüz için): { undo, redo, limit }. */
    get history() {
      return { undo: history.undoSize, redo: history.redoSize, limit: history.limit };
    },
    /** Graph kaydı (createRegistry): get/has/specs/entry/list. Köprü ve Inspector parametre belirtimini buradan okur. */
    registry: model.registry,
    config,
    dispatch,
    undo: () => step(history.peekUndo, history.commitUndo, (e) => e.inverse, 'undo'),
    redo: () => step(history.peekRedo, history.commitRedo, (e) => e.patches, 'redo'),
    load,
    /** Boş proje durumu (yeni proje): store.load(store.emptyState()). */
    emptyState: (opts) => createEmptyState({ config, now, ...opts }),
    subscribe(fn) {
      listeners = [...listeners, fn]; // bildirim sırasında ekleme/çıkarma o bildirimi etkilemez
      return () => {
        listeners = listeners.filter((x) => x !== fn);
      };
    },
  };
}
