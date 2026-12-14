// studioApi.js — kabuk → uygulama çağrıları (saf; Electron'suz → Vitest ile test edilir). ADR-0016 §3: kabuk DOM
// seçicisi kullanmaz, sayfadaki window.studio API'sini çağırır. Betikler yalnız config'teki sabit yollardan kurulur;
// içine kullanıcı verisi girmez.

const PATH = /^[A-Za-z][A-Za-z0-9]*(\.[A-Za-z][A-Za-z0-9]*)*$/;

/**
 * studioCallScript gibi ama işlevin DÖNÜŞ değerini verir (işlev yoksa `undefined`). Sorgular için (F9: commands.checkDirty).
 * @param {string} path ör. 'commands.checkDirty'
 */
export function studioQueryScript(path) {
  if (typeof path !== 'string' || !PATH.test(path)) throw new Error(`geçersiz window.studio yolu: ${path}`);
  const parts = path.split('.');
  const owner = parts.slice(0, -1).map((p) => `?.[${JSON.stringify(p)}]`).join('');
  const last = JSON.stringify(parts[parts.length - 1]);
  return `(async () => {
  const owner = window.studio${owner};
  const fn = owner?.[${last}];
  if (typeof fn !== 'function') return undefined;
  return await fn.call(owner);
})()`;
}

/**
 * window.studio altındaki bir işlevi çağıran betik (webContents.executeJavaScript için). Sonuç: işlev yoksa false,
 * varsa çağrılır, dönen söz beklenir, true. İşlev atarsa söz reddedilir (kabuk günlüğe yazar).
 * @param {string} path ör. 'commands.undo', 'projector.open'
 */
export function studioCallScript(path) {
  if (typeof path !== 'string' || !PATH.test(path)) throw new Error(`geçersiz window.studio yolu: ${path}`);
  const parts = path.split('.');
  const owner = parts.slice(0, -1).map((p) => `?.[${JSON.stringify(p)}]`).join('');
  const last = JSON.stringify(parts[parts.length - 1]);
  return `(async () => {
  const owner = window.studio${owner};
  const fn = owner?.[${last}];
  if (typeof fn !== 'function') return false;
  await fn.call(owner);
  return true;
})()`;
}

/**
 * Odak düzenlenebilir alanda mı (input/textarea/select/contenteditable). Düzen › Geri al bu durumda sayfanın metin
 * geri alına gider, graph'a değil (F5 planı T7 kuralı). Etiket adına bakar, uygulama seçicisi kullanmaz.
 */
export const editableFocusScript = `(() => {
  const a = document.activeElement;
  if (!a) return false;
  if (a.isContentEditable) return true;
  const t = a.tagName;
  return t === 'TEXTAREA' || t === 'SELECT' || (t === 'INPUT' && !['button', 'checkbox', 'radio', 'range', 'color', 'file', 'submit', 'reset', 'image'].includes(a.type));
})()`;

/** Sayfada seçili düz metin var mı (diyalog hata metni, salt-okunur etiket): varsa Düzen › Kopyala yerel kopyalar (ADR-0043). */
export const textSelectionScript = `(() => {
  const s = window.getSelection();
  return Boolean(s) && s.toString().length > 0;
})()`;

/** Hazır olma yoklaması: dataset.studioReady === '1', studioBackend, studioError (DOM seçicisi yok). */
export const readyProbeScript = `(() => {
  const d = document.documentElement.dataset;
  return { ready: d.studioReady === '1', backend: d.studioBackend || '', error: d.studioError || '' };
})()`;
