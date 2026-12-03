// bridge.js: beden efektinin maske kaynağı (F9b-4 T82, K164/K167): source çözümü, dönüşüm izleme, bayat ayrımı, create sayısı.
import { describe, it, expect, vi } from 'vitest';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

const inst = () => ({ objects: [new Object3D()], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn() });
const img = {
  id: 'img', kind: 'object', name: 'Görsel', description: 't',
  params: {
    src: { type: 'asset', accept: 'image', label: 'Dosya' },
    x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' },
    y: { type: 'number', min: -2, max: 2, default: 0, label: 'Y' },
    rotation: { type: 'number', min: -180, max: 180, default: 0, label: 'Dönüş' },
    height: { type: 'number', min: 0.1, max: 4, default: 1, label: 'Boy' },
  },
  maskSource: { asset: 'src' },
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { h: 'height' } },
  create: vi.fn(inst),
};
const fx = {
  id: 'fx', kind: 'object', name: 'Efekt', description: 't', needs: ['body'],
  params: { source: { type: 'node', accept: 'maskSource', label: 'Kaynak', group: 'temel' }, amount: { type: 'number', min: 0, max: 1, default: 0.5, label: 'M' } },
  create: vi.fn(inst),
};
let level = 1;
const sig = {
  id: 'sig', kind: 'signal', name: 'Sinyal', description: 't',
  params: { a: { type: 'number', min: 0, max: 1, default: 0, label: 'A' } },
  outputs: { value: { label: 'Değer', min: 0, max: 1 } },
  create: () => ({ ...inst(), objects: [], read: () => ({ value: level }) }),
};

function setup() {
  const registry = new Map([img, fx, sig].map((m) => [m.id, m]));
  const store = createStore({ registry, config, random: rng(5), now: fixedNow });
  const body = { ctx: {}, builtin: {}, stale: false, setNodes: vi.fn(), stats: () => ({}), sourceStatus: vi.fn(() => 'camera') };
  const bridge = createBridge({ store, registry, scene: new Scene(), context: Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) }), config, body, warn: vi.fn() });
  const add = (operator) => {
    const r = store.dispatch({ type: 'node.add', operator });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    return r.id;
  };
  const set = (id, key, value) => expect(store.dispatch({ type: 'node.setParam', id, key, value }).ok).toBe(true);
  const last = () => body.setNodes.mock.calls.at(-1)[0];
  return { store, bridge, body, add, set, last };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const frame = { dt: 0.016, now: 1, outAspect: 16 / 9 };

describe('U-BRIDGE-SRC beden efekti maske kaynağı', () => {
  it('source boş: null (kamera); görsel seçilince manifest beyanlarından çözülür; create sayısı 1 kalır', async () => {
    fx.create.mockClear();
    const { bridge, add, set, last } = setup();
    const i = add('img');
    const f = add('fx');
    await tick();
    expect(last()).toEqual([expect.objectContaining({ id: f, source: null })]);
    set(i, 'x', 0.5);
    set(i, 'height', 2);
    set(f, 'source', i);
    expect(last()[0].source).toEqual({ kind: 'image', nodeId: i, assetId: '', x: 0.5, y: 0, height: 2, rotation: 0 });
    set(f, 'source', '');
    expect(last()[0].source).toBeNull();
    set(f, 'source', i);
    bridge.update(frame);
    expect(fx.create).toHaveBeenCalledTimes(1);
    expect(bridge.get(f).instance).not.toBeNull();
  });

  it('kaynak görsel enabled:false olsa da kullanılır (K167)', async () => {
    const { store, add, set, last } = setup();
    const i = add('img');
    const f = add('fx');
    await tick();
    set(f, 'source', i);
    store.dispatch({ type: 'node.setEnabled', id: i, enabled: false });
    expect(last()[0].source).toMatchObject({ kind: 'image', nodeId: i });
  });

  it('sinyale bağlı x kare başı çözülmüş değerle iletilir; görsel kaynak yokken kare başı setNodes çağrılmaz', async () => {
    const { store, bridge, body, add, set, last } = setup();
    const s = add('sig');
    const i = add('img');
    const f = add('fx');
    await tick();
    bridge.update(frame);
    body.setNodes.mockClear();
    bridge.update(frame);
    expect(body.setNodes).not.toHaveBeenCalled(); // kamera kaynaklı: ek iş yok
    set(f, 'source', i);
    expect(store.dispatch({ type: 'connection.add', from: { node: s, output: 'value' }, to: { node: i, param: 'x' } }).ok).toBe(true);
    level = 1;
    bridge.update(frame);
    const x1 = last()[0].source.x;
    expect(x1).toBeGreaterThan(0.5);
    level = 0;
    for (let k = 0; k < 400; k++) bridge.update(frame); // yumuşatma varsa oturur
    expect(last()[0].source.x).toBeLessThan(x1);
    expect(last()[0].source.x).toBe(bridge.resolved(i).x);
  });

  it('bayat kamera yalnız kamera kaynaklı düğümü gizler; görsel kaynaklı görünür kalır (K164)', async () => {
    const { bridge, body, add, set } = setup();
    const i = add('img');
    const f1 = add('fx');
    const f2 = add('fx');
    await tick();
    set(f2, 'source', i);
    bridge.update(frame);
    body.stale = true;
    bridge.update(frame);
    expect(bridge.get(f1).group.visible).toBe(false);
    expect(bridge.get(f2).group.visible).toBe(true);
    body.stale = false;
    bridge.update(frame);
    expect(bridge.get(f1).group.visible).toBe(true);
  });

  it('bodySourceView: status gövdeden, beden olmayan düğüm null', async () => {
    const { bridge, body, add } = setup();
    const i = add('img');
    const f = add('fx');
    await tick();
    const v = bridge.bodySourceView;
    expect(v.status(f)).toBe('camera');
    expect(v.status(i)).toBeNull();
    expect(v.status('yok')).toBeNull();
    body.sourceStatus.mockReturnValue('loading');
    expect(v.status(f)).toBe('loading');
  });
});
