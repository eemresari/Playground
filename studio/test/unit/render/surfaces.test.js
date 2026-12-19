// surfaces.js / surfacePlan.js (F20a2 Y10; ADR-0046). Plan/aspect saf; kaynak kurma GPU'suz (fx.js ve fxLayers.js sahte, three nesneleri gerçek).
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';

const chains = []; // her sahte createFx örneği: { chain: kimlik[], disposed }
vi.mock('../../../src/core/render/fx.js', () => ({
  createFx: vi.fn(() => {
    const inst = { chain: [], disposed: false };
    chains.push(inst);
    return {
      setChain: (items) => { inst.chain = items.map((i) => i.id); },
      update() {}, dispose: () => { inst.disposed = true; },
      stats: () => ({ active: inst.chain.length, skipped: 0, builds: 0 }),
    };
  }),
}));
vi.mock('../../../src/core/render/fxLayers.js', () => ({
  createFxPingpong: vi.fn(() => ({ pair: () => null, dispose() {}, setSize() {}, count: 2 })),
}));

const { createFx } = await import('../../../src/core/render/fx.js');
const {
  planSurfaces, isResident, isDrawable, maskPolygon, polyBounds, patternApplies, surfaceAspect, UNIT_POLY,
} = await import('../../../src/core/render/surfacePlan.js');
const { createSurfaces } = await import('../../../src/core/render/surfaces.js');

const QUAD = [0.2, 0.2, 0.8, 0.25, 0.75, 0.8, 0.25, 0.75];
const surf = (id, extra = {}) => ({ id, enabled: true, corners: QUAD, mask: null, opacity: 1, aspect: 0, quality: 1, ...extra });
const ids = (l) => l.map((s) => s.id);

describe('planSurfaces (K4, maxSurfaces)', () => {
  it.each([
    ['yüzey yok', [], []],
    ['undefined liste', undefined, []],
    ['hepsi enabled:false', [surf('a', { enabled: false }), surf('b', { enabled: false })], []],
  ])('K4: %s → plan boş, kurulum yok', (_n, list, cur) => {
    const p = planSurfaces(cur, list);
    expect(p).toEqual({ resident: [], build: [], release: [], keep: [] });
  });

  it('K4: etkin yüzey yokken mevcut kaynaklar bırakılır', () => {
    const p = planSurfaces(['a'], [surf('a', { enabled: false })]);
    expect(p.release).toEqual(['a']);
    expect(p.build).toEqual([]);
  });

  it('build/keep/release ayrımı ve sıra korunur', () => {
    const p = planSurfaces(['a', 'gone'], [surf('b'), surf('a')]);
    expect(ids(p.resident)).toEqual(['b', 'a']);
    expect(p.build).toEqual(['b']);
    expect(p.keep).toEqual(['a']);
    expect(p.release).toEqual(['gone']);
  });

  it('maxSurfaces üstü yüzey resident değil (varsayılan 8 ve açık sınır)', () => {
    const many = Array.from({ length: 10 }, (_, i) => surf(`s${i}`));
    expect(planSurfaces([], many).resident).toHaveLength(config.surface.maxSurfaces);
    const p = planSurfaces(['s2'], many, 2);
    expect(ids(p.resident)).toEqual(['s0', 's1']);
    expect(p.release).toEqual(['s2']);
  });

  it('dejenere köşe resident ama drawable değil; enabled:false ikisi de değil', () => {
    const bad = surf('d', { corners: [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5] });
    expect(isResident(bad)).toBe(true);
    expect(isDrawable(bad)).toBe(false);
    expect(isDrawable(surf('ok'))).toBe(true);
    expect(isResident(surf('x', { enabled: false }))).toBe(false);
    expect(isDrawable(surf('x', { enabled: false }))).toBe(false);
    expect(isResident(null)).toBe(false);
  });
});

describe('maske çokgeni ve sınır kutusu', () => {
  const tri = [0.1, 0.1, 0.9, 0.1, 0.5, 0.9];
  it.each([
    ['null', null, UNIT_POLY],
    ['2 nokta', [0, 0, 1, 1], UNIT_POLY],
    ['tek uzunluk', [0, 0, 1, 0, 1], UNIT_POLY],
    ['NaN içerir', [0, 0, 1, 0, NaN, 1], UNIT_POLY],
    ['3 nokta', tri, [[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]]],
  ])('maskPolygon: %s', (_n, mask, want) => {
    expect(maskPolygon(mask)).toEqual(want);
  });

  it('maskPolygon en çok maxMaskPoints nokta alır', () => {
    const flat = Array.from({ length: 40 }, (_, i) => (i % 2 ? 0.5 : i / 80));
    expect(maskPolygon(flat)).toHaveLength(config.surface.maxMaskPoints);
  });

  it('polyBounds: marjlı kutu, düz 4 köşe sırası', () => {
    const b = polyBounds([[0.1, 0.2], [0.9, 0.3], [0.5, 0.8]], 0.03);
    const want = [0.07, 0.17, 0.93, 0.17, 0.93, 0.83, 0.07, 0.83];
    want.forEach((w, i) => expect(b[i]).toBeCloseTo(w, 9));
  });
});

describe('patternApplies', () => {
  it.each([
    ['all', 'a', true], ['a', 'a', true], ['b', 'a', false], [null, 'a', false], [undefined, 'a', false],
  ])('ayar %s, yüzey %s → %s', (setting, id, want) => {
    expect(patternApplies(setting, id)).toBe(want);
  });
});

describe('K13 surfaceAspect', () => {
  it.each([
    ['aspect 1', surf('a', { aspect: 1 }), 1920, 1080, 1],
    ['aspect 2.5', surf('a', { aspect: 2.5 }), 1920, 1080, 2.5],
    ['aspect 0 → çıktı en-boyu', surf('a', { aspect: 0 }), 1920, 1080, 16 / 9],
    ['yüzey yok', null, 1000, 500, 2],
  ])('%s', (_n, s, w, h, want) => {
    expect(surfaceAspect(s, w, h)).toBeCloseTo(want, 9);
  });
});

describe('createSurfaces (K4 sıfır kurulum, K13 hedef boyutu/dispose, release-before-add)', () => {
  const mk = (w = 1920, h = 1080) => {
    const program = { target: {}, width: w, height: h };
    return { program, s: createSurfaces({ config, program }) };
  };

  it.each([
    ['boş liste', []],
    ['hepsi enabled:false', [surf('a', { enabled: false })]],
  ])('K4: %s → hedef/ağ kurulmaz', (_n, list) => {
    const { s } = mk();
    s.sync(list);
    expect(s.stats()).toMatchObject({ active: 0, targets: 0, builds: 0 });
    expect(s.sceneOf('a')).toBeNull();
    expect(s.length).toBe(0);
  });

  it('K13: aspectOf yüzey en-boyu; 0 → program en-boyu; bilinmeyen null', () => {
    const { s } = mk();
    s.sync([surf('sq', { aspect: 1 }), surf('wide')]);
    expect(s.aspectOf('sq')).toBe(1);
    expect(s.aspectOf('wide')).toBeCloseTo(16 / 9, 9);
    expect(s.aspectOf('yok')).toBeNull();
  });

  it('F20b2: previewTexture etkin yüzeyin içerik dokusu; bilinmeyen/dejenere yüzeyde null', () => {
    const { s } = mk();
    s.sync([surf('a', { aspect: 1 }), surf('bad', { corners: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1, 0.1] })]);
    expect(s.previewTexture('a')).toBeTruthy();
    expect(s.previewTexture('bad')).toBeNull();
    expect(s.previewTexture('yok')).toBeNull();
  });

  it('K13: program yeniden boyutlanınca içerik hedefi contentSize ile', () => {
    const { s, program } = mk(1920, 1080);
    s.sync([surf('a', { aspect: 1, quality: 0.5 })]);
    expect(s.stats().targets).toBe(1);
    program.width = 1280; program.height = 720;
    s.resize();
    s.sync([surf('a', { aspect: 1, quality: 0.5 })]);
    expect(s.stats().builds).toBe(1); // yeniden kurulmadı, yalnız boyut
    expect(s.stats().active).toBe(1);
  });

  it('K13: dispose tüm kaynakları bırakır, sonraki sync etkisiz', () => {
    const { s } = mk();
    s.sync([surf('a'), surf('b')]);
    expect(s.stats().active).toBe(2);
    s.dispose();
    expect(s.stats()).toMatchObject({ active: 0, targets: 0 });
    expect(s.sceneOf('a')).toBeNull();
    s.sync([surf('a')]);
    expect(s.stats().active).toBe(0);
  });

  it('yüzey enabled:false olunca kaynağı bırakılır, sahne null', () => {
    const { s } = mk();
    s.sync([surf('a')]);
    expect(s.sceneOf('a')).not.toBeNull();
    s.sync([surf('a', { enabled: false })]);
    expect(s.sceneOf('a')).toBeNull();
    expect(s.stats().targets).toBe(0);
  });

  it('release-before-add: fx A→B taşınınca B eklemeden önce A zincirinden düşer', () => {
    chains.length = 0;
    createFx.mockClear();
    const log = []; // her setChain çağrısı: [örnek, zincir]
    createFx.mockImplementation(() => {
      const idx = chains.length;
      const inst = { chain: [] };
      chains.push(inst);
      return {
        setChain: (items) => { inst.chain = items.map((i) => i.id); log.push([idx, [...inst.chain], chains.map((c) => [...c.chain])]); },
        update() {}, dispose: () => { inst.chain = []; }, stats: () => ({ active: inst.chain.length, skipped: 0, builds: 0 }),
      };
    });
    const { s } = mk();
    const list = [surf('A'), surf('B')];
    s.sync(list, { A: [{ id: 'fx1' }], B: [] });
    log.length = 0;
    s.sync(list, { A: [], B: [{ id: 'fx1' }] });
    // fx1 hiçbir anda iki zincirde birden bulunmamalı
    for (const [, , snapshot] of log) {
      expect(snapshot.filter((c) => c.includes('fx1')).length).toBeLessThanOrEqual(1);
    }
    expect(chains.some((c) => c.chain.includes('fx1'))).toBe(true);
  });
});
