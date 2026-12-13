// perf-core.test.js: K12 (Node, 1000 düğüm, 500 bağlantı). Sonuç konsola; eşikler fixtures.js `perf`'te.
// Süre ölçen test: `npm test` bunu diğer dosyalar bittikten sonra tek başına koşar (`test:perf`), çünkü 40 dosyalık
// paralel koşuda CPU paylaşımı p95 ölçümünü bozuyordu (F6, 2026-12-01: tek başına node.add p95 0,33 ms, paralelde 2-2,9 ms).
import { describe, it, expect } from 'vitest';
import { performance } from 'node:perf_hooks';
import { createStore } from '../../../src/core/graph/index.js';
import { createEvaluator } from '../../../src/core/signals/evaluate.js';
import { serialize, parse } from '../../../src/core/project/file.js';
import { registry, config, rng, fixedNow, percentile, perf } from './fixtures.js';

function bigStore() {
  const store = createStore({ registry, config, random: rng(5), now: fixedNow });
  const rand = rng(9);
  const signals = [];
  const objects = [];
  for (let i = 0; i < perf.nodeCount; i++) {
    const isSignal = rand() < perf.signalShare;
    const id = store.dispatch({ type: 'node.add', operator: isSignal ? 'lfo' : 'box' }).id;
    (isSignal ? signals : objects).push(id);
  }
  let made = 0;
  for (const target of objects) {
    for (const param of ['x', 'y', 'opacity']) {
      if (made >= perf.connectionCount) break;
      const from = signals[Math.floor(rand() * signals.length)];
      if (store.dispatch({ type: 'connection.add', from: { node: from, output: 'value' }, to: { node: target, param } }).ok) made++;
    }
  }
  return { store, signals, objects, rand };
}

const time = (fn) => {
  const t = performance.now();
  fn();
  return performance.now() - t;
};

describe('U-PERF (K12)', () => {
  it('doğrulamalı komut, geri al/yinele, tam dosya doğrulaması', () => {
    const { store, objects, signals, rand } = bigStore();
    expect(Object.keys(store.state.connections)).toHaveLength(perf.connectionCount);
    const setParam = [];
    const addNode = [];
    const addConn = [];
    for (let i = 0; i < perf.warmup + perf.iterations; i++) {
      const id = objects[Math.floor(rand() * objects.length)];
      const ms = time(() => store.dispatch({ type: 'node.setParam', id, key: 'x', value: rand() * 2 - 1 }));
      if (i >= perf.warmup) setParam.push(ms);
    }
    for (let i = 0; i < 200; i++) addNode.push(time(() => store.dispatch({ type: 'node.add', operator: 'box' })));
    for (let i = 0; i < 200; i++) {
      const a = signals[Math.floor(rand() * signals.length)];
      const b = signals[Math.floor(rand() * signals.length)];
      addConn.push(time(() => store.dispatch({ type: 'connection.add', from: { node: a, output: 'value' }, to: { node: b, param: 'depth' } })));
    }
    const undo = [];
    const redo = [];
    for (let i = 0; i < perf.iterations; i++) undo.push(time(() => store.undo()));
    for (let i = 0; i < perf.iterations; i++) redo.push(time(() => store.redo()));
    const text = serialize(store.state, { registry });
    const parseMs = [];
    for (let i = 0; i < perf.fileRuns; i++) parseMs.push(time(() => expect(parse(text, { registry }).ok).toBe(true)));

    const row = (name, xs) => `${name.padEnd(16)} p50 ${percentile(xs, 50).toFixed(3)}  p95 ${percentile(xs, 95).toFixed(3)} ms`;
    console.log(
      [
        `[K12] ${Object.keys(store.state.nodes).length} düğüm, ${Object.keys(store.state.connections).length} bağlantı, dosya ${(text.length / 1024).toFixed(0)} KB`,
        row('setParam', setParam),
        row('node.add', addNode),
        row('connection.add', addConn),
        row('undo', undo),
        row('redo', redo),
        row('parse (tam)', parseMs),
      ].join('\n'),
    );
    expect(percentile(setParam, 95)).toBeLessThanOrEqual(perf.opP95Ms);
    expect(percentile(addNode, 95)).toBeLessThanOrEqual(perf.opP95Ms);
    expect(percentile(addConn, 95)).toBeLessThanOrEqual(perf.opP95Ms);
    expect(percentile(undo, 95)).toBeLessThanOrEqual(perf.undoRedoP95Ms);
    expect(percentile(redo, 95)).toBeLessThanOrEqual(perf.undoRedoP95Ms);
    expect(percentile(parseMs, 95)).toBeLessThanOrEqual(perf.validateP95Ms);
  });
});

describe('K5 renk bağı bütçesi (ADR-0037)', () => {
  it('100 bağlı renk düğümü için evaluate p95 ≤ config.signals.budgetMs', () => {
    const reg = new Map(registry);
    reg.set('col', {
      id: 'col',
      kind: 'object',
      name: 'col',
      description: 'test',
      params: { tint: { type: 'color', default: '#112233', label: 'Renk' } },
      create: () => ({ objects: [], setParams() {}, update() {}, dispose() {} }),
    });
    const store = createStore({ registry: reg, config, random: rng(5), now: fixedNow });
    const sig = store.dispatch({ type: 'node.add', operator: 'lfo' }).id;
    const nodes = [];
    for (let i = 0; i < 100; i++) {
      const id = store.dispatch({ type: 'node.add', operator: 'col' }).id;
      const r = store.dispatch({ type: 'connection.add', from: { node: sig, output: 'value' }, to: { node: id, param: 'tint' }, map: { colors: ['#ff0000', '#0000ff'], smooth: 0.3, gain: 2 } });
      expect(r.ok, JSON.stringify(r)).toBe(true);
      nodes.push(store.state.nodes[id]);
    }
    const ev = createEvaluator({ entryOf: (type) => store.registry.entry(type), config });
    ev.sync(store.state);
    const prev = new Map();
    const times = [];
    const dt = 1 / 60;
    for (let f = 0; f < 200; f++) {
      const v = 0.5 + 0.5 * Math.sin(f / 7);
      const t0 = performance.now();
      for (const n of nodes) prev.set(n.id, ev.resolve(n, () => ({ value: v }), dt, prev.get(n.id) ?? null).params);
      times.push(performance.now() - t0);
    }
    console.log(`evaluate renk x100 p95 ${percentile(times, 95).toFixed(3)} ms`);
    expect(percentile(times, 95)).toBeLessThanOrEqual(config.signals.budgetMs);
  });
});
