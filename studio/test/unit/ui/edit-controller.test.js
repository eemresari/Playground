// edit-controller.test.js: Düzenle seçme + taşıma (F9b-3a T65; K131-K136). Sahte target/rAF/store; DOM yok.
import { describe, it, expect } from 'vitest';
import { createEditController } from '../../../src/ui/edit/edit-controller.js';

const config = { ui: { edit: { hitSlopPx: 6, minDragPx: 3, coalescePrefix: 'edit' } } };
// Çerçeve: stage 400x200, çıktı oranı 2 → çerçeve tam stage; ölçek 100 px/birim; merkez (200,100).
const frame = { x: 0, y: 0, w: 400, h: 200 };
const px = (wx, wy) => ({ x: 200 + wx * 100, y: 100 - wy * 100 });

function setup({ locked = [], bridgeStatus = 'ready', failWith = null } = {}) {
  const manifest = { edit: { pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } } };
  const state = {
    order: ['a', 'b', 'plain'],
    nodes: {
      a: { type: 'shape', enabled: true, params: { x: 0, y: 0, width: 0.4, height: 0.4, rotation: 0 } },
      b: { type: 'shape', enabled: true, params: { x: 0.8, y: 0, width: 0.4, height: 0.4, rotation: 0 } },
      plain: { type: 'plain', enabled: true, params: { x: -0.8, y: 0 } },
    },
    connections: Object.fromEntries(locked.map((p, i) => [`c${i}`, { to: { node: 'a', param: p } }])),
  };
  const registry = { entry: (t) => (t === 'shape' ? { manifest, specs: { x: { min: -2, max: 2 }, y: { min: -1, max: 1 } } } : { manifest: {}, specs: {} }) };
  const bridge = { get: () => ({ status: bridgeStatus, instance: null }) };
  let selected = null;
  const selection = { get: () => selected, set: (id) => { selected = id; return true; } };
  const calls = [];
  const dispatch = (cmd, opts) => {
    if (failWith) throw failWith;
    calls.push({ cmd, key: opts?.coalesceKey });
    Object.assign(state.nodes[cmd.id].params, cmd.values);
    return { ok: true };
  };
  const listeners = {};
  const captured = new Set();
  const target = {
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener: (t, f) => { (listeners[t] ??= new Set()).add(f); },
    removeEventListener: (t, f) => listeners[t]?.delete(f),
    setPointerCapture: (id) => captured.add(id),
    releasePointerCapture: (id) => captured.delete(id),
    hasPointerCapture: (id) => captured.has(id),
  };
  const fire = (type, ev) => [...(listeners[type] ?? [])].forEach((f) => f({ button: 0, isPrimary: true, pointerId: 1, ...ev }));
  let rafFn = null;
  const attrs = {};
  const layer = { setAttr: (n, v) => { attrs[n] = v; } };
  const ctl = createEditController({
    target, getFrame: () => frame, getOutAspect: () => 2, getState: () => state, dispatch, selection, registry, bridge, layer, config,
    raf: (fn) => { rafFn = fn; return 1; },
    caf: () => { rafFn = null; },
    warn: () => {},
  });
  ctl.attach();
  const frameTick = () => { const f = rafFn; rafFn = null; f?.(); };
  const at = (wx, wy) => { const p = px(wx, wy); return { clientX: p.x, clientY: p.y }; };
  return { ctl, state, calls, fire, frameTick, at, selection, listeners, attrs, registry, bridge, hasRaf: () => rafFn !== null };
}

describe('seçme', () => {
  it('tıklama seçer, komut yok', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointerup', t.at(0, 0));
    expect(t.selection.get()).toBe('a');
    expect(t.calls).toHaveLength(0);
  });
});

describe('taşıma', () => {
  it('30+ move: tek coalesceKey, kare başına ≤1 dispatch, son konum tam', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    let frames = 0;
    for (let f = 0; f < 12; f++) {
      for (let i = 0; i < 3; i++) t.fire('pointermove', t.at(0.01 * (f * 3 + i + 1), 0));
      const before = t.calls.length;
      t.frameTick();
      frames++;
      expect(t.calls.length - before).toBeLessThanOrEqual(1);
    }
    t.fire('pointerup', t.at(0.36, 0));
    expect(frames).toBe(12);
    expect(t.calls.length).toBe(12);
    expect(new Set(t.calls.map((c) => c.key)).size).toBe(1);
    expect(t.calls[0].key).toMatch(/^edit:a:\d+$/);
    expect(t.calls[0].cmd.type).toBe('node.setParams');
    expect(t.state.nodes.a.params.x).toBeCloseTo(0.36);
    expect(t.state.nodes.a.params.y).toBeCloseTo(0);
    expect(t.ctl.isDragging()).toBe(false);
  });
});

describe('boyutlandırma (köşe tutamacı)', () => {
  const handleTarget = (name) => ({ closest: (sel) => (sel.includes('vp-edit-handle') ? { getAttribute: () => name } : null) });
  const selectA = (t) => {
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointerup', t.at(0, 0));
  };
  const grab = (t, name, wx, wy, extra = {}) => t.fire('pointerdown', { ...t.at(wx, wy), target: handleTarget(name), ...extra });

  it('se tutamacı: width/height büyür, karşı köşe (nw) sabit, tek coalesceKey', () => {
    const t = setup();
    selectA(t);
    const nw0 = t.ctl.selectionCorners()[0];
    grab(t, 'se', 0.2, -0.2);
    expect(t.ctl.isDragging()).toBe(true);
    for (let i = 1; i <= 8; i++) {
      t.fire('pointermove', { ...t.at(0.2 + 0.025 * i, -0.2 - 0.025 * i), shiftKey: false });
      t.frameTick();
    }
    t.fire('pointerup', t.at(0.4, -0.4));
    const p = t.state.nodes.a.params;
    expect(p.width).toBeCloseTo(0.6, 6);
    expect(p.height).toBeCloseTo(0.6, 6);
    const nw1 = t.ctl.selectionCorners()[0];
    expect(Math.abs(nw1.x - nw0.x)).toBeLessThan(1e-6);
    expect(Math.abs(nw1.y - nw0.y)).toBeLessThan(1e-6);
    expect(t.calls.length).toBeGreaterThan(0);
    expect(t.calls.length).toBeLessThanOrEqual(8);
    expect(new Set(t.calls.map((c) => c.key)).size).toBe(1);
    expect(t.calls[0].key).toMatch(/^edit:a:\d+$/);
    expect(t.selection.get()).toBe('a');
  });
});

describe('detach', () => {
  it('dinleyicileri kaldırır, bekleyen kareyi iptal eder', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointermove', t.at(0.3, 0));
    t.ctl.detach();
    expect(Object.values(t.listeners).every((s) => s.size === 0)).toBe(true);
    expect(t.hasRaf()).toBe(false);
    expect(t.ctl.isDragging()).toBe(false);
    t.fire('pointerdown', t.at(0.8, 0));
    expect(t.selection.get()).toBe('a');
    expect(t.calls).toHaveLength(0);
  });
});
