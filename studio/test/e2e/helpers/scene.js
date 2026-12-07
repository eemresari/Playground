// Sahne/piksel yardımcıları (T9b): çıktıyı oku, koşul sağlanana dek en çok N kare yokla, sahne kur.
import { expect } from '@playwright/test';
import { e2e } from '../e2e.config.js';
import { toImage, whole, stats, worldRect, cornerPatches } from './pixels.js';

const T = e2e.thresholds;

/** Çıktıyı (projector | preview) okur → { w, h, data }. readOutput bir sonraki çizilen kareyi bekler. */
export async function readOut(s, which = 'projector') {
  return toImage(await s.api.readOutput(which));
}

/**
 * `pred(img)` doğru olana dek en çok `maxFrames` kez okur (her okuma bir kare). Döner: { img, tries, frames }.
 * Sağlanmazsa son görüntü ve ok:false döner (çağıran yorumlar).
 */
export async function pollOut(s, pred, { which = 'projector', maxFrames = e2e.waits.frames } = {}) {
  const f0 = await s.page.evaluate(() => window.studio.test.frames);
  let img = null;
  for (let i = 1; i <= maxFrames; i++) {
    img = await readOut(s, which);
    if (pred(img)) {
      const frames = (await s.page.evaluate(() => window.studio.test.frames)) - f0;
      return { ok: true, img, tries: i, frames };
    }
  }
  return { ok: false, img, tries: maxFrames, frames: (await s.page.evaluate(() => window.studio.test.frames)) - f0 };
}

/** K21 shape'inin kutusu (normalize, küçültülmüş iç bölge). */
export function shapeBox(img, { scale = T.shape.insideShrink } = {}) {
  const sc = e2e.scenes.shape.params;
  return worldRect({ cx: sc.x, cy: sc.y, w: sc.width, h: sc.height }, img.w / img.h, scale);
}

export const insideStats = (img) => stats(img, shapeBox(img));

/** Tüm piksellerin maks. kanalı 0 mu (saf siyah) + dört köşe yaması. */
export function expectPureBlack(img, label) {
  const w = whole(img);
  expect(w.max, `${label}: maks. kanal (saf siyah beklenir) [${img.w}x${img.h}, sıfır olmayan ${w.nonZero}]`).toBe(T.black.maxChannel);
  expect(w.nonZero, `${label}: sıfırdan farklı piksel`).toBe(0);
  for (const c of cornerPatches()) expect(stats(img, c).max, `${label}: ${c.name} köşe yaması`).toBe(0);
}

/** İki görüntü arasındaki en büyük kanal farkı. */
export function maxDiff(a, b) {
  if (a.w !== b.w || a.h !== b.h) return Infinity;
  let m = 0;
  for (let i = 0; i < a.data.length; i++) {
    if ((i & 3) === 3) continue; // alfa
    const d = Math.abs(a.data[i] - b.data[i]);
    if (d > m) m = d;
  }
  return m;
}

export const round = (x, d = 2) => (x == null ? x : Math.round(x * 10 ** d) / 10 ** d);

/**
 * K21 "≤ 3 kare": komutu SAYFA İÇİNDE gönderir ve her karede merkez pikseli okuyarak (readOutput, kare başına bir)
 * `lit` (kutu merkezi luma ≥ eşik) ya da kararana (maks. kanal 0) dek çizilen kare sayısını döner. Sayfa ile test
 * arasındaki IPC gidiş-dönüşü kareye sayılmaz. frames = (koşul sağlanan karenin sayacı) - (komut öncesi sayaç).
 * @returns {Promise<{ok:boolean, frames:number, reads:number}>}
 */
export function framesUntilCenter(s, command, { lit = true, maxReads = 12, which = 'projector' } = {}) {
  return s.page.evaluate(
    async ({ command, lit, maxReads, which, min }) => {
      const t = window.studio.test;
      const f0 = t.frames;
      const r = window.studio.store.dispatch(command);
      if (!r.ok) return { ok: false, frames: -1, reads: 0, error: r.error };
      for (let i = 1; i <= maxReads; i++) {
        const o = await t.readOutput(which);
        const k = ((o.height >> 1) * o.width + (o.width >> 1)) * 4;
        const m = Math.max(o.data[k], o.data[k + 1], o.data[k + 2]);
        if (lit ? m >= min : m === 0) return { ok: true, frames: t.frames - f0, reads: i };
      }
      return { ok: false, frames: t.frames - f0, reads: maxReads };
    },
    { command, lit, maxReads, which, min: T.shape.insideMeanLumaMin },
  );
}

/** `ms` boyunca çizilen kare sayısı (test.frames sayacı, sayfa içi saat). → { frames, ms, fps, frameMs } */
export async function sampleFrames(s, ms = e2e.waits.fpsSampleMs) {
  const r = await s.page.evaluate(async (dur) => {
    const t = window.studio.test;
    const f0 = t.frames;
    const t0 = performance.now();
    await new Promise((res) => setTimeout(res, dur));
    return { frames: t.frames - f0, ms: performance.now() - t0 };
  }, ms);
  return { ...r, fps: (r.frames / r.ms) * 1000, frameMs: r.ms / Math.max(1, r.frames) };
}

