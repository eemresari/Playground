// lrc.js: LRC ayrıştırma ve satır arama (ADR-0041, F18). SAF: three/DOM/platform yok, girdi metin, çıktı veri.
// Desteklenen: [mm:ss.xx], [mm:ss.xxx], [mm:ss], çok etiketli satır, [offset:±ms], meta etiketleri (atlanır),
// gelişmiş LRC kelime etiketleri <mm:ss.xx> (metinden silinir). Bozuk satır atlanır, fırlatmaz.
// Not: LRC standardında pozitif offset satırları ERKEN gösterir, yani t = t − offset/1000.

const TIME_TAG = /^(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?$/;
const META_TAG = /^([A-Za-z#]+):(.*)$/;
const LEADING_TAGS = /^\s*((?:\[[^\]]*\]\s*)+)/;
const WORD_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;

/**
 * Bir zaman etiketi gövdesini ("01:02.50") saniyeye çevirir; geçersizse null.
 * @param {string} body
 * @returns {number | null}
 */
function parseTime(body) {
  const m = TIME_TAG.exec(body.trim());
  if (!m) return null;
  const sec = Number(m[2]);
  if (sec >= 60) return null;
  const frac = m[3] ? Number(m[3]) / 10 ** m[3].length : 0;
  return Number(m[1]) * 60 + sec + frac;
}

/**
 * LRC metnini ayrıştırır.
 * @param {string} text ham `syncedLyrics` (boş/undefined olabilir)
 * @param {{ plain?: string }} [opts] zamansız söz (yedek)
 * @returns {{ status: 'ready' | 'plain' | 'none', lines: { t: number, text: string }[], plain: string }}
 */
export function parseLrc(text, { plain } = {}) {
  const plainText = typeof plain === 'string' ? plain : '';
  const lines = [];
  let offsetSec = 0;
  if (typeof text === 'string') {
    for (const raw of text.split(/\r\n|\n|\r/)) {
      const lead = LEADING_TAGS.exec(raw);
      if (!lead) continue; // etiketsiz satır: zamansız, senkron sözde yeri yok
      const times = [];
      for (const tag of lead[1].match(/\[[^\]]*\]/g) ?? []) {
        const body = tag.slice(1, -1);
        const t = parseTime(body);
        if (t !== null) { times.push(t); continue; }
        const meta = META_TAG.exec(body);
        if (meta && meta[1].toLowerCase() === 'offset') {
          const ms = Number(meta[2].trim());
          if (Number.isFinite(ms)) offsetSec = ms / 1000;
        }
      }
      if (times.length === 0) continue; // yalnız meta etiketi ya da bozuk etiket
      const body = raw.slice(lead[0].length).replace(WORD_TAG, '').trim();
      for (const t of times) lines.push({ t, text: body });
    }
  }
  for (const l of lines) l.t = Math.max(0, l.t - offsetSec);
  // Kararlı sıralama: eşit t'de dosya sırası korunur.
  const sorted = lines.map((l, i) => ({ l, i })).sort((a, b) => a.l.t - b.l.t || a.i - b.i).map((x) => x.l);
  const status = sorted.length > 0 ? 'ready' : plainText.trim() ? 'plain' : 'none';
  return { status, lines: sorted, plain: plainText };
}

/**
 * Zaman t'de etkin satırın indeksi: son `lines[i].t <= t`. t ilk satırdan önceyse -1. İkili arama.
 * @param {{ t: number }[]} lines t'ye göre artan
 * @param {number} t saniye
 * @returns {number}
 */
export function lineAt(lines, t) {
  let lo = 0;
  let hi = lines.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].t <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
  }
  return ans;
}
