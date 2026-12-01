import { describe, it, expect, vi } from 'vitest';
import { Sequencer } from '../../src/effects/gommage/sequencer.js';
import { gommageConfig } from '../../src/effects/gommage/config.js';

const EDGE = gommageConfig.fx.edgeWidth;
const make = (over = {}, hooks) => {
  const tl = { ...structuredClone(gommageConfig.tl), ...(over.tl ?? {}) };
  const cont = { ...structuredClone(gommageConfig.cont), ...(over.cont ?? {}) };
  return { seq: new Sequencer(tl, cont, hooks), tl, cont };
};

describe('sequencer', () => {
  it('U-SEQ-1 başlangıçta sürekli mod değerleri cont\'tan', () => {
    const { seq, cont } = make();
    expect(cont.enabled).toBe(true);
    const v = seq.update(0.016, EDGE);
    expect(v.grade).toBe(cont.grade);
    expect(v.pitting).toBe(cont.pitting);
    expect(v.progress).toBe(cont.erosion);
    expect(v.dissolve).toBe(0);
    expect(v.continuous).toBe(true);
    expect(seq.state).toBe('SÜREKLİ');
    expect(seq.running).toBe(false);
    expect(seq.t).toBe(0); // çalışmıyorken zaman ilerlemez
  });

  it('U-SEQ-1b sürekli mod kapalı: IDLE, taban 0, progress -1', () => {
    const { seq } = make({ cont: { enabled: false } });
    const v = seq.update(0.016, EDGE);
    expect(seq.state).toBe('IDLE');
    expect(v).toMatchObject({ grade: 0, pitting: 0, dissolve: 0, progress: -1, continuous: false });
  });

  it('U-SEQ-2 trigger: t, dt·timeScale ile artar', () => {
    const { seq } = make({ tl: { timeScale: 2.5 } });
    seq.trigger();
    expect(seq.running).toBe(true);
    seq.update(0.5, EDGE);
    expect(seq.t).toBeCloseTo(0.5 * 2.5, 12);
    seq.update(0.25, EDGE);
    expect(seq.t).toBeCloseTo(0.75 * 2.5, 12);
  });

  it('U-SEQ-2b durum sırası GRADE → PITTING → DISSOLVE → CLOUD → GONE', () => {
    const { seq, tl } = make({ tl: { timeScale: 1, autoResetAfter: 0 } });
    seq.trigger();
    const seen = [];
    const dt = 0.05;
    for (let i = 0; i < Math.ceil((tl.goneStart + 1) / dt); i++) {
      seq.update(dt, EDGE);
      if (seen[seen.length - 1] !== seq.state) seen.push(seq.state);
    }
    expect(seen).toEqual(['GRADE', 'PITTING', 'DISSOLVE', 'CLOUD', 'GONE']);
    // Eşikler tl'den: sıra çizelgeyle tutarlı
    expect(tl.pitStart).toBeLessThan(tl.dissolveStart);
    expect(tl.dissolveStart).toBeLessThan(tl.cloudStart);
    expect(tl.cloudStart).toBeLessThan(tl.goneStart);
  });

  it('U-SEQ-2c dizi sonunda dissolve = 1, progress gövdenin dışına taşar, grade/pitting 1', () => {
    const { seq, tl } = make();
    seq.trigger();
    const v = seq.update(tl.dissolveEnd + 1, EDGE);
    expect(v.dissolve).toBeCloseTo(1, 12);
    expect(v.progress).toBeCloseTo(-EDGE + 1 * (1 + 2 * EDGE), 12);
    expect(v.grade).toBe(1);
    expect(v.pitting).toBe(1);
    expect(v.continuous).toBe(false);
  });

  it('U-SEQ-3 dizi değerleri sürekli tabanın altına inmez', () => {
    const { seq, cont, tl } = make();
    seq.trigger();
    const dt = 0.1;
    for (let t = 0; t < tl.goneStart + 2; t += dt) {
      const v = seq.update(dt, EDGE);
      expect(v.grade).toBeGreaterThanOrEqual(cont.grade);
      expect(v.pitting).toBeGreaterThanOrEqual(cont.pitting);
      expect(v.progress).toBeGreaterThanOrEqual(cont.erosion);
      expect(v.dissolve).toBeGreaterThanOrEqual(0);
    }
  });

  it('U-SEQ-3b dizinin ilk karesinde sıçrama yok: değerler sürekli tabanla başlar', () => {
    const { seq, cont } = make();
    seq.trigger();
    const v = seq.update(0, EDGE); // t = 0
    expect(v.grade).toBe(cont.grade);
    expect(v.pitting).toBe(cont.pitting);
    expect(v.progress).toBe(cont.erosion);
    expect(v.continuous).toBe(true); // dizi cephesi henüz sürekli ufalanmayı geçmedi
  });

  it('U-SEQ-4 reset: sürekli moda döner, kancalar çağrılır', () => {
    const onTrigger = vi.fn(), onReset = vi.fn();
    const { seq, cont, tl } = make({}, { onTrigger, onReset });
    seq.trigger();
    seq.trigger(); // çalışırken ikinci tetik yok sayılır
    expect(onTrigger).toHaveBeenCalledTimes(1);
    seq.update(tl.dissolveEnd, EDGE);
    seq.reset();
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(seq.running).toBe(false);
    expect(seq.t).toBe(0);
    const v = seq.update(0.016, EDGE);
    expect(seq.state).toBe('SÜREKLİ');
    expect(v).toMatchObject({ grade: cont.grade, pitting: cont.pitting, progress: cont.erosion, dissolve: 0, continuous: true });
  });

  it('U-SEQ-4b autoResetAfter > 0: GONE + süre sonunda kendiliğinden reset', () => {
    const onReset = vi.fn();
    const { seq, tl } = make({ tl: { autoResetAfter: 2 } }, { onReset });
    seq.trigger();
    seq.update(tl.goneStart + 1, EDGE);
    expect(seq.running).toBe(true);
    expect(onReset).not.toHaveBeenCalled();
    seq.update(1.5, EDGE); // t = goneStart + 2.5 ≥ goneStart + autoResetAfter
    expect(onReset).toHaveBeenCalledTimes(1);
    expect(seq.running).toBe(false);
  });

  it('U-SEQ-5 saf fonksiyon: aynı t → aynı değerler (adım boyutundan bağımsız)', () => {
    const a = make().seq, b = make().seq;
    a.trigger();
    b.trigger();
    // 0.25 ve 2 ikilik tabanda tam: t = 5.0 iki yoldan
    for (let i = 0; i < 20; i++) a.update(0.25, EDGE);
    b.update(2, EDGE);
    b.update(3, EDGE);
    expect(a.t).toBe(5);
    expect(b.t).toBe(5);
    for (const k of ['grade', 'pitting', 'progress', 'dissolve', 'continuous']) {
      expect(a.values[k], k).toBe(b.values[k]);
    }
    expect(a.state).toBe(b.state);
    // Geri sarılabilir: t'yi elle geri al, aynı değer
    const snap = { ...a.values };
    a.t = 5;
    a.update(0, EDGE);
    expect(a.values).toEqual(snap);
  });
});
