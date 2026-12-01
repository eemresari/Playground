// testHooks.js: `window.studio.test` (ADR-0016 §3, F6 T5). Yalnız `?test=1` ve paketsiz derlemede kurulur.
// main.js bunu `if (__STUDIO_TEST_HOOKS__ && testQuery) await import('./testHooks.js')` ile yükler; `--mode paket`
// derlemesinde sabit `false` olduğundan bu dosya ve renderer'daki test dalı derlemeye girmez (K18, vite.config.js).
// Saf bağlama: gerçek nesneler parametreyle verilir (Vitest sahtelerle sınar); GPU/DOM burada yok.

/**
 * @param {object} deps
 * @param {{ dispatch: Function, state: object }} deps.store
 * @param {{ test: object | null, frames: number }} deps.renderer  createRenderer({ test: true }) sonucu
 * @param {{ get: Function, resolved: Function, outputs: Function, stats: Function, signalOrder: Function }} deps.bridge
 * @param {{ frame: Function, stats: Function }} deps.audio  createAudioInput sonucu
 * @param {object} [deps.ui]  T6: { selection, stats, layout } işlevleri (varsa `ui` olarak eklenir)
 * @returns {Readonly<object> | null} renderer test kancası yoksa null
 */
export function installTestHooks({ store, renderer, bridge, audio, ui }) {
  const t = renderer.test;
  if (!t) return null;
  const hooks = {
    dispatch: (cmd, opts) => store.dispatch(cmd, opts),
    get state() {
      return store.state;
    },
    readOutput: (which) => t.readOutput(which),
    setFace: (e) => t.setFace(e),
    faceDim: () => t.faceDim(),
    /** Köprüdeki düğüm durumu (teşhis): { status, error } | null. */
    node: (id) => {
      const e = bridge.get(id);
      return e ? { status: e.status, error: e.error ? String(e.error?.message ?? e.error) : null } : null;
    },
    get frames() {
      return renderer.frames;
    },
    /** Düğümün çözülmüş (bağlama uygulanmış, donmuş) parametreleri ya da null; taban için `state`. */
    resolved: (id) => bridge.resolved(id),
    /** Sinyal düğümünün bu kareki çıkışları ya da null. */
    outputs: (id) => bridge.outputs(id),
    /** { updateMs, orderBuilds, budgetMs, signalOrder } */
    signalStats: () => ({ ...bridge.stats(), signalOrder: [...bridge.signalOrder()] }),
    /** Ses sağlayıcısının son kare öznitelikleri ya da null. */
    audioFrame: () => audio.frame(),
    /** Ses sağlayıcısı update() süresi, son config.inputs.audio.statsWindow karenin p95'i (ms). */
    audioUpdateMs: () => audio.stats().p95Ms,
  };
  if (ui) hooks.ui = Object.freeze({ ...ui });
  return Object.freeze(hooks);
}
