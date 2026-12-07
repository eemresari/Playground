// F9b-2 ses görselleştirici e2e yardımcıları: lit bbox, vuruş karesi (audioFrame().level ile senkron), bbox dışı siyahlık.
// useFixture / litCentroid / centroidShiftPx / sampleFrames mevcut yardımcılardan yeniden kullanılır.
import { e2e } from '../e2e.config.js';
import { luma709 } from './pixels.js';

const A = e2e.audioViz;

/** Luma (sRGB kodlu) > level piksellerin sınır kutusu (piksel) ve sayısı. Hiç yoksa n = 0, w = h = 0. */
export function litBBox(img, level = A.litLevel, region = { x0: 0, y0: 0, x1: 1, y1: 1 }) {
  const xa = Math.max(0, Math.floor(region.x0 * img.w)), xb = Math.min(img.w - 1, Math.ceil(region.x1 * img.w) - 1);
  const ya = Math.max(0, Math.floor(region.y0 * img.h)), yb = Math.min(img.h - 1, Math.ceil(region.y1 * img.h) - 1);
  let n = 0, x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const i = (y * img.w + x) * 4;
      if (luma709(img.data[i], img.data[i + 1], img.data[i + 2]) <= level) continue;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (!n) return { n: 0, x0: NaN, y0: NaN, x1: NaN, y1: NaN, w: 0, h: 0, cx: NaN, cy: NaN };
  return { n, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, cx: (x0 + x1 + 1) / 2, cy: (y0 + y1 + 1) / 2 };
}

/** bbox (+margin px) dışında sıfırdan farklı kanal olan piksel sayısı (saf siyah zemin). */
export function nonZeroOutside(img, bbox, margin = A.bboxMargin) {
  let n = 0;
  for (let y = 0; y < img.h; y++) {
    const inY = bbox.n > 0 && y >= bbox.y0 - margin && y <= bbox.y1 + margin;
    for (let x = 0; x < img.w; x++) {
      if (inY && x >= bbox.x0 - margin && x <= bbox.x1 + margin) continue;
      const i = (y * img.w + x) * 4;
      if (img.data[i] | img.data[i + 1] | img.data[i + 2]) n++;
    }
  }
  return n;
}

