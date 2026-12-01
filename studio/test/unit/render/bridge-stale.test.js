// bridge.js: bayat vision'da beden operatörü nesneleri gizlenir (F8a düzeltme 1, madde 2; ADR-0022 B2). Sahte gövde, gerçek store.
import { describe, it, expect, vi } from 'vitest';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

function op(id, needs) {
  const manifest = {
    id, kind: 'object', name: id, description: 't', ...(needs ? { needs } : {}),
    params: { a: { type: 'number', min: 0, max: 10, default: 1, label: 'A' } },
    create: vi.fn(() => ({ objects: [new Object3D()], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() })),
  };
  return manifest;
}

function setup() {
  const beden = op('beden', ['body']);
  const duz = op('duz');
  const registry = new Map([beden, duz].map((m) => [m.id, m]));
  const store = createStore({ registry, config, random: rng(3), now: fixedNow });
  const body = { ctx: {}, builtin: {}, stale: false, setNodes: vi.fn(), stats: () => ({}) };
  const bridge = createBridge({ store, registry, scene: new Scene(), context: Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) }), config, body, warn: vi.fn() });
  const add = (operator) => {
    const r = store.dispatch({ type: 'node.add', operator });
    expect(r.ok).toBe(true);
    return r.id;
  };
  return { store, bridge, body, add };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const frame = { dt: 0.016, now: 1, outAspect: 16 / 9 };

describe('U-BRIDGE bayat vision: beden operatörü nesneleri', () => {
  it('body.stale iken needs:[body] düğümünün grubu gizlenir, düz düğüm görünür kalır; kareler dönünce geri gelir', async () => {
    const { bridge, body, add } = setup();
    const b = add('beden');
    const d = add('duz');
    await tick();
    bridge.update(frame);
    expect(bridge.get(b).group.visible).toBe(true);
    body.stale = true;
    bridge.update(frame);
    expect(bridge.get(b).group.visible).toBe(false);
    expect(bridge.get(d).group.visible).toBe(true);
    body.stale = false;
    bridge.update(frame);
    expect(bridge.get(b).group.visible).toBe(true);
  });

  it('kapalı (enabled:false) beden düğümü bayatlık bitince de görünmez kalır', async () => {
    const { bridge, body, store, add } = setup();
    const b = add('beden');
    await tick();
    body.stale = true;
    bridge.update(frame);
    store.dispatch({ type: 'node.setEnabled', id: b, enabled: false });
    body.stale = false;
    bridge.update(frame);
    expect(bridge.get(b).group.visible).toBe(false);
  });
});
