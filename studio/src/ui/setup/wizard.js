// wizard.js: Kurulum sihirbazı çerçevesi (F8b2 T25a; plan kararı 1). Üst çubuktaki "Kurulum" düğmesi açar (app.js). Yerel <dialog> (showModal,
// örtük dialog rolü; settings-dialog.js emsali): Esc kapatır, odak açan öğeye döner, açıkken genel kısayollar çalışmaz (shortcuts.js hasOpenDialog).
// Kendiliğinden açılmaz. Proje dosyasına ve geri al geçmişine yazmaz. Durum `ui/setup-model.js`'te (saf); adımlar `step-*.js` (createStep sözleşmesi).
// Katman: three/WebGPU ve platform içe aktarılmaz; her şey `deps` ile gelir.
//
// SINIF ADLARI (T25a'da SABİT; designer T26 `ui/styles/setup.css`'te stiller, adım görevleri T25c/T25d bunlara bağlanır):
//   .su-dialog   <dialog> kökü (başlık + gövde + .su-nav); .su-dialog[open]
//   .su-steps    sol adım listesi (<ol>); her satır bir .su-step
//   .su-step     adım düğmesi (<button data-step="kamera|projektor|kalibrasyon">); etkin olan aria-current="step"; tamamlanmış: data-complete="1"
//   .su-card     ortadaki etkin adım kartı (<section>): başlık .su-title + adım gövdesi .su-body (data-step-body="<id>")
//   .su-nav      alt çubuk: Geri · Atla · İleri düğmeleri (data-action="back|skip|next"); `disabled` kuralları aşağıda
//   -- adım modüllerinin (T25c/T25d) kullanacağı, burada yalnız adlandırılan sınıflar --
//   .su-device   aygıt/ekran satırı (kamera aygıtı, projektör ekranı); seçili: aria-checked="true" ya da data-selected="1"
//   .su-badge    durum rozeti; data-state="off|starting|running|denied|error|ok|warn" (kabul/reddedildi için ok/warn)
//   .su-view     görüntü yüzeyi (kamera önizleme canvas'ı, projektör çerçevesi) ve tutamaç yerleşim alanı
//   .su-handle   manuel kalibrasyon tutamacı (<button data-handle="cam-0..3|proj-0..3">)
//   .su-progress otomatik kalibrasyon ilerleme çubuğu (<progress> ya da role=progressbar)
//   .su-title    kart başlığı (h3) · .su-body adım gövdesi (adım modülünün kök öğesi)
// Dışarıdan: `data-action="close"` düğmesi (başlıkta X, aria-label "Kapat").
//
// Davranış: ilk adımda Geri, son adımda İleri `disabled`. Adım değişince eski adım `onHide()`, `calibration.clearDot()`, yeni adım `onShow()`.
// Kapanışta (Esc, X, programatik close) etkin adım `onHide()`, `calibration.clearDot()` ve otomatik ölçüm sürüyorsa `calibration.cancel()` (desen kapanır).
import { el, uniqueId } from '../dom.js';
import { closeOnBackdrop } from '../dialog-dismiss.js';
import { createStep as createCameraStep } from './step-camera.js';
import { createStep as createProjectorStep } from './step-projector.js';
import { createStep as createCalibrationStep } from './step-calibration.js';

const STEP_FACTORIES = Object.freeze({
  kamera: createCameraStep,
  projektor: createProjectorStep,
  kalibrasyon: createCalibrationStep,
});

/**
 * @param {object} o
 * @param {ReturnType<typeof import('../setup-model.js').createSetupModel>} o.model
 * @param {{ camera: object, calibration: object, projector: any, displays: object|null, ui: { tick: Function }, config: object }} o.deps
 * @returns {{ element: HTMLDialogElement, open(opener?: HTMLElement|null): void, close(): void, isOpen(): boolean, dispose(): void }}
 */
export function createSetupWizard({ model, deps }) {
  const { calibration, config } = deps;
  const titleId = uniqueId('setup-title');

  /** Adım kimliği → { step, button }; adım modülleri başta kurulur (boş iskelet ucuz), yalnız etkin olanın öğesi DOM'a girer. */
  const entries = new Map();
  const stepButtons = model.steps().map((s) => {
    const btn = el('button', {
      type: 'button',
      className: 'su-step',
      textContent: s.label,
      dataset: { step: s.id },
      onclick: () => model.setStep(s.id),
    });
    const factory = STEP_FACTORIES[s.id];
    entries.set(s.id, { step: factory ? factory({ model, deps, config }) : null, button: btn });
    return el('li', {}, btn);
  });

  const title = el('h3', { className: 'su-title' });
  const card = el('section', { className: 'su-card', 'aria-labelledby': titleId }, title);
  title.id = titleId;
  const backBtn = el('button', { type: 'button', className: 'btn', textContent: 'Geri', dataset: { action: 'back' }, onclick: () => model.back() });
  const skipBtn = el('button', { type: 'button', className: 'btn', textContent: 'Atla', dataset: { action: 'skip' }, onclick: () => model.skip() });
  const nextBtn = el('button', { type: 'button', className: 'btn', textContent: 'İleri', dataset: { action: 'next' }, onclick: () => model.next() });
  const closeBtn = el('button', { type: 'button', className: 'btn', textContent: '×', 'aria-label': 'Kapat', dataset: { action: 'close' }, onclick: () => close() });
  const dialogTitleId = uniqueId('setup-dialog-title');
  const element = el(
    'dialog',
    { className: 'su-dialog', 'aria-modal': 'true', 'aria-labelledby': dialogTitleId, dataset: { drawer: '' } },
    el('header', {}, el('h2', { id: dialogTitleId, textContent: 'Kurulum' }), closeBtn),
    el('div', { className: 'su-main' }, el('ol', { className: 'su-steps', 'aria-label': 'Kurulum adımları' }, ...stepButtons), card),
    el('footer', { className: 'su-nav' }, backBtn, skipBtn, nextBtn),
  );

  let opener = null;
  let shown = null; // şu an kartta gösterilen adım kimliği
  let unsub = null;
  const isOpen = () => element.hasAttribute('open');

  /** Etiketleri, aria-current'ı, tamamlanma işaretini ve Geri/İleri durumunu modelden eşler. */
  function sync() {
    const active = model.step();
    for (const [id, { button }] of entries) {
      if (id === active) button.setAttribute('aria-current', 'step');
      else button.removeAttribute('aria-current');
      if (model.complete(id)) button.dataset.complete = '1';
      else delete button.dataset.complete;
    }
    backBtn.disabled = model.isFirst();
    nextBtn.disabled = model.isLast();
    skipBtn.disabled = model.isLast();
  }

  function hideActive() {
    if (shown === null) return;
    const entry = entries.get(shown);
    shown = null;
    entry?.step?.onHide();
    entry?.step?.element.remove();
    calibration?.clearDot?.();
  }

  function showActive() {
    const id = model.step();
    if (shown === id) return;
    hideActive();
    const entry = entries.get(id);
    title.textContent = model.steps()[model.index()].label;
    if (entry?.step) card.append(entry.step.element);
    shown = id;
    entry?.step?.onShow();
  }

  function onModel() {
    if (!isOpen()) return;
    showActive();
    sync();
  }

  function teardown() {
    if (unsub) {
      unsub();
      unsub = null;
    }
    hideActive();
    calibration?.clearDot?.();
    if (calibration?.busy) calibration.cancel?.(); // süren otomatik ölçüm: desen runner tarafından kapatılır
    const o = opener;
    opener = null;
    if (o?.isConnected) o.focus();
  }

  function close() {
    if (!isOpen()) return;
    if (typeof element.close === 'function') element.close();
    else element.removeAttribute('open');
    teardown(); // `close` olayı da gelebilir: teardown ikinci kez etkisiz (unsub/opener/shown boş)
  }

  // Native Esc/`cancel` → `close` olayı; kendi yolumuzu izleriz (odak, temizlik)
  element.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  // Dış tıklama (F12c T6): kutunun dışında basış + tıklama (ortak yardımcı; içerik boşluğu/sürükleme kapatmaz)
  closeOnBackdrop(element, close);
  element.addEventListener('close', () => {
    if (unsub || shown !== null) teardown();
  });
  element.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation(); // pencere kısayolu (seçimi bırak) sihirbazdan sonra çalışmasın
      close();
    }
  });

  return {
    element,
    open(from = null) {
      if (isOpen()) return;
      opener = from ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      if (typeof element.showModal === 'function') element.showModal();
      else element.setAttribute('open', '');
      unsub = model.subscribe(onModel);
      showActive();
      sync();
      entries.get(model.step())?.button.focus();
    },
    close,
    isOpen,
    dispose() {
      close();
      if (unsub) teardown();
      for (const { step } of entries.values()) step?.dispose();
      element.remove();
    },
  };
}
