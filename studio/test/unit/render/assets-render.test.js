// assets-render.test.js: core/render/assets.js varlık yükleyicileri, yer tutucu ve köprü bağı (U-ASSET-RENDER-1..3; K30, K36, K39).
// GPU'suz: yükleyiciler enjekte edilir (sahte Texture/<video>/GLTF); three/webgpu yalnız Node'da nesne kurar, çizim yok.
// Gerçek WebGPU dokusu, <video> oynatma, Draco/Meshopt çözümü ve piksel ölçümleri e2e'dedir (E72-E85, e2e-verifier).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three/webgpu';
import { createAssets, scanGlb, AssetError, toAssetError } from '../../../src/core/render/assets.js';
import { config } from '../core/fixtures.js';
import { generated } from '../support/asset-fixtures.js';

const A = config.assets;
const ID = (c) => c.repeat(64);
const [a1, b1, c1] = [ID('a'), ID('b'), ID('c')];
const tick = () => new Promise((r) => setTimeout(r, 0));
const settle = async (n = 4) => { for (let i = 0; i < n; i++) await tick(); };

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

/** Sahte doku: boyut, dispose sayacı. */
function fakeTexture(w = 256, h = 128) {
  const t = new Texture();
  t.image = { width: w, height: h };
  vi.spyOn(t, 'dispose');
  return t;
}

/** Sahte <video>: pause/removeAttribute/load sayaçlı. */
function fakeVideo({ w = 320, h = 180 } = {}) {
  return {
    videoWidth: w, videoHeight: h, currentTime: 0, duration: 2, paused: false, playbackRate: 1, readyState: 4, loop: true, muted: true,
    pause: vi.fn(function pause() { this.paused = true; }),
    removeAttribute: vi.fn(),
    load: vi.fn(),
  };
}

/** Sahte GLB sahnesi: kutu mesh + standart materyal (paylaşımlı ayrıştırma). */
function fakeGltf() {
  const material = new MeshStandardMaterial({ color: 0xffffff });
  vi.spyOn(material, 'dispose');
  const geometry = new BoxGeometry(1, 0.6, 0.4);
  vi.spyOn(geometry, 'dispose');
  const scene = new Group();
  scene.add(new Mesh(geometry, material));
  return { scene, animations: [], material, geometry };
}

/** createAssets + sayaçlı sahte yükleyiciler. `urls`: kimlik → URL | null; yoksa blob: üretir. */
function setup({ urls = new Map(), cfg = {}, loaders = {} } = {}) {
  const made = { textures: [], videos: [], videoTextures: [], gltfs: [] };
  const resolveUrl = vi.fn(async (id) => (urls.has(id) ? urls.get(id) : `blob:test/${id.slice(0, 4)}`));
  const releaseUrl = vi.fn();
  const warn = vi.fn();
  const L = {
    image: vi.fn(async () => { const t = fakeTexture(); made.textures.push(t); return t; }),
    video: vi.fn(async () => { const v = fakeVideo(); made.videos.push(v); return v; }),
    videoTexture: vi.fn(() => { const t = fakeTexture(); made.videoTextures.push(t); return t; }),
    gltf: vi.fn(async () => { const g = fakeGltf(); made.gltfs.push(g); return g; }),
    ...loaders,
  };
  const assets = createAssets({ config: { ...A, baseUrl: './', ...cfg }, resolveUrl, releaseUrl, loaders: L, warn, loadJson: async () => ({}), loadTexture: async () => fakeTexture() });
  return { assets, made, resolveUrl, releaseUrl, warn, L, urls };
}

const rejects = (p) => p.then(() => { throw new Error('reddedilmedi'); }, (e) => e);

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-RENDER-1 hata eşleme, GLB dış URI reddi, Draco yolu (K30, K31)', () => {
  it('K30 U-ASSET-RENDER-1 yükleyici hatası → "decode" (doku, video, gltf); bilinmeyen hata decode\'a çevrilir; AssetError korunur', async () => {
    const { assets } = setup({
      loaders: {
        image: async () => { throw new Error('PNG bozuk'); },
        video: async () => { throw new Error('MEDIA_ERR_SRC_NOT_SUPPORTED'); },
        gltf: async () => { throw new AssetError('decode', 'GLB: sürüm 2 değil'); },
      },
    });
    for (const [kind, msg] of [['texture', 'PNG bozuk'], ['video', 'MEDIA_ERR_SRC_NOT_SUPPORTED'], ['gltf', 'GLB: sürüm 2 değil']]) {
      const e = await rejects(assets.acquire(kind, a1).promise);
      expect(e.code, kind).toBe('decode');
      expect(e.message, kind).toContain(msg);
    }
    expect(toAssetError(new Error('x')).code).toBe('decode');
    expect(toAssetError({ type: 'error' }).message).toMatch(/error/);
    const own = new AssetError('missing', 'm');
    expect(toAssetError(own)).toBe(own);
  });

  it('K29 K30 U-ASSET-RENDER-1 görsel boyutu maxDimension\'ı aşarsa "too-large" (anahtar dimension, {limit} = 8192); doku bırakılır', async () => {
    const wide = fakeTexture(8193, 2);
    const { assets } = setup({ loaders: { image: async () => wide } });
    const e = await rejects(assets.acquire('texture', a1).promise);
    expect(e.code).toBe('too-large');
    expect(e.key).toBe('dimension');
    expect(e.vars).toEqual({ limit: 8192 });
    expect(wide.dispose).toHaveBeenCalled();
    // sınır 8192 geçer
    const ok = setup({ loaders: { image: async () => fakeTexture(8192, 8192) } });
    expect((await ok.assets.acquire('texture', a1).promise).width).toBe(8192);
  });

  it('K30 U-ASSET-RENDER-1 geçersiz kimlik (büyük harf, 63 hane, yol, sayı) → "missing", kiralanmaz, yükleyici/URL çağrılmaz', async () => {
    const { assets, resolveUrl, L } = setup();
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), '../etc/passwd', 5, null, undefined, '']) {
      const lease = assets.acquire('texture', bad);
      const e = await rejects(lease.promise);
      expect(e.code, String(bad)).toBe('missing');
      lease.release(); // zararsız
    }
    expect(resolveUrl).not.toHaveBeenCalled();
    expect(L.image).not.toHaveBeenCalled();
    expect(assets.stats().refs).toBe(0);
    const unknownKind = await rejects(assets.acquire('ses', a1).promise);
    expect(unknownKind.code).toBe('unsupported');
  });

  describe('scanGlb: GLB içinden dış URI hiçbir istek atılmadan reddedilir (K30, K31)', () => {
    const schemes = A.gltfUriSchemes;
    const glbWith = (json) => {
      const body = Buffer.from(JSON.stringify(json));
      const pad = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 0x20)]);
      const head = Buffer.alloc(20);
      head.write('glTF', 0, 'ascii');
      head.writeUInt32LE(2, 4);
      head.writeUInt32LE(20 + pad.length, 8);
      head.writeUInt32LE(pad.length, 12);
      head.write('JSON', 16, 'ascii');
      const b = Buffer.concat([head, pad]);
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
    };
    const ab = (buf) => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

    it('K30 K31 reddedilen: http:, https:, file:, ftp:, //ağ, göreli yol, ters bölü, javascript:, varlik: (buffers ve images ikisi de)', () => {
      const bad = ['http://example.invalid/x.bin', 'HTTPS://example.invalid/x.png', 'file:///etc/passwd', 'ftp://x/y', '//example.invalid/x', 'kutu.bin', '../x.bin', '..\\x.bin', 'javascript:alert(1)', 'varlik://depo/' + a1, ' data:x', 'studio://app/x'];
      for (const uri of bad) {
        for (const key of ['buffers', 'images']) {
          const e = (() => { try { scanGlb(glbWith({ asset: { version: '2.0' }, [key]: [{ byteLength: 1, uri }] }), schemes); } catch (x) { return x; } return null; })();
          expect(e, `${key}: ${uri}`).toBeInstanceOf(AssetError);
          expect(e.code).toBe('decode');
        }
      }
    });

    function createSetupWithDefaultGltf() {
      // loaders.gltf VERİLMEZ: varsayılan ayrıştırıcı (fetch + scanGlb + GLTFLoader) çalışır
      const assets = createAssets({ config: { ...A, baseUrl: './' }, resolveUrl: async (id) => `blob:test/${id.slice(0, 4)}`, releaseUrl() {}, loaders: {}, warn() {} });
      return { assets };
    }
  });

  describe('Draco yolu göreli ve yerel (K31): varsayılan yükleyici yolunda DRACOLoader kurulumu', () => {
    afterEach(() => {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    });

    async function runDefaultLoad(baseUrl) {
      const { DRACOLoader } = await import('three/examples/jsm/loaders/DRACOLoader.js');
      const setPath = vi.spyOn(DRACOLoader.prototype, 'setDecoderPath');
      const setConfig = vi.spyOn(DRACOLoader.prototype, 'setDecoderConfig');
      const fetched = [];
      vi.stubGlobal('fetch', vi.fn(async (url) => {
        fetched.push(String(url));
        const g = generated()['kutu.glb'];
        return new Response(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength), { status: 200 });
      }));
      const assets = createAssets({ config: { ...A, baseUrl }, resolveUrl: async () => 'blob:test/kutu', releaseUrl() {}, loaders: {}, warn() {} });
      const r = await assets.acquire('gltf', a1).promise.catch((e) => e);
      return { r, setPath, setConfig, fetched, assets };
    }

    it('K31 U-ASSET-RENDER-1 çözücü yolu BASE_URL\'e göreli: "./" + decoders/draco/ (http/file/mutlak yok); wasm kipi (JS yedeği yok)', async () => {
      const { r, setPath, setConfig, fetched } = await runDefaultLoad('./');
      expect(r.scene, r.message).toBeTruthy(); // düz GLB (Draco'suz) gerçek GLTFLoader ile Node'da ayrıştı
      expect(setPath).toHaveBeenCalledTimes(1);
      const path = setPath.mock.calls[0][0];
      expect(path).toBe(`./${A.decoders.dracoDir}/`);
      expect(path).not.toMatch(/^(https?:|file:|\/\/|\/)/i);
      expect(setConfig).toHaveBeenCalledWith({ type: 'wasm' });
      expect(fetched).toEqual(['blob:test/kutu']); // yalnız GLB'nin kendisi
    });

  });

});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-RENDER-2 başvuru sayımı (K39)', () => {
  it('K39 U-ASSET-RENDER-2 son release dispose eder: ilk release doku ve URL\'yi tutar, ikincisi texture.dispose + releaseUrl (bir kez) + sayaçlar 0', async () => {
    const { assets, made, releaseUrl } = setup();
    const l1 = assets.acquire('texture', a1);
    const l2 = assets.acquire('texture', a1);
    await Promise.all([l1.promise, l2.promise]);
    l1.release();
    expect(made.textures[0].dispose).not.toHaveBeenCalled();
    expect(assets.stats()).toMatchObject({ textures: 1, refs: 1 });
    expect(releaseUrl).not.toHaveBeenCalled();
    l1.release(); // çift release sayacı bozmaz
    expect(assets.stats().refs).toBe(1);
    l2.release();
    expect(made.textures[0].dispose).toHaveBeenCalledTimes(1);
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
    expect(releaseUrl).toHaveBeenCalledTimes(1);
    expect(releaseUrl).toHaveBeenCalledWith(a1);
  });

  it('K39 U-ASSET-RENDER-2 release-before-resolve: yükleme sürerken release → söz yine çözülür, sonuç gelince doku HEMEN bırakılır (sızıntı yok)', async () => {
    const gate = deferred();
    const { assets, made, releaseUrl } = setup({ loaders: { image: vi.fn(async () => { await gate.promise; const t = fakeTexture(); made2.push(t); return t; }) } });
    const made2 = [];
    const lease = assets.acquire('texture', a1);
    lease.release(); // söz çözülmeden
    expect(assets.stats().refs).toBe(0);
    gate.resolve();
    const res = await lease.promise; // yine çözülür
    expect(res.texture).toBe(made2[0]);
    await settle();
    expect(made2[0].dispose).toHaveBeenCalledTimes(1);
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
    expect(releaseUrl).toHaveBeenCalledTimes(1);
    void made;
  });

  it('K39 U-ASSET-RENDER-2 dispose(): açık tüm kiralar, doku, video, gltf, durumlar bırakılır; sonrasında yeni kira reddedilir', async () => {
    const { assets, made } = setup();
    const n = assets.forNode('n_1');
    await Promise.all([n.api.texture(a1), n.api.video(b1), n.api.gltf(c1)]);
    expect(assets.status('n_1')).toMatchObject({ state: 'ok' });
    await assets.dispose();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: assets.stats().urls });
    expect(made.textures[0].dispose).toHaveBeenCalled();
    expect(made.videoTextures[0].dispose).toHaveBeenCalled();
    expect(made.gltfs[0].geometry.dispose).toHaveBeenCalled();
    expect(assets.status('n_1')).toBeNull();
    const late = await rejects(assets.acquire('texture', a1).promise);
    expect(late.code).toBe('decode');
  });

});

// ---------------------------------------------------------------------------------------------------------------------
// ---------------------------------------------------------------------------------------------------------------------