// text/config.js: Metin operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Uzay: projektör uzayı, dikey [-1, 1], yatay [-outAspect, outAspect], y yukarı (ADR-0018 §3).
// Atlas üretim betiği (scripts/make-font-atlas.mjs, Node) `atlas` ve `fonts` bölümlerini buradan okur: bu dosya
// Node'da çalışır (three/DOM/?raw içe aktarma yok).

export const textConfig = {
  order: 30, // kütüphanede sıra (shape 10, line 20)
  maxLength: 200, // `text` parametresi en çok bu kadar karakter (satır sonu dahil)

  /** Kütüphanedeki yazı tipleri. `atlas`: public/fonts/msdf/<atlas>.{json,png}; `ctx.assets.font(atlas)`. */
  fonts: {
    manrope: { label: 'Manrope', weight: 700, atlas: 'manrope-700', source: 'manrope-bold.ttf' },
    dmmono: { label: 'DM Mono', weight: 400, atlas: 'dmmono-400', source: 'DMMono-Regular.ttf' },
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
  },

  ranges: {
    size: { min: 0.02, max: 2, step: 0.01 },
    x: { min: -3, max: 3, step: 0.01 }, // yarı genişlik outAspect: 21:9 = 2,33, 32:9 = 3,56
    y: { min: -1.5, max: 1.5, step: 0.01 },
    rotation: { min: -180, max: 180, step: 1 },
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
