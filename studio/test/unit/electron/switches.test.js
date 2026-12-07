// Chromium anahtar ayrıştırma (U-EL-PROTO ile aynı grup: saf kabuk yardımcıları).
import { describe, it, expect } from 'vitest';
import { parseSwitches } from '../../../electron/lib/switches.js';

describe('switches', () => {
  it('K3 JSON dizi (boşluklu yol) ve değerde "=" korunur', () => {
    expect(parseSwitches('["--use-file-for-fake-video-capture=/a b/c.y4m","--x=a=b"]')).toEqual([
      ['use-file-for-fake-video-capture', '/a b/c.y4m'],
      ['x', 'a=b'],
    ]);
  });
});
