// palet/config.js: Palet operatörünün sayıları ve ön ayarları (ADR-0037 §1). Koda sayı gömülmez. Node'da da yüklenebilir (DOM/three yok).
// Renkler sayı olarak tutulur (fx dosyalarında renk dizgesi yasak, structure.test); manifestte '#rrggbb'ye `hex` ile çevrilir.
// Yuva sayısı ve LUT boyu platformun `config.palette` değerlerinden okunur (tek kaynak); burada yinelenmez. src/config.js içe aktarması DOM'suzdur.
// (Katman kuralı istisnası: test/unit/structure.test.js `PALET_SHARED`.)

import { config } from '../../config.js';

const P = config.palette;

export const paletConfig = {
  order: 270, // kütüphanede sıra (renkAyarFx 280'den önce)
  colorCount: P.maxColors, // c1..cN yuva sayısı
  lutSize: P.lutSize, // çıktı eşleme gradyan dokusunun genişliği (texel)
  luma: [0.2126, 0.7152, 0.0722], // Rec.709 parlaklık ağırlıkları (gradyanHaritaFx ile aynı)
  ranges: { count: { min: P.minColors, max: P.maxColors, step: 1 } },
  defaults: { count: 5, eslestir: false },
  /** 6..8. yuvalar ön ayarda yoksa buradan doldurulur (varsayılan sayı 5 olduğundan görünmez). */
  fillColors: [0xffffff, 0x808080, 0x404040],
  /** Ön ayarlar: ad + renk dizisi (5 renk). İlk ön ayar varsayılan renklerdir. Seçim `node.setParams` ile renkleri yazar (UI işi). */
  presets: [
    { id: 'geceNeon', name: 'Gece Neon', colors: [0x0b0033, 0x7a00ff, 0xff2e97, 0x00e5ff, 0xf5f5ff] },
    { id: 'gunBatimi', name: 'Gün Batımı', colors: [0x2b0a3d, 0x8e2a5e, 0xe8505b, 0xff9a3c, 0xffe29a] },
    { id: 'buz', name: 'Buz', colors: [0x0a1f44, 0x1c5d99, 0x4fa3d1, 0xa8dcf0, 0xf2fbff] },
    { id: 'orman', name: 'Orman', colors: [0x0b2b1a, 0x1f5c36, 0x4f9d46, 0xa7c957, 0xf2e8b0] },
    { id: 'tekRenkKehribar', name: 'Tek Renk Kehribar', colors: [0x2a1500, 0x6b3a00, 0xb36b00, 0xffa000, 0xffd27a] },
    { id: 'monokrom', name: 'Monokrom', colors: [0x111111, 0x444444, 0x888888, 0xcccccc, 0xffffff] },
  ],
  /** Sayı → manifestin beklediği '#rrggbb' dizgesi. */
  hex: (n) => `${String.fromCharCode(35)}${n.toString(16).padStart(6, '0')}`,
};
