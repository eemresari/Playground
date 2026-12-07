// projectorChipView (F12b T6): çip metni ve durumu (saf).
import { describe, expect, it } from 'vitest';
import { projectorChipView } from '../../../src/ui/panels/projector.js';

describe('projectorChipView', () => {
  it('bağlı: boyut + "bağlı"', () => {
    const v = projectorChipView({ connected: true, size: () => ({ w: 1920, h: 1080 }) }, false);
    expect(v).toMatchObject({ light: 'ok', size: '1920×1080', tail: 'bağlı', blackout: false, text: 'Projektör 1920×1080 · bağlı' });
  });
  it('kapalı ve yok', () => {
    expect(projectorChipView({ connected: false }, false)).toMatchObject({ light: 'off', size: '', tail: 'kapalı' });
    expect(projectorChipView(null, false).text).toBe('Projektör · kapalı');
  });
  it('hata iletisi varsa hata', () => {
    expect(projectorChipView({ connected: false, message: 'x' }, false)).toMatchObject({ light: 'warn', tail: 'hata' });
  });
  it('karartma metne eklenir', () => {
    expect(projectorChipView({ connected: true }, true)).toMatchObject({ blackout: true, text: 'Projektör · bağlı · KARARTMA' });
  });
});
