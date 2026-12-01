// testHooks.js (F8 T9a): sentetik gövde fabrikası, maskStats, kanca bağlaması. Gerçek Mask + config; GPU/DOM yok.
import { describe, it, expect, vi } from 'vitest';
import { createSyntheticBody, maskStats, installTestHooks } from '../../src/testHooks.js';
import { createMask } from '../../src/core/inputs/mask.js';
import { createVisionFaceSource } from '../../src/core/render/faceSource.js';
import { faceEllipseFromLandmarks, testEllipse } from '../../src/core/inputs/face.js';
import { config } from '../../src/config.js';

const SIZE = config.mask.testSize;
function make() {
  let t = 1000;
  const now = () => t;
  const mask = createMask(config.mask, { now });
  const onChange = vi.fn();
  const syn = createSyntheticBody({ config, mask, now, onChange });
  return { syn, mask, onChange, advance: (ms) => (t += ms) };
}

describe('createSyntheticBody', () => {
  it('U-SYN-1 set(true): maske dolar (bbox, kapsama), kare ve elips üretilir, onChange(true)', () => {
    const { syn, mask, onChange } = make();
    syn.set(true);
    expect(syn.active).toBe(true);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(mask.width).toBe(SIZE.width);
    expect(mask.bbox.empty).toBe(false);
    const st = maskStats(mask, config.mask.bboxThreshold);
    expect(st.coverage).toBeGreaterThan(0.05);
    expect(st.coverage).toBeLessThan(0.6);
    expect(syn.camAspect()).toBeCloseTo(SIZE.width / SIZE.height, 12);
    expect(syn.frame()).toMatchObject({ width: SIZE.width, height: SIZE.height });
  });

  it('U-SYN-2 tick kare kimliğini ve zamanı tazeler; etkin değilken null', () => {
    const { syn, advance } = make();
    expect(syn.frame()).toBeNull();
    expect(syn.lastFrameAt()).toBeNull();
    syn.set(true);
    const a = syn.frame().id;
    advance(40);
    syn.tick();
    expect(syn.frame().id).not.toBe(a);
    expect(syn.lastFrameAt()).toBe(1040);
  });

  it('U-SYN-3 set(null): maske anında boşalır (bbox.empty, kapsama 0), onChange(false); ikinci kapatma etkisiz', () => {
    const { syn, mask, onChange } = make();
    syn.set(true);
    syn.set(null);
    expect(syn.active).toBe(false);
    expect(mask.bbox.empty).toBe(true);
    expect(maskStats(mask, config.mask.bboxThreshold).coverage).toBe(0);
    expect(onChange).toHaveBeenLastCalledWith(false);
    syn.set(null);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('U-SYN-4 nesne: testShape üstüne bindirilir (daha büyük gövde → daha büyük kapsama); yanlış tür fırlatır', () => {
    const a = make();
    a.syn.set(true);
    const base = maskStats(a.mask, config.mask.bboxThreshold).coverage;
    const b = make();
    b.syn.set({ torsoRx: config.mask.testShape.torsoRx * 1.5 });
    expect(maskStats(b.mask, config.mask.bboxThreshold).coverage).toBeGreaterThan(base);
    expect(() => a.syn.set('x')).toThrow(TypeError);
    expect(() => a.syn.set([])).toThrow(TypeError);
  });

  it('U-SYN-5 maske yumuşatması şekil değişiminde anında oturur ve emaAlpha geri verilir', () => {
    const { syn, mask } = make();
    const alpha = mask.emaAlpha;
    syn.set(true);
    syn.set({ torsoRx: 0.3 });
    expect(mask.emaAlpha).toBe(alpha);
    expect(mask.cpu.reduce((a, b) => Math.max(a, b), 0)).toBe(1); // spread 640x360 için çağrı yığınını aşar
  });

  it('U-SYN-6 faceSource ile: sentetik yüz elipsi testEllipse ile eşleşir; face:false → elips yok (yedek bbox)', () => {
    const { syn, mask } = make();
    const calib = { HinvEff: [1, 0, 0, 0, 1, 0, 0, 0, 1] };
    const baseFaces = { ellipseFromLandmarks: faceEllipseFromLandmarks };
    let t = 1000;
    const fs = createVisionFaceSource({
      vision: syn.wrapVision({ frame: () => null, face: () => null }),
      calibration: calib,
      config,
      faces: syn.wrapFaces(baseFaces),
      bbox: () => mask.bbox,
      now: () => t,
    });
    syn.set(true);
    fs.current(16 / 9);
    const exp = testEllipse(config.mask.testShape, config.safety.vision);
    expect(fs.mode).toBe('face');
    expect(fs.cameraEllipse.cx).toBeCloseTo(exp.cx, 9);
    expect(fs.cameraEllipse.cy).toBeCloseTo(exp.cy, 9);
    expect(fs.cameraEllipse.rx).toBeCloseTo(exp.rx, 12);
    expect(fs.stale).toBe(false);
    // face:false → gerçek yüz yok; holdMs sonra yedek elips gövde kutusundan
    syn.set({ face: false });
    fs.current(16 / 9); // kayıp başlar (son elips tutulur)
    t += config.safety.vision.holdMs + 1;
    syn.tick();
    fs.current(16 / 9);
    expect(fs.mode).toBe('fallback');
    expect(fs.cameraEllipse).not.toBeNull();
  });
});

describe('installTestHooks: F8 kancaları', () => {
  const renderer = { test: { readOutput: () => {}, setFace: () => {}, faceDim: () => 0 }, frames: 0 };
  const base = { store: { dispatch: () => {}, state: {} }, renderer, bridge: {}, audio: {} };

  it('U-HOOK-F8-1 vision ve operators verilmezse yok; verilirse donmuş ve çağrılar iletilir', async () => {
    expect(installTestHooks(base).vision).toBeUndefined();
    const vision = { setSyntheticBody: vi.fn(), maskStats: vi.fn(() => ({ coverage: 1 })), faceEllipse: vi.fn(() => null), frameAge: vi.fn(() => Infinity) };
    const operators = { verify: vi.fn(async () => ({ maxErr: 0 })) };
    const h = installTestHooks({ ...base, vision, operators });
    expect(Object.isFrozen(h.vision)).toBe(true);
    h.vision.setSyntheticBody({ face: false });
    expect(vision.setSyntheticBody).toHaveBeenCalledWith({ face: false });
    expect(h.vision.maskStats()).toEqual({ coverage: 1 });
    expect(h.vision.faceEllipse()).toBeNull();
    expect(h.vision.frameAge()).toBe(Infinity);
    expect(await h.operators.verify('n1')).toEqual({ maxErr: 0 });
    expect(operators.verify).toHaveBeenCalledWith('n1');
  });
});
