// e2e yardımcılarının (test/e2e/helpers/ui.js) saf piksel bölümü için öz-test: yanlış ölçen yardımcı yanlış-geçer üretir.
import { describe, it, expect } from 'vitest';
import {
  maxDiff, pixelAt, litInRegion, litCentroid, centroidShiftPx, ribbonRegion, equalCells, cellsLit, litColumnRuns,
  faceBodyRatio, blackCheck, hexToRgb, parseRgb, worldToVirtualPx,
} from '../e2e/helpers/ui.js';
import { e2e } from '../e2e/e2e.config.js';

const W = 192;
const H = 108; // 16:9, sanal 1920×1080'in 1/10'u

function blank(w = W, h = H) {
  return { w, h, data: new Uint8ClampedArray(w * h * 4) };
}
/** Piksel dikdörtgeni (kapalı-açık) boyar. */
function fill(img, x0, y0, x1, y1, rgb = [255, 255, 255]) {
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * img.w + x) * 4;
      img.data[i] = rgb[0]; img.data[i + 1] = rgb[1]; img.data[i + 2] = rgb[2]; img.data[i + 3] = 255;
    }
  return img;
}

describe('ui.js saf piksel yardımcıları', () => {
  it('config eşikleri plan §2 ile uyumlu', () => {
    const U = e2e.ui;
    expect(U.frames.visible).toBe(2);
    expect(U.undo.pixelMax).toBe(2);
    expect(U.position.expectPx).toBe(270);
    expect(U.position.tolPx).toBe(3);
    expect(U.bind.hz).toBe(2);
    expect(U.bind.hzTol).toBe(0.1);
    expect(U.layout.panelTolPx).toBe(2);
    expect(U.face.ratioMax).toBe(0.2);
    expect(U.budget.uiP95Ms).toBe(1.5);
    expect(U.lit.shape).toBe(0.9);
  });

  it('maxDiff: aynı 0, tek kanal farkı, alfa yok sayılır, boyut farkı Infinity', () => {
    const a = fill(blank(), 10, 10, 20, 20, [100, 100, 100]);
    const b = fill(blank(), 10, 10, 20, 20, [100, 100, 100]);
    expect(maxDiff(a, b)).toBe(0);
    b.data[(15 * W + 15) * 4 + 1] = 103;
    expect(maxDiff(a, b)).toBe(3);
    b.data[(15 * W + 15) * 4 + 1] = 100;
    b.data[(15 * W + 15) * 4 + 3] = 7;
    expect(maxDiff(a, b)).toBe(0);
    expect(maxDiff(a, blank(10, 10))).toBe(Infinity);
  });

  it('pixelAt normalize konumdan okur', () => {
    const img = fill(blank(), 0, 0, W, H, [255, 0, 0]);
    expect(pixelAt(img, 0.5, 0.5)).toEqual([255, 0, 0]);
    expect(pixelAt(img, 1, 1)).toEqual([255, 0, 0]); // uç kırpılır
  });

  it('litInRegion: dolu kutu %100, yarısı dolu %50, eşik altı sayılmaz', () => {
    const img = fill(blank(), 48, 27, 144, 81);
    const box = { x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 };
    expect(litInRegion(img, box).fraction).toBe(1);
    expect(litInRegion(fill(blank(), 48, 27, 96, 81), box).fraction).toBeCloseTo(0.5, 2);
    expect(litInRegion(fill(blank(), 48, 27, 144, 81, [20, 20, 20]), box).fraction).toBe(0); // luma 20 < 32
    expect(litInRegion(blank(), { x0: 0, y0: 0, x1: 1, y1: 1 }).lit).toBe(0);
  });

  it('litCentroid + centroidShiftPx: 27 px (192 genişlikte) → 270 px sanal 1920', () => {
    const a = fill(blank(), 80, 40, 112, 68);
    const b = fill(blank(), 107, 40, 139, 68);
    expect(litCentroid(a).n).toBe(32 * 28);
    expect(litCentroid(a).cx).toBeCloseTo(96, 5);
    const r = centroidShiftPx(a, b);
    expect(r.dx).toBeCloseTo(270, 5);
    expect(r.dy).toBeCloseTo(0, 5);
    expect(litCentroid(blank()).n).toBe(0);
  });

  it('worldToVirtualPx: 0,5 dünya birimi 16:9 → 270 px', () => {
    expect(worldToVirtualPx(0.5)).toBeCloseTo(270, 6);
    expect(Math.abs(worldToVirtualPx(0.5) - e2e.ui.position.expectPx)).toBeLessThanOrEqual(e2e.ui.position.tolPx);
  });

  it('ribbonRegion: yatay şerit bbox + inside, döndürülmüş şerit', () => {
    const aspect = W / H;
    const flat = ribbonRegion({ x: 0, y: 0, length: 1, thickness: 0.2 }, aspect);
    expect(flat.x0).toBeCloseTo(0.5 - 1 / (4 * aspect), 6);
    expect(flat.y1 - flat.y0).toBeCloseTo(0.1, 6);
    expect(flat.inside(0.5, 0.5)).toBe(true);
    expect(flat.inside(0.5, 0.5 + 0.06)).toBe(false); // yarı kalınlık 0,1 dünya = 0,05 normalize
    // çizili şerit tam oranda lit
    const img = fill(blank(), 0, 0, 0, 0);
    const x0 = Math.round(flat.x0 * W), x1 = Math.round(flat.x1 * W), y0 = Math.round(flat.y0 * H), y1 = Math.round(flat.y1 * H);
    fill(img, x0, y0, x1, y1);
    expect(litInRegion(img, ribbonRegion({ x: 0, y: 0, length: 1, thickness: 0.2 }, aspect, 0.8)).fraction).toBe(1);
    // 90° döndürülmüş: bbox dikey uzar
    const rot = ribbonRegion({ x: 0, y: 0, length: 1, thickness: 0.2, rotation: 90 }, aspect);
    expect(rot.y1 - rot.y0).toBeCloseTo(0.5, 6);
    expect(rot.inside(0.5, 0.5 - 0.2)).toBe(true);
    expect(rot.inside(0.5 + 0.1, 0.5)).toBe(false);
  });

  it('cellsLit + litColumnRuns: üç ayrı glif', () => {
    const img = blank();
    fill(img, 20, 40, 30, 60);
    fill(img, 50, 40, 60, 60);
    fill(img, 52, 30, 56, 36); // akzent: sütun öbeğini bölmez, ayırmaz
    fill(img, 80, 40, 90, 60);
    const runs = litColumnRuns(img);
    expect(runs).toHaveLength(3);
    expect(runs[1]).toEqual({ x0: 50, x1: 59 });
    const cells = equalCells({ x0: 0.0, y0: 0.2, x1: 0.5, y1: 0.8 }, 3);
    expect(cellsLit(img, cells).filter((n) => n >= 1).length).toBeGreaterThanOrEqual(2);
    expect(cellsLit(blank(), cells)).toEqual([0, 0, 0]);
  });

  it('faceBodyRatio: yüz oyuğu 0, gövde yanık → oran 0; yüz yanıksa 1\'e yakın', () => {
    const el = { cx: 0, cy: 0, rx: 0.25, ry: 0.35 };
    const full = fill(blank(), 0, 0, W, H);
    const aspect = W / H;
    const cx = Math.round(W / 2), cy = Math.round(H / 2);
    const hole = structuredClone(full);
    const rx = Math.ceil((0.25 / (2 * aspect)) * W * 1.1), ry = Math.ceil((0.35 / 2) * H * 1.1);
    fill(hole, cx - rx, cy - ry, cx + rx, cy + ry, [0, 0, 0]);
    expect(faceBodyRatio(hole, el).ratio).toBe(0);
    expect(faceBodyRatio(full, el).ratio).toBeCloseTo(1, 5);
    expect(faceBodyRatio(blank(), el).ratio).toBeNaN(); // dışarıda ışık yok → pozitif kontrol başarısız
  });

  it('blackCheck, hexToRgb, parseRgb', () => {
    expect(blackCheck(blank())).toEqual({ max: 0, nonZero: 0 });
    expect(blackCheck(fill(blank(), 0, 0, 2, 2, [0, 0, 1]))).toEqual({ max: 1, nonZero: 4 });
    expect(hexToRgb('#ff0000')).toEqual([255, 0, 0]);
    expect(() => hexToRgb('red')).toThrow();
    expect(parseRgb('rgb(242, 224, 94)')).toEqual([242, 224, 94]);
    expect(parseRgb('rgba(17, 20, 26, 0.5)')).toEqual([17, 20, 26]);
    expect(parseRgb('x')).toBeNull();
    expect(parseRgb(e2e.ui.design.panelBg)).toEqual(hexToRgb('#11141a'));
    expect(parseRgb(e2e.ui.design.appBg)).toEqual(hexToRgb('#0b0d10'));
  });
});
