// selection.js: seçili düğüm (F6 T2). Arayüz durumudur: graph'ta değil, proje dosyasına ve geri al geçmişine girmez.
// Paneller arası sözleşme (docs/phases/F6-plan.md §1): `{ get(): string|null, set(id|null), subscribe(fn) }`.
// Store olayından sonra seçili düğüm artık yoksa (silme, eklemeyi geri alma, proje yükleme) seçim `null` olur.
// DOM'suz; store sahte nesneyle verilerek Vitest ile sınanır.

/**
 * Seçimin yeni durumda geçerli hâli: düğüm hâlâ varsa aynı kimlik, yoksa null.
 * @param {string|null} selected
 * @param {{ nodes: Record<string, unknown> }} state
 * @returns {string|null}
 */
export function reconcileSelection(selected, state) {
  if (selected == null) return null;
  return state?.nodes && Object.hasOwn(state.nodes, selected) ? selected : null;
}

/**
 * @param {{ store: { state: { nodes: Record<string, unknown> }, subscribe(fn: Function): () => void } }} o
 * @returns {{ get(): string|null, set(id: string|null): boolean, subscribe(fn: (id: string|null) => void): () => void,
 *   dispose(): void }}
 */
export function createSelection({ store }) {
  let current = null;
  const subs = new Set();

  function notify() {
    for (const fn of [...subs]) {
      try {
        fn(current);
      } catch (err) {
        console.error('[studio] seçim aboneliği hata verdi:', err);
      }
    }
  }

  function apply(next) {
    if (next === current) return false;
    current = next;
    notify();
    return true;
  }

  const unsubscribe = store.subscribe(({ state }) => apply(reconcileSelection(current, state)));

  return {
    /** Seçili düğüm kimliği ya da null. */
    get: () => current,
    /**
     * Seçimi değiştirir. Store'da olmayan kimlik null sayılır. Değiştiyse aboneler çağrılır.
     * @returns {boolean} seçim değişti mi
     */
    set(id) {
      return apply(reconcileSelection(id ?? null, store.state));
    },
    /** @returns {() => void} aboneliği kaldırır */
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    dispose() {
      unsubscribe();
      subs.clear();
    },
  };
}
