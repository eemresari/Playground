// _template/config.js: operatörün sayıları (ADR-0006 madde 5). Koda sayı gömme; manifest bunları okur.

export const templateConfig = {
  order: 100,
  size: { min: 0.05, max: 2, step: 0.01, default: 0.5 }, // dünya birimi: 2 = kare yüksekliği
  color: '#ffffff',
};
