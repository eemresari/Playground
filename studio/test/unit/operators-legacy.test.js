// operators-legacy.test.js: fromLegacyEffect köprüsü + silhouetteGlow (F8 T7a, ADR-0018 §7, ADR-0021 §3).
// Node'da WebGPU olmadan: TSL grafiği kurulur, GPU'ya çizilmez. ctx.body sahte (ADR-0021 §3 biçimi).
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform, vec2, float, texture } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import { fromLegacyEffect, legacyParams, buildLegacyContext } from '../../src/operators/_legacy/bridge.js';
import glow from '../../src/operators/silhouetteGlow/index.js';
import legacyGlow from '../../src/operators/silhouetteGlow/effect.js';
import image from '../../src/operators/image/index.js';
import cyberScan from '../../src/operators/cyberScan/index.js';
import hologram from '../../src/operators/hologram/index.js';
import neonGlitch from '../../src/operators/neonGlitch/index.js';
import gommage from '../../src/operators/gommage/index.js';
import { glowConfig, ranges as glowRanges } from '../../src/operators/silhouetteGlow/config.js';

const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });

function makeCtx(over = {}) {
  const maskTex = texture(new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat));
  const distTex = texture(new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat));
  const perlinTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  const body = {
    maskUV: vec2(0.5, 0.5),
    maskTex,
    distTex,
    mask: float(0.5),
    maskLo: uniform(0.35),
    maskHi: uniform(0.65),
    camAspect: uniform(16 / 9),
    time: float(0),
    store: { marker: 'store' },
    dist: { scale: 0.5 },
    perlin: { texture: perlinTex, cpu: { data: new Float32Array(1), width: 1, height: 1 } },
    maskToWorld: vi.fn(),
    maskDirToWorld: vi.fn(),
    snapToEdge: vi.fn(),
    faceContains: vi.fn(() => false),
    maskThreshold: () => 0.5,
    outAspect: () => 16 / 9,
    ...over.body,
  };
  return {
    renderer: {},
    opacity: uniform(1),
    space: { outAspect: () => 16 / 9 },
    face: { world: uniform(new THREE.Vector4(0, 0, 1, 1)), dim: uniform(0), soft: uniform(0.35) },
    builtin: { texture: vi.fn(async () => new THREE.Texture()), gltf: vi.fn(async () => ({})) },
    body,
    ...over,
  };
}

describe('T7a fromLegacyEffect: şema', () => {
  it('silhouetteGlow manifesti geçerli: object, needs body, opacity tanımlamaz, thumbnail var', () => {
    expect(validateManifest(glow, vopts('silhouetteGlow'))).toEqual([]);
    expect(glow.kind).toBe('object');
    expect(glow.needs).toEqual(['body']);
    expect(glow.params.opacity).toBeUndefined();
    expect(glow.thumbnail).toMatch(/<svg/);
    expect(glow.id).toBe('silhouetteGlow');
  });

  it('varsayılanlar eski config ile birebir (K21)', () => {
    const { source, ...rest } = paramDefaults(glow); // `source` (K166) eski config'te yok
    expect(source).toBe('');
    expect(rest).toEqual(glowConfig);
    expect(Object.keys(glow.params).filter((k) => k !== 'source').sort()).toEqual(Object.keys(glowConfig).sort());
  });

  it('aralık/adım eski basic kontrollerinden ve ranges\'ten; group temel/gelismis', () => {
    for (const k of Object.keys(glowRanges)) {
      const [min, max, step] = glowRanges[k];
      expect(glow.params[k]).toMatchObject({ type: 'number', min, max, step });
    }
    expect(glow.params.brightness.group).toBe('temel');
    expect(glow.params.color.group).toBe('temel');
    expect(glow.params.haloWidth.group).toBe('gelismis');
    expect(glow.params.breathAmp.group).toBe('gelismis');
    expect(glow.params.color).toMatchObject({ type: 'color', default: '#e9b88a' });
    const temel = Object.values(glow.params).filter((p) => p.group === 'temel');
    expect(temel.length).toBeGreaterThanOrEqual(5);
    expect(temel.length).toBeLessThanOrEqual(8);
  });

  it('iç içe varsayılanlar düz anahtara açılır; bool ve enum türleri; eksik aralık hata', () => {
    const fx = {
      id: 'x',
      defaults: () => ({ a: { b: 1, c: true }, mode: 'p', col: '#112233' }),
      basic: [{ type: 'segmented', key: 'mode', label: 'Mod', options: [{ label: 'P', value: 'p' }, { label: 'Q', value: 'q' }] }, { key: 'a.b', min: 0, max: 2, step: 0.1 }],
      advanced: [{ title: 'G', items: ['a.c', 'col'] }],
    };
    const p = legacyParams(fx);
    expect(Object.keys(p).sort()).toEqual(['a.b', 'a.c', 'col', 'mode']);
    expect(p['a.c']).toMatchObject({ type: 'bool', default: true, group: 'gelismis' });
    expect(p.mode).toMatchObject({ type: 'enum', default: 'p', group: 'temel' });
    expect(p.col.type).toBe('color');
    const bad = { ...fx, defaults: () => ({ n: 3 }), basic: [], advanced: [] };
    expect(() => legacyParams(bad)).toThrow(/aralık yok/);
    expect(legacyParams(bad, { ranges: { n: [0, 5, 1] } }).n).toMatchObject({ min: 0, max: 5, step: 1, default: 3 });
  });
});

describe('T7a köprü ctx eşlemesi', () => {
  it('buildLegacyContext: layerOpacity<-opacity, faceU<-face, nodes<-body, store/dist/perlin<-body, yükleyiciler<-builtin', async () => {
    const ctx = makeCtx();
    const L = buildLegacyContext(ctx);
    expect(L.layerOpacity).toBe(ctx.opacity);
    expect(L.faceU).toBe(ctx.face);
    expect(L.nodes.maskUV).toBe(ctx.body.maskUV);
    expect(L.nodes.maskTex).toBe(ctx.body.maskTex);
    expect(L.nodes.distTex).toBe(ctx.body.distTex);
    expect(L.nodes.mask).toBe(ctx.body.mask);
    expect(L.nodes.camAspect).toBe(ctx.body.camAspect);
    expect(L.store).toBe(ctx.body.store);
    expect(L.dist).toBe(ctx.body.dist);
    expect(L.perlinTexture).toBe(ctx.body.perlin.texture);
    expect(L.perlinCPU).toBe(ctx.body.perlin.cpu);
    expect(L.maskToWorld).toBe(ctx.body.maskToWorld);
    expect(L.snapToEdge).toBe(ctx.body.snapToEdge);
    expect(L.faceContains).toBe(ctx.body.faceContains);
    expect(L.camAspect()).toBeCloseTo(16 / 9);
    expect(L.outAspect()).toBeCloseTo(16 / 9);
    await L.loadTexture('/textures/a.png', true);
    await L.loadGLTF('/models/a.glb');
    expect(ctx.builtin.texture).toHaveBeenCalledWith('/textures/a.png', { repeat: true });
    expect(ctx.builtin.gltf).toHaveBeenCalledWith('/models/a.glb');
  });

  it('ctx.body yoksa açık hata; ctx.face yoksa sıfır uniform verilir', () => {
    expect(() => buildLegacyContext({ opacity: uniform(1), space: { outAspect: () => 1 } })).toThrow(/ctx\.body/);
    const ctx = makeCtx();
    delete ctx.face;
    const L = buildLegacyContext(ctx);
    expect(L.faceU.dim.value).toBe(0);
  });
});

describe('T7a silhouetteGlow build/update/dispose', () => {
  it('create: light düğümü, nesne yok; ilk setParams uniform\'ları yazar; update distScale\'i dist.scale\'den alır', () => {
    const ctx = makeCtx();
    const inst = glow.create(ctx);
    expect(inst.light).toBeTruthy();
    expect(inst.light.isNode).toBe(true);
    expect(inst.objects).toEqual([]);
    inst.setParams(Object.freeze({ ...paramDefaults(glow), brightness: 1.5, color: '#ececf2' }));
    inst.update({ dt: 0.016, now: 1, outAspect: 16 / 9 });
    expect(inst.stats()).toEqual([{ label: 'Kontur', value: '1.2%', sub: 'hâle 50%' }]);
    expect(inst.phase()).toBe('SÜREKLİ');
    expect(inst.trigger).toBeUndefined();
    expect(inst.reset).toBeUndefined();
  });

  it('setParams changed: yalnız değişen anahtar canlı nesneye yazılır', () => {
    const ctx = makeCtx();
    const inst = glow.create(ctx);
    inst.setParams(paramDefaults(glow));
    inst.setParams({ ...paramDefaults(glow), width: 0.05, halo: 1 }, new Set(['width']));
    expect(inst.stats()[0]).toEqual({ label: 'Kontur', value: '5.0%', sub: 'hâle 50%' });
  });

  it('dispose hata vermez; manifest iki kez create edilebilir (örnekler bağımsız)', () => {
    const a = glow.create(makeCtx());
    const b = glow.create(makeCtx());
    a.setParams(paramDefaults(glow));
    b.setParams({ ...paramDefaults(glow), width: 0.07 });
    expect(a.stats()[0].value).toBe('1.2%');
    expect(b.stats()[0].value).toBe('7.0%');
    expect(() => a.dispose()).not.toThrow();
    expect(() => b.dispose()).not.toThrow();
  });

  it('async create dönen eski efekt desteklenir; trigger/reset/phase aynen geçer', async () => {
    const calls = [];
    const fx = fromLegacyEffect({
      id: 'z', name: 'Z', description: 'd', defaults: () => ({ v: 1 }), ranges: { v: [0, 2, 0.1] },
      basic: [], advanced: [],
      create: async () => ({ params: { v: 1 }, objects: [], applyParams() { calls.push('apply'); }, update() { calls.push('upd'); }, trigger() { calls.push('trig'); }, reset() { calls.push('rst'); }, dispose() { calls.push('disp'); } }),
    });
    const inst = await fx.create(makeCtx());
    inst.setParams({ v: 2 });
    inst.trigger(); inst.reset(); inst.update({ dt: 0, now: 0, outAspect: 1 }); inst.dispose();
    expect(calls).toEqual(['apply', 'trig', 'rst', 'upd', 'disp']);
  });

  it('effect.js eski efektle aynı kimlik ve varsayılanı taşır', () => {
    expect(legacyGlow.id).toBe(glow.id);
    expect(legacyGlow.defaults()).toEqual(glowConfig);
  });
});

describe('K166 beden efektlerinde source (node) parametresi', () => {
  const efektler = { silhouetteGlow: glow, cyberScan, hologram, neonGlitch, gommage };

  it('5 efektte source ilk anahtar; node/maskSource/Kaynak/temel; default yok; manifest geçerli', () => {
    for (const [id, m] of Object.entries(efektler)) {
      expect(Object.keys(m.params)[0], id).toBe('source');
      expect(m.params.source, id).toEqual({ type: 'node', accept: 'maskSource', label: 'Kaynak', group: 'temel' });
      expect(Object.hasOwn(m.params.source, 'default'), id).toBe(false);
      expect(paramDefaults(m).source, id).toBe('');
      expect(validateManifest(m, vopts(id)), id).toEqual([]);
    }
  });

  it('setParams source\'u legacy params\'a yazmaz, applyParams\'ı yine çağırır, yeniden kurmaz', () => {
    const live = { v: 1 };
    let applied = 0;
    let created = 0;
    const fx = fromLegacyEffect({
      id: 'k', name: 'K', description: 'd', defaults: () => ({ v: 1 }), ranges: { v: [0, 2, 0.1] }, basic: [], advanced: [],
      create: () => { created++; return { params: live, objects: [], applyParams() { applied++; } }; },
    });
    expect(Object.keys(fx.params)).toEqual(['source', 'v']);
    const inst = fx.create(makeCtx());
    inst.setParams({ source: 'img1', v: 2 }, new Set(['source', 'v']));
    expect(live).toEqual({ v: 2 });
    inst.setParams({ source: 'img2', v: 2 }, new Set(['source']));
    expect(live).toEqual({ v: 2 });
    expect(Object.hasOwn(live, 'source')).toBe(false);
    expect(created).toBe(1);
    expect(applied).toBe(2);
  });

  it('image manifesti maskSource taşır ve geçerli', () => {
    expect(image.maskSource).toEqual({ asset: 'src' });
    expect(image.params.src.type).toBe('asset');
    expect(validateManifest(image, vopts('image'))).toEqual([]);
  });
});
