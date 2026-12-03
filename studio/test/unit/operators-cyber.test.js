// operators-cyber.test.js: neonGlitch, hologram, cyberScan (F8 T7c, ADR-0018 §7). Node'da WebGPU olmadan: TSL grafiği kurulur.
// ctx.body sahte (ADR-0021 §3 biçimi). Config birebir eski efekt config'i (K21): şema varsayılanları == config.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform, vec2, float, texture } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import neon from '../../src/operators/neonGlitch/index.js';
import holo from '../../src/operators/hologram/index.js';
import scan from '../../src/operators/cyberScan/index.js';
import { neonConfig, ranges as neonRanges } from '../../src/operators/neonGlitch/config.js';
import { hologramConfig, ranges as holoRanges } from '../../src/operators/hologram/config.js';
import { scanConfig, ranges as scanRanges } from '../../src/operators/cyberScan/config.js';

const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });

function makeCtx() {
  const tex = () => texture(new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat));
  const body = {
    maskUV: vec2(0.5, 0.5),
    maskTex: tex(),
    distTex: tex(),
    mask: float(0.5),
    maskLo: uniform(0.35),
    maskHi: uniform(0.65),
    camAspect: uniform(16 / 9),
    time: float(0),
    store: { bbox: { empty: false, x0: 0.2, y0: 0.1, x1: 0.8, y1: 0.9 } },
    dist: { scale: 0.5 },
    perlin: { texture: new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1), cpu: { data: new Float32Array(1), width: 1, height: 1 } },
    maskThreshold: () => 0.5,
    outAspect: () => 16 / 9,
  };
  return {
    renderer: {},
    opacity: uniform(1),
    space: { outAspect: () => 16 / 9 },
    face: { world: uniform(new THREE.Vector4(0, 0, 1, 1)), dim: uniform(0), soft: uniform(0.35) },
    builtin: {},
    body,
  };
}

// [manifest, klasör, config, ranges, beklenen düz anahtar sayısı farkı (dizi/skip), kaynak config]
const CASES = [
  ['neonGlitch', neon, neonConfig, neonRanges],
  ['hologram', holo, hologramConfig, holoRanges],
  ['cyberScan', scan, scanConfig, scanRanges],
];

/** İç içe config'i köprünün düz anahtarlarına açar (diziler `.0`, `.1`). */
function flat(obj, prefix = '', out = {}) {
  for (const [k, v] of Object.entries(obj)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (out[`${p}.${i}`] = x));
    else if (v !== null && typeof v === 'object') flat(v, p, out);
    else out[p] = v;
  }
  return out;
}

describe.each(CASES)('T7c %s', (id, m, cfg, ranges) => {
  it('manifest geçerli: object, needs body, opacity tanımlamaz, thumbnail var, group temel/gelismis', () => {
    expect(validateManifest(m, vopts(id))).toEqual([]);
    expect(m.id).toBe(id);
    expect(m.kind).toBe('object');
    expect(m.needs).toEqual(['body']);
    expect(m.params.opacity).toBeUndefined();
    expect(m.thumbnail).toMatch(/<svg/);
    const groups = new Set(Object.values(m.params).map((p) => p.group));
    expect([...groups].every((g) => g === 'temel' || g === 'gelismis')).toBe(true);
    expect(Object.values(m.params).filter((p) => p.group === 'temel').length).toBeGreaterThanOrEqual(5);
  });

  it('varsayılanlar eski config ile birebir (K21); yalnız haloRing panelde yok', () => {
    const expected = flat(cfg);
    delete expected.haloRing;
    const { source, ...defaults } = paramDefaults(m); // `source` (F9b-4, K166) eski config'te yok
    expect(source).toBe('');
    expect(defaults).toEqual(expected);
    expect(Object.keys(m.params).filter((k) => k !== 'source').sort()).toEqual(Object.keys(expected).sort());
  });

  it('eski ranges aralıkları şemaya taşınır', () => {
    for (const [k, [min, max, step]] of Object.entries(ranges)) {
      const spec = m.params[k] ?? m.params[`glitch.${k}`];
      if (!spec) continue; // glitch ranges yalnız o efektte kullanılan anahtarlar
      expect(spec).toMatchObject({ type: 'number', min, max, step });
    }
  });

  it('create: light düğümü, nesne yok; setParams/update/phase/stats/dispose çalışır', () => {
    const inst = m.create(makeCtx());
    expect(inst.light.isNode).toBe(true);
    expect(inst.objects).toEqual([]);
    inst.setParams(Object.freeze(paramDefaults(m)));
    inst.update({ dt: 0.016, now: 1, outAspect: 16 / 9 });
    inst.update({ dt: 0.016, now: 1.016, outAspect: 16 / 9 });
    expect(typeof inst.phase()).toBe('string');
    expect(inst.stats()).toHaveLength(1);
    inst.trigger();
    inst.update({ dt: 0.016, now: 1.03, outAspect: 16 / 9 });
    inst.reset();
    expect(() => inst.dispose()).not.toThrow();
  });
});

describe('T7c efekte özgü', () => {
  it('neonGlitch/hologram: glitch dizi parametreleri canlı diziye yazılır; trigger glitch patlatır (GLITCH fazı)', () => {
    for (const m of [neon, holo]) {
      expect(m.params['glitch.delay.0']).toMatchObject({ type: 'number', min: 0.1, max: 10, default: 1.5 });
      expect(m.params['glitch.strength.1']).toMatchObject({ default: 1 });
      expect(m.params['glitch.mode'].type).toBe('enum');
      const inst = m.create(makeCtx());
      inst.setParams({ ...paramDefaults(m), 'glitch.mode': 'off', 'glitch.delay.0': 5 });
      inst.update({ dt: 0.016, now: 0, outAspect: 1 });
      expect(inst.phase()).not.toBe('GLITCH');
      inst.trigger();
      inst.update({ dt: 0.016, now: 0.016, outAspect: 1 });
      expect(inst.phase()).toBe('GLITCH');
      inst.reset();
      inst.update({ dt: 0.016, now: 0.032, outAspect: 1 });
      expect(inst.phase()).not.toBe('GLITCH');
    }
  });

  it('neonGlitch: haloRing config\'te kalır (derleme zamanı), hologram burst aralığı portConfig\'ten', () => {
    expect(neon.params.haloRing).toBeUndefined();
    expect(neonConfig.haloRing).toBe(10);
    expect(holo.params.burst).toMatchObject({ min: 0.1, max: 3, step: 0.05, default: 0.5 });
  });

  it('cyberScan: tek modda trigger TARAMA başlatır, loop modda BEKLEME/TARAMA; reset HAZIR', () => {
    const inst = scan.create(makeCtx());
    inst.setParams({ ...paramDefaults(scan), mode: 'single' });
    inst.update({ dt: 0.016, now: 0, outAspect: 1 });
    expect(inst.phase()).toBe('HAZIR');
    inst.trigger();
    inst.update({ dt: 0.1, now: 0.1, outAspect: 1 });
    expect(inst.phase()).toBe('TARAMA');
    inst.reset();
    inst.update({ dt: 0.016, now: 0.2, outAspect: 1 });
    expect(inst.phase()).toBe('HAZIR');
    inst.setParams({ ...paramDefaults(scan), mode: 'loop' });
    inst.update({ dt: 0.016, now: 0.3, outAspect: 1 });
    expect(inst.phase()).toBe('TARAMA');
    inst.update({ dt: 3.5, now: 3.8, outAspect: 1 });
    expect(inst.phase()).toBe('BEKLEME');
  });
});
