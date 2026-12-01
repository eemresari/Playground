// controls/slider.js: sayı parametresi satırı (tasarım dili Param: etiket, değer DM Mono, 8 px yol, 20 px tutamak).
// Sınıf adları bundle.css ile aynı (st-param, lab, val, st-track, fill, knob, st-bindline); stil T1'de.
//
// Etkileşim: sürükleme (pointer capture) tek düzenleme oturumu → tek geri al adımı; ok tuşları `step`, Shift ×
// çarpan, PageUp/PageDown, Home/End (WAI-ARIA slider); art arda basışlar `keySessionMs` içinde tek adım; değere çift
// tık ya da Enter → yazarak girme (Enter onaylar, Esc vazgeçer). Kontrol store'u bilmez: `onCommit(değer, anahtar)`.
//
// Bağlı satırda (setBound) dolgu ve değer metni ÇÖZÜLMÜŞ değeri (setLive) gösterir; tutamak ve aria-valuenow taban
// değerdir (ADR-0019 §1: taban kontrolden düzenlenir, sinyal canlıyken çıktı değişmez).
import { el, uniqueId } from '../dom.js';
import { createEditSession, formatValue, keyToValue, parseParamInput, posToValue, valueToPos } from '../params.js';

/**
 * @param {object} o
 * @param {string} o.nodeId
 * @param {string} o.key parametre anahtarı
 * @param {object} o.spec sayı belirtimi
 * @param {string} o.label
 * @param {number} o.value taban değer
 * @param {object} o.settings uiSettings(config)
 * @param {(value: number, coalesceKey?: string) => void} o.onCommit
 */
export function createSlider({ nodeId, key, spec, label, value, settings, onCommit }) {
  const slider = settings.slider;
  const session = createEditSession(nodeId, key);
  let base = value;
  let live = null; // çözülmüş değer (bağlıyken) ya da null
  let dragging = false;
  let typing = null; // yazma kutusu
  const last = { text: '', fill: '', knob: '', now: '', vtext: '' };

  const labId = uniqueId('param');
  const lab = el('span', { className: 'lab', id: labId, textContent: label });
  const val = el('span', { className: 'val', title: 'Yazarak girmek için çift tıkla' });
  const fill = el('i', { className: 'fill' });
  const knob = el('i', { className: 'knob' });
  const track = el(
    'div',
    {
      className: 'st-track',
      role: 'slider',
      tabIndex: 0,
      'aria-label': label,
      'aria-valuemin': spec.min,
      'aria-valuemax': spec.max,
      'aria-orientation': 'horizontal',
    },
    fill,
    knob,
  );
  const bindline = el('div', { className: 'st-bindline' });
  const element = el('div', { className: 'st-param', dataset: { param: key, kind: 'number' } }, lab, val, track, bindline);

  function render() {
    const shown = live ?? base;
    const text = formatValue(spec, shown, settings);
    if (text !== last.text && !typing) val.textContent = last.text = text;
    const f = `${(valueToPos(spec, shown) * 100).toFixed(2)}%`;
    if (f !== last.fill) fill.style.width = last.fill = f;
    const k = `${(valueToPos(spec, base) * 100).toFixed(2)}%`;
    if (k !== last.knob) knob.style.left = last.knob = k;
    const now = String(base);
    if (now !== last.now) track.setAttribute('aria-valuenow', (last.now = now));
    const vtext = formatValue(spec, base, settings);
    if (vtext !== last.vtext) track.setAttribute('aria-valuetext', (last.vtext = vtext));
  }

  function commit(v, coalesceKey) {
    if (v === base) return;
    base = v;
    render();
    onCommit(v, coalesceKey);
  }

  // --- sürükleme --------------------------------------------------------------------------------------------------
  function fromPointer(e) {
    const r = track.getBoundingClientRect();
    if (!(r.width > 0)) return;
    commit(posToValue(spec, (e.clientX - r.left) / r.width, slider), session.key);
  }
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    session.end();
    element.classList.remove('is-dragging');
  };
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    track.focus();
    track.setPointerCapture?.(e.pointerId);
    dragging = true;
    element.classList.add('is-dragging');
    session.begin();
    fromPointer(e);
  });
  track.addEventListener('pointermove', (e) => {
    if (dragging) fromPointer(e);
  });
  track.addEventListener('pointerup', endDrag);
  track.addEventListener('pointercancel', endDrag);
  track.addEventListener('lostpointercapture', endDrag);

  // --- klavye -----------------------------------------------------------------------------------------------------
  track.addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey) return; // Cmd/Ctrl+Z vb. kısayollara kalır
    if (e.key === 'Enter') {
      e.preventDefault();
      startTyping();
      return;
    }
    const v = keyToValue(spec, base, e, slider);
    if (v === null) return;
    e.preventDefault();
    if (v === base) return;
    commit(v, session.touch(e.timeStamp, slider.keySessionMs));
  });
  track.addEventListener('blur', () => {
    if (!dragging) session.end();
  });

  // --- yazarak girme ----------------------------------------------------------------------------------------------
  function startTyping() {
    if (typing) return;
    const input = el('input', {
      type: 'text',
      className: 'st-param-input',
      inputMode: 'decimal',
      'aria-label': `${label} değeri`,
      value: formatValue(spec, base, settings, { unit: false }),
    });
    typing = input;
    let done = false;
    const finish = (apply) => {
      if (done) return;
      done = true;
      typing = null;
      if (apply) {
        const p = parseParamInput(spec, input.value);
        if (p.ok) commit(p.value);
      }
      input.replaceWith(val);
      last.text = '';
      render();
      track.focus();
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    val.replaceWith(input);
    input.focus();
    input.select();
  }
  val.addEventListener('dblclick', startTyping);

  render();

  return {
    element,
    track,
    bindline,
    /** Taban değer (store) değişti. Sürükleme sırasında da uygulanır (aynı değer → iş yok). */
    set(v) {
      if (typeof v !== 'number' || v === base) return;
      base = v;
      render();
    },
    /** Çözülmüş değer (bağlıyken her UI karesinde) ya da null (bağ yok / sinyal yok → taban gösterilir). */
    setLive(v) {
      const next = typeof v === 'number' && Number.isFinite(v) ? v : null;
      if (next === live) return;
      live = next;
      render();
    },
    /** Bağ rengi: tasarım dili sinyal tokenı (`sig-lfo`) ya da null (accent). */
    setBound(token) {
      if (token) {
        element.style.setProperty('--c', `var(--${token})`);
        element.dataset.bound = token;
      } else {
        element.style.removeProperty('--c');
        delete element.dataset.bound;
      }
    },
    dispose() {
      endDrag();
    },
  };
}
