// topbar-model.js: üst çubuğun saf görünüm mantığı (F14a T5, ADR-0035 §1). DOM yok, Vitest ile sınanır.
// Mod grubu Kurulum / Sahne / Canlı: Kurulum = sihirbaz açık · Canlı = sahne modu (workspace.sceneMode) · Sahne = geri kalan.
// Cihaz metni düz metindir; renk yalnız sorunda: tone 'warn' | 'danger' | null (CSS `data-tone`).

import { sanitizeName } from './outliner-model.js';

/**
 * @param {{ sceneMode: boolean, setupOpen: boolean }} s
 * @returns {{ setup: boolean, scene: boolean, live: boolean }} hangi mod düğmesi `aria-pressed="true"`
 */
export function topbarModeView({ sceneMode, setupOpen }) {
  const setup = Boolean(setupOpen);
  const live = !setup && Boolean(sceneMode);
  return { setup, scene: !setup && !live, live };
}

/**
 * Canlı'dan çıkış düğmesinin (`.scene-exit`) görünürlüğü. Sahne modu dışında `hidden` (DOM'da gizli).
 * Sahne modunda: hiç fare hareketi yoksa (`lastMoveAt` null) `faded` (görünmez, tıklanamaz); hareketten beri `hideMs`
 * dolduysa (>=) `faded`; fare düğmenin üstündeyken (`hover`) hareket ne kadar eski olursa olsun sönmez.
 * @param {{ sceneMode: boolean, lastMoveAt: number | null, now: number, hideMs: number, hover?: boolean }} s
 * @returns {{ hidden: boolean, faded: boolean }}
 */
export function sceneExitView({ sceneMode, lastMoveAt, now, hideMs, hover = false }) {
  if (!sceneMode) return { hidden: true, faded: true };
  if (hover) return { hidden: false, faded: false };
  if (lastMoveAt == null) return { hidden: false, faded: true };
  return { hidden: false, faded: now - lastMoveAt >= hideMs };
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
 * @param {boolean} [silent]  mikrofon açık ama sinyal gelmiyor → "<cihaz> · sinyal yok" (ADR-0044)
 * @returns {{ text: string, tone: 'danger' | null }}
 */
export function deviceTextView(prefix, status, label = null, source = null, silent = false) {
  const names = prefix === 'Kamera' ? CAMERA_TEXT : AUDIO_TEXT;
  const bad = status === 'denied' || status === 'error';
  if (prefix === 'Ses' && source === 'file' && status === 'running') return { text: 'Ses: Dosya', tone: null };
  if (label && status === 'running') return { text: silent ? `${label} · sinyal yok` : label, tone: null };
  return { text: `${prefix}: ${names[status] ?? status}`, tone: bad ? 'danger' : null };
}

/**
 * Üst çubuk kamera düğmesi: tıklayınca ne olur. Açıkken/başlarken kapatır, kapalı ya da sorunluyken (izin/hata) açmayı dener
 * (kayıtlı aygıt). Kamera kendiliğinden açılmaz (ADR-0021); bu düğme kullanıcı eylemidir.
 * @param {string} status  off | starting | running | denied | error
 * @returns {{ action: 'start' | 'stop', title: string, pressed: boolean }}
 */
export function cameraToggleView(status) {
  const on = status === 'running' || status === 'starting';
  return on
    ? { action: 'stop', title: 'Kamerayı kapat', pressed: true }
    : { action: 'start', title: status === 'off' ? 'Kamerayı aç' : 'Kamerayı yeniden dene', pressed: false };
}

/** fps metni: oran yoksa `— fps`, varsa tam sayı. */
export function fpsText(rate) {
  return rate ? `${Math.round(rate.fps)} fps` : '— fps';
}

/**
 * Proje adı düzenleme girdisi → komuta gidecek ad ya da null (vazgeç). Boşluklar kırpılıp tekilleştirilir, `maxLength`
 * kod noktasına kırpılır; boşsa ya da mevcut adla aynıysa null (komut gönderilmez).
 * @param {string} raw @param {string} current @param {number} maxLength
 * @returns {string | null}
 */
export function projectRenameValue(raw, current, maxLength) {
  const name = sanitizeName(raw, maxLength);
  return name && name !== current ? name : null;
}
