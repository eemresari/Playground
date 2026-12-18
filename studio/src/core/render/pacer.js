// pacer.js: render döngüsü kare hızı sınırı (saf; three/DOM yok). 2026-12-17 ölçümü: 120 Hz Retina ekranda iki pencereye
// 120 kare/s çizim GPU'yu MediaPipe worker'ıyla paylaşıyor, ağır beden efektinde vision 30 → 9 Hz düşüyordu. Kamera 30,
// projektör 60 Hz olduğundan fazlası görünmez. Sayılar config.render (maxFps, paceSlackMs).

/**
 * @param {{ maxFps?: number, paceSlackMs?: number }} cfg  maxFps 0/yok = sınır yok
 * @returns {{ tick: (t: number) => boolean, reset: () => void }}  tick(t ms): bu rAF'ta çizilsin mi
 */
export function createFramePacer(cfg) {
  let at = 0;
  return {
    tick(t) {
      const cap = cfg.maxFps;
      if (!(cap > 0)) return true;
      const interval = 1000 / cap;
      const slack = cfg.paceSlackMs ?? 0;
      if (at && t - at < interval - slack) return false;
      // Faz korunur (144 Hz'de ortalama ~60), ama `at` t'yi geçmez (60,5 Hz ekranda kare atlanmaz); uzun duraklamadan sonra sıfırlanır
      at = !at || t - at > 2 * interval ? t : Math.min(at + interval, t);
      return true;
    },
    reset() {
      at = 0;
    },
  };
}
