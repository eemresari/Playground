// operators-asset.test.js: image, video, model operatörleri (U-OBJ-7..9; K21-K24, K36, K39). Node'da WebGPU olmadan: materyal ve
// geometri kurulur, GPU'ya çizilmez. ctx.assets sahte (sözler elle çözülür): src değişimi, geç gelen söz, release dengesi, hız,
// spin birikimi. Gerçek doku/video/GLB ve piksel ölçümleri e2e'dedir (E72-E85).
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys, operators, operatorList, registryErrors } from '../../src/operators/registry.js';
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
const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });
const ID = (c) => c.repeat(64);
const [a1, b1, c1] = [ID('a'), ID('b'), ID('c')];
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 3) => { for (let i = 0; i < n; i++) await tick(); };
const DEG = Math.PI / 180;

afterEach(() => vi.restoreAllMocks());

// ---------------------------------------------------------------------------------------------------------------------
describe('U-OBJ-7 manifestler, config, sıra (K40)', () => {
  const cases = [['image', image, IC], ['video', video, VC], ['model', model, MC]];

  for (const [name, m] of cases) {
    it(`K40 U-OBJ-7 ${name}: validateManifest geçer, object, opacity tanımlamaz, thumbnail var, kayıtta ve registryErrors boş`, () => {
      expect(validateManifest(m, vopts(name))).toEqual([]);
      expect(m.kind).toBe('object');
      expect(m.params.opacity).toBeUndefined();
      expect(m.thumbnail).toMatch(/<svg/);
      expect(operators.has(name)).toBe(true);
      expect(registryErrors).toEqual([]);
      const temel = Object.values(m.params).filter((p) => p.group === 'temel');
      expect(temel.length).toBeGreaterThanOrEqual(5);
      expect(temel.length).toBeLessThanOrEqual(8);
    });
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

  it('K40 U-OBJ-7 anahtarlar ve varsayılanlar config\'ten (src hariç) birebir', () => {
    expect(Object.keys(image.params)).toEqual(['src', 'x', 'y', 'height', 'rotation']);
    expect(Object.keys(video.params)).toEqual(['src', 'x', 'y', 'height', 'rotation', 'speed']);
    expect(Object.keys(model.params)).toEqual(['src', 'x', 'y', 'size', 'rotX', 'rotY', 'spin', 'light']);
    expect(paramDefaults(image)).toEqual({ ...IC.defaults });
    expect(paramDefaults(video)).toEqual({ ...VC.defaults });
    expect(paramDefaults(model)).toEqual({ ...MC.defaults });
  });

  it('K40 U-OBJ-7 sayı parametrelerinin aralık ve adımları config.ranges\'ten; varsayılan aralık içinde; bağlanabilir (bindable true)', () => {
    for (const [m, C] of [[image, IC], [video, VC], [model, MC]]) {
      for (const [key, spec] of Object.entries(m.params)) {
        if (spec.type !== 'number') continue;
        expect({ min: spec.min, max: spec.max, step: spec.step }, key).toEqual(C.ranges[key]);
        expect(spec.default, key).toBeGreaterThanOrEqual(spec.min);
        expect(spec.default, key).toBeLessThanOrEqual(spec.max);
        expect(spec.bindable, key).toBe(true);
        expect(spec.label, key).toBeTruthy();
      }
    }
    // Hız 0 geçerli (duraklat), Yükseklik/Boyut 0 olamaz (çökme yok)
    expect(VC.ranges.speed.min).toBe(0);
    expect(IC.ranges.height.min).toBeGreaterThan(0);
    expect(MC.ranges.size.min).toBeGreaterThan(0);
  });

  it('K24 U-OBJ-7 ekran dışı uç: Konum X aralığı yatay çıktının dışına çıkabilir (K24: ArrowRight ×50 ile +270 px için yeterli adım)', () => {
    for (const C of [IC, VC, MC]) {
      expect(C.ranges.x.max).toBeGreaterThanOrEqual(1);
      expect(C.ranges.x.step).toBeGreaterThan(0);
      expect(C.ranges.x.step * e2e.assets.thresholds.positionPresses).toBeLessThan(C.ranges.x.max - C.defaults.x); // 50 basış aralık içinde
    }
  });

  it('K40 U-OBJ-7 kütüphane sırası: shape 10 < line 20 < text 30 < image 40 < video 50 < model 60; operatorList sıralı', () => {
    const orders = Object.fromEntries(['shape', 'line', 'text', 'image', 'video', 'model'].map((id) => [id, operators.get(id).order]));
    expect(orders).toEqual({ shape: 10, line: 20, text: 30, image: IC.order, video: VC.order, model: MC.order });
    expect([IC.order, VC.order, MC.order]).toEqual([40, 50, 60]);
    const ids = operatorList.map((m) => m.id);
    expect(ids.indexOf('text')).toBeLessThan(ids.indexOf('image'));
    expect(ids.indexOf('image')).toBeLessThan(ids.indexOf('video'));
    expect(ids.indexOf('video')).toBeLessThan(ids.indexOf('model'));
  });

  it('K40 U-OBJ-7 placeholder en-boy config\'te platformla aynı: Görsel/Video 16/9 = assets.placeholder.aspect; Model kare', () => {
    expect(IC.placeholderAspect).toBeCloseTo(A.placeholder.aspect, 9);
    expect(VC.placeholderAspect).toBeCloseTo(A.placeholder.aspect, 9);
    expect(MC.placeholderAspect).toBe(1);
  });

  it('K40 U-OBJ-7 model: ışık config\'te (yön + yarıküre), sahne geneli ışık yok (oranlar pozitif); minExtent pozitif', () => {
    expect(MC.lights.directional.ratio).toBeGreaterThan(0);
    expect(MC.lights.hemisphere.ratio).toBeGreaterThan(0);
    expect(MC.lights.directional.position).toHaveLength(3);
    expect(MC.minExtent).toBeGreaterThan(0);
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
const sizeOfPlaceholder = (t) => t.placeholders.at(-1)?.userData.size;
const warnSpy = () => vi.spyOn(console, 'warn').mockImplementation(() => {});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-OBJ-8 src değişimi (sahte ctx.assets): image, video, model (K21, K39)', () => {
  const kinds = [
    ['image', image, 'texture', () => tex(), IC],
    ['video', video, 'video', () => vid(), VC],
  ];

  for (const [name, manifest, req, result, C] of kinds) {
    describe(name, () => {
      it(`K21 U-OBJ-8 ${name}: src "" → yer tutucu (genişlik = yükseklik × en-boy), nesne gizli; ctx.assets.${req} çağrılmaz`, () => {
        const t = boot(manifest);
        expect(t.assets[req]).not.toHaveBeenCalled();
        expect(t.assets.placeholder).toHaveBeenCalledTimes(1);
        expect(sizeOfPlaceholder(t).height).toBeCloseTo(C.defaults.height, 9);
        expect(sizeOfPlaceholder(t).width).toBeCloseTo(C.defaults.height * C.placeholderAspect, 9);
        expect(rootOf(t.inst).children).toContain(t.placeholders[0]);
        expect(meshOf(t.inst).visible).toBe(false);
        expect(t.inst.objects).toHaveLength(1);
      });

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

      it(`K39 U-OBJ-8 ${name}: hızlı src değişimi A → B: A release edilir, B istenir; GEÇ gelen A sonucu yok sayılır (nesne A\'yı göstermez), B gelince B kullanılır`, async () => {
        const t = boot(manifest);
        t.set({ src: a1 });
        t.set({ src: b1 });
        expect(t.log).toEqual([[req, a1], ['release', a1], [req, b1]]);
        const late = result();
        t.resolve(req, a1, late); // geç gelen eski söz
        await settle();
        expect(meshOf(t.inst).visible).toBe(false);
        expect(meshOf(t.inst).material.colorNode).toBeNull();
        const fresh = result();
        t.resolve(req, b1, fresh);
        await settle();
        expect(meshOf(t.inst).visible).toBe(true);
        expect(meshOf(t.inst).material.colorNode.value).toBe(fresh.texture);
        expect(meshOf(t.inst).material.colorNode.value).not.toBe(late.texture);
      });

      it(`K39 U-OBJ-8 ${name}: geç gelen ESKİ HATA da yok sayılır (yer tutucu çıkmaz, uyarı yok)`, async () => {
        const warn = warnSpy();
        const t = boot(manifest);
        t.set({ src: a1 });
        t.set({ src: b1 });
        t.reject(req, a1, new Error('eski hata'));
        await settle();
        expect(warn).not.toHaveBeenCalled();
        expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(false);
        t.resolve(req, b1, result());
        await settle();
        expect(meshOf(t.inst).visible).toBe(true);
      });

      it(`K39 U-OBJ-8 ${name}: yüklüyken src "" → release(eski), yer tutucu geri gelir, nesne gizlenir; açık istek 0`, async () => {
        const t = boot(manifest);
        t.set({ src: a1 });
        t.resolve(req, a1, result());
        await settle();
        t.set({ src: '' });
        expect(t.assets.release).toHaveBeenCalledWith(a1);
        expect(meshOf(t.inst).visible).toBe(false);
        expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(true);
        expect(t.openTotal()).toBe(0);
        expect(t.inst.stats()[0].value).toBe('yer tutucu');
      });

      it(`K30 U-OBJ-8 ${name}: yükleme hatası → yer tutucu, nesne gizli, bir uyarı (konsol hatası değil); sonraki geçerli src yeniden dener ve çalışır`, async () => {
        const warn = warnSpy();
        const err = vi.spyOn(console, 'error').mockImplementation(() => {});
        const t = boot(manifest);
        t.set({ src: a1 });
        t.reject(req, a1, new Error('Görsel açılamadı'));
        await settle();
        expect(warn).toHaveBeenCalledTimes(1);
        expect(err).not.toHaveBeenCalled();
        expect(meshOf(t.inst).visible).toBe(false);
        expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(true);
        t.set({ src: b1 });
        expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(false); // yükleniyor
        t.resolve(req, b1, result());
        await settle();
        expect(meshOf(t.inst).visible).toBe(true);
      });

      it(`K28 K39 U-OBJ-8 ${name}: BAŞARISIZ istek de release edilir (denge): hata sonrası src "" / yeni src'de açık istek kalmaz [ctx.assets sözleşmesi: her istek release ile kapanır; sarmalayıcı kalıcı durumu bırakma anında kurar]`, async () => {
        warnSpy();
        const t = boot(manifest);
        t.set({ src: a1 });
        t.reject(req, a1, new Error('eksik'));
        await settle();
        t.set({ src: '' });
        expect(t.openTotal(), 'src "" sonrası açık istek').toBe(0);
        t.set({ src: b1 });
        t.reject(req, b1, new Error('eksik'));
        await settle();
        t.set({ src: c1 });
        expect(t.open.get(b1) ?? 0, 'B başarısız, sonra C: B bırakılmalı').toBe(0);
      });

      it(`K39 U-OBJ-8 ${name}: x/y/yükseklik/dönüş değişimi YENİDEN YÜKLEME yapmaz; konum, ölçek ve döndürme uygulanır`, async () => {
        const t = boot(manifest);
        t.set({ src: a1 });
        t.resolve(req, a1, result());
        await settle();
        t.set({ x: 0.5, y: -0.25, rotation: 90, height: 0.5 });
        expect(t.assets[req]).toHaveBeenCalledTimes(1);
        expect(rootOf(t.inst).position.x).toBeCloseTo(0.5, 9);
        expect(rootOf(t.inst).position.y).toBeCloseTo(-0.25, 9);
        expect(rootOf(t.inst).rotation.z).toBeCloseTo(Math.PI / 2, 9);
        expect(meshOf(t.inst).scale.y).toBeCloseTo(0.5, 9);
        expect(meshOf(t.inst).scale.x / meshOf(t.inst).scale.y).toBeCloseTo(name === 'image' ? 2 : 320 / 180, 9);
        expect(t.assets.release).not.toHaveBeenCalled();
      });

      it(`K21 U-OBJ-8 ${name}: yer tutucu yükseklik değişince yeni boyutla yeniden kurulur (eskisi dispose); aynı boyutta yeniden kurulmaz`, () => {
        const t = boot(manifest);
        const first = t.placeholders[0];
        t.set({ height: 1 }); // aynı
        expect(t.assets.placeholder).toHaveBeenCalledTimes(1);
        t.set({ height: 0.5 });
        expect(t.assets.placeholder).toHaveBeenCalledTimes(2);
        expect(first.geometry.dispose).toHaveBeenCalled();
        expect(first.material.dispose).toHaveBeenCalled();
        expect(first.parent).toBeNull();
        expect(sizeOfPlaceholder(t).height).toBeCloseTo(0.5, 9);
        expect(sizeOfPlaceholder(t).width).toBeCloseTo(0.5 * C.placeholderAspect, 9);
      });

      it(`K39 U-OBJ-8 ${name}: dispose → release(tutulan), yer tutucu/geometri/materyal bırakılır; dispose sonrası gelen söz yok sayılır (atmaz, uyarı yok); doku operatör tarafından DISPOSE EDİLMEZ`, async () => {
        const warn = warnSpy();
        const t = boot(manifest);
        t.set({ src: a1 });
        const mesh = meshOf(t.inst);
        vi.spyOn(mesh.geometry, 'dispose');
        vi.spyOn(mesh.material, 'dispose');
        t.inst.dispose();
        expect(t.assets.release).toHaveBeenCalledWith(a1);
        expect(t.openTotal()).toBe(0);
        expect(mesh.geometry.dispose).toHaveBeenCalled();
        expect(mesh.material.dispose).toHaveBeenCalled();
        const res = result();
        t.resolve(req, a1, res);
        await settle();
        expect(mesh.visible).toBe(false);
        expect(warn).not.toHaveBeenCalled();
        if (res.texture.dispose.mock) expect(res.texture.dispose).not.toHaveBeenCalled();
        // yer tutuculu dispose
        const t2 = boot(manifest);
        const ph = t2.placeholders[0];
        t2.inst.dispose();
        expect(ph.geometry.dispose).toHaveBeenCalled();
        expect(t2.assets.release).not.toHaveBeenCalled(); // tutulan yok
      });

      it(`K21 K24 U-OBJ-8 ${name}: materyal şeffaf ve opaklığı ctx.opacity düğümü; derinlik testi/yazımı kapalı (katman sırası)`, () => {
        const t = boot(manifest);
        const m = meshOf(t.inst).material;
        expect(m.transparent).toBe(true);
        expect(m.opacityNode).toBe(t.ctx.opacity);
        expect(m.depthTest).toBe(false);
        expect(m.depthWrite).toBe(false);
        expect(meshOf(t.inst).frustumCulled).toBe(false);
      });
    });
  }

  describe('model', () => {
    const gltf = (s = boxScene()) => ({ scene: s.scene, animations: [], s });

    it('K21 U-OBJ-8 model: src "" → kare yer tutucu (size × size), model grubu gizli; gltf çağrılmaz', () => {
      const t = boot(model);
      expect(t.assets.gltf).not.toHaveBeenCalled();
      expect(sizeOfPlaceholder(t)).toEqual({ width: MC.defaults.size, height: MC.defaults.size });
      const rot = rootOf(t.inst).children.find((o) => !o.userData.size);
      expect(rot.visible).toBe(false);
    });

    it('K23 U-OBJ-8 model: çözülünce modeli size yüksekliğine ölçekler (1/0,6 × size), merkezi orijine alır, görünür; materyallere yalnız-bu-modele ışık düğümü, şeffaf, opaklık = ctx.opacity', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      const g = gltf(boxScene(1, 0.6, 0.4, [2, 3, -1])); // merkezden uzak
      t.resolve('gltf', a1, g);
      await settle();
      const rot = rootOf(t.inst).children[0];
      const fit = rot.children[0];
      const holder = fit.children[0];
      expect(rot.visible).toBe(true);
      expect(fit.scale.x).toBeCloseTo(MC.defaults.size / 0.6, 6);
      expect(fit.scale.y).toBeCloseTo(MC.defaults.size / 0.6, 6);
      expect(holder.position.x).toBeCloseTo(-2, 6);
      expect(holder.position.y).toBeCloseTo(-3, 6);
      expect(holder.position.z).toBeCloseTo(1, 6);
      expect(holder.children).toContain(g.scene);
      expect(g.s.material.lightsNode).toBeTruthy();
      expect(g.s.material.transparent).toBe(true);
      expect(g.s.material.opacityNode).toBe(t.ctx.opacity);
      expect(g.s.mesh.frustumCulled).toBe(false);
      // yer tutucu kalkar
      expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(false);
      // size değişimi yeniden yükleme yapmaz
      t.set({ size: 0.5 });
      expect(fit.scale.y).toBeCloseTo(0.5 / 0.6, 6);
      expect(t.assets.gltf).toHaveBeenCalledTimes(1);
    });

    it('K23 U-OBJ-8 model: ctx.assets zaten opaklık çarpmışsa (opacityNode dolu) üzerine yazılmaz', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      const g = gltf();
      const own = uniform(0.3);
      g.s.material.opacityNode = own;
      t.resolve('gltf', a1, g);
      await settle();
      expect(g.s.material.opacityNode).toBe(own);
    });

    it('K36 U-OBJ-8 model: ışıklar SAHNEYE EKLENMEZ (sahne geneli ışık yok): nesne ağacında Light yok', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      t.resolve('gltf', a1, gltf());
      await settle();
      let lights = 0;
      rootOf(t.inst).traverse((o) => { if (o.isLight) lights++; });
      expect(lights).toBe(0);
    });

    it('K39 U-OBJ-8 model: hızlı src değişimi — geç gelen eski GLB yok sayılır (sahneye eklenmez), yenisi kullanılır; eski release edilir', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      t.set({ src: b1 });
      expect(t.log).toEqual([['gltf', a1], ['release', a1], ['gltf', b1]]);
      const old = gltf();
      t.resolve('gltf', a1, old);
      await settle();
      const holder = rootOf(t.inst).children[0].children[0].children[0];
      expect(holder.children).not.toContain(old.scene);
      const fresh = gltf();
      t.resolve('gltf', b1, fresh);
      await settle();
      expect(holder.children).toContain(fresh.scene);
      expect(holder.children).not.toContain(old.scene);
    });

    it('K39 U-OBJ-8 model: src değişince/"" olunca eski model sahneden çıkar, klon materyalleri dispose edilir; geometri/doku (paylaşımlı) operatörce DOKUNULMAZ', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      const g = gltf();
      vi.spyOn(g.s.material, 'dispose');
      vi.spyOn(g.s.mesh.geometry, 'dispose');
      t.resolve('gltf', a1, g);
      await settle();
      t.set({ src: '' });
      expect(g.s.material.dispose).toHaveBeenCalled();
      expect(g.s.mesh.geometry.dispose).not.toHaveBeenCalled();
      expect(g.scene.parent).toBeNull();
      expect(t.openTotal()).toBe(0);
      expect(sizeOfPlaceholder(t)).toBeTruthy();
    });

    it('K30 U-OBJ-8 model: boş model (sınırlayıcı kutu yok) → yer tutucu + uyarı; çözülemeyen GLB (söz ret) → yer tutucu', async () => {
      const warn = warnSpy();
      const t = boot(model);
      t.set({ src: a1 });
      t.resolve('gltf', a1, { scene: new THREE.Group(), animations: [] }); // boş
      await settle();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(true);
      expect(rootOf(t.inst).children.find((o) => !o.userData.size).visible).toBe(false);
      t.set({ src: b1 });
      t.reject('gltf', b1, new Error('GLB açılamadı'));
      await settle();
      expect(warn).toHaveBeenCalledTimes(2);
      expect(rootOf(t.inst).children.some((o) => o.userData.size)).toBe(true);
    });

    it('K28 K39 U-OBJ-8 model: başarısız istek de release edilir (denge): hata sonrası src "" → açık istek 0', async () => {
      warnSpy();
      const t = boot(model);
      t.set({ src: a1 });
      t.reject('gltf', a1, new Error('eksik'));
      await settle();
      t.set({ src: '' });
      expect(t.openTotal()).toBe(0);
    });

    it('K39 U-OBJ-8 model: dispose → release, model ve yer tutucu bırakılır, dispose sonrası gelen söz yok sayılır', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      t.inst.dispose();
      expect(t.assets.release).toHaveBeenCalledWith(a1);
      const g = gltf();
      t.resolve('gltf', a1, g);
      await settle();
      expect(g.scene.parent).toBeNull();
      expect(t.openTotal()).toBe(0);
    });

    it('K24 U-OBJ-8 model: x/y/rotX/rotY değişimi konum ve dönüşü uygular (derece → radyan), yeniden yükleme yok', async () => {
      const t = boot(model);
      t.set({ src: a1 });
      t.resolve('gltf', a1, gltf());
      await settle();
      t.set({ x: 0.4, y: -0.2, rotX: 30, rotY: 90 });
      const rot = rootOf(t.inst).children[0];
      expect(rootOf(t.inst).position.x).toBeCloseTo(0.4, 9);
      expect(rootOf(t.inst).position.y).toBeCloseTo(-0.2, 9);
      expect(rot.rotation.x).toBeCloseTo(30 * DEG, 9);
      expect(rot.rotation.y).toBeCloseTo(90 * DEG, 9);
      expect(t.assets.gltf).toHaveBeenCalledTimes(1);
    });
  });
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

  it('K22 U-OBJ-9 video: Hız 2 → playbackRate 2 (oynuyorsa play yeniden çağrılmaz); 0,5 ve 4 uç değerler', async () => {
    const { t, v } = await loaded(1);
    t.set({ speed: 2 });
    expect(v.playbackRate).toBe(2);
    expect(v.play).not.toHaveBeenCalled();
    t.set({ speed: 0.5 });
    expect(v.playbackRate).toBe(0.5);
    t.set({ speed: VC.ranges.speed.max });
    expect(v.playbackRate).toBe(VC.ranges.speed.max);
  });

  it('K22 U-OBJ-9 video: yükleme tamamlanmadan verilen Hız 0, video gelince uygulanır (duraklatılmış başlar); gelen hız playbackRate olur', async () => {
    const t = boot(video, { speed: 0, src: a1 });
    const v = fakeVideo();
    t.resolve('video', a1, vid(v));
    await settle();
    expect(v.pause).toHaveBeenCalledTimes(1);
    const t2 = boot(video, { speed: 2, src: b1 });
    const v2 = fakeVideo();
    t2.resolve('video', b1, vid(v2));
    await settle();
    expect(v2.playbackRate).toBe(2);
  });

  it('K22 U-OBJ-9 video: speed negatif/0 → duraklat; play() reddi (otomatik oynatma engeli) sessizce geçilir, atmaz', async () => {
    const { t, v } = await loaded(1);
    t.set({ speed: 0 });
    v.play = vi.fn(() => Promise.reject(new Error('NotAllowedError')));
    t.set({ speed: 1 });
    await settle();
    expect(v.play).toHaveBeenCalledTimes(1); // reddedildi; yakalanmamış söz yok (vitest unhandled rejection raporlamaz)
  });

  it('K22 U-OBJ-9 video: src değişince eski video referansı bırakılır (yeni src yüklenirken hız değişimi eski videoya dokunmaz)', async () => {
    const { t, v } = await loaded(1);
    t.set({ src: b1 });
    t.set({ speed: 0 });
    expect(v.pause).not.toHaveBeenCalled();
  });

  it('K22 U-OBJ-9 video: dispose sonrası hız değişimi eski videoya dokunmaz', async () => {
    const { t, v } = await loaded(1);
    t.inst.dispose();
    t.inst.setParams({ ...t.params, speed: 0 }, new Set(['speed']));
    expect(v.pause).not.toHaveBeenCalled();
  });

  describe('model spin birikimi (dt ile)', () => {
    async function spinning(over = {}) {
      const t = boot(model, over);
      t.set({ src: a1 });
      t.resolve('gltf', a1, { scene: boxScene().scene, animations: [] });
      await settle();
      const rot = rootOf(t.inst).children[0];
      return { t, rot };
    }

    it('K24 U-OBJ-9 spin 90 °/sn, dt 0,5 × 2 → +90° (rotation.y = π/2); dt bölünmesinden bağımsız (1/60 × 60 ≈ 0,25 × 4 ≈ 1 × 1)', async () => {
      const total = async (steps, dt) => {
        const { t, rot } = await spinning({ spin: 90 });
        for (let i = 0; i < steps; i++) t.inst.update({ dt });
        return rot.rotation.y;
      };
      expect(await total(2, 0.5)).toBeCloseTo(Math.PI / 2, 9);
      expect(await total(4, 0.25)).toBeCloseTo(Math.PI / 2, 9);
      expect(await total(1, 1)).toBeCloseTo(Math.PI / 2, 9);
      expect(await total(60, 1 / 60)).toBeCloseTo(Math.PI / 2, 9);
      expect(await total(7, 1 / 7)).toBeCloseTo(Math.PI / 2, 9);
    });

    it('K24 U-OBJ-9 rotY + spin: rotation.y = rotY·DEG + birikim; rotY değişimi birikimi sıfırlamaz', async () => {
      const { t, rot } = await spinning({ spin: 60, rotY: 30 });
      t.inst.update({ dt: 1 });
      expect(rot.rotation.y).toBeCloseTo(30 * DEG + 60 * DEG, 9);
      t.set({ rotY: -90 });
      expect(rot.rotation.y).toBeCloseTo(-90 * DEG + 60 * DEG, 9);
      t.inst.update({ dt: 1 });
      expect(rot.rotation.y).toBeCloseTo(-90 * DEG + 120 * DEG, 9);
    });

    it('K24 U-OBJ-9 spin 0 → birikim yok (dt ne olursa); negatif spin ters yönde; spin sonradan sıfırlanınca durur ama birikim korunur', async () => {
      const a = await spinning({ spin: 0 });
      a.t.inst.update({ dt: 5 });
      expect(a.rot.rotation.y).toBe(0);
      const b = await spinning({ spin: -90 });
      b.t.inst.update({ dt: 1 });
      expect(b.rot.rotation.y).toBeCloseTo(-Math.PI / 2, 9);
      b.t.set({ spin: 0 });
      b.t.inst.update({ dt: 10 });
      expect(b.rot.rotation.y).toBeCloseTo(-Math.PI / 2, 9);
    });

    it('K24 U-OBJ-9 birikim 2π\'ye sarılır (büyük dt\'de sayısal büyüme yok): 180 °/sn × 3 sn = 540° ≡ 180°', async () => {
      const { t, rot } = await spinning({ spin: 180 });
      for (let i = 0; i < 3; i++) t.inst.update({ dt: 1 });
      expect(rot.rotation.y).toBeCloseTo(Math.PI, 9);
      for (let i = 0; i < 1000; i++) t.inst.update({ dt: 1 });
      expect(Math.abs(rot.rotation.y)).toBeLessThanOrEqual(Math.PI * 2 + 1e-9);
    });

    it('K24 U-OBJ-9 model yüklenmeden (yer tutucu) update birikim üretmez: yüklenince dönüş 0\'dan başlar', async () => {
      const t = boot(model, { spin: 90 });
      for (let i = 0; i < 10; i++) t.inst.update({ dt: 1 });
      t.set({ src: a1 });
      t.resolve('gltf', a1, { scene: boxScene().scene, animations: [] });
      await settle();
      expect(rootOf(t.inst).children[0].rotation.y).toBe(0);
      t.inst.update({ dt: 1 });
      expect(rootOf(t.inst).children[0].rotation.y).toBeCloseTo(Math.PI / 2, 9);
    });

    it('K24 U-OBJ-9 yeni model yüklenince (src değişimi) birikim sürer (sıfırlanmaz)', async () => {
      const { t, rot } = await spinning({ spin: 90 });
      t.inst.update({ dt: 1 });
      t.set({ src: b1 });
      t.resolve('gltf', b1, { scene: boxScene().scene, animations: [] });
      await settle();
      expect(rot.rotation.y).toBeCloseTo(Math.PI / 2, 9);
    });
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
  it('K23 yükseklik ~0 ise en büyük yatay kenar (x, z) kullanılır; hepsi ~0 / null / NaN / Infinity → ok:false', () => {
    const flat = fitUnit(box([0, 0, 0], [4, 0, 2]), MC.minExtent);
    expect(flat.ok).toBe(true);
    expect(flat.unit).toBeCloseTo(0.25, 9);
    expect(fitUnit(box([0, 0, 0], [MC.minExtent / 2, MC.minExtent / 2, MC.minExtent / 2]), MC.minExtent).ok).toBe(false);
    expect(fitUnit(null, MC.minExtent)).toEqual({ ok: false, unit: 1, center: [0, 0, 0] });
    expect(fitUnit(box([0, 0, 0], [NaN, 1, 1]), MC.minExtent).ok).toBe(false);
    expect(fitUnit(box([-Infinity, 0, 0], [1, 1, 1]), MC.minExtent).ok).toBe(false);
    expect(fitUnit(undefined, MC.minExtent).ok).toBe(false);
  });
});
