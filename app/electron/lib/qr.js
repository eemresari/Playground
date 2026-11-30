// qr.js — QR üretimi (yerel, `qrcode` paketi; CDN yok). Siyah üstü beyaz + sessiz bölge: telefon kamerası ve jsqr için.
import QRCode from 'qrcode';

/**
 * @param {string} text
 * @param {{ margin?: number, errorCorrectionLevel?: 'L'|'M'|'Q'|'H', size?: number }} [opts] margin modül sayısı, size piksel
 * @returns {Promise<string>} <svg …> metni
 */
export function qrSvg(text, { margin = 4, errorCorrectionLevel = 'M', size = 360 } = {}) {
  return QRCode.toString(text, {
    type: 'svg',
    margin,
    errorCorrectionLevel,
    width: size,
    color: { dark: '#000000', light: '#ffffff' },
  });
}

/** SVG metnini <img src> için veri URI'sine çevirir (satır içi SVG'yi sayfaya gömmeden). */
export const svgDataUri = (svg) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
