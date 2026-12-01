// shell.js: teknik kabuk düğmeleri (F8 T9b; ESKİ F5 teknik kabuğunun yeniden doğuşu DEĞİL: yalnız vision hattını elle sınamak için).
// Kamera: aç/kapat · Kalibrasyon: otomatik (çalışırken İptal) · Tetikle · Sıfırla (seçili düğüm). F8b'de (Vision paneli,
// Kurulum sihirbazı, Inspector Tetikle/Sıfırla) bu şerit KALKAR; düğmelerin yaptığı işler `window.studio` yüzünde kalır.
// Tasarım: ADR-0011 gereği kalıcı bir ekran değildir (seçilmiş tasarımı yok); mevcut `.st-btn.sm` bileşeni ve belirteçlerle, sayfa
// köküne bağımsız, sabit konumlu küçük bir şerit olarak eklenir (dock düzenine karışmaz).
// DOM'a yalnız bu modül dokunur; her bağımlılık enjekte edilir (Vitest'te sahte camera/calibration/commands ile sınanabilir).

import { el } from './dom.js';

const CAMERA_LABEL = Object.freeze({
  off: 'Kamera: aç',
  starting: 'Kamera: açılıyor…',
  running: 'Kamera: kapat',
  denied: 'Kamera: aç',
  error: 'Kamera: aç',
});

/** Çalıştırıcı ilerlemesi (runner: warmup/point/solve; latency: warmup/levels/trial) → kısa metin. */
function progressText(p) {
  switch (p.phase) {
    case 'warmup':
      return 'Isınma';
    case 'solve':
      return 'Çözülüyor';
    case 'levels':
      return 'Seviye ölçülüyor';
    case 'trial':
      return `Deneme ${p.index}/${p.total}`;
    default:
      return `Nokta ${p.index}/${p.total}`;
  }
}

/**
 * @param {object} o
 * @param {HTMLElement} o.parent  şeridin ekleneceği kök (varsayılan `document.body`)
 * @param {{ status: string, start: Function, stop: Function, subscribe(fn: Function): () => void }} o.camera
 * @param {{ busy: boolean, status: object, runAuto: Function, cancel: Function, subscribe(fn: Function): () => void }} o.calibration
 * @param {{ trigger(id: string): Promise<boolean>|boolean, reset(id: string): Promise<boolean>|boolean }} o.commands
 * @param {{ get(): string|null }} o.selection  seçili düğüm
 * @param {(message: string, level?: 'info'|'warn'|'error') => void} [o.status]  üst çubuk durum iletisi
 * @returns {{ element: HTMLElement, dispose(): void }}
 */
export function mountTechShell({ parent = document.body, camera, calibration, commands, selection, status = () => {} }) {
  const message = el('span', { className: 'tech-shell-message', role: 'status', 'aria-live': 'polite', style: 'color:var(--muted);font:var(--type-meta)' });
  const say = (text, level = 'info') => {
    message.textContent = text;
    message.dataset.level = level;
    if (text) status(text, level);
  };
  const button = (name, label, onclick) =>
    el('button', { type: 'button', className: 'st-btn sm', textContent: label, dataset: { techShell: name }, onclick });

  const cameraBtn = button('camera', CAMERA_LABEL.off, async () => {
    const s = camera.status;
    if (s === 'running' || s === 'starting') {
      camera.stop();
      return;
    }
    const r = await camera.start();
    if (r && r.ok === false && !r.canceled) say(camera.error?.message ?? 'Kamera açılamadı', 'warn');
  });
  const calibBtn = button('calibration', 'Kalibrasyon: otomatik', async () => {
    if (calibration.busy) {
      calibration.cancel();
      return;
    }
    const r = await calibration.runAuto();
    if (!r.ok) say(r.code === 'abort' ? 'Kalibrasyon iptal edildi' : `Kalibrasyon: ${r.message}`, r.code === 'abort' ? 'info' : 'warn');
    else say(`Kalibrasyon tamam (${r.found}/${r.total} nokta, ${r.errorPx.toFixed(2)} px)`);
  });
  const action = (name, label, fn, done) =>
    button(name, label, async () => {
      const id = selection.get();
      if (!id) {
        say('Önce bir düğüm seçin', 'warn');
        return;
      }
      const ok = await fn(id);
      say(ok ? done : 'Bu düğümde işlem yok ya da düğüm hazır değil', ok ? 'info' : 'warn');
    });
  const triggerBtn = action('trigger', 'Tetikle', (id) => commands.trigger(id), 'Tetiklendi');
  const resetBtn = action('reset', 'Sıfırla', (id) => commands.reset(id), 'Sıfırlandı');

  const element = el(
    'div',
    {
      className: 'tech-shell',
      role: 'toolbar',
      'aria-label': 'Teknik kabuk (geçici)',
      style:
        'position:fixed;left:var(--space-2);bottom:var(--space-2);z-index:20;display:flex;align-items:center;gap:var(--space-1);' +
        'padding:var(--space-1);background:var(--panel);border:1px solid var(--line);border-radius:var(--radius-md)',
    },
    cameraBtn,
    calibBtn,
    triggerBtn,
    resetBtn,
    message,
  );

  function sync() {
    cameraBtn.textContent = CAMERA_LABEL[camera.status] ?? CAMERA_LABEL.off;
    cameraBtn.setAttribute('aria-pressed', String(camera.status === 'running'));
    calibBtn.textContent = calibration.busy ? 'Kalibrasyon: iptal' : 'Kalibrasyon: otomatik';
    const p = calibration.busy ? calibration.status.progress : null;
    if (p) say(progressText(p));
  }
  const offs = [camera.subscribe(sync), calibration.subscribe(sync)];
  sync();
  parent.append(element);

  return {
    element,
    dispose() {
      for (const off of offs) off();
      element.remove();
    },
  };
}
