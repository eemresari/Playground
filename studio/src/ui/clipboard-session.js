// clipboard-session.js: uygulama içi pano belleği ve durum iletileri (F19c C3, ADR-0043). Saf: DOM/store yok.
//
// Pano modül düzeyinde tek bellektir: `store.load` / proje değişimi onu SİLMEZ (projeler arası kopyala-yapıştır). Pano düz JSON
// (`core/graph/clipboard.js copyNodes` çıktısı); sayaç aynı panodan art arda yapıştırmada ofseti büyütür, yeni kopyalamada sıfırlanır.

let pano = null;
let pasteCount = 0;

export const clipboardSession = Object.freeze({
  /** Yeni pano (kopyalama): sayaç sıfırlanır. `null` panoyu boşaltır. */
  set(payload) {
    pano = payload ?? null;
    pasteCount = 0;
  },
  get() {
    return pano;
  },
  /** Bir sonraki yapıştırmanın sırası (1, 2, ...); her çağrıda artar. */
  nextPaste() {
    pasteCount += 1;
    return pasteCount;
  },
  /** Başarısız/boş yapıştırmada sayacı geri al (ofset boşuna büyümesin). */
  undoPaste() {
    pasteCount = Math.max(0, pasteCount - 1);
  },
  clear() {
    pano = null;
    pasteCount = 0;
  },
});

/**
 * Yapıştırma/çoğaltma sonrası durum iletisi: "Yapıştırıldı: Ad · 2 bağ atlandı · efekt hedefi sıfırlandı".
 * @param {'Kopyalandı'|'Yapıştırıldı'|'Çoğaltıldı'} verb
 * @param {string} name
 * @param {{ ids?: string[], skippedNodes?: number, skippedConnections?: number, targetsReset?: number|boolean }} [result]
 */
export function clipboardMessage(verb, name, result = {}) {
  const extra = result.ids && result.ids.length > 1 ? ` (+${result.ids.length - 1})` : '';
  const parts = [`${verb}: ${name}${extra}`];
  if (result.skippedNodes > 0) parts.push(`${result.skippedNodes} nesne atlandı`);
  if (result.skippedConnections > 0) parts.push(`${result.skippedConnections} bağ atlandı`);
  if (result.targetsReset) parts.push('efekt hedefi sıfırlandı');
  return parts.join(' · ');
}
