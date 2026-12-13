// settings-dialog.js: Ayarlar diyaloğu, tek kart: Görünüm › Vision paneli düzeni (F8b1 T22; tasarım VisionAyar.dc.html).
// Yeni ekran yok: üst çubuktaki "Ayarlar" düğmesi açar (app.js). Yerel <dialog> (showModal, örtük dialog rolü); Esc kapatır ve odak
// açan öğeye döner; açıkken genel kısayollar çalışmaz (shortcuts.js hasOpenDialog `dialog[open]`).
// Düzen 4 kart (radyo): A "Katman listesi" seçili/etkin; B, C, D `disabled` + "sonra" rozeti (yalnız `available` olan seçilir).
// Değer kullanıcı ayarlarına yazılır (`playground.vision.layout`), proje dosyasına değil: vision-model.setLayout.
// F15a: "Kayıt" bölümünde otomatik dosya kaydı onay kutusu (`config.autosave.toFileKey`, varsayılan açık = anahtar yok ya da true);
// yalnız dosya yazabilen platformda (tarayıcıda gizli). Okuma/yazma `platform.settings` ile.
// F18a T8: "Lirik" bölümü (ADR-0041): Spotify okuma onayı, zaman kaydırma (ms), durum satırı (açıkken ~pollMs'de yenilenir), önbellek özeti + temizle.
// Ayar yazımı `lyrics.setSettings` ile (sağlayıcı görür); sağlayıcı yok / 'unsupported' ise alanlar devre dışı.
import { el, uniqueId } from './dom.js';
import { closeOnBackdrop } from './dialog-dismiss.js';
import { LAYOUT_CARDS } from './vision-panel-model.js';
import { statusText, parseOffset, cacheText } from './lyrics-settings-model.js';

/** Düzen küçük resimleri (viewBox 160×90): sol/sağ panel + sahne; renkler Grafit token'ından (CSS değişkeni, hex yok). Sabit, kullanıcı verisi içermeyen işaretleme. */
const THUMBS = {
  katman: '<rect x="4" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="126" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="38" y="4" width="84" height="48" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/>',
  hat: '<rect x="4" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="126" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="38" y="4" width="84" height="48" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="38.0" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="50.4" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="62.8" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="75.2" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="87.6" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="100.0" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="112.4" y="58" width="10" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/>',
  mozaik: '<rect x="4" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="126" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="38.0" y="4" width="26" height="24" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="66.6" y="4" width="26" height="24" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="95.2" y="4" width="26" height="24" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="38.0" y="30" width="26" height="24" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="66.6" y="30" width="26" height="24" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="95.2" y="30" width="26" height="24" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/>',
  karisik: '<rect x="4" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="126" y="4" width="30" height="82" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/><rect x="38" y="4" width="84" height="48" rx="3" fill="var(--out-black)" stroke="var(--kbd-line)"/><rect x="38" y="58" width="84" height="28" rx="3" fill="var(--field)" stroke="var(--kbd-line)"/>',
};
function thumb(layoutId) {
  const holder = document.createElement('div');
  holder.innerHTML = `<svg viewBox="0 0 160 90" aria-hidden="true">${THUMBS[layoutId] ?? THUMBS.katman}</svg>`;
  return holder.firstElementChild;
}

/**
 * @param {object} o
 * @param {object} o.visionModel
 * @param {object} o.config
 * @param {{kind?:string, settings?:{get(k:string):any, set(k:string,v:any):any}, lyrics?:{cacheInfo():Promise<object>, cacheClear():Promise<object>}}} [o.platform]
 * @param {{ status: string, enabled: boolean, offsetMs: number, setSettings(next: object): void, use?(id: string, on: boolean): void } | null} [o.lyrics] createLyricsInput örneği
 * @returns {{ element: HTMLDialogElement, open(opener?: HTMLElement|null): void, close(): void, isOpen(): boolean, dispose(): void }}
 */
export function createSettingsDialog({ visionModel: model, config, platform = null, lyrics = null }) {
  const titleId = uniqueId('settings-title');
  const radios = new Map();
  const cards = config.ui.vision.layouts.map((l) => {
    const info = LAYOUT_CARDS[l.id] ?? { letter: l.id, label: l.id, hint: '' };
    const input = el('input', { type: 'radio', name: 'vision-duzen', value: l.id, disabled: !l.available, checked: model.layout() === l.id });
    input.addEventListener('change', () => {
      if (input.checked) model.setLayout(l.id);
    });
    radios.set(l.id, input);
    return el('label', { className: 'vz-layout-card', dataset: { layout: l.id, letter: info.letter } },
      thumb(l.id),
      el('span', { className: 'vz-layout-head' }, input, el('strong', { textContent: info.label }), l.available ? null : el('span', { className: 'vz-soon', textContent: 'sonra' })),
      el('small', { textContent: info.hint }));
  });

  const fieldset = el('fieldset', {}, el('legend', { textContent: 'Vision paneli düzeni' }), el('div', { className: 'vz-layouts' }, ...cards));
  // Kayıt (F15a T7): dosyası olan projeyi otomatik yaz; yalnız Electron'da (tarayıcıda proje dosyası yok)
  const settings = platform?.settings ?? null;
  const toFileKey = config.autosave?.toFileKey;
  const canAutoFile = !!settings && !!toFileKey && platform.kind !== 'browser';
  const autoInput = el('input', { type: 'checkbox', checked: true, dataset: { testid: 'ayar-otomatik-dosya' } });
  const autoHintId = uniqueId('settings-auto-hint');
  autoInput.setAttribute('aria-describedby', autoHintId);
  const readAuto = () => settings?.get(toFileKey) !== false;
  autoInput.addEventListener('change', () => {
    if (settings.set(toFileKey, autoInput.checked) === false) autoInput.checked = readAuto(); // yazılamadıysa gerçek değere dön
    autoInput.dispatchEvent(new CustomEvent('studio:autosave-file-change', { bubbles: true })); // bekleyen yazımı tetikler (main.js)
  });
  const autoFieldset = canAutoFile
    ? el('fieldset', { className: 'vz-kayit', dataset: { testid: 'ayar-kayit' } }, el('legend', { textContent: 'Kayıt' }),
      el('label', { className: 'vz-check' }, autoInput, el('span', { textContent: 'Dosyası olan projeyi otomatik kaydet' })),
      el('small', { id: autoHintId, textContent: 'Kapalıyken yalnız kurtarma kaydı tutulur; ⌘S ile elle kaydedersin.' }))
    : null;

  // Lirik (F18a T8): tarayıcıda (unsupported) kutu görünür, alanlar devre dışı
  const lyCfg = config.inputs?.lyrics;
  let lyFieldset = null;
  let lyRefresh = () => {};
  let lyStart = () => {};
  let lyStop = () => {};
  if (lyrics && lyCfg) {
    const offCfg = lyCfg.offsetMs;
    const enabledInput = el('input', { type: 'checkbox', dataset: { testid: 'ayar-lirik-acik' } });
    const offsetId = uniqueId('settings-lyrics-offset');
    const offsetHintId = uniqueId('settings-lyrics-offset-hint');
    const offsetHintDefault = `${offCfg.min} ile ${offCfg.max} ms, ${offCfg.step} ms adımlarla; + sözleri erkene alır`;
    const offsetInput = el('input', { id: offsetId, type: 'text', inputMode: 'decimal', className: 'st-input mono vz-lirik-ms', autocomplete: 'off', spellcheck: false, dataset: { testid: 'ayar-lirik-kaydirma' } });
    offsetInput.setAttribute('aria-describedby', offsetHintId);
    const offsetHint = el('small', { id: offsetHintId, textContent: offsetHintDefault });
    const statusEl = el('small', { className: 'vz-lirik-durum', dataset: { testid: 'ayar-lirik-durum' } });
    statusEl.setAttribute('role', 'status');
    const cacheEl = el('small', { className: 'vz-lirik-onbellek', dataset: { testid: 'ayar-lirik-onbellek' } });
    const clearBtn = el('button', { type: 'button', className: 'btn', textContent: 'Önbelleği temizle', dataset: { testid: 'ayar-lirik-temizle' } });
    const hostCache = platform?.lyrics;
    const refreshCache = async () => {
      if (!hostCache?.cacheInfo) { cacheEl.textContent = cacheText(null); return; }
      try {
        cacheEl.textContent = cacheText(await hostCache.cacheInfo());
      } catch {
        cacheEl.textContent = cacheText(null);
      }
    };
    const syncControls = () => {
      const unsupported = lyrics.status === 'unsupported';
      enabledInput.disabled = unsupported;
      offsetInput.disabled = unsupported;
      clearBtn.disabled = unsupported || !hostCache?.cacheClear;
    };
    lyRefresh = () => {
      const text = statusText(lyrics.status);
      if (statusEl.textContent !== text) statusEl.textContent = text;
      syncControls();
    };
    const syncFields = () => {
      enabledInput.checked = !!lyrics.enabled;
      offsetInput.value = String(lyrics.offsetMs);
      offsetInput.removeAttribute('aria-invalid');
      offsetHint.textContent = offsetHintDefault;
    };
    enabledInput.addEventListener('change', () => {
      lyrics.setSettings({ enabled: enabledInput.checked });
      lyRefresh();
    });
    offsetInput.addEventListener('input', () => {
      const r = parseOffset(offsetInput.value, offCfg);
      if (r.ok) {
        offsetInput.removeAttribute('aria-invalid');
        offsetHint.textContent = offsetHintDefault;
        lyrics.setSettings({ offsetMs: r.value });
      } else {
        offsetInput.setAttribute('aria-invalid', 'true');
        offsetHint.textContent = r.message;
      }
    });
    offsetInput.addEventListener('change', () => {
      const r = parseOffset(offsetInput.value, offCfg);
      if (r.ok) syncFields(); // adıma yuvarlanmış değeri göster
    });
    clearBtn.addEventListener('click', async () => {
      clearBtn.disabled = true;
      try {
        await hostCache?.cacheClear?.();
      } catch { /* özet yenilemesi gerçek durumu gösterir */ }
      await refreshCache();
      syncControls();
    });
    lyFieldset = el('fieldset', { className: 'vz-kayit vz-lirik', dataset: { testid: 'ayar-lirik' } }, el('legend', { textContent: 'Lirik' }),
      el('label', { className: 'vz-check' }, enabledInput, el('span', { textContent: "Spotify'dan lirik oku" })),
      el('div', { className: 'vz-lirik-satir' },
        el('label', { htmlFor: offsetId, textContent: 'Zaman kaydırma' }), offsetInput, el('span', { textContent: 'ms' })),
      offsetHint,
      statusEl,
      el('div', { className: 'vz-lirik-satir' }, cacheEl, clearBtn));
    let timer = null;
    // Ayarlar açıkken sağlayıcıya tüketici olarak kaydolur ('ayarlar'): yoklama sürer, durum satırı gerçekten güncellenir ve
    // macOS Otomasyon izni buradan da tetiklenebilir. Kapanınca bırakılır (başka tüketici yoksa yoklama durur).
    lyStart = () => {
      lyrics.use?.('ayarlar', true);
      syncFields();
      lyRefresh();
      refreshCache();
      if (timer === null) timer = setInterval(lyRefresh, lyCfg.pollMs);
    };
    lyStop = () => {
      lyrics.use?.('ayarlar', false);
      if (timer !== null) clearInterval(timer);
      timer = null;
    };
  }

  // Çekmece (F12c T6): başlıkta × düğmesi (aria-label "Kapat"); `data-drawer` CSS'e sağdan kayan çekmece işareti verir
  const closeBtn = el('button', { type: 'button', className: 'btn', textContent: '×', 'aria-label': 'Kapat', dataset: { action: 'close' } });
  const element = el('dialog', { className: 'vz-dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, dataset: { drawer: '' } },
    el('header', {}, el('h2', { id: titleId, textContent: 'Ayarlar' }), el('span', { className: 'vz-crumb', textContent: 'Ayarlar › Görünüm' }), closeBtn),
    fieldset,
    el('p', { textContent: 'Seçim proje dosyasına değil kullanıcı ayarlarına yazılır. Yüz koruma her düzende görünür ve kapatılamaz.' }),
    autoFieldset,
    lyFieldset);

  let opener = null;
  const isOpen = () => element.hasAttribute('open');
  function close() {
    if (!isOpen()) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    onClosed();
  }
  function onClosed() {
    lyStop();
    const o = opener;
    opener = null;
    if (o?.isConnected) o.focus();
  }
  closeBtn.addEventListener('click', close);
  // Dış tıklama: kutunun dışında basış + tıklama (ortak yardımcı; içerik boşluğu/sürükleme kapatmaz)
  closeOnBackdrop(element, close);
  // Native Esc: `cancel` → `close` olayı; odağı biz geri veririz
  element.addEventListener('close', onClosed);
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  const unsub = model.subscribe(() => {
    for (const [id, input] of radios) input.checked = model.layout() === id;
  });

  return {
    element,
    open(from = null) {
      if (isOpen()) return;
      opener = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      for (const [id, input] of radios) input.checked = model.layout() === id;
      if (canAutoFile) autoInput.checked = readAuto();
      lyStart();
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
      (radios.get(model.layout()) ?? closeBtn).focus();
    },
    close,
    isOpen,
    dispose() {
      lyStop();
      unsub();
      if (isOpen()) close();
      element.remove();
    },
  };
}
