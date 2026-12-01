// window.studio uyarlayıcısı (T9a): testlerin uygulamayla konuştuğu TEK yer. Yollar e2e.config.js `studioApi` tablosunda;
// T7 window.studio altında başka adlar açarsa yalnız tablo değişir. Sayfa içi kod yolu çözümleyiciyle çalışır
// (page.evaluate'e dışarıdan işlev geçmez, yol dizgeleri geçer).
import { e2e } from '../e2e.config.js';

const A = e2e.studioApi;

/** Sayfa içi: 'a.b.c' → window.studio.a.b (sahip) ve c (işlev). Eksikse hata atar. */
const CALL = `(path, args) => {
  const parts = path.split('.');
  let owner = window.studio;
  for (const p of parts.slice(0, -1)) owner = owner?.[p];
  const fn = owner?.[parts[parts.length - 1]];
  if (typeof fn !== 'function') throw new Error('window.studio.' + path + ' işlev değil (T7 API\\'si ya da ?test=1 eksik)');
  return fn.apply(owner, args);
}`;
const GET = `(path) => {
  let v = window.studio;
  for (const p of path.split('.')) v = v?.[p];
  return v;
}`;

/** @param {import('@playwright/test').Page} page kontrol sayfası */
export function createApi(page) {
  // JSON undefined'ı null'a çevirir (dispatch(cmd, undefined) → opts null → store çöker): sondaki undefined'lar atılır.
  const call = (path, ...args) => {
    while (args.length && args[args.length - 1] === undefined) args.pop();
    return page.evaluate(`(${CALL})(${JSON.stringify(path)}, ${JSON.stringify(args)})`);
  };
  const get = (path) => page.evaluate(`(${GET})(${JSON.stringify(path)})`);

  const api = {
    call,
    get,

    // --- graph (store) ---------------------------------------------------------------------------------------
    /** Komut gönderir → { ok, id? } | { ok:false, error }. */
    dispatch: (command, opts) => call(`${A.store}.dispatch`, command, opts),
    /** Komut gönderir, başarısızsa hata atar; kimliği döner. */
    async dispatchOk(command, opts) {
      const r = await api.dispatch(command, opts);
      if (!r?.ok) throw new Error(`dispatch başarısız: ${JSON.stringify(command)} → ${JSON.stringify(r?.error ?? r)}`);
      return r.id;
    },
    /** store.state'in JSON kopyası (donmuş nesne serileştirilir). */
    state: () => get(`${A.store}.state`),
    canUndo: () => get(`${A.store}.canUndo`),
    canRedo: () => get(`${A.store}.canRedo`),
    storeUndo: () => call(`${A.store}.undo`),
    storeRedo: () => call(`${A.store}.redo`),
    /** Düğüm ekler (varsayılan operatör: shape) → düğüm kimliği. */
    addNode: (operator = 'shape', params) => api.dispatchOk({ type: 'node.add', operator, ...(params ? { params } : {}) }),
    setParam: (id, key, value, opts) => api.dispatchOk({ type: 'node.setParam', id, key, value }, opts),
    removeNode: (id) => api.dispatchOk({ type: 'node.remove', id }),

    // --- kullanıcı komutları (menü/kısayol ile aynı yol) ---------------------------------------------------------
    undo: () => call(A.commands.undo),
    redo: () => call(A.commands.redo),
    newProject: () => call(A.commands.newProject),
    openProject: () => call(A.commands.openProject),
    saveProject: () => call(A.commands.saveProject),
    saveProjectAs: () => call(A.commands.saveProjectAs),

    // --- projektör ---------------------------------------------------------------------------------------------
    projector: {
      open: () => call(A.projector.open),
      close: () => call(A.projector.close),
      connected: () => get(A.projector.connected),
    },
    platform: () => get(A.platform),
    hasTestHooks: () => page.evaluate(`!!(${GET})(${JSON.stringify(A.test.readOutput)})`),

    // --- render test kancası (yalnız ?test=1; T4) ----------------------------------------------------------------
    /** Sentetik yüz elipsi (dünya birimi { cx, cy, rx, ry }); null → yüz yok. */
    setFace: (ellipse) => call(A.test.setFace, ellipse),
    /** O karede uygulanan kısma (0 = yüz yok). */
    faceDim: () => call(A.test.faceDim),
    /**
     * Bileşim sonrası 8 bit pikseller (sRGB kodlu, satır 0 = üst): { width, height, data }.
     * @param {'projector'|'preview'} [which]
     */
    readOutput: (which = 'projector') => call(A.test.readOutput, which),

    /** n kare (rAF) bekler. K21 "≤ 3 kare" için. */
    frames: (n = 1) => page.evaluate((count) => new Promise((res) => {
      let i = 0;
      const step = () => (++i >= count ? res() : requestAnimationFrame(step));
      requestAnimationFrame(step);
    }), n),
  };
  return api;
}
