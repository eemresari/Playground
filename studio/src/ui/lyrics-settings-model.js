// lyrics-settings-model.js: Ayarlar "Lirik" kutusunun saf mantığı (F18a T8, ADR-0041). DOM yok; Vitest ile test edilir.
// statusText: sağlayıcı durum kodu → Türkçe metin. parseOffset: "Zaman kaydırma" alanı → ms. cacheText: önbellek özeti.

const STATUS_TEXT = Object.freeze({
  off: 'Kapalı',
  idle: 'Lirik kullanan düğüm yok',
  notRunning: 'Spotify kapalı',
  denied: 'İzin verilmedi (Sistem Ayarları › Gizlilik › Otomasyon)',
  unsupported: 'Bu sistemde desteklenmiyor',
  none: 'Bu şarkının sözleri bulunamadı',
  instrumental: 'Enstrümantal',
  plain: 'Sözler zamansız',
  ready: 'Hazır',
  offline: 'Çevrimdışı (önbellek)',
  error: 'Okunamadı',
});

/** @param {string} code lyrics.status @returns {string} bilinmeyen kod 'Okunamadı' */
export function statusText(code) {
  return STATUS_TEXT[code] ?? STATUS_TEXT.error;
}

const NUM = /^[+-]?\d+(?:[.,]\d+)?$/;

/**
 * "Zaman kaydırma" metnini ms'ye çevirir: ondalık virgül/nokta, adıma yuvarlama, aralık denetimi (kırpmaz, reddeder).
 * @param {string} text
 * @param {{ min: number, max: number, step: number } | { inputs?: { lyrics?: { offsetMs?: object } } }} config offsetMs aralığı ya da tüm config
 * @returns {{ ok: true, value: number } | { ok: false, message: string }}
 */
export function parseOffset(text, config) {
  const r = config?.inputs?.lyrics?.offsetMs ?? config;
  const { min, max, step } = r;
  const s = String(text ?? '').trim();
  if (!NUM.test(s)) return { ok: false, message: 'Sayı gir (ms), örn. 150 ya da -200' };
  const n = Number(s.replace(',', '.'));
  if (n < min || n > max) return { ok: false, message: `${min} ile ${max} ms arasında olmalı` };
  const value = Math.round(n / step) * step + 0; // +0: -0 → 0
  return { ok: true, value: Math.min(max, Math.max(min, value)) };
}

function bytesText(bytes) {
  const b = Math.max(0, Number(bytes) || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${Math.round(b / 1024).toLocaleString('tr-TR')} KB`;
  return `${(b / (1024 * 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
}

/** @param {{ files: number, bytes: number } | null | undefined} info @returns {string} "12 şarkı · 340 KB" */
export function cacheText(info) {
  if (!info) return 'Önbellek okunamadı';
  const files = Math.max(0, Number(info.files) || 0);
  if (files === 0) return 'Önbellek boş';
  return `${files.toLocaleString('tr-TR')} şarkı · ${bytesText(info.bytes)}`;
}
