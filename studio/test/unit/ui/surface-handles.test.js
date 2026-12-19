// surface-handles.test.js: F20b2 Y18/Y20 (ADR-0046, K17 K18). Yüzeyler görünümü saf mantığı: köşe sürükleme/ok, maske noktası, isabet.
import { describe, it, expect } from 'vitest';
import { config } from '../../../src/config.js';
import { defaultCorners } from '../../../src/core/graph/surfaces.js';
import {
  dragCorner, nudgeCorner, startMask, insertMaskPoint, removeMaskPoint, moveMaskPoint, hitHandle, nearestEdge, maskToOutput, outputToMask, uvToScreen, screenToUv,
  cornerOutputPx, uvToOutputPx, loupeViewBox, loupePlace, loupeSource, thumbPoints,
} from '../../../src/ui/surface-handles.js';

const S = config.surface;
const sq = () => [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8]; // 0.6 × 0.6 maske karesi

describe('köşe tutamacı (K17)', () => {
  it('40 px sürükleme: corners farkı 40 / çerçeve genişliği; diğer köşeler aynı, girdi değişmez', () => {
    const c = defaultCorners(0);
    const frame = { x: 24, y: 24, w: 800, h: 450 };
    const next = dragCorner(c, 2, 40 / frame.w, 0);
    expect(next[4] - c[4]).toBeCloseTo(40 / 800, 12);
    expect(next[5]).toBe(c[5]);
    expect([...next.slice(0, 4), ...next.slice(6)]).toEqual([...c.slice(0, 4), ...c.slice(6)]);
    expect(c).toEqual(defaultCorners(0));
  });

  it('ok = 1 çıktı px, Shift = 10 px; yön işaretleri (sol/yukarı eksi)', () => {
    const c = defaultCorners(0);
    expect(nudgeCorner(c, 0, 'right', false, 1920, 1080)[0] - c[0]).toBeCloseTo(1 / 1920, 12);
    expect(nudgeCorner(c, 0, 'right', true, 1920, 1080)[0] - c[0]).toBeCloseTo(10 / 1920, 12);
    expect(nudgeCorner(c, 1, 'up', false, 1920, 1080)[3] - c[3]).toBeCloseTo(-1 / 1080, 12);
    expect(nudgeCorner(c, 3, 'left', true, 1920, 1080)[6] - c[6]).toBeCloseTo(-10 / 1920, 12);
    expect(nudgeCorner(c, 0, 'diag', false, 1920, 1080)).toBeNull();
    expect(nudgeCorner(c, 0, 'left', false, 0, 1080)).toBeNull();
  });

  it('içbükey, alan altı ve aralık dışı sürükleme null (nokta son geçerli yerinde kalır)', () => {
    const c = defaultCorners(0); // 0.25..0.75
    expect(dragCorner(c, 0, 0.4, 0.4)).toBeNull(); // sol-üst köşe karşı köşeyi aşar: dışbükey değil / alan eşiği
    expect(dragCorner(c, 2, -0.5, 0)).toBeNull(); // sağ-alt köşe sol-alt köşenin üstüne biner: dejenere dörtgen
    expect(dragCorner(c, 1, 0.9, 0)).toBeNull(); // x > cornerMax
    expect(dragCorner(c, 1, 0.1, 0)).not.toBeNull();
    expect(dragCorner(c, 9, 0.1, 0)).toBeNull();
  });
});

describe('maske noktaları (K18)', () => {
  it('maske yokken başlangıç: birim kare, 4 nokta', () => {
    expect(startMask()).toEqual([0, 0, 1, 0, 1, 1, 0, 1]);
  });

  it('kenara ekle: nokta sırası edgeIndex+1; en çok maxMaskPoints, sonra null', () => {
    let m = sq();
    const added = insertMaskPoint(m, 0, { x: 0.5, y: 0.2 }, S);
    expect(added).toEqual([0.2, 0.2, 0.5, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8]);
    expect(insertMaskPoint(m, 3, [0.2, 0.5], S).length).toBe(10); // son kenar (3 → 0)
    let n = 4;
    while (n < S.maxMaskPoints) {
      m = insertMaskPoint(m, 0, { x: (m[0] + m[2]) / 2, y: 0.2 }, S); // ilk kenarın ortası
      expect(m).not.toBeNull();
      n++;
    }
    expect(m.length / 2).toBe(S.maxMaskPoints);
    expect(insertMaskPoint(m, 0, { x: 0.21, y: 0.2 }, S)).toBeNull();
  });

  it('sil: en az minMaskPoints kalır, 3 noktada null', () => {
    const four = sq();
    const three = removeMaskPoint(four, 1, S);
    expect(three).toEqual([0.2, 0.2, 0.8, 0.8, 0.2, 0.8]);
    expect(removeMaskPoint(three, 0, S)).toBeNull();
    expect(removeMaskPoint(four, 7, S)).toBeNull();
  });

  it('taşı: kendini kesen sonuç null, geçerli taşıma yeni dizi; aralık dışı değer kıskaçlanır', () => {
    const m = sq();
    expect(moveMaskPoint(m, 0, 0.9, 0.5, S)).toBeNull(); // bayrak (bowtie): kenarlar kesişir
    expect(moveMaskPoint(m, 0, 0.1, 0.1, S)).toEqual([0.1, 0.1, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8]);
    expect(moveMaskPoint(m, 0, -5, -5, S).slice(0, 2)).toEqual([S.maskMin, S.maskMin]);
    expect(m).toEqual(sq());
  });
});

describe('isabet ve dönüşümler', () => {
  it('hitHandle en yakın tutamacı yarıçap içinde bulur; nearestEdge kenara izdüşüm verir', () => {
    const pts = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }];
    expect(hitHandle(pts, 97, 4, 9)).toBe(1);
    expect(hitHandle(pts, 50, 50, 9)).toBe(-1);
    const e = nearestEdge(pts, 40, 5, 8);
    expect(e).toMatchObject({ index: 0, x: 40, y: 0 });
    expect(nearestEdge(pts, 40, 20, 8)).toBeNull();
    expect(nearestEdge(pts, 45, 50, 8).index).toBe(2); // kapanış kenarı (son → ilk)
  });

  it('maskToOutput ↔ outputToMask gidiş-dönüş ve uvToScreen ↔ screenToUv', () => {
    const corners = [0.1, 0.2, 0.9, 0.15, 0.85, 0.8, 0.15, 0.9];
    const out = maskToOutput(corners, [0.5, 0.5, 0, 0]);
    expect(out[1].x).toBeCloseTo(0.1, 9);
    expect(out[1].y).toBeCloseTo(0.2, 9);
    const back = outputToMask(corners, out[0].x, out[0].y);
    expect(back.x).toBeCloseTo(0.5, 9);
    expect(back.y).toBeCloseTo(0.5, 9);
    expect(maskToOutput([0, 0, 0, 0, 0, 0, 0, 0], [0, 0])).toBeNull();
    const frame = { x: 24, y: 10, w: 800, h: 450 };
    const px = uvToScreen(frame, 0.5, 1);
    expect(px).toEqual({ x: 424, y: 460 });
    expect(screenToUv(frame, px.x, px.y)).toEqual({ x: 0.5, y: 1 });
  });
});

describe('büyüteç / küçük resim yardımcıları (Y18b)', () => {
  it('cornerOutputPx: köşe uv → çıktı pikseli, geçersiz girdi null', () => {
    const c = [0.1, 0.2, 0.9, 0.2, 0.9, 0.8, 0.1, 0.8];
    expect(cornerOutputPx(c, 2, 1920, 1080)).toEqual({ x: 1728, y: 864 });
    expect(cornerOutputPx(c, 4, 1920, 1080)).toBeNull();
    expect(cornerOutputPx([1, 2], 0, 1920, 1080)).toBeNull();
    expect(uvToOutputPx(0.5, 0.25, 1920, 1080)).toEqual({ x: 960, y: 270 });
  });

  it('loupeViewBox: nokta merkezli, boyut = kutu / büyütme', () => {
    expect(loupeViewBox({ x: 100, y: 50 }, 148, 4)).toEqual({ x: 81.5, y: 31.5, w: 37, h: 37 });
  });

  it('loupePlace: altta, sığmazsa üstte, yatayda kıskaçlı', () => {
    const b = { w: 800, h: 500 };
    expect(loupePlace({ x: 400, y: 100 }, 148, b, 24)).toEqual({ left: 326, top: 124 });
    expect(loupePlace({ x: 400, y: 450 }, 148, b, 24)).toEqual({ left: 326, top: 278 });
    expect(loupePlace({ x: 5, y: 100 }, 148, b, 24).left).toBe(0);
    expect(loupePlace({ x: 795, y: 100 }, 148, b, 24).left).toBe(652);
  });

  it('loupeSource: sahne kutusundan kaynak canvas pikseline eşler; boş kutuda null', () => {
    const r = loupeSource({ x: 132, y: 132 }, 148, 4, { x: 32, y: 32, w: 400, h: 200 }, { w: 800, h: 400 });
    expect(r.sw).toBeCloseTo(74, 9);
    expect(r.sx).toBeCloseTo((132 - 18.5 - 32) * 2, 9);
    expect(r.sh).toBeCloseTo(74, 9);
    expect(loupeSource({ x: 0, y: 0 }, 148, 4, { x: 0, y: 0, w: 0, h: 10 }, { w: 1, h: 1 })).toBeNull();
  });

  it('thumbPoints: uv → kutu pikseli dizgisi', () => {
    expect(thumbPoints([{ x: 0, y: 0 }, { x: 1, y: 0.5 }], 128, 72)).toBe('0,0 128,36');
  });
});
