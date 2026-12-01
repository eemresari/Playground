// Konsol toplayıcı: yalnız console.error ve pageerror (kontrol sayfası + projektör penceresi). Uyarılar sayılmaz
// (Chromium her açılışta "OpenGL error checking is disabled" uyarısı basar). İzin listesi e2e.config.js'te.
import { e2e } from '../e2e.config.js';

export function collectConsole(context) {
  const errors = [];
  const allowed = (text) => e2e.consoleAllow.some((a) => a.pattern.test(text));
  const hook = (page) => {
    const where = () => (page.url().includes('output.html') ? 'projektör' : 'kontrol');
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
