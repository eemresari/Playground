// F9b-2 ses görselleştirici e2e yardımcıları: lit bbox, vuruş karesi (audioFrame().level ile senkron), bbox dışı siyahlık.
// useFixture / litCentroid / centroidShiftPx / sampleFrames mevcut yardımcılardan yeniden kullanılır.
import { e2e } from '../e2e.config.js';
import { luma709 } from './pixels.js';
import { readOut } from './scene.js';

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

/** Sayfa içi: ses seviyesi `min`'e ulaşana dek (rAF) bekler → seviye | null (zaman aşımı). */
export function waitLevel(s, min = A.beat.levelMin, timeoutMs = A.beat.pollTimeoutMs) {
  return s.page.evaluate(
    ({ min, timeoutMs }) =>
      new Promise((resolve) => {
        const t0 = performance.now();
        const tick = () => {
          const l = window.studio.test.audioFrame()?.level ?? 0;
          if (l >= min) return resolve(l);
          if (performance.now() - t0 > timeoutMs) return resolve(null);
          requestAnimationFrame(tick);
        };
        tick();
      }),
    { min, timeoutMs },
  );
}

/**
 * Vuruş karesi: SAYFA İÇİNDE seviye ≥ levelMin olan ilk karede readOutput istenir (IPC gidiş-dönüşü seviyeyi söndürürdü);
 * görüntü dönünce seviye ≥ levelMinAfter ise kabul. Olmazsa sonraki vuruş. → { img, before, after, tries }
 */
export async function beatImage(s, which = 'projector') {
  const r = await s.page.evaluate(
    ({ which, min, minAfter, maxTries, timeoutMs }) =>
      new Promise((resolve) => {
        const t = window.studio.test;
        const lvl = () => t.audioFrame()?.level ?? 0;
        const t0 = performance.now();
        let tries = 0;
        let busy = false;
        const tick = () => {
          if (performance.now() - t0 > timeoutMs * maxTries) return resolve(null);
          const before = lvl();
          if (!busy && before >= min) {
            busy = true;
            tries++;
            t.readOutput(which).then((o) => {
              const after = lvl();
              if (after >= minAfter) return resolve({ width: o.width, height: o.height, data: Array.from(o.data), before, after, tries });
              busy = false;
              if (tries >= maxTries) resolve(null);
            });
          }
          if (!busy || true) requestAnimationFrame(tick);
        };
        tick();
      }),
    { which, min: A.beat.levelMin, minAfter: A.beat.levelMinAfter, maxTries: A.beat.maxTries, timeoutMs: A.beat.pollTimeoutMs },
  );
  if (!r) throw new Error(`vuruş karesi yakalanamadı (${A.beat.maxTries} deneme; seviye ≥ ${A.beat.levelMin} / sonra ≥ ${A.beat.levelMinAfter})`);
  return { img: { w: r.width, h: r.height, data: Uint8ClampedArray.from(r.data) }, before: r.before, after: r.after, tries: r.tries };
}

/** Vuruş karelerinden `n` tanesinin en yüksek `score(img)` değerli olanı (ölçüm gürültüsüne karşı). */
export async function bestBeat(s, score, n = 3, which = 'projector') {
  let best = null;
  for (let i = 0; i < n; i++) {
    const b = await beatImage(s, which);
    b.score = score(b.img);
    if (!best || b.score > best.score) best = b;
    await s.page.waitForTimeout(250);
  }
  return best;
}
