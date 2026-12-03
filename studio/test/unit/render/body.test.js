// body.test.js: gövde katmanı (F8 T11; U-BODY-1..6, K13) ve saf eşlemeler. Node'da WebGPU'suz: TSL grafiği kurulur, çizilmez.
// Sahte maske/dist/kalibrasyon enjekte edilir; saat ve yükleyiciler sahte (deterministik). GPU piksel doğrulaması e2e'dedir (E86, E101).
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { float, uniform } from 'three/tsl';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { createBody, applyHomography, maskToWorldPoint, ellipseContains, isStale } from '../../../src/core/render/body.js';
import { config as platformConfig } from '../../../src/config.js';
import { config, rng, fixedNow } from '../core/fixtures.js';

function makeMask(w = 4, h = 2, version = 1) {
  return { width: w, height: h, cpu: new Float32Array(w * h).fill(0.5), version, bbox: { empty: true }, hasMask: true };
}
function makeDist(w = 4, h = 2) {
  return { width: w, height: h, bytes: new Uint8Array(w * h), outBytes: new Uint8Array(w * h), scale: 0.5, update: vi.fn() };
}
function makeBody(over = {}) {
  const program = { scene: new THREE.Scene(), outAspect: 16 / 9 };
  const clock = { t: 0 };
  const notify = vi.fn();
  const mask = over.mask ?? makeMask();
  const dist = over.dist ?? makeDist();
  const body = createBody({
    config: platformConfig,
    program,
    mask,
    dist,
    inputs: over.inputs ?? {},
    calibration: over.calibration,
    notify,
    clock: () => clock.t,
    loaders: { schedule: (fn) => fn && 0, cancel: () => {}, ...over.loaders },
    baseUrl: '/b/',
  });
  return { body, program, clock, notify, mask, dist };
}
const light = () => ({ light: float(1) });

describe('U-BODY saf eşlemeler', () => {
  it('U-BODY-5 applyHomography: birim matris özdeş; ölçek 0,5 + öteleme; w ≤ 0 işaretlenir (tolerans 1e-12)', () => {
    const o = applyHomography([1, 0, 0, 0, 1, 0, 0, 0, 1], 0.3, 0.7);
    expect(o.x).toBeCloseTo(0.3, 12);
    expect(o.y).toBeCloseTo(0.7, 12);
    const s = applyHomography([0.5, 0, 0.25, 0, 0.5, 0.25, 0, 0, 1], 1, 1);
    expect(s.x).toBeCloseTo(0.75, 12);
    expect(s.y).toBeCloseTo(0.75, 12);
    expect(applyHomography([1, 0, 0, 0, 1, 0, 0, 0, -1], 0.5, 0.5).w).toBeLessThan(0);
  });

  it('U-BODY-5 maskToWorldPoint: birim H, en-boy 2: (0,5;0,5)→(0,0), (0,0)→(-2,1), (1,1)→(2,-1); arkadaki nokta false', () => {
    const I = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    const out = { x: 9, y: 9 };
    expect(maskToWorldPoint(I, 2, 0.5, 0.5, out)).toBe(true);
    expect(out.x).toBeCloseTo(0, 12);
    expect(out.y).toBeCloseTo(0, 12);
    maskToWorldPoint(I, 2, 0, 0, out);
    expect([out.x, out.y]).toEqual([-2, 1]);
    maskToWorldPoint(I, 2, 1, 1, out);
    expect([out.x, out.y]).toEqual([2, -1]);
    expect(maskToWorldPoint([1, 0, 0, 0, 1, 0, 0, 0, -1], 2, 0.5, 0.5, out)).toBe(false);
  });

  it('U-BODY-5 ellipseContains: en-boy düzeltmeli içeride/dışarıda, pay, geçersiz elips false', () => {
    const e = { cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.2 };
    expect(ellipseContains(e, 0.5, 0.5, 2)).toBe(true);
    expect(ellipseContains(e, 0.5 + 0.04, 0.5, 2)).toBe(true); // (0.04*2)/0.1 = 0.8
    expect(ellipseContains(e, 0.5 + 0.06, 0.5, 2)).toBe(false); // 1.2
    expect(ellipseContains(e, 0.5 + 0.06, 0.5, 2, 0.5)).toBe(true); // pay: sınır 1.5
    expect(ellipseContains(null, 0.5, 0.5, 2)).toBe(false);
    expect(ellipseContains({ cx: 0, cy: 0, rx: 0, ry: 1 }, 0, 0, 1)).toBe(false);
  });

  it('U-BODY-4 isStale: eşik aşılınca true; hiç kare yok (null) bayat değil; NaN bayat değil', () => {
    expect(isStale(1000, 400, 500)).toBe(true);
    expect(isStale(1000, 500, 500)).toBe(false);
    expect(isStale(1000, null, 500)).toBe(false);
    expect(isStale(1000, NaN, 500)).toBe(false);
  });
});

describe('U-BODY-1/2 gövde quad yeniden derleme sayacı (K13)', () => {
  it('U-BODY-1 K13 beden ışığı eklenince derlenir ve quad sahnede; hiç ışık yokken quad sahnede değil', () => {
    const { body, program } = makeBody();
    expect(program.scene.children).toHaveLength(0);
    expect(body.stats()).toMatchObject({ rebuilds: 0, attached: false });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    expect(body.stats()).toMatchObject({ rebuilds: 1, attached: true, lights: 1 });
    expect(program.scene.children).toContain(body.quad);
    expect(body.quad.renderOrder).toBeLessThan(0); // her düğüm grubunun altında
  });

  it('U-BODY-2 K13 opaklık düğümü değişimi/aynı küme derlemez; yeni kimlik, silme, enabled (listeden çıkma) derler', () => {
    const { body, program } = makeBody();
    const l = light();
    body.setNodes([{ id: 'a', ...l, opacity: uniform(1) }]);
    body.setNodes([{ id: 'a', ...l, opacity: uniform(0.2) }]); // opaklık farklı düğüm, aynı ışık
    expect(body.stats().rebuilds).toBe(1);
    const l2 = light();
    body.setNodes([{ id: 'a', ...l, opacity: uniform(1) }, { id: 'b', ...l2, opacity: uniform(1) }]);
    expect(body.stats().rebuilds).toBe(2);
    body.setNodes([{ id: 'a', ...l, opacity: uniform(1) }]); // b silindi / enabled=false
    expect(body.stats().rebuilds).toBe(3);
    body.setNodes([]);
    expect(body.stats()).toMatchObject({ rebuilds: 3, attached: false, nodes: 0 });
    expect(program.scene.children).not.toContain(body.quad);
    body.setNodes([{ id: 'a', ...l, opacity: uniform(1) }]); // yeniden etkinleştir
    expect(body.stats().rebuilds).toBe(4);
    expect(program.scene.children).toContain(body.quad);
  });

  it('U-BODY-2 yalnız parçacık düğümü (light yok): active true ama quad kurulmaz', () => {
    const { body, program } = makeBody();
    body.setNodes([{ id: 'p', light: null, opacity: uniform(1) }]);
    expect(body.active).toBe(true);
    expect(body.stats()).toMatchObject({ rebuilds: 0, lights: 0, attached: false });
    expect(program.scene.children).toHaveLength(0);
  });
});

describe('U-BODY-3 bayat vision ve CPU işi', () => {
  it('U-BODY-3 beden düğümü yokken update CPU/GPU işi yapmaz (dist.update çağrılmaz, active false)', () => {
    const { body, dist } = makeBody();
    body.update({ outAspect: 2 });
    expect(body.active).toBe(false);
    expect(dist.update).not.toHaveBeenCalled();
  });

  it('U-BODY-3 K5 bayat → gain 0 + tek uyarı; kareler dönünce gain 1, sonraki kesintide yeniden uyarı (sahte saat)', () => {
    const inputs = { lastFrameAt: () => last };
    let last = 0;
    const { body, clock, notify, dist } = makeBody({ inputs });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    clock.t = 100;
    last = 90;
    body.update();
    expect(body.stale).toBe(false);
    expect(body.uniforms.gain.value).toBe(1);
    expect(dist.update).toHaveBeenCalledTimes(1); // yeni maske sürümü → uzaklık alanı güncellendi
    const staleMs = platformConfig.safety.vision.staleMs;
    clock.t = 90 + staleMs + 1;
    body.update();
    body.update();
    expect(body.stale).toBe(true);
    expect(body.uniforms.gain.value).toBe(0);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][0]).toBe('warn');
    last = clock.t; // kare akışı döndü
    body.update();
    expect(body.stale).toBe(false);
    expect(body.uniforms.gain.value).toBe(1);
    clock.t += staleMs + 1;
    body.update();
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('U-BODY-3 hiç kare yok (lastFrameAt null) bayat sayılmaz; düğüm yoksa bayatlıkta uyarı yok', () => {
    const { body, clock, notify } = makeBody({ inputs: { lastFrameAt: () => null } });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    clock.t = 1e9;
    body.update();
    expect(body.stale).toBe(false);
    const other = makeBody({ inputs: { lastFrameAt: () => 0 } });
    other.clock.t = 1e9;
    other.body.update();
    expect(other.body.stale).toBe(true);
    expect(other.notify).not.toHaveBeenCalled();
    expect(notify).not.toHaveBeenCalled();
  });

  it('U-BODY-3 update kalibrasyon H\'sini uniform\'lara yazar (ölçek 0,5 + öteleme) ve maske doku düğümünü günceller', () => {
    const Heff = [0.5, 0, 0.25, 0, 0.5, 0.25, 0, 0, 1];
    const { body } = makeBody({ calibration: { Heff, HinvEff: [2, 0, -0.5, 0, 2, -0.5, 0, 0, 1] } });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    body.update({ outAspect: 2 });
    expect(body.uniforms.H0.value.toArray()).toEqual([0.5, 0, 0.25]);
    expect(body.uniforms.H1.value.toArray()).toEqual([0, 0.5, 0.25]);
    expect(body.uniforms.H2.value.toArray()).toEqual([0, 0, 1]);
    expect(body.quad.scale.x).toBe(2);
    const o = { x: 0, y: 0 };
    expect(body.maskToWorld(0.5, 0.5, o)).toBe(true); // Hinv(0.5,0.5) = (0.5,0.5) → dünya (0,0)
    expect(o.x).toBeCloseTo(0, 12);
    expect(o.y).toBeCloseTo(0, 12);
  });
});

describe('U-BODY-4 ctx.body anahtarları ve donmuşluk', () => {
  it('U-BODY-4 ctx donmuş; beklenen anahtarlar var; kısma/güvenlik/gain anahtarı yok; yazma reddedilir', () => {
    const { body } = makeBody();
    const keys = Object.keys(body.ctx);
    for (const k of ['maskUV', 'maskTex', 'distTex', 'mask', 'maskLo', 'maskHi', 'camAspect', 'time', 'store', 'dist', 'perlin',
      'maskToWorld', 'maskDirToWorld', 'snapToEdge', 'faceContains', 'maskThreshold', 'camAspectValue', 'outAspect']) {
      expect(keys, k).toContain(k);
    }
    expect(keys.filter((k) => /dim|gain|safety|face(?!Contains)|stale/i.test(k))).toEqual([]);
    expect(Object.isFrozen(body.ctx)).toBe(true);
    expect(Object.isFrozen(body.builtin)).toBe(true);
    expect(() => { body.ctx.mask = 1; }).toThrow(TypeError);
    expect(() => { body.ctx.gain = 1; }).toThrow(TypeError);
  });

  it('U-BODY-4 camAspectValue: girdiden, yoksa/geçersizse config kamera oranı; faceContains varsayılan payı spawnMargin', () => {
    const def = platformConfig.inputs.camera.width / platformConfig.inputs.camera.height;
    expect(makeBody().body.ctx.camAspectValue()).toBeCloseTo(def, 12);
    expect(makeBody({ inputs: { camAspect: () => 2 } }).body.ctx.camAspectValue()).toBe(2);
    expect(makeBody({ inputs: { camAspect: () => NaN } }).body.ctx.camAspectValue()).toBeCloseTo(def, 12);
    const e = { cx: 0.5, cy: 0.5, rx: 0.1, ry: 0.1 };
    const { body } = makeBody({ inputs: { camAspect: () => 1, faceEllipse: () => e } });
    expect(body.ctx.faceContains(0.5, 0.5)).toBe(true);
    expect(body.ctx.faceContains(0.7, 0.5)).toBe(false);
    expect(makeBody().body.ctx.faceContains(0.5, 0.5)).toBe(false); // elips yok
  });

  it('U-BODY-4 perlin: başarıda donmuş ve ctx\'te; hatada reddetmez, tek uyarı, perlin null', async () => {
    const ok = makeBody({ loaders: { perlin: async (url) => ({ texture: new THREE.Texture(), cpu: { url } }) } });
    expect(ok.body.ctx.perlin).toBeNull();
    await ok.body.load();
    await ok.body.load();
    expect(Object.isFrozen(ok.body.ctx.perlin)).toBe(true);
    expect(ok.body.ctx.perlin.cpu.url).toBe('/b/textures/perlin.webp');
    const bad = makeBody({ loaders: { perlin: async () => { throw new Error('yok'); } } });
    await expect(bad.body.load()).resolves.toBeUndefined();
    expect(bad.body.ctx.perlin).toBeNull();
    expect(bad.notify).toHaveBeenCalledTimes(1);
  });

  it('U-BODY-4 builtin: ad doğrulanır (yol/URL reddedilir), URL taban + klasörden; model yükleyicisi yoksa hata', async () => {
    const texture = vi.fn(async (url, repeat) => ({ url, repeat }));
    const gltf = vi.fn(async (url) => ({ url }));
    const { body } = makeBody({ loaders: { texture, gltf } });
    await expect(body.builtin.texture('a.webp', { repeat: true })).resolves.toEqual({ url: '/b/textures/a.webp', repeat: true });
    await expect(body.builtin.gltf('m.glb')).resolves.toEqual({ url: '/b/models/m.glb' });
    for (const bad of ['../x.glb', 'a/b.glb', 'http://x/y', '', 5]) {
      await expect(body.builtin.texture(bad), String(bad)).rejects.toThrow(TypeError);
    }
    const none = makeBody();
    await expect(none.body.builtin.gltf('m.glb')).rejects.toThrow(/yükleyici/);
  });

  it('U-BODY-4 dispose: quad sahneden çıkar, tekrar dispose hata vermez, sonraki setNodes etkisiz', () => {
    const { body, program } = makeBody();
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    body.dispose();
    expect(program.scene.children).toHaveLength(0);
    expect(() => body.dispose()).not.toThrow();
    body.setNodes([{ id: 'b', ...light(), opacity: uniform(1) }]);
    expect(program.scene.children).toHaveLength(0);
  });
});

// --- Gerçek köprü + gerçek gövde: needs filtresi, silme/enabled, bağlı olmayan gövde ----------------------------------

function makeObj(id, needs, withLight) {
  const made = [];
  const manifest = {
    id,
    kind: 'object',
    name: id,
    description: 't',
    ...(needs ? { needs } : {}),
    params: { a: { type: 'number', min: 0, max: 10, default: 1, label: 'A' } },
    create: vi.fn((ctx) => {
      const inst = { ctx, objects: [new Object3D()], setParams: vi.fn(), update: vi.fn(), dispose: vi.fn(), ...(withLight ? { light: float(1) } : {}) };
      made.push(inst);
      return inst;
    }),
  };
  return { manifest, made };
}
function bridgeSetup(withBody = true) {
  const beden = makeObj('beden', ['body'], true);
  const duz = makeObj('duz', null, false);
  const registry = new Map([beden, duz].map((o) => [o.manifest.id, o.manifest]));
  const store = createStore({ registry, config, random: rng(5), now: fixedNow });
  const scene = new Scene();
  const bodyApi = makeBody();
  const context = Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}) });
  const bridge = createBridge({ store, registry, scene, context, config, body: withBody ? bodyApi.body : null, warn: vi.fn() });
  const add = (operator) => {
    const r = store.dispatch({ type: 'node.add', operator });
    expect(r.ok, JSON.stringify(r)).toBe(true);
    return r.id;
  };
  return { store, bridge, bodyApi, beden, duz, add };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

describe('U-BODY-2/5 köprü + gövde (needs filtresi, derleme, E86 öncülü)', () => {
  it('U-BODY-5 K13 needs:[\'body\'] olmayan operatör ctx.body/builtin almaz; olan alır ve donmuş ctx.body gelir', async () => {
    const { add, beden, duz, bodyApi } = bridgeSetup();
    add('duz');
    const bedenId = add('beden');
    await tick();
    expect(duz.made[0].ctx.body).toBeUndefined();
    expect(duz.made[0].ctx.builtin).toBeUndefined();
    // F9b-4 T78: her beden düğümü kendi görünümünün ctx'ini alır (paylaşımlı body.ctx değil)
    expect(beden.made[0].ctx.body).toBe(bodyApi.body.viewFor(bedenId).ctx);
    expect(beden.made[0].ctx.body).not.toBe(bodyApi.body.ctx);
    expect(Object.isFrozen(beden.made[0].ctx.body)).toBe(true);
    expect(beden.made[0].ctx.builtin).toBe(bodyApi.body.builtin);
  });

  it('U-BODY-2 K13 beden operatörü eklenince/enabled/silinince quad yeniden derlenir; düz operatör etkilemez; opaklık derlemez', async () => {
    const { add, store, bodyApi } = bridgeSetup();
    add('duz');
    await tick();
    expect(bodyApi.body.active).toBe(false);
    expect(bodyApi.body.stats().rebuilds).toBe(0);
    const id = add('beden');
    await tick();
    expect(bodyApi.body.active).toBe(true);
    expect(bodyApi.body.stats()).toMatchObject({ rebuilds: 1, attached: true });
    expect(store.dispatch({ type: 'node.setParam', id, key: 'a', value: 5 }).ok).toBe(true); // parametre değişimi derlemez
    expect(bodyApi.body.stats().rebuilds).toBe(1);
    expect(store.dispatch({ type: 'node.setEnabled', id, enabled: false }).ok).toBe(true);
    expect(bodyApi.body.active).toBe(false);
    expect(store.dispatch({ type: 'node.setEnabled', id, enabled: true }).ok).toBe(true);
    expect(bodyApi.body.stats().rebuilds).toBe(2);
    expect(store.dispatch({ type: 'node.remove', id }).ok).toBe(true);
    expect(bodyApi.body.active).toBe(false);
    expect(bodyApi.body.stats().attached).toBe(false);
  });

  it('U-BODY-5 gövde katmanı bağlı değilse beden operatörü ctx.body almaz (kendi create\'inde hata verir, yalıtılır)', async () => {
    const { add, beden } = bridgeSetup(false);
    add('beden');
    await tick();
    expect(beden.made[0].ctx.body).toBeUndefined();
  });
});

describe('U-BODY-6 düğüm başına görünüm (F9b-4 T78)', () => {
  const CTX_KEYS = ['maskUV', 'maskTex', 'distTex', 'mask', 'maskLo', 'maskHi', 'camAspect', 'time', 'store', 'dist', 'perlin',
    'maskToWorld', 'maskDirToWorld', 'snapToEdge', 'faceContains', 'maskThreshold', 'camAspectValue', 'outAspect'];
  const H = [0.5, 0, 0.25, 0, 0.5, 0.25, 0, 0, 1];
  const cam = () => makeBody({ calibration: { Heff: H, HinvEff: [2, 0, -0.5, 0, 2, -0.5, 0, 0, 1] }, inputs: { camAspect: () => 2 } });

  it('viewFor aynı kimlikte aynı görünümü verir; ctx donmuş, bugünkü ctx ile aynı anahtarlar, düğümler paylaşımlı olandan ayrı', () => {
    const { body } = makeBody();
    const a = body.viewFor('a');
    expect(body.viewFor('a')).toBe(a);
    const b = body.viewFor('b');
    expect(Object.keys(a.ctx).sort()).toEqual(Object.keys(body.ctx).sort());
    for (const k of CTX_KEYS) expect(Object.keys(a.ctx), k).toContain(k);
    expect(Object.isFrozen(a.ctx)).toBe(true);
    expect(() => { a.ctx.mask = 1; }).toThrow(TypeError);
    expect(a.ctx.maskTex).not.toBe(body.ctx.maskTex);
    expect(a.ctx.maskTex).not.toBe(b.ctx.maskTex);
    expect(a.ctx.camAspect).not.toBe(b.ctx.camAspect);
    expect(a.ctx.maskLo).toBe(body.ctx.maskLo); // eşik platformun, paylaşımlı
    expect(body.stats().views).toBe(2);
  });

  it('kamera kaynaklı görünüm: H, camAspect ve doku değerleri body.update ile paylaşımlı kamerayla aynı; CPU erişimcileri aynı sonuç', () => {
    const { body } = cam();
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    const v = body.viewFor('a');
    body.update({ outAspect: 2 });
    expect(v.uniforms.H0.value.toArray()).toEqual(body.uniforms.H0.value.toArray());
    expect(v.uniforms.H1.value.toArray()).toEqual(body.uniforms.H1.value.toArray());
    expect(v.uniforms.H2.value.toArray()).toEqual(body.uniforms.H2.value.toArray());
    expect(v.uniforms.camAspect.value).toBe(body.uniforms.camAspect.value);
    expect(v.maskTex.value).toBe(body.ctx.maskTex.value);
    expect(v.distTex.value).toBe(body.ctx.distTex.value);
    expect(v.ctx.camAspectValue()).toBe(2);
    const o1 = { x: 0, y: 0 };
    const o2 = { x: 0, y: 0 };
    expect(v.ctx.maskToWorld(0.3, 0.6, o1)).toBe(body.maskToWorld(0.3, 0.6, o2));
    expect(o1).toEqual(o2);
    expect(v.ctx.maskThreshold()).toBe(body.maskThreshold());
    expect(v.ctx.store.width).toBe(4);
    expect(v.ctx.dist.scale).toBe(0.5);
  });

  it('bayat vision kamera görünümlerinin gain\'ini 0 yapar; kareler dönünce 1', () => {
    let last = 0;
    const { body, clock } = makeBody({ inputs: { lastFrameAt: () => last } });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    const v = body.viewFor('a');
    clock.t = 100;
    body.update({});
    expect(v.gain.value).toBe(1);
    clock.t = 100000;
    body.update({});
    expect(v.gain.value).toBe(0);
    last = clock.t;
    body.update({});
    expect(v.gain.value).toBe(1);
  });

  it('quad per-view: ışık görünümüyle derlenir; görünüm değişince yeniden derlenir; aynı küme derlemez; bağlama derlemez', () => {
    const { body } = makeBody();
    const l = light();
    body.viewFor('a');
    body.setNodes([{ id: 'a', ...l, opacity: uniform(1) }]);
    expect(body.stats().rebuilds).toBe(1);
    body.setNodes([{ id: 'a', ...l, opacity: uniform(0.5) }]);
    expect(body.stats().rebuilds).toBe(1);
    // başka kaynağa bağlama: doku .value + uniform ataması, derleme yok
    const v = body.viewFor('a');
    const tx = new THREE.DataTexture(new Uint8Array(1), 1, 1, THREE.RedFormat, THREE.UnsignedByteType);
    const img = {
      kind: 'image',
      mask: () => makeMask(2, 2),
      dist: () => makeDist(2, 2),
      H: () => [2, 0, 0, 0, 2, 0, 0, 0, 1],
      Hinv: () => [0.5, 0, 0, 0, 0.5, 0, 0, 0, 1],
      aspect: () => 1.5,
      faceEllipse: () => null,
      textures: () => ({ mask: tx, dist: tx, distOut: tx }),
    };
    v.bind(img);
    expect(v.maskTex.value).toBe(tx);
    expect(v.uniforms.H0.value.toArray()).toEqual([2, 0, 0]);
    expect(v.ctx.camAspectValue()).toBe(1.5);
    expect(v.ctx.store.width).toBe(2);
    expect(v.ctx.faceContains(0.5, 0.5)).toBe(false);
    body.setNodes([{ id: 'a', ...l, opacity: uniform(1) }]);
    expect(body.stats().rebuilds).toBe(1);
    // bağlı kaynak kamera değilse bayat kamera gain'i 0'lamaz
    const { body: b2, clock } = makeBody({ inputs: { lastFrameAt: () => 0 } });
    const v2 = b2.viewFor('x');
    v2.bind(img);
    b2.setNodes([{ id: 'x', ...light(), opacity: uniform(1) }]);
    clock.t = 100000;
    b2.update({});
    expect(v2.gain.value).toBe(1);
    expect(b2.uniforms.gain.value).toBe(0);
  });

  it('releaseView görünümü bırakır; sonra aynı kimlik yeni görünüm alır; dispose hepsini bırakır', () => {
    const { body } = makeBody();
    const a = body.viewFor('a');
    body.releaseView('a');
    expect(a.disposed).toBe(true);
    expect(body.stats().views).toBe(0);
    expect(body.viewFor('a')).not.toBe(a);
    body.releaseView('yok'); // sessiz
    const b = body.viewFor('b');
    body.dispose();
    expect(b.disposed).toBe(true);
  });

  it('köprü: düğüm kalkınca görünüm bırakılır', async () => {
    const { add, store, bodyApi } = bridgeSetup();
    const id = add('beden');
    await tick();
    expect(bodyApi.body.stats().views).toBe(1);
    expect(store.dispatch({ type: 'node.remove', id }).ok).toBe(true);
    expect(bodyApi.body.stats().views).toBe(0);
  });
});
