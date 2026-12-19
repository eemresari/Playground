// selection.js: seçili düğüm (F6 T2). Arayüz durumudur: graph'ta değil, proje dosyasına ve geri al geçmişine girmez.
// Paneller arası sözleşme (docs/phases/F6-plan.md §1): `{ get(): string|null, set(id|null), subscribe(fn) }`.
// Store olayından sonra seçili düğüm artık yoksa (silme, eklemeyi geri alma, proje yükleme) seçim `null` olur.
// Yüzey seçimi (F20b1 Y14, ADR-0046): düğüm seçiminden ayrı alan, ikisi birbirini dışlar. `getSurface()` / `setSurface(id|null)`; `get()` yüzey
// seçiliyken null döner. Aboneler her iki değişimde çağrılır (argüman düğüm kimliği; yüzey seçildiyse null, `getSurface()` ile okunur).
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

/** Yüzey seçiminin yeni durumda geçerli hâli: yüzey hâlâ varsa aynı kimlik, yoksa null. */
export function reconcileSurface(selected, state) {
  if (selected == null) return null;
  return (state?.surfaces ?? []).some((s) => s.id === selected) ? selected : null;
}

/**
 * @param {{ store: { state: { nodes: Record<string, unknown> }, subscribe(fn: Function): () => void } }} o
 * @returns {{ get(): string|null, set(id: string|null): boolean, getSurface(): string|null, setSurface(id: string|null): boolean,
 *   subscribe(fn: (id: string|null) => void): () => void, dispose(): void }}
 */
export function createSelection({ store }) {
  let current = null;
  let currentSurface = null;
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

  // Düğüm ve yüzey seçimi birlikte güncellenir (karşılıklı dışlama); tek bildirim.
  function apply(next, nextSurface) {
    if (next === current && nextSurface === currentSurface) return false;
    current = next;
    currentSurface = nextSurface;
    notify();
    return true;
  }

  const unsubscribe = store.subscribe(({ state }) => apply(reconcileSelection(current, state), reconcileSurface(currentSurface, state)));

  return {
    /** Seçili düğüm kimliği ya da null. */
    get: () => current,
    /**
     * Seçimi değiştirir. Store'da olmayan kimlik null sayılır. Değiştiyse aboneler çağrılır.
     * @returns {boolean} seçim değişti mi
     */
    set(id) {
      return apply(reconcileSelection(id ?? null, store.state), null); // set(null) yüzey seçimini de kapatır (Esc)
    },
    /** Seçili yüzey kimliği ya da null (düğüm seçiliyken null). */
    getSurface: () => currentSurface,
    /** Yüzeyi seçer (düğüm seçimi kalkar); olmayan kimlik null sayılır. @returns {boolean} seçim değişti mi */
    setSurface(id) {
      const next = reconcileSurface(id ?? null, store.state);
      return next === null ? apply(current, null) : apply(null, next);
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
