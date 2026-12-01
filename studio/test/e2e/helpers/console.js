// Konsol toplayıcı: yalnız console.error ve pageerror (kontrol sayfası + projektör penceresi). Uyarılar sayılmaz
// (Chromium her açılışta GL uyarısı basar). İzin listesi e2e.config.js'te, varsayılan boş.
import { e2e } from '../e2e.config.js';

export function collectConsole(context) {
  const errors = [];
  const allowed = (text) => e2e.consoleAllow.some((a) => a.pattern.test(text));
  const hook = (page) => {
    const where = () => (page.url().includes('projector.html') ? 'projektör' : 'kontrol');
    page.on('console', (m) => {
      if (m.type() !== 'error') return;
      const text = m.text();
      if (!allowed(text)) errors.push(`[${where()}] console.error: ${text}`);
    });
    page.on('pageerror', (e) => {
      const text = e.message ?? String(e);
      if (!allowed(text)) errors.push(`[${where()}] pageerror: ${text}`);
    });
  };
  context.pages().forEach(hook);
  context.on('page', hook);
  return errors;
}

/**
 * Dış ağ isteği toplayıcı (K19): uygulama origin'i dışındaki her istek. Yalnız localhost / studio:// ve veri şemaları
 * (data:, blob:, about:) iç sayılır. Dönen dizi canlıdır.
 */
export function collectExternalRequests(context) {
  const external = [];
  context.on('request', (r) => {
    let u;
    try {
      u = new URL(r.url());
    } catch {
      external.push(r.url());
      return;
    }
    if (e2e.localSchemes.includes(u.protocol)) return;
    if (e2e.localHosts.includes(u.hostname) && (u.protocol === 'http:' || u.protocol === 'https:' || u.protocol === 'ws:')) return;
    if (u.protocol === 'studio:') return;
    external.push(r.url());
  });
  return external;
}
