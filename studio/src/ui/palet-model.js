// palet-model.js: Palet operatörünün Inspector bölümünün saf modeli (DOM yok, Vitest ile sınanır; ADR-0037 §1, §6).
// Ön ayar seçimi `node.setParams` ile tek komut (tek geri al adımı): `count` ön ayar uzunluğuna, `c1..cN` ön ayar renklerine.
// "Özel": renkler hiçbir ön ayarla örtüşmüyorsa seçici bunu gösterir (onAyar parametresi son seçimi tutar, görünüm renklerden türer).
import { paletConfig } from '../operators/palet/config.js';

/** Ön ayar seçicisinde hiçbir ön ayara uymayan renk dizisinin değeri (parametre değeri değildir; yazılmaz). */
export const CUSTOM_PRESET = '__ozel';

const colorKey = (i) => `c${i + 1}`;

/** Ön ayar seçenekleri: ["Özel" (renkler elle değiştiyse), ...ön ayarlar]. Özel her zaman ilk sırada. */
export const presetOptions = (presets = paletConfig.presets) => [
  { value: CUSTOM_PRESET, label: 'Özel' },
  ...presets.map((p) => ({ value: p.id, label: p.name })),
];

/**
 * Ön ayarı uygulayan `node.setParams` değerleri: `count`, `c1..cN` ('#rrggbb'), `onAyar`. Ön ayar sayısı [min, max]'a kırpılır.
 * @param {{ id: string, colors: number[] }} preset
 * @param {{ hex(n: number): string, ranges: { count: { min: number, max: number } } }} [C]
 * @returns {Record<string, string|number>}
 */
export function presetValues(preset, C = paletConfig) {
  const { min, max } = C.ranges.count;
  const n = Math.min(max, Math.max(min, preset.colors.length));
  const values = { count: n, onAyar: preset.id };
  for (let i = 0; i < n; i++) values[colorKey(i)] = C.hex(preset.colors[i]);
  return values;
}

/** `node.setParams` komutu ya da (bilinmeyen ön ayar kimliği) null. */
export function presetCommand(nodeId, presetId, C = paletConfig) {
  const preset = C.presets.find((p) => p.id === presetId);
  return preset ? { type: 'node.setParams', id: nodeId, values: presetValues(preset, C) } : null;
}

/** Etkin renkler: `c1..c<count>` ('#rrggbb', küçük harf); count [min, max]'a kırpılır. */
export function activeColors(params, C = paletConfig) {
  const { min, max } = C.ranges.count;
  const raw = params?.count;
  const n = Number.isInteger(raw) ? Math.min(max, Math.max(min, raw)) : C.defaults.count;
  const out = [];
  for (let i = 0; i < n; i++) out.push(String(params?.[colorKey(i)] ?? C.hex(0)).toLowerCase());
  return out;
}

/** Mevcut renk/sayı bir ön ayarla örtüşüyorsa kimliği, yoksa CUSTOM_PRESET. */
export function matchPreset(params, C = paletConfig) {
  const now = activeColors(params, C);
  for (const p of C.presets) {
    if (p.colors.length === now.length && p.colors.every((c, i) => C.hex(c) === now[i])) return p.id;
  }
  return CUSTOM_PRESET;
}

/** Yuva `index` (0 tabanlı) etkin mi: count dışı yuvalar gizlenir (veri silinmez). */
export const slotVisible = (params, index, C = paletConfig) => index < activeColors(params, C).length;
