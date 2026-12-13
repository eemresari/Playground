// fx-chain.test.js: çıktı efekti zinciri (F10a1 T90; ADR-0030; K183-K185, K187, K188 sınıf formülleri, K192, K193 statik).
// Sahte fx + sahte renderer: düğüm grafiği kurulur, çizilmez (piksel doğrulaması e2e'de, T95).
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three/webgpu';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFx, fxProtectRef, fxMixValue, fxEligible, fxTargetType } from '../../../src/core/render/fx.js';
import { config } from '../../../src/config.js';
import { studioRoot } from '../support/scan.js';

function fakeFx(name = 'f') {
  const inst = {
    name,
    inputs: [],
    envs: [],
    build: vi.fn((input, env) => {
      inst.inputs.push(input);
      inst.envs.push(env);
      return input.mul(2);
    }),
    setParams: vi.fn(),
    dispose: vi.fn(),
  };
  return inst;
}
const item = (id, instance, extra = {}) => ({ id, instance, enabled: true, mix: 1, black: 'zero', feedback: false, ...extra });

function setup(cfg = config) {
  const program = { target: new THREE.RenderTarget(4, 4), width: 4, height: 4 };
  const fx = createFx({ config: cfg, program, now: () => 1.5 });
  const calls = [];
  const renderer = {
    setRenderTarget: vi.fn((rt) => calls.push(['rt', rt])),
    clear: vi.fn(() => calls.push(['clear'])),
    render: vi.fn(() => calls.push(['render'])),
  };
  return { fx, program, renderer, calls };
}

afterEach(() => vi.restoreAllMocks());

describe('fx saf yardımcılar', () => {
  it('fxMixValue / fxEligible / fxTargetType', () => {
    expect(fxMixValue(undefined)).toBe(1);
    expect(fxMixValue(-1)).toBe(0);
    expect(fxMixValue(5)).toBe(1);
    expect(fxEligible({ enabled: false, mix: 1 })).toBe(false);
    expect(fxEligible({ enabled: true, mix: 0 })).toBe(true); // mix derleme anahtarına girmez (inceleme düzeltmesi)
    expect(fxMixValue(undefined, 0.5)).toBe(0.5);
    expect(fxEligible({ mix: 0.2 })).toBe(true);
    expect(fxEligible({ gate: 'eslestir', gateValue: false })).toBe(false); // gate kapalı: halka girmez (F15c3)
    expect(fxEligible({ gate: 'eslestir', gateValue: true })).toBe(true);
    expect(fxEligible({ enabled: false, gate: 'eslestir', gateValue: true })).toBe(false);
    expect(fxTargetType(config.fx.targetType)).toBe(THREE.HalfFloatType);
    expect(() => fxTargetType('x')).toThrow();
  });
});

describe('K188 siyah sınıfı formülleri (skaler referans)', () => {
  const F = config.fx;
  it('zero: rgb olduğu gibi', () => {
    expect(fxProtectRef('zero', [0.2, 0.2, 0.2], [0.5, 0.1, 0], F)).toEqual([0.5, 0.1, 0]);
    expect(fxProtectRef('zero', [0, 0, 0], [0, 0, 0], F)).toEqual([0, 0, 0]);
  });
  it('halo: eklenen ışıktan blackFloor çıkar; floor altı eklenti 0; girdi korunur', () => {
    const f = F.blackFloor;
    expect(fxProtectRef('halo', [0, 0, 0], [f / 2, f, 0], F)).toEqual([0, 0, 0]);
    const r = fxProtectRef('halo', [0.3, 0.3, 0.3], [0.3 + f + 0.1, 0.3, 0.2], F);
    expect(r[0]).toBeCloseTo(0.4, 6);
    expect(r[1]).toBeCloseTo(0.3, 6);
    expect(r[2]).toBeCloseTo(0.3, 6); // girdiden düşük çıktı girdiyi azaltmaz
  });
  it('lifts: girdi ≈ 0 iken her çıktıda 0; parlak girdide efektin kendisi', () => {
    expect(fxProtectRef('lifts', [0, 0, 0], [0.7, 0.7, 0.7], F)).toEqual([0, 0, 0]);
    const bright = fxProtectRef('lifts', [0.5, 0, 0], [0.1, 0.2, 0.3], F);
    expect(bright[0]).toBeCloseTo(0.1, 6);
    expect(bright[2]).toBeCloseTo(0.3, 6);
    const half = fxProtectRef('lifts', [F.blackEps / 2, 0, 0], [1, 1, 1], F);
    expect(half[1]).toBeGreaterThan(0);
    expect(half[1]).toBeLessThan(1);
  });
  it('bilinmeyen sınıf hata', () => {
    expect(() => fxProtectRef('x', [0, 0, 0], [0, 0, 0], F)).toThrow();
  });
});

describe('K183 sıra ve atlama', () => {
  it('zincir sırayla bağlanır: ilk halka girdisi program dokusu, ikincisi ara hedef', () => {
    const { fx, program } = setup();
    const a = fakeFx('a');
    const b = fakeFx('b');
    fx.setChain([item('A', a), item('B', b)]);
    expect(fx.active).toBe(true);
    expect(a.inputs[0].value).toBe(program.target.texture);
    expect(b.inputs[0].value).not.toBe(program.target.texture);
    expect(fx.stats()).toEqual({ builds: 1, active: 2, skipped: 0 });
  });

  it('sıra değişimi yeniden kurar (+1) ve girdiler ters bağlanır', () => {
    const { fx, program } = setup();
    const a = fakeFx('a');
    const b = fakeFx('b');
    fx.setChain([item('A', a), item('B', b)]);
    fx.setChain([item('B', b), item('A', a)]);
    expect(fx.stats().builds).toBe(2);
    expect(b.inputs[1].value).toBe(program.target.texture);
    expect(a.inputs[1].value).not.toBe(program.target.texture);
  });

  it('enabled:false halka atlanır; mix=0 halka zincirde kalır ama tümü mix=0 ise active=false ve render hiçbir şey çizmez', () => {
    const { fx, renderer } = setup();
    const a = fakeFx();
    const b = fakeFx();
    fx.setChain([item('A', a, { enabled: false }), item('B', b, { mix: 0 })]);
    expect(fx.active).toBe(false);
    expect(a.build).not.toHaveBeenCalled();
    expect(b.build).toHaveBeenCalledTimes(1);
    fx.render(renderer);
    expect(renderer.setRenderTarget).not.toHaveBeenCalled();
    expect(renderer.render).not.toHaveBeenCalled();
    fx.setChain([]);
    expect(fx.active).toBe(false);
  });

  it('gate kapalı halka (F15c3 palet eslestir) build edilmez, active=false; açılınca +1 derleme, aynı durumda tekrar derleme yok', () => {
    const { fx } = setup();
    const p = fakeFx();
    fx.setChain([item('P', p, { black: 'lifts', gate: 'eslestir', gateValue: false })]);
    expect(fx.active).toBe(false);
    expect(p.build).not.toHaveBeenCalled();
    const before = fx.stats().builds;
    fx.setChain([item('P', p, { black: 'lifts', gate: 'eslestir', gateValue: true })]);
    expect(fx.active).toBe(true);
    expect(fx.stats().builds).toBe(before + 1);
    fx.setChain([item('P', p, { black: 'lifts', gate: 'eslestir', gateValue: true })]);
    expect(fx.stats().builds).toBe(before + 1);
  });

  it('mix 0↔1 (sinyal) derleme yapmaz; active buna göre açılır/kapanır', () => {
    const { fx } = setup();
    const b = fakeFx();
    fx.setChain([item('B', b, { mix: 1 })]);
    const builds = fx.stats().builds;
    expect(fx.active).toBe(true);
    fx.setChain([item('B', b, { mix: 0 })]);
    expect(fx.active).toBe(false);
    fx.setChain([item('B', b, { mix: 0.7 })]);
    expect(fx.active).toBe(true);
    expect(fx.stats().builds).toBe(builds);
    expect(b.build).toHaveBeenCalledTimes(1);
  });

  it('render: n>1 son halka program hedefine yazar; tek halka ara hedef + geri yazma', () => {
    const { fx, program, renderer, calls } = setup();
    fx.setChain([item('A', fakeFx()), item('B', fakeFx())]);
    fx.render(renderer);
    const targets = calls.filter((c) => c[0] === 'rt').map((c) => c[1]);
    expect(targets[targets.length - 1]).toBe(null);
    expect(targets[targets.length - 2]).toBe(program.target);
    expect(targets.filter((t) => t === program.target).length).toBe(1);

    const one = setup();
    one.fx.setChain([item('A', fakeFx())]);
    one.fx.render(one.renderer);
    const t1 = one.calls.filter((c) => c[0] === 'rt').map((c) => c[1]);
    expect(t1.length).toBe(3); // ara hedef, program (geri yazma), null
    expect(t1[1]).toBe(one.program.target);
    expect(t1[0]).not.toBe(one.program.target);
  });

  it('env: time (render saatinden), aspect, size düğümleri; previous yok (feedback değil)', () => {
    const { fx, renderer } = setup();
    const a = fakeFx();
    fx.setChain([item('A', a)]);
    fx.render(renderer);
    const env = a.envs[0];
    expect(env.time.value).toBe(1.5);
    expect(env.aspect.value).toBe(1);
    expect(env.size.value.x).toBe(4);
    expect(env.previous).toBeUndefined();
    expect(Object.keys(env).sort()).toEqual(['aspect', 'size', 'time']); // yüz/safety alanı yok (K190 birim)
  });
});

describe('K185 derleme sayısı', () => {
  it('mix değişimi ve aynı zincirin tekrarı derleme yapmaz; açma/kapama +1', () => {
    const { fx } = setup();
    const a = fakeFx();
    const b = fakeFx();
    fx.setChain([item('A', a), item('B', b)]);
    fx.setChain([item('A', a, { mix: 0.5 }), item('B', b, { mix: 0.2 })]);
    fx.setChain([item('A', a, { mix: 0.9 }), item('B', b)]);
    expect(fx.stats().builds).toBe(1);
    expect(a.build).toHaveBeenCalledTimes(1);
    fx.setChain([item('A', a, { enabled: false }), item('B', b)]);
    expect(fx.stats().builds).toBe(2);
    fx.setChain([item('A', a), item('B', b)]);
    expect(fx.stats().builds).toBe(3);
  });

  it('örnek kimliği değişirse (yeniden create) yeniden kurulur', () => {
    const { fx } = setup();
    fx.setChain([item('A', fakeFx())]);
    fx.setChain([item('A', fakeFx())]);
    expect(fx.stats().builds).toBe(2);
  });
});

describe('K186 maxActive', () => {
  it('fazlası atlanır, skipped sayılır; devre dışı halka sayıma girmez', () => {
    const cfg = { ...config, fx: { ...config.fx, maxActive: 2 } };
    const { fx, renderer } = setup(cfg);
    const list = [item('A', fakeFx()), item('B', fakeFx(), { enabled: false }), item('C', fakeFx()), item('D', fakeFx()), item('E', fakeFx())];
    fx.setChain(list);
    expect(fx.stats()).toEqual({ builds: 1, active: 2, skipped: 2 });
    expect(() => fx.render(renderer)).not.toThrow();
  });
});

describe('K187 hata yalıtımı', () => {
  it('build atan halka atlanır, tek console.warn, kalan zincir çalışır; yeniden kurulumda tekrar uyarmaz', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fx, program, renderer } = setup();
    const bad = fakeFx('bad');
    bad.build = vi.fn(() => {
      throw new Error('patladı');
    });
    const good = fakeFx('good');
    fx.setChain([item('X', bad), item('G', good)]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(fx.active).toBe(true);
    expect(fx.stats().active).toBe(1);
    expect(good.inputs[0].value).toBe(program.target.texture); // konum kaymadı: iyi halka ilk halka
    fx.setChain([item('X', bad), item('G', good, { enabled: false })]);
    fx.setChain([item('X', bad), item('G', good)]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(() => fx.render(renderer)).not.toThrow();
  });

  it('düğüm olmayan dönüş hata sayılır; tümü başarısızsa active=false', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fx } = setup();
    const bad = fakeFx();
    bad.build = vi.fn(() => 42);
    fx.setChain([item('X', bad)]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(fx.active).toBe(false);
  });

  it('update atan örnek zincirden çıkar, bir kez uyarılır', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { fx } = setup();
    const a = fakeFx();
    a.update = vi.fn(() => {
      throw new Error('u');
    });
    const b = fakeFx();
    b.update = vi.fn();
    fx.setChain([item('A', a), item('B', b)]);
    fx.update({ dt: 0.016 });
    fx.update({ dt: 0.016 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(fx.stats().active).toBe(1);
    expect(b.update).toHaveBeenCalledTimes(2);
  });
});

describe('K192 feedback', () => {
  it('feedback:true halkada env.previous var, diğerinde yok; çıktı fb hedefine kopyalanır', () => {
    const { fx, renderer, calls } = setup();
    const a = fakeFx();
    const b = fakeFx();
    fx.setChain([item('A', a, { feedback: true }), item('B', b)]);
    expect(a.envs[0].previous?.isNode).toBe(true);
    expect(b.envs[0].previous).toBeUndefined();
    fx.render(renderer);
    // ilk render: fb hedefi temizlenir
    expect(renderer.clear).toHaveBeenCalledTimes(1);
    expect(calls.findIndex((c) => c[0] === 'clear')).toBeLessThan(calls.findIndex((c) => c[0] === 'render'));
    // halka A: ara hedef + fb kopyası; B: program; null => 5 hedef ataması + 1 clear için 1
    const rts = calls.filter((c) => c[0] === 'rt').length;
    expect(rts).toBe(1 /*clear rt*/ + 2 /*A: out, fb*/ + 1 /*B*/ + 1 /*null*/);
  });

  it('boyut değişince hedefler yeniden boyutlanır ve önceki kare yeniden temizlenir; aynı boyutta temizlenmez', () => {
    const { fx, program, renderer } = setup();
    fx.setChain([item('A', fakeFx(), { feedback: true })]);
    fx.render(renderer);
    fx.render(renderer);
    expect(renderer.clear).toHaveBeenCalledTimes(1);
    program.target.setSize(8, 6);
    program.width = 8;
    program.height = 6;
    const a = fakeFx();
    fx.setChain([item('A', a, { feedback: true })]); // yeni örnek: yeniden kurar (+ temizlik)
    renderer.clear.mockClear();
    fx.render(renderer);
    expect(renderer.clear).toHaveBeenCalledTimes(1);
    renderer.clear.mockClear();
    program.target.setSize(10, 10);
    program.width = 10;
    program.height = 10;
    fx.render(renderer);
    expect(renderer.clear).toHaveBeenCalledTimes(1);
    expect(a.envs[0].aspect.value).toBe(1);
  });

  it('siyah girdi, her sınıf: korumalı çıktı 60 karede sıfırdan sapmaz (referans iterasyonu)', () => {
    for (const black of ['zero', 'halo', 'lifts']) {
      let prev = [0, 0, 0];
      for (let i = 0; i < 60; i++) prev = fxProtectRef(black, [0, 0, 0], prev.map((v) => v * 0.9), config.fx);
      expect(prev, black).toEqual([0, 0, 0]);
    }
  });
});

describe('dispose ve yaşam döngüsü', () => {
  it('dispose sonrası setChain/render etkisiz; örnekleri dispose ETMEZ (sahibi bridge)', () => {
    const { fx, renderer } = setup();
    const a = fakeFx();
    fx.setChain([item('A', a)]);
    fx.dispose();
    fx.dispose();
    expect(fx.active).toBe(false);
    fx.setChain([item('A', a)]);
    fx.render(renderer);
    expect(renderer.setRenderTarget).not.toHaveBeenCalled();
    expect(a.dispose).not.toHaveBeenCalled();
  });
});

describe('K193 statik', () => {
  const src = readFileSync(join(studioRoot, 'src/core/render/fx.js'), 'utf8').replace(/\/\/.*$/gm, '');
  it('renk sabiti yok; ui/operators/electron içe aktarılmaz', () => {
    expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(src).not.toMatch(/new THREE\.Color|0x[0-9a-fA-F]{6}/);
    expect(src).not.toMatch(/from ['"][^'"]*(\/ui\/|operators|electron)/);
  });
  it('postfx/safety/output içe aktarılmaz (bağımsız)', () => {
    expect(src).not.toMatch(/from ['"]\.\/(postfx|safety|output|bridge|index)/);
  });
});
