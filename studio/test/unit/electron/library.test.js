// library.js (ADR-0039): çakışmayan ad üretimi ve kütüphane içi yol denetimi.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { existingNamesIn, inLibrary, uniqueName } from '../../../electron/lib/library.js';
import { renameRecent } from '../../../electron/lib/recent.js';

const has = (...names) => {
  const set = new Set(names.map((n) => n.toLowerCase()));
  return (n) => set.has(n);
};

describe('uniqueName', () => {
  it('numbered: en küçük boş N, boşlukları doldurur', () => {
    expect(uniqueName(has(), 'Boş proje', { numbered: true })).toBe('Boş proje 1');
    expect(uniqueName(has('Boş proje 1', 'Boş proje 2'), 'Boş proje', { numbered: true })).toBe('Boş proje 3');
    expect(uniqueName(has('Boş proje 1', 'Boş proje 3'), 'Boş proje', { numbered: true })).toBe('Boş proje 2');
  });
  it('numbered değil: önce taban, sonra 2, 3…', () => {
    expect(uniqueName(has(), 'Sahne')).toBe('Sahne');
    expect(uniqueName(has('Sahne'), 'Sahne')).toBe('Sahne 2');
    expect(uniqueName(has('Sahne', 'Sahne 2', 'Sahne 4'), 'Sahne')).toBe('Sahne 3');
  });
  it('büyük/küçük harf duyarsız (dizin Set\'iyle)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'studyo-lib-'));
    try {
      writeFileSync(join(dir, 'SAHNE.studyo'), '{}');
      writeFileSync(join(dir, 'diger.txt'), '');
      const names = existingNamesIn(dir, 'studyo');
      expect([...names]).toEqual(['sahne']);
      expect(uniqueName((n) => names.has(n), 'sahne')).toBe('sahne 2');
      expect(existingNamesIn(join(dir, 'yok'), 'studyo').size).toBe(0);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it('geçersiz karakterler temizlenir; uzunluk sıra ekini korur', () => {
    expect(uniqueName(has(), 'a/b:c')).toBe('a b c');
    const long = 'x'.repeat(50);
    const out = uniqueName(has(long), long, { maxLength: 50 });
    expect([...out]).toHaveLength(50);
    expect(out.endsWith(' 2')).toBe(true);
  });
});

describe('inLibrary', () => {
  it('doğrudan içindeki dosya evet; alt klasör, dışarısı, dizinin kendisi hayır', () => {
    const dir = join(tmpdir(), 'lib');
    expect(inLibrary(join(dir, 'a.studyo'), dir)).toBe(true);
    expect(inLibrary(join(dir, 'alt', 'a.studyo'), dir)).toBe(false);
    expect(inLibrary(join(dir, '..', 'a.studyo'), dir)).toBe(false);
    expect(inLibrary(join(dir, '..', 'lib2', 'a.studyo'), dir)).toBe(false);
    expect(inLibrary(dir, dir)).toBe(false);
    expect(inLibrary('', dir)).toBe(false);
  });
  it('Windows: harf duyarsız', () => {
    expect(inLibrary('C:\\Belgeler\\Lib\\a.studyo', 'c:\\belgeler\\LIB', 'win32')).toBe(true);
  });
});

describe('renameRecent', () => {
  const e = (path, name, at = 1, tur = 'bos') => ({ path, name, tur, at });
  it('girdiyi aynı sırada, aynı at/tur ile yeni yol+adla değiştirir; girdi değişmez', () => {
    const list = [e('/a', 'A', 3, 'ses'), e('/b', 'B', 2), e('/c', 'C', 1)];
    const out = renameRecent(list, '/b', '/b2', 'B2', 'darwin');
    expect(out).toEqual([e('/a', 'A', 3, 'ses'), e('/b2', 'B2', 2), e('/c', 'C', 1)]);
    expect(list[1].path).toBe('/b');
  });
  it('listede olmayan yol: liste aynen; Windows harf duyarsız', () => {
    const list = [e('C:\\A.studyo', 'A')];
    expect(renameRecent(list, '/yok', '/x', 'X', 'darwin')).toBe(list);
    expect(renameRecent(list, 'c:\\a.studyo', 'C:\\B.studyo', 'B', 'win32')).toEqual([e('C:\\B.studyo', 'B')]);
  });
});
