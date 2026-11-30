// lab/ses/config.js: D1 ses denemesi sayıları (ADR-0006 madde 5). Ortak sayılar (fikstür, mikrofon) lab/config.js'te.
// Eşik kararı testte verilir (test/e2e/lab/ses.spec.js, lab/ses/ses.lab.test.js); sayfa kendini onaylamaz.
export const ses = {
  id: 'ses',

  // Meyda (saf extract, Float32Array) ve kendi öznitelikleri için kareleme
  frame: {
    bufferSize: 1024, // 2'nin kuvveti (Meyda şartı); 48 kHz'de 21,3 ms
    hopSize: 512, // RMS dizisinin örnekleme hızı = sampleRate / hopSize = 93,75 Hz
    sampleRate: 48_000, // Meyda.sampleRate elle (extract AudioContext'ten okumaz)
    windowing: 'hanning', // Meyda varsayılanı
    features: ['rms', 'energy', 'spectralCentroid', 'spectralFlux', 'spectralRolloff', 'zcr', 'amplitudeSpectrum'],
  },

  // Bant enerjileri (Hz): Meyda'da yok, genlik spektrumundan toplanır (kendi katmanımız)
  bands: { bas: [20, 150], orta: [150, 2000], tiz: [2000, 8000] },

  // RMS dizisinin baskın frekansı: DFT taraması (Hz)
  dominant: { minHz: 0.5, maxHz: 10, stepHz: 0.01 },

  // Tepe bulma (RMS dizisi): eşik = en büyük değerin oranı; iki tepe arası en az bu süre
  peaks: { thresholdRatio: 0.5, minDistanceMs: 250 },

  // Canlı yol (AudioContext + ScriptProcessor + AnalyserNode + AudioWorklet)
  live: {
    meydaBufferSize: 1024, // ScriptProcessor blok boyutu (kare/hop aynı)
    analyserFftSize: 2048,
    analyserSmoothing: 0, // ham kare; yumuşatma operatörde
    minSeconds: 6, // BPM kilitlense bile en az bu kadar topla (ms/blok örnek sayısı)
    maxSeconds: 20, // kilitlenmezse bu sürede bırak
    startupSeconds: 0.2, // kaynağı başlatmadan önce grafiği bağlama payı
  },

  // realtime-bpm-analyzer: ?worklet=blob (varsayılan, kütüphane blob: URL yükler) | url (processor dosyası dev sunucudan)
  bpm: {
    workletParam: 'worklet',
    workletModes: ['blob', 'url'],
    tempoRange: { min: 90, max: 180 }, // kütüphane varsayılanı; 120 içinde
  },

  // Kabul sayıları (F4-plan K10, K11); testler okur. Sayfa kendini onaylamaz.
  accept: {
    dominantHz: { value: 2, tol: 0.1 }, // K10: RMS dizisinin baskın frekansı
    peaks: { value: 20, tol: 1 }, // K10: 10 s'de tepe sayısı
    bpm: { value: 120, tol: 2 }, // K11: yarım/çift katı ret (tolerans dar)
    firstKickMaxS: 3, // K11: ilk vuruş (canlı, bağlama göre)
    liveDropMaxPct: 10, // ScriptProcessor blok kaybı (ölçüm sağlığı; üstü = ana iş parçacığı tıkanıyor)
  },

  // Mikrofon elle denemesi: gösterge yenileme aralığı
  display: { intervalMs: 100 },
};
