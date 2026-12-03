// edit-controller.test.js: Düzenle seçme + taşıma (F9b-3a T65; K131-K136). Sahte target/rAF/store; DOM yok.
import { describe, it, expect } from 'vitest';
import { createEditController, selectionCorners } from '../../../src/ui/edit/edit-controller.js';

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
  it('boşluğa tıklama seçimi kaldırır', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointerup', t.at(0, 0));
    t.fire('pointerdown', t.at(0, 0.8));
    expect(t.selection.get()).toBeNull();
    expect(t.ctl.isDragging()).toBe(false);
  });
  it('edit yok / devre dışı / hazır olmayan isabet almaz', () => {
    const t = setup();
    t.fire('pointerdown', t.at(-0.8, 0));
    expect(t.selection.get()).toBeNull();
    t.state.nodes.a.enabled = false;
    t.fire('pointerdown', t.at(0, 0));
    expect(t.selection.get()).toBeNull();
    const n = setup({ bridgeStatus: 'loading' });
    n.fire('pointerdown', n.at(0, 0));
    expect(n.selection.get()).toBeNull();
  });
  it('rozet/HUD/düğme hedefli pointerdown seçimi değiştirmez; canvas hedefi değiştirir', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointerup', t.at(0, 0));
    expect(t.selection.get()).toBe('a');
    const hit = (cls) => ({ closest: (sel) => (sel.split(',').map((x) => x.trim()).includes(cls) ? {} : null) });
    for (const cls of ['.vp-badge', '.vp-hud', 'button']) {
      t.fire('pointerdown', { ...t.at(0, 0.8), target: hit(cls) }); // boşluk: normalde seçimi kaldırır
      expect(t.selection.get(), cls).toBe('a');
      expect(t.ctl.isDragging()).toBe(false);
    }
    t.fire('pointerdown', { ...t.at(0, 0.8), target: { closest: () => null } });
    expect(t.selection.get()).toBeNull();
  });
  it('yalnız birincil düğme', () => {
    const t = setup();
    t.fire('pointerdown', { ...t.at(0, 0), button: 2 });
    expect(t.selection.get()).toBeNull();
  });
  it('selectionCorners seçili nesnenin köşelerini verir', () => {
    const t = setup();
    expect(t.ctl.selectionCorners()).toBeNull();
    t.fire('pointerdown', t.at(0, 0));
    const c = t.ctl.selectionCorners();
    expect(c).toHaveLength(4);
    expect(c[0].x).toBeCloseTo(-0.2);
    expect(c[0].y).toBeCloseTo(0.2);
    expect(selectionCorners({ state: t.state, selection: { get: () => null }, registry: t.registry, bridge: t.bridge })).toBeNull();
  });
});

describe('merkez ofseti ve canlı konum', () => {
  const sel = (t, bridge) => selectionCorners({ state: t.state, selection: { get: () => 'a' }, registry: t.registry, bridge });
  const center = (c) => ({ x: (c[0].x + c[2].x) / 2, y: (c[0].y + c[2].y) / 2 });
  it('bounds() ox/oy merkezi kaydırır; döndürme ofseti de döndürür', () => {
    const t = setup();
    const bridge = { get: () => ({ status: 'ready', instance: { bounds: () => ({ w: 0.4, h: 0.4, ox: 0.2, oy: 0 }) } }) };
    let c = center(sel(t, bridge));
    expect(c.x).toBeCloseTo(0.2);
    expect(c.y).toBeCloseTo(0);
    t.state.nodes.a.params.rotation = 90; // derece: (0.2, 0) → (0, 0.2)
    c = center(sel(t, bridge));
    expect(c.x).toBeCloseTo(0, 6);
    expect(c.y).toBeCloseTo(0.2, 6);
  });
  it('köprü resolved() varsa kutu canlı konumda; sürükleme yaması tabana yazılır', () => {
    const t = setup();
    const bridge = { get: () => ({ status: 'ready', instance: null }), resolved: () => ({ x: 0.5, y: 0.1 }) };
    const c = center(sel(t, bridge));
    expect(c.x).toBeCloseTo(0.5);
    expect(c.y).toBeCloseTo(0.1);
    expect(t.state.nodes.a.params.x).toBe(0); // taban değişmedi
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
  it('bırakırken bekleyen konum işlenir', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointermove', t.at(0.3, 0.1));
    t.fire('pointerup', t.at(0.3, 0.1));
    expect(t.calls).toHaveLength(1);
    expect(t.state.nodes.a.params.y).toBeCloseTo(0.1);
  });
  it('minDragPx altı komut üretmez', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointermove', { clientX: px(0, 0).x + 2, clientY: px(0, 0).y });
    t.frameTick();
    t.fire('pointerup', { clientX: px(0, 0).x + 2, clientY: px(0, 0).y });
    expect(t.calls).toHaveLength(0);
  });
  it('kilitli eksen yamada yok', () => {
    const t = setup({ locked: ['x'] });
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointermove', t.at(0.3, 0.2));
    t.frameTick();
    t.fire('pointerup', t.at(0.3, 0.2));
    expect(t.calls).toHaveLength(1);
    expect(Object.keys(t.calls[0].cmd.values)).toEqual(['y']);
  });
  it('iki eksen de kilitliyse oturum açılmaz, seçim yine olur', () => {
    const t = setup({ locked: ['x', 'y'] });
    t.fire('pointerdown', t.at(0, 0));
    expect(t.selection.get()).toBe('a');
    expect(t.ctl.isDragging()).toBe(false);
    expect(t.calls).toHaveLength(0);
  });
  it('iki sürükleme iki farklı key', () => {
    const t = setup();
    for (const dx of [0.2, 0.4]) {
      const x = t.state.nodes.a.params.x;
      t.fire('pointerdown', t.at(x, 0));
      t.fire('pointermove', t.at(x + dx, 0));
      t.frameTick();
      t.fire('pointerup', t.at(x + dx, 0));
    }
    expect(t.calls).toHaveLength(2);
    expect(t.calls[0].key).not.toBe(t.calls[1].key);
  });
  it('pointercancel oturumu kapatır, sonraki move komut üretmez', () => {
    const t = setup();
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointercancel', {});
    expect(t.ctl.isDragging()).toBe(false);
    t.fire('pointermove', t.at(0.5, 0));
    t.frameTick();
    expect(t.calls).toHaveLength(0);
  });
  it('dispatch hata verirse oturum güvenle kapanır, hata dışarı sızmaz', () => {
    const t = setup({ failWith: new Error('x') });
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointermove', t.at(0.3, 0));
    expect(() => t.frameTick()).not.toThrow();
    expect(t.ctl.isDragging()).toBe(false);
  });
});

describe('kilit ve hover', () => {
  it('taşınabilir üstünde hover, kilitli üstünde lock, dışarıda ikisi de yok', () => {
    const t = setup();
    t.fire('pointermove', t.at(0, 0));
    t.frameTick();
    expect(t.attrs['data-edit-hover']).toBe('true');
    expect(t.attrs['data-edit-lock']).toBeNull();
    t.fire('pointermove', t.at(0, 0.8));
    t.frameTick();
    expect(t.attrs['data-edit-hover']).toBeNull();
    const l = setup({ locked: ['x', 'y'] });
    l.fire('pointermove', l.at(0, 0));
    l.frameTick();
    expect(l.attrs['data-edit-lock']).toBe('true');
    expect(l.attrs['data-edit-hover']).toBeNull();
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
