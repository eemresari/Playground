// F9b-4b görsel maske kaynağı e2e yardımcıları (E150-E156, ADR-0027): sayfa içinde canvas'tan alfalı disk PNG'si üretme,
// içe aktarma + düğüm kurma, Inspector "Kaynak" satırı, piksel bandı ölçümleri. Fikstür dosyası yok; eşikler e2e.config.js `imageSource`.
import { e2e } from '../e2e.config.js';
import { importViaApi, waitAssetState } from './assets.js';
import { stats } from './pixels.js';

export const IS = e2e.imageSource;

/**
 * Sayfa içinde alfalı disk PNG'si üretir (canvas → blob). Disk merkezi/yarıçapı görsel boyutunun oranı; geri kalan şeffaf.
 * `name` farklı olsa da içerik aynıysa kimlik (içerik özeti) aynıdır: farklı varlık için `cx/cy/r` değiştir.
 * @returns {Promise<{ name:string, mimeType:string, buffer:Buffer }>}
 */
export async function makeDiskPng(page, { size = IS.disk.size, cx = 0.5, cy = 0.5, r = IS.disk.radius, name = 'disk.png' } = {}) {
  const b64 = await page.evaluate(
    async ({ size, cx, cy, r }) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d');
      g.clearRect(0, 0, size, size);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(cx * size, cy * size, r * size, 0, Math.PI * 2);
      g.fill();
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { size, cx, cy, r },
  );
  return { name, mimeType: 'image/png', buffer: Buffer.from(b64, 'base64') };
}

/** Diski içe aktarır + künyeyi kaydeder → varlık kimliği. */
export async function importDisk(s, opts) {
  const file = await makeDiskPng(s.page, opts);
  const r = await importViaApi(s, file, 'image');
  if (!r.ok) throw new Error(`disk içe aktarılamadı: ${JSON.stringify(r.error)}`);
  const m = r.asset;
  await s.api.dispatchOk({ type: 'asset.register', id: m.id, kind: m.kind, name: m.name, mime: m.mime, bytes: m.bytes });
  return m.id;
}

/** Disk varlıklı görsel düğümü ekler, 'ok' bekler → düğüm kimliği. `params`: x,y,height,rotation... */
export async function addDiskImage(s, assetId, params = {}) {
  const id = await s.api.addNode('image', { src: assetId, height: IS.image.height, ...params });
  await waitAssetState(s, id, 'ok', { timeout: IS.okMs });
  return id;
}

/** Beden efekti düğümü ekler (source = görsel düğüm kimliği ya da ''). */
/** `params`: ek parametreler (silhouetteGlow için `breath: 0` = sabit ışık; zamana bağlı nefes karşılaştırmaları bozar). */
export const addEffect = (s, operator, source = '', params = {}) => s.api.addNode(operator, { ...(source ? { source } : {}), ...params });

/** Köprünün kaynak durumu: 'camera' | 'ready' | 'loading' | 'missing' | null (window.studio.test.bodySourceStatus). */
export const sourceStatus = (s, effectId) => s.page.evaluate((id) => window.studio.test.bodySourceStatus(id), effectId);

/** window.studio.test.bodyStats().sources ({ count, builds, lastBuildMs, entries, viewers }). */
export const sourceStats = (s) => s.page.evaluate(() => window.studio.test.bodyStats()?.sources);

// --- Piksel ölçümleri -----------------------------------------------------------------------------------------------
/** Dünya (x,y; y yukarı) → çıktı pikseli (dikey [-1,1] = h piksel; yatay aynı ölçek). */
export const worldToPx = (img, wx, wy) => ({ x: img.w / 2 + (wx * img.h) / 2, y: img.h / 2 - (wy * img.h) / 2 });

/** Maks. kanalı `level` üstü piksellerin sayısı ve ağırlık merkezi (piksel) ve maks. */
export function litCentroidPx(img, level = e2e.thresholds.litLevel) {
  let n = 0, sx = 0, sy = 0, max = 0;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const i = (y * img.w + x) * 4;
      const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
      if (m > max) max = m;
      if (m <= level) continue;
      n++; sx += x + 0.5; sy += y + 0.5;
    }
  }
  return { n, max, x: n ? sx / n : NaN, y: n ? sy / n : NaN };
}

/** Diskin çevresindeki halka (merkez piksel, yarıçap piksel; iç/dış oranlar) ve uzak bölge istatistiği. */
export function ringStats(img, center, radiusPx, { inner = IS.ring.inner, outer = IS.ring.outer, far = IS.ring.far } = {}) {
  const ring = {
    x0: 0, y0: 0, x1: 1, y1: 1,
    inside: (xn, yn) => {
      const d = Math.hypot(xn * img.w - center.x, yn * img.h - center.y) / radiusPx;
      return d >= inner && d <= outer;
    },
  };
  const away = {
    x0: 0, y0: 0, x1: 1, y1: 1,
    inside: (xn, yn) => Math.hypot(xn * img.w - center.x, yn * img.h - center.y) / radiusPx >= far,
  };
  return { ring: stats(img, ring, e2e.thresholds.litLevel), away: stats(img, away, 0) };
}

// --- Dosya akışı (Chromium: indirme + dosya seçici) --------------------------------------------------------------------
/** Projeyi kaydeder (indirme) → dosya metni. */
export async function saveText(s) {
  const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
  const path = await dl.path();
  const { readFileSync } = await import('node:fs');
  return readFileSync(path, 'utf8');
}
/** Dosyayı açar (dosya seçici) → openProject sonucu { ok, warnings, missingAssets }. */
export async function openFile(s, path) {
  const fc = s.page.waitForEvent('filechooser');
  const open = s.api.openProject();
  await (await fc).setFiles(path);
  return open;
}

/** `ms` boyunca rAF aralıklarının en büyüğü (ms): kaynak derleme takılmasının vekil ölçüsü (kanca yoksa). */
export function maxFrameGap(s, action, ms = 1500) {
  return s.page.evaluate(
    async ({ action, ms }) => {
      const gaps = [];
      let last = performance.now();
      let stop = false;
      const tick = (t) => { gaps.push(t - last); last = t; if (!stop) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
      const st = window.studio.store;
      st.dispatch(action);
      await new Promise((r) => setTimeout(r, ms));
      stop = true;
      return Math.max(...gaps);
    },
    { action, ms },
  );
}

/** Sahneyi boşaltır (Yeni proje kirli projede onay ister; düğümleri silmek yeterli). */
export async function clearScene(s) {
  for (const id of Object.keys((await s.api.state()).nodes)) await s.api.removeNode(id);
}
