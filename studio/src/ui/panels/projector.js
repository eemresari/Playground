// panels/projector.js: projektör kartı (F6 T2; dockview kimliği `projektor`). Tasarım: Önizleme 1 · Tek monitör +
// projektör kartı (docs/design/kaynak/ekranlar/Main.dc.html), sade hâli: durum ışığı + "Projektör" + durum,
// Çözünürlük, Pencere (kapalı / pencere / tam ekran), "Aç"/"Kapat". Kalibrasyon ve Gecikme satırları F8'de; küçük
// çıktı görüntüsü F6a'da yok (düşme sırası). F9 T37: "Karart" düğmesi (`projector-blackout`, etkinken `is-active`,
// `aria-pressed`); durum render çekirdeğindeki blackout yüzünden gelir (projektör bağlı olmasa da tutulur).
// Projektör yüzü window.studio.projector ile aynıdır (open, close, connected, message; isteğe bağlı size()).
// Tarayıcıda açılır pencere kullanıcı hareketi ister: open() doğrudan tıklama işleyicisinde çağrılır.
//
// F12b T6 (ADR-0032): kart artık dock paneli değil, üst çubuk çipinin açılır kartı (`createProjectorChip`); `createProjectorPanel`
// aynı kalır, elemanı kartın içine konur. Çip: durum noktası + "Projektör W×H · bağlı/kapalı/hata" + karartmada "KARARTMA".
//
// Config: `config.output.virtualWidth/virtualHeight` (projektör yokken program çözünürlüğü).
import { el, setAttr, setText, uniqueId } from '../dom.js';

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
 * Üst çubuk çipinin görünen durumu. Saf.
 * @param {{ connected: boolean, message?: string, size?(): ({ w: number, h: number } | null) } | null} p
 * @param {boolean} blackoutOn
 * @returns {{ light: 'ok'|'warn'|'off', size: string, tail: string, blackout: boolean, text: string }}
 */
export function projectorChipView(p, blackoutOn) {
  let light = 'off';
  let size = '';
  let tail = 'kapalı';
  if (p?.connected) {
    const s = typeof p.size === 'function' ? p.size() : null;
    light = 'ok';
    size = s ? `${s.w}×${s.h}` : '';
    tail = 'bağlı';
  } else if (p?.message) {
    light = 'warn';
    tail = 'hata';
  }
  const text = `Projektör${size ? ` ${size}` : ''} · ${tail}${blackoutOn ? ' · KARARTMA' : ''}`;
  return { light, size, tail, blackout: Boolean(blackoutOn), text };
}

/**
 * Üst çubuk çipi + açılır kart (`role="dialog"`). Kart içeriği `setCard(element)` ile verilir.
 * Esc ve dış tıklama kapatır; Esc'te odak çipe döner.
 * @param {{ projector?: (() => object|null) | object | null, blackout?: { get(): boolean, subscribe?(fn: () => void): () => void } | null }} deps
 * @returns {{ element: HTMLElement, chip: HTMLButtonElement, card: HTMLElement, setCard(node: HTMLElement | null): void,
 *   sync(): void, open(): void, close(refocus?: boolean): void, dispose(): void }}
 */
export function createProjectorChip({ projector = null, blackout = null }) {
  const get = () => (typeof projector === 'function' ? projector() : projector);
  const led = el('i', { className: 'st-led off', 'aria-hidden': 'true' });
  const name = el('span', { textContent: 'Projektör' });
  const mono = el('span', { className: 'mono', hidden: true });
  const tail = el('span');
  const flag = el('b', { className: 'chip-blackout', textContent: 'KARARTMA', hidden: true });
  const cardId = uniqueId('pj-card');
  const chip = el(
    'button',
    { type: 'button', className: 'chip chip-projector', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': cardId },
    led,
    name,
    mono,
    tail,
    flag,
  );
  const card = el('div', {
    id: cardId,
    className: 'chip-card',
    role: 'dialog',
    'aria-label': 'Projektör',
    hidden: true,
    dataset: { panel: 'projektor' },
  });
  const element = el('div', { className: 'chip-wrap' }, chip, card);

  function sync() {
    const v = projectorChipView(get(), blackout ? blackout.get() : false);
    setAttr(led, 'class', `st-led ${v.light === 'ok' ? '' : v.light}`.trim());
    setText(mono, v.size);
    if (mono.hidden !== !v.size) mono.hidden = !v.size;
    setText(tail, ` · ${v.tail}`);
    if (flag.hidden !== !v.blackout) flag.hidden = !v.blackout;
    chip.dataset.state = v.light;
    chip.classList.toggle('is-blackout', v.blackout);
    setAttr(chip, 'aria-label', v.text);
    setAttr(chip, 'title', 'Projektör ayarlarını aç');
  }

  const isOpen = () => !card.hidden;
  function onKey(e) {
    if (e.key !== 'Escape' || !isOpen()) return;
    e.preventDefault();
    e.stopPropagation();
    close(true);
  }
  function onPointer(e) {
    if (isOpen() && !element.contains(e.target)) close(false);
  }
  function open() {
    if (isOpen() || card.childElementCount === 0) return;
    card.hidden = false;
    chip.setAttribute('aria-expanded', 'true');
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    card.querySelector('button:not(:disabled)')?.focus();
  }
  function close(refocus = false) {
    if (!isOpen()) return;
    card.hidden = true;
    chip.setAttribute('aria-expanded', 'false');
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('pointerdown', onPointer, true);
    if (refocus) chip.focus();
  }
  chip.addEventListener('click', () => (isOpen() ? close(true) : open()));

  const unsub = blackout?.subscribe?.(() => sync());
  sync();
  return {
    element,
    chip,
    card,
    setCard(node) {
      card.replaceChildren(...(node ? [node] : []));
    },
    sync,
    open,
    close,
    dispose() {
      close(false);
      if (typeof unsub === 'function') unsub();
    },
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
