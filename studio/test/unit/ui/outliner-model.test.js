// outliner-model.test.js: Outliner / Kütüphane / sinyal şeridi saf mantığı (ui/outliner-model.js).
import { describe, it, expect } from 'vitest';
import {
  displayIds, moveIndexFor, gapFromPointer, dropIndicator, sanitizeName, uniqueName, sceneTitle, outlinerRows,
  audioFooterText, outputFooterText, foldText, libraryGroups, flattenGroups, operatorStats, statsText, stepSelection,
  stripChips, chipValue, chipsSignature,
} from '../../../src/ui/outliner-model.js';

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
  it('başlık "Ad · N nesne"', () => {
    expect(sceneTitle(sample())).toBe('Gece · 3 nesne');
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

  it('en alttaki (a) en üste (aralık 0)', () => {
    const idx = moveIndexFor({ order, display, id: 'a', gap: 0 });
    expect(apply('a', idx)).toEqual(['a', 'c', 'b']);
  });
  it('en üstteki (c) en alta (aralık N)', () => {
    const idx = moveIndexFor({ order, display, id: 'c', gap: 3 });
    expect(apply('c', idx)).toEqual(['b', 'a', 'c']);
  });
  it('ortaya: a, c ile b arasına', () => {
    const idx = moveIndexFor({ order, display, id: 'a', gap: 1 });
    expect(apply('a', idx)).toEqual(['c', 'a', 'b']);
  });
  it('aşağı sürükleme: c, b nin altına (aralık 2)', () => {
    const idx = moveIndexFor({ order, display, id: 'c', gap: 2 });
    expect(apply('c', idx)).toEqual(['b', 'c', 'a']);
  });
  it('yer değişmeyen aralıklar null (kendi üstü ve altı)', () => {
    expect(moveIndexFor({ order, display, id: 'b', gap: 1 })).toBeNull();
    expect(moveIndexFor({ order, display, id: 'b', gap: 2 })).toBeNull();
  });
  it('geçersiz aralık / bilinmeyen kimlik null; tek nesne null', () => {
    expect(moveIndexFor({ order, display, id: 'b', gap: 9 })).toBeNull();
    expect(moveIndexFor({ order, display, id: 'x', gap: 0 })).toBeNull();
    expect(moveIndexFor({ order: ['a'], display: ['a'], id: 'a', gap: 0 })).toBeNull();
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

describe('gapFromPointer / dropIndicator', () => {
  const mids = [20, 60, 100];
  it('orta noktalar arasında', () => {
    expect(gapFromPointer(mids, 0)).toBe(0);
    expect(gapFromPointer(mids, 40)).toBe(1);
    expect(gapFromPointer(mids, 80)).toBe(2);
    expect(gapFromPointer(mids, 500)).toBe(3);
  });
  it('satır ortasına bırakma sürükleme yönüne göre: aşağı → altı, yukarı → üstü', () => {
    expect(gapFromPointer(mids, 60, { from: 0, tie: 1 })).toBe(2); // 0 → satır 1'in ortası: altına
    expect(gapFromPointer(mids, 60, { from: 2, tie: 1 })).toBe(1); // 2 → satır 1'in ortası: üstüne
    expect(gapFromPointer(mids, 60, { from: 1, tie: 1 })).toBe(1); // kendi ortası: yer değişmez
  });
  it('gösterge', () => {
    expect(dropIndicator(0, 3)).toEqual({ row: 0, edge: 'above' });
    expect(dropIndicator(3, 3)).toEqual({ row: 2, edge: 'below' });
    expect(dropIndicator(0, 0)).toBeNull();
  });
});

describe('U-UI-4 ad yardımcıları (benzersiz ad; K5)', () => {
  it('sanitizeName: kırp, boşlukları birleştir, boşsa null, sınıra kırp', () => {
    expect(sanitizeName('  Ses   Çizgisi ', 120)).toBe('Ses Çizgisi');
    expect(sanitizeName('   ', 120)).toBeNull();
    expect(sanitizeName('abcdef', 3)).toBe('abc');
    expect(sanitizeName('İĞŞ', 120)).toBe('İĞŞ');
  });
  it('uniqueName: boştaysa aynen; doluysa "Ad 2", "Ad 3"; sondaki sayı atılır', () => {
    expect(uniqueName('Çizgi', ['Şekil'])).toBe('Çizgi');
    expect(uniqueName('Çizgi', ['Çizgi'])).toBe('Çizgi 2');
    expect(uniqueName('Çizgi', ['Çizgi', 'Çizgi 2'])).toBe('Çizgi 3');
    expect(uniqueName('Çizgi 1', ['Çizgi 1'])).toBe('Çizgi 2');
    expect(uniqueName('Çizgi 2', ['Çizgi', 'Çizgi 2'])).toBe('Çizgi 3');
  });
});

describe('outlinerRows', () => {
  const opts = { hasOperator: (t) => t !== 'ghost', signalColors: { audio: 'sig-audio', lfo: 'sig-lfo' }, maxDots: 2 };
  it('satır alanları, eksik operatör, gizli', () => {
    const st = sample();
    st.nodes.b = { ...st.nodes.b, enabled: false };
    st.nodes.a = { ...st.nodes.a, type: 'ghost' };
    const rows = outlinerRows(st, opts);
    expect(rows.map((r) => r.id)).toEqual(['c', 'b', 'a']);
    expect(rows[1].enabled).toBe(false);
    expect(rows[2].missing).toBe(true);
  });
  it('bağlı sinyal noktaları: tekrarsız, sınırlı, tanımsız tür atlanır', () => {
    const st = sample();
    st.nodes.l = node('l', 'signal', 'lfo');
    st.nodes.m = node('m', 'signal', 'meta');
    st.order.push('l', 'm');
    const conn = (id, from) => ({ id, kind: 'signal', from: { node: from, output: 'x' }, to: { node: 'b', param: 'p' } });
    st.connections = { k1: conn('k1', 's'), k2: conn('k2', 's'), k3: conn('k3', 'm'), k4: conn('k4', 'l') };
    expect(outlinerRows(st, opts).find((r) => r.id === 'b').dots).toEqual(['sig-audio', 'sig-lfo']);
    expect(outlinerRows(st, { ...opts, maxDots: 1 }).find((r) => r.id === 'b').dots).toEqual(['sig-audio']);
    expect(outlinerRows(st, opts).find((r) => r.id === 'c').dots).toEqual([]);
  });
});

describe('alt bilgi metinleri', () => {
  it('ses', () => {
    expect(audioFooterText({ source: 'mic', status: 'running' })).toBe('Ses · Mikrofon');
    expect(audioFooterText({ source: 'none', status: 'off' })).toBe('Ses · Kaynak yok');
    expect(audioFooterText({ source: 'file', status: 'denied' })).toBe('Ses · Dosya (izin verilmedi)');
    expect(audioFooterText(null)).toBe('Ses · yok');
  });
  it('çıktı', () => {
    expect(outputFooterText({ width: 1920, height: 1080 })).toBe('Çıktı · Projektör 1920×1080');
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
  it('foldText: Türkçe harfler ve aksan katlanır', () => {
    expect(foldText('ŞEKİL Işık')).toBe('sekil isik');
    expect(foldText('çğıöşü')).toBe('cgiosu');
  });
  it('gruplar: Nesneler sonra Sinyaller, kaynak sırası korunur, "operator" türü yok', () => {
    const g = libraryGroups(list);
    expect(g.map((x) => x.label)).toEqual(['Nesneler', 'Sinyaller']);
    expect(g[0].items.map((m) => m.id)).toEqual(['shape', 'line', 'text']);
    expect(g[1].items.map((m) => m.id)).toEqual(['lfo', 'audio']);
  });
  it('arama: aksansız yazım, ad/açıklama/etiket, boş grup atılır, sonuç yoksa boş', () => {
    expect(flattenGroups(libraryGroups(list, 'sekil')).map((m) => m.id)).toEqual(['shape']);
    expect(flattenGroups(libraryGroups(list, 'CIZGI')).map((m) => m.id)).toEqual(['line']);
    expect(libraryGroups(list, 'osilator').map((g) => g.id)).toEqual(['signals']);
    expect(flattenGroups(libraryGroups(list, 'temel')).map((m) => m.id)).toEqual(['shape', 'line']);
    expect(libraryGroups(list, 'zzz')).toEqual([]);
  });
  it('operatorStats: bağlanabilir = sayı ve bindable !== false', () => {
    const s = operatorStats({
      a: { type: 'number' }, b: { type: 'number', bindable: false }, c: { type: 'color' }, d: { type: 'number', bindable: true },
    });
    expect(s).toEqual({ params: 4, bindable: 2 });
    expect(statsText(s)).toBe('4 parametre · 2 bağlanabilir');
  });
  it('stepSelection: uçlarda durur, yoksa ilk/son', () => {
    expect(stepSelection(['a', 'b', 'c'], 'a', 1)).toBe('b');
    expect(stepSelection(['a', 'b', 'c'], 'c', 1)).toBe('c');
    expect(stepSelection(['a', 'b', 'c'], 'a', -1)).toBe('a');
    expect(stepSelection(['a', 'b'], null, 1)).toBe('a');
    expect(stepSelection(['a', 'b'], null, -1)).toBe('b');
    expect(stepSelection([], 'a', 1)).toBeNull();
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

  it('birincil çıkışlar; bağsız nesne düğümü çip üretmez; renk token', () => {
    const chips = stripChips(st(), o);
    expect(chips.map((c) => c.label)).toEqual(['Ses · Seviye', 'LFO · Değer']);
    expect(chips.map((c) => c.color)).toEqual(['sig-audio', 'sig-lfo']);
  });
  it('bağlı çıkışlar eklenir (çıkış sırası), beat çipi nokta + BPM çıkışı', () => {
    const chips = stripChips(st({ connections: { k1: conn('k1', 's', 'beat'), k2: conn('k2', 's', 'bass') } }), o);
    expect(chips.map((c) => c.output)).toEqual(['level', 'bass', 'beat', 'value']);
    const beat = chips.find((c) => c.output === 'beat');
    expect(beat.kind).toBe('beat');
    expect(beat.bpmOutput).toBe('bpm');
    expect(chips.find((c) => c.output === 'bass').kind).toBe('bar');
  });
  it('aynı türden birden çok düğüm: düğüm adı kullanılır', () => {
    const s = st();
    s.nodes.s2 = node('s2', 'signal', 'audio', { name: 'Mikrofon' });
    s.order.push('s2');
    const labels = stripChips(s, o).map((c) => c.label);
    expect(labels).toContain('Ses 1 · Seviye');
    expect(labels).toContain('Mikrofon · Seviye');
  });
  it('eksik operatör ve birincil tanımsız tür atlanır', () => {
    const s = st();
    s.nodes.g = node('g', 'signal', 'ghost');
    s.order.push('g');
    expect(stripChips(s, o).some((c) => c.nodeId === 'g')).toBe(false);
    expect(stripChips(st(), { ...o, strip: { primary: {} } })).toEqual([]);
  });
  it('chipValue: oran min/max ile, null çıkış → etkin değil, BPM', () => {
    const [level] = stripChips(st(), o);
    expect(chipValue(level, { level: 0.5 })).toMatchObject({ active: true, frac: 0.5, value: 0.5 });
    expect(chipValue(level, { level: 3 }).frac).toBe(1);
    expect(chipValue(level, null)).toMatchObject({ active: false, frac: 0 });
    expect(chipValue(level, { level: NaN }).active).toBe(false);
    const beat = stripChips(st({ connections: { k: conn('k', 's', 'beat') } }), o).find((c) => c.output === 'beat');
    expect(chipValue(beat, { beat: 1, bpm: 124 }).bpm).toBe(124);
    expect(chipValue(beat, { beat: 1, bpm: 0 }).bpm).toBe(0);
    const bpmChip = { key: 'k', output: 'bpm', min: 0, max: 240, bpmOutput: null };
    expect(chipValue(bpmChip, { bpm: 120 }).frac).toBe(0.5);
  });
  it('chipsSignature: yapı değişince değişir', () => {
    const a = chipsSignature(stripChips(st(), o));
    const b = chipsSignature(stripChips(st({ connections: { k: conn('k', 's', 'bass') } }), o));
    expect(a).not.toBe(b);
    expect(a).toBe(chipsSignature(stripChips(st(), o)));
  });
});
