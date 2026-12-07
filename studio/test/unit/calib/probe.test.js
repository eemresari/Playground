// probe.js: luma okuma, kare bekleme, iptal yardımcıları (T10). Sahte video/canvas; DOM yok.
import { describe, it, expect } from 'vitest';
import { createCamProbe } from '../../../src/core/calib/probe.js';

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


  it('U-PRB-3 read/mean beyaz karede 1, readAvg kare ortalaması', async () => {
    const video = { videoWidth: 16, videoHeight: 9 };
    const p = createCamProbe({ video, width: 16, createCanvas: fakeCanvasFactory(solid(255, 255, 255)), raf: (cb) => cb() });
    expect(p.mean()).toBeCloseTo(1, 5);
    const avg = await p.readAvg(3);
    expect(avg).toHaveLength(16 * 9);
    expect(avg[0]).toBeCloseTo(1, 5);
  });


});
