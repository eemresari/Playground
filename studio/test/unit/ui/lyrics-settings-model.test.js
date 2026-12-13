import { describe, it, expect } from 'vitest';
import { statusText, parseOffset, cacheText } from '../../../src/ui/lyrics-settings-model.js';
import { config } from '../../../src/config.js';

const off = config.inputs.lyrics.offsetMs;

describe('lyrics-settings-model', () => {
  it('statusText: tüm durum kodları Türkçe, bilinmeyen kod "Okunamadı"', () => {
    const expected = {
      off: 'Kapalı', idle: 'Lirik kullanan düğüm yok', notRunning: 'Spotify kapalı',
      denied: 'İzin verilmedi (Sistem Ayarları › Gizlilik › Otomasyon)', unsupported: 'Bu sistemde desteklenmiyor',
      none: 'Bu şarkının sözleri bulunamadı', instrumental: 'Enstrümantal', plain: 'Sözler zamansız', ready: 'Hazır',
      offline: 'Çevrimdışı (önbellek)', error: 'Okunamadı',
    };
    for (const [code, text] of Object.entries(expected)) expect(statusText(code)).toBe(text);
    expect(statusText('???')).toBe('Okunamadı');
  });

  it('parseOffset: tam sayı, işaretli, ondalık virgül ve nokta', () => {
    expect(parseOffset('150', off)).toEqual({ ok: true, value: 150 });
    expect(parseOffset(' -200 ', off)).toEqual({ ok: true, value: -200 });
    expect(parseOffset('+100', off)).toEqual({ ok: true, value: 100 });
    expect(parseOffset('100,0', off)).toEqual({ ok: true, value: 100 });
    expect(parseOffset('99.9', off)).toEqual({ ok: true, value: 100 });
  });

  it('parseOffset: adıma yuvarlar, -0 üretmez', () => {
    expect(parseOffset('120', off)).toEqual({ ok: true, value: 100 });
    expect(parseOffset('130', off)).toEqual({ ok: true, value: 150 });
    const z = parseOffset('-10', off);
    expect(Object.is(z.value, 0)).toBe(true);
  });

  it('parseOffset: sınırlar dahil, dışı reddedilir', () => {
    expect(parseOffset(String(off.min), off).value).toBe(off.min);
    expect(parseOffset(String(off.max), off).value).toBe(off.max);
    expect(parseOffset(String(off.max + 1), off).ok).toBe(false);
    expect(parseOffset(String(off.min - 1), off).ok).toBe(false);
    expect(parseOffset('2000', config).value).toBe(2000); // tüm config de kabul
  });

  it('parseOffset: boş ve sayı olmayan metin ileti verir', () => {
    for (const t of ['', '  ', 'abc', '1e3', '--5', '1,2,3', '-']) {
      const r = parseOffset(t, off);
      expect(r.ok).toBe(false);
      expect(typeof r.message).toBe('string');
    }
  });

  it('cacheText: şarkı sayısı ve bayt birimi', () => {
    expect(cacheText({ files: 12, bytes: 340 * 1024 })).toBe('12 şarkı · 340 KB');
    expect(cacheText({ files: 1, bytes: 512 })).toBe('1 şarkı · 512 B');
    expect(cacheText({ files: 3, bytes: 1.5 * 1024 * 1024 })).toBe('3 şarkı · 1,5 MB');
  });

  it('cacheText: boş ve bilinmeyen', () => {
    expect(cacheText({ files: 0, bytes: 0 })).toBe('Önbellek boş');
    expect(cacheText(null)).toBe('Önbellek okunamadı');
  });
});
