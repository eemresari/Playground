// panel-layout-model.js: esnek panel düzeni durumu (F14b, ADR-0035). Saf, DOM'suz; import yalnız config.
// Durum: { side: 'right'|'left', width, hidden, preset: 'dengeli'|'genis'|'ayar'|'odak'|null, strip }.
//   side: Inspector sütununun tarafı · width: sütun genişliği (px, kıstırılı; gizliyken de korunur) ·
//   hidden: sütun gizli mi · strip: sinyal şeridi görünür mü · preset: durumun eşleştiği hazır düzen (yoksa null).
// Hazır düzenler `config.ui.layout.panel.presets` (kaynak: docs/design/kaynak/v3/tokens.json `hazirDuzen`); width 0 = sütun gizli.
// Tüm fonksiyonlar saf: girdiyi değiştirmez, yeni nesne döner.

import { config } from '../config.js';

const cfg = () => config.ui.layout.panel;

/** Hazır düzen kimlikleri (config sırası). */
export const PRESET_IDS = Object.freeze(Object.keys(cfg().presets));

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const SIDES = ['right', 'left'];

/** Genişliği [minWidth, maxWidth] aralığına kıstırır; sayı değilse varsayılan genişlik. */
export function clampWidth(w) {
  const { minWidth, maxWidth, defaultWidth } = cfg();
  const n = typeof w === 'number' ? w : Number.NaN;
  if (!Number.isFinite(n)) return defaultWidth;
  return Math.min(maxWidth, Math.max(minWidth, Math.round(n)));
}

/** Durum hangi hazır düzene eşit? Hiçbiri değilse null. */
export function detectPreset(state) {
  for (const [id, p] of Object.entries(cfg().presets)) {
    if (p.width === 0) {
      if (state.hidden && state.strip === p.strip) return id;
    } else if (!state.hidden && state.width === p.width && state.strip === p.strip) return id;
  }
  return null;
}

const withPreset = (state) => ({ ...state, preset: detectPreset(state) });

/** Varsayılan durum (Dengeli). */
export function defaultPanelState() {
  const c = cfg();
  return withPreset({ side: c.defaultSide, width: clampWidth(c.defaultWidth), hidden: false, strip: true });
}

/** Sütun tarafını değiştirir ('right' | 'left'; geçersizse durum aynen kalır). */
export function setSide(state, side) {
  return SIDES.includes(side) ? { ...state, side } : { ...state };
}

/** Genişliği kıstırarak ayarlar, preset'i yeniden saptar. */
export function setWidth(state, w) {
  return withPreset({ ...state, width: clampWidth(w) });
}

/** Sütunu gizler/gösterir; genişlik korunur (geri açınca aynı). */
export function toggleHidden(state) {
  return withPreset({ ...state, hidden: !state.hidden });
}

/** Hazır düzeni uygular. Bilinmeyen kimlik → durum aynen. Odak'ta genişlik korunur. */
export function applyPreset(state, id) {
  const p = cfg().presets[id];
  if (!p) return { ...state };
  const hidden = p.width === 0;
  return withPreset({ ...state, width: hidden ? state.width : clampWidth(p.width), hidden, strip: p.strip });
}

/** Kayıtlı değeri (nesne ya da JSON metni) duruma çevirir; bozuk/eksik alan alan varsayılana düşer. */
export function parsePanelState(raw) {
  let v = raw;
  if (typeof v === 'string') {
    try {
      v = JSON.parse(v);
    } catch {
      return defaultPanelState();
    }
  }
  const d = defaultPanelState();
  if (!isObj(v)) return d;
  return withPreset({
    side: SIDES.includes(v.side) ? v.side : d.side,
    width: clampWidth(v.width),
    hidden: typeof v.hidden === 'boolean' ? v.hidden : d.hidden,
    strip: typeof v.strip === 'boolean' ? v.strip : d.strip,
  });
}

/** Kalıcı biçim (preset türetilir, yazılmaz). */
export function serializePanelState(state) {
  const { side, width, hidden, strip } = state;
  return { side, width, hidden, strip };
}

/** Hazır düzen menü etiketleri (kimlik → görünen ad; sayılar config'te, yalnız metin burada). */
export const PRESET_LABELS = Object.freeze({ dengeli: 'Dengeli', genis: 'Geniş', ayar: 'Ayar', odak: 'Odak' });

/**
 * Önizleme araç çubuğunun "Düzen" menüsü öğeleri (saf; DOM `ui/layout-menu.js`). Eylemler `onLayoutAction` olaylarıdır:
 * `{type:'preset', id}` · `{type:'side', side}` · `{type:'toggleColumn'}`. Etkin taraftaki "al" maddesi disabled; gizliyken
 * "Paneli gizle" metni "Paneli göster" olur.
 * @param {{ preset?: string|null, side?: 'left'|'right', columnHidden?: boolean }} [state]
 */
export function layoutMenuItems({ preset = null, side = 'right', columnHidden = false } = {}) {
  const items = PRESET_IDS.map((id) => ({
    kind: 'preset',
    id,
    label: PRESET_LABELS[id] ?? id,
    checked: id === preset,
    disabled: false,
    action: { type: 'preset', id },
  }));
  items.push({ kind: 'separator' });
  for (const [s, label] of [['left', 'Paneli sola al'], ['right', 'Paneli sağa al']]) {
    items.push({ kind: 'side', side: s, label, checked: false, disabled: s === side, action: { type: 'side', side: s } });
  }
  items.push({ kind: 'toggle', label: columnHidden ? 'Paneli göster' : 'Paneli gizle', hint: '⌘\\', checked: false, disabled: false, action: { type: 'toggleColumn' } });
  return items;
}
