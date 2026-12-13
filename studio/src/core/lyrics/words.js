// words.js: satır içi kelime zamanlaması (ADR-0041 §7, F18). SAF: three/DOM/platform yok.
// Satır [start, end) aralığı kelimelere ağırlıkla (ünlü grubu × syllableWeight + karakter × charWeight) bölünür.
// Sayılar çağıranın verdiği opts'tan gelir (config.inputs.lyrics); burada sabit yok.

const VOWELS = /[aeıioöuüyâêîôûáàäãåéèëíìïóòõúùý]+/g;
const NON_LETTER = /[^\p{L}\p{N}]/gu;

/**
 * Kelimenin hece sayısı ≈ ünlü grubu sayısı (Türkçe ve İngilizce y dahil); en az 1. Noktalama yok sayılır.
 * @param {string} word
 * @returns {number}
 */
export function syllables(word) {
  const clean = String(word).replace(NON_LETTER, '').toLocaleLowerCase('tr');
  const groups = clean.match(VOWELS);
  return Math.max(1, groups ? groups.length : 0);
}

/**
 * Satır metnini kelimelere böler ve her kelimeye [t0, t1) verir.
 * end = nextStart == null ? min(trackEnd ?? start+maxLineSec, start+maxLineSec) : min(nextStart − pad, start+maxLineSec);
 * end ≤ start ise end = start + minWordSec × kelimeSayısı. Süreler toplamı end − start, hepsi > 0, t0 artan.
 * @param {string} text
 * @param {number} start satır başı (sn)
 * @param {number | null | undefined} nextStart sonraki satır başı (sn) ya da yok
 * @param {{ pad: number, maxLineSec: number, minWordSec: number, syllableWeight: number, charWeight: number, trackEnd?: number | null }} opts
 * @returns {{ word: string, t0: number, t1: number }[]}
 */
export function wordSpans(text, start, nextStart, opts) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const { pad, maxLineSec, minWordSec, syllableWeight, charWeight, trackEnd } = opts;
  const cap = start + maxLineSec;
  let end = nextStart == null ? Math.min(trackEnd ?? cap, cap) : Math.min(nextStart - pad, cap);
  if (!(end > start)) end = start + minWordSec * words.length;
  const weights = words.map((w) => {
    const chars = w.replace(NON_LETTER, '').length || w.length;
    return Math.max(1e-6, syllables(w) * syllableWeight + chars * charWeight);
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const total = end - start;
  const spans = [];
  let acc = 0;
  for (let i = 0; i < words.length; i++) {
    const t0 = start + (total * acc) / sum;
    acc += weights[i];
    const t1 = i === words.length - 1 ? end : start + (total * acc) / sum;
    spans.push({ word: words[i], t0, t1 });
  }
  return spans;
}

/**
 * t anında görünen kelime sayısı (0..n): t0 ≤ t olan kelimeler. t arttıkça azalmaz.
 * @param {{ t0: number }[]} spans
 * @param {number} t
 * @returns {number}
 */
export function wordsShownAt(spans, t) {
  let lo = 0;
  let hi = spans.length;
  while (lo < hi) { // ilk t0 > t olan indeks
    const mid = (lo + hi) >> 1;
    if (spans[mid].t0 <= t) lo = mid + 1; else hi = mid;
  }
  return lo;
}
