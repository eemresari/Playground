// F8 beden efekti e2e yardımcıları (T12): sentetik silüet geometrisi (piksel uzayı), legacy baseline okuma, bloom'suz config.
// Geometri legacy/app/test/e2e/helpers/pixels.js ile aynı formüller; sayılar studio config'inden. Testte sabit sayı yok (e2e.config.js `body`).
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';
import { ellipse } from './pixels.js';

const T = config.mask.testShape;
const SV = config.safety.vision;

export const geometry = (w, h) => {
  const aspect = w / h;
  return {
    aspect,
    faceEllipse: (scale = 1) => {
      const rx = T.headR * SV.scaleX;
      const ry = rx * SV.aspectY;
      return ellipse(0.5, T.headY, (rx * scale) / aspect, ry * scale);
    },
    torsoEdgeX: (offsetH) => w * 0.5 + T.torsoRx * h + offsetH * h,
    torsoRowY: T.torsoY * h,
  };
};

/**
 * Bloom'u kapatır (K1 "postfx kapalı"): config.js Vite'tan sunulurken `bloom.enabled` false yapılır. Çalışma anında bloom anahtarı
 * yok (config donmuş, F8a'da arayüz yok); bu yalnız test bağlamının gördüğü kopyayı değiştirir, uygulama dosyası aynı kalır.
 * `prepare` seçeneğiyle `studio.open({ prepare: noBloom })` kullanılır.
 */
export async function noBloom(context) {
  await context.route(/\/src\/config\.js(\?.*)?$/, async (route) => {
    const res = await route.fetch();
    const body = (await res.text()).replace(/(bloom:\s*\{\s*enabled:\s*)true/, '$1false');
    await route.fulfill({ response: res, body });
  });
}

