// topbar-model.js: üst çubuğun saf görünüm mantığı (F14a T5, ADR-0035 §1). DOM yok, Vitest ile sınanır.
// Mod grubu Kurulum / Sahne / Canlı: Kurulum = sihirbaz açık · Canlı = sahne modu (workspace.sceneMode) · Sahne = geri kalan.
// Cihaz metni düz metindir; renk yalnız sorunda: tone 'warn' | 'danger' | null (CSS `data-tone`).

/**
 * @param {{ sceneMode: boolean, setupOpen: boolean }} s
 * @returns {{ setup: boolean, scene: boolean, live: boolean }} hangi mod düğmesi `aria-pressed="true"`
 */
export function topbarModeView({ sceneMode, setupOpen }) {
  const setup = Boolean(setupOpen);
  const live = !setup && Boolean(sceneMode);
  return { setup, scene: !setup && !live, live };
}

const CAMERA_TEXT = Object.freeze({ off: 'kapalı', starting: 'başlıyor', running: 'açık', denied: 'izin verilmedi', error: 'hata' });
const AUDIO_TEXT = Object.freeze({ off: 'kapalı', starting: 'başlıyor', running: 'açık', denied: 'izin verilmedi', error: 'hata' });

/**
 * Kamera / Ses metni. `label` (hazır metin, ör. "Ses: Scarlett") yalnız kaynak çalışırken ve mikrofonken gösterilir:
 * kaynak dosyaysa "Ses: Dosya", kapalıyken "Ses: kapalı", sorunda (izin/hata) durum metni ve tone 'danger'.
 * @param {'Kamera'|'Ses'} prefix
 * @param {string} status  off | starting | running | denied | error
 * @param {string | null} [label]  mikrofon açıkken gösterilecek cihaz metni
 * @param {'mic'|'file'|string | null} [source]  ses kaynağı (yalnız Ses)
 * @returns {{ text: string, tone: 'danger' | null }}
 */
export function deviceTextView(prefix, status, label = null, source = null) {
  const names = prefix === 'Kamera' ? CAMERA_TEXT : AUDIO_TEXT;
  const bad = status === 'denied' || status === 'error';
  if (prefix === 'Ses' && source === 'file' && status === 'running') return { text: 'Ses: Dosya', tone: null };
  if (label && status === 'running') return { text: label, tone: null };
  return { text: `${prefix}: ${names[status] ?? status}`, tone: bad ? 'danger' : null };
}

/** fps metni: oran yoksa `— fps`, varsa tam sayı. */
export function fpsText(rate) {
  return rate ? `${Math.round(rate.fps)} fps` : '— fps';
}
