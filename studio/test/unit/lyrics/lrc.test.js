// lrc.test.js: F18a K1-K3 (parseLrc, lineAt, wordSpans, wordsShownAt). Saf, deterministik.
import { describe, it, expect } from 'vitest';
import { performance } from 'node:perf_hooks';
import { parseLrc, lineAt } from '../../../src/core/lyrics/lrc.js';
import { wordSpans, wordsShownAt, syllables } from '../../../src/core/lyrics/words.js';
import { config } from '../../../src/config.js';

const o = config.inputs.lyrics;
const opts = { pad: o.pad, maxLineSec: o.maxLineSec, minWordSec: o.minWordSec, syllableWeight: o.syllableWeight, charWeight: o.charWeight };

describe('K1 parseLrc', () => {
  it.each([
    ['[01:02.50] a', 62.5],
    ['[01:02.500] a', 62.5],
    ['[01:02] a', 62],
  ])('K1 zaman biçimi %s -> t %f', (src, t) => {
    const r = parseLrc(src);
    expect(r.status).toBe('ready');
    expect(r.lines).toHaveLength(1);
    expect(r.lines[0].t).toBeCloseTo(t, 9);
    expect(r.lines[0].text).toBe('a');
  });

  it('K1 çok etiketli satır 2 satır üretir ve sıralı çıkar', () => {
    const r = parseLrc('[00:30.00] z\n[00:10.00][00:50.00] chorus\n[00:20.00] y');
    expect(r.lines.map((l) => l.t)).toEqual([10, 20, 30, 50]);
    expect(r.lines.filter((l) => l.text === 'chorus')).toHaveLength(2);
  });

  it('K1 [offset:+500] satırları 0,5 sn öne alır', () => {
    const r = parseLrc('[offset:+500]\n[00:10.00] a');
    expect(r.lines[0].t).toBeCloseTo(9.5, 9);
  });

  it('K1 bozuk satır atlanır (fırlatmaz), meta atlanır, zamanlı boş satır korunur', () => {
    const src = '[ar:Biri]\n[ti:Şarkı]\nzamansız satır\n[xx:yy] bozuk\n[99:99.99\n[00:05.00]\n[00:07.00] b';
    let r;
    expect(() => { r = parseLrc(src); }).not.toThrow();
    expect(r.lines).toEqual([{ t: 5, text: '' }, { t: 7, text: 'b' }]);
  });

  it.each([
    ['zamanlı yok + plain', 'yalnız düz', { plain: 'söz söz' }, 'plain'],
    ['hiçbiri', '', {}, 'none'],
    ['undefined girdi', undefined, undefined, 'none'],
  ])('K1 durum: %s -> %s', (_n, text, op, status) => {
    expect(parseLrc(text, op).status).toBe(status);
  });
});

describe('K2 lineAt', () => {
  const lines = [{ t: 1 }, { t: 3 }, { t: 5 }];
  it.each([[0.5, -1], [1, 0], [2.9, 0], [3, 1], [99, 2]])('K2 t=%f -> %i', (t, i) => {
    expect(lineAt(lines, t)).toBe(i);
  });

  it('K2 10 000 satırda 1000 sorgu p95 <= 0,05 ms', () => {
    const big = Array.from({ length: 10000 }, (_, i) => ({ t: i * 0.5 }));
    const xs = [];
    for (let i = 0; i < 1000; i++) {
      const t0 = performance.now();
      lineAt(big, ((i * 7919) % 5000) + 0.25);
      xs.push(performance.now() - t0);
    }
    xs.sort((a, b) => a - b);
    expect(xs[Math.floor(xs.length * 0.95)]).toBeLessThanOrEqual(0.05);
  });
});

describe('K3 wordSpans', () => {
  it('K3 toplam süre = end - start, artan, hepsi > 0', () => {
    const sp = wordSpans('bir iki üç dört beş', 10, 12, opts);
    expect(sp).toHaveLength(5);
    const end = 12 - opts.pad;
    expect(sp[sp.length - 1].t1).toBeCloseTo(end, 9);
    expect(sp.reduce((a, s) => a + (s.t1 - s.t0), 0)).toBeCloseTo(end - 10, 9);
    sp.forEach((s, i) => {
      expect(s.t1 - s.t0).toBeGreaterThan(0);
      if (i > 0) expect(s.t0).toBeGreaterThanOrEqual(sp[i - 1].t1 - 1e-9);
    });
  });

  it('K3 uzun kelime kısa kelimeden uzun sürer', () => {
    expect(syllables('merhaba')).toBeGreaterThan(syllables('ben'));
    const sp = wordSpans('merhaba ben', 0, 3, opts);
    expect(sp[0].t1 - sp[0].t0).toBeGreaterThan(sp[1].t1 - sp[1].t0);
  });

  it('K3 uzun boşlukta end = start + maxLineSec; nextStart null + trackEnd; tek kelime; boş', () => {
    const gap = wordSpans('a b c', 10, 100, opts);
    expect(gap[gap.length - 1].t1).toBeCloseTo(10 + opts.maxLineSec, 9);
    const tail = wordSpans('a b', 10, null, { ...opts, trackEnd: 12 });
    expect(tail[1].t1).toBeCloseTo(12, 9);
    const one = wordSpans('tek', 1, 2, opts);
    expect(one).toHaveLength(1);
    expect(one[0].t0).toBeCloseTo(1, 9);
    expect(one[0].t1).toBeCloseTo(2 - opts.pad, 9);
    expect(wordSpans('   ', 0, 1, opts)).toEqual([]);
    expect(wordSpans('', 0, 1, opts)).toEqual([]);
  });

  it('K3 wordsShownAt 0 -> n monoton', () => {
    const sp = wordSpans('bir iki üç dört', 5, 9, opts);
    let prev = 0;
    for (let t = 4; t <= 10; t += 0.05) {
      const n = wordsShownAt(sp, t);
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
    expect(wordsShownAt(sp, 4)).toBe(0);
    expect(wordsShownAt(sp, 10)).toBe(4);
  });
});
