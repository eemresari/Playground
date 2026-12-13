// F18b K15-K17: text/layout.js saf yardımcıları (applyCase, wrapWords, wordGlyphCounts).
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { operators, registryErrors, paramDefaults } from '../../../src/operators/registry.js';
import { createStore } from '../../../src/core/graph/index.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { wordSpans } from '../../../src/core/lyrics/words.js';
import { config as platformConfig, rng, fixedNow } from '../core/fixtures.js';
import { applyCase, resolveLocale, wrapWords, wordGlyphCounts, wordGlyphCountsByToken, sanitizeText, atlasCodes } from '../../../src/operators/text/layout.js';
import { textConfig as C } from '../../../src/operators/text/config.js';

describe('K15 applyCase (tr)', () => {
  it('i→İ, ı→I, I→ı, İ→i; asis değiştirmez', () => {
    expect(applyCase('i', 'upper', 'tr')).toBe('İ');
    expect(applyCase('ıi', 'upper', 'tr')).toBe('Iİ');
    expect(applyCase('I', 'lower', 'tr')).toBe('ı');
    expect(applyCase('İ', 'lower', 'tr')).toBe('i');
    expect(applyCase('Işık iç', 'asis')).toBe('Işık iç');
    expect(applyCase(undefined, 'upper')).toBe('');
  });
});

describe('K15b yerel ayar sezgisi (locale auto)', () => {
  const loc = (t) => resolveLocale(t, C.locale, C.turkishLetters);
  it('İngilizce "infinity" upper → INFINITY; Türkçe "istanbul ığdır" upper → İSTANBUL IĞDIR', () => {
    expect(C.locale).toBe('auto');
    expect(applyCase('infinity', 'upper', loc('infinity'))).toBe('INFINITY');
    expect(applyCase('istanbul ığdır', 'upper', loc('istanbul ığdır'))).toBe('İSTANBUL IĞDIR');
    expect(resolveLocale('x', 'tr', C.turkishLetters)).toBe('tr');
  });
});

describe('K16 wrapWords', () => {
  const lines = (t, o) => wrapWords(t, o).split('\n');
  it('0/0 metni değiştirmez', () => {
    expect(wrapWords('bir iki\nüç', {})).toBe('bir iki\nüç');
    expect(wrapWords('a  b', { maxChars: 0, maxWords: 0 })).toBe('a  b');
  });
  it('maxChars: satır sınırı aşılmaz, kelime bölünmez', () => {
    const t = 'bir iki üç dört beş';
    const out = lines(t, { maxChars: 10 });
    expect(out.every((l) => [...l].length <= 10)).toBe(true);
    expect(out.join(' ')).toBe(t);
  });
  it('maxWords: satır başına en çok n kelime', () => {
    expect(lines('bir iki üç dört beş altı', { maxWords: 2 })).toEqual(['bir iki', 'üç dört', 'beş altı']);
  });
  it('ikisi birden en kısıtlayıcı kazanır', () => {
    // maxWords 4 tek başına 4 kelime verirdi; maxChars 7 daha dar
    expect(lines('aa bb cc dd ee ff', { maxWords: 4, maxChars: 8 })).toEqual(['aa bb cc', 'dd ee ff']);
    expect(lines('aaaa bbbb cccc', { maxWords: 1, maxChars: 80 })).toEqual(['aaaa', 'bbbb', 'cccc']);
  });
  it('son satırda tek kelime kalırsa dengeler', () => {
    expect(lines('a b c d e', { maxWords: 3 })).toEqual(['a b c', 'd e']);
    expect(lines('a b c d', { maxWords: 3 })).toEqual(['a b', 'c d']);
  });
  it('uzun tek kelime bölünmez, kendi satırında taşar', () => {
    expect(lines('kısa uzuncacıkbirkelime x', { maxChars: 8 })).toEqual(['kısa', 'uzuncacıkbirkelime', 'x']);
  });
  it('mevcut \\n korunur, her paragraf ayrı sarılır', () => {
    expect(lines('a b c d\ne f', { maxWords: 2 })).toEqual(['a b', 'c d', 'e f']);
    expect(lines('a\n\nb', { maxWords: 2 })).toEqual(['a', '', 'b']);
  });
  it('boş ve yalnız boşluk güvenli', () => {
    expect(wrapWords('', { maxWords: 2 })).toBe('');
    expect(wrapWords('   ', { maxChars: 8 })).toBe('');
    expect(wrapWords(null, { maxWords: 2 })).toBe('');
  });
});

describe('K17 wordGlyphCounts', () => {
  it('kelime sonuna kadar kümülatif; boşluk ve \\n saymaz', () => {
    expect(wordGlyphCounts('ab cd')).toEqual([2, 4]);
    expect(wordGlyphCounts('  ab   cd \n ef ')).toEqual([2, 4, 6]);
    expect(wordGlyphCounts('')).toEqual([]);
    expect(wordGlyphCounts('   ')).toEqual([]);
  });
  it('sanitize sonrası metne göre sayılır (Türkçe harfler 1 glif)', () => {
    const codes = atlasCodes({ chars: [...'abğş'].map((c) => ({ id: c.codePointAt(0) })) });
    const { text } = sanitizeText('ağ 😀x şb', codes);
    expect(text).toBe('ağ  şb');
    expect(wordGlyphCounts(text)).toEqual([2, 4]);
  });
});

describe('K17b wordGlyphCountsByToken (sağlayıcı kelime sayısıyla aynı)', () => {
  const san = (t) => sanitizeText(t, atlasCodes(fontJson('manrope-700'))).text;
  it.each(['♪ la la', '😀 bir iki', 'ab 😀 cd', 'a\tb  \n c'])('%j: uzunluk = wordSpans kelime sayısı', (line) => {
    const opts = { pad: 0.1, maxLineSec: 8, minWordSec: 0.2, syllableWeight: 1, charWeight: 0.3 };
    expect(wordGlyphCountsByToken(line, san).length).toBe(wordSpans(line, 0, 4, opts).length);
  });
  it('tamamen silinen token önceki kümülatifi tekrar eder', () => {
    expect(wordGlyphCountsByToken('♪ la la', san)).toEqual([0, 2, 4]);
    expect(wordGlyphCountsByToken('ab 😀 cd', san)).toEqual([2, 2, 4]);
  });
});

describe('text config sınırları', () => {
  it('düzenleme varsayılanları eski davranış ve aralıkta', () => {
    expect(C.defaults).toMatchObject({ maxChars: 0, maxWords: 0, wrapWidth: 0, lineHeight: 1, letterSpacing: 0, case: 'asis' });
    expect(C.wrap.maxChars).toMatchObject({ off: 0, min: 8, max: 80 });
    expect(C.wrap.maxWords).toMatchObject({ off: 0, min: 1, max: 12 });
    expect(C.ranges.lineHeight).toMatchObject({ min: 0.6, max: 2 });
    expect(C.ranges.letterSpacing).toMatchObject({ min: -0.1, max: 0.5 });
    expect(C.cases.map((c) => c.value)).toEqual(['asis', 'upper', 'lower']);
  });
});

// ---- F18b T13: K18 manifest/eski dosya, K19 lirik kaynağı, K20 kelime belirişi, kelime sayımı tutarlılığı ----
const NEW_KEYS = ['source', 'reveal', 'maxChars', 'maxWords', 'wrapWidth', 'lineHeight', 'letterSpacing', 'case'];
const fontJson = (id) => JSON.parse(readFileSync(new URL(`../../../public/fonts/msdf/${id}.json`, import.meta.url), 'utf8'));
const textManifest = operators.get('text');
const mkCtx = (lyrics) => ({
  opacity: uniform(1),
  assets: { font: async (id) => ({ id, font: fontJson(id), texture: new THREE.Texture() }) },
  inputs: { lyrics },
});
const stat = (op, label) => Number(op.stats().find((s) => s.label === label).value);
const defaults = () => paramDefaults(textManifest);

describe('K18 text manifesti ve eski dosya', () => {
  it('K18 yeni parametreler gelismis; aralık/varsayılan/enum; sayılar bindable:false; manifest geçerli', () => {
    expect(registryErrors).toEqual([]);
    const P = textManifest.params;
    for (const k of NEW_KEYS) expect(P[k].group, k).toBe('gelismis');
    expect(P.source.options.map((o) => o.value)).toEqual(['sabit', 'satir', 'sarki', 'sanatci', 'sarkiSanatci']);
    expect(P.reveal.options.map((o) => o.value)).toEqual(['tum', 'kelime']);
    expect(P.case.options.map((o) => o.value)).toEqual(['asis', 'upper', 'lower']);
    expect([P.source.default, P.reveal.default, P.case.default]).toEqual(['sabit', 'tum', 'asis']);
    expect(['maxChars', 'maxWords', 'wrapWidth', 'lineHeight', 'letterSpacing'].map((k) => [k, P[k].bindable, P[k].min, P[k].max, P[k].default])).toEqual([
      ['maxChars', false, 0, 80, 0], ['maxWords', false, 0, 12, 0], ['wrapWidth', false, 0, 6, 0],
      ['lineHeight', false, 0.6, 2, 1], ['letterSpacing', false, -0.1, 0.5, 0],
    ]);
  });

  it('K18 varsayılanlarla metin hattı girdiyi aynen üretir (asis, sarma kapalı)', () => {
    const d = defaults();
    const t = 'Işık  iç\n  ğüşi,  son ';
    expect(wrapWords(applyCase(t, d.case, C.locale), { maxChars: d.maxChars, maxWords: d.maxWords })).toBe(t);
  });

  it('K18 eski düğüm (yeni anahtarsız) varsayılanla tamamlanır; parse→serialize kararlı sabit nokta; version aynı', () => {
    const registry = operators;
    const s = createStore({ registry, config: platformConfig, random: rng(3), now: fixedNow });
    expect(s.dispatch({ type: 'node.add', operator: 'text' }).ok).toBe(true);
    const file = JSON.parse(serialize(s.state, { registry }));
    const node = file.nodes.find((n) => n.type === 'text');
    for (const k of NEW_KEYS) delete node.params[k];
    const old = JSON.stringify(file);
    const r1 = parse(old, { registry });
    const t1 = serialize(r1.state, { registry });
    const f1 = JSON.parse(t1);
    expect(f1.nodes.find((n) => n.type === 'text').params).toMatchObject(Object.fromEntries(NEW_KEYS.map((k) => [k, defaults()[k]])));
    expect(f1.version).toBe(file.version);
    expect(serialize(parse(t1, { registry }).state, { registry })).toBe(t1);
  });
});

describe('K19 lirik kaynağı (sahte ctx.inputs.lyrics)', () => {
  const setup = async (frameRef) => {
    const lyrics = { frame: () => frameRef.f, use: vi.fn() };
    const op = await textManifest.create(mkCtx(lyrics));
    return { op, lyrics };
  };
  const base = { ...defaults(), x: 0, y: 0 };

  it('K19 satir: metin frame.line; aynı satırda Kurulum artmaz, satır değişince +1', async () => {
    const ref = { f: { line: 'ilk satır', wordsShown: 0, track: { name: 'Ad', artist: 'San' } } };
    const { op } = await setup(ref);
    op.setParams({ ...base, source: 'satir' });
    op.update();
    expect(stat(op, 'Toplam glif')).toBe(8);
    const k0 = stat(op, 'Kurulum');
    op.update(); op.update();
    expect(stat(op, 'Kurulum')).toBe(k0);
    ref.f = { ...ref.f, line: 'ikinci' };
    op.update();
    expect(stat(op, 'Kurulum')).toBe(k0 + 1);
    expect(stat(op, 'Toplam glif')).toBe(6);
    op.dispose();
  });

  it.each([['sarki', 'Ad', 2], ['sanatci', 'Ünlü', 4], ['sarkiSanatci', 'Ad · Ünlü', 7]])('K19 %s kaynağı doğru metin (glif %i)', async (source, _t, glyphs) => {
    const { op } = await setup({ f: { line: 'x', track: { name: 'Ad', artist: 'Ünlü' } } });
    op.setParams({ ...base, source });
    op.update();
    expect(stat(op, 'Toplam glif')).toBe(glyphs); // "Ad · Ünlü": A,d,·,Ü,n,l,ü = 7
    op.dispose();
  });

  it('K19 frame null → Glif 0; sabit use çağırmaz, satir use(id,true), dispose use(id,false)', async () => {
    const ref = { f: null };
    const { op, lyrics } = await setup(ref);
    op.setParams({ ...base, source: 'sabit' });
    expect(lyrics.use).not.toHaveBeenCalled();
    op.setParams({ ...base, source: 'satir' }, new Set(['source']));
    op.update();
    expect(stat(op, 'Glif')).toBe(0);
    expect(lyrics.use).toHaveBeenCalledTimes(1);
    const [id, on] = lyrics.use.mock.calls[0];
    expect(on).toBe(true);
    op.dispose();
    expect(lyrics.use).toHaveBeenLastCalledWith(id, false);
  });
});

describe('K20 kelime belirişi', () => {
  it('K20 wordsShown 0→n: görünür glif 0 → toplam monoton, bounds() her adımda aynı', async () => {
    const ref = { f: { line: 'bir iki üç dört', wordsShown: 0 } };
    const op = await textManifest.create(mkCtx({ frame: () => ref.f, use: vi.fn() }));
    op.setParams({ ...defaults(), source: 'satir', reveal: 'kelime' });
    op.update();
    const b0 = JSON.stringify(op.bounds());
    const total = stat(op, 'Toplam glif');
    const seen = [];
    for (let n = 0; n <= 4; n++) {
      ref.f = { ...ref.f, wordsShown: n };
      op.update();
      seen.push(stat(op, 'Glif'));
      expect(JSON.stringify(op.bounds())).toBe(b0);
    }
    expect(seen).toEqual([0, 3, 6, 8, 12]);
    expect(seen[4]).toBe(total);
    expect(seen.every((v, i) => i === 0 || v > seen[i - 1])).toBe(true);
    op.dispose();
  });
});

describe('K20b kelime beliriş kayması ve sarma yuvarlama', () => {
  it('"♪ la la": wordsShown=1 → 0 glif ("♪" tokeni), 2 → "la"', async () => {
    const ref = { f: { line: '♪ la la', wordsShown: 1 } };
    const op = await textManifest.create(mkCtx({ frame: () => ref.f, use: vi.fn() }));
    op.setParams({ ...defaults(), source: 'satir', reveal: 'kelime' });
    op.update();
    expect(stat(op, 'Toplam glif')).toBe(4);
    expect(stat(op, 'Glif')).toBe(0);
    ref.f = { ...ref.f, wordsShown: 2 };
    op.update();
    expect(stat(op, 'Glif')).toBe(2);
    ref.f = { ...ref.f, wordsShown: 3 };
    op.update();
    expect(stat(op, 'Glif')).toBe(4);
    op.dispose();
  });

  it('wrapWidth açıkken size küçük değişimi (quantPx altı) yeniden kurmaz, büyük değişim kurar', async () => {
    const op = await textManifest.create(mkCtx());
    const p = { ...defaults(), text: 'bir iki üç dört beş altı', wrapWidth: 1, size: 0.3 };
    op.setParams(p);
    const k0 = stat(op, 'Kurulum');
    op.setParams({ ...p, size: 0.3005 }, new Set(['size']));
    expect(stat(op, 'Kurulum')).toBe(k0);
    op.setParams({ ...p, size: 0.6 }, new Set(['size']));
    expect(stat(op, 'Kurulum')).toBe(k0 + 1);
    op.dispose();
  });
});

describe('kelime sayısı tutarlılığı (wordSpans ↔ wordGlyphCounts)', () => {
  it.each(['bir  iki   üç', 'Işık, iç; ğüşi!', '  başı ve sonu boşluk  ', 'tek', "ne var? \"evet\" - hayır…", 'a\tb  c'])('%j', (line) => {
    const opts = { pad: 0.1, maxLineSec: 8, minWordSec: 0.2, syllableWeight: 1, charWeight: 0.3 };
    const spans = wordSpans(line, 0, 4, opts);
    const codes = atlasCodes(fontJson('manrope-700'));
    for (const mode of ['asis', 'upper']) for (const w of [{}, { maxWords: 2 }, { maxChars: 9 }]) {
      const { text } = sanitizeText(wrapWords(applyCase(line, mode), w), codes);
      expect(wordGlyphCounts(text).length, `${mode} ${JSON.stringify(w)}`).toBe(spans.length);
    }
  });
});
