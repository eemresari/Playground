// F8b1 önizleme e2e yardımcıları (T31): görünüm okuma/değiştirme, önizleme piksel bekleme, overlay sayaçları.
// Sayılar src/config.js ui.preview / ui.vision (uygulama sözleşmesi) ve e2e.config.js'ten; testte sabit sayı yok.
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';
import { readOut } from './scene.js';
import { whole } from './pixels.js';
import { openUi } from './ui-flows.js';

export const P = config.ui.preview;
export const VZ = config.ui.vision;
export const VIEWS = P.views; // ['simulation','mask','align','output','edit']
export const KEY = (v) => P.keys[v]; // tek tuş

export const openPreview = (studio, opts = {}) => openUi(studio, opts);

export const viewOf = (s) => s.page.evaluate(() => window.studio.test.preview.view());
export const mirrorOf = (s) => s.page.evaluate(() => window.studio.test.preview.mirror());
export const overlayStats = (s) => s.page.evaluate(() => window.studio.test.overlay.stats());
export const layersOf = (s) => s.page.evaluate(() => window.studio.test.vision.layers());
export const visionTab = (s) => s.page.locator('#sol-tab-vision');
export const viewBtn = (s, v) => s.page.locator(`.vp-view[data-view="${v}"]`);
export const pressedViews = (s) => s.page.locator('.vp-view').evaluateAll((els) => els.filter((e) => e.getAttribute('aria-pressed') === 'true').map((e) => e.dataset.view));
/** Odağı düzenlenebilir olmayan bir yere taşır (gövde). */
export const blurAll = (s) => s.page.locator('body').click({ position: { x: 5, y: 5 } });

/** Önizleme `pred(img)` doğru olana dek (en çok maxFrames okuma). Koşul bekler, sabit sleep yok. */
export async function pollPreview(s, pred, maxFrames = 60) {
  let img = null;
  for (let i = 0; i < maxFrames; i++) {
    img = await readOut(s, 'preview');
    if (pred(img)) return { ok: true, img, tries: i + 1 };
  }
  return { ok: false, img, tries: maxFrames };
}
export const lit = (img, level = e2e.thresholds.litLevel) => whole(img).above ?? 0;
export const litCountPrev = (img) => {
  let n = 0;
  for (let i = 0; i < img.data.length; i += 4) if (Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) > 0) n++;
  return n;
};
/** Piksel (x,y: img piksel) RGB. */
export const px = (img, x, y) => { const i = (Math.round(y) * img.w + Math.round(x)) * 4; return [img.data[i], img.data[i + 1], img.data[i + 2]]; };
/** readOutput('projector') bayt eşitliği: en büyük kanal farkı. */
export function maxDiffImg(a, b) {
  if (a.w !== b.w || a.h !== b.h) return Infinity;
  let m = 0;
  for (let i = 0; i < a.data.length; i++) { if ((i & 3) === 3) continue; const d = Math.abs(a.data[i] - b.data[i]); if (d > m) m = d; }
  return m;
}
