// perf-core.test.js: K12 (Node, 1000 düğüm, 500 bağlantı). Sonuç konsola; eşikler fixtures.js `perf`'te.
// Süre ölçen test: `npm test` bunu diğer dosyalar bittikten sonra tek başına koşar (`test:perf`), çünkü 40 dosyalık
// paralel koşuda CPU paylaşımı p95 ölçümünü bozuyordu (F6, 2026-12-01: tek başına node.add p95 0,33 ms, paralelde 2-2,9 ms).
import { describe, it, expect } from 'vitest';
import { performance } from 'node:perf_hooks';
import { createStore } from '../../../src/core/graph/index.js';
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
