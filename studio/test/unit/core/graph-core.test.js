// graph-core.test.js: core/graph (T3 kendi doğrulaması; T8 genişletir). K5–K11.
import { describe, it, expect } from 'vitest';
import { createStore, copyNodes } from '../../../src/core/graph/index.js';
import { serialize, parse, validateFile } from '../../../src/core/project/file.js';
import { registry, fxRegistry, config, rng, fixedNow, randomCommand } from './fixtures.js';

const make = (opts = {}) => createStore({ registry, config, random: rng(7), now: fixedNow, ...opts });

function seeded() {
  const store = make();
  const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
  const lfo = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
  const lfo2 = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
  const conn = store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: box, param: 'x' } }).id;
  return { store, box, lfo, lfo2, conn };
}

/** Geçersiz komut: ok:false, durum aynı referans, geçmiş boyu aynı (K5). */
function expectRejected(store, cmd, code) {
  const before = store.state;
  const hist = store.history;
  const r = store.dispatch(cmd);
  expect(r.ok).toBe(false);
  if (code) expect(r.error.code).toBe(code);
  expect(typeof r.error.message).toBe('string');
  expect(store.state).toBe(before);
  expect(store.history).toEqual(hist);
  return r.error;
}

describe('U-GRAPH-OPS (K5)', () => {
  it('her komutun olumlu yolu', () => {
    const { store, box, lfo, lfo2, conn } = seeded();
    expect(store.state.nodes[box]).toMatchObject({ type: 'box', kind: 'object', name: 'Kutu 1', enabled: true });
    expect(store.state.nodes[box].params).toMatchObject({ x: 0, opacity: 1, form: 'rect' });
    expect(store.state.order).toEqual([box, lfo, lfo2]);
    expect(store.state.nodes[lfo2].name).toBe('LFO 2');
    expect(store.state.connections[conn].map).toEqual({ range: [-3, 3], smooth: 0, curve: 'linear', invert: false });

    expect(store.dispatch({ type: 'node.rename', id: box, name: 'Ğ kutu' }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParam', id: box, key: 'y', value: 1.5 }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParams', id: box, values: { form: 'ellipse', color: '#00ff00', visible: false, label: 'ş' } }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setEnabled', id: box, enabled: false }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.move', id: box, index: 2 }).ok).toBe(true);
    expect(store.state.order).toEqual([lfo, lfo2, box]);
    expect(store.dispatch({ type: 'connection.setMap', id: conn, map: { range: [-1, 1], invert: true } }).ok).toBe(true);
    expect(store.dispatch({ type: 'project.rename', name: 'Gösteri' }).ok).toBe(true);
    const n = store.state.nodes[box];
    expect(n).toMatchObject({ name: 'Ğ kutu', enabled: false, params: { y: 1.5, form: 'ellipse', color: '#00ff00', visible: false, label: 'ş' } });
    expect(store.state.connections[conn].map).toEqual({ range: [-1, 1], smooth: 0, curve: 'linear', invert: true });
    expect(store.state.meta.name).toBe('Gösteri');
    expect(store.dispatch({ type: 'connection.remove', id: conn }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.add', operator: 'box', index: 0, params: { x: -3 } }).ok).toBe(true);
    expect(store.state.nodes[store.state.order[0]].params.x).toBe(-3);
    expect(store.dispatch({ type: 'node.remove', id: lfo }).ok).toBe(true);
    expect(Object.hasOwn(store.state.nodes, lfo)).toBe(false);
  });

  it('geçersiz komutlar durumu ve geçmişi değiştirmez', () => {
    const { store, box, lfo } = seeded();
    expectRejected(store, { type: 'node.nope' }, 'invalid-command');
    expectRejected(store, null, 'invalid-command');
    expectRejected(store, { type: 'node.add', operator: 'yok' }, 'unknown-operator');
    expectRejected(store, { type: 'node.add', operator: 'box', params: { x: 9 } }, 'invalid-value');
    expectRejected(store, { type: 'node.add', operator: 'box', index: 99 }, 'out-of-range');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: Number.NaN }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: Infinity }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: '1' }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'form', value: 'tri' }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'color', value: 'red' }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'label', value: 'x'.repeat(41) }, 'invalid-value');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'nope', value: 1 }, 'unknown-param');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: undefined }, 'invalid-command');
    expectRejected(store, { type: 'node.rename', id: box, name: '' }, 'invalid-command');
    expectRejected(store, { type: 'node.move', id: box, index: 3 }, 'out-of-range');
    expectRejected(store, { type: 'node.remove', id: 'n_yok' }, 'not-found');
    expectRejected(store, { type: 'connection.remove', id: 'c_yok' }, 'not-found');
    expectRejected(store, { type: 'project.rename', name: 'x'.repeat(121) }, 'invalid-command');
    expectRejected(store, { type: 'node.add', operator: 'box', id: lfo }, 'duplicate-id');
    expectRejected(store, { type: 'node.setParam', id: box, key: 'x', value: () => 1 }, 'invalid-command');
  });

});

describe('U-GRAPH-IMM (K6) değişmez alanlar yazılamaz', () => {
  it('değişmez alanlar hiçbir komutla yazılamaz', () => {
    const cases = [
    ['node.setParam id', (c) => ({ type: 'node.setParam', id: c.box, key: 'id', value: 'n_x' })],
    ['node.setParam type', (c) => ({ type: 'node.setParam', id: c.box, key: 'type', value: 'lfo' })],
    ['node.move + type', (c) => ({ type: 'node.move', id: c.box, index: 0, operator: 'lfo' })],
    ['connection.setMap from', (c) => ({ type: 'connection.setMap', id: c.conn, map: { from: { node: c.lfo2, output: 'value' } } })],
    ['connection.setMap to', (c) => ({ type: 'connection.setMap', id: c.conn, map: { to: { node: c.lfo2, param: 'rate' } } })],
    ];
    for (const [, build] of cases) expectRejected(seeded().store, build(seeded()));
  });
});

describe('U-GRAPH-PROTO (K7) prototip güvenliği', () => {
  it('constructor/toString/hasOwnProperty kimlikleri eklenir, bulunur, silinir', () => {
    const store = make();
    for (const id of ['constructor', 'toString', 'hasOwnProperty']) {
      expect(store.dispatch({ type: 'node.add', operator: 'lfo', id })).toEqual({ ok: true, id });
    }
    expect(store.dispatch({ type: 'node.add', operator: 'box', id: 'valueOf' }).ok).toBe(true);
    const c = store.dispatch({ type: 'connection.add', id: 'toString', from: { node: 'constructor', output: 'value' }, to: { node: 'toString', param: 'rate' } });
    expect(c).toEqual({ ok: true, id: 'toString' });
    expect(store.dispatch({ type: 'connection.add', id: 'constructor', from: { node: 'hasOwnProperty', output: 'value' }, to: { node: 'valueOf', param: 'x' } }).ok).toBe(true);
    // döngü: toString → constructor kapatır
    expect(store.dispatch({ type: 'connection.add', from: { node: 'toString', output: 'value' }, to: { node: 'constructor', param: 'rate' } }).error.code).toBe('cycle');
    expect(store.dispatch({ type: 'node.setParam', id: 'constructor', key: 'rate', value: 5 }).ok).toBe(true);
    expect(store.undo()).toBe(true); // immer applyPatches 'constructor' yolunu reddederdi
    expect(store.state.nodes.constructor.params.rate).toBe(1);
    expect(store.redo()).toBe(true);
    expect(store.dispatch({ type: 'node.remove', id: 'constructor' }).ok).toBe(true);
    expect(Object.hasOwn(store.state.nodes, 'constructor')).toBe(false);
    expect(Object.hasOwn(store.state.connections, 'toString')).toBe(false);
    expect(store.undo()).toBe(true);
    expect(store.state.nodes.constructor.id).toBe('constructor');
    expect(store.state.connections.toString.id).toBe('toString');
  });

});

describe('U-GRAPH-RULES (K8)', () => {
  it('bağlantı kuralları', () => {
    const { store, box, lfo, lfo2 } = seeded();
    const add = (from, output, to, param) => ({ type: 'connection.add', from: { node: from, output }, to: { node: to, param } });
    expect(expectRejected(store, add(lfo, 'value', lfo, 'rate')).code).toBe('self-connection');
    expect(expectRejected(store, add(box, 'value', lfo, 'rate')).code).toBe('not-signal');
    expect(expectRejected(store, add(lfo, 'nope', lfo2, 'rate')).code).toBe('unknown-output');
    expect(expectRejected(store, add(lfo, 'value', box, 'form')).code).toBe('not-bindable');
    expect(expectRejected(store, add(lfo, 'value', box, 'seed')).code).toBe('not-bindable');
    expect(expectRejected(store, add(lfo, 'value', box, 'nope')).code).toBe('unknown-param');
    expect(expectRejected(store, add(lfo2, 'phase', box, 'x')).code).toBe('double-binding');
    expect(expectRejected(store, add(lfo, 'value', 'n_yok', 'x')).code).toBe('missing-node');
    expect(expectRejected(store, { ...add(lfo, 'value', box, 'y'), map: { range: [-9, 1] } }).code).toBe('out-of-range');
    expect(expectRejected(store, { ...add(lfo, 'value', box, 'y'), map: { curve: 'zigzag' } }).code).toBe('invalid-value');
    // 2 düğümlü döngü
    expect(store.dispatch(add(lfo, 'value', lfo2, 'rate')).ok).toBe(true);
    expect(expectRejected(store, add(lfo2, 'value', lfo, 'rate')).code).toBe('cycle');
    // 3 düğümlü döngü
    const lfo3 = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    expect(store.dispatch(add(lfo2, 'value', lfo3, 'rate')).ok).toBe(true);
    expect(expectRejected(store, add(lfo3, 'value', lfo, 'depth')).code).toBe('cycle');
    // döngü olmayan elmas
    expect(store.dispatch(add(lfo, 'phase', lfo3, 'depth')).ok).toBe(true);
  });

});

describe('U-GRAPH-COLOR (ADR-0037 K1) sinyal → renk', () => {
  const add = (from, to, param, extra = {}) => ({ type: 'connection.add', from: { node: from, output: 'value' }, to: { node: to, param }, ...extra });

  it('color hedef kabul; varsayılan colors [taban renk, defaultBlend], range [0,1]', () => {
    const { store, box, lfo } = seeded();
    store.dispatch({ type: 'node.setParam', id: box, key: 'color', value: '#ff0000' });
    const r = store.dispatch(add(lfo, box, 'color'));
    expect(r.ok).toBe(true);
    expect(store.state.connections[r.id].map).toEqual({
      range: [0, 1], smooth: 0, curve: 'linear', invert: false, colors: ['#ff0000', config.palette.defaultBlend],
    });
  });

  it('beyaz taban → B alt renk (A=B olmasın); başka taban → B beyaz', () => {
    const { store, box, lfo, lfo2 } = seeded();
    const white = store.dispatch(add(lfo, box, 'color'));
    expect(store.state.connections[white.id].map.colors).toEqual(['#ffffff', config.palette.defaultBlendAlt]);
    store.dispatch({ type: 'connection.remove', id: white.id });
    store.dispatch({ type: 'node.setParam', id: box, key: 'color', value: '#FFFFFF' });
    const upper = store.dispatch(add(lfo2, box, 'color'));
    expect(store.state.connections[upper.id].map.colors).toEqual(['#FFFFFF', config.palette.defaultBlendAlt]);
    store.dispatch({ type: 'connection.remove', id: upper.id });
    store.dispatch({ type: 'node.setParam', id: box, key: 'color', value: '#123456' });
    const other = store.dispatch(add(lfo, box, 'color'));
    expect(store.state.connections[other.id].map.colors).toEqual(['#123456', config.palette.defaultBlend]);
  });

  it('sayı hedefte map.colors reddedilir (add ve setMap)', () => {
    const { store, box, lfo, conn } = seeded();
    expectRejected(store, add(lfo, box, 'y', { map: { colors: ['#000000', '#ffffff'] } }), 'colors-unexpected');
    expectRejected(store, { type: 'connection.setMap', id: conn, map: { colors: ['#000000', '#ffffff'] } }, 'colors-unexpected');
  });

  it('açık colors/range dilimi kabul; colors yamalanır; yanlış biçim/aralık reddedilir', () => {
    const { store, box, lfo } = seeded();
    const r = store.dispatch(add(lfo, box, 'color', { map: { range: [0.25, 0.75], colors: ['#000000', '#00ff00'] } }));
    expect(r.ok).toBe(true);
    expect(store.state.connections[r.id].map).toMatchObject({ range: [0.25, 0.75], colors: ['#000000', '#00ff00'] });
    expect(store.dispatch({ type: 'connection.setMap', id: r.id, map: { colors: ['#112233', '#445566'] } }).ok).toBe(true);
    expect(store.state.connections[r.id].map.colors).toEqual(['#112233', '#445566']);
    expectRejected(store, { type: 'connection.setMap', id: r.id, map: { colors: ['kırmızı', '#445566'] } }, 'invalid-value');
    expectRejected(store, { type: 'connection.setMap', id: r.id, map: { range: [0, 2] } }, 'out-of-range');
    expect(store.state.connections[r.id].map.colors).toEqual(['#112233', '#445566']);
  });

  it('range [0,1] dışı ret; çift bağlama ret; bool/enum/text hâlâ not-bindable', () => {
    const { store, box, lfo, lfo2 } = seeded();
    expectRejected(store, add(lfo, box, 'color', { map: { range: [-1, 1] } }), 'out-of-range');
    expect(store.dispatch(add(lfo, box, 'color')).ok).toBe(true);
    expectRejected(store, add(lfo2, box, 'color'), 'double-binding');
    for (const param of ['visible', 'form', 'label']) expectRejected(store, add(lfo, box, param), 'not-bindable');
  });

  it('renk bağlı proje serialize/parse gidiş-dönüşü; colors yalnız renk bağında', () => {
    const { store, box, lfo } = seeded();
    store.dispatch(add(lfo, box, 'color', { map: { colors: ['#102030', '#a0b0c0'] } }));
    const text = serialize(store.state, { registry });
    const back = parse(text, { registry });
    expect(back.state).toStrictEqual(store.state);
    expect(serialize(back.state, { registry })).toBe(text);
    const conns = JSON.parse(text).connections;
    expect(conns.filter((c) => c.map.colors)).toHaveLength(1);
    expect(conns.filter((c) => !c.map.colors)).toHaveLength(1);
  });
});

describe('U-HIST (K9)', () => {
  it('tohumlu 1000 rastgele komut: her geri al önceki, her yinele sonraki anlık görüntü', () => {
    const store = make({ random: rng(20261201) });
    const rand = rng(42);
    const snaps = [store.state];
    let applied = 0;
    for (let i = 0; i < 1000; i++) {
      const before = store.state;
      const r = store.dispatch(randomCommand(store, rand, { maxNodes: 200 }));
      if (r.ok && store.state !== before) {
        snaps.push(store.state);
        applied++;
      }
    }
    expect(applied).toBeGreaterThan(600);
    expect(store.history.undo).toBe(Math.min(applied, config.history.limit));
    for (let k = snaps.length - 1; k > 0; k--) {
      expect(store.undo()).toBe(true);
      expect(store.state).toStrictEqual(snaps[k - 1]);
    }
    expect(store.undo()).toBe(false);
    for (let k = 1; k < snaps.length; k++) {
      expect(store.redo()).toBe(true);
      expect(store.state).toStrictEqual(snaps[k]);
    }
    expect(store.redo()).toBe(false);
  });


});


// ADR-0037 §1 ve §3: tek örnek (`single`) ve `palette` bağı. Sahte palet manifesti (gerçeği operators/palet).
const paletManifest = {
  id: 'palet',
  kind: 'fx',
  name: 'Palet',
  description: 'test',
  single: true,
  fx: { black: 'lifts' },
  params: {
    count: { type: 'number', min: 2, max: 8, default: 3, label: 'Sayı', bindable: false },
    ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`c${i + 1}`, { type: 'color', default: `#0${i + 1}0000`, label: `P${i + 1}`, bindable: false }])),
  },
  create: () => ({ setParams() {}, dispose() {} }),
};
const palRegistry = new Map([...registry, ['palet', paletManifest]]);

function withPalette() {
  const store = createStore({ registry: palRegistry, config, random: rng(7), now: fixedNow });
  const box = store.dispatch({ type: 'node.add', operator: 'box' }).id;
  const box2 = store.dispatch({ type: 'node.add', operator: 'box' }).id;
  const pal = store.dispatch({ type: 'node.add', operator: 'palet' }).id;
  const link = (to, output, param = 'color') => store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: pal, output }, to: { node: to, param } });
  return { store, box, box2, pal, link };
}

describe('U-GRAPH-SINGLE (ADR-0037 K8) tek örnek', () => {
  it('ikinci node.add reddedilir (single-instance), silince yeniden eklenebilir; geçmiş değişmez', () => {
    const { store, pal } = withPalette();
    const before = store.state;
    const hist = store.history;
    const r = store.dispatch({ type: 'node.add', operator: 'palet' });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('single-instance');
    expect(r.error.message).toBe('Sahnede zaten bir palet var.');
    expect(store.state).toBe(before);
    expect(store.history).toEqual(hist);
    // single olmayan tür etkilenmez
    expect(store.dispatch({ type: 'node.add', operator: 'box' }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.remove', id: pal }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.add', operator: 'palet' }).ok).toBe(true);
  });

  it('yükleme: ikinci örnek bağlantılarıyla atılır ve uyarı verilir; dosya şeması ikinciyi yine reddeder', () => {
    const { store, box, link } = withPalette();
    expect(link(box, 'c2').ok).toBe(true);
    const file = JSON.parse(serialize(store.state, { registry: palRegistry }));
    const pal = file.nodes.find((n) => n.type === 'palet');
    const dup = { ...pal, id: 'n_dup00001', name: 'Palet 2' };
    file.nodes.push(dup);
    file.connections.push({ id: 'c_dup00001', kind: 'palette', from: { node: 'n_dup00001', output: 'c1' }, to: { node: box, param: 'x' } });
    expect(validateFile(file, { registry: palRegistry }).ok).toBe(false);
    const r = parse(JSON.stringify(file), { registry: palRegistry });
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.warnings.filter((w) => w.code === 'single-instance')).toHaveLength(1);
    expect(r.state.order.filter((id) => r.state.nodes[id].type === 'palet')).toEqual([pal.id]);
    expect(Object.keys(r.state.connections)).toHaveLength(1);
  });
});

describe('U-GRAPH-PALETTE (ADR-0037 K10/K12) palette bağı', () => {
  it('palette bağı map\'siz kurulur; hedef renk, kaynak palet, çıkış c1..c8, çift bağlama kuralları', () => {
    const { store, box, pal, link } = withPalette();
    const r = link(box, 'c3');
    expect(r.ok).toBe(true);
    expect(store.state.connections[r.id]).toEqual({ id: r.id, kind: 'palette', from: { node: pal, output: 'c3' }, to: { node: box, param: 'color' } });
    expectRejected(store, { type: 'connection.add', kind: 'palette', from: { node: pal, output: 'c1' }, to: { node: box, param: 'color' } }, 'double-binding');
    expectRejected(store, { type: 'connection.add', from: { node: pal, output: 'c1' }, to: { node: box, param: 'color' } }, 'not-signal');
    expectRejected(store, { type: 'connection.setMap', id: r.id, map: { smooth: 0.5 } }, 'map-unexpected');
    const { store: s2, box: b2, pal: p2, link: l2 } = withPalette();
    expectRejected(s2, { type: 'connection.add', kind: 'palette', from: { node: p2, output: 'c9' }, to: { node: b2, param: 'color' } }, 'unknown-output');
    expectRejected(s2, { type: 'connection.add', kind: 'palette', from: { node: p2, output: 'count' }, to: { node: b2, param: 'color' } }, 'unknown-output');
    expectRejected(s2, { type: 'connection.add', kind: 'palette', from: { node: p2, output: 'c1' }, to: { node: b2, param: 'x' } }, 'not-bindable');
    expectRejected(s2, { type: 'connection.add', kind: 'palette', from: { node: p2, output: 'c1' }, to: { node: b2, param: 'color' }, map: { smooth: 0 } }, 'map-unexpected');
    // palet olmayan kaynak
    expectRejected(s2, { type: 'connection.add', kind: 'palette', from: { node: b2, output: 'c1' }, to: { node: b2, param: 'color' } }, 'self-connection');
    expect(l2(b2, 'c1').ok).toBe(true);
    // sinyal bağı bağlı renge ikinci bağ olamaz
    const lfo = s2.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    expectRejected(s2, { type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: b2, param: 'color' } }, 'double-binding');
  });

  it('palet silinince palette bağları aynı adımda gider; geri al geri getirir', () => {
    const { store, box, box2, pal, link } = withPalette();
    link(box, 'c1');
    link(box2, 'c2');
    expect(Object.keys(store.state.connections)).toHaveLength(2);
    expect(store.dispatch({ type: 'node.remove', id: pal }).ok).toBe(true);
    expect(store.state.connections).toEqual({});
    expect(store.undo()).toBe(true);
    expect(Object.keys(store.state.connections)).toHaveLength(2);
  });

  it('K12: palet + palette bağları kaydet → yükle kanonik özdeş; eski dosya bayt bayt aynı; map yazılmaz', () => {
    const { store, box, box2, link } = withPalette();
    link(box, 'c1');
    const lfo = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: box2, param: 'color' } });
    const text = serialize(store.state, { registry: palRegistry });
    const back = parse(text, { registry: palRegistry });
    expect(back.ok).toBe(true);
    expect(back.state).toStrictEqual(store.state);
    expect(serialize(back.state, { registry: palRegistry })).toBe(text);
    const conns = JSON.parse(text).connections;
    expect(conns.find((c) => c.kind === 'palette')).not.toHaveProperty('map');
    expect(conns.find((c) => c.kind === 'signal').map.colors).toHaveLength(2);
  });

  it('K12: palet operatörü eksikse düğüm ve bağlar korunur (hata yok)', () => {
    const { store, box, link } = withPalette();
    link(box, 'c2');
    const text = serialize(store.state, { registry: palRegistry });
    const back = parse(text, { registry });
    expect(back.ok, JSON.stringify(back.errors)).toBe(true);
    expect(back.warnings.some((w) => w.code === 'missing-operator')).toBe(true);
    expect(back.state.order.map((id) => back.state.nodes[id].type)).toContain('palet');
    expect(Object.values(back.state.connections).map((c) => c.kind)).toEqual(['palette']);
    // yeniden yazım değişmeden
    expect(serialize(back.state, { registry })).toBe(text);
  });
});

describe('U-GRAPH-GAIN (ADR-0040 K2/K3) bağ kazancı', () => {
  const addCmd = (c, map) => ({ type: 'connection.add', from: { node: c.lfo2, output: 'value' }, to: { node: c.box, param: 'y' }, map });

  it.each([0.25, 1, 8])('K2 add: gain %s kabul, map.gain saklanır', (g) => {
    const c = seeded();
    const r = c.store.dispatch(addCmd(c, { gain: g }));
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(c.store.state.connections[r.id].map.gain).toBe(g);
  });

  it.each([0.24, 8.01, NaN, Infinity, '2'])('K2 aralık/biçim dışı gain %s ret (add ve setMap)', (g) => {
    const c = seeded();
    expectRejected(c.store, addCmd(c, { gain: g }));
    expectRejected(c.store, { type: 'connection.setMap', id: c.conn, map: { gain: g } });
  });

  it('K2 gain alanı yoksa geçerli; eski biçim map\'te gain anahtarı oluşmaz', () => {
    const { store, conn } = seeded();
    expect('gain' in store.state.connections[conn].map).toBe(false);
  });

  it('K2 palette bağında gain ret', () => {
    const { store, box, lfo } = seeded();
    expectRejected(store, { type: 'connection.add', kind: 'palette', from: { node: lfo, output: 'c1' }, to: { node: box, param: 'color' }, map: { gain: 2 } });
  });

  it('K3 setMap gain değişince geçmiş +1; aynı değer → geçmiş artmaz', () => {
    const { store, conn } = seeded();
    const len = () => store.history.undo;
    const h0 = len();
    expect(store.dispatch({ type: 'connection.setMap', id: conn, map: { gain: 2 } }).ok).toBe(true);
    expect(len()).toBe(h0 + 1);
    const before = store.state;
    store.dispatch({ type: 'connection.setMap', id: conn, map: { gain: 2 } });
    expect(len()).toBe(h0 + 1);
    expect(store.state).toBe(before);
  });
});


// ADR-0042 (F19b1 K10-K12): fx hedefleri
describe('U-FX-TARGETS (F19b1 K10-K12)', () => {
  const fxScene = () => {
    const store = createStore({ registry: fxRegistry, config, random: rng(9), now: fixedNow });
    const add = (operator, extra = {}) => {
      const r = store.dispatch({ type: 'node.add', operator, ...extra });
      expect(r.ok, JSON.stringify(r.error)).toBe(true);
      return r.id;
    };
    const a = add('box');
    const b = add('box');
    const c = add('box');
    return { store, add, a, b, c };
  };

  it('K10 geçerli hedefler; yalnız fx\'te; alan yoksa tüm çıktı', () => {
    const { store, add, a, b } = fxScene();
    const fx = add('blur', { targets: [a, b] });
    expect(store.state.nodes[fx].targets).toEqual([a, b]);
    const plain = add('blur');
    expect('targets' in store.state.nodes[plain]).toBe(false);
    expectRejected(store, { type: 'node.add', operator: 'box', targets: [a] }); // nesne düğümünde alan yok
    expectRejected(store, { type: 'node.setTargets', id: a, targets: [b] });
    expect(store.dispatch({ type: 'node.setTargets', id: a, targets: null }).ok).toBe(true); // yok = boş işlem
  });

  it('K10 hata kodları: unknown / kind / body / kendisi / tekrar / çok / biçim', () => {
    const { store, add, a, b } = fxScene();
    const lfo = add('lfo');
    const body = add('bodyfx');
    const fx = add('blur');
    const other = add('blur');
    expectRejected(store, { type: 'node.add', operator: 'blur', targets: ['n_yok'] }, 'fx-target-unknown');
    expectRejected(store, { type: 'node.setTargets', id: fx, targets: [lfo] }, 'fx-target-kind');
    expectRejected(store, { type: 'node.setTargets', id: fx, targets: [other] }, 'fx-target-kind');
    expectRejected(store, { type: 'node.setTargets', id: fx, targets: [fx] }, 'fx-target-kind');
    const e = expectRejected(store, { type: 'node.setTargets', id: fx, targets: [a, body] }, 'fx-target-body');
    expect(e.path).toBe(`nodes.${fx}.targets.1`);
    expectRejected(store, { type: 'node.setTargets', id: fx, targets: [a, a] }, 'invalid-command');
    expectRejected(store, { type: 'node.setTargets', id: fx, targets: 'a' }, 'invalid-command');
    expectRejected(store, { type: 'node.setTargets', id: fx, targets: Array.from({ length: config.fx.maxTargets + 1 }, (_, i) => `x${i}`) });
    expect(store.dispatch({ type: 'node.setTargets', id: fx, targets: [a, b] }).ok).toBe(true);
  });

  it('K10 ≤ maxTargets: 16 nesne geçer', () => {
    const { store, add } = fxScene();
    const ids = Array.from({ length: config.fx.maxTargets }, () => add('box'));
    expect(store.dispatch({ type: 'node.add', operator: 'blur', targets: ids }).ok).toBe(true);
  });

  it('K11 örtüşme: eşit küme (sıra önemsiz) geçer, kesişen eşit-olmayan küme ret', () => {
    const { store, add, a, b, c } = fxScene();
    add('blur', { targets: [a, b] });
    expect(store.dispatch({ type: 'node.add', operator: 'blur', targets: [b, a] }).ok).toBe(true);
    expectRejected(store, { type: 'node.add', operator: 'blur', targets: [b, c] }, 'fx-target-overlap');
    expectRejected(store, { type: 'node.add', operator: 'blur', targets: [a] }, 'fx-target-overlap');
    expect(store.dispatch({ type: 'node.add', operator: 'blur', targets: [c] }).ok).toBe(true);
    const free = add('blur', { targets: [] });
    expect(store.dispatch({ type: 'node.setTargets', id: free, targets: [c] }).ok).toBe(true);
    expectRejected(store, { type: 'node.setTargets', id: free, targets: [a, c] }, 'fx-target-overlap');
  });

  it('K11 node.setTargets null alanı kaldırır; tek geri al adımı; aynı değer geçmişe girmez', () => {
    const { store, add, a } = fxScene();
    const fx = add('blur', { targets: [a] });
    const h = store.history.undo;
    expect(store.dispatch({ type: 'node.setTargets', id: fx, targets: null }).ok).toBe(true);
    expect('targets' in store.state.nodes[fx]).toBe(false);
    expect(store.history.undo).toBe(h + 1);
    store.undo();
    expect(store.state.nodes[fx].targets).toEqual([a]);
    const before = store.state;
    store.dispatch({ type: 'node.setTargets', id: fx, targets: [a] });
    expect(store.state).toBe(before);
    store.dispatch({ type: 'node.setTargets', id: fx, targets: [] });
    expect(store.state.nodes[fx].targets).toEqual([]);
  });

  it('K12 node.remove hedefi tüm fx\'lerden aynı adımda çıkarır; boşalan [] (tüm çıktıya dönmez); tek geri al hepsini döndürür', () => {
    const { store, add, a, b, c } = fxScene();
    const f1 = add('blur', { targets: [a, b] });
    const f2 = add('blur', { targets: [b, a] });
    const f3 = add('blur', { targets: [c] });
    const f4 = add('blur');
    const before = store.state;
    const h = store.history.undo;
    expect(store.dispatch({ type: 'node.remove', id: a }).ok).toBe(true);
    expect(store.history.undo).toBe(h + 1);
    expect(store.state.nodes[f1].targets).toEqual([b]);
    expect(store.state.nodes[f2].targets).toEqual([b]);
    expect(store.state.nodes[f3].targets).toEqual([c]);
    store.undo();
    expect(store.state).toEqual(before);
    expect(store.state.nodes[f2].targets).toEqual([b, a]);

    const mid = store.state;
    expect(store.dispatch({ type: 'node.remove', id: c }).ok).toBe(true);
    expect(store.state.nodes[f3].targets).toEqual([]); // boşaldı: tüm çıktıya DÖNMEZ
    expect(store.state.nodes[f3].enabled).toBe(true);
    expect('targets' in store.state.nodes[f4]).toBe(false);
    store.undo();
    expect(store.state).toEqual(mid);
    expect(store.state.nodes[f3].targets).toEqual([c]);
  });

  it('dosya: geçerli targets gidiş-dönüş; sarkık hedef/örtüşme onarılır, fx dışı alan/yineleme reddedilir', () => {
    const { store, add, a, b, c } = fxScene();
    const f1 = add('blur', { targets: [a, b] });
    add('blur', { targets: [c] });
    add('blur', { targets: [] });
    const text = serialize(store.state, { registry: fxRegistry });
    expect(JSON.parse(text).nodes.find((n) => n.id === f1).targets).toEqual([a, b]);
    const r = parse(text, { registry: fxRegistry });
    expect(r.ok, JSON.stringify(r.errors)).toBe(true);
    expect(r.state).toStrictEqual(store.state);
    expect(serialize(r.state, { registry: fxRegistry })).toBe(text);
    const tweak = (fn) => {
      const f = JSON.parse(text);
      fn(f);
      return parse(JSON.stringify(f), { registry: fxRegistry });
    };
    // sarkık / örtüşen hedefler yüklemede ONARILIR (proje reddedilmez; ayrıntı: project-core.test.js); komut reddi ayrı test
    const t1 = (r) => r.state.nodes[f1].targets;
    expect(t1(tweak((f) => (f.nodes.find((n) => n.id === f1).targets = ['n_yok'])))).toEqual([]);
    expect(t1(tweak((f) => (f.nodes.find((n) => n.id === f1).targets = [a, 'n_yok'])))).toEqual([a]);
    const ov = tweak((f) => (f.nodes.find((n) => n.id === f1).targets = [a, c]));
    expect(ov.ok).toBe(true);
    expect(ov.warnings.some((w) => w.code === 'dangling-ref')).toBe(true);
    expect(tweak((f) => (f.nodes.find((n) => n.id === a).targets = [b])).ok).toBe(false); // fx dışı düğümde alan: şema reddeder
    expect(tweak((f) => (f.nodes.find((n) => n.id === f1).targets = [a, a])).ok).toBe(false);
  });
});

describe('U-GRAPH-PASTE (F19c K33/K36) nodes.paste', () => {
  const sceneWithBound = () => {
    const { store, box, lfo, conn } = seeded();
    return { store, box, lfo, conn, payload: copyNodes(store.state, [box, lfo], store.registry) };
  };

  it('K36 atomik: düğümler + bağlar tek geri al adımı; yinele aynı kimliklerle geri getirir', () => {
    const { store, box, lfo, payload } = sceneWithBound();
    const before = store.state;
    const hist = store.history;
    const r = store.dispatch({ type: 'nodes.paste', items: payload, index: 1, offset: { dx: 0.1, dy: 0 } });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.ids).toHaveLength(2);
    expect(store.history.undo).toBe(hist.undo + 1);
    const after = store.state;
    expect(after.order).toEqual([box, ...r.ids, lfo, store.state.order[4]]);
    expect(Object.keys(after.connections)).toHaveLength(2);
    expect(after.nodes[r.ids[0]].params.x).toBe(0); // bağlı: ofset yok
    const added = Object.values(after.connections).find((c) => c.to.node === r.ids[0]);
    expect(added.from.node).toBe(r.ids[1]); // kaynak da kümede
    expect(store.undo()).toBe(true);
    expect(store.state).toStrictEqual(before);
    expect(store.redo()).toBe(true);
    expect(store.state).toStrictEqual(after);
    expect(store.undo()).toBe(true);
    expect(store.canUndo).toBe(true); // seeded adımları duruyor
  });

  it('K36 bozuk bağ (olmayan çıkış, bozuk harita) atlanır ve sayılır; yapıştırma reddedilmez', () => {
    for (const mutate of [(c) => { c.output = 'olmayan'; }, (c) => { c.map = { range: 'x' }; }, (c) => { c.map = 5; }]) {
      const { store, payload } = sceneWithBound();
      const bad = structuredClone(payload);
      mutate(bad.connections[0]);
      const before = Object.keys(store.state.connections).length;
      const r = store.dispatch({ type: 'nodes.paste', items: bad });
      expect(r.ok, JSON.stringify(r.error)).toBe(true);
      expect(r.skippedConnections).toBe(1);
      expect(r.ids.length).toBeGreaterThan(0);
      expect(Object.keys(store.state.connections).length).toBe(before);
    }
  });

  it('K36 hata: ortadaki düğüm reddedilirse hiçbir şey eklenmez (durum aynı referans, geçmiş aynı)', () => {
    const { store, payload } = sceneWithBound();
    const badParam = structuredClone(payload);
    badParam.nodes[0].params = { yok: 1 };
    expectRejected(store, { type: 'nodes.paste', items: badParam }, 'unknown-param');
    expectRejected(store, { type: 'nodes.paste', items: { ...payload, v: 99 } }, 'invalid-payload');
    expectRejected(store, { type: 'nodes.paste', items: { ...payload, assets: null } }, 'invalid-payload');
    expectRejected(store, { type: 'nodes.paste', items: { ...payload, assets: [] } }, 'invalid-payload');
    expectRejected(store, { type: 'nodes.paste', items: 'x' }, 'invalid-command');
    expectRejected(store, { type: 'nodes.paste', items: payload, index: 99 }, 'out-of-range');
  });

  it('K33 maxNodes aşımı tümüyle reddedilir', () => {
    const { store, payload } = sceneWithBound();
    const big = structuredClone(payload);
    big.nodes = Array.from({ length: config.clipboard.maxNodes + 1 }, (_, i) => ({ ...payload.nodes[0], ref: `n${i}` }));
    big.connections = [];
    const err = expectRejected(store, { type: 'nodes.paste', items: big }, 'too-many');
    expect(err.message).toContain(String(config.clipboard.maxNodes));
    // sınırda olan geçer
    big.nodes = big.nodes.slice(0, config.clipboard.maxNodes);
    expect(store.dispatch({ type: 'nodes.paste', items: big }).ok).toBe(true);
  });

  it('K33 proje düğüm sınırı da atomik reddeder', () => {
    const small = { ...config, project: { ...config.project, maxNodes: 4 } };
    const store = createStore({ registry, config: small, random: rng(7), now: fixedNow });
    store.dispatch({ type: 'node.add', operator: 'box' });
    store.dispatch({ type: 'node.add', operator: 'box' });
    const payload = copyNodes(store.state, store.state.order, store.registry, { config: small });
    expect(store.dispatch({ type: 'nodes.paste', items: payload }).ok).toBe(true); // 4 düğüm
    expectRejected(store, { type: 'nodes.paste', items: payload }, 'too-many');
    expect(store.state.order).toHaveLength(4);
  });

  it('K33 single (palet) hedefte varsa atlanır, diğerleri eklenir', () => {
    const { store, box, pal } = withPalette();
    store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: pal, output: 'c1' }, to: { node: box, param: 'color' } });
    const payload = copyNodes(store.state, [box, pal], store.registry);
    const r = store.dispatch({ type: 'nodes.paste', items: payload });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.skippedNodes).toBe(1);
    expect(r.ids).toHaveLength(1);
    expect(store.state.order.filter((id) => store.state.nodes[id].type === 'palet')).toEqual([pal]);
    expect(Object.values(store.state.connections).filter((c) => c.to.node === r.ids[0])).toHaveLength(1);
    // yalnız palet kopyalanırsa komut boş işlem: geçmişe girmez
    const hist = store.history;
    const only = store.dispatch({ type: 'nodes.paste', items: copyNodes(store.state, [pal], store.registry) });
    expect(only).toMatchObject({ ok: true, ids: [], skippedNodes: 1 });
    expect(store.history).toEqual(hist);
  });

  it('proje kaydı/yüklemesinden sonra pano geçerli kalır (store.load)', () => {
    const { store, payload } = sceneWithBound();
    const fresh = make();
    expect(fresh.load(store.state).ok).toBe(true);
    const r = fresh.dispatch({ type: 'nodes.paste', items: JSON.parse(JSON.stringify(payload)) });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(fresh.state.order).toHaveLength(store.state.order.length + 2);
  });
});
