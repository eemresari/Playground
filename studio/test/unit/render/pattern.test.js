// pattern.js: kalibrasyon desen modu (ADR-0023 §6): durum, sahne eşlemesi, çizim sırası, "gösterildi" sözü (T10).
import { describe, it, expect } from 'vitest';
import { createPattern, uvToWorld, pxToWorld } from '../../../src/core/render/pattern.js';
import { runFrame } from '../../../src/core/render/frame.js';
import { config } from '../../../src/config.js';

const program = { scene: {}, camera: { id: 'cam' }, target: { id: 'tgt' }, outAspect: 16 / 9, height: 1080 };
const fakeRenderer = () => {
  const calls = [];
  return { calls, setRenderTarget: (t) => calls.push(['target', t?.id ?? null]), render: (s, c) => calls.push(['render', c.id]) };
};

describe('pattern', () => {
  it('U-PAT-1 varsayılan kapalı: render hiçbir çizim yapmaz ve program hedefine dokunmaz', () => {
    const p = createPattern();
    const r = fakeRenderer();
    expect(p.control.active).toBe(false);
    expect(p.render(r, program)).toBe(false);
    expect(r.calls).toEqual([]);
  });

  it('U-PAT-2 dot/fill/black açıkken program hedefine çizer, sonra hedefi bırakır', () => {
    const p = createPattern();
    const r = fakeRenderer();
    p.control.dot(0.5, 0.5, 12);
    expect(p.control.active).toBe(true);
    expect(p.render(r, program)).toBe(true);
    expect(r.calls).toEqual([['target', 'tgt'], ['render', 'cam'], ['target', null]]);
    p.control.off();
    p.render(r, program);
    expect(r.calls).toHaveLength(3); // kapalıyken yeni çizim yok
  });

  it('U-PAT-3 sahne eşlemesi: nokta konumu/yarıçapı, düz renk seviyesi, siyah zemin', () => {
    const p = createPattern();
    p.control.dot(0.25, 0.75, 20);
    const s = p.sync(16 / 9, 1080);
    expect(s.dotMesh.visible).toBe(true);
    expect(s.dotMesh.position.x).toBeCloseTo(-0.5 * (16 / 9), 9);
    expect(s.dotMesh.position.y).toBeCloseTo(-0.5, 9);
    expect(s.dotMesh.scale.x).toBeCloseTo((20 * 2) / 1080, 9);
    expect(s.fillMat.color.r).toBe(0); // zemin siyah: operatör içeriği örtülür
    p.control.fill(1);
    const f = p.sync(16 / 9, 1080);
    expect(f.dotMesh.visible).toBe(false);
    expect(f.fillMat.color.r).toBe(1);
    expect(f.fillMesh.scale.x).toBeCloseTo(16 / 9, 9);
    p.control.fill(7); // kıstırılır
    expect(p.sync(16 / 9, 1080).fillMat.color.r).toBe(1);
    p.control.black();
    expect(p.sync(16 / 9, 1080).fillMat.color.r).toBe(0);
  });

  it('U-PAT-4 uvToWorld / pxToWorld: v aşağı → y yukarı; merkez (0,0); 1 px = 2/height', () => {
    expect(uvToWorld(0.5, 0.5, 2)).toEqual({ x: 0, y: 0 });
    expect(uvToWorld(0, 0, 2)).toEqual({ x: -2, y: 1 });
    expect(uvToWorld(1, 1, 2)).toEqual({ x: 2, y: -1 });
    expect(pxToWorld(540, 1080)).toBe(1);
  });

  it('U-PAT-5 geçersiz nokta girdisi reddedilir; kapanmış desen durumu bozulmaz', () => {
    const p = createPattern();
    expect(() => p.control.dot(NaN, 0.5, 10)).toThrow(TypeError);
    expect(() => p.control.dot(0.5, 0.5, 0)).toThrow(TypeError);
    expect(p.control.active).toBe(false);
  });

  it('U-PAT-6 "gösterildi" sözü bir sonraki render karesinde, now() zamanıyla çözülür (kapalıyken de)', async () => {
    let t = 100;
    const p = createPattern({ now: () => t });
    const r = fakeRenderer();
    const shown = p.control.fill(1);
    let done = false;
    shown.then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false); // henüz çizilmedi
    t = 116;
    p.render(r, program);
    expect(await shown).toBe(116);
    const off = p.control.off();
    t = 133;
    p.render(r, program); // kapalı: çizim yok ama söz çözülür
    expect(await off).toBe(133);
  });

  it('U-PAT-7 dispose: bekleyen sözler çözülür, desen kapanır, yeniden çağrı güvenli', async () => {
    const p = createPattern({ now: () => 5 });
    p.control.dot(0.5, 0.5, 10);
    p.sync(1, 100);
    const w = p.control.fill(1);
    p.dispose();
    expect(await w).toBe(5);
    expect(p.control.active).toBe(false);
    p.dispose();
  });

  it('U-PAT-8 çizim sırası (ADR-0023 §6): desen programdan SONRA, güvenlik bileşiminden ÖNCE; yüz kısması atlanamaz', () => {
    const p = createPattern();
    p.control.dot(0.5, 0.5, 12);
    const order = [];
    const r = { setClearColor() {}, setClearAlpha() {}, autoClear: true, setRenderTarget() {}, render: () => order.push('pattern') };
    runFrame({
      renderer: r, config,
      update: null,
      drawProgram: () => { order.push('program'); p.render(r, program); },
      composite: () => order.push('safety'),
    });
    expect(order).toEqual(['program', 'pattern', 'safety']);
  });
});
