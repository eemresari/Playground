// controls/slider.js: sayı parametresi satırı (tasarım dili Param: etiket, değer DM Mono, 8 px yol, 20 px tutamak).
// Sınıf adları bundle.css ile aynı (st-param, lab, val, st-track, fill, knob, st-bindline); stil T1'de.
//
// F14c: `.st-track` (role=slider) satırın tamamını kaplar; `lab` ve `val` onun üstünde, `pointer-events:none`.
// Etkileşim: GÖRELİ sürükleme (pointer capture): satırın her yerinde basılıp `ui.slider.dragThresholdPx` aşılınca
// değer = başlangıç + kayma/satır genişliği × aralık (mutlak "ize tıkla" modu yok); eşik altı değer değiştirmez.
// Sürükleme tek düzenleme oturumu → tek geri al adımı; ok tuşları `step`, Shift ×
// çarpan, PageUp/PageDown, Home/End (WAI-ARIA slider); art arda basışlar `keySessionMs` içinde tek adım; değere çift
// tık ya da Enter → yazarak girme (Enter onaylar, Esc vazgeçer). Kontrol store'u bilmez: `onCommit(değer, anahtar)`.
//
// Bağlı satırda (setBound) dolgu ve değer metni ÇÖZÜLMÜŞ değeri (setLive) gösterir; tutamak ve aria-valuenow taban
// değerdir (ADR-0019 §1: taban kontrolden düzenlenir, sinyal canlıyken çıktı değişmez).
import { el, uniqueId } from '../dom.js';
import { createEditSession, dragToValue, formatValue, keyToValue, parseParamInput, valueToPos } from '../params.js';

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
  let dragging = false; // eşik aşıldı, değer sürükleniyor (düzenleme oturumu açık)
  let press = null; // pointerdown sonrası, eşik aşılana dek: { id, x, start, w }
  let typing = null; // yazma kutusu
  const last = { text: '', fill: '', knob: '', now: '', vtext: '' };

  const labId = uniqueId('param');
  const lab = el('span', { className: 'lab', id: labId, textContent: label });
  const val = el('span', { className: 'val' });
  const fill = el('i', { className: 'fill' });
  const knob = el('i', { className: 'knob' });
  const track = el(
    'div',
    {
      className: 'st-track',
      role: 'slider',
      tabIndex: 0,
      'aria-label': label,
      title: 'Sürükle; yazarak girmek için çift tıkla',
      'aria-valuemin': spec.min,
      'aria-valuemax': spec.max,
      'aria-orientation': 'horizontal',
    },
    fill,
    knob,
  );
  // DOM sırası: iz önce (arkada), etiket/değer üstünde ama tıklamayı geçirir (CSS)
  const bindline = el('div', { className: 'st-bindline' });
  const element = el('div', { className: 'st-param', dataset: { param: key, kind: 'number' } }, track, lab, val, bindline);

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
  function dragTo(e) {
    commit(dragToValue(spec, press.start, (e.clientX - press.x) / press.w, slider), session.key);
  }
  const endDrag = () => {
    press = null;
    if (!dragging) return;
    dragging = false;
    session.end();
    element.classList.remove('is-dragging');
  };
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    track.focus();
    const w = track.getBoundingClientRect().width;
    if (!(w > 0)) return;
    track.setPointerCapture?.(e.pointerId);
    press = { id: e.pointerId, x: e.clientX, start: base, w };
  });
  track.addEventListener('pointermove', (e) => {
    if (!press) return;
    if (!dragging) {
      if (Math.abs(e.clientX - press.x) < slider.dragThresholdPx) return; // eşik altı: değer değişmez
      dragging = true;
      element.classList.add('is-dragging');
      session.begin();
    }
    dragTo(e);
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
  track.addEventListener('dblclick', startTyping); // val pointer-events:none, çift tık satırın her yerinde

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
    /** Bağ rengi: tasarım dili tokenı (Inspector tek renk `signal` verir) ya da null (bağsız). */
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
