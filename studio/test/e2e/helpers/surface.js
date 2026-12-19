// F20a2 yüzey e2e yardımcıları (ADR-0046). Yüzey test kancası: window.studio.test.surfaces (yalnız ?test=1).
// Köşe sırası: sol-üst, sağ-üst, sağ-alt, sol-alt; çıktı uv'si y aşağı. Sayılar e2e.config.js `surface` bölümünde.
import { cornersToH } from '../../../src/core/render/surfaceMath.js';

/** Sayfa içi kanca çağrısı: sf('add', spec) → sonuç. */
export const sf = (s, fn, ...args) =>
  s.page.evaluate(([f, a]) => window.studio.test.surfaces[f](...a), [fn, args]);

/** İçerik uv'si (u,v) → çıktı uv'si [x,y] (H ile). */
export function mapUv(H, u, v) {
  const X = H[0] * u + H[1] * v + H[2], Y = H[3] * u + H[4] * v + H[5], W = H[6] * u + H[7] * v + H[8];
  return [X / W, Y / W];
}
export const homography = (corners) => cornersToH(corners);

/** Piksel (xn,yn normalize) → [r,g,b]. */
export function px(img, xn, yn) {
  const x = Math.min(img.w - 1, Math.max(0, Math.floor(xn * img.w)));
  const y = Math.min(img.h - 1, Math.max(0, Math.floor(yn * img.h)));
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

/** Piksel uzayında dışbükey/basit çokgene işaretli uzaklık (içte pozitif). pts: [[x,y]] piksel. */
export function signedDist(poly, x, y) {
  let inside = false, dmin = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % poly.length];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    const abx = bx - ax, aby = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * abx + (y - ay) * aby) / (abx * abx + aby * aby || 1)));
    dmin = Math.min(dmin, Math.hypot(x - ax - abx * t, y - ay - aby * t));
  }
  return inside ? dmin : -dmin;
}

/** Çokgenin ≥ d px dışındaki piksellerin en büyük kanalı ve sayısı (saf siyah denetimi). */
export function maxOutside(img, poly, d) {
  let max = 0, bad = 0, at = null;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
      if (m === 0) continue;
      if (signedDist(poly, x + 0.5, y + 0.5) <= -d) { bad++; if (m > max) { max = m; at = [x, y]; } }
    }
  }
  return { max, bad, at };
}

/** Satır y'de (piksel) ilk ve son "yanan" (maks. kanal ≥ level) sütun → [x0, x1] (kenar ≈ yanan bölgenin başı/sonu, ±0,5 px). */
export function rowSpan(img, y, level = 128) {
  let a = -1, b = -1;
  for (let x = 0; x < img.w; x++) {
    const i = (y * img.w + x) * 4;
    if (Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) >= level) { if (a < 0) a = x; b = x + 1; }
  }
  return [a, b];
}

/** Satır y'de kırmızıdan yeşile geçiş sütunu (ilk yeşil baskın piksel; kırmızı r>g). Bulunamazsa -1. */
export function redGreenBoundary(img, y) {
  let lastRed = -1;
  for (let x = 0; x < img.w; x++) {
    const i = (y * img.w + x) * 4;
    if (img.data[i] > 128 && img.data[i + 1] < 128) lastRed = x;
    else if (img.data[i + 1] > 128 && img.data[i] < 128 && lastRed >= 0) return (lastRed + 1 + x) / 2;
  }
  return -1;
}

/** Tam çıktıyı kaplayan yüzey + içinde tam beyaz (ya da verilen renkli) nesne → { surface, node }. */
export async function fullSurfaceWith(s, { color = '#ffffff', corners = [0, 0, 1, 0, 1, 1, 0, 1], patch = {} } = {}) {
  const surface = await sf(s, 'add', { corners, ...patch });
  const node = await s.api.addNode('shape', { form: 'rect', x: 0, y: 0, width: 6, height: 6, color });
  await sf(s, 'assign', node, surface);
  return { surface, node };
}
