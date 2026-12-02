// panels/projector.js: projektör kartı (F6 T2; dockview kimliği `projektor`). Tasarım: Önizleme 1 · Tek monitör +
// projektör kartı (docs/design/kaynak/ekranlar/Main.dc.html), sade hâli: durum ışığı + "Projektör" + durum,
// Çözünürlük, Pencere (kapalı / pencere / tam ekran), "Aç"/"Kapat". Kalibrasyon ve Gecikme satırları F8'de; küçük
// çıktı görüntüsü F6a'da yok (düşme sırası). F9 T37: "Karart" düğmesi (`projector-blackout`, etkinken `is-active`,
// `aria-pressed`); durum render çekirdeğindeki blackout yüzünden gelir (projektör bağlı olmasa da tutulur).
// Projektör yüzü window.studio.projector ile aynıdır (open, close, connected, message; isteğe bağlı size()).
// Tarayıcıda açılır pencere kullanıcı hareketi ister: open() doğrudan tıklama işleyicisinde çağrılır.
//
// Config: `config.output.virtualWidth/virtualHeight` (projektör yokken program çözünürlüğü).
import { el, setAttr, setText } from '../dom.js';

/**
 * Kartın görünen durumu. Saf.
 * @param {{ connected: boolean, message?: string, size?(): ({ w: number, h: number, fullscreen?: boolean } | null) } | null} p
 * @param {{ w: number, h: number }} virtual
 * @returns {{ light: 'ok'|'warn'|'off', status: string, resolution: string, windowMode: string, action: 'open'|'close',
 *   available: boolean }}
 */
export function projectorView(p, virtual) {
  if (!p) {
    return { light: 'off', status: 'hazırlanıyor', resolution: `${virtual.w}×${virtual.h}`, windowMode: 'kapalı', action: 'open', available: false };
  }
  if (p.connected) {
    const s = typeof p.size === 'function' ? p.size() : null;
    return {
      light: 'ok',
      status: 'bağlı',
      resolution: s ? `${s.w}×${s.h}` : '—',
      windowMode: s && s.fullscreen === true ? 'tam ekran' : 'pencere',
      action: 'close',
      available: true,
    };
  }
  return {
    light: p.message ? 'warn' : 'off',
    status: p.message ? 'açılamadı' : 'kapalı',
    resolution: `${virtual.w}×${virtual.h}`,
    windowMode: 'kapalı',
    action: 'open',
    available: true,
  };
}

/**
 * Karart düğmesinin görünen durumu. Saf.
 * @param {boolean} on karartma açık mı
 * @returns {{ pressed: boolean, label: string, title: string }}
 */
export function blackoutButtonView(on) {
  return {
    pressed: Boolean(on),
    label: on ? 'Karartmayı kaldır' : 'Karart',
    title: on ? 'Karartmayı kaldır (B)' : 'Çıktıyı karart (B)',
  };
}

/**
 * @param {object} deps panel sözleşmesi (F6-plan §1) + T2 ekleri
 * @param {(() => object|null) | object | null} deps.projector projektör yüzü ya da onu döndüren işlev (renderer hazır
 *   olana dek null)
 * @param {{ notify?: (level: string, message: string) => void }} [deps.platform] platform adaptörü (hata bildirimi)
 * @param {{ get(): boolean, toggle(): boolean, subscribe(fn: (on: boolean) => void): () => void } | null} [deps.blackout]
 *   render çekirdeğinin karartma yüzü (yoksa düğme devre dışı)
 * @param {object} deps.config platform config
 * @param {{ tick(fn: (now: number) => void): () => void }} deps.ui tek UI saati
 * @returns {{ element: HTMLElement, dispose(): void }}
 */
export function createProjectorPanel({ projector = null, blackout = null, config, ui, platform }) {
  const notify = (level, msg) => platform?.notify?.(level, msg);
  const virtual = { w: config.output.virtualWidth, h: config.output.virtualHeight };
  const get = () => (typeof projector === 'function' ? projector() : projector);

  const led = el('i', { className: 'st-led off', 'aria-hidden': 'true' });
  const status = el('span', { className: 'pj-state', role: 'status' });
  const res = el('span', { className: 'pj-value', dataset: { field: 'resolution' } });
  const mode = el('span', { className: 'pj-value', dataset: { field: 'window' } });
  const message = el('p', { className: 'pj-message', role: 'alert', hidden: true });
  const action = el('button', {
    type: 'button',
    className: 'st-btn pj-action',
    onclick: () => {
      const p = get();
      if (!p) return;
      if (p.connected) p.close();
      else {
        // kullanıcı hareketi içinde (tarayıcı açılır pencere engeli); senkron fırlatma ve reddedilen söz yakalanır
        const fail = (err) => notify('warn', `Projektör açılamadı: ${err?.message ?? err}`);
        try {
          Promise.resolve(p.open()).catch(fail);
        } catch (err) {
          fail(err);
        }
      }
      sync();
    },
  });

  // Karart: projektör bağlı olmasa da çalışır; durum çekirdekten gelir (abonelik panel kapanınca bırakılır).
  const blackoutBtn = el('button', {
    type: 'button',
    className: 'st-btn pj-action projector-blackout',
    style: 'min-height:32px',
    onclick: () => {
      blackout?.toggle();
      syncBlackout();
    },
  });
  function syncBlackout() {
    const v = blackoutButtonView(blackout ? blackout.get() : false);
    setText(blackoutBtn, v.label);
    setAttr(blackoutBtn, 'aria-pressed', String(v.pressed));
    setAttr(blackoutBtn, 'title', v.title);
    blackoutBtn.classList.toggle('is-active', v.pressed);
    blackoutBtn.disabled = !blackout;
  }
  const unsubBlackout = blackout?.subscribe?.(() => syncBlackout());
  syncBlackout();

  const element = el(
    'section',
    { className: 'pj', 'aria-label': 'Projektör' },
    el('div', { className: 'pj-head' }, led, el('strong', { className: 'pj-title', textContent: 'Projektör' }), status),
    el(
      'dl',
      { className: 'pj-rows' },
      el('dt', { textContent: 'Çözünürlük' }),
      el('dd', {}, res),
      el('dt', { textContent: 'Pencere' }),
      el('dd', {}, mode),
    ),
    message,
    el('div', { className: 'pj-actions' }, action, blackoutBtn),
  );

  function sync() {
    const p = get();
    const v = projectorView(p, virtual);
    setAttr(led, 'class', `st-led ${v.light === 'ok' ? '' : v.light}`.trim());
    setText(status, v.status);
    setText(res, v.resolution);
    setText(mode, v.windowMode);
    setText(action, v.action === 'close' ? 'Kapat' : 'Aç');
    setAttr(action, 'aria-label', v.action === 'close' ? 'Projektörü kapat' : 'Projektörü aç');
    action.disabled = !v.available;
    const msg = p && !p.connected ? (p.message ?? '') : '';
    setText(message, msg);
    if (message.hidden !== !msg) message.hidden = !msg;
  }

  const stop = ui.tick(sync);
  sync();

  return {
    element,
    dispose() {
      stop();
      if (typeof unsubBlackout === 'function') unsubBlackout();
    },
  };
}
