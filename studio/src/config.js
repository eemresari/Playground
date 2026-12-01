// config.js: platform sayıları, tek kaynak (ADR-0006 madde 5). Efektlerin sayıları kendi config.js'lerindedir.
// electron/config.js pencere ve sayfa adlarını buradan okur (ADR-0016 §2).
// Derin dondurulmuştur: çalışma anında hiçbir değer (ör. safety.face.dim/dimMin) yazılamaz. Farklı değer gereken
// test kopyayla çalışır ({ ...config, project: { ...config.project, x } }).

/** Nesneyi ve tüm alt nesnelerini dondurur (özyinelemeli). */
function deepFreeze(obj) {
  for (const value of Object.values(obj)) {
    if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) deepFreeze(value);
  }
  return Object.freeze(obj);
}

export const config = deepFreeze({
  render: {
    clearColor: 0x000000, // çıktı zemini saf siyah (ADR-0006)
    clearAlpha: 1,
    maxPixelRatio: 2,
    maxDt: 0.1, // s; uzun duraklamadan sonra kare adımı sınırı (legacy değeri)
  },

  // Projektör penceresi (projector.html). Motor kontrol penceresinde çalışır, bu pencerenin canvas'ına çizer.
  output: {
    page: 'projector.html',
    windowName: 'studio-projector',
    pollMs: 400, // pencere kapandı / yeniden yüklendi mi kontrolü
    connectTimeoutMs: 10000,
    windowed: { width: 1280, height: 720 },
    // Projektör yokken program hedefinin çözünürlüğü
    virtualWidth: 1920,
    virtualHeight: 1080,
  },

  // Yüz koruma (göz güvenliği): platformdadır, açma/kapama anahtarı YOKTUR (ADR-0006).
  safety: {
    face: {
      dim: 0.85, // yüz üstündeki kısma oranı
      dimMin: 0.7, // kısmanın alt sınırı; hiçbir kaynak bunun altına indiremez
      soft: 0.35, // kısma kenarı yumuşaklığı (yarıçap oranı)
    },
  },

  history: { limit: 1000 },

  autosave: {
    delayMs: 500,
    storageKey: 'studyo.otomatikKayit',
    fileName: 'otomatik-kayit.studyo',
  },

  project: {
    format: 'projeksiyon-studyosu',
    version: 1,
    extension: 'studyo',
    maxBytes: 20_000_000,
    // Graph boyutu sınırları (dosya şeması, store.load ve ekleme komutları): yüklemeyi doğrusal ve sınırlı tutar
    maxNodes: 5000,
    maxConnections: 10000,
    idPattern: '^[A-Za-z][A-Za-z0-9_-]{0,63}$',
    idMaxLength: 64,
    nameMaxLength: 120,
    paramKeyPattern: '^[a-z][A-Za-z0-9_.]*$',
    defaultName: 'Adsız',
  },

  // Her nesne düğümünün ortak parametreleri (ADR-0018)
  objectParams: {
    opacity: { type: 'number', min: 0, max: 1, default: 1, label: 'Opaklık' },
  },

  // Sinyal bağlantısı eşlemesi (ADR-0017 §1): eğri adları ve smooth aralığı (core/graph şeması)
  connection: {
    curves: ['linear', 'ease-in', 'ease-out', 'ease-in-out'],
    smooth: { min: 0, max: 1, default: 0 },
  },

  // Kimlik üretimi (core/graph/ids.js): önek + `length` rastgele karakter; çakışmada en çok `maxAttempts` deneme
  ids: { nodePrefix: 'n_', connectionPrefix: 'c_', length: 8, maxAttempts: 32 },

  // Kontrol penceresi (F5 tasarımsız teknik kabuk, ui/shell.js; F6 Sahne görünümüyle değişir)
  ui: {
    appTitle: 'Projeksiyon Stüdyosu', // pencere başlığı: `<proje adı> · <appTitle>`
    titleSeparator: ' · ',
    addOperator: 'shape', // "Şekil ekle" düğmesinin operatörü
    statusMs: 4000, // durum satırı iletisinin görünme süresi
  },

  // Test kancaları yalnız `?test=1` ve paketsiz sürümde açılır
  test: { query: 'test' },
});
