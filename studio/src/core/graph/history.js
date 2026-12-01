// history.js: geri al / yinele geçmişi (ADR-0017 §3) ve yama uygulayıcı. Saf: three/DOM/platform yok.
//
// Girdi { patches, inverse } (immer yamaları, düz JSON). Aynı coalesceKey ile art arda gelen işlemler tek girdide
// birleşir; geri al/yinele zinciri keser; yeni işlem yinele yığınını temizler; sınır config `history.limit`.
import { produce } from 'immer';

/**
 * @param {{ limit: number }} opts
 */
export function createHistory({ limit }) {
  let undoStack = [];
  let redoStack = [];
  let lastKey = null;

  return {
    get canUndo() {
      return undoStack.length > 0;
    },
    get canRedo() {
      return redoStack.length > 0;
    },
    get undoSize() {
      return undoStack.length;
    },
    get redoSize() {
      return redoStack.length;
    },
    get limit() {
      return limit;
    },

    /** Yeni işlem girdisi. Aynı (null olmayan) anahtar art arda gelirse son girdiyle birleşir. */
    record(entry, coalesceKey) {
      const key = coalesceKey ?? null;
      redoStack = [];
      const top = undoStack[undoStack.length - 1];
      if (key !== null && key === lastKey && top) {
        top.patches = top.patches.concat(entry.patches);
        top.inverse = entry.inverse.concat(top.inverse); // ters yönde: önce yeni değişiklik geri alınır
      } else {
        undoStack.push({ patches: entry.patches, inverse: entry.inverse });
        if (undoStack.length > limit) undoStack.shift();
      }
      lastKey = key;
    },
    peekUndo: () => undoStack[undoStack.length - 1] ?? null,
    peekRedo: () => redoStack[redoStack.length - 1] ?? null,
    /** peek'lenen girdinin uygulandığını onaylar (uygulama başarısızsa çağrılmaz, yığınlar bozulmaz). */
    commitUndo() {
      redoStack.push(undoStack.pop());
      lastKey = null;
    },
    commitRedo() {
      undoStack.push(redoStack.pop());
      lastKey = null;
    },
    clear() {
      undoStack = [];
      redoStack = [];
      lastKey = null;
    },
  };
}

/**
 * Yamaları uygular (immer `produce` içinde; sonuç donmuş, yapısal paylaşımlı).
 * immer'in `applyPatches`'i yoldaki `constructor` segmentini reddeder (prototip kirliliği koruması); bu graph'ta
 * `constructor` geçerli bir kimliktir (ADR-0017 kural 2), bu yüzden kendi uygulayıcımız: her ara segment
 * `Object.hasOwn` ile aranır, `__proto__` hiç kabul edilmez.
 * @param {object} state  donmuş durum
 * @param {{ op: 'add'|'replace'|'remove', path: (string|number)[], value?: any }[]} patches
 */
export function applyPatchList(state, patches) {
  return produce(state, (draft) => {
    for (const { op, path, value } of patches) {
      if (path.length === 0) {
        if (op !== 'replace') throw new Error(`kök yamada geçersiz işlem: ${op}`);
        return value;
      }
      let base = draft;
      for (let i = 0; i < path.length - 1; i++) {
        const seg = path[i];
        if (seg === '__proto__' || base === null || typeof base !== 'object' || !Object.hasOwn(base, seg)) {
          throw new Error(`yama yolu bulunamadı: ${path.join('/')}`);
        }
        base = base[seg];
      }
      const key = path[path.length - 1];
      if (key === '__proto__') throw new Error('yama yolunda __proto__');
      if (Array.isArray(base)) {
        const i = key === '-' ? base.length : Number(key);
        if (op === 'add') base.splice(i, 0, value);
        else if (op === 'remove') base.splice(i, 1);
        else base[i] = value;
      } else if (op === 'remove') {
        delete base[key];
      } else {
        base[key] = value;
      }
    }
  });
}
