// bodyImage.test.js: görsel → maske (alfa/parlaklık, küçültme, uzaklık) ve imageHomography (K156-K159, K175). Saf: sahte piksel dizisi.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { config } from '../../../src/config.js';
import { buildImageField, imageHomography, imageToValues, fitSize, rasterizeImage } from '../../../src/core/render/bodyImage.js';
import { maskToWorldPoint, applyHomography } from '../../../src/core/render/body.js';

const S = config.bodySource;
const THR = (config.mask.lo + config.mask.hi) / 2;

/** RGBA dizisi: f(x, y) → [r,g,b,a]. */
function img(w, h, f) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) data.set(f(x, y), i);
  return { data, width: w, height: h };
}
const mul = (A, B) => {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c];
  return C;
};

describe('config.bodySource', () => {
  it('beklenen değerler', () => {
    expect(S.maxSide).toBe(512);
    expect(S.alphaMinFraction).toBe(0.005);
    expect(S.alphaOpaque).toBe(250);
    expect(S.luma).toEqual([0.2126, 0.7152, 0.0722]);
  });
});

describe('fitSize / rasterizeImage', () => {
  it('en uzun kenar maxSide, en-boy ±1 px', () => {
    for (const [w, h] of [[4096, 4096], [4096, 2160], [1000, 3001], [1920, 1080]]) {
      const r = fitSize(w, h, 512);
      expect(Math.max(r.width, r.height)).toBe(512);
      expect(Math.abs(r.width / r.height - w / h)).toBeLessThan(1 / Math.min(r.width, r.height) + 1e-9);
    }
  });
  it('küçük görsel büyütülmez; kenarlar ≥ 1', () => {
    expect(fitSize(100, 50, 512)).toEqual({ width: 100, height: 50 });
    expect(fitSize(10000, 1, 512)).toEqual({ width: 512, height: 1 });
  });
  it('sahte tuvalle küçültülmüş boyutta çizer ve okur', () => {
    let drawn = null;
    const createCanvas = (w, h) => ({
      getContext: () => ({
        clearRect() {},
        drawImage: (_i, x, y, dw, dh) => { drawn = [x, y, dw, dh]; },
        getImageData: () => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) }),
      }),
    });
    const r = rasterizeImage({ width: 4096, height: 2048 }, S, { createCanvas });
    expect([r.width, r.height]).toEqual([512, 256]);
    expect(drawn).toEqual([0, 0, 512, 256]);
    expect(r.data.length).toBe(512 * 256 * 4);
    expect([r.srcWidth, r.srcHeight]).toEqual([4096, 2048]);
  });
});

describe('imageToValues: kanal seçimi', () => {
  it('alfalı 8×8: alfa birebir', () => {
    const rgba = img(8, 8, (x, y) => [200, 10, 30, (x + y * 8) * 4]);
    const { values, channel } = imageToValues(rgba, S);
    expect(channel).toBe('alpha');
    for (let i = 0; i < 64; i++) expect(values[i]).toBeCloseTo((i * 4) / 255, 6);
  });
  it('tümü opak: Rec.709 parlaklık', () => {
    const px = [[255, 0, 0], [0, 255, 0], [0, 0, 255], [255, 255, 255], [10, 20, 30], [0, 0, 0]];
    const rgba = img(6, 1, (x) => [...px[x], 255]);
    const { values, channel } = imageToValues(rgba, S);
    expect(channel).toBe('luma');
    px.forEach(([r, g, b], i) => {
      const want = (r * S.luma[0] + g * S.luma[1] + b * S.luma[2]) / 255;
      expect(Math.abs(values[i] - want)).toBeLessThan(1e-6);
    });
  });
  it('parlaklık alfa ile çarpılır (alfa eşiğin altında kalan az sayıda piksel)', () => {
    // 1000 piksel, 4 yarı saydam (0,004 < 0,005) → luma; yarı saydam piksel alfa × parlaklık
    const rgba = img(1000, 1, (x) => (x < 4 ? [255, 255, 255, 100] : [255, 255, 255, 255]));
    const { values, channel } = imageToValues(rgba, S);
    expect(channel).toBe('luma');
    expect(values[0]).toBeCloseTo(100 / 255, 6);
    expect(values[10]).toBeCloseTo(1, 6);
  });
  it('alphaMinFraction sınırı iki yönde', () => {
    const mk = (nTrans) => img(1000, 1, (x) => [255, 255, 255, x < nTrans ? 0 : 255]);
    expect(imageToValues(mk(4), S).channel).toBe('luma'); // 0,004
    expect(imageToValues(mk(5), S).channel).toBe('alpha'); // 0,005 (≥)
    expect(imageToValues(mk(6), S).channel).toBe('alpha');
  });
  it('alphaOpaque sınırı: 250 opak, 249 saydam', () => {
    expect(imageToValues(img(10, 10, () => [9, 9, 9, 250]), S).channel).toBe('luma');
    expect(imageToValues(img(10, 10, () => [9, 9, 9, 249]), S).channel).toBe('alpha');
  });
  it('eşikler config üzerinden (parametre)', () => {
    const rgba = img(10, 10, () => [9, 9, 9, 200]);
    expect(imageToValues(rgba, { ...S, alphaOpaque: 150 }).channel).toBe('luma');
    expect(imageToValues(rgba, S).channel).toBe('alpha');
  });
});

describe('buildImageField', () => {
  const disc = (w, h, a = 255) => img(w, h, (x, y) => {
    const d = Math.hypot((x + 0.5 - w / 2) / (w / 2), (y + 0.5 - h / 2) / (h / 2));
    return [255, 255, 255, d < 0.6 ? a : 0];
  });
  it('maske uzayı: cpu[0] sol-üst, aspect = w/h', () => {
    const rgba = img(8, 4, (x, y) => [0, 0, 0, x === 0 && y === 0 ? 255 : 0]);
    const r = buildImageField(rgba, config, { thr: THR });
    expect(r.channel).toBe('alpha');
    expect(r.mask.width).toBe(8);
    expect(r.mask.height).toBe(4);
    expect(r.mask.cpu[0]).toBe(1);
    expect(r.mask.cpu[1]).toBe(0);
    expect(r.mask.cpu[8]).toBe(0);
    expect(r.aspect).toBe(2);
  });
  it('disk: hasMask, merkezde dist ≥ 0,9, kenarda ≤ 0,1', () => {
    const r = buildImageField(disc(128, 128), config, { thr: THR });
    expect(r.mask.hasMask).toBe(true);
    expect(r.mask.bbox.empty).toBe(false);
    expect(r.dist.sample(0.5, 0.5)).toBeGreaterThanOrEqual(0.9);
    expect(r.dist.sample(0.5, 0.5 - 0.6 * 0.5)).toBeLessThanOrEqual(0.1);
    expect(r.dist.sample(0.02, 0.02)).toBe(0);
  });
  it('yarı saydam disk (alfa 200 < 250) de çalışır', () => {
    const r = buildImageField(disc(64, 64, 200), config, { thr: THR });
    expect(r.channel).toBe('alpha');
    expect(r.dist.sample(0.5, 0.5)).toBeGreaterThanOrEqual(0.9);
  });
  it('tümü saydam: çökmez, boş kutu', () => {
    const r = buildImageField(img(32, 32, () => [0, 0, 0, 0]), config, { thr: THR });
    expect(r.mask.bbox.empty).toBe(true);
    expect(Array.from(r.dist.outBytes).every((b) => b === 0)).toBe(true);
    expect(r.dist.sample(0.5, 0.5)).toBe(0);
  });
  it('alfasız fotoğraf: parlaklık maskesi (parlak bölge gövde)', () => {
    const rgba = img(32, 32, (x) => (x < 16 ? [255, 255, 255, 255] : [0, 0, 0, 255]));
    const r = buildImageField(rgba, config, { thr: THR });
    expect(r.channel).toBe('luma');
    expect(r.mask.cpu[0]).toBeCloseTo(1, 6);
    expect(r.mask.cpu[31]).toBe(0);
  });
  it('yumuşatma yok: maske değerleri girdiyle aynı (ilk güncelleme)', () => {
    const rgba = img(4, 4, (x, y) => [0, 0, 0, (x + y * 4) * 16]);
    const r = buildImageField(rgba, config, { thr: THR });
    for (let i = 0; i < 16; i++) expect(r.mask.cpu[i]).toBeCloseTo((i * 16) / 255, 6);
  });
  it('süre (bilgi): 512 kenarlı alan, 4K sahte giriş (küçültme tuvalde olduğundan burada 512 piksel)', () => {
    const src = disc(512, 512);
    buildImageField(src, config, { thr: THR }); // ısınma
    const t = [];
    for (let i = 0; i < 7; i++) {
      const t0 = performance.now();
      buildImageField(src, config, { thr: THR });
      t.push(performance.now() - t0);
    }
    t.sort((a, b) => a - b);
    const med = t[3];
    console.info(`[bodyImage] buildImageField 512x512 ortanca ${med.toFixed(2)} ms`);
    expect(med).toBeLessThan(8 * 5); // bilgi amaçlı; CI gürültüsüne geniş sınır (hedef ≤ 8 ms, K158 e2e/ölçüm)

    // 4K giriş: tuvalde küçültme (sahte) + toplam
    const big = { width: 4096, height: 4096 };
    const t0 = performance.now();
    const createCanvas = (w, h) => ({
      getContext: () => ({ clearRect() {}, drawImage() {}, getImageData: () => ({ data: src.data.subarray(0, w * h * 4) }) }),
    });
    const px = rasterizeImage(big, S, { createCanvas });
    buildImageField(px, config, { thr: THR });
    console.info(`[bodyImage] 4K sahte giriş toplam ${(performance.now() - t0).toFixed(2)} ms`);
  });
});

describe('imageHomography', () => {
  const OUT = 16 / 9;
  const cases = [
    { x: 0, y: 0, height: 1, rotation: 0, aspect: 1 },
    { x: 0.3, y: -0.4, height: 0.8, rotation: 30, aspect: 1.5 },
    { x: -0.7, y: 0.2, height: 1.3, rotation: 90, aspect: 0.6 },
    { x: 0.1, y: 0.9, height: 0.05, rotation: -135, aspect: 2 },
  ];
  it('H·Hinv = I ve afin (son satır 0 0 1)', () => {
    for (const p of cases) {
      const { H, Hinv } = imageHomography(p, OUT);
      const I = mul(H, Hinv);
      [1, 0, 0, 0, 1, 0, 0, 0, 1].forEach((v, i) => expect(Math.abs(I[i] - v)).toBeLessThan(1e-9));
      expect(H.slice(6)).toEqual([0, 0, 1]);
      expect(Hinv.slice(6)).toEqual([0, 0, 1]);
    }
  });
  it('görsel merkezi (0,5; 0,5) ↔ dünya (x, y), maskToWorldPoint ile uyumlu', () => {
    for (const p of cases) {
      const { H, Hinv } = imageHomography(p, OUT);
      const out = { x: 0, y: 0 };
      expect(maskToWorldPoint(Hinv, OUT, 0.5, 0.5, out)).toBe(true);
      expect(Math.abs(out.x - p.x)).toBeLessThan(1e-9);
      expect(Math.abs(out.y - p.y)).toBeLessThan(1e-9);
      // proj uv (dünya (x,y) için) → maske (0,5; 0,5)
      const pu = (p.x / OUT + 1) / 2;
      const pv = (1 - p.y) / 2;
      const m = applyHomography(H, pu, pv);
      expect(Math.abs(m.x - 0.5)).toBeLessThan(1e-9);
      expect(Math.abs(m.y - 0.5)).toBeLessThan(1e-9);
    }
  });
  it('dönüşsüz: ölçek = height, genişlik = height × aspect; köşeler (v aşağı)', () => {
    const p = { x: 0.2, y: -0.1, height: 0.6, rotation: 0, aspect: 1.5 };
    const { Hinv } = imageHomography(p, OUT);
    const o = { x: 0, y: 0 };
    const w = p.height * p.aspect;
    maskToWorldPoint(Hinv, OUT, 0, 0, o); // sol-üst
    expect(o.x).toBeCloseTo(p.x - w / 2, 9);
    expect(o.y).toBeCloseTo(p.y + p.height / 2, 9);
    maskToWorldPoint(Hinv, OUT, 1, 1, o); // sağ-alt
    expect(o.x).toBeCloseTo(p.x + w / 2, 9);
    expect(o.y).toBeCloseTo(p.y - p.height / 2, 9);
  });
  it('90° (saat yönü tersi): sol-üst köşe sol-alta döner; 30° köşe eşlemesi', () => {
    const p90 = { x: 0, y: 0, height: 1, rotation: 90, aspect: 2 };
    const o = { x: 0, y: 0 };
    maskToWorldPoint(imageHomography(p90, OUT).Hinv, OUT, 0, 0, o); // yerel (-1, 0,5) → R90 → (-0,5, -1)
    expect(o.x).toBeCloseTo(-0.5, 9);
    expect(o.y).toBeCloseTo(-1, 9);
    const p30 = { x: 0.3, y: 0.1, height: 1, rotation: 30, aspect: 1 };
    maskToWorldPoint(imageHomography(p30, OUT).Hinv, OUT, 1, 0, o); // yerel (0,5; 0,5)
    const a = Math.PI / 6;
    expect(o.x).toBeCloseTo(0.3 + 0.5 * Math.cos(a) - 0.5 * Math.sin(a), 9);
    expect(o.y).toBeCloseTo(0.1 + 0.5 * Math.sin(a) + 0.5 * Math.cos(a), 9);
  });
  it('tersin ters yönü: dünya noktası → maske → dünya gidiş-dönüş', () => {
    const { H, Hinv } = imageHomography(cases[1], OUT);
    const pu = 0.37, pv = 0.62;
    const m = applyHomography(H, pu, pv);
    const back = applyHomography(Hinv, m.x, m.y);
    expect(back.x).toBeCloseTo(pu, 9);
    expect(back.y).toBeCloseTo(pv, 9);
  });
  it('geçersiz giriş → birim matris', () => {
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    expect(imageHomography({ x: 0, y: 0, height: 0, rotation: 0, aspect: 1 }, OUT).H).toEqual(I);
    expect(imageHomography({ x: NaN, y: 0, height: 1, rotation: 0, aspect: 1 }, OUT).Hinv).toEqual(I);
  });
});

describe('yapı (K175)', () => {
  it('bodyImage.js three/DOM/core/render içe aktarmaz', () => {
    const src = readFileSync(new URL('../../../src/core/render/bodyImage.js', import.meta.url), 'utf8');
    const imports = [...src.matchAll(/^import .* from '(.+)';/gm)].map((m) => m[1]);
    expect(imports.some((i) => /three/.test(i))).toBe(false);
    expect(imports.some((i) => /^\.\/|render\//.test(i))).toBe(false);
  });
});
