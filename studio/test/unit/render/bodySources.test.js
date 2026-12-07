// bodySources.test.js: görsel kaynaklı beden maskesi kayıt defteri (F9b-4 T79; K158, K160-K163, K168) + body.js kaynak bağlama.
// Sahte kira (assets.acquire) ve sahte rasterize enjekte edilir; alan üretimi gerçek (buildImageField); zamanlayıcı elle ilerletilir.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
import { config } from '../../../src/config.js';
import { createBodySources } from '../../../src/core/render/bodySources.js';
import { createBody } from '../../../src/core/render/body.js';

const ID_A = 'a'.repeat(64);
const ID_B = 'b'.repeat(64);
const OUT = 2;

/** Sol yarı beyaz, sağ yarı siyah 8×4 görsel (parlaklık yolu). */
function fakeRgba() {
  const w = 8;
  const h = 4;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(x < 4 ? [255, 255, 255, 255] : [0, 0, 0, 255], (y * w + x) * 4);
  return { data, width: w, height: h };
}

/** Elle çözülen kira: acquire her çağrıda { promise, release } üretir; resolve(i) ile tamamlanır. */
function fakeAssets() {
  const calls = [];
  return {
    calls,
    acquire: vi.fn((kind, id, o) => {
      let resolve, reject;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      const lease = { kind, id, o, promise, release: vi.fn(), resolve: () => resolve({ texture: { image: { width: 8, height: 4 } } }), reject };
      calls.push(lease);
      return lease;
    }),
  };
}

function fakeTimers() {
  const list = [];
  return {
    schedule: (fn, ms) => {
      const t = { fn, ms, cancelled: false };
      list.push(t);
      return t;
    },
    cancel: (t) => {
      t.cancelled = true;
    },
    /** Bekleyen (iptal edilmemiş) zamanlayıcıları çalıştırır. */
    fire() {
      for (const t of list.splice(0)) if (!t.cancelled) t.fn();
    },
    get pending() {
      return list.filter((t) => !t.cancelled).length;
    },
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function make(over = {}) {
  const assets = over.assets ?? fakeAssets();
  const timers = fakeTimers();
  const notify = vi.fn();
  const o = { outAspect: OUT };
  const sources = createBodySources({
    config,
    assets,
    outAspect: () => o.outAspect,
    notify,
    schedule: timers.schedule,
    cancel: timers.cancel,
    rasterize: over.rasterize ?? (() => fakeRgba()),
    ...over.extra,
  });
  return { sources, assets, timers, notify, o };
}
const spec = (over = {}) => ({ kind: 'image', nodeId: 'img1', assetId: ID_A, x: 0, y: 0, height: 1, rotation: 0, ...over });

describe('bodySources: durumlar ve alan üretimi', () => {

  it('loading → ready: boş maske sonra gerçek maske; aspect, H, dokular, yüz yok', async () => {
    const { sources, assets } = make();
    const src = sources.use('v1', spec());
    expect(sources.status('v1')).toBe('loading');
    expect(src.kind).toBe('image');
    expect(src.mask().hasMask).toBe(false); // boş
    expect(assets.acquire).toHaveBeenCalledWith('texture', ID_A, expect.anything());
    assets.calls[0].resolve();
    await flush();
    expect(sources.status('v1')).toBe('ready');
    expect(src.mask().hasMask).toBe(true);
    expect(src.aspect()).toBe(2); // görselin en-boyu
    expect(src.mask().width).toBe(8);
    expect(src.textures().dist.image.width).toBe(src.dist().width); // uzaklık alanı kendi çözünürlüğünde
    const t = src.textures();
    expect(t.mask.image.width).toBe(src.mask().width);
    expect(t.mask.image.data).toBe(src.mask().bytes);
    expect(src.faceEllipse()).toBeNull();
    expect(sources.stats()).toMatchObject({ entries: 1, viewers: 1, builds: 1 });
  });

  it('aynı düğüme bakan çok görünüm aynı kaynağı paylaşır; tek kira, tek üretim', async () => {
    const { sources, assets } = make();
    const a = sources.use('v1', spec());
    const b = sources.use('v2', spec());
    expect(b).toBe(a);
    expect(assets.acquire).toHaveBeenCalledTimes(1);
    assets.calls[0].resolve();
    await flush();
    expect(sources.stats()).toMatchObject({ entries: 1, viewers: 2, builds: 1 });
    // farklı görsel düğümü: ayrı kaynak
    const c = sources.use('v3', spec({ nodeId: 'img2', assetId: ID_B }));
    expect(c).not.toBe(a);
    expect(assets.acquire).toHaveBeenCalledTimes(2);
  });

  it('assetId değişince yeniden üretir: eski kira bırakılır, uçuştaki eski sonuç atılır', async () => {
    const { sources, assets } = make();
    const src = sources.use('v1', spec());
    sources.use('v1', spec({ assetId: ID_B }));
    expect(assets.calls[0].release).toHaveBeenCalledTimes(1);
    expect(assets.acquire).toHaveBeenCalledTimes(2);
    assets.calls[0].resolve(); // eski, geç gelen
    await flush();
    expect(sources.status('v1')).toBe('loading');
    expect(src.mask().hasMask).toBe(false);
    assets.calls[1].resolve();
    await flush();
    expect(sources.status('v1')).toBe('ready');
    expect(sources.stats().builds).toBe(1);
  });

});

describe('bodySources: missing', () => {

  it('kira reddi (varlık yok/çözülemedi): missing + tek uyarı', async () => {
    const { sources, assets, notify } = make();
    const src = sources.use('v1', spec());
    assets.calls[0].reject(new Error('varlık yok'));
    await flush();
    expect(sources.status('v1')).toBe('missing');
    expect(src.mask().hasMask).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(notify.mock.calls[0][1]).toContain('varlık yok');
  });

});

// --- body.js entegrasyonu -------------------------------------------------------------------------------------
function makeBody(over = {}) {
  const assets = over.assets ?? fakeAssets();
  const timers = fakeTimers();
  const clock = { t: 0 };
  const notify = vi.fn();
  const cam = {
    mask: { width: 4, height: 2, cpu: new Float32Array(8).fill(0.5), version: 1, bbox: { empty: true }, hasMask: true },
    dist: { width: 4, height: 2, bytes: new Uint8Array(8), outBytes: new Uint8Array(8), scale: 0.5, update: vi.fn() },
  };
  const body = createBody({
    config,
    program: { scene: new THREE.Scene(), outAspect: OUT },
    mask: cam.mask,
    dist: cam.dist,
    inputs: { lastFrameAt: () => 0, faceEllipse: () => ({ cx: 0.5, cy: 0.5, rx: 0.3, ry: 0.3 }) },
    notify,
    clock: () => clock.t,
    loaders: { schedule: timers.schedule, cancel: timers.cancel, rasterize: () => fakeRgba() },
    assets,
    baseUrl: '/b/',
  });
  return { body, assets, timers, clock, notify };
}
const LIGHT = float(1);
const OPACITY = float(1);

// --- T80 eksik kabul kriterleri (K161, K162, K164, K165) -------------------------------------------------------
