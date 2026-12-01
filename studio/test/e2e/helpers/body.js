// F8 beden efekti e2e yardımcıları (T12): sentetik silüet geometrisi (piksel uzayı), legacy baseline okuma, bloom'suz config.
// Geometri legacy/app/test/e2e/helpers/pixels.js ile aynı formüller; sayılar studio config'inden. Testte sabit sayı yok (e2e.config.js `body`).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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

/** Test silüeti içinde mi (normalize piksel merkezi). */
export function inSilhouette(xn, yn, aspect) {
  const u = (xn - 0.5) * aspect;
  return Math.hypot(u / T.headR, (yn - T.headY) / T.headR) < 1 || Math.hypot(u / T.torsoRx, (yn - T.torsoY) / T.torsoRy) < 1;
}

/** Silüet dışında, silüete en fazla `bandH` (kare yüksekliği) uzaklıktaki piksellerin maskesi (Felzenszwalb EDT). */
export function outsideBand(w, h, bandH) {
  const aspect = w / h;
  const INF = 1e20;
  const f = new Float64Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) f[y * w + x] = inSilhouette((x + 0.5) / w, (y + 0.5) / h, aspect) ? 0 : INF;
  const edt1d = (src, n, out, v, z) => {
    let k = 0;
    v[0] = 0; z[0] = -INF; z[1] = INF;
    const inter = (q, p) => (src[q] + q * q - (src[p] + p * p)) / (2 * q - 2 * p);
    for (let q = 1; q < n; q++) {
      let s = inter(q, v[k]);
      while (s <= z[k]) { k--; s = inter(q, v[k]); }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; out[q] = (q - v[k]) ** 2 + src[v[k]]; }
  };
  const m = Math.max(w, h);
  const col = new Float64Array(m), res = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) col[y] = f[y * w + x];
    edt1d(col, h, res, v, z);
    for (let y = 0; y < h; y++) f[y * w + x] = res[y];
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) col[x] = f[y * w + x];
    edt1d(col, w, res, v, z);
    for (let x = 0; x < w; x++) f[y * w + x] = res[x];
  }
  const lim = (bandH * h) ** 2;
  const band = new Uint8Array(w * h);
  for (let i = 0; i < band.length; i++) band[i] = f[i] > 0 && f[i] <= lim ? 1 : 0;
  return band;
}

/** Bant maskesindeki piksellerden maks. kanalı `level`'i aşanların sayısı. */
export function countInBand(img, band, level) {
  let n = 0;
  for (let i = 0; i < band.length; i++) {
    if (!band[i]) continue;
    const j = i * 4;
    if (Math.max(img.data[j], img.data[j + 1], img.data[j + 2]) > level) n++;
  }
  return n;
}

/** F2 baseline'ı (legacy/app/test/baselines/<ad>.json; platform klasörü önce). OKUNUR, kopyalanmaz (ADR-0016). */
export function readLegacyBaseline(name) {
  const dir = resolve(e2e.appRoot, e2e.body.legacyBaselines);
  for (const p of [resolve(dir, `${process.platform}-${process.arch}`, `${name}.json`), resolve(dir, `${name}.json`)]) {
    try {
      return JSON.parse(readFileSync(p, 'utf8'));
    } catch {
      /* sıradaki */
    }
  }
  throw new Error(`legacy baseline yok: ${name} (${dir})`);
}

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

/** Sentetik gövde + (isteğe bağlı) efekt düğümü; döner düğüm kimliği. */
export async function bodyScene(s, operator, params, { synthetic = true } = {}) {
  const id = await s.api.addNode(operator, params);
  if (synthetic) await s.page.evaluate(() => window.studio.test.vision.setSyntheticBody(true));
  return id;
}
