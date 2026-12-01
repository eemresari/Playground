// U-EL-QR (K11): qrcode -> PNG -> pngjs -> jsqr turu URL'yi geri verir; SVG yerel ve dış bağlantısız.
import { describe, it, expect } from 'vitest';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';
import jsQR from 'jsqr';
import { qrSvg, svgDataUri } from '../../../electron/lib/qr.js';

const URL_TEXT = 'http://192.168.1.20:8790/?t=AbCdEfGhIjKlMnOpQrStUv';

describe('qr (U-EL-QR, K11)', () => {
  it('K11 U-EL-QR-1 PNG -> pngjs -> jsqr çözümü = URL', async () => {
    const buf = await QRCode.toBuffer(URL_TEXT, { type: 'png', margin: 4, errorCorrectionLevel: 'M', width: 360 });
    const png = PNG.sync.read(buf);
    const res = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
    expect(res, 'jsqr QR bulamadı').not.toBeNull();
    expect(res.data).toBe(URL_TEXT);
  });

  it('K11 U-EL-QR-2 SVG çıktısı <svg ile başlar (xml başlığı dahil değil), boş değil', async () => {
    const svg = await qrSvg(URL_TEXT);
    expect(svg.trimStart().startsWith('<svg')).toBe(true);
    expect(svg).toContain('</svg>');
  });

  it('K11 U-EL-QR-3 SVG dış bağlantı içermez (href/src ile sınırlı; xmlns ad alanı sayılmaz)', async () => {
    const svg = await qrSvg(URL_TEXT);
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
    const refs = [...svg.matchAll(/\b(?:xlink:href|href|src)\s*=\s*["']([^"']*)["']/gi)].map((m) => m[1]);
    for (const r of refs) expect(r, `dış bağlantı: ${r}`).not.toMatch(/^(https?:)?\/\//i);
    expect(svg).not.toMatch(/<(script|image|use|foreignObject)\b/i);
    expect(svg).not.toMatch(/url\(\s*['"]?https?:/i);
  });

  it('K11 U-EL-QR-4 svgDataUri geri çözülünce özgün SVG; data:image/svg+xml', async () => {
    const svg = await qrSvg(URL_TEXT);
    const uri = svgDataUri(svg);
    expect(uri.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    expect(decodeURIComponent(uri.slice(uri.indexOf(',') + 1))).toBe(svg);
  });

  it('K11 U-EL-QR-5 SVG boyutu ve renkleri: width=360, siyah üstü beyaz', async () => {
    const svg = await qrSvg(URL_TEXT, { size: 360 });
    expect(svg).toMatch(/width="360"/);
    expect(svg.toLowerCase()).toContain('#000000');
    expect(svg.toLowerCase()).toContain('#ffffff');
  });
});
