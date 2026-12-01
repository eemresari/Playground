// face.js: yüz elipsi türetme ve fail-safe kuralları (ADR-0022). Saf: three/DOM/platform yok, config enjekte edilir
// (`config.safety.vision`). Kamera/projektör dönüşümü ve `safety.setFaceSource` arayüzü core/render/faceSource.js'tedir (T6b).
// legacy/app/src/input/faceTracker.js'ten uyarlandı: poz-lite yüz noktaları (0 burun, 1–6 gözler, 7–8 kulaklar, 9–10 ağız)
// → elips; yumuşatma, tutma, sönme birebir. YENİ (ADR-0022 B): yedek elips (`fallbackEllipse`) ve bayat kuralı (`isStale`).
//
// Uzay: maske/kamera uv'si (u sağa, v aşağı). Merkez uv, yarıçaplar en-boy düzeltilmiş birimde (kare yüksekliği); `aspect` = w/h.
// Yüz bilinmiyorsa kısma yapılmaz ama korumasız kalmamak için: pozdan bulunamazsa `holdMs` sonra gövde sınır kutusundan yedek
// elips üretilir; gövde de yoksa `strength` `fadeStep` ile söner. Bu durum makinesi (yumuşatma, tutma, yedek, sönme) TEK yerde:
// core/render/faceSource.js (stepFaceState). Buradaki durumsuz yardımcılar (elips türetme, yedek elips, test elipsi) ona ve
// main.js'e (kamera uzayı elips) hizmet eder; durumlu `FaceTracker` T9a'da kaldırıldı (çift kaynak, çift hold/fade).

/** Poz-lite yüz noktası dizinleri. */
export const FACE_IDX = Object.freeze([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);

/**
 * @typedef {{ cx: number, cy: number, rx: number, ry: number }} Ellipse
 * @typedef {{ minVisibility: number, minPoints: number, scaleX: number, aspectY: number, centerShiftY: number,
 *   minFromHeight: number, smooth: number, holdMs: number, fadeStep: number, staleMs: number,
 *   fallback: { topFrac: number, widthFrac: number } }} FaceConfig
 */

/** Poz noktalarından yüz elipsi (yumuşatmasız). Yeterli görünür nokta (`minPoints`) yoksa null. */
export function faceEllipseFromLandmarks(landmarks, aspect, cfg) {
  if (!landmarks) return null;
  const pts = FACE_IDX.map((i) => landmarks[i]).filter((p) => p && (p.visibility ?? 1) >= cfg.minVisibility);
  if (pts.length < cfg.minPoints) return null;
  // En-boy düzeltilmiş uzayda (x * aspect) kutu → elips.
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const p of pts) {
    const x = p.x * aspect;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, p.y);
    y1 = Math.max(y1, p.y);
  }
  const nose = landmarks[0] && (landmarks[0].visibility ?? 1) >= cfg.minVisibility ? landmarks[0] : null;
  const cx = nose ? nose.x : (x0 + x1) / 2 / aspect;
  const cy = (nose ? nose.y : (y0 + y1) / 2) + cfg.centerShiftY * (x1 - x0);
  // Noktalar kulaktan kulağa yaklaşık kafa genişliğini verir (profilde daralır → alt sınır yükseklikten).
  const rx = Math.max(((x1 - x0) / 2) * cfg.scaleX, (y1 - y0) * cfg.minFromHeight);
  return { cx, cy, rx, ry: rx * cfg.aspectY };
}

/**
 * YEDEK elips (ADR-0022 B1): gövde sınır kutusunun üst bölgesinden. Merkez: kutu yatay ortası, üstten `topFrac` × kutu yüksekliği
 * aşağıda; yarıçap: `widthFrac` × kutu genişliği (en-boy düzeltilmiş), dikey yarıçap `aspectY` ile (poz elipsiyle aynı oran).
 * @param {{ empty: boolean, x0: number, y0: number, x1: number, y1: number }|null} bbox  maske uzayı [0,1], y aşağı
 */
export function fallbackEllipse(bbox, aspect, cfg) {
  if (!bbox || bbox.empty) return null;
  const w = bbox.x1 - bbox.x0, h = bbox.y1 - bbox.y0;
  if (!(w > 0) || !(h > 0)) return null;
  const rx = cfg.fallback.widthFrac * w * aspect;
  const e = { cx: (bbox.x0 + bbox.x1) / 2, cy: bbox.y0 + cfg.fallback.topFrac * h, rx, ry: rx * cfg.aspectY };
  return [e.cx, e.cy, e.rx, e.ry].every(Number.isFinite) && rx > 0 ? e : null;
}

/** Sentetik silüetin (config.mask.testShape) başına uygun sabit elips. */
export function testEllipse(shape, cfg) {
  const rx = shape.headR * cfg.scaleX;
  return { cx: 0.5, cy: shape.headY, rx, ry: rx * cfg.aspectY };
}

/**
 * Bayat vision (ADR-0022 B2): son kamera karesi/maske `staleMs`'den eski mi? Hiç kare gelmediyse (null/NaN) bayat sayılır
 * (güvenli taraf: gövde ışığı 0). Süreler ms, aynı saat.
 */
export function isStale(lastFrameMs, nowMs, staleMs) {
  if (lastFrameMs == null || !Number.isFinite(lastFrameMs)) return true;
  return nowMs - lastFrameMs > staleMs;
}

/** (u, v) uv'si elipsin (1 + margin) katı içinde mi? `face` geçersizse ya da rx ≤ 0 ise false. */
export function faceContains(face, u, v, aspect, margin = 0) {
  if (!face || !face.valid || !(face.rx > 0) || !(face.ry > 0)) return false;
  const dx = ((u - face.cx) * aspect) / face.rx, dy = (v - face.cy) / face.ry;
  const k = 1 + margin;
  return dx * dx + dy * dy < k * k;
}
