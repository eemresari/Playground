// topology.js: iskelet ve el bağlantı tabloları (saf veri; MediaPipe Pose 33 / Hand 21 nokta düzeni). Sayı değil, topoloji sabitidir.
// Yüz noktaları (0..10) çizilmez: yüz zaten yüz elipsiyle gösterilir; iskelet gövde ve uzuvlardır.

/** Poz-lite 33 nokta: gövde ve uzuvlar (omuz, dirsek, bilek, el, kalça, diz, ayak bileği, ayak). */
export const POSE_CONNECTIONS = Object.freeze([
  [11, 12], // omuzlar
  [11, 13], [13, 15], // sol kol
  [12, 14], [14, 16], // sağ kol
  [15, 17], [15, 19], [15, 21], [17, 19], // sol el
  [16, 18], [16, 20], [16, 22], [18, 20], // sağ el
  [11, 23], [12, 24], [23, 24], // gövde
  [23, 25], [25, 27], [27, 29], [27, 31], [29, 31], // sol bacak
  [24, 26], [26, 28], [28, 30], [28, 32], [30, 32], // sağ bacak
]);

/** Gövde noktaları (yüz hariç); nokta çizimi bu indekslerle sınırlıdır. */
export const POSE_BODY_POINTS = Object.freeze([11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]);

/** El 21 nokta (bilek 0; her parmak 4 eklem). */
export const HAND_CONNECTIONS = Object.freeze([
  [0, 1], [1, 2], [2, 3], [3, 4], // başparmak
  [0, 5], [5, 6], [6, 7], [7, 8], // işaret
  [5, 9], [9, 10], [10, 11], [11, 12], // orta
  [9, 13], [13, 14], [14, 15], [15, 16], // yüzük
  [13, 17], [17, 18], [18, 19], [19, 20], // serçe
  [0, 17], // avuç kenarı
]);
