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

/**
 * Büyük/küçük harf yerel ayarı: `setting` 'auto' ise metin Türkçe'ye özgü harf içeriyorsa 'tr', değilse `undefined`
 * (genel kural: İngilizce "infinity" → "INFINITY"). Başka bir değer olduğu gibi döner.
 * @param {string} text
 * @param {string} setting
 * @param {string} turkishLetters
 * @returns {string | undefined}
 */
export function resolveLocale(text, setting, turkishLetters) {
  if (setting !== 'auto') return setting;
  const s = String(text ?? '');
  for (const ch of s) if (turkishLetters.includes(ch)) return 'tr';
  return undefined;
}

/**
 * Büyük/küçük harf dönüşümü (Türkçe yerel ayar: i→İ, ı→I, I→ı, İ→i).
 * @param {string} text
 * @param {'asis'|'upper'|'lower'} mode
 * @param {string} [locale] yoksa (undefined) genel kural; Türkçe için 'tr' ver (`resolveLocale`)
 */
export function applyCase(text, mode, locale) {
  const s = String(text ?? '');
  if (mode === 'upper') return s.toLocaleUpperCase(locale);
  if (mode === 'lower') return s.toLocaleLowerCase(locale);
  return s;
}

/**
 * Metni kelime sınırlarında satırlara böler (kelime ASLA bölünmez). `maxChars`/`maxWords` 0 = kapalı; ikisi
 * açıksa her satır ikisini de sağlar (en kısıtlayıcı kazanır). Tek kelime `maxChars`'tan uzunsa kendi satırında
 * taşar. Açgözlü doldurur; paragrafın (mevcut `\n` ile ayrılmış) son satırında tek kelime kalacaksa önceki
 * satırdan (≥ 3 kelimeliyse) bir kelime alıp dengeler: "a b c d e", maxWords 3 → "a b c\nd e". Her paragraf ayrı
 * sarılır, boş satırlar korunur, kelimeler arası boşluk tek boşluğa iner; satır başı/sonu boşluk kalmaz.
 * @param {string} text
 * @param {{ maxChars?: number, maxWords?: number }} [opts]
 * @returns {string}
 */
export function wrapWords(text, { maxChars = 0, maxWords = 0 } = {}) {
  const src = String(text ?? '').replace(/\r\n?/g, '\n');
  const mc = maxChars > 0 ? Math.floor(maxChars) : 0;
  const mw = maxWords > 0 ? Math.floor(maxWords) : 0;
  if (!mc && !mw) return src;
  const len = (ws) => ws.reduce((n, w) => n + [...w].length, 0) + Math.max(0, ws.length - 1);
  const fits = (ws) => ws.length <= 1 || ((!mw || ws.length <= mw) && (!mc || len(ws) <= mc));
  return src
    .split('\n')
    .map((para) => {
      const words = para.split(/\s+/).filter(Boolean);
      const lines = [];
      let cur = [];
      for (const w of words) {
        if (cur.length && !fits([...cur, w])) {
          lines.push(cur);
          cur = [];
        }
        cur.push(w);
      }
      if (cur.length) lines.push(cur);
      const n = lines.length;
      if (n > 1 && lines[n - 1].length === 1 && lines[n - 2].length >= 3) {
        const moved = lines[n - 2][lines[n - 2].length - 1];
        const last = [moved, lines[n - 1][0]];
        if (fits(last)) {
          lines[n - 2] = lines[n - 2].slice(0, -1);
          lines[n - 1] = last;
        }
      }
      return lines.map((l) => l.join(' ')).join('\n');
    })
    .join('\n');
}

/**
 * Kelime sonuna kadar görünür glif sayıları (kümülatif): "ab cd" → [2, 4]. `drawRange(0, 6·n)` için.
 * Boşluk/sekme/`\n` glif üretmez (atlasta genişlik·yükseklik = 0, MSDFTextGeometry süzer), sayılmaz; quad sırası
 * metin sırasıdır. ÖNEMLİ: `sanitizeText` SONRASI metinle çağrılmalı (atlasta olmayan karakter çıkarıldıysa
 * sayım ona göre); yoksa sayılar geometrideki glif sayısıyla uyuşmaz.
 * @param {string} text
 * @returns {number[]}
 */
export function wordGlyphCounts(text) {
  const out = [];
  let n = 0;
  let inWord = false;
  for (const ch of String(text ?? '')) {
    if (/\s/.test(ch)) {
      if (inWord) out.push(n);
      inWord = false;
    } else {
      n++;
      inWord = true;
    }
  }
  if (inWord) out.push(n);
  return out;
}

/**
 * Sağlayıcıyla aynı bölmeyle (`/\s+/`, boşlar atılır) kelime sonu kümülatif glif sayıları. Her token ayrı
 * `sanitize` edilir (atlasta olmayan karakter çıkar); tamamen silinen token önceki kümülatif değeri tekrar eder,
 * böylece sonuç uzunluğu daima sağlayıcının kelime sayısına eşittir ("♪ la la" → [0, 2, 4]).
 * @param {string} text case + sarma sonrası, sanitize ÖNCESİ metin
 * @param {(token: string) => string} sanitize token → atlas temizlenmiş token
 * @returns {number[]}
 */
export function wordGlyphCountsByToken(text, sanitize) {
  const out = [];
  let n = 0;
  for (const tok of String(text ?? '').split(/\s+/)) {
    if (!tok) continue;
    for (const ch of sanitize(tok)) if (!/\s/.test(ch)) n++;
    out.push(n);
  }
  return out;
}
