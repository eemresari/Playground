// config.js — HTML Kaynak (deneme) parametreleri ve ölçüm sayıları. Platform sayıları src/config.js'te.

export const htmlSourceConfig = {
  mode: 'split', // 'split' | 'white' | 'plasma'
  resolution: '540p', // resolutions[].value
  intensity: 1, // ışık çarpanı (gövde maskesiyle çarpılır; yüz koruma platformda)
};

export const modes = [
  { label: 'Bölünmüş', value: 'split' }, // sol kırmızı, sağ mavi (yön/renk testi)
  { label: 'Beyaz', value: 'white' }, // düz beyaz (yüz koruma testi)
  { label: 'Plazma', value: 'plasma' }, // animasyonlu (maliyet ölçümü)
];

export const resolutions = [
  { label: '960×540', value: '540p', w: 960, h: 540 },
  { label: '1920×1080', value: '1080p', w: 1920, h: 1080 },
];

export const ranges = {
  intensity: [0, 2, 0.01],
};

// Kaynak sayfa: aynı origin, ekran dışı iframe. URL yerel (public/), çalışma anında dış kaynak yok.
export const source = {
  url: './html-sources/split-plasma/index.html', // sayfa belgesine göre (Vite base './')
  // 'host': çizimi efektin update'i sürer (page.studioRender(t)); ekran dışı iframe'de rAF kısılmasından bağımsız ve
  //         kopya ile aynı kareyle eşzamanlı. 'self': sayfa kendi rAF döngüsünü çalıştırır.
  drive: 'host',
  offscreenLeftPx: -20000, // iframe'in sol konumu (ekran dışı; display:none/visibility:hidden değil, render sürsün)
  loadTimeoutMs: 8000, // iframe load beklemesi
};

// Panel istatistikleri: kopya süresi son N kopyanın p50/p95'i, kaynak FPS en az bu aralıkla yenilenir.
export const stats = {
  copyWindow: 120,
  fpsMinIntervalMs: 500,
};

// Ölçüm (instance.measure()). Sayılar tek yerde.
export const measure = {
  frames: 300, // her faz (kapalı / açık) için kaydedilen kare
  warmupFrames: 30, // faz başında atılan kare (shader/texture ısınması, faz geçişi)
  mode: 'plasma', // ölçüm modu (animasyonlu: her karede içerik değişir)
  gpuEveryFrames: 5, // timestamp-query çözümleme sıklığı (bir çözümleme son karenin GPU süresini verir)
  timeoutPerFrameMs: 200, // faz zaman aşımı = frames × bu + sabit
  timeoutBaseMs: 15000,
  readyTimeoutMs: 10000, // çözünürlük/mod değişimi sonrası iframe hazır beklemesi
};
