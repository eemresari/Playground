// hand/config.js: El operatörünün sayıları (ADR-0006 madde 5). Koda sayı gömülmez.
// Landmark indisleri MediaPipe HandLandmarker şemasıdır (21 nokta). Filtre (1€) sağlayıcıdadır; burada yok.

export const handConfig = {
  order: 40, // kütüphanede sıra (shape 10, lfo 20, audio 30)

  hands: [
    { value: 'any', label: 'Herhangi' },
    { value: 'left', label: 'Sol' },
    { value: 'right', label: 'Sağ' },
  ],
  defaults: { hand: 'any', mirror: false },

  landmarks: 21,
  maxHands: 2, // count çıkışının üst sınırı (sağlayıcının numHands'ine EŞİT)
  // Ölçüler 16:9 kamera uzayında piksel oranıdır; x şu en-boy oranıyla çarpılır (sağlayıcı config.inputs.camera 1280×720).
  aspect: 16 / 9,

  index: {
    wrist: 0,
    thumbTip: 4,
    indexTip: 8,
    palm: [0, 5, 9, 13, 17], // avuç merkezi = bu noktaların ortalaması
    fingerTips: [8, 12, 16, 20], // open: baş parmak hariç
    sizeRef: 9, // el boyu = bilek ↔ orta parmak kökü (MCP) mesafesi
  },

  // pinch: baş–işaret ucu mesafesi / el boyu. closedRatio'da 1 (kıstırılmış), openRatio ve üstünde 0.
  pinchRatio: { closed: 0.15, open: 1.0 },
  // open: parmak ucu–bilek mesafesi / el boyu ortalaması. closed'da 0 (yumruk), open'da 1 (tam açık).
  openRatio: { closed: 1.0, open: 1.9 },
  minSize: 1e-4, // el boyu bunun altındaysa (dejenere) pinch/open NaN
};
