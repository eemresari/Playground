// settings-dialog.js: Ayarlar diyaloğu, tek kart: Görünüm › Vision paneli düzeni (F8b1 T22; tasarım VisionAyar.dc.html).
// Yeni ekran yok: üst çubuktaki "Ayarlar" düğmesi açar (app.js). Yerel <dialog> (showModal, örtük dialog rolü); Esc kapatır ve odak
// açan öğeye döner; açıkken genel kısayollar çalışmaz (shortcuts.js hasOpenDialog `dialog[open]`).
// Düzen 4 kart (radyo): A "Katman listesi" seçili/etkin; B, C, D `disabled` + "sonra" rozeti (yalnız `available` olan seçilir).
// Değer kullanıcı ayarlarına yazılır (`playground.vision.layout`), proje dosyasına değil: vision-model.setLayout.
import { el, uniqueId } from './dom.js';
import { closeOnBackdrop } from './dialog-dismiss.js';
import { LAYOUT_CARDS } from './vision-panel-model.js';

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
 * @returns {{ element: HTMLDialogElement, open(opener?: HTMLElement|null): void, close(): void, isOpen(): boolean, dispose(): void }}
 */
export function createSettingsDialog({ visionModel: model, config }) {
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
  // Çekmece (F12c T6): başlıkta × düğmesi (aria-label "Kapat"); `data-drawer` CSS'e sağdan kayan çekmece işareti verir
  const closeBtn = el('button', { type: 'button', className: 'btn', textContent: '×', 'aria-label': 'Kapat', dataset: { action: 'close' } });
  const element = el('dialog', { className: 'vz-dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, dataset: { drawer: '' } },
    el('header', {}, el('h2', { id: titleId, textContent: 'Ayarlar' }), el('span', { className: 'vz-crumb', textContent: 'Ayarlar › Görünüm' }), closeBtn),
    fieldset,
    el('p', { textContent: 'Seçim proje dosyasına değil kullanıcı ayarlarına yazılır. Yüz koruma her düzende görünür ve kapatılamaz.' }));

  let opener = null;
  const isOpen = () => element.hasAttribute('open');
  function close() {
    if (!isOpen()) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    onClosed();
  }
  function onClosed() {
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
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
      (radios.get(model.layout()) ?? closeBtn).focus();
    },
    close,
    isOpen,
    dispose() {
      unsub();
      if (isOpen()) close();
      element.remove();
    },
  };
}
