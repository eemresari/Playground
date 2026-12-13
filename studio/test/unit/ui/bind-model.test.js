// bind-model.test.js: "+ Bağla" menüsünün saf modeli (src/ui/bind/model.js; F6 T3b, U-BIND-UI-1..5).
// Aday listesi graph kural modülüyle aynı sonucu vermeli: menüde görünen her seçenek connection.add ile kabul
// edilir, görünmeyen her sinyal çıkışı reddedilir.
import { describe, it, expect } from 'vitest';
import { candidateSources, colorStripCss, connectionFor, defaultMap, describeMap, isBindable, isPaletteConn, msToSmooth, needsAudio, paletteBinding, paletteCandidates, paletteSlotLabel, rangeSpan, readMapField, readMapForm, signalLabel, signalOperators, smoothToMs } from '../../../src/ui/bind/model.js';
import { activeColors, CUSTOM_PRESET, matchPreset, presetCommand, presetOptions, presetValues, slotVisible } from '../../../src/ui/palet-model.js';
import { paletConfig } from '../../../src/operators/palet/config.js';
import palet from '../../../src/operators/palet/index.js';
import { uiSettings } from '../../../src/ui/params.js';
import { createStore } from '../../../src/core/graph/index.js';
import { config, registry } from '../core/fixtures.js';
import { bindFromChip, bindKey, commitMap, sourceKey, switchSource } from '../../../src/ui/bind/actions.js';
import { operators } from '../../../src/operators/registry.js';

const S = uiSettings(config);
const add = (store, operator, extra = {}) => {
  const r = store.dispatch({ type: 'node.add', operator, ...extra });
  expect(r.ok).toBe(true);
  return r.id;
};
const flat = (groups) => groups.flatMap((g) => g.outputs.map((o) => `${g.node}.${o.key}`));

/** Kural modülüyle eşdeğerlik: her sinyal çıkışı için connection.add denemesi (kopya store'da). */
function acceptedByRules(store, target, param) {
  const ok = [];
  for (const id of store.state.order) {
    const n = store.state.nodes[id];
    if (n.kind !== 'signal') continue;
    for (const out of Object.keys(store.registry.entry(n.type)?.outputs ?? {})) {
      const probe = createStore({ registry, config });
      probe.load(store.state);
      const r = probe.dispatch({ type: 'connection.add', from: { node: id, output: out }, to: { node: target, param } });
      if (r.ok) ok.push(`${id}.${out}`);
    }
  }
  return ok;
}

describe('U-BIND-UI-1 aday kaynaklar', () => {
  it('nesne parametresi: sahnedeki tüm sinyal çıkışları, kural modülüyle aynı küme', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    const l1 = add(store, 'lfo');
    const l2 = add(store, 'lfo');
    const groups = candidateSources(store.state, store.registry, box, 'x', S);
    expect(groups.map((g) => g.node)).toEqual([l1, l2]);
    expect(groups[0].outputs.map((o) => o.key)).toEqual(['value', 'phase']);
    expect(groups[0].outputs[0]).toMatchObject({ label: 'Değer', min: 0, max: 1 });
    expect(flat(groups).sort()).toEqual(acceptedByRules(store, box, 'x').sort());
  });

  it('sinyal yoksa boş; eklenebilir sinyal operatörleri order sırasıyla "<ad> ekle"', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    expect(candidateSources(store.state, store.registry, box, 'x', S)).toEqual([]);
    expect(signalOperators(store.registry)).toEqual([{ type: 'lfo', label: 'LFO ekle' }]);
  });
});

describe('U-BIND-UI-3 smooth ↔ ms', () => {
  const max = config.signals.smoothMaxSec;
  it('gidiş-dönüş ve kırpma', () => {
    for (const ms of [0, 10, 80, 200, 999, 1000]) {
      expect(smoothToMs(msToSmooth(ms, max, config.connection.smooth), max)).toBe(Math.min(ms, max * 1000));
    }
    expect(msToSmooth(-5, max, config.connection.smooth)).toBe(config.connection.smooth.min);
    expect(msToSmooth(1e9, max, config.connection.smooth)).toBe(config.connection.smooth.max);
    expect(msToSmooth(100, 0, config.connection.smooth)).toBe(0);
  });
});

describe('form ve özet', () => {
  const spec = { type: 'number', min: -3, max: 3, step: 0.01 };
  const form = { lo: '-1', hi: '1,5', ms: '200', curve: 'ease-in', invert: true, gain: '1' };

  it('readMapForm: boş/aralık dışı/eksi ms/bilinmeyen eğri → alan adıyla hata', () => {
    expect(readMapForm({ ...form, lo: '' }, spec, config)).toMatchObject({ ok: false, field: 'lo' });
    expect(readMapForm({ ...form, hi: 'x' }, spec, config)).toMatchObject({ ok: false, field: 'hi' });
    expect(readMapForm({ ...form, hi: '4' }, spec, config)).toMatchObject({ ok: false, field: 'hi' });
    expect(readMapForm({ ...form, ms: '-1' }, spec, config)).toMatchObject({ ok: false, field: 'ms' });
    expect(readMapForm({ ...form, ms: '' }, spec, config)).toMatchObject({ ok: false, field: 'ms' });
    expect(readMapForm({ ...form, curve: 'zigzag' }, spec, config)).toMatchObject({ ok: false, field: 'curve' });
  });

});

describe('K100 needsAudio: Inspector ses Kaynak seçicisi koşulu (manifest needs)', () => {
  it('needs içinde audio olan her manifest true (ses sinyali, görselleştirici); diğerleri false', () => {
    expect(needsAudio({ id: 'x', needs: ['audio'] })).toBe(true);
    expect(needsAudio({ id: 'x', needs: ['body', 'audio'] })).toBe(true);
    expect(needsAudio(operators.get('audio'))).toBe(true);
    expect(needsAudio(operators.get('shape'))).toBe(false);
    expect(needsAudio({ id: 'x', needs: ['hand'] })).toBe(false);
    for (const bad of [{ id: 'x' }, { needs: 'audio' }, { needs: null }, null, undefined]) expect(needsAudio(bad), String(bad)).toBe(false);
  });
});

describe('bağlı gösterim: signalLabel, rangeSpan (F14c C2a)', () => {
  const spec = { min: 0, max: 2 };
  it('signalLabel: "<kaynak>, <çıkış küçük harf>" (Türkçe küçültme)', () => {
    expect(signalLabel('Ses', 'Bas')).toBe('Ses, bas');
    expect(signalLabel('LFO 2', 'Işık')).toBe('LFO 2, ışık');
  });
  it('rangeSpan: aralık parametre aralığındaki yüzde', () => {
    expect(rangeSpan({ range: [0.5, 1.5] }, spec)).toEqual({ from: 25, to: 75 });
    expect(rangeSpan({ range: [0, 2] }, spec)).toEqual({ from: 0, to: 100 });
  });
  it('rangeSpan: ters aralık sıralanır, taşan değer 0-100 kırpılır', () => {
    expect(rangeSpan({ range: [1.5, 0.5] }, spec)).toEqual({ from: 25, to: 75 });
    expect(rangeSpan({ range: [-4, 9] }, spec)).toEqual({ from: 0, to: 100 });
  });
  it('rangeSpan: dar/dejenere ve sonlu olmayan girdi güvenli', () => {
    expect(rangeSpan({ range: [1, 1] }, spec)).toEqual({ from: 50, to: 50 });
    expect(rangeSpan({ range: [NaN, 1] }, spec)).toEqual({ from: 0, to: 100 });
    expect(rangeSpan({ range: [0, 1] }, { min: 1, max: 1 })).toEqual({ from: 0, to: 100 });
  });
});

describe('renk bağlama (ADR-0037, F15c1 T5)', () => {
  it('isBindable: sayı ve renk evet; bool/enum/text hayır; bindable:false renk de hayır', () => {
    expect(isBindable({ type: 'number', min: 0, max: 1 })).toBe(true);
    expect(isBindable({ type: 'color' })).toBe(true);
    expect(isBindable({ type: 'color', bindable: false })).toBe(false);
    for (const type of ['bool', 'enum', 'text', 'asset', 'node']) expect(isBindable({ type })).toBe(false);
  });
  it('renk eşlemesi paletin [0,1] dilimine göre: defaultMap, rangeSpan, readMapForm, describeMap', () => {
    const spec = { type: 'color' };
    expect(defaultMap(spec, config).range).toEqual([0, 1]);
    expect(rangeSpan({ range: [0.25, 0.75] }, spec)).toEqual({ from: 25, to: 75 });
    const ok = readMapForm({ lo: '0.2', hi: '0.8', ms: '0', curve: 'linear', invert: false, gain: '1' }, spec, config);
    expect(ok.ok).toBe(true);
    expect(ok.map.range).toEqual([0.2, 0.8]);
    expect(readMapForm({ lo: '0', hi: '2', ms: '0', curve: 'linear', invert: false, gain: '1' }, spec, config)).toMatchObject({ ok: false, field: 'hi' });
    expect(describeMap({ range: [0, 1], smooth: 0, curve: 'linear', invert: false }, spec, config, uiSettings(config))).toBe('tam aralık');
  });
  it('colorStripCss: durak sayısı, uçlar A ve B; ters sırada B başta', () => {
    const map = { colors: ['#000000', '#ffffff'], range: [0, 1], invert: false };
    const css = colorStripCss(map, 10);
    expect(css.startsWith('linear-gradient(90deg, #000000 0.0%')).toBe(true);
    expect(css.endsWith('#ffffff 100.0%)')).toBe(true);
    expect(css.match(/#[0-9a-f]{6}/g)).toHaveLength(10);
    expect(colorStripCss({ ...map, invert: true }, 2)).toBe('linear-gradient(90deg, #ffffff 0.0%, #000000 100.0%)');
    expect(colorStripCss(map, 0).match(/#[0-9a-f]{6}/g)).toHaveLength(2);
  });
});

describe('palet arayüzü (ADR-0037, F15c2 T13)', () => {
  const reg = new Map([...registry, ['palet', palet]]);
  const scene = () => {
    const store = createStore({ registry: reg, config });
    const box = add(store, 'box');
    return { store, box };
  };
  const bindSlot = (store, pal, output, box, param = 'color') =>
    store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: pal, output }, to: { node: box, param } });

  it('Palete bağla adayları: palet yoksa yok; varsa count kadar "Palet N"; count değişince izler', () => {
    const { store, box } = scene();
    expect(paletteCandidates(store.state, store.registry, box, 'color', config)).toEqual([]);
    const pal = add(store, 'palet');
    const slots = paletteCandidates(store.state, store.registry, box, 'color', config);
    expect(slots.map((s) => s.label)).toEqual(['Palet 1', 'Palet 2', 'Palet 3', 'Palet 4', 'Palet 5']);
    expect(slots[0]).toMatchObject({ node: pal, output: 'c1', color: store.state.nodes[pal].params.c1 });
    store.dispatch({ type: 'node.setParam', id: pal, key: 'count', value: 3 });
    expect(paletteCandidates(store.state, store.registry, box, 'color', config)).toHaveLength(3);
  });

  it('adaylar: renk olmayan / bağlanamaz hedef, palet düğümünün kendisi ve zaten bağlı parametre boş', () => {
    const { store, box } = scene();
    const pal = add(store, 'palet');
    expect(paletteCandidates(store.state, store.registry, box, 'x', config)).toEqual([]);
    expect(paletteCandidates(store.state, store.registry, pal, 'c1', config)).toEqual([]);
    expect(bindSlot(store, pal, 'c2', box).ok).toBe(true);
    expect(paletteCandidates(store.state, store.registry, box, 'color', config)).toEqual([]);
  });

  it('palet bağı: connectionFor kind palette, map yok; paletteBinding etiket + güncel renk; sinyal bağı null', () => {
    const { store, box } = scene();
    const pal = add(store, 'palet');
    expect(bindSlot(store, pal, 'c3', box).ok).toBe(true);
    const c = connectionFor(store.state, box, 'color');
    expect(isPaletteConn(c)).toBe(true);
    expect(c.map).toBeUndefined();
    expect(paletteBinding(store.state, c, config)).toMatchObject({ label: 'Palet 3', output: 'c3', missing: false, color: store.state.nodes[pal].params.c3 });
    store.dispatch({ type: 'node.setParam', id: pal, key: 'c3', value: '#123456' });
    expect(paletteBinding(store.state, connectionFor(store.state, box, 'color'), config).color).toBe('#123456');
    // count yuvanın altına inince evaluator gibi c<count>'a kırpılır (sahnede çizilen gösterilir)
    store.dispatch({ type: 'node.setParam', id: pal, key: 'count', value: 2 });
    expect(paletteBinding(store.state, connectionFor(store.state, box, 'color'), config)).toMatchObject({ label: 'Palet 2', output: 'c2', color: store.state.nodes[pal].params.c2 });
    store.dispatch({ type: 'node.setParam', id: pal, key: 'count', value: 5 });
    // sinyal bağı palet bağı değildir
    const l = add(store, 'lfo');
    store.dispatch({ type: 'connection.remove', id: c.id });
    expect(store.dispatch({ type: 'connection.add', from: { node: l, output: 'value' }, to: { node: box, param: 'color' } }).ok).toBe(true);
    expect(paletteBinding(store.state, connectionFor(store.state, box, 'color'), config)).toBeNull();
  });

  it('paletteSlotLabel', () => {
    expect(paletteSlotLabel('c8', config.palette)).toBe('Palet 8');
    expect(paletteSlotLabel('x', config.palette)).toBe('x');
  });

  it('ön ayar: komut tek node.setParams; count ön ayar uzunluğu, c1..cN hex, onAyar kimliği', () => {
    const cmd = presetCommand('n1', 'buz');
    expect(cmd.type).toBe('node.setParams');
    expect(cmd.values).toMatchObject({ count: 5, onAyar: 'buz', c1: '#0a1f44', c5: '#f2fbff' });
    expect(Object.keys(cmd.values)).toHaveLength(7);
    expect(presetCommand('n1', 'yok')).toBeNull();
    // uzun ön ayar count üst sınırına kırpılır
    const long = presetValues({ id: 'u', colors: Array.from({ length: 12 }, (_, i) => i) });
    expect(long.count).toBe(8);
    expect(long.c9).toBeUndefined();
  });

  it('ön ayar uygulama: gerçek store\'da tek geri al adımı; matchPreset Özel ↔ ön ayar; count dışı yuva gizli', () => {
    const { store } = scene();
    const pal = add(store, 'palet');
    const before = { ...store.state.nodes[pal].params };
    expect(matchPreset(before)).toBe(paletConfig.presets[0].id);
    store.dispatch({ type: 'node.setParam', id: pal, key: 'count', value: 3 });
    expect(matchPreset(store.state.nodes[pal].params)).toBe(CUSTOM_PRESET);
    expect(slotVisible(store.state.nodes[pal].params, 2)).toBe(true);
    expect(slotVisible(store.state.nodes[pal].params, 3)).toBe(false);
    expect(activeColors(store.state.nodes[pal].params)).toHaveLength(3);
    expect(store.dispatch(presetCommand(pal, 'orman')).ok).toBe(true);
    expect(store.state.nodes[pal].params).toMatchObject({ count: 5, c1: '#0b2b1a', onAyar: 'orman' });
    expect(matchPreset(store.state.nodes[pal].params)).toBe('orman');
    store.undo();
    expect(store.state.nodes[pal].params.count).toBe(3);
    expect(store.state.nodes[pal].params.c1).toBe(before.c1);
  });

  it('presetOptions: Özel + ön ayarlar', () => {
    const o = presetOptions();
    expect(o[0].value).toBe(CUSTOM_PRESET);
    expect(o.slice(1).map((x) => x.value)).toEqual(paletConfig.presets.map((p) => p.id));
  });
});

describe('F17 eylemler (ADR-0040)', () => {
  const setup = (cfg = config) => {
    const store = createStore({ registry, config: cfg });
    const box = add(store, 'box');
    const l1 = add(store, 'lfo');
    const l2 = add(store, 'lfo');
    return { store, box, l1, l2 };
  };
  const bound = (store, box, l1, map) => {
    const r = bindFromChip(store, box, 'x', { node: l1, output: 'value' }, map);
    expect(r.ok).toBe(true);
    return r.id;
  };

  it('F17-bindFromChip: connection.add, varsayılan eşleme gain 1', () => {
    const { store, box, l1 } = setup();
    const id = bound(store, box, l1, defaultMap(store.registry.entry('box').specs.x, config));
    expect(store.state.connections[id]).toMatchObject({ from: { node: l1, output: 'value' }, to: { node: box, param: 'x' }, map: { gain: 1 } });
  });

  it('F17-commitMap: aynı bindKey art arda 5 smooth = +1 adım; farklı alan +1; tek undo yalnız son alan; yeni oturum +1; aynı değer artmaz', () => {
    const { store, box, l1 } = setup();
    const id = bound(store, box, l1);
    const base = store.history.undo;
    for (const v of [0.1, 0.2, 0.3, 0.4, 0.5]) commitMap(store, id, { smooth: v }, bindKey(1, 'ms'));
    expect(store.history.undo).toBe(base + 1);
    commitMap(store, id, { invert: true }, bindKey(1, 'invert'));
    expect(store.history.undo).toBe(base + 2);
    store.undo();
    expect(store.state.connections[id].map.invert).toBeFalsy();
    expect(store.state.connections[id].map.smooth).toBeCloseTo(0.5, 6);
    commitMap(store, id, { smooth: 0.9 }, bindKey(2, 'ms'));
    expect(store.history.undo).toBe(base + 2);
    const n = store.history.undo;
    commitMap(store, id, { smooth: 0.9 }, bindKey(3, 'ms'));
    expect(store.history.undo).toBe(n);
  });

  it('F17-switchSource: LFO → başka kaynak, eşleme/hedef aynen, tek undo eski bağı geri getirir, redo yeniden değiştirir', () => {
    const { store, box, l1, l2 } = setup();
    const map = { range: [0.2, 0.8], smooth: 0.3, curve: 'ease-in', invert: true, gain: 2 };
    const id = bound(store, box, l1, map);
    const old = structuredClone(store.state.connections[id]);
    const base = store.history.undo;
    const r = switchSource(store, id, { node: l2, output: 'phase' }, sourceKey(1, 1));
    expect(r.ok).toBe(true);
    expect(store.state.connections[id]).toBeUndefined();
    const c = store.state.connections[r.id];
    expect(c.from).toEqual({ node: l2, output: 'phase' });
    expect(c.to).toEqual(old.to);
    expect(c.map).toEqual(old.map);
    expect(store.history.undo).toBe(base + 1);
    store.undo();
    expect(store.state.connections[id]).toEqual(old);
    expect(store.state.connections[r.id]).toBeUndefined();
    store.redo();
    expect(store.state.connections[r.id].from).toEqual({ node: l2, output: 'phase' });
  });

  it('F17-switchSource: farklı sourceKey ile art arda iki değişim = 2 adım; aynı from noop', () => {
    const { store, box, l1, l2 } = setup();
    const id = bound(store, box, l1);
    const base = store.history.undo;
    const a = switchSource(store, id, { node: l2, output: 'value' }, sourceKey(1, 1));
    const b = switchSource(store, a.id, { node: l1, output: 'phase' }, sourceKey(1, 2));
    expect(b.ok).toBe(true);
    expect(store.history.undo).toBe(base + 2);
    const snap = structuredClone(store.state);
    const same = switchSource(store, b.id, { node: l1, output: 'phase' }, sourceKey(1, 3));
    expect(same).toMatchObject({ ok: true, noop: true });
    expect(store.state).toEqual(snap);
    expect(store.history.undo).toBe(base + 2);
  });

  it('F17-K8: add reddedilirse ok:false ve durum değişmez (bindFromChip, switchSource)', () => {
    const small = { ...config, project: { ...config.project, maxConnections: 1 } };
    const { store, box, l1, l2 } = setup(small);
    const id = bound(store, box, l1);
    const before = structuredClone(store.state);
    expect(bindFromChip(store, box, 'y', { node: l2, output: 'value' }).ok).toBe(false);
    expect(store.state).toEqual(before);
    expect(switchSource(store, id, { node: 'yok', output: 'value' }).ok).toBe(false);
    expect(store.state).toEqual(before);
  });

  it('F17-switchSource: ön doğrulama reddi komut göndermez, redo yığınında hayalet remove kalmaz', () => {
    const { store, box, l1 } = setup();
    const id = bound(store, box, l1);
    const before = structuredClone(store.state);
    const hist = { ...store.history };
    const r = switchSource(store, id, { node: 'yok', output: 'value' }, sourceKey(1, 1));
    expect(r).toMatchObject({ ok: false });
    expect(store.state).toEqual(before);
    expect(store.history).toEqual(hist);
  });
});

describe('F17 model (ADR-0040)', () => {
  const spec = { type: 'number', min: 0, max: 1 };
  const form = (gain) => ({ lo: '0', hi: '1', ms: '0', curve: config.connection.curves[0], invert: false, gain });

  it.each([['2', 2], ['0,5', 0.5]])('F17-readMapForm: gain %j → %d', (g, want) => {
    const r = readMapForm(form(g), spec, config);
    expect(r.ok).toBe(true);
    expect(r.map.gain).toBeCloseTo(want, 6);
  });

  it.each(['0.1', '9', '', 'abc'])('F17-readMapForm: gain %j geçersiz', (g) => {
    expect(readMapForm(form(g), spec, config)).toMatchObject({ ok: false, field: 'gain' });
  });

  it('F17-readMapField: yalnız değişen alan doğrulanır; lo/hi diğer ucu bağdan alır', () => {
    const bad = { ...form('1'), lo: 'x' }; // lo geçersiz, ama kazanç alanı yazılabilir
    expect(readMapField('gain', { ...bad, gain: '2' }, spec, config)).toEqual({ ok: true, patch: { gain: 2 } });
    expect(readMapField('invert', { ...bad, invert: true }, spec, config)).toEqual({ ok: true, patch: { invert: true } });
    expect(readMapField('lo', bad, spec, config, { range: [0.2, 0.8] })).toMatchObject({ ok: false, field: 'lo' });
    expect(readMapField('hi', { ...bad, hi: '0.9' }, spec, config, { range: [0.2, 0.8] })).toEqual({ ok: true, patch: { range: [0.2, 0.9] } });
    expect(readMapField('lo', { ...bad, lo: '0.1' }, spec, config, { range: [0.2, 0.8] })).toEqual({ ok: true, patch: { range: [0.1, 0.8] } });
    expect(readMapField('hi', { ...form('1'), hi: '2' }, spec, config, { range: [0, 1] })).toMatchObject({ ok: false, field: 'hi' });
  });

  it.each([[2, '×2'], [0.5, '×0,5']])('F17-describeMap: gain %d → %s', (g, want) => {
    const m = { ...defaultMap(spec, config), gain: g };
    expect(describeMap(m, spec, config, S).startsWith(want)).toBe(true);
  });

  it('F17-describeMap: gain 1 ise × yok', () => {
    expect(describeMap(defaultMap(spec, config), spec, config, S)).not.toContain('×');
  });

  it('F17-candidateSources: exceptConnId ile mevcut bağın kaynağı aday', () => {
    const store = createStore({ registry, config });
    const box = add(store, 'box');
    const l1 = add(store, 'lfo');
    const l2 = add(store, 'lfo');
    const r = store.dispatch({ type: 'connection.add', from: { node: l1, output: 'value' }, to: { node: box, param: 'x' } });
    const without = flat(candidateSources(store.state, store.registry, box, 'x', S));
    const withExc = flat(candidateSources(store.state, store.registry, box, 'x', S, r.id));
    expect(without).not.toContain(`${l1}.value`);
    expect(withExc).toContain(`${l1}.value`);
    expect(withExc).toContain(`${l2}.value`);
  });
});
