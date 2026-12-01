// controls/asset.js: `asset` parametresi satırı (ADR-0020 §10, F6b plan §1.2 S6). Tam satırı kendisi kurar (kaydırıcı gibi):
//   div.st-param.asset-row[data-param][data-asset-state=empty|loading|ok|missing|error]
//     .lab · button "Dosya seç…" (aria-label "<etiket>: dosya seç") · input[type=file][data-asset-input] (gizli)
//     .asset-row__name · .asset-row__meta · [role=status] (Eksik: ad / hata iletisi / ilerleme metni)
//     [role=progressbar].asset-progress (yalnız `ui.assets.progressMinBytes` üstündeki içe aktarmada)
// Durum yazımı `update({ value, table, status, pending })` ile; model saf (../assets-model.js assetRowModel).
import { el, setAttr, setText } from '../dom.js';
import { assetRowModel } from '../assets-model.js';

/**
 * @param {object} o
 * @param {string} o.key
 * @param {string} o.label
 * @param {object} o.spec { type: 'asset', accept }
 * @param {string} o.value
 * @param {object} o.config platform config (assets.accept, assets.messages, ui.assets)
 * @param {(file: File) => void} o.onPick dosya seçildi
 */
export function createAsset({ key, label, spec, value, config, onPick }) {
  const input = el('input', { type: 'file', hidden: true, accept: config.assets.accept?.[spec.accept] ?? '', tabindex: '-1', dataset: { assetInput: key } });
  const button = el('button', { type: 'button', className: 'st-btn', 'aria-label': `${label}: dosya seç`, onclick: () => input.click() }, 'Dosya seç…');
  const name = el('span', { className: 'asset-row__name' });
  const meta = el('span', { className: 'asset-row__meta' });
  const status = el('p', { role: 'status', 'aria-live': 'polite' });
  const lab = el('span', { className: 'lab', textContent: label });
  const element = el('div', { className: 'st-param asset-row', dataset: { param: key, kind: 'asset', assetState: 'empty' } }, lab, button, input, name, meta, status);
  let bar = null;
  let sig = '';
  let ctx = { value: String(value ?? ''), table: null, status: null, pending: null };

  input.addEventListener('change', () => {
    const f = input.files?.[0];
    input.value = ''; // aynı dosya yeniden seçilebilsin
    if (f) onPick(f);
  });

  function paint() {
    const m = assetRowModel({ ...ctx, config });
    const next = JSON.stringify(m);
    if (next === sig) return;
    sig = next;
    setAttr(element, 'data-asset-state', m.state);
    element.classList.toggle('asset-row--missing', m.state === 'missing');
    element.classList.toggle('asset-row--error', m.state === 'error');
    setText(name, m.name);
    setText(meta, m.meta);
    meta.hidden = m.meta === '';
    setText(status, m.status);
    if (m.progress === null) {
      bar?.remove();
      bar = null;
    } else {
      if (!bar) {
        bar = el('div', { className: 'asset-progress', role: 'progressbar', 'aria-label': `${label}: içe aktarma`, 'aria-valuemin': '0', 'aria-valuemax': '100' });
        element.append(bar);
      }
      bar.setAttribute('aria-valuenow', String(m.progress));
      bar.style.setProperty('--p', String(m.progress));
    }
  }
  paint();

  return {
    element,
    /** Yalnız değer (tablo/durum son bilinenle kalır). */
    set(v) {
      this.update({ value: v });
    },
    /** @param {{ value?: string, table?: object|null, status?: object|null, pending?: object|null }} next */
    update(next) {
      ctx = { ...ctx, ...next, value: String(next.value ?? ctx.value ?? '') };
      paint();
    },
    dispose() {},
  };
}
