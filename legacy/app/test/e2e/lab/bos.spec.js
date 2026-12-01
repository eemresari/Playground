// E28 (K4-K9): lab altyapısı. /lab/ dizin sayfası dizinle eşleşir; /lab/bos/ boş sahne: gerçek WebGPU, tüm pikseller 0,
// taban kare maliyeti (diğer denemelerin "bos'a göre fark" tabanı). İki projede (chromium + electron).
import { test, expect } from '../helpers/studio.js';
import { openLab, labDirs } from '../helpers/lab.js';
import { decodePng } from '../helpers/pixels.js';
import { e2e } from '../e2e.config.js';

test('E28a /lab/ dizin sayfası: bağlantılar dizin listesiyle eşleşir, çevrimdışı, konsol temiz (K4-K6)', async ({ studio }) => {
  const lab = await openLab(studio, '');
  const v = lab.result.values;
  const dirs = labDirs();
  expect(v.pages, 'sayfa listesi dizindeki deneme klasörleriyle eşleşmeli').toEqual(dirs);
  expect(v.links, 'bağlantılar').toEqual(dirs.map((d) => `./${d}/index.html`));
  for (const must of e2e.lab.indexMustInclude) expect(v.pages, `${must} listede olmalı`).toContain(must);
  // her bağlantı gerçekten açılıyor (200)
  for (const d of dirs) {
    const res = await lab.s.context.request.get(`${lab.origin}${e2e.lab.base}${d}/index.html`);
    expect(res.status(), `/lab/${d}/index.html`).toBe(200);
  }
  lab.record('E28a_index', { pages: v.pages, loadMs: lab.loadMs });
  await lab.finish();
  await lab.proveObserver(); // pozitif kontrol: sayaç dış isteği gerçekten görüyor
});

test('E28b /lab/bos/ boş sahne: gerçek WebGPU, tüm pikseller 0, taban kare maliyeti (K4-K9)', async ({ studio }, testInfo) => {
  const lab = await openLab(studio, 'bos');
  lab.assertRealWebGPU();
  const px = lab.result.values.pixels;
  const z = e2e.lab.bos;
  // RenderTarget ham 8 bit okuması
  expect(px.nonZero, 'sıfır olmayan piksel sayısı (RenderTarget)').toBe(z.nonZero);
  expect(px.maxChannel, 'en büyük kanal (RenderTarget)').toBe(z.maxChannel);
  expect(px.cornerMax, '4 köşe yaması maks. kanal').toBe(z.cornerMax);
  expect(px.insideMeanLuma, 'maske içi ortalama luma (boş sahnede 0)').toBe(z.insideMeanLuma);
  expect([px.width, px.height], 'okunan boyut').toEqual([lab.result.values.size.width, lab.result.values.size.height]);

  // canvas (swapchain) ekran görüntüsü: tüm pikseller 0,0,0
  const canvas = lab.page.locator('canvas');
  const path = testInfo.outputPath('E28b-bos-canvas.png');
  const img = decodePng(await canvas.screenshot({ path }));
  await testInfo.attach('E28b-bos-canvas', { path, contentType: 'image/png' });
  let max = 0;
  let nonZero = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
    if (m > 0) nonZero++;
    if (m > max) max = m;
  }
  console.log(`[E28b] canvas ${img.w}×${img.h}: sıfır olmayan piksel ${nonZero}, maks. kanal ${max}`);
  expect(nonZero, `canvas ekran görüntüsünde sıfır olmayan piksel (maks. kanal ${max})`).toBe(0);

  // taban kare maliyeti (test düşürmez; GPU ms Apple'da null/reddedilmiş olabilir)
  const m = lab.summarizeMetrics().bos;
  expect(m, 'metrics.bos').toBeTruthy();
  expect(m.frames).toBeGreaterThan(0);
  lab.record('E28b_bos', { ...m, adapter: lab.result.adapter, backend: lab.result.backend, hasTimestamp: lab.result.values.hasTimestamp, canvas: { w: img.w, h: img.h, nonZero, max }, loadMs: lab.loadMs });
  await lab.finish();
});
