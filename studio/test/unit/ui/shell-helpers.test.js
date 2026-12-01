// shell-helpers.test.js: kabuğun DOM'suz saf yardımcıları (ui/shell.js). İnceleme #6: boş aralık kutusu reddi.
import { describe, it, expect } from 'vitest';
import { parseRangeInput } from '../../../src/ui/shell.js';

describe('parseRangeInput (bağlantı aralığı kutusu)', () => {
  it('boş ya da yalnız boşluk → null (Number(\'\') 0 olurdu)', () => {
    for (const raw of ['', '   ', '\t', null, undefined]) expect(parseRangeInput(raw), String(raw)).toBeNull();
  });

  it('sayı değil / sonlu değil → null', () => {
    for (const raw of ['abc', '1..2', 'Infinity', 'NaN', '1e999']) expect(parseRangeInput(raw), raw).toBeNull();
  });

  it('sayılar: eksi, ondalık nokta ve virgül, boşluk kırpılır, 0 geçerli', () => {
    expect(parseRangeInput('0')).toBe(0);
    expect(parseRangeInput(' -2.5 ')).toBe(-2.5);
    expect(parseRangeInput('0,75')).toBe(0.75);
    expect(parseRangeInput('10')).toBe(10);
  });
});
