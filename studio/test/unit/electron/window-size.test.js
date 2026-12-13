// U-EL-WIN: kontrol penceresi boyutunu çalışma alanına kıstırma (electron/lib/window-size.js, F15b2 T3).
import { describe, it, expect } from 'vitest';
import { fitWindowSize } from '../../../electron/lib/window-size.js';
import { shell } from '../../../electron/config.js';
import { config } from '../../../src/config.js';

const WANT = { width: 1720, height: 900, minWidth: 960, minHeight: 600 };

describe('fitWindowSize', () => {
  it('çalışma alanı yeterliyse boyut aynen kalır', () => {
    expect(fitWindowSize(WANT, { width: 2560, height: 1415 })).toEqual({ ...WANT, x: Math.round((2560 - WANT.width) / 2), y: Math.round((1415 - WANT.height) / 2) });
  });
  it('konum çalışma alanında ortalanır (ofset korunur)', () => {
    // macOS konumsuz pencereyi kaydırıp sağ kenarda kırpıyordu (x=221 → 1579): konum çalışma alanında ortalanır, ofset korunur
    expect(fitWindowSize({ ...WANT, width: 1740 }, { x: 0, y: 38, width: 1800, height: 1131 })).toMatchObject({ x: 30, width: 1740 });
  });
  it('dar ekranda genişlik/yükseklik çalışma alanına kıstırılır, minWidth 960 korunur', () => {
    expect(fitWindowSize(WANT, { width: 1440, height: 875 })).toEqual({ x: 0, y: 0, width: 1440, height: 875, minWidth: 960, minHeight: 600 });
  });
  it('çalışma alanı alt sınırdan küçükse alt sınır da düşer', () => {
    expect(fitWindowSize(WANT, { width: 800, height: 500 })).toEqual({ x: 0, y: 0, width: 800, height: 500, minWidth: 800, minHeight: 500 });
  });
  it('geçersiz çalışma alanı: girdi aynen', () => {
    for (const wa of [null, undefined, {}, { width: 0, height: 0 }, { width: NaN, height: 5 }]) expect(fitWindowSize(WANT, wa)).toEqual(WANT);
  });
  it('shell.window.width = 1440 + libraryDock.width + railWidth (config tek kaynak)', () => {
    const { width, railWidth } = config.ui.libraryDock;
    expect(shell.window.width).toBe(1440 + width + railWidth);
  });
});
