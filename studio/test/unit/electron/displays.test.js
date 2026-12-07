// U-EL-DISP (K8): projektör ekranı seçimi. Saf modül; Electron içe aktarılmaz.
import { describe, it, expect } from 'vitest';
import { chooseDisplay, onDisplaysChanged, frameFor, needsReopen } from '../../../electron/lib/displays.js';

const W = { width: 1280, height: 720 };
const d = (id, x, y, width, height, extra = {}) => ({ id, bounds: { x, y, width, height }, ...extra });
const main = d(1, 0, 0, 1440, 900);
const ext = d(2, 1440, 0, 1920, 1080);
const OPTS = { mode: 'borderless', windowed: W };

describe('displays: chooseDisplay (U-EL-DISP, K8)', () => {
  it('K8 U-EL-DISP-2 iki ekran: ana olmayan seçilir, sınırlar birebir (1440,0,1920x1080)', () => {
    const r = chooseDisplay([main, ext], 1, null, OPTS);
    expect(r.displayId).toBe(2);
    expect(r.bounds).toEqual({ x: 1440, y: 0, width: 1920, height: 1080 });
    expect(r.mode).toBe('borderless');
  });

  it('K8 U-EL-DISP-4 tercih edilen ekran yoksa ana olmayana düşer', () => {
    expect(chooseDisplay([main, ext], 1, 99, OPTS).displayId).toBe(2);
  });

});

describe('displays: onDisplaysChanged (U-EL-DISP-6, K8)', () => {
  const cur = { displayId: 2, mode: 'borderless' };

  it('K8 U-EL-DISP-6 projektör ekranı çıkarıldı: ana ekrana pencere olarak taşınır', () => {
    const r = onDisplaysChanged([main, ext], [main], cur, 1, { windowed: W });
    expect(r.type).toBe('move');
    expect(r.displayId).toBe(1);
    expect(r.mode).toBe('windowed');
    expect(r.bounds).toEqual({ x: 80, y: 90, width: 1280, height: 720 });
    expect(r.removed.map((x) => x.id)).toEqual([2]);
  });

});

describe('displays: çerçeve değişimi (F3 T7b bulgusu)', () => {
  it('K8 U-EL-DISP-9 projektör ekranı sökülünce karar: move+windowed ve çerçeve çevrilir (reopen gerekli)', () => {
    const cur = { displayId: 2, mode: 'borderless' };
    const r = onDisplaysChanged([main, ext], [main], cur, 1, { windowed: W });
    expect(r.type).toBe('move');
    expect(needsReopen(frameFor(cur.mode), r.mode)).toBe(true);
  });
});
