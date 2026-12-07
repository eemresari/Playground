// operators-asset.test.js: image, video, model operatörleri (U-OBJ-7..9; K21-K24, K36, K39). Node'da WebGPU olmadan: materyal ve
// geometri kurulur, GPU'ya çizilmez. ctx.assets sahte (sözler elle çözülür): src değişimi, geç gelen söz, release dengesi, hız,
// spin birikimi. Gerçek doku/video/GLB ve piksel ölçümleri e2e'dedir (E72-E85).
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys, operators } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import image from '../../src/operators/image/index.js';
import video from '../../src/operators/video/index.js';
import model from '../../src/operators/model/index.js';
import { imageConfig as IC } from '../../src/operators/image/config.js';
import { videoConfig as VC } from '../../src/operators/video/config.js';
import { modelConfig as MC } from '../../src/operators/model/config.js';
import { fitUnit } from '../../src/operators/model/fit.js';
import { e2e } from '../e2e/e2e.config.js';

const A = config.assets;
const ID = (c) => c.repeat(64);
const [a1, b1, c1] = [ID('a'), ID('b'), ID('c')];
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 3) => { for (let i = 0; i < n; i++) await tick(); };

afterEach(() => vi.restoreAllMocks());

// ---------------------------------------------------------------------------------------------------------------------
describe('U-OBJ-7 manifestler, config, sıra (K40)', () => {
  const cases = [['image', image, IC], ['video', video, VC], ['model', model, MC]];

  for (const [name, m] of cases) {
  }

  it('K40 U-OBJ-7 src parametresi `asset` türünde, accept operatör türüyle aynı, default YAZILMAZ, bindable yok; varsayılan ""', () => {
    for (const [name, m, , accept] of [['image', image, IC, 'image'], ['video', video, VC, 'video'], ['model', model, MC, 'model']]) {
      expect(m.params.src, name).toMatchObject({ type: 'asset', accept });
      expect(Object.hasOwn(m.params.src, 'default'), name).toBe(false);
      expect(m.params.src.bindable).toBeUndefined();
      expect(paramDefaults(m).src, name).toBe('');
    }
    expect(A.kinds).toEqual(expect.arrayContaining(['image', 'video', 'model']));
  });

});

// ---------------------------------------------------------------------------------------------------------------------
/** Sahte ctx.assets: sözler elle çözülür; açık (release edilmemiş) istekler izlenir. */
function makeCtx() {
  const open = new Map(); // kimlik → açık istek sayısı
  const pending = []; // { kind, id, d }
  const log = [];
  const track = (kind, id) => {
    open.set(id, (open.get(id) ?? 0) + 1);
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    pending.push({ kind, id, resolve, reject });
    log.push([kind, id]);
    return promise;
  };
  const placeholders = [];
  const assets = {
    texture: vi.fn((id) => track('texture', id)),
    video: vi.fn((id) => track('video', id)),
    gltf: vi.fn((id) => track('gltf', id)),
    release: vi.fn((id) => {
      log.push(['release', id]);
      open.set(id, Math.max(0, (open.get(id) ?? 0) - 1));
    }),
    placeholder: vi.fn(({ width, height }) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial());
      vi.spyOn(mesh.geometry, 'dispose');
      vi.spyOn(mesh.material, 'dispose');
      mesh.userData.size = { width, height };
      placeholders.push(mesh);
      return mesh;
    }),
    font: vi.fn(),
  };
  const ctx = { opacity: uniform(1), space: { outAspect: () => 16 / 9 }, assets };
  /** İlk bekleyen (tür/kimlik) isteği çözer. */
  const settleReq = (kind, id, value, fail = false) => {
    const i = pending.findIndex((p) => p.kind === kind && p.id === id);
    expect(i, `bekleyen ${kind} ${id}`).toBeGreaterThanOrEqual(0);
    const [p] = pending.splice(i, 1);
    if (fail) p.reject(value);
    else p.resolve(value);
  };
  const openTotal = () => [...open.values()].reduce((a, b) => a + b, 0);
  return { ctx, assets, open, openTotal, log, placeholders, resolve: (k, id, v) => settleReq(k, id, v), reject: (k, id, e) => settleReq(k, id, e, true) };
}

const tex = (w = 256, h = 128) => {
  const t = new THREE.Texture();
  vi.spyOn(t, 'dispose');
  return { texture: t, width: w, height: h };
};
function fakeVideo({ paused = false } = {}) {
  return {
    paused,
    playbackRate: 1,
    pause: vi.fn(function pause() { this.paused = true; }),
    play: vi.fn(function play() { this.paused = false; return Promise.resolve(); }),
  };
}
const vid = (v = fakeVideo(), w = 320, h = 180) => ({ texture: new THREE.Texture(), video: v, width: w, height: h });
const boxScene = (sx = 1, sy = 0.6, sz = 0.4, at = [0, 0, 0]) => {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), material);
  mesh.position.set(...at);
  const scene = new THREE.Group();
  scene.add(mesh);
  return { scene, animations: [], material, mesh };
};

/** Operatörü kurar; setParams(tüm anahtarlar) ile başlatır. */
function boot(manifest, over = {}) {
  const k = makeCtx();
  const inst = manifest.create(k.ctx);
  const params = { ...paramDefaults(manifest), ...over };
  inst.setParams(params, new Set(Object.keys(params)));
  return { ...k, inst, params, set: (patch) => { Object.assign(params, patch); inst.setParams({ ...params }, new Set(Object.keys(patch))); } };
}
const rootOf = (inst) => inst.objects[0];
const meshOf = (inst) => rootOf(inst).children.find((o) => o.isMesh && !o.userData.size) ?? null;

// ---------------------------------------------------------------------------------------------------------------------
describe('U-OBJ-8 src değişimi (sahte ctx.assets): image, video, model (K21, K39)', () => {
  const kinds = [
    ['image', image, 'texture', () => tex(), IC],
    ['video', video, 'video', () => vid(), VC],
  ];

  for (const [name, manifest, req, result, C] of kinds) {
    describe(name, () => {
      it(`K21 U-OBJ-8 ${name}: src → istek; bekleme sırasında ne yer tutucu ne nesne; çözülünce nesne görünür, ölçek = yükseklik × en-boy; yer tutucu kalkar`, async () => {
        const t = boot(manifest);
        t.set({ src: a1 });
        expect(t.assets[req]).toHaveBeenCalledWith(a1);
        expect(t.assets[req]).toHaveBeenCalledTimes(1);
        expect(meshOf(t.inst).visible).toBe(false);
        expect(rootOf(t.inst).children.filter((o) => o.userData.placeholder || o.userData.size)).toHaveLength(0); // yükleniyor
        t.resolve(req, a1, result());
        await settle();
        expect(meshOf(t.inst).visible).toBe(true);
        const aspect = name === 'image' ? 256 / 128 : 320 / 180;
        expect(meshOf(t.inst).scale.y).toBeCloseTo(C.defaults.height, 9);
        expect(meshOf(t.inst).scale.x).toBeCloseTo(C.defaults.height * aspect, 9);
        expect(meshOf(t.inst).material.colorNode?.value).toBeTruthy();
        expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(false);
        expect(t.inst.stats()[0].value).toBe('ok');
      });

    });
  }

});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-OBJ-9 video hızı ve model spin birikimi (K22)', () => {
  async function loaded(speed = 1) {
    const t = boot(video, { speed });
    t.set({ src: a1 });
    const v = fakeVideo();
    t.resolve('video', a1, vid(v));
    await settle();
    return { t, v };
  }

  it('K22 U-OBJ-9 video: Hız 0 → duraklat (pause); geri al (Hız 1) → play ve playbackRate 1 — sürer', async () => {
    const { t, v } = await loaded(1);
    expect(v.pause).not.toHaveBeenCalled();
    t.set({ speed: 0 });
    expect(v.pause).toHaveBeenCalledTimes(1);
    expect(v.paused).toBe(true);
    t.set({ speed: 1 });
    expect(v.play).toHaveBeenCalledTimes(1);
    expect(v.paused).toBe(false);
    expect(v.playbackRate).toBe(1);
  });

});

describe('model/fit.js fitUnit (saf)', () => {
  const box = (min, max) => ({ min: { x: min[0], y: min[1], z: min[2] }, max: { x: max[0], y: max[1], z: max[2] } });
  it('K23 yüksekliği 1 birime getiren ölçek (1/sy) ve kutu merkezi', () => {
    const r = fitUnit(box([-0.5, -0.3, -0.2], [0.5, 0.3, 0.2]), MC.minExtent);
    expect(r.ok).toBe(true);
    expect(r.unit).toBeCloseTo(1 / 0.6, 9);
    expect(r.center).toEqual([0, 0, 0]);
    const off = fitUnit(box([1, 2, 3], [3, 6, 4]), MC.minExtent);
    expect(off.unit).toBeCloseTo(0.25, 9);
    expect(off.center).toEqual([2, 4, 3.5]);
  });
});
