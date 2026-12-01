// overlay-draw.test.js: F8b1 T24 overlay çizim döngüsü (sahte canvas/DOM; U-OV-1..6): katman kapalı → 0, yüz elipsi koşulsuz,
// elips merkezi, değişmeyen girdide yeniden çizmeme, stats biçimi.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { config } from '../../../src/config.js';
import { createVisionModel } from '../../../src/ui/vision-model.js';
import { createOverlay } from '../../../src/ui/overlay/overlay.js';

const fakeCtx = () => {
  const calls = [];
  return new Proxy({ calls }, {
    get: (t, k) => (k in t ? t[k] : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : (...a) => calls.push([k, ...a])),
    set: () => true,
  });
};
const fakeCanvas = () => {
  const ctx = fakeCtx();
  return { style: {}, width: 0, height: 0, clientWidth: 320, clientHeight: 180, isConnected: false, className: '', setAttribute() {}, remove() {}, getContext: () => ctx, ctx };
};
let saved;
beforeEach(() => {
  saved = { document: globalThis.document, ResizeObserver: globalThis.ResizeObserver };
  globalThis.document = { createElement: () => fakeCanvas() };
  globalThis.ResizeObserver = undefined;
});
afterEach(() => {
  globalThis.document = saved.document;
  globalThis.ResizeObserver = saved.ResizeObserver;
});

const memSettings = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => (m.set(k, v), true) }; };
const lm33 = Array.from({ length: 33 }, (_, i) => ({ x: 0.3 + (i % 5) * 0.1, y: 0.2 + (i % 7) * 0.08, z: 0, visibility: 1 }));
const hand = { hands: [{ landmarks: Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + i * 0.01, y: 0.5, z: 0 })) }] };

const pose = { landmarks: lm33 };
const crop = { x: 0.2, y: 0.1, w: 0.5, h: 0.8 };

function rig(over = {}) {
  const model = createVisionModel({ settings: memSettings(), config, console: { warn() {} } });
  const dist = { width: 4, height: 2, bytes: Uint8Array.from([0, 1, 1, 0, 0, 2, 200, 0]), version: 1, sizeVersion: 1 };
  const data = {
    dist,
    vision: { pose: () => pose, hands: () => hand, cropRect: () => crop }, // gerçek vision kare içinde aynı nesneyi döner
    faceEllipse: () => ({ cx: 0.5, cy: 0.3, rx: 0.1, ry: 0.13 }),
    frame: () => ({ id: 1, width: 1280, height: 720 }),
    ...over,
  };
  const overlay = createOverlay({ model, data, config });
  return { model, data, overlay };
}

describe('overlay çizim', () => {
  it('stats biçimi: view, frames, draws (katman başına), drawMs.p95', () => {
    const { overlay } = rig();
    overlay.setView('mask');
    overlay.tick();
    const s = overlay.stats();
    expect(Object.keys(s)).toEqual(expect.arrayContaining(['view', 'frames', 'draws', 'drawMs']));
    expect(s.view).toBe('mask');
    expect(s.frames).toBe(1);
    expect(s.drawMs).toMatchObject({ p95: expect.any(Number), n: 1 });
    expect(Object.keys(s.draws)).toEqual(expect.arrayContaining(['kirpma', 'kenar', 'iskelet', 'el', 'yuzKoruma', 'kalibrasyon']));
  });

  it('tüm katmanlar açıkken: iskelet 22 nokta, el 21, kırpma 1, kenar tonlu piksel > 0, yüz elipsi 1', () => {
    const { overlay } = rig();
    overlay.tick();
    expect(overlay.stats().draws).toMatchObject({ iskelet: 22, el: 21, kirpma: 1, yuzKoruma: 1 });
    expect(overlay.stats().draws.kenar).toBeGreaterThan(0);
  });

  it('katman kapalı → o katmanın sayacı 0', () => {
    const { overlay, model } = rig();
    model.setVisible('iskelet', false);
    model.setVisible('el', false);
    model.setVisible('kenar', false);
    model.setVisible('kirpma', false);
    overlay.tick();
    expect(overlay.stats().draws).toMatchObject({ iskelet: 0, el: 0, kenar: 0, kirpma: 0, yuzKoruma: 1 });
  });

  it('tüm anahtarlanabilir katmanlar kapalı, Çıktı görünümü ve kapsam "cikti": yüz elipsi yine çizilir', () => {
    const { overlay, model } = rig();
    for (const l of model.layers()) if (!l.locked) model.setVisible(l.id, false);
    model.setScope('cikti');
    model.setView('output');
    overlay.setView('output');
    overlay.tick();
    const s = overlay.stats();
    expect(s.draws).toMatchObject({ iskelet: 0, el: 0, kenar: 0, kirpma: 0, yuzKoruma: 1 });
    expect(model.layer('yuzKoruma').visible).toBe(true);
  });

  it('yüz elipsi yoksa çizilmez', () => {
    const { overlay } = rig({ faceEllipse: () => null });
    overlay.tick();
    expect(overlay.stats().draws.yuzKoruma).toBe(0);
    expect(overlay.stats().ellipse).toBeNull();
  });

  it('elips merkezi faceEllipse() ±3 px (overlay kutusunda), ayna açıkken 1-u', () => {
    const { overlay, model } = rig();
    model.setMirror(false);
    overlay.setView('mask');
    overlay.tick();
    let s = overlay.stats();
    expect(s.ellipse.x).toBeCloseTo(s.rect.x + 0.5 * s.rect.w, 0);
    expect(s.ellipse.y).toBeCloseTo(s.rect.y + 0.3 * s.rect.h, 0);
    expect(Math.abs(s.ellipse.y - 0.3 * 180)).toBeLessThanOrEqual(3);
    const { overlay: o2, model: m2 } = rig({ faceEllipse: () => ({ cx: 0.25, cy: 0.3, rx: 0.1, ry: 0.13 }) });
    m2.setMirror(true);
    o2.setView('simulation');
    o2.tick();
    s = o2.stats();
    expect(s.mirror).toBe(true);
    expect(s.ellipse.x).toBeCloseTo(s.rect.x + 0.75 * s.rect.w, 6);
  });

  it('Çıktı görünümünde ayna uygulanmaz', () => {
    const { overlay, model } = rig();
    model.setMirror(true);
    overlay.setView('output');
    overlay.tick();
    expect(overlay.stats().mirror).toBe(false);
  });

  it('girdi değişmediyse yeniden çizmez; katman değişince çizer', () => {
    const { overlay, model } = rig();
    overlay.tick();
    overlay.tick();
    overlay.tick();
    expect(overlay.stats()).toMatchObject({ frames: 3, drawn: 1 });
    model.setVisible('el', false);
    overlay.tick();
    expect(overlay.stats()).toMatchObject({ frames: 4, drawn: 2 });
    expect(overlay.stats().draws.el).toBe(0);
  });

  it('Hizalama: kalibrasyon noktaları; başka görünümde 0', () => {
    const calibration = { valid: true, version: 1, cam: [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]], Heff: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    const { overlay } = rig({ calibration });
    overlay.setView('align');
    overlay.tick();
    expect(overlay.stats().draws.kalibrasyon).toBe(4);
    overlay.setView('mask');
    overlay.tick();
    expect(overlay.stats().draws.kalibrasyon).toBe(0);
  });

  it('cropRect/pose/hands/dist yok: çökmeden 0', () => {
    const { overlay } = rig({ vision: {}, dist: null });
    overlay.tick();
    expect(overlay.stats().draws).toMatchObject({ kirpma: 0, iskelet: 0, el: 0, kenar: 0, yuzKoruma: 1 });
  });
});
