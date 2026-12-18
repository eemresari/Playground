// Glif şekli (operators/_shared/glyphShape.js): BMFont kutusu → kare sprite uv eşlemesi. Saf; GPU yok.
import { describe, it, expect } from 'vitest';
import { glyphRects, glyphShapeConfig } from '../../src/operators/_shared/glyphShape.js';

const font = (chars) => ({ common: { scaleW: 100, scaleH: 200 }, chars });

describe('glyphRects', () => {
  it('kutu merkezi atlas uv (flipY), en uzun kenar kareye sığar, yarı boy kırpma içindir', () => {
    const [r] = glyphRects(font([{ id: 65, x: 10, y: 20, width: 20, height: 40 }]));
    expect(r.center[0]).toBeCloseTo(0.2); // (10 + 10) / 100
    expect(r.center[1]).toBeCloseTo((200 - 20 - 20) / 200); // flipY: v = (H − y − h/2) / H
    expect(r.scale).toEqual([40 / 100, 40 / 200]); // s = max(w, h)
    expect(r.half).toEqual([10 / 100, 20 / 200]);
  });

  it('boşluk ve boş glifler atlanır; en çok maxGlyphs döner', () => {
    const chars = [
      { id: 32, x: 0, y: 0, width: 0, height: 0 },
      { id: 33, x: 0, y: 0, width: 0, height: 5 },
      ...Array.from({ length: 10 }, (_, i) => ({ id: 40 + i, x: i, y: 0, width: 4, height: 4 })),
    ];
    expect(glyphRects(font(chars))).toHaveLength(10);
    expect(glyphRects(font(chars), 3)).toHaveLength(3);
  });

  it('bozuk girdi boş liste döner', () => {
    expect(glyphRects(undefined)).toEqual([]);
    expect(glyphRects({ chars: null })).toEqual([]);
  });

  it('nokta varsayılanı sabit', () => {
    expect(glyphShapeConfig.dotValue).toBe('nokta');
  });
});
