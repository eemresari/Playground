// bodySources.test.js: görsel kaynaklı beden maskesi kayıt defteri (F9b-4 T79; K158, K160-K163, K168) + body.js kaynak bağlama.
// Sahte kira (assets.acquire) ve sahte rasterize enjekte edilir; alan üretimi gerçek (buildImageField); zamanlayıcı elle ilerletilir.
import { describe, it, expect, vi } from 'vitest';
import * as THREE from 'three/webgpu';
import { float } from 'three/tsl';
import { config } from '../../../src/config.js';
import { createBodySources } from '../../../src/core/render/bodySources.js';
import { createBody } from '../../../src/core/render/body.js';
import { imageHomography } from '../../../src/core/render/bodyImage.js';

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
  it('stats: count canlı kaynak sayısı; lastBuildMs son üretimin süresi (enjekte saat)', async () => {
    let t = 100;
    const { sources, assets } = make({ extra: { now: () => (t += 7) } });
    expect(sources.stats()).toMatchObject({ count: 0, lastBuildMs: 0 });
    sources.use('v1', spec());
    expect(sources.stats().count).toBe(1);
    assets.calls[0].resolve();
    await flush();
    expect(sources.stats()).toMatchObject({ count: 1, entries: 1, builds: 1, lastBuildMs: 7 });
  });

  it('eşzamansız ön küçültme (E155): rasterize küçük bitmap alır, bitmap kapatılır; reddedilirse özgün görselle üretir', async () => {
    const small = { width: 4, height: 2, close: vi.fn() };
    const seen = [];
    const ok = make({ rasterize: (img) => (seen.push(img), fakeRgba()), extra: { prepare: () => Promise.resolve(small) } });
    ok.sources.use('v1', spec());
    ok.assets.calls[0].resolve();
    await flush();
    expect(seen).toEqual([small]);
    expect(small.close).toHaveBeenCalledTimes(1);
    expect(ok.sources.status('v1')).toBe('ready');

    const seen2 = [];
    const bad = make({ rasterize: (img) => (seen2.push(img), fakeRgba()), extra: { prepare: () => Promise.reject(new Error('x')) } });
    bad.sources.use('v1', spec());
    bad.assets.calls[0].resolve();
    await flush();
    expect(seen2).toHaveLength(1);
    expect(seen2[0]).not.toBe(small);
    expect(bad.sources.status('v1')).toBe('ready');
  });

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

  it('H/Hinv = imageHomography(x,y,height,rotation,aspect; outAspect)', async () => {
    const { sources, assets, o } = make();
    const src = sources.use('v1', spec({ x: 0.3, y: -0.2, height: 0.8, rotation: 30 }));
    assets.calls[0].resolve();
    await flush();
    const want = imageHomography({ x: 0.3, y: -0.2, height: 0.8, rotation: 30, aspect: 2 }, OUT);
    expect(src.H()).toEqual(want.H);
    expect(src.Hinv()).toEqual(want.Hinv);
    o.outAspect = 1.5;
    expect(src.H()).toEqual(imageHomography({ x: 0.3, y: -0.2, height: 0.8, rotation: 30, aspect: 2 }, 1.5).H);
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

  it('dönüşüm değişimi alanı yeniden üretmez (kira/üretim yok), yalnız H değişir', async () => {
    const { sources, assets } = make();
    const src = sources.use('v1', spec());
    assets.calls[0].resolve();
    await flush();
    const mask0 = src.mask();
    const h0 = src.H();
    sources.use('v1', spec({ x: 0.5, rotation: 45 }));
    expect(src.H()).not.toEqual(h0);
    expect(src.mask()).toBe(mask0);
    expect(assets.acquire).toHaveBeenCalledTimes(1);
    expect(sources.stats().builds).toBe(1);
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

  it('ready iken assetId değişince alan boşalır (yükleme sürerken), yeni üretimle dolar', async () => {
    const { sources, assets } = make();
    const src = sources.use('v1', spec());
    assets.calls[0].resolve();
    await flush();
    sources.use('v1', spec({ assetId: ID_B }));
    expect(src.mask().hasMask).toBe(false);
    assets.calls[1].resolve();
    await flush();
    expect(src.mask().hasMask).toBe(true);
    expect(sources.stats().builds).toBe(2);
  });
});

describe('bodySources: geçersiz dönüşüm', () => {
  it('imageHomography geçersiz girişte valid:false (birim matris kalır), geçerliyse true', () => {
    expect(imageHomography({ x: 0, y: 0, height: 0, aspect: 2 }, OUT)).toMatchObject({ H: [1, 0, 0, 0, 1, 0, 0, 0, 1], valid: false });
    expect(imageHomography({ x: 0, y: 0, height: 1, aspect: 2 }, OUT).valid).toBe(true);
  });

  it('height 0: H her projektör noktasını [0,1] dışına atar (inside 0); geçerliye dönünce görünür; alan yeniden üretilmez', async () => {
    const { sources, assets } = make();
    const src = sources.use('v1', spec());
    assets.calls[0].resolve();
    await flush();
    const insideAt = (H, u, v) => {
      const w = H[6] * u + H[7] * v + H[8];
      const mu = (H[0] * u + H[1] * v + H[2]) / w;
      const mv = (H[3] * u + H[4] * v + H[5]) / w;
      return w > 0 && mu >= 0 && mu <= 1 && mv >= 0 && mv <= 1;
    };
    expect(insideAt(src.H(), 0.5, 0.5)).toBe(true);
    sources.use('v1', spec({ height: 0 }));
    for (const [u, v] of [[0, 0], [0.5, 0.5], [1, 1], [0.2, 0.9]]) expect(insideAt(src.H(), u, v)).toBe(false);
    sources.use('v1', spec({ height: 1 }));
    expect(insideAt(src.H(), 0.5, 0.5)).toBe(true);
    expect(sources.status('v1')).toBe('ready');
    expect(assets.acquire).toHaveBeenCalledTimes(1);
    expect(sources.stats().builds).toBe(1);
  });

  it('body: height 0 iken görünüm uniform\'ları kapsamı 0 yapan H taşır', async () => {
    const { body, assets } = makeBody();
    body.setNodes([node('e1', imgSpec({ height: 0 }))]);
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    const u = body.viewFor('e1').uniforms;
    const H0 = u.H0.value;
    const H1 = u.H1.value;
    const H2 = u.H2.value;
    const hw = H2.x * 0.5 + H2.y * 0.5 + H2.z;
    expect((H0.x * 0.5 + H0.y * 0.5 + H0.z) / hw).toBeGreaterThan(1);
    expect((H1.x * 0.5 + H1.y * 0.5 + H1.z) / hw).toBeGreaterThan(1);
  });
});

describe('bodySources: missing', () => {
  it('boş assetId: missing, boş maske, tek uyarı (tekrarlayan use uyarmaz)', () => {
    const { sources, assets, notify } = make();
    const src = sources.use('v1', spec({ assetId: '' }));
    expect(sources.status('v1')).toBe('missing');
    expect(src.mask().hasMask).toBe(false);
    sources.use('v1', spec({ assetId: '' }));
    sources.use('v2', spec({ assetId: '' }));
    expect(notify).toHaveBeenCalledTimes(1);
    expect(assets.acquire).not.toHaveBeenCalled();
  });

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

  it('acquire fırlatırsa / assets yoksa missing', () => {
    const a = make({ assets: { acquire: () => { throw new Error('kapalı'); } } });
    a.sources.use('v1', spec());
    expect(a.sources.status('v1')).toBe('missing');
    const b = createBodySources({ config, assets: null, outAspect: () => OUT, notify: vi.fn() });
    b.use('v1', spec());
    expect(b.status('v1')).toBe('missing');
  });

  it('piksel okuma hatası (ör. kirlenmiş tuval): missing, tek uyarı', async () => {
    const { sources, assets, notify } = make({ rasterize: () => { throw new Error('tainted'); } });
    sources.use('v1', spec());
    assets.calls[0].resolve();
    await flush();
    expect(sources.status('v1')).toBe('missing');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('missing sonrası assetId düzelince yeniden dener', async () => {
    const { sources, assets } = make();
    sources.use('v1', spec({ assetId: '' }));
    sources.use('v1', spec({ assetId: ID_A }));
    expect(sources.status('v1')).toBe('loading');
    assets.calls[0].resolve();
    await flush();
    expect(sources.status('v1')).toBe('ready');
  });
});

describe('bodySources: bırakma', () => {
  it('son görünüm ayrılınca disposeDelayMs sonra kira + dokular bırakılır; önce bırakılmaz', async () => {
    const { sources, assets, timers } = make();
    const src = sources.use('v1', spec());
    sources.use('v2', spec());
    assets.calls[0].resolve();
    await flush();
    timers.fire(); // ilk doku takasının eski 1x1 dokularını bırakma zamanlayıcıları
    const maskTex = src.textures().mask;
    const disposed = vi.spyOn(maskTex, 'dispose');
    sources.drop('v1');
    expect(timers.pending).toBe(0); // v2 hâlâ bakıyor
    sources.drop('v2');
    expect(timers.pending).toBe(1);
    expect(assets.calls[0].release).not.toHaveBeenCalled();
    timers.fire();
    expect(assets.calls[0].release).toHaveBeenCalledTimes(1);
    expect(disposed).toHaveBeenCalled();
    expect(sources.stats()).toMatchObject({ entries: 0, viewers: 0 });
    expect(sources.status('v1')).toBeNull();
  });

  it('gecikme config.mask.disposeDelayMs', () => {
    const { sources, timers } = make();
    sources.use('v1', spec({ assetId: '' }));
    sources.drop('v1');
    expect(timers.pending).toBe(1);
  });

  it('gecikme içinde yeniden kullanım bırakmayı iptal eder (kira/üretim yeniden yapılmaz)', async () => {
    const { sources, assets, timers } = make();
    const src = sources.use('v1', spec());
    assets.calls[0].resolve();
    await flush();
    sources.drop('v1');
    const again = sources.use('v3', spec());
    expect(again).toBe(src);
    timers.fire();
    expect(assets.calls[0].release).not.toHaveBeenCalled();
    expect(assets.acquire).toHaveBeenCalledTimes(1);
    expect(sources.status('v3')).toBe('ready');
  });

  it('yüklenirken bırakılırsa sonuç atılır, kira bırakılır', async () => {
    const { sources, assets, timers } = make();
    sources.use('v1', spec());
    sources.drop('v1');
    timers.fire();
    expect(assets.calls[0].release).toHaveBeenCalledTimes(1);
    assets.calls[0].resolve();
    await flush();
    expect(sources.stats().builds).toBe(0);
  });

  it('görünüm başka görsel düğümüne geçince eskisinden ayrılır', () => {
    const { sources, timers } = make();
    sources.use('v1', spec({ assetId: '' }));
    sources.use('v1', spec({ nodeId: 'img2', assetId: '' }));
    expect(sources.stats()).toMatchObject({ entries: 2, viewers: 1 });
    timers.fire();
    expect(sources.stats().entries).toBe(1);
  });

  it('dispose: tüm kiralar bırakılır, bekleyen zamanlayıcı iptal, sonra use fırlatır', async () => {
    const { sources, assets } = make();
    sources.use('v1', spec());
    sources.use('v2', spec({ nodeId: 'img2', assetId: ID_B }));
    sources.dispose();
    expect(assets.calls.every((l) => l.release.mock.calls.length === 1)).toBe(true);
    assets.calls[0].resolve();
    await flush();
    expect(sources.stats().builds).toBe(0);
    expect(() => sources.use('v1', spec())).toThrow();
    sources.dispose(); // tekrar: sorun yok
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
const node = (id, source) => ({ id, light: LIGHT, opacity: OPACITY, ...(source === undefined ? {} : { source }) });
const imgSpec = (over = {}) => ({ kind: 'image', nodeId: 'img1', assetId: ID_A, x: 0, y: 0, height: 1, rotation: 0, ...over });

describe('body: görsel kaynağa bağlama', () => {
  it('source anahtarı yoksa kamera; null kamera; sourceStatus', () => {
    const { body } = makeBody();
    body.viewFor('e1');
    body.setNodes([node('e1')]);
    expect(body.sourceStatus('e1')).toBe('camera');
    expect(body.sourceStatus('yok')).toBeNull();
    expect(body.viewFor('e1').source.kind).toBe('camera');
    body.setNodes([node('e1', null)]);
    expect(body.sourceStatus('e1')).toBe('camera');
  });

  it('görsel kaynak: bind (derleme yok, aynı ctx), loading → ready, yüz yok; null ile kameraya döner', async () => {
    const { body, assets } = makeBody();
    const v = body.viewFor('e1');
    const ctx0 = v.ctx;
    body.setNodes([node('e1')]);
    const rebuilds = body.stats().rebuilds;
    body.setNodes([node('e1', imgSpec())]);
    expect(body.stats().rebuilds).toBe(rebuilds); // yalnız bağlama
    expect(body.viewFor('e1')).toBe(v);
    expect(v.ctx).toBe(ctx0);
    expect(v.source.kind).toBe('image');
    expect(body.sourceStatus('e1')).toBe('loading');
    expect(v.ctx.store.hasMask).toBe(false); // boş maske, kamera değil
    expect(v.ctx.faceContains(0.5, 0.5)).toBe(false); // kamera yüz elipsi (0.5,0.5) içinde olsa da
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    expect(body.sourceStatus('e1')).toBe('ready');
    expect(v.ctx.store.hasMask).toBe(true);
    expect(v.ctx.store.width).toBe(8);
    expect(v.ctx.camAspectValue()).toBe(2);
    expect(v.maskTex.value.image.width).toBe(v.ctx.store.width);
    expect(v.ctx.faceContains(0.5, 0.5)).toBe(false);
    body.setNodes([node('e1', null)]);
    expect(v.source.kind).toBe('camera');
    expect(v.ctx.store.width).toBe(4);
    expect(body.sourceStatus('e1')).toBe('camera');
  });

  it('görünümü olmayan düğüm için görünüm kurulur ve quad görünümle derlenir', () => {
    const { body } = makeBody();
    body.setNodes([node('e1', imgSpec())]);
    expect(body.stats().views).toBe(1);
    expect(body.viewFor('e1').source.kind).toBe('image');
    expect(body.stats()).toMatchObject({ attached: true, lights: 1 });
  });

  it('dönüşüm her setNodes\'ta yalnız uniform günceller: H uniform kare sonrası yeni değer, üretim/kira yok', async () => {
    const { body, assets } = makeBody();
    body.setNodes([node('e1', imgSpec())]);
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    const v = body.viewFor('e1');
    const h0 = v.uniforms.H0.value.clone();
    body.setNodes([node('e1', imgSpec({ x: 0.4, rotation: 20 }))]);
    body.update({ outAspect: OUT });
    expect(v.uniforms.H0.value.equals(h0)).toBe(false);
    const want = imageHomography({ x: 0.4, y: 0, height: 1, rotation: 20, aspect: 2 }, OUT).H;
    expect(v.uniforms.H0.value.toArray()).toEqual([want[0], want[1], want[2]]);
    expect(assets.acquire).toHaveBeenCalledTimes(1);
    expect(body.stats().sources.builds).toBe(1);
  });

  it('missing: boş maske, kameraya dönülmez, tek uyarı', () => {
    const { body, notify } = makeBody();
    body.setNodes([node('e1', imgSpec({ assetId: '' }))]);
    body.update({ outAspect: OUT });
    body.setNodes([node('e1', imgSpec({ assetId: '' }))]);
    const v = body.viewFor('e1');
    expect(body.sourceStatus('e1')).toBe('missing');
    expect(v.source.kind).toBe('image');
    expect(v.ctx.store.hasMask).toBe(false);
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('bayat kamera yalnız kamera kaynaklı görünümü kapatır; görsel kaynaklı çalışır', async () => {
    const { body, assets, clock } = makeBody();
    body.viewFor('cam');
    body.setNodes([node('cam'), node('img', imgSpec())]);
    assets.calls[0].resolve();
    await flush();
    clock.t = 10_000; // lastFrameAt 0 → bayat
    body.update({ outAspect: OUT });
    expect(body.stale).toBe(true);
    expect(body.viewFor('cam').gain.value).toBe(0);
    expect(body.viewFor('img').gain.value).toBe(1);
    clock.t = 0;
    body.update({ outAspect: OUT });
    expect(body.viewFor('cam').gain.value).toBe(1);
  });

  it('çok görünüm aynı görsel düğümünü paylaşır; releaseView kaynağı bırakmayı zamanlar; dispose kirayı bırakır', async () => {
    const { body, assets, timers } = makeBody();
    body.setNodes([node('e1', imgSpec()), node('e2', imgSpec())]);
    expect(body.viewFor('e1').source).toBe(body.viewFor('e2').source);
    expect(assets.acquire).toHaveBeenCalledTimes(1);
    assets.calls[0].resolve();
    await flush();
    body.releaseView('e1');
    body.releaseView('e2');
    expect(timers.pending).toBeGreaterThan(0);
    timers.fire();
    expect(assets.calls[0].release).toHaveBeenCalledTimes(1);
    expect(body.stats().sources.entries).toBe(0);

    const b2 = makeBody();
    b2.body.setNodes([node('e1', imgSpec())]);
    b2.body.dispose();
    expect(b2.assets.calls[0].release).toHaveBeenCalledTimes(1);
  });

  it('bayat kamerada kurulan görünüm ilk karede gain 0; görsel kaynaklı 1; kameraya dönünce yeniden 0', () => {
    const { body, clock } = makeBody();
    clock.t = 10_000;
    body.update({ outAspect: OUT }); // bayat; henüz görünüm yok
    expect(body.stale).toBe(true);
    expect(body.viewFor('cam').gain.value).toBe(0);
    body.setNodes([node('cam'), node('img', imgSpec({ assetId: '' }))]);
    expect(body.viewFor('img').gain.value).toBe(1);
    body.setNodes([node('cam'), node('img', null)]);
    expect(body.viewFor('img').gain.value).toBe(0);
    body.setNodes([node('cam'), node('img', imgSpec({ assetId: '' }))]);
    expect(body.viewFor('img').gain.value).toBe(1);
  });

  it('assets verilmediyse görsel kaynak missing (kamera davranışı etkilenmez)', () => {
    const body = createBody({
      config,
      program: { scene: new THREE.Scene(), outAspect: OUT },
      notify: vi.fn(),
      loaders: { schedule: () => 0, cancel: () => {} },
      baseUrl: '/b/',
    });
    body.setNodes([node('e1', imgSpec())]);
    expect(body.sourceStatus('e1')).toBe('missing');
  });
});

// --- T80 eksik kabul kriterleri (K161, K162, K164, K165) -------------------------------------------------------
describe('body: görsel kaynak ek kriterler (K161, K162, K164, K165)', () => {
  it('K161 assetId (src) değişimi derleme yapmaz: rebuilds aynı, builds +1', async () => {
    const { body, assets } = makeBody();
    body.setNodes([node('e1', imgSpec())]);
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    const rebuilds = body.stats().rebuilds;
    expect(body.stats().sources.builds).toBe(1);
    body.setNodes([node('e1', imgSpec({ assetId: ID_B }))]);
    assets.calls[1].resolve();
    await flush();
    body.update({ outAspect: OUT });
    expect(body.stats().rebuilds).toBe(rebuilds);
    expect(body.stats().sources.builds).toBe(2);
  });

  it('K162 maskToWorld(0.5,0.5) = görselin (x,y) ±1e-6 ve x/y/height/rotation güncellemesini izler (builds aynı)', async () => {
    const { body, assets } = makeBody();
    body.setNodes([node('e1', imgSpec({ x: 0.1, y: -0.2 }))]);
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    const v = body.viewFor('e1');
    const p = { x: 0, y: 0 };
    expect(v.ctx.maskToWorld(0.5, 0.5, p)).toBeTruthy();
    expect(p.x).toBeCloseTo(0.1, 6);
    expect(p.y).toBeCloseTo(-0.2, 6);
    body.setNodes([node('e1', imgSpec({ x: -0.3, y: 0.25, height: 0.5, rotation: 40 }))]);
    body.update({ outAspect: OUT });
    expect(v.ctx.maskToWorld(0.5, 0.5, p)).toBeTruthy();
    expect(p.x).toBeCloseTo(-0.3, 6);
    expect(p.y).toBeCloseTo(0.25, 6);
    expect(body.stats().sources.builds).toBe(1);
    expect(assets.acquire).toHaveBeenCalledTimes(1);
  });

  it('K164 kamera hiç yokken (inputs yok) görsel kaynaklı görünüm çalışır: gain 1, ready', async () => {
    const assets = fakeAssets();
    const body = createBody({
      config,
      program: { scene: new THREE.Scene(), outAspect: OUT },
      notify: vi.fn(),
      loaders: { schedule: () => 0, cancel: () => {}, rasterize: () => fakeRgba() },
      assets,
      baseUrl: '/b/',
    });
    body.setNodes([node('e1', imgSpec())]);
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    expect(body.sourceStatus('e1')).toBe('ready');
    expect(body.viewFor('e1').gain.value).toBe(1);
  });

  it('K165 görsel-yalnız sahnede (kamera yok) paylaşılan uzaklık boş: ölçek 0, tek piksel (hale sınırı kapalı); piksel doğrulaması e2e', async () => {
    const assets = fakeAssets();
    const body = createBody({
      config,
      program: { scene: new THREE.Scene(), outAspect: OUT },
      notify: vi.fn(),
      loaders: { schedule: () => 0, cancel: () => {}, rasterize: () => fakeRgba() },
      assets,
      baseUrl: '/b/',
    });
    body.setNodes([node('e1', imgSpec())]);
    assets.calls[0].resolve();
    await flush();
    body.update({ outAspect: OUT });
    expect(body.ctx.dist.width).toBe(1);
    expect(body.ctx.dist.height).toBe(1);
    expect(body.ctx.dist.scale).toBe(0);
  });
});
