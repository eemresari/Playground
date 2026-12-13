// palette-adopt.test.js: palete çekme (ADR-0037 §4 "Çekme"): saf komut üretimi ve tek geri al adımı.
import { describe, it, expect } from 'vitest';
import { createStore } from '../../../src/core/graph/index.js';
import { paletteAdoptCommands, dispatchAddWithAdopt } from '../../../src/core/graph/palette.js';
import { registry, config, rng, fixedNow } from './fixtures.js';

const noop = () => ({ setParams() {}, dispose() {} });
const col = (label, extra = {}) => ({ type: 'color', default: '#ffffff', label, ...extra });
const names = ['a', 'b', 'c', 'd', 'e', 'f'];

const manifests = [
  {
    id: 'renkli',
    kind: 'object',
    name: 'Renkli',
    description: 'test',
    params: {
      ...Object.fromEntries(names.map((k) => [k, col(k, { group: 'temel' })])),
      ayri: col('ayrı', { group: 'gelismis' }),
      gruplu: col('grupsuz'),
      kilit: col('kilit', { group: 'temel', bindable: false }),
    },
    create: noop,
  },
  { id: 'fxrenk', kind: 'fx', name: 'FxRenk', description: 'test', fx: { black: 'zero' }, params: { tint: col('tint', { group: 'temel' }) }, create: noop },
  {
    id: 'palet',
    kind: 'fx',
    name: 'Palet',
    description: 'test',
    single: true,
    fx: { black: 'lifts' },
    params: {
      count: { type: 'number', min: 2, max: 8, default: 5, label: 'Sayı', bindable: false },
      ...Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`c${i + 1}`, col(`P${i + 1}`, { bindable: false })])),
    },
    create: noop,
  },
];
const reg = new Map([...registry, ...manifests.map((m) => [m.id, m])]);
const make = () => createStore({ registry: reg, config, random: rng(11), now: fixedNow });
const add = (store, operator) => store.dispatch({ type: 'node.add', operator }).id;
const paletteConns = (store) => Object.values(store.state.connections).filter((c) => c.kind === 'palette');

describe('U-PALETTE-ADOPT paletteAdoptCommands', () => {
  it('yuvalar döngüsel: 6 renk parametresi, count 5 -> c1..c5, c1', () => {
    const store = make();
    const n = add(store, 'renkli');
    const pal = add(store, 'palet');
    const cmds = paletteAdoptCommands(store.state, store.registry, pal, 5);
    expect(cmds.map((c) => c.to.param)).toEqual(names); // kilit/ayri/gruplu çekilmez
    expect(cmds.map((c) => c.from.output)).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c1']);
    expect(cmds[0]).toEqual({ type: 'connection.add', kind: 'palette', from: { node: pal, output: 'c1' }, to: { node: n, param: 'a' } });
  });

  it('nesne sırası korunur ve yuva sayacı nesneler arası sürer', () => {
    const store = make();
    const n1 = add(store, 'renkli');
    const pal = add(store, 'palet');
    const n2 = add(store, 'renkli');
    const cmds = paletteAdoptCommands(store.state, store.registry, pal, 4);
    expect(cmds.slice(0, 6).every((c) => c.to.node === n1)).toBe(true);
    expect(cmds[6].to).toEqual({ node: n2, param: 'a' });
    expect(cmds[6].from.output).toBe('c3'); // 6. indeks -> 6 % 4 = 2 -> c3
  });

  it('fx ve signal düğümleri çekilmez', () => {
    const store = make();
    add(store, 'fxrenk');
    add(store, 'lfo');
    const pal = add(store, 'palet');
    expect(paletteAdoptCommands(store.state, store.registry, pal, 5)).toEqual([]);
  });

  it('zaten bağlı (signal ya da palette) parametre atlanır', () => {
    const store = make();
    const n = add(store, 'renkli');
    const pal = add(store, 'palet');
    // palette bağı: a; sinyal bağı: b (renk bağlama, ADR-0037 §2)
    expect(store.dispatch({ type: 'connection.add', kind: 'palette', from: { node: pal, output: 'c2' }, to: { node: n, param: 'a' } }).ok).toBe(true);
    const lfo = add(store, 'lfo');
    expect(store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: n, param: 'b' } }).ok).toBe(true);
    const cmds = paletteAdoptCommands(store.state, store.registry, pal, 5);
    expect(cmds.map((c) => c.to.param)).toEqual(['c', 'd', 'e', 'f']);
    expect(cmds[0].from.output).toBe('c1');
  });

  it('eksik operatör düğümü atlanır; group temel olmayan color çekilmez', () => {
    const store = make();
    const n = add(store, 'renkli');
    const pal = add(store, 'palet');
    const state = {
      ...store.state,
      nodes: { ...store.state.nodes, n_yok: { id: 'n_yok', type: 'kayip', kind: 'object', name: 'Kayıp', enabled: true, params: {} } },
      order: ['n_yok', ...store.state.order],
    };
    const cmds = paletteAdoptCommands(state, store.registry, pal, 5);
    expect(cmds.every((c) => c.to.node === n)).toBe(true);
    expect(cmds.map((c) => c.to.param)).not.toContain('ayri');
    expect(cmds.map((c) => c.to.param)).not.toContain('gruplu');
    expect(cmds).toHaveLength(6);
  });
});

describe('U-PALETTE-ADOPT dispatchAddWithAdopt', () => {
  it('palet ekle + çekme tek geri al adımı; yinele geri getirir', () => {
    const store = make();
    add(store, 'renkli');
    add(store, 'renkli');
    const nodes = store.state.order.length;
    const r = dispatchAddWithAdopt(store, { type: 'node.add', operator: 'palet' }, config.palette.type);
    expect(r.ok).toBe(true);
    expect(store.state.order).toHaveLength(nodes + 1);
    expect(paletteConns(store)).toHaveLength(12);
    expect(store.history.undo).toBe(3); // 2 nesne + tek palet adımı
    store.undo();
    expect(store.state.order).toHaveLength(nodes);
    expect(Object.keys(store.state.connections)).toHaveLength(0);
    store.redo();
    expect(paletteConns(store)).toHaveLength(12);
  });

  it('palet dışı tür: düz dispatch; sonraki işlem palet adımıyla birleşmez', () => {
    const store = make();
    add(store, 'renkli');
    const r = dispatchAddWithAdopt(store, { type: 'node.add', operator: 'palet' }, config.palette.type);
    const before = store.history.undo;
    const n2 = dispatchAddWithAdopt(store, { type: 'node.add', operator: 'renkli' }, config.palette.type);
    expect(n2.ok).toBe(true);
    expect(store.history.undo).toBe(before + 1);
    expect(paletteConns(store)).toHaveLength(6); // sonradan eklenen otomatik bağlanmaz
    expect(r.ok).toBe(true);
  });

  it('ikinci palet reddedilir ve hata aynen döner', () => {
    const store = make();
    add(store, 'palet');
    const r = dispatchAddWithAdopt(store, { type: 'node.add', operator: 'palet' }, config.palette.type);
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('single-instance');
  });
});
