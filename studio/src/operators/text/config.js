// text/config.js: Metin operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Atlas üretim betiği (scripts/make-font-atlas.mjs, Node) `atlas` ve `fonts` bölümlerini buradan okur: bu dosya
// Node'da çalışır (three/DOM/?raw içe aktarma yok).

export const textConfig = {
  order: 30, // kütüphanede sıra (shape 10, line 20)
  maxLength: 200, // `text` parametresi en çok bu kadar karakter (satır sonu dahil)

  /** Kütüphanedeki yazı tipleri. `atlas`: public/fonts/msdf/<atlas>.{json,png}; `ctx.assets.font(atlas)`.
   *  Atlas seçilince yüklenir (varsayılan hep yüklü). İsteğe bağlı `fontSize`: atlas glif boyu (tek sayfaya sığmazsa küçült).
   *  Retro fontlar Google Fonts (OFL-1.1); değişken fontlar (-VF) varsayılan örnekleriyle üretilir. */
  fonts: {
    manrope: { label: 'Manrope', weight: 700, atlas: 'manrope-700', source: 'manrope-bold.ttf' },
    dmmono: { label: 'DM Mono', weight: 400, atlas: 'dmmono-400', source: 'DMMono-Regular.ttf' },
    // Terminal / bilgisayar
    vt323: { label: 'VT323 · terminal', weight: 400, atlas: 'vt323-400', source: 'VT323-Regular.ttf' },
    ibmplexmono: { label: 'IBM Plex Mono · terminal', weight: 500, atlas: 'ibmplexmono-500', source: 'IBMPlexMono-Medium.ttf' },
    spacemono: { label: 'Space Mono · retro mono', weight: 700, atlas: 'spacemono-700', source: 'SpaceMono-Bold.ttf' },
    novamono: { label: 'Nova Mono · bilim kurgu', weight: 400, atlas: 'novamono-400', source: 'NovaMono.ttf' },
    majormono: { label: 'Major Mono · 70ler bilgisayar', weight: 400, atlas: 'majormono-400', source: 'MajorMonoDisplay-Regular.ttf' },
    // Piksel / oyun
    pressstart: { label: 'Press Start 2P · 8-bit', weight: 400, atlas: 'pressstart2p-400', source: 'PressStart2P-Regular.ttf' },
    pixelify: { label: 'Pixelify Sans · piksel', weight: 400, atlas: 'pixelify-400', source: 'PixelifySans-VF.ttf' },
    jersey: { label: 'Jersey 10 · arcade', weight: 400, atlas: 'jersey10-400', source: 'Jersey10-Regular.ttf' },
    micro5: { label: 'Micro 5 · LCD piksel', weight: 400, atlas: 'micro5-400', source: 'Micro5-Regular.ttf' },
    // Ekran / LED
    doto: { label: 'Doto · nokta matris', weight: 400, atlas: 'doto-400', source: 'Doto-VF.ttf' },
    // Daktilo / 70-80ler
    courierprime: { label: 'Courier Prime · daktilo', weight: 400, atlas: 'courierprime-400', source: 'CourierPrime-Regular.ttf' },
    monoton: { label: 'Monoton · 80ler neon', weight: 400, atlas: 'monoton-400', source: 'Monoton-Regular.ttf' },
    audiowide: { label: 'Audiowide · retro fütür', weight: 400, atlas: 'audiowide-400', source: 'Audiowide-Regular.ttf' },
    righteous: { label: 'Righteous · 70ler', weight: 400, atlas: 'righteous-400', source: 'Righteous-Regular.ttf' },
    rubikglitch: { label: 'Rubik Glitch · bozuk sinyal', weight: 400, atlas: 'rubikglitch-400', source: 'RubikGlitch-Regular.ttf' },
  },

  aligns: [
    { value: 'left', label: 'Sol' },
    { value: 'center', label: 'Orta' },
    { value: 'right', label: 'Sağ' },
  ],

  defaults: {
    text: 'Merhaba',
    font: 'manrope',
    size: 0.3, // satır yüksekliği (dünya birimi; 2 = ekran yüksekliğinin tamamı)
    x: 0,
    y: 0,
    rotation: 0, // derece
    color: '#ffffff',
    align: 'center',
    // Düzenleme parametreleri (F18b, hepsi `gelismis`); varsayılanlar eski davranıştır.
    maxChars: 0, // 0 = kapalı
    maxWords: 0, // 0 = kapalı
    wrapWidth: 0, // dünya birimi, 0 = kapalı
    lineHeight: 1, // çarpan (atlasın satır yüksekliği x bu)
    letterSpacing: 0, // em (yazı tipi boyu x bu)
    case: 'asis',
  },

  /** Büyük/küçük harf yerel ayarı: 'auto' = metin Türkçe'ye özgü harf içeriyorsa 'tr' (i→İ, ı→I), yoksa genel kural. */
  locale: 'auto',
  turkishLetters: 'ğĞüÜşŞöÖçÇıİ',

  cases: [
    { value: 'asis', label: 'Olduğu gibi' },
    { value: 'upper', label: 'BÜYÜK HARF' },
    { value: 'lower', label: 'küçük harf' },
  ],

  /** 0 = kapalı; açıkken min..max. `off` kapalı değeri. `quantPx`: sarma genişliğinin atlas birimine yuvarlama adımı
   *  (size sinyale bağlıyken yeniden kurulumu seyreltir). */
  wrap: {
    maxChars: { off: 0, min: 8, max: 80, step: 1 },
    maxWords: { off: 0, min: 1, max: 12, step: 1 },
    wrapWidth: { min: 0, max: 6, step: 0.01 }, // dünya birimi; x aralığının tamamı (2 x 3)
    quantPx: 8,
  },

  ranges: {
    size: { min: 0.02, max: 2, step: 0.01 },
    x: { min: -3, max: 3, step: 0.01 }, // yarı genişlik outAspect: 21:9 = 2,33, 32:9 = 3,56
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
    lineHeight: { min: 0.6, max: 2, step: 0.01 },
    letterSpacing: { min: -0.1, max: 0.5, step: 0.01 },
  },

  /** Düzenle sınırı (`bounds()`): taban ve boş metin kutusu. */
  bounds: {
    min: 0.02, // dünya birimi; sınır hiçbir zaman bundan küçük/sıfır olmaz
    emptyWidthRatio: 1, // boş metinde genişlik = size x bu
  },

  /** Atlas üretimi (msdf-bmfont-xml; dev-time, çalışma anında üretim yok). */
  atlas: {
    sourceDir: 'assets-src/fonts', // TTF + OFL.txt (repoda)
    outDir: 'public/fonts/msdf', // JSON + PNG (repoda)
    fontSize: 72, // glif piksel boyu
    distanceRange: 8,
    textureSize: [1024, 1024],
    padding: 4,
    asciiFrom: 32,
    asciiTo: 126,
    extra: 'ğĞüÜşŞıİöÖçÇâîû·–—‘’“”…€₺°', // ASCII dışı ek karakterler
    // Eksik olursa üretim HATA verir (Türkçe kapsam, K13). `extra`'daki diğer eksikler uyarı.
    required: 'ğĞşŞıİçÇöÖüÜ',
  },
};
