// e2e test sayıları tek yerde (ADR-0006 madde 5, ADR-0013 madde 7): port, zaman aşımı, bekleme, eşik, tolerans, bölge, seed.
// Eşik ve tolerans değerleri docs/phases/F2-plan.md §2 kabul kriterlerinden. T4/T6 sonuçlarıyla güncellenir.
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export const e2e = {
  appRoot,
  port: 5199, // Vite dev server (kullanıcının 5173'ündeyle çakışmasın); --strictPort
  viewport: { width: 1280, height: 720 }, // popup ve kontrol sayfası
  seed: 12345, // Math.random yerine mulberry32 (helpers/seed.js)

  paths: {
    models: ['public/models/selfie_segmenter.tflite', 'public/models/pose_landmarker_lite.task'],
    fakeVideo: resolve(appRoot, 'test/fixtures/generated/fake-camera.y4m'),
    baselines: resolve(appRoot, 'test/baselines'),
  },

  // Chromium başlatma. T4 spike (macOS arm64, Chromium 159, 2026-11-30) ile DOĞRULANDI: yeni headless gerçek Metal
  // adaptörü verir (vendor apple, metal-3), backend WebGPUBackend. `channel: 'chromium'` ZORUNLU: bu olmadan Playwright
  // headless shell kullanır → SwiftShader adaptörü, copyExternalImageToTexture (video) hatası, device lost, boş çıktı.
  // Platforma özel bayrak (--use-angle=metal) eklenmez: gerekmiyor ve Windows'ta geçersiz olurdu (ADR-0009).
  // Yeniden doğrulama (Windows dahil): node test/e2e/spike.mjs new-headless
  launch: {
    headless: true,
    channel: 'chromium',
    args: ['--enable-unsafe-webgpu', '--ignore-gpu-blocklist'],
  },
  // Sahte kamera argümanları (helpers/launch.js fakeVideo yolunu ekler)
  fakeCameraArgs: [
    '--use-fake-ui-for-media-stream',
    '--use-fake-device-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],

  timeouts: {
    test: 60_000, // tek test
    expect: 10_000,
    ready: 30_000, // window.gommage + katmanlar + fps > 0
    popup: 15_000,
    webServer: 60_000,
  },
  waits: {
    settleMs: 3_000, // açılıştan sonra konsol gözlemi (K4) ve imza öncesi bekleme (K11)
    fpsSampleMs: 5_000, // E3
    fpsPollMs: 500, // E3: örnekleme aralığı (stats her 500 ms güncellenir)
    frameMsUpdateMs: 2_000, // K5
  },

  // Konsol izin listesi: varsayılan boş. Her girdi gerekçe yorumuyla (ör. { pattern: /.../, reason: '...' }).
  consoleAllow: [],

  // Eşikler (F2-plan §2)
  thresholds: {
    cornerPatch: 0.15, // K7: 4 köşe yaması kenarı (normalize)
    faceRatioMax: 0.2, // K8: yüz çekirdeği luma / gövde luma
    faceRatioBloomMax: 0.25, // K9
    faceCoreScale: 0.8, // yüz çekirdeği = elips yarıçaplarının bu oranı
    torsoPatch: 0.1, // gövde yaması kenarı (normalize)
    torsoLumaMin: 64, // /255: test boş geçmesin
    particleBand: 0.2, // K11: silüet dışı bant genişliği (kare yüksekliği)
    particleLevel: 8, // /255: eşik üstü piksel için maks. kanal
    particleMin: 100,
    particleSettleMs: 3_000,
    glowOffsets: [-0.03, -0.006, 0.005, 0.015, 0.03, 0.15], // K12: gövde sağ kenarına göre (kare yüksekliği)
    glowRowsHalf: 4, // K12: profil satırı ortalaması, y = torsoY çevresinde ± bu kadar piksel satırı
    // glowOffsets içinde kontur pikselinin indeksi (R > G > B kontrolü). Plan -0.006 (içte) varsayıyordu, ama ölçüm: iç kontur
    // testmask silüetinde ~2 px ve dişli (satır satır değişir), -0.006'da 0 çıkıyor; ışık kenardan dışa (+0.005) başlıyor
    // (F2-plan K12 sapması; T6 raporunda açık soru). İç ofsetler baseline'da yine kayıtlı (değişirse yakalanır).
    glowContourIdx: 2,
    glowOutwardIdx: [2, 3, 4], // tekdüze azalma kontrolü yapılan dış ofset indeksleri
    glowFarIdx: 5, // maks. kanal = 0 beklenen ofset indeksi
    orientationSlack: 0.06, // E2b: baş üstünün (headY - headR) beklenen konumuna pay (kare yüksekliği)
    torsoControlPatch: 0.05, // E5/E6 pozitif kontrol yaması kenarı (normalize)
    glowControlMin: 40, // /255: E6 kenar yamasında beklenen en az maks. kanal (ölçülen tepe ~94-175)
    litLevel: 8, // /255: "yanıyor" sayılan maks. kanal (E2b, K11)
    litFloatLevel: 0.02, // yedek okuma (lineer float): "yanıyor" eşiği
  },

  // Sahneler (sceneWith girdisi). Sayılar burada; testler sabit sayı taşımaz.
  scenes: {
    empty: { layers: [] },
    // K7a: gövde ışığı tam, parçacık yok
    gommageLit: { layers: [{ id: 'gommage', params: { density: 0, bodyLight: 1 } }] },
    // K7b / varsayılan Silüet Işığı
    glow: { layers: [{ id: 'silhouetteGlow' }] },
    // K8: yüz koruma sahnesi (pitting/nefes kapalı, parçacık yok, gövde ışığı tam); postfx kapalı
    face: {
      layers: [{ id: 'gommage', params: { density: 0, bodyLight: 1, cont: { pitting: 0 }, fx: { breathAmp: 0 } } }],
      postfx: { bloom: { enabled: false } },
    },
    // K9: aynı, varsayılan postfx (bloom açık)
    faceBloom: {
      layers: [{ id: 'gommage', params: { density: 0, bodyLight: 1, cont: { pitting: 0 }, fx: { breathAmp: 0 } } }],
    },
    // K11: varsayılan gommage, postfx kapalı
    particles: { layers: [{ id: 'gommage' }], postfx: { bloom: { enabled: false } } },
    // K12 / E2b: Silüet Işığı, nefes kapalı, postfx kapalı
    glowStatic: { layers: [{ id: 'silhouetteGlow', params: { breath: 0 } }], postfx: { bloom: { enabled: false } } },
  },

  // Toleranslar
  tolerances: {
    color: 2, // /255 (HalfFloat → 8 bit)
    bodyColor: 3, // K10: gürültü kaymasından (cont.drift)
    position: 1, // px
    particleMinRel: 0.5, // K11: en az ±%50
    particleSpreadFactor: 2, // K11: 5 tekrarda ölçülen min–maks aralığının katı
  },
  baselineRepeats: 5, // T6: baseline üretiminde tekrar sayısı
};
