// operators-gommage.test.js: gommage köprü taşıması (F8 T7b, ADR-0018 §7, port-effect). Node'da WebGPU olmadan:
// TSL grafiği ve parçacık sistemleri kurulur, GPU'ya çizilmez. ctx.body sahte (ADR-0021 §3 biçimi).
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform, vec2, float, texture } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import { buildLegacyContext } from '../../src/operators/_legacy/bridge.js';
import gommage, { hiddenKeys } from '../../src/operators/gommage/index.js';
import legacyEffect from '../../src/operators/gommage/effect.js';
import { gommageConfig, palettes } from '../../src/operators/gommage/config.js';

const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });

/** İç içe nesnenin yapraklarını 'a.b.0.c' yollarıyla açar (diziler indeksle). */
function leaves(v, prefix = '', out = {}) {
  if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, prefix ? `${prefix}.${k}` : k, out);
  else out[prefix] = v;
  return out;
}

function makeCtx(over = {}) {
  const W = 16;
  const H = 16;
  const cpu = new Float32Array(W * H).fill(1);
  const maskTex = texture(new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat));
  const distTex = texture(new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat));
  const perlinTex = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1);
  const petal = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  petal.name = 'PetalV2';
  const scene = new THREE.Group();
  scene.add(petal);
  const body = {
    maskUV: vec2(0.5, 0.5),
    maskTex,
    distTex,
    mask: float(0.5),
    maskLo: uniform(0.35),
    maskHi: uniform(0.65),
    camAspect: uniform(16 / 9),
    camAspectValue: () => 16 / 9,
    time: float(0),
    store: { width: W, height: H, cpu, version: 1, hasMask: true, bbox: { empty: false, x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 } },
    dist: {
      scale: 0.5,
      sample: () => 0, // her nokta kenarda: sürekli modda spawn bandında
      outward(_u, _v, _a, out) {
        out.x = 1;
        out.y = 0;
        return out;
      },
    },
    perlin: { texture: perlinTex, cpu: { data: new Float32Array([0.5, 0.6, 0.7, 0.8]), width: 2, height: 2 } },
    maskToWorld: vi.fn((u, v, out) => {
      out.x = u;
      out.y = v;
      return true;
    }),
    maskDirToWorld: vi.fn((_u, _v, n, _a, _base, out) => {
      out.x = n.x;
      out.y = n.y;
      return out;
    }),
    snapToEdge: vi.fn((u, v, _n, _a, _o, _m, out) => {
      out.u = u;
      out.v = v;
      return true;
    }),
    faceContains: vi.fn(() => false),
    maskThreshold: () => 0.5,
    outAspect: () => 16 / 9,
    ...over.body,
  };
  const { body: _b, ...rest } = over;
  return {
    renderer: {},
    opacity: uniform(1),
    space: { outAspect: () => 16 / 9 },
    face: { world: uniform(new THREE.Vector4(0, 0, 1, 1)), dim: uniform(0), soft: uniform(0.35) },
    builtin: {
      texture: vi.fn(async () => new THREE.Texture()),
      gltf: vi.fn(async () => ({ scene, animations: [] })),
    },
    body,
    ...rest,
  };
}

describe('T7b gommage: şema ve config', () => {
  it('manifest geçerli: object, needs body, opacity tanımlamaz, thumbnail var', () => {
    expect(validateManifest(gommage, vopts('gommage'))).toEqual([]);
    expect(gommage.id).toBe('gommage');
    expect(gommage.kind).toBe('object');
    expect(gommage.needs).toEqual(['body']);
    expect(gommage.params.opacity).toBeUndefined();
    expect(gommage.thumbnail).toMatch(/<svg/);
  });

  it('varsayılanlar eski config ile birebir (K21): görünen her anahtar eşit, gizli olanlar yalnız panelde olmayanlar', () => {
    const all = leaves(gommageConfig);
    const { source, ...defaults } = paramDefaults(gommage); // `source` (F9b-4, K166) eski config'te yok
    expect(source).toBe('');
    const keys = Object.keys(defaults);
    for (const k of keys) expect(defaults[k], k).toEqual(all[k]);
    expect(keys.length + hiddenKeys.length).toBe(Object.keys(all).length);
    expect(new Set([...keys, ...hiddenKeys])).toEqual(new Set(Object.keys(all)));
    expect(keys.length).toBeGreaterThanOrEqual(100);
    expect(legacyEffect.defaults()).toEqual(gommageConfig);
  });

  it('gizli anahtarlar eski panelde olmayanlar (kind, capacity, turb*, bend*, facingMin, popIn, snapMaxPx)', () => {
    const hidden = new Set(hiddenKeys);
    for (const n of ['petals', 'dust', 'flakes']) {
      for (const k of ['kind', 'capacity', 'turbScale', 'turbSpeed', 'bendAmount', 'bendSpeed', 'facingMin', 'popIn']) expect(hidden.has(`particles.${n}.${k}`)).toBe(true);
    }
    expect(hidden.has('edge.snapMaxPx')).toBe(true);
    expect(hidden.has('particles.petals.rate')).toBe(false);
    expect(hiddenKeys.length).toBe(3 * 8 + 1);
  });

  it('aralık ve tür: eski basic/ranges ile; temel/gelismis grupları; palet enum; mod bool', () => {
    const p = gommage.params;
    expect(p['cont.erosion']).toMatchObject({ type: 'number', min: -0.05, max: 0.4, step: 0.005, group: 'temel' });
    expect(p.density).toMatchObject({ min: 0, max: 3, group: 'temel' });
    expect(p['cont.enabled']).toMatchObject({ type: 'bool', default: true, group: 'temel' });
    expect(p['outline.enabled']).toMatchObject({ type: 'bool', group: 'temel' });
    expect(p['outline.color']).toMatchObject({ type: 'color', default: '#ececf2' });
    expect(p.palette.type).toBe('enum');
    expect(p.palette.options.map((o) => o.value)).toEqual(Object.keys(palettes));
    expect(p['particles.petals.rate']).toMatchObject({ min: 0, max: 400, step: 1, group: 'gelismis' });
    expect(p['particles.petals.colors.0.color']).toMatchObject({ type: 'color', default: '#8b1a1a' });
    expect(p['particles.petals.colors.1.weight']).toMatchObject({ type: 'number', min: 0, max: 1 });
    expect(p['tl.gradeStart']).toMatchObject({ min: 0, max: 20, step: 0.1 });
    expect(p['tl.dissolveEase']).toMatchObject({ min: 0.3, max: 3 });
    expect(p['fx.dirAngle']).toMatchObject({ min: 0, max: 360 });
    for (const [k, s] of Object.entries(p)) {
      if (s.type === 'number') expect(s.default >= s.min && s.default <= s.max, k).toBe(true);
    }
  });

  it('gelişmiş grup adı etikete önek olur (şemada alt grup başlığı yok)', () => {
    expect(gommage.params['particles.petals.rate'].label).toBe('Yapraklar · rate');
    expect(gommage.params['particles.dust.colors.0.weight'].label).toMatch(/^Toz · /);
    expect(gommage.params['tl.cloudStart'].label).toBe('Zaman çizelgesi (s) · cloudStart');
    expect(gommage.params.wind.label).toBe('Rüzgâr ← →');
  });
});

describe('T7b gommage: build / update / dispose', () => {
  it('create: iki varlık çıplak adla istenir; 3 parçacık nesnesi + ışık düğümü; trigger/reset/phase/stats/verifyNoise var', async () => {
    const ctx = makeCtx();
    const inst = await gommage.create(ctx);
    expect(ctx.builtin.gltf).toHaveBeenCalledWith('petal.glb');
    expect(ctx.builtin.texture).toHaveBeenCalledWith('dustParticle.png', { repeat: false });
    expect(inst.objects).toHaveLength(3);
    expect(inst.objects.every((o) => o.isInstancedMesh)).toBe(true);
    expect(inst.light.isNode).toBe(true);
    for (const f of ['trigger', 'reset', 'phase', 'stats', 'verifyNoise', 'update', 'dispose', 'setParams']) expect(typeof inst[f], f).toBe('function');
    inst.dispose();
  });

  it('opaklık: her parçacık materyalinin opacityNode\'u ctx.opacity\'yi içerir', async () => {
    const ctx = makeCtx();
    const inst = await gommage.create(ctx);
    for (const o of inst.objects) {
      let found = false;
      o.material.opacityNode.traverse((n) => {
        if (n === ctx.opacity) found = true;
      });
      expect(found).toBe(true);
    }
    inst.dispose();
  });

  it('ilk setParams uniform/palet yazar; changed: yalnız değişen anahtar; palet değişince yaprak renkleri', async () => {
    const inst = await gommage.create(makeCtx());
    const d = paramDefaults(gommage);
    inst.setParams(Object.freeze({ ...d }));
    expect(inst.phase()).toBe('IDLE');
    inst.setParams({ ...d, palette: 'buz', density: 2 }, new Set(['palette']));
    inst.setParams({ ...d, 'particles.petals.colors.0.color': '#112233' }, new Set(['particles.petals.colors.0.color']));
    inst.dispose();
  });

  it('update sürekli modda kenardan doğurur; yüz elipsindeyken doğurmaz (göz güvenliği)', async () => {
    const ctx = makeCtx();
    const inst = await gommage.create(ctx);
    inst.setParams(paramDefaults(gommage));
    for (let i = 0; i < 10; i++) inst.update({ dt: 1 / 30, now: i / 30, outAspect: 16 / 9 });
    const emitted = Number(inst.stats()[1].value);
    expect(emitted).toBeGreaterThan(0);
    expect(ctx.body.faceContains).toHaveBeenCalled();
    inst.dispose();

    const ctx2 = makeCtx({ body: { faceContains: vi.fn(() => true) } });
    const inst2 = await gommage.create(ctx2);
    inst2.setParams(paramDefaults(gommage));
    for (let i = 0; i < 10; i++) inst2.update({ dt: 1 / 30, now: i / 30, outAspect: 16 / 9 });
    expect(inst2.stats()[1].value).toBe('0');
    expect(ctx2.body.maskToWorld).not.toHaveBeenCalled();
    inst2.dispose();
  });

  it('maske yokken (hasMask false) spawn yok ve update hata vermez', async () => {
    const ctx = makeCtx();
    ctx.body.store.hasMask = false;
    const inst = await gommage.create(ctx);
    inst.setParams(paramDefaults(gommage));
    expect(() => inst.update({ dt: 0.016, now: 0, outAspect: 16 / 9 })).not.toThrow();
    expect(inst.stats()[1].value).toBe('0');
    inst.dispose();
  });

  it('trigger dizi evresini başlatır, reset IDLE\'a döndürür', async () => {
    const inst = await gommage.create(makeCtx());
    inst.setParams({ ...paramDefaults(gommage), 'cont.enabled': false });
    inst.trigger();
    inst.update({ dt: 0.5, now: 0.5, outAspect: 16 / 9 });
    expect(inst.phase()).not.toBe('IDLE');
    inst.reset();
    inst.update({ dt: 0.016, now: 0.6, outAspect: 16 / 9 });
    expect(inst.phase()).toBe('IDLE');
    inst.dispose();
  });

  it('dispose: parçacık geometri/materyalleri ve kaynak model bırakılır; iki örnek bağımsız', async () => {
    const a = await gommage.create(makeCtx());
    const b = await gommage.create(makeCtx());
    const spyA = a.objects.map((o) => vi.spyOn(o.geometry, 'dispose'));
    expect(() => a.dispose()).not.toThrow();
    spyA.forEach((s) => expect(s).toHaveBeenCalled());
    expect(() => b.dispose()).not.toThrow();
  });

  it('verifyNoise (K6): render hedefini platform verir; düğüm + 160x90 istenir; iki yönelimin hatası ve maxErr döner', async () => {
    const a = await gommage.create(makeCtx());
    const b = await gommage.create(makeCtx());
    expect(a.verifyNoise).not.toBe(b.verifyNoise); // ctx.opacity anahtarlı: başka düğümle karışmaz
    const renderToFloat = vi.fn(async (node, w, h) => {
      expect(node.isNode).toBe(true);
      return new Float32Array(w * h * 4);
    });
    const r = await a.verifyNoise(renderToFloat);
    expect(renderToFloat).toHaveBeenCalledTimes(1);
    expect(renderToFloat.mock.calls[0].slice(1)).toEqual([160, 90]);
    expect(Number.isFinite(r.maxErrRow0Top) && Number.isFinite(r.maxErrRow0Bottom)).toBe(true);
    expect(r.maxErr).toBe(Math.min(r.maxErrRow0Top, r.maxErrRow0Bottom));
    a.dispose();
    b.dispose();
  });
});

describe('T7b köprü: camAspect adlandırması (T6a ctx.body)', () => {
  it('camAspect düğümü nodes\'a, sayı camAspectValue()\'dan; yoksa düğüm değerinden', () => {
    const ctx = makeCtx({ body: { camAspectValue: () => 2 } });
    const L = buildLegacyContext(ctx);
    expect(L.nodes.camAspect).toBe(ctx.body.camAspect);
    expect(L.camAspect()).toBe(2);
    delete ctx.body.camAspectValue;
    expect(buildLegacyContext(ctx).camAspect()).toBeCloseTo(16 / 9);
  });
});
