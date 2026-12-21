// segmenter.js (F21 L12, ADR-0047 §3-4): sabit çıktı boyutu (kırpmalı/kırpmasız), kişi olasılığı, yumuşatıcı sıfırlama, canlı ayar.
// MediaPipe görevi sahte; model maskesi girdi boyutunun 1/10'u. Saat sabit.
import { describe, expect, it } from 'vitest';
import { config } from '../../../src/config.js';
import { createSegmenter } from '../../../src/core/inputs/segmenter.js';

const mc = { outWidth: config.mask.out.width, alphaMin: 0.4, d0: config.mask.adaptive.d0, d1: config.mask.adaptive.d1, invert: false, bboxThreshold: config.mask.bboxThreshold };
const makeCanvas = (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {}, filter: '' }) });

/** Girdinin ortasında kişi bloğu; background=true ise kanal ARKA PLAN olasılığı (kişi = 0). `level` kişi bloğu değeri. */
function fakeTask({ background = false, empty = false, level = 1, size = 0.5 } = {}) {
  const state = { empty, level, inputs: [] };
  const lo = (1 - size) / 2, hi = 1 - lo;
  return {
    state,
    segmentForVideo(input, ts, cb) {
      state.inputs.push(input);
      if (state.empty) return cb({ confidenceMasks: [] });
      const w = Math.max(2, Math.round(input.width / 10)), h = Math.max(2, Math.round(input.height / 10));
      const buf = new Float32Array(w * h).fill(background ? 1 : 0);
      for (let y = Math.floor(h * lo); y < Math.floor(h * hi); y++)
        for (let x = Math.floor(w * lo); x < Math.floor(w * hi); x++) buf[y * w + x] = background ? 1 - state.level : state.level;
      cb({ confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => buf }] });
    },
  };
}
const make = ({ background = false, crop = config.inputs.vision.segmentation.crop, params = {}, ...t } = {}) => {
  const task = fakeTask({ background, ...t });
  const seg = createSegmenter({
    task, spec: { maskIndex: 0, background }, cfg: { brightness: 1, contrast: 1, crop }, mask: { ...mc, ...params }, makeCanvas, now: () => 0,
  });
  return { task, seg };
};
const cam = (w, h) => ({ width: w, height: h });
const at = (r, fx, fy) => r.data[Math.floor(fy * r.height) * r.width + Math.floor(fx * r.width)];

describe('F21 L12 segmenter', () => {
  it('F21-L12 çıktı kırpmalı ve kırpmasız ikisinde de 640x360; isBackground modelinde değer kişi olasılığı (merkez 1, köşe 0)', () => {
    const { seg } = make({ background: true, size: 0.2 });
    const a = seg.segment(cam(1280, 720), 1); // ilk kare: kırpma yok
    expect(a.crop).toBeNull();
    expect([a.width, a.height, a.data.length]).toEqual([640, 360, 640 * 360]);
    expect(at(a, 0.5, 0.5)).toBeCloseTo(1, 5);
    expect(at(a, 0.05, 0.05)).toBeCloseTo(0, 5);
    const b = seg.segment(cam(1280, 720), 2); // bbox biliniyor: kırpmalı
    expect(b.crop).not.toBeNull();
    expect([b.width, b.height]).toEqual([640, 360]);
    expect(at(b, 0.5, 0.5)).toBeGreaterThan(0.9);
    expect(at(b, 0.02, 0.02)).toBeCloseTo(0, 5);
    expect(b.bbox.empty).toBe(false);
  });

  it('F21-L12 4:3 kamera (1024x768) → 640x480', () => {
    const { seg } = make({ crop: { ...config.inputs.vision.segmentation.crop, enabled: false } });
    const r = seg.segment(cam(1024, 768), 1);
    expect([r.width, r.height]).toEqual([640, 480]);
  });

  it('F21-L12 empty kare yumuşatıcıyı sıfırlar: sonraki kare alfa=1 (önceki durumla karışmaz)', () => {
    const { task, seg } = make({ crop: { ...config.inputs.vision.segmentation.crop, enabled: false } });
    seg.segment(cam(640, 360), 1); // kişi 1
    task.state.level = 0.9;
    const smooth = seg.segment(cam(640, 360), 2); // alfa < 1 → 0.9 ile 1 arası
    expect(at(smooth, 0.5, 0.5)).toBeGreaterThan(0.91);
    task.state.empty = true;
    const e = seg.segment(cam(640, 360), 3);
    expect([e.data, e.bytes, e.bbox]).toEqual([null, null, null]);
    task.state.empty = false;
    task.state.level = 0.9;
    const after = seg.segment(cam(640, 360), 4);
    expect(at(after, 0.5, 0.5)).toBeCloseTo(0.9, 5); // sıfırlanmadıysa 0.9'dan büyük kalırdı
  });

  it('F21-L12 setParams alphaMin etkisi: 1 → yumuşatma yok, 0.1 → yavaş; invert çıktıyı çevirir', () => {
    const run = (alphaMin) => {
      const { task, seg } = make({ params: { alphaMin }, crop: { ...config.inputs.vision.segmentation.crop, enabled: false } });
      seg.segment(cam(640, 360), 1);
      task.state.level = 0.9; // küçük fark (d < d0'a yakın değil ama < d1): alfa alphaMin'e bağlı
      return { seg, task, v: () => at(seg.segment(cam(640, 360), 2), 0.5, 0.5) };
    };
    const slow = run(0.1), fast = run(1);
    expect(fast.v()).toBeCloseTo(0.9, 5);
    expect(slow.v()).toBeGreaterThan(0.9); // 1'e yakın kalır
    const { seg } = make({ crop: { ...config.inputs.vision.segmentation.crop, enabled: false } });
    seg.segment(cam(640, 360), 1);
    seg.setParams({ alphaMin: 1, invert: true });
    const inv = seg.segment(cam(640, 360), 2);
    expect(at(inv, 0.5, 0.5)).toBeCloseTo(0, 5);
    expect(at(inv, 0.05, 0.05)).toBeCloseTo(1, 5);
  });
});
