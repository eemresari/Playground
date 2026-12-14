// outliner-model.test.js: Outliner / Kütüphane / sinyal şeridi saf mantığı (ui/outliner-model.js).
import { describe, it, expect } from 'vitest';
import { fxRows, displayIds, moveIndexFor, sanitizeName, sceneTitle, audioFooterText, libraryGroups, categoryChips, orderedGroups, flattenGroups, stripChips, chipsSignature } from '../../../src/ui/outliner-model.js';

const node = (id, kind, type, extra = {}) => ({ id, kind, type, name: id, enabled: true, params: {}, ...extra });
/** order: a(obj) s(signal) b(obj) c(obj) */
function sample() {
  return {
    meta: { name: 'Gece' },
    order: ['a', 's', 'b', 'c'],
    nodes: { a: node('a', 'object', 'shape'), s: node('s', 'signal', 'audio', { name: 'Ses 1' }), b: node('b', 'object', 'line'), c: node('c', 'object', 'text') },
    connections: {},
  };
}

describe('displayIds / sceneTitle', () => {
  it('nesneler üstteki önce, sinyal düğümü listelenmez', () => {
    expect(displayIds(sample())).toEqual(['c', 'b', 'a']);
  });
});

describe('U-UI-3 moveIndexFor (görünen aralık → node.move dizini; K5)', () => {
  const order = ['a', 's', 'b', 'c'];
  const display = ['c', 'b', 'a']; // satır 0 = c (üst)
  // Taşıdıktan sonra görünen sıra kontrolü: store mantığını (çıkar + splice) taklit eder
  const apply = (id, index) => {
    const o = order.filter((x) => x !== id);
    o.splice(index, 0, id);
    return o.filter((x) => display.includes(x)).reverse();
  };

  it('ortaya: a, c ile b arasına', () => {
    const idx = moveIndexFor({ order, display, id: 'a', gap: 1 });
    expect(apply('a', idx)).toEqual(['c', 'a', 'b']);
  });
  it('tüm aralık × kimlik kombinasyonları: göreli sıra beklenenle aynı', () => {
    for (const id of display) {
      for (let gap = 0; gap <= display.length; gap++) {
        const idx = moveIndexFor({ order, display, id, gap });
        const from = display.indexOf(id);
        const p = gap - (from < gap ? 1 : 0);
        const expected = display.filter((x) => x !== id);
        expected.splice(p, 0, id);
        if (idx === null) expect(expected, `${id}@${gap}`).toEqual(display);
        else expect(apply(id, idx), `${id}@${gap}`).toEqual(expected);
      }
    }
  });
});

describe('U-UI-4 ad yardımcıları (benzersiz ad; K5)', () => {
  it('sanitizeName: kırp, boşlukları birleştir, boşsa null, sınıra kırp', () => {
    expect(sanitizeName('  Ses   Çizgisi ', 120)).toBe('Ses Çizgisi');
    expect(sanitizeName('   ', 120)).toBeNull();
    expect(sanitizeName('abcdef', 3)).toBe('abc');
    expect(sanitizeName('İĞŞ', 120)).toBe('İĞŞ');
  });
});

describe('alt bilgi metinleri', () => {
  it('ses', () => {
    expect(audioFooterText({ source: 'mic', status: 'running' })).toBe('Ses · Mikrofon');
    expect(audioFooterText({ source: 'none', status: 'off' })).toBe('Ses · Kaynak yok');
    expect(audioFooterText({ source: 'file', status: 'denied' })).toBe('Ses · Dosya (izin verilmedi)');
    expect(audioFooterText(null)).toBe('Ses · yok');
  });
});

describe('Kütüphane sırası (proje türü, ADR-0034)', () => {
  const list = [
    { id: 'lfo', kind: 'signal', name: 'LFO' },
    { id: 'body', kind: 'operator', name: 'Beden', category: 'Beden' },
    { id: 'shape', kind: 'object', name: 'Şekil' },
  ];
  it('verilen kategoriler önde, kalanlar varsayılan sırada, Diğer sonda; hiçbiri elenmez', () => {
    const g = orderedGroups(['Sinyal', 'Beden']);
    expect(g.slice(0, 2).map((x) => x.id)).toEqual(['Sinyal', 'Beden']);
    expect(g.at(-1).id).toBe('Diğer');
    expect(g.length).toBe(orderedGroups().length);
    expect(libraryGroups(list, '', 'all', ['Sinyal']).map((x) => x.id)).toEqual(['Sinyal', 'Beden', 'Diğer']);
    expect(libraryGroups(list, '', 'all', ['Beden']).map((x) => x.id)).toEqual(['Beden', 'Sinyal', 'Diğer']);
    expect(categoryChips(list, ['Sinyal']).map((c) => c.id)).toEqual(['all', 'Sinyal', 'Beden', 'Diğer']);
  });
  it('boş/yok sıra varsayılana düşer', () => {
    expect(orderedGroups(null)).toBe(orderedGroups([]));
  });
});

describe('Kütüphane', () => {
  const list = [
    { id: 'shape', kind: 'object', name: 'Şekil', description: 'Düz renkli dikdörtgen ya da elips.', tags: ['temel'] },
    { id: 'line', kind: 'object', name: 'Çizgi', description: 'Dalgalı çizgi.', tags: ['temel'] },
    { id: 'text', kind: 'object', name: 'Metin', description: 'Yazı.', tags: [] },
    { id: 'lfo', kind: 'signal', name: 'LFO', description: 'Salınan sinyal.', tags: ['osilatör'] },
    { id: 'audio', kind: 'signal', name: 'Ses', description: 'Mikrofon sesi.', tags: ['ses'] },
    { id: 'x', kind: 'operator', name: 'Efekt', description: '', tags: [] },
  ];
  it('arama: aksansız yazım, ad/açıklama/etiket, boş grup atılır, sonuç yoksa boş', () => {
    expect(flattenGroups(libraryGroups(list, 'sekil')).map((m) => m.id)).toEqual(['shape']);
    expect(flattenGroups(libraryGroups(list, 'CIZGI')).map((m) => m.id)).toEqual(['line']);
    expect(libraryGroups(list, 'osilator').map((g) => g.id)).toEqual(['Sinyal']);
    expect(flattenGroups(libraryGroups(list, 'temel')).map((m) => m.id)).toEqual(['shape', 'line']);
    expect(libraryGroups(list, 'zzz')).toEqual([]);
  });
  it('kategori grupları, çip sayıları ve geri uyum', () => {
    const cat = [...list, { id: 'g', kind: 'object', name: 'Glitch', category: 'Retro/Glitch', tags: [] }, { id: 'b', kind: 'fx', name: 'Bloom', category: 'Işık', tags: [] }];
    expect(libraryGroups(cat).map((g) => g.id)).toEqual(['Retro/Glitch', 'Işık', 'Sinyal', 'Diğer']);
    expect(libraryGroups(cat, '', 'Işık').map((g) => g.id)).toEqual(['Işık']);
    expect(libraryGroups(cat, '', 'all')).toEqual(libraryGroups(cat));
    const chips = categoryChips(cat);
    expect(chips.map((c) => c.id)).toEqual(['all', 'Retro/Glitch', 'Işık', 'Sinyal', 'Diğer']);
    expect(chips[0]).toEqual({ id: 'all', label: 'Tümü', count: cat.length });
    expect(chips.slice(1).reduce((n, c) => n + c.count, 0)).toBe(cat.length);
  });
});

describe('sinyal şeridi', () => {
  const entries = {
    audio: { name: 'Ses', outputs: { level: { label: 'Seviye', min: 0, max: 1 }, bass: { label: 'Bas', min: 0, max: 1 }, beat: { label: 'Ritim', min: 0, max: 1 }, bpm: { label: 'BPM', min: 0, max: 240 } } },
    lfo: { name: 'LFO', outputs: { value: { label: 'Değer', min: 0, max: 1 } } },
  };
  const o = {
    entryOf: (t) => entries[t],
    strip: { primary: { audio: 'level', lfo: 'value' }, beat: { type: 'audio', output: 'beat', bpm: 'bpm', dotMin: 0.2 } },
    signalColors: { audio: 'sig-audio', lfo: 'sig-lfo' },
  };
  const st = (extra = {}) => ({
    order: ['s', 'l', 'o'],
    nodes: { s: node('s', 'signal', 'audio', { name: 'Ses 1' }), l: node('l', 'signal', 'lfo', { name: 'LFO 1' }), o: node('o', 'object', 'shape') },
    connections: {},
    ...extra,
  });
  const conn = (id, from, output) => ({ id, kind: 'signal', from: { node: from, output }, to: { node: 'o', param: 'x' } });

  it('bağlı çıkışlar eklenir (çıkış sırası), beat çipi nokta + BPM çıkışı', () => {
    const chips = stripChips(st({ connections: { k1: conn('k1', 's', 'beat'), k2: conn('k2', 's', 'bass') } }), o);
    expect(chips.map((c) => c.output)).toEqual(['level', 'bass', 'beat', 'value']);
    const beat = chips.find((c) => c.output === 'beat');
    expect(beat.kind).toBe('beat');
    expect(beat.bpmOutput).toBe('bpm');
    expect(chips.find((c) => c.output === 'bass').kind).toBe('bar');
  });
  it('chipsSignature: yapı değişince değişir', () => {
    const a = chipsSignature(stripChips(st(), o));
    const b = chipsSignature(stripChips(st({ connections: { k: conn('k', 's', 'bass') } }), o));
    expect(a).not.toBe(b);
    expect(a).toBe(chipsSignature(stripChips(st(), o)));
  });
});

describe('fxRows hedef alt metni (F19b2, ADR-0042)', () => {
  const node = (id, kind, name, extra = {}) => ({ id, kind, name, type: 't', enabled: true, params: {}, ...extra });
  const state = {
    nodes: {
      a: node('a', 'object', 'Kare'), b: node('b', 'object', 'Daire'),
      f1: node('f1', 'fx', 'Hepsi'), f2: node('f2', 'fx', 'Tek', { targets: ['a'] }),
      f3: node('f3', 'fx', 'Çift', { targets: ['a', 'b'] }), f4: node('f4', 'fx', 'Boş', { targets: [] }),
    },
    order: ['a', 'b', 'f1', 'f2', 'f3', 'f4'], connections: {},
  };
  it('her fx satırında target + targetWarn; yalnız "Hedef yok" uyarır', () => {
    const rows = fxRows(state, { hasOperator: () => true, signalColors: {}, maxDots: 3 });
    expect(rows.map((r) => [r.id, r.target, r.targetWarn])).toEqual([
      ['f1', 'Tüm çıktı', false], ['f2', 'Kare', false], ['f3', 'Kare, Daire', false], ['f4', 'Hedef yok', true],
    ]);
  });
});
