// edit-controller.test.js: Düzenle seçme + taşıma (F9b-3a T65; K131-K136). Sahte target/rAF/store; DOM yok.
import { describe, it, expect } from 'vitest';
import { createEditController, selectionRotate } from '../../../src/ui/edit/edit-controller.js';

const config = { ui: { edit: { hitSlopPx: 6, minDragPx: 3, coalescePrefix: 'edit', handleHitPx: 18, rotateHandleOffsetPx: 24, rotateSnapDeg: 15 } } };
// Çerçeve: stage 400x200, çıktı oranı 2 → çerçeve tam stage; ölçek 100 px/birim; merkez (200,100).
const frame = { x: 0, y: 0, w: 400, h: 200 };
const px = (wx, wy) => ({ x: 200 + wx * 100, y: 100 - wy * 100 });

function setup({ locked = [], bridgeStatus = 'ready', failWith = null, surfaceAspect = null } = {}) {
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
    target, getFrame: () => frame, getOutAspect: () => 2, getSurfaceAspect: () => surfaceAspect, getState: () => state, dispatch, selection, registry, bridge, layer, config,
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

describe('döndürme tutamacı (F19a)', () => {
  const rotTarget = { closest: (sel) => (sel.includes('vp-edit-handle') ? { getAttribute: () => 'rotate' } : null) };
  // a: merkez (0,0), 0,4×0,4 → tutamaç (0, 0.2 + 24/100) = (0, 0.44)
  const selectA = (t) => {
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointerup', t.at(0, 0));
  };
  const grabRot = (t, extra = {}) => t.fire('pointerdown', { ...t.at(0, 0.44), target: rotTarget, ...extra });
  const ang = (deg, r = 0.44) => t0(deg, r);
  const t0 = (deg, r) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)];
  const move = (t, deg, extra = {}) => {
    const [x, y] = ang(deg);
    t.fire('pointermove', { ...t.at(x, y), ...extra });
    t.frameTick();
  };

  it('K3: tutamaç yalnız edit.rotation dolu ve parametre bağlı değilken var', () => {
    const t = setup();
    t.selection.set('a');
    const deps = { state: t.state, selection: t.selection, registry: t.registry, bridge: t.bridge };
    const info = selectionRotate(deps);
    expect(info.center).toEqual({ x: 0, y: 0 });
    expect(info.bounds).toEqual({ w: 0.4, h: 0.4 });
    expect(t.ctl.selectionRotate()).not.toBeNull();
    t.selection.set('plain');
    expect(selectionRotate(deps)).toBeNull(); // edit yok
    t.selection.set(null);
    expect(selectionRotate(deps)).toBeNull();
    const l = setup({ locked: ['rotation'] });
    l.selection.set('a');
    expect(l.ctl.selectionRotate()).toBeNull(); // bağlı
    const l2 = setup({ locked: ['width'] });
    l2.selection.set('a');
    expect(l2.ctl.selectionRotate()).not.toBeNull(); // başka parametrenin bağı etkilemez
  });

  it('K4: sürükleme → tek coalesceKey, kare başına ≤1 dispatch, zıplama yok, son derece doğru', () => {
    const t = setup();
    selectA(t);
    grabRot(t);
    expect(t.ctl.isDragging()).toBe(true);
    for (let d = 10; d <= 90; d += 10) {
      const before = t.calls.length;
      move(t, 90 + d); // başlangıç imleci 90° (üst), saat yönünün tersine d° döner
      expect(t.calls.length - before).toBeLessThanOrEqual(1);
    }
    t.fire('pointerup', t.at(...ang(180)));
    expect(t.state.nodes.a.params.rotation).toBeCloseTo(90, 3);
    expect(t.calls.length).toBeGreaterThan(0);
    expect(new Set(t.calls.map((c) => c.key)).size).toBe(1);
    expect(t.calls[0].key).toMatch(/^edit:a:\d+$/);
    expect(t.calls[0].cmd).toMatchObject({ type: 'node.setParams', id: 'a' });
    expect(Object.keys(t.calls[0].cmd.values)).toEqual(['rotation']);
    expect(t.selection.get()).toBe('a');
    expect(t.ctl.isDragging()).toBe(false);
  });

  it('başlangıç derecesi korunur (imleç tutamaçtan uzakta tutulsa da zıplama yok)', () => {
    const t = setup();
    t.state.nodes.a.params.rotation = 30;
    selectA(t);
    t.fire('pointerdown', { ...t.at(...ang(120, 0.6)), target: rotTarget });
    move(t, 120 + 0.0001, {});
    expect(t.state.nodes.a.params.rotation).toBeCloseTo(30, 2);
  });

  it('bounds() ox≠0: açı kutu merkezinden değil (x,y) pivotundan ölçülür', () => {
    const t = setup();
    t.bridge.get = () => ({ status: 'ready', instance: { bounds: () => ({ w: 0.4, h: 0.4, ox: 0.3, oy: 0 }) } });
    t.selection.set('a'); // kutu merkezi (0.3, 0), pivot (0, 0); tutamaç (0.3, 0.44)
    t.fire('pointerdown', { ...t.at(0.3, 0.44), target: rotTarget });
    const a0 = Math.atan2(0.44, 0.3);
    const r = Math.hypot(0.3, 0.44);
    const a1 = a0 + (30 * Math.PI) / 180;
    t.fire('pointermove', t.at(r * Math.cos(a1), r * Math.sin(a1)));
    t.frameTick();
    expect(t.state.nodes.a.params.rotation).toBeCloseTo(30, 3);
    t.fire('pointerup', t.at(0, 0));
  });

  it('K4: Shift 15° katı (oturum sırasında da okunur)', () => {
    const t = setup();
    selectA(t);
    grabRot(t);
    move(t, 90 + 38, { shiftKey: true });
    expect(t.state.nodes.a.params.rotation).toBe(45);
    move(t, 90 + 38, { shiftKey: false });
    expect(t.state.nodes.a.params.rotation).toBeCloseTo(38, 3);
    t.fire('pointerup', t.at(...ang(128)));
  });

  it('K4: sarma (181 → -179)', () => {
    const t = setup();
    t.state.nodes.a.params.rotation = 170;
    selectA(t);
    grabRot(t);
    move(t, 90 + 11);
    expect(t.state.nodes.a.params.rotation).toBeCloseTo(-179, 3);
  });

  it('bağlı rotation: oturum açılmaz, komut yok', () => {
    const t = setup({ locked: ['rotation'] });
    selectA(t);
    grabRot(t);
    expect(t.ctl.isDragging()).toBe(false);
    t.fire('pointermove', t.at(0.3, 0.3));
    t.frameTick();
    expect(t.calls).toHaveLength(0);
    expect(t.selection.get()).toBe('a');
  });

  it('eşik altı tıklama komut üretmez', () => {
    const t = setup();
    selectA(t);
    grabRot(t);
    t.fire('pointerup', t.at(0, 0.44));
    expect(t.calls).toHaveLength(0);
  });

  it('K4: çift tık tutamaca → rotation 0, tek komut, birleştirme anahtarı yok', () => {
    const t = setup();
    t.state.nodes.a.params.rotation = 60;
    selectA(t);
    // döndürülmüş kutuda tutamaç konumu: 60° → (-0.44·sin60, 0.44·cos60)
    const hx = -0.44 * Math.sin((60 * Math.PI) / 180);
    const hy = 0.44 * Math.cos((60 * Math.PI) / 180);
    t.fire('dblclick', { ...t.at(hx, hy), target: null });
    expect(t.calls).toHaveLength(1);
    expect(t.calls[0].cmd).toEqual({ type: 'node.setParams', id: 'a', values: { rotation: 0 } });
    expect(t.calls[0].key).toBeUndefined();
    t.fire('dblclick', { ...t.at(hx, hy), target: rotTarget }); // zaten 0 → komut yok
    expect(t.calls).toHaveLength(1);
  });

  it('çift tık tutamaç dışında / bağlıyken sıfırlamaz', () => {
    const t = setup();
    t.state.nodes.a.params.rotation = 60;
    selectA(t);
    t.fire('dblclick', { ...t.at(0.8, 0), target: null });
    expect(t.calls).toHaveLength(0);
    const l = setup({ locked: ['rotation'] });
    l.state.nodes.a.params.rotation = 60;
    selectA(l);
    l.fire('dblclick', { ...l.at(0, 0.44), target: rotTarget });
    expect(l.calls).toHaveLength(0);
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

describe('yüzey içeriği görünümü (F20b2)', () => {
  it('setContentSurface: yalnız o yüzeyin nesneleri seçilir, aktif en-boy yüzey en-boyu; null → eski davranış', () => {
    const t = setup({ surfaceAspect: 1.5 });
    t.state.nodes.b.surface = 's1';
    expect(t.ctl.activeAspect()).toBe(2);
    t.ctl.setContentSurface('s1');
    expect(t.ctl.contentSurface()).toBe('s1');
    expect(t.ctl.activeAspect()).toBe(1.5);
    t.fire('pointerdown', t.at(0, 0)); // a ana katmanda: seçilemez
    t.fire('pointerup', t.at(0, 0));
    expect(t.selection.get()).toBeNull();
    t.fire('pointerdown', t.at(0.8, 0));
    t.fire('pointerup', t.at(0.8, 0));
    expect(t.selection.get()).toBe('b');
    expect(t.ctl.selectionCorners()).not.toBeNull();
    t.ctl.setContentSurface(null);
    expect(t.ctl.activeAspect()).toBe(2);
    t.fire('pointerdown', t.at(0, 0));
    t.fire('pointerup', t.at(0, 0));
    expect(t.selection.get()).toBe('a');
  });
  it('içerik kipinde seçili ama başka yüzeyin nesnesi: köşe/döndürme girdisi yok', () => {
    const t = setup({ surfaceAspect: 1 });
    t.state.nodes.b.surface = 's1';
    t.selection.set('a');
    t.ctl.setContentSurface('s1');
    expect(t.ctl.selectionCorners()).toBeNull();
    expect(t.ctl.selectionRotate()).toBeNull();
  });
});
