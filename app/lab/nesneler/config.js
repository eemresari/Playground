// lab/nesneler/config.js: D5 nesne denemesine özel sayılar (ADR-0006 madde 5). Ortak sayılar lab/config.js'te.
// Eşik kararı testte verilir; sayfa kendini onaylamaz.
import { lab } from '../config.js';

const fx = lab.fixtures.url ?? `/${lab.fixtures.dir}`; // Vite dev: /test/fixtures/generated/lab

export const nesneler = {
  turler: ['gltf', 'cizgi', 'sekil', 'gorsel', 'video', 'metin'], // ?tur=
  frames: 120, // ölçülen kare (ortak lab.measure.frames 300 çok uzun: 6 tür × 2 proje); warmup lab.measure.warmupFrames
  warmup: 30,
  layerOpacity: 1, // katman opaklığı: tüm materyallerin çıktısı bununla çarpılır (kural: opaklık)
  // Ekran uzayı: ortografik kamera, y = [-1, 1]; nesneler elips (maske) sınırlayıcı kutusunu bu oranda doldurur.
  fit: { fill: 1.0 }, // nesne yüksekliği = elips yüksekliği × fill (bbox sığdırma)

  gltf: {
    url: `${fx}/lantern/Lantern.gltf`,
    // three/examples/jsm/libs/draco/gltf yerelde; Vite dev `/node_modules/...` yolu (F6'da build için kopya script'i)
    dracoPath: '/node_modules/three/examples/jsm/libs/draco/gltf/',
    anchorX: 0.2, // direk bbox genişliğinin %20'sinde: ekran merkezine oturur (maske içi kutu dolsun)
    fill: 2.0, // Lantern ince ve uzun (direk): yüksekliğe göre elipsin 2 katı; maske kenarları keser
    ambient: 2.0, // ışık şiddeti (yalnız modele; zemine ışık yok)
    sun: 3.5,
    sunDir: [1, 2, 3],
    rotateY: 0.6, // rad
  },
  cizgi: {
    points: 64, // yay örnek sayısı
    linewidth: 14, // piksel
    color: 0xffffff,
    radiusX: 0.38, // ortografik birim (y = ±1 = 360 px)
    radiusY: 0.55,
    turns: 2.5, // sarmal dönüşü
  },
  sekil: {
    svg: './sekil.svg', // kendi SVG'miz (lab/nesneler/sekil.svg)
    fillColor: 0xffffff,
    strokeWidth: 6, // SVG birimi (pointsToStroke)
    curveDivisions: 12,
  },
  gorsel: {
    url: `${fx}/images/victory.jpg`, // elimizde olan lisanslı görsel (SOURCES.json)
  },
  video: {
    // WebM'i kendimiz üretiriz (canvas + MediaRecorder; dış kaynak yok). Kodek sırayla denenir.
    mimeTypes: ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'],
    width: 320,
    height: 180,
    fps: 30,
    seconds: 1.5,
    bitsPerSecond: 1_500_000,
    readyStateMin: 2, // HAVE_CURRENT_DATA
    changeWaitMs: 500, // iki kare arası
    changeMinMean: 0.5, // iki kare arası ortalama |fark| (8 bit kanal) en az
    startTimeoutMs: 8_000,
  },
  metin: {
    msdfImport: 'src', // 'src' = three-msdf-text-utils/src/index.js (tek three) | 'bundle' = paketin main'i (UMD; ikinci three kopyası). ?msdf= ile ezilir
    text: 'PROJEKSIYON',
    textTr: 'ğĞüÜşŞıİöÖçÇ', // Türkçe kapsam testi (12 harf)
    // Mevcut Cinzel MSDF atlası (public/fonts/Cinzel; yalnız ASCII beklenir) ve DM Mono'dan üretilen Türkçe atlas
    atlases: {
      cinzel: { json: '/fonts/Cinzel/Cinzel.json', png: '/fonts/Cinzel/Cinzel.png' },
      dmmono: { json: `${fx}/font/dmmono-tr.json`, png: `${fx}/font/dmmono-tr.png` }, // scripts/make-lab-atlas.mjs
    },
    lineHeight: 0.2, // satır kutusu en çok bu yükseklikte (ortografik birim; y = ±1 tüm ekran)
    widthFrac: 0.9, // satır genişliği en çok elips genişliğinin bu oranı
    linePitch: 0.26, // satır aralığı (ortografik birim); 3 satır maske içi kutuya sığar
  },

  // Türkçe atlas üretimi (scripts/make-lab-atlas.mjs, msdf-bmfont-xml; dev-time)
  atlas: {
    font: `${lab.fixtures.dir}/font/DMMono-Regular.ttf`,
    out: `${lab.fixtures.dir}/font/dmmono-tr`, // .json + .png
    fontSize: 48,
    distanceRange: 6,
    textureSize: [1024, 1024],
    padding: 4,
    asciiFrom: 32, // 32..126 + Türkçe harfler + yaygın noktalama
    asciiTo: 126,
    extra: 'ğĞüÜşŞıİöÖçÇâîû·–—‘’“”…',
  },
};
