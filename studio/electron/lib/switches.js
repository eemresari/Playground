// switches.js — Chromium anahtar listesi ayrıştırma (saf). Kabuk config'teki anahtarlara ek olarak test/spike
// ortam değişkeninden (STUDIO_E2E_SWITCHES) gelenleri app.commandLine.appendSwitch'e uygun biçime çevirir.
// legacy/app/electron/lib/switches.js'ten kopyalandı (ADR-0016 §2: içe aktarma yok), davranış aynı.

/**
 * "--ad=değer --ad2" ya da JSON dizi (yolda boşluk varsa) → [[ad, değer?], ...]. Boş/tanımsız → [].
 * @param {string|undefined} text
 * @returns {Array<[string, string?]>}
 */
export function parseSwitches(text) {
  const s = (text ?? '').trim();
  if (!s) return [];
  const items = s.startsWith('[') ? JSON.parse(s) : s.split(/\s+/);
  return items
    .map((item) => String(item).trim().replace(/^-+/, ''))
    .filter(Boolean)
    .map((item) => {
      const i = item.indexOf('=');
      return i < 0 ? [item] : [item.slice(0, i), item.slice(i + 1)];
    });
}
