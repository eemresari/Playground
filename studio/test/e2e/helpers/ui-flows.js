// F6a e2e akış yardımcıları (T8b): ortak açılış, çıktı okuma, ölçüm kısayolları. DOM seçicileri helpers/ui.js'te,
// eşikler e2e.config.js `ui` / `objects` bölümünde; burada yalnız akış birleştirme var.
import { e2e } from '../e2e.config.js';
import { readOut } from './scene.js';
import { cropContain, stats, whole } from './pixels.js';
import { createUi, litInRegion, blackCheck } from './ui.js';

const U = e2e.ui;

/** Arayüz e2e'sinin pencere boyutu (K10: 1440×900). */
export const VIEW = U.layout.viewport;
/** Sanal çıktı en-boy oranı (1920×1080); önizleme bu orana "contain" ile yerleşir. */
export const ASPECT = U.position.virtual.w / U.position.virtual.h;

/** Arayüz testleri için açılış: 1440×900 pencere + projektör bağlı. */
export const openUi = (studio, opts = {}) => studio.open({ viewport: VIEW, projector: true, ...opts });

/** Kısa yol: açılmış uygulamadan ui yardımcıları. */
export const uiOf = (s) => createUi(s);

/** Çıktıyı `settle` kare bekledikten sonra okur. Önizleme letterbox'tan arındırılıp 16:9 içeriğe kırpılır. */
export async function readStable(s, which = 'projector', settle = 2) {
  await s.api.frames(settle);
  const img = await readOut(s, which);
  return which === 'preview' ? cropContain(img, ASPECT) : img;
}

/** Dünya kutusu (projektör uzayı) → normalize bölge; çıktının en-boy oranı görüntüden alınır. */
export const aspectOf = (img) => img.w / img.h;

/** n kez geri al (yardımcı: klavye/menü) ve store'un `history` özetini döner. */
export async function undoN(ui, n = 1) {
  for (let i = 0; i < n; i++) await ui.undo();
}

/** Çıktı görüntüsünde sıfırdan farklı piksel var mı (maks. kanal > 0). */
export const anyLit = (img) => blackCheck(img).max > 0;

/** Lit piksel (maks. kanal > level) sayısı, tüm kare. */
export const litCount = (img, level = e2e.thresholds.litLevel) => stats(img, { x0: 0, y0: 0, x1: 1, y1: 1 }, level).above;

/** Tüm kare saf siyah mı (siyahlık kuralı). */
export const allBlack = (img) => whole(img).max === e2e.thresholds.black.maxChannel;

/** Yalnız lit pikseller üzerinden ortalama lineer ışık (bölge içi): K15 "gövde / yüz" oranı kapsama farkından arınır. */
export function litMeanLinear(img, region, level = e2e.thresholds.litLevel) {
  const { w, h, data } = img;
  const xa = Math.max(0, Math.floor(region.x0 * w));
  const xb = Math.min(w - 1, Math.ceil(region.x1 * w) - 1);
  const ya = Math.max(0, Math.floor(region.y0 * h));
  const yb = Math.min(h - 1, Math.ceil(region.y1 * h) - 1);
  let n = 0;
  let sum = 0;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      if (region.inside && !region.inside((x + 0.5) / w, (y + 0.5) / h)) continue;
      const i = (y * w + x) * 4;
      if (Math.max(data[i], data[i + 1], data[i + 2]) <= level) continue;
      n++;
      sum += linear(data[i]) * 0.2126 + linear(data[i + 1]) * 0.7152 + linear(data[i + 2]) * 0.0722;
    }
  }
  return { n, mean: n ? sum / n : 0 };
}
const linear = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export { litInRegion };
