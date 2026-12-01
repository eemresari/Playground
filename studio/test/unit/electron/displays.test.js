// U-EL-DISP (K8): projektör ekranı seçimi. Saf modül; Electron içe aktarılmaz.
import { describe, it, expect } from 'vitest';
import { chooseDisplay, onDisplaysChanged, centeredBounds, frameFor, needsReopen } from '../../../electron/lib/displays.js';

const W = { width: 1280, height: 720 };
const d = (id, x, y, width, height, extra = {}) => ({ id, bounds: { x, y, width, height }, ...extra });
const main = d(1, 0, 0, 1440, 900);
const ext = d(2, 1440, 0, 1920, 1080);
const OPTS = { mode: 'borderless', windowed: W };

describe('displays: chooseDisplay (U-EL-DISP, K8)', () => {
  it('K8 U-EL-DISP-1 tek ekran: ana ekran, windowed, 1280x720 ortalı', () => {
    const r = chooseDisplay([main], 1, null, OPTS);
    expect(r.displayId).toBe(1);
    expect(r.mode).toBe('windowed');
    expect(r.bounds).toEqual({ x: 80, y: 90, width: 1280, height: 720 });
  });

  it('K8 U-EL-DISP-2 iki ekran: ana olmayan seçilir, sınırlar birebir (1440,0,1920x1080)', () => {
    const r = chooseDisplay([main, ext], 1, null, OPTS);
    expect(r.displayId).toBe(2);
    expect(r.bounds).toEqual({ x: 1440, y: 0, width: 1920, height: 1080 });
    expect(r.mode).toBe('borderless');
  });

  it('K8 U-EL-DISP-2b mod seçeneği (fullscreen) ana olmayan ekranda korunur', () => {
    expect(chooseDisplay([main, ext], 1, null, { mode: 'fullscreen', windowed: W }).mode).toBe('fullscreen');
  });

  it('K8 U-EL-DISP-3 tercih kimliği varsa o ekran seçilir (ana olmayan değil)', () => {
    const third = d(3, 3360, 0, 1280, 720);
    expect(chooseDisplay([main, ext, third], 1, 3, OPTS).displayId).toBe(3);
    // tercih ana ekransa pencere olarak ana ekranda açılır
    const r = chooseDisplay([main, ext], 1, 1, OPTS);
    expect(r.displayId).toBe(1);
    expect(r.mode).toBe('windowed');
  });

  it('K8 U-EL-DISP-4 tercih edilen ekran yoksa ana olmayana düşer', () => {
    expect(chooseDisplay([main, ext], 1, 99, OPTS).displayId).toBe(2);
  });

  it('K8 U-EL-DISP-4b tercih yok + tek ekran + tercih kimliği yok: ana ekran', () => {
    expect(chooseDisplay([main], 1, 99, OPTS).displayId).toBe(1);
  });

  it('K8 U-EL-DISP-5 ana ekran solda / sağda / üstte (negatif koordinat): sınırlar birebir', () => {
    // dış ekran ana ekranın solunda
    const left = d(2, -1920, 0, 1920, 1080);
    expect(chooseDisplay([main, left], 1, null, OPTS).bounds).toEqual({ x: -1920, y: 0, width: 1920, height: 1080 });
    // dış ekran üstünde
    const above = d(2, 0, -1080, 1920, 1080);
    expect(chooseDisplay([main, above], 1, null, OPTS).bounds).toEqual({ x: 0, y: -1080, width: 1920, height: 1080 });
    // ana ekran negatif koordinatta, tek ekran: ortalama negatif koordinatla çalışır
    const negMain = d(1, -1440, -200, 1440, 900);
    expect(chooseDisplay([negMain], 1, null, OPTS).bounds).toEqual({ x: -1440 + 80, y: -200 + 90, width: 1280, height: 720 });
    // ana ekran sağda (dış ekran solda, ana ekran x=1920)
    const rightMain = d(1, 1920, 0, 1440, 900);
    const r = chooseDisplay([left, rightMain].map((x) => (x.id === 2 ? d(2, 0, 0, 1920, 1080) : x)), 1, null, OPTS);
    expect(r.displayId).toBe(2);
    expect(r.bounds).toEqual({ x: 0, y: 0, width: 1920, height: 1080 });
  });

  it('K8 U-EL-DISP-5b ana kimlik bilinmiyorsa primary:true işaretli, o da yoksa ilk ekran ana sayılır', () => {
    expect(chooseDisplay([ext, d(1, 0, 0, 1440, 900, { primary: true })], null, null, OPTS).displayId).toBe(2);
    expect(chooseDisplay([main, ext], null, null, OPTS).displayId).toBe(2); // ilk = ana → diğeri hedef
  });

  it('K8 U-EL-DISP-5c ekran 1280x720\'den küçükse pencere ekrana sığdırılır', () => {
    expect(centeredBounds({ x: 0, y: 0, width: 1024, height: 600 }, W)).toEqual({ x: 0, y: 0, width: 1024, height: 600 });
    expect(chooseDisplay([d(1, 0, 0, 1024, 600)], 1, null, OPTS).bounds).toEqual({ x: 0, y: 0, width: 1024, height: 600 });
  });

  it('K8 U-EL-DISP-5d boş liste: ekransız, windowed varsayılan', () => {
    const r = chooseDisplay([], null, null, OPTS);
    expect(r.displayId).toBeNull();
    expect(r.mode).toBe('windowed');
  });

  it('K8 varsayılanlar electron/config.js\'ten gelir: tek ekranda 1280x720 windowed', () => {
    const r = chooseDisplay([main], 1);
    expect(r.mode).toBe('windowed');
    expect(r.bounds.width).toBe(1280);
    expect(r.bounds.height).toBe(720);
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

  it('K8 U-EL-DISP-6b ekran eklendi: değişiklik yok, eklenen bildirilir', () => {
    const third = d(3, 3360, 0, 1280, 720);
    const r = onDisplaysChanged([main, ext], [main, ext, third], cur, 1, { windowed: W });
    expect(r.type).toBe('none');
    expect(r.added.map((x) => x.id)).toEqual([3]);
    expect(r.removed).toEqual([]);
  });

  it('K8 U-EL-DISP-6c projektör penceresi yoksa (current null) hiçbir şey yapılmaz', () => {
    expect(onDisplaysChanged([main, ext], [main], null, 1).type).toBe('none');
  });

  it('K8 U-EL-DISP-6d projektör ekranının çözünürlüğü değişti: yeni sınırlara oturt; windowed ise dokunma', () => {
    const resized = d(2, 1440, 0, 2560, 1440);
    const r = onDisplaysChanged([main, ext], [main, resized], cur, 1, { windowed: W });
    expect(r.type).toBe('move');
    expect(r.bounds).toEqual({ x: 1440, y: 0, width: 2560, height: 1440 });
    expect(r.displayId).toBe(2);
    expect(onDisplaysChanged([main, ext], [main, resized], { displayId: 2, mode: 'windowed' }, 1).type).toBe('none');
  });

  it('K8 U-EL-DISP-6e değişmeyen liste: none', () => {
    expect(onDisplaysChanged([main, ext], [main, ext], cur, 1).type).toBe('none');
  });
});

describe('displays: çerçeve değişimi (F3 T7b bulgusu)', () => {
  it('K8 U-EL-DISP-7 frameFor: yalnız windowed çerçeveli', () => {
    expect(frameFor('windowed')).toBe(true);
    expect(frameFor('borderless')).toBe(false);
    expect(frameFor('fullscreen')).toBe(false);
  });

  it('K8 U-EL-DISP-8 needsReopen: çerçeve değişiyorsa true (borderless <-> windowed), değişmiyorsa false', () => {
    expect(needsReopen(false, 'windowed')).toBe(true); // projektör ekranı söküldü: çerçevesiz -> ana ekranda çerçeveli
    expect(needsReopen(true, 'borderless')).toBe(true); // menüden ana ekrandan projektöre
    expect(needsReopen(true, 'windowed')).toBe(false);
    expect(needsReopen(false, 'borderless')).toBe(false);
    expect(needsReopen(false, 'fullscreen')).toBe(false); // ikisi de çerçevesiz
    expect(needsReopen(undefined, 'windowed')).toBe(false); // bilinmiyorsa dokunma
  });

  it('K8 U-EL-DISP-9 projektör ekranı sökülünce karar: move+windowed ve çerçeve çevrilir (reopen gerekli)', () => {
    const cur = { displayId: 2, mode: 'borderless' };
    const r = onDisplaysChanged([main, ext], [main], cur, 1, { windowed: W });
    expect(r.type).toBe('move');
    expect(needsReopen(frameFor(cur.mode), r.mode)).toBe(true);
  });
});
