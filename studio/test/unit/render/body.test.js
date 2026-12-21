// body.test.js: gövde katmanı (F8 T11; U-BODY-1..6, K13) ve saf eşlemeler. Node'da WebGPU'suz: TSL grafiği kurulur, çizilmez.
// Sahte maske/dist/kalibrasyon enjekte edilir; saat ve yükleyiciler sahte (deterministik). GPU piksel doğrulaması e2e'dedir (E86, E101).
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { float, uniform } from 'three/tsl';
import { Object3D, Scene } from 'three';
import { createStore } from '../../../src/core/graph/index.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { createBody, applyHomography } from '../../../src/core/render/body.js';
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

});

describe('U-BODY-3 bayat vision ve CPU işi', () => {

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
    body.update(); // döngü staleMs'ten uzun durdu: bu karede karar ertelenir
    expect(body.stale).toBe(false);
    body.update();
    expect(notify).toHaveBeenCalledTimes(2);
  });

  it('U-BODY-3b ana iş parçacığı duraklaması: duraklamadan sonraki ilk karede söndürme/uyarı yok; kamera gerçekten durduysa sonraki karede bayat', () => {
    let last = 0;
    const { body, clock, notify } = makeBody({ inputs: { lastFrameAt: () => last } });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    const staleMs = platformConfig.safety.vision.staleMs;
    clock.t = 100;
    last = 95;
    body.update();
    clock.t = 100 + staleMs + 200; // shader derlemesi: döngü 700 ms durdu, yeni kare yüz kaynağına bu karenin bileşiminde düşer
    body.update();
    expect(body.stale).toBe(false);
    expect(body.uniforms.gain.value).toBe(1);
    expect(notify).not.toHaveBeenCalled();
    last = clock.t; // yüz kaynağı yeni kareyi gördü
    clock.t += 16;
    body.update();
    expect(body.stale).toBe(false);
    // ikinci duraklama, bu kez kare gelmiyor: ertelenen karar sonraki karede bayat olur
    clock.t += staleMs + 200;
    body.update();
    expect(body.stale).toBe(false);
    clock.t += 16;
    body.update();
    expect(body.stale).toBe(true);
    expect(body.uniforms.gain.value).toBe(0);
    expect(notify).toHaveBeenCalledTimes(1);
  });

});

describe('F21 L3 maskUploaded kancası', () => {
  it('F21-L3 maskUploaded sürüm başına bir kez (stamp ile); yeni sürümde yeniden; stamp yoksa null', () => {
    const maskUploaded = vi.fn();
    const mask = makeMask();
    mask.stamp = 777;
    const { body, clock } = makeBody({ mask, inputs: { lastFrameAt: () => clock.t, maskUploaded } });
    body.setNodes([{ id: 'a', ...light(), opacity: uniform(1) }]);
    clock.t = 10;
    body.update();
    body.update();
    expect(maskUploaded).toHaveBeenCalledTimes(1);
    expect(maskUploaded).toHaveBeenLastCalledWith(777);
    mask.version = 2;
    delete mask.stamp;
    clock.t = 20;
    body.update();
    body.update();
    expect(maskUploaded).toHaveBeenCalledTimes(2);
    expect(maskUploaded).toHaveBeenLastCalledWith(null);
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

