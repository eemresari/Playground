// layout.js: Metin operatörünün saf yardımcıları (Node'da çalışır; three/DOM yok).
// Glif yerleşimi three-msdf-text-utils'te (MSDFTextGeometry); burada yalnız metin temizliği, eksik karakter
// listesi ve yerleşim ölçülerinden çıkan çapa (anchor) hesabı.

/** Atlasta (BMFont JSON) bulunan kod noktaları. */
export function atlasCodes(font) {
  return new Set(font.chars.map((c) => c.id));
}

/**
 * Metni atlasa göre temizler: CRLF → LF, `\n` korunur, atlasta olmayan karakterler çıkarılır.
 * Boşluk ve sekme atlasta yoksa bile korunur (yerleşim motoru yedek glif kullanır).
 * @param {string} text
 * @param {Set<number>} codes
 * @returns {{ text: string, missing: string[] }}
 */
export function sanitizeText(text, codes) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n');
  let out = '';
  const missing = new Set();
  for (const ch of src) {
    const cp = ch.codePointAt(0);
    if (ch === '\n' || ch === ' ' || ch === '\t' || codes.has(cp)) out += ch;
    else missing.add(ch);
  }
  return { text: out, missing: [...missing] };
}

/**
 * Yerleşim ölçülerinden (px, atlas birimi) çapa: x'te hizaya göre, y'de metin bloğunun ortası.
 * Geometri koordinatı: y aşağı, ilk satırın üstü -height. Blok = satır sayısı x satır yüksekliği.
 * @param {{ width: number, height: number, lineHeight: number, linesTotal: number }} layout
 * @param {'left'|'center'|'right'} align
 * @returns {{ ax: number, cy: number }}
 */
export function anchorOf(layout, align) {
  const ax = align === 'left' ? 0 : align === 'right' ? layout.width : layout.width / 2;
  const cy = -layout.height + (layout.linesTotal * layout.lineHeight) / 2;
  return { ax, cy };
}
