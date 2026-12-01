// lab/paneller/config.js: D6 (dockview-core) denemesine özel sayılar (ADR-0006 madde 5). Ortak sayılar: ../config.js.

export const paneller = {
  // Sahne görünümü A · Üç panel: Outliner (sol) · Viewport (orta) · Inspector (sağ). Genişlikler CSS px.
  layout: {
    outliner: { id: 'outliner', title: 'Sahne', width: 240, minWidth: 160 },
    viewport: { id: 'viewport', title: 'Önizleme' },
    inspector: { id: 'inspector', title: 'Inspector', width: 300, minWidth: 200 },
    signalStripHeight: 28, // Viewport altındaki canlı sinyal şeridi (yalnız yer tutucu); canvas şeridin üstündeki alana oturur
    gap: 0,
  },

  // Test: panel boyutları iki farklı duruma getirilir, canvas çizim boyutu viewport içeriğiyle karşılaştırılır (K15)
  sizeStates: [
    { outliner: 180, inspector: 260 },
    { outliner: 360, inspector: 420 },
  ],
  canvasTolerancePx: 1, // K15: canvas çizim boyutu = viewport içeriği ± 1 px

  // Yeniden boyutlandırma döngüsü (K15): 1 s boyunca her karede outliner ve inspector genişliği iki değer arasında salınır
  resize: { durationMs: 1000, minWidth: 180, maxWidth: 380, periodMs: 400, minDistinctWidths: 10 }, // yük gerçek mi: döngüde en az bu kadar farklı viewport genişliği ve canvas boyutlandırması
  idleMs: 1000, // referans: boştaki aynı süre
  loopMinRatio: 0.8, // K15: yeniden boyutlandırma karesi >= bu oran × boşta kare

  // DPR denemesi (CDP Emulation.setDeviceMetricsOverride); canvas çizim boyutu = css × dpr
  dprs: [1, 2],

  // Popout (ayrı pencere): same-origin sayfa (dockview varsayılanı /popout.html)
  popoutUrl: './popout.html',
  popoutWaitMs: 3_000,

  // Sentetik ışık (maske ile çarpılır): beyaz × maske
  light: { color: 0xffffff, intensity: 0.9 },

  // Sinyal şeridi ve outliner örnek içeriği (yalnız dolgu; ürün verisi değil)
  outlinerItems: ['Sahne', 'Gommage', 'Parçacık alanı', 'Metin', 'Işık'],
  inspectorRows: [['Opaklık', '0,85'], ['Yarıçap', '0,36'], ['Yumuşaklık', '0,08']],

  // Tasarım dili (docs/design/README.md: B · Konsol renkleri + C · Sahne biçimi). tokens.json repoda yok: kaba yaklaşık değerler,
  // lab sayfası ürün değildir; F6 gerçek token'ları alır. Manrope/DM Mono yok: sistem fontu.
  theme: {
    className: 'dockview-theme-studio',
    bg: '#000000',
    panel: '#121215',
    panelRaised: '#1a1a1f',
    line: '#2a2a31',
    text: '#d9d9de',
    textDim: '#8a8a94',
    accent: '#5eead4',
    radius: 10, // C · Sahne biçimi: yuvarlak köşe
    tabHeight: 36,
    controlHeight: 40, // 40 px yuvarlak kontroller
  },
};
