// bridge.js: canTrigger/canReset/supports (U-TRIG-1..3, K53). Sahte operatör, gerçek store.
import { describe, it, expect, vi } from 'vitest';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

function op(id, extra = {}) {
  return {
    id, kind: 'object', name: id, description: 't',
    params: { a: { type: 'number', min: 0, max: 10, default: 1, label: 'A' } },
    create: vi.fn(() => ({ objects: [new Object3D()], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn(), ...extra })),
  };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

function setup() {
  const registry = new Map([op('aksiyon', { trigger: vi.fn(), reset: vi.fn(), phase: () => 'idle' }), op('duz'), op('yalnizTetik', { trigger: vi.fn() })].map((m) => [m.id, m]));
  const store = createStore({ registry, config, random: rng(3), now: fixedNow });
  const body = { ctx: {}, builtin: {}, stale: false, setNodes: vi.fn(), stats: () => ({}) };
  const bridge = createBridge({ store, registry, scene: new Scene(), context: Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) }), config, body, warn: vi.fn() });
  const add = (operator) => {
    const r = store.dispatch({ type: 'node.add', operator });
    expect(r.ok).toBe(true);
    return r.id;
  };
  return { store, bridge, add };
}

describe('U-TRIG bridge canTrigger/canReset/supports (K53)', () => {
  it('U-TRIG-1 hazır + açık + operatörde var → true; operatörde yok → false', async () => {
    const { bridge, add } = setup();
    const a = add('aksiyon');
    const d = add('duz');
    const t = add('yalnizTetik');
    await tick();
    expect(bridge.canTrigger(a)).toBe(true);
    expect(bridge.canReset(a)).toBe(true);
    expect(bridge.canTrigger(d)).toBe(false);
    expect(bridge.canReset(d)).toBe(false);
    expect(bridge.canTrigger(t)).toBe(true);
    expect(bridge.canReset(t)).toBe(false);
  });

  it('U-TRIG-2 kapalı düğüm: canTrigger false, supports yine yetenek bildirir', async () => {
    const { bridge, store, add } = setup();
    const a = add('aksiyon');
    await tick();
    expect(bridge.supports(a)).toEqual({ trigger: true, reset: true });
    store.dispatch({ type: 'node.setEnabled', id: a, enabled: false });
    expect(bridge.canTrigger(a)).toBe(false);
    expect(bridge.supports(a)).toEqual({ trigger: true, reset: true });
  });

  it.each([['yok'], [''], [null], [undefined], [42], [{}]])('U-TRIG-3 geçersiz kimlik %j → false/false', (id) => {
    const { bridge } = setup();
    expect(bridge.canTrigger(id)).toBe(false);
    expect(bridge.canReset(id)).toBe(false);
    expect(bridge.supports(id)).toEqual({ trigger: false, reset: false });
  });
});
