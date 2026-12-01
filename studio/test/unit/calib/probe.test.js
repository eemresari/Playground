// probe.js: luma okuma, kare bekleme, iptal yardımcıları (T10). Sahte video/canvas; DOM yok.
import { describe, it, expect } from 'vitest';
import { createCamProbe, lumaFromRGBA, abortable, AbortError } from '../../../src/core/calib/probe.js';

function fakeCanvasFactory(pixelsFor) {
  const c = {
    width: 0, height: 0,
    getContext: () => ({
      drawImage: () => {},
      getImageData: (_x, _y, w, h) => ({ data: pixelsFor(w, h) }),
    }),
  };
  return () => c;
}
const solid = (r, g, b) => (w, h) => {
  const d = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([r, g, b, 255], i * 4);
  return d;
};

describe('probe', () => {
  it('U-PRB-1 lumaFromRGBA: Rec.709 ağırlıkları, 0..1', () => {
    const out = lumaFromRGBA(new Uint8ClampedArray([255, 255, 255, 255, 0, 0, 0, 255, 255, 0, 0, 255]), new Float32Array(3));
    expect(out[0]).toBeCloseTo(1, 6);
    expect(out[1]).toBe(0);
    expect(out[2]).toBeCloseTo(0.2126, 5);
  });

  it('U-PRB-2 boyut en-boydan türer, en az 8; sourceSize videonun gerçek boyutu', () => {
    const video = { videoWidth: 1280, videoHeight: 720 };
    const p = createCamProbe({ video, width: 160, createCanvas: fakeCanvasFactory(solid(0, 0, 0)) });
    expect([p.width, p.height]).toEqual([160, 90]);
    expect(p.luma.length).toBe(160 * 90);
    expect(p.sourceSize).toEqual({ w: 1280, h: 720 });
    p.setWidth(2);
    expect(p.width).toBe(8);
  });

  it('U-PRB-3 read/mean beyaz karede 1, readAvg kare ortalaması', async () => {
    const video = { videoWidth: 16, videoHeight: 9 };
    const p = createCamProbe({ video, width: 16, createCanvas: fakeCanvasFactory(solid(255, 255, 255)), raf: (cb) => cb() });
    expect(p.mean()).toBeCloseTo(1, 5);
    const avg = await p.readAvg(3);
    expect(avg).toHaveLength(16 * 9);
    expect(avg[0]).toBeCloseTo(1, 5);
  });

  it('U-PRB-4 nextFrame requestVideoFrameCallback varsa onu, yoksa raf kullanır; zamanı `now`dan verir', async () => {
    let rvfc = 0, rafs = 0;
    const withRvfc = createCamProbe({
      video: { videoWidth: 16, videoHeight: 9, requestVideoFrameCallback: (cb) => { rvfc++; cb(); } },
      width: 16, createCanvas: fakeCanvasFactory(solid(0, 0, 0)), raf: (cb) => { rafs++; cb(); }, now: () => 42,
    });
    expect(await withRvfc.nextFrame()).toBe(42);
    expect([rvfc, rafs]).toEqual([1, 0]);
    const noRvfc = createCamProbe({
      video: { videoWidth: 16, videoHeight: 9 }, width: 16, createCanvas: fakeCanvasFactory(solid(0, 0, 0)),
      raf: (cb) => { rafs++; cb(); }, now: () => 7,
    });
    expect(await noRvfc.nextFrame()).toBe(7);
    expect(rafs).toBe(1);
  });

  it('U-PRB-5 abortable: iptal bekleyeni reddeder, önceden iptalli hemen reddeder, iptalsizde değeri verir', async () => {
    const ac = new AbortController();
    const hang = abortable(new Promise(() => {}), ac.signal);
    ac.abort();
    await expect(hang).rejects.toBeInstanceOf(AbortError);
    await expect(abortable(Promise.resolve(1), ac.signal)).rejects.toBeInstanceOf(AbortError);
    expect(await abortable(Promise.resolve(5), new AbortController().signal)).toBe(5);
    expect(await abortable(Promise.resolve(6))).toBe(6);
  });
});
