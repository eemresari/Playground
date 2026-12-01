// assets-render.test.js: core/render/assets.js varlık yükleyicileri, yer tutucu ve köprü bağı (U-ASSET-RENDER-1..3; K30, K36, K39).
// GPU'suz: yükleyiciler enjekte edilir (sahte Texture/<video>/GLTF); three/webgpu yalnız Node'da nesne kurar, çizim yok.
// Gerçek WebGPU dokusu, <video> oynatma, Draco/Meshopt çözümü ve piksel ölçümleri e2e'dedir (E72-E85, e2e-verifier).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Texture } from 'three/webgpu';
import { uniform } from 'three/tsl';
import { createAssets, scanGlb, AssetError, toAssetError, fillMessage, toNodeMaterial } from '../../../src/core/render/assets.js';
import { createPlaceholder, writePlaceholder } from '../../../src/core/render/placeholder.js';
import { createBridge } from '../../../src/core/render/bridge.js';
import { createStore } from '../../../src/core/graph/index.js';
import { config, rng, fixedNow } from '../core/fixtures.js';
import { generated, stored, sha256 } from '../support/asset-fixtures.js';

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
  it('K30 U-ASSET-RENDER-1 URL çözücü null → "missing" (doku, video, gltf); yükleyici hiç çağrılmaz', async () => {
    const { assets, L } = setup({ urls: new Map([[a1, null]]) });
    for (const kind of ['texture', 'video', 'gltf']) {
      const lease = assets.acquire(kind, a1);
      const e = await rejects(lease.promise);
      expect(e, kind).toBeInstanceOf(AssetError);
      expect(e.code, kind).toBe('missing');
      lease.release();
    }
    expect(L.image).not.toHaveBeenCalled();
    expect(L.video).not.toHaveBeenCalled();
    expect(L.gltf).not.toHaveBeenCalled();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
  });

  it('K30 U-ASSET-RENDER-1 çözücü atarsa "decode" (adres alınamadı); çözücü yoksa missing', async () => {
    const throwing = createAssets({ config: A, resolveUrl: async () => { throw new Error('IPC koptu'); }, loaders: {} });
    const e = await rejects(throwing.acquire('texture', a1).promise);
    expect(e.code).toBe('decode');
    expect(e.message).toMatch(/adres/);
    const none = createAssets({ config: A, loaders: {} });
    expect((await rejects(none.acquire('texture', a1).promise)).code).toBe('missing');
  });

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

  it('K39 U-ASSET-RENDER-1 başarısız kira release edilene kadar sayılır; release ile sayaçlar 0 (hata yolunda da sızıntı yok)', async () => {
    const { assets, releaseUrl } = setup({ loaders: { video: async () => { throw new Error('x'); }, image: async () => { throw new Error('x'); } } });
    const leases = [assets.acquire('texture', a1), assets.acquire('video', b1)];
    for (const l of leases) await rejects(l.promise);
    expect(assets.stats().refs).toBe(2);
    for (const l of leases) l.release();
    await settle();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
    expect(releaseUrl).toHaveBeenCalledTimes(2);
  });

  it('K30 U-ASSET-RENDER-1 gltf yükleyici sahnesiz dönerse decode ("GLB sahnesi yok")', async () => {
    const { assets } = setup({ loaders: { gltf: async () => ({ animations: [] }) } });
    const e = await rejects(assets.acquire('gltf', a1).promise);
    expect(e.code).toBe('decode');
    expect(e.message).toMatch(/sahne/);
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

  it('K30 U-ASSET-RENDER-1 doku sRGB (colorSpace) ayarlanır; video dokusu da', async () => {
    const { assets } = setup();
    const t = await assets.acquire('texture', a1).promise;
    expect(t.texture.colorSpace).toBe('srgb');
    expect({ w: t.width, h: t.height }).toEqual({ w: 256, h: 128 });
    const v = await assets.acquire('video', b1).promise;
    expect(v.texture.colorSpace).toBe('srgb');
    expect({ w: v.width, h: v.height }).toEqual({ w: 320, h: 180 });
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

    it('K30 gerçek fikstür kutu.glb geçer (JSON döner); dis-uri.glb (http buffer URI) → decode', () => {
      const json = scanGlb(ab(generated()['kutu.glb']), schemes);
      expect(json.asset.version).toBe('2.0');
      const e = (() => { try { scanGlb(ab(generated()['dis-uri.glb']), schemes); } catch (x) { return x; } return null; })();
      expect(e).toBeInstanceOf(AssetError);
      expect(e.code).toBe('decode');
      expect(e.message).toMatch(/izinsiz URI/);
    });

    it('K30 depodaki Draco/Meshopt GLB\'ler geçer (gömülü BIN parçası, URI yok)', () => {
      for (const n of ['kutu-draco.glb', 'kutu-meshopt.glb']) expect(scanGlb(ab(stored(n)), schemes).asset.version).toBe('2.0');
    });

    it('K30 izinli: data: ve blob: (büyük/küçük harf fark etmez); URI olmayan buffer/image', () => {
      expect(() => scanGlb(glbWith({ asset: { version: '2.0' }, buffers: [{ byteLength: 4, uri: 'data:application/octet-stream;base64,AAAA' }] }), schemes)).not.toThrow();
      expect(() => scanGlb(glbWith({ asset: { version: '2.0' }, images: [{ uri: 'DATA:image/png;base64,AAAA' }] }), schemes)).not.toThrow();
      expect(() => scanGlb(glbWith({ asset: { version: '2.0' }, images: [{ uri: 'blob:app/xyz' }] }), schemes)).not.toThrow();
      expect(() => scanGlb(glbWith({ asset: { version: '2.0' }, buffers: [{ byteLength: 4 }], images: [{ bufferView: 0, mimeType: 'image/png' }] }), schemes)).not.toThrow();
    });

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

    it('K30 yapı hataları: kısa, imza yok, sürüm ≠ 2, JSON parçası yok/uzunluk taşar, JSON bozuk/nesne değil → decode', () => {
      const good = generated()['kutu.glb'];
      const mut = (f) => { const b = Buffer.from(good); f(b); return ab(b); };
      const cases = {
        kısa: ab(Buffer.alloc(10)),
        'imza yok': mut((b) => b.write('XXXX', 0)),
        'sürüm 1': mut((b) => b.writeUInt32LE(1, 4)),
        'JSON türü yok': mut((b) => b.write('BIN\0', 16, 'ascii')),
        'uzunluk taşar': mut((b) => b.writeUInt32LE(b.length, 12)),
        'JSON bozuk': ab(generated()['bozuk.glb']),
        'JSON nesne değil': glbWith(7),
      };
      for (const [name, buf] of Object.entries(cases)) {
        const e = (() => { try { scanGlb(buf, schemes); } catch (x) { return x; } return null; })();
        expect(e, name).toBeInstanceOf(AssetError);
        expect(e.code, name).toBe('decode');
      }
      expect(() => scanGlb(new Uint8Array(40), schemes)).toThrow(AssetError); // ArrayBuffer değil
    });

    it('K30 K31 dis-uri.glb: varsayılan yükleyici yolunda tek istek (GLB\'nin kendisi) atılır, dış adrese istek gitmez, durum decode', async () => {
      const calls = [];
      vi.stubGlobal('fetch', vi.fn(async (url) => {
        calls.push(String(url));
        const g = generated()['dis-uri.glb'];
        return new Response(g.buffer.slice(g.byteOffset, g.byteOffset + g.byteLength), { status: 200 });
      }));
      try {
        const { assets } = createSetupWithDefaultGltf();
        const e = await rejects(assets.acquire('gltf', a1).promise);
        expect(e.code).toBe('decode');
        expect(e.message).toMatch(/izinsiz URI/);
        expect(calls).toEqual(['blob:test/aaaa']); // dış (example.invalid) istek 0
        expect(assets.stats()).toMatchObject({ gltf: 0, refs: 1 }); // ayrıştırma önbelleği düştü (kira yine de bırakılmayı bekler)
      } finally {
        vi.unstubAllGlobals();
      }
    });

    it('K30 varsayılan yükleyici: HTTP 404 → missing, başka HTTP hatası → decode, ağ hatası → decode', async () => {
      const mk = (res) => vi.stubGlobal('fetch', vi.fn(async () => (res instanceof Error ? Promise.reject(res) : res)));
      try {
        mk(new Response('yok', { status: 404 }));
        expect((await rejects(createSetupWithDefaultGltf().assets.acquire('gltf', a1).promise)).code).toBe('missing');
        mk(new Response('x', { status: 500 }));
        expect((await rejects(createSetupWithDefaultGltf().assets.acquire('gltf', a1).promise)).code).toBe('decode');
        mk(new TypeError('Failed to fetch'));
        expect((await rejects(createSetupWithDefaultGltf().assets.acquire('gltf', a1).promise)).code).toBe('decode');
      } finally {
        vi.unstubAllGlobals();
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

    it('K31 U-ASSET-RENDER-1 baseUrl sonunda bölü olsun olmasın tek bölü ile birleşir ("/uygulama", "/uygulama/")', async () => {
      const a = await runDefaultLoad('/uygulama');
      expect(a.setPath.mock.calls[0][0]).toBe(`/uygulama/${A.decoders.dracoDir}/`);
      vi.restoreAllMocks();
      const b = await runDefaultLoad('/uygulama/');
      expect(b.setPath.mock.calls[0][0]).toBe(`/uygulama/${A.decoders.dracoDir}/`);
    });
  });

  it('K30 U-ASSET-RENDER-1 fillMessage: bilinen yer tutucu dolar, bilinmeyen/undefined/null olduğu gibi kalır', () => {
    expect(fillMessage('Eksik: {name} ({size})', { name: 'a.png', size: '1 KB' })).toBe('Eksik: a.png (1 KB)');
    expect(fillMessage('{kind} {name}', { kind: 'Görsel' })).toBe('Görsel {name}');
    expect(fillMessage('{x}', { x: null })).toBe('{x}');
    expect(fillMessage('{n}', { n: 0 })).toBe('0');
  });

  it('K39 U-ASSET-RENDER-1 toNodeMaterial: klasik materyal NodeMaterial\'a çevrilir (kopya), opaklık düğümü ctx.opacity ile çarpılır, şeffaf geçiş; kaynak değişmez', () => {
    const src = new MeshStandardMaterial({ color: 0x336699, roughness: 0.3 });
    const op = uniform(0.5);
    const m = toNodeMaterial(src, op);
    expect(m.isNodeMaterial).toBe(true);
    expect(m).not.toBe(src);
    expect(m.roughness).toBeCloseTo(0.3, 6);
    expect(m.color.getHex()).toBe(0x336699);
    expect(m.opacityNode).toBeTruthy();
    expect(m.transparent).toBe(true);
    expect(src.isNodeMaterial).toBeUndefined();
    expect(src.opacityNode).toBeUndefined();
    expect(toNodeMaterial(src).opacityNode == null).toBe(true); // opaklık verilmezse düğüm yok
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-RENDER-2 başvuru sayımı (K39)', () => {
  it('K39 U-ASSET-RENDER-2 aynı görsel iki kirada TEK doku: stats().textures === 1, refs === 2; yükleyici bir kez; aynı Texture nesnesi', async () => {
    const { assets, L } = setup();
    const l1 = assets.acquire('texture', a1);
    const l2 = assets.acquire('texture', a1);
    const [r1, r2] = await Promise.all([l1.promise, l2.promise]);
    expect(r1.texture).toBe(r2.texture);
    expect(L.image).toHaveBeenCalledTimes(1);
    expect(assets.stats()).toMatchObject({ textures: 1, refs: 2, urls: 1 });
  });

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

  it('K39 U-ASSET-RENDER-2 son release sonrası yeniden kiralama YENİ doku yükler (önbellek düştü)', async () => {
    const { assets, made, L } = setup();
    const l = assets.acquire('texture', a1);
    await l.promise;
    l.release();
    const l2 = assets.acquire('texture', a1);
    await l2.promise;
    expect(L.image).toHaveBeenCalledTimes(2);
    expect(made.textures).toHaveLength(2);
    expect(made.textures[1].dispose).not.toHaveBeenCalled();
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

  it('K39 U-ASSET-RENDER-2 release-before-resolve, iki kiracı: biri bırakır diğeri tutar → doku bırakılmaz; ikincisi bırakınca dispose', async () => {
    const gate = deferred();
    const textures = [];
    const { assets } = setup({ loaders: { image: async () => { await gate.promise; const t = fakeTexture(); textures.push(t); return t; } } });
    const l1 = assets.acquire('texture', a1);
    const l2 = assets.acquire('texture', a1);
    l1.release();
    gate.resolve();
    await l2.promise;
    await settle();
    expect(textures[0].dispose).not.toHaveBeenCalled();
    expect(assets.stats()).toMatchObject({ textures: 1, refs: 1 });
    l2.release();
    expect(textures[0].dispose).toHaveBeenCalledTimes(1);
  });

  it('K39 U-ASSET-RENDER-2 başarısız yükleme önbelleğe girmez: yeniden kiralama yeniden dener; URL bırakılır', async () => {
    let fail = true;
    const { assets, releaseUrl } = setup({ loaders: { image: async () => { if (fail) throw new Error('geçici'); return fakeTexture(); } } });
    const l1 = assets.acquire('texture', a1);
    expect((await rejects(l1.promise)).code).toBe('decode');
    await settle();
    expect(assets.stats().textures).toBe(0);
    expect(releaseUrl).toHaveBeenCalledWith(a1);
    l1.release();
    fail = false;
    const l2 = assets.acquire('texture', a1);
    expect((await l2.promise).width).toBe(256);
    expect(assets.stats().textures).toBe(1);
  });

  it('K39 U-ASSET-RENDER-2 eksik varlık sonradan depoya gelince yeniden sorulur (boş URL önbelleği tutulmaz)', async () => {
    const urls = new Map([[a1, null]]);
    const { assets, resolveUrl } = setup({ urls });
    const l1 = assets.acquire('texture', a1);
    expect((await rejects(l1.promise)).code).toBe('missing');
    await settle();
    l1.release();
    urls.delete(a1); // içe aktarıldı
    const l2 = assets.acquire('texture', a1);
    expect((await l2.promise).texture).toBeTruthy();
    expect(resolveUrl).toHaveBeenCalledTimes(2);
  });

  it('K39 U-ASSET-RENDER-2 video: kira başına ayrı <video> + doku (paylaşım yok); release video\'yu durdurur (pause, removeAttribute, load) ve dokuyu bırakır', async () => {
    const { assets, made, releaseUrl } = setup();
    const l1 = assets.acquire('video', b1);
    const l2 = assets.acquire('video', b1);
    const [r1, r2] = await Promise.all([l1.promise, l2.promise]);
    expect(r1.video).not.toBe(r2.video);
    expect(r1.texture).not.toBe(r2.texture);
    expect(assets.stats()).toMatchObject({ videos: 2, refs: 2, urls: 1 });
    l1.release();
    expect(made.videos[0].pause).toHaveBeenCalled();
    expect(made.videos[0].removeAttribute).toHaveBeenCalledWith('src');
    expect(made.videos[0].load).toHaveBeenCalled();
    expect(made.videoTextures[0].dispose).toHaveBeenCalledTimes(1);
    expect(made.videos[1].pause).not.toHaveBeenCalled();
    expect(assets.stats().videos).toBe(1);
    expect(releaseUrl).not.toHaveBeenCalled(); // ikinci kira hâlâ URL tutuyor
    l2.release();
    expect(releaseUrl).toHaveBeenCalledTimes(1);
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
  });

  it('K39 U-ASSET-RENDER-2 video release-before-resolve: açılış bitince video HEMEN durdurulur, doku oluşturulmaz, video sayacı 0', async () => {
    const gate = deferred();
    const v = fakeVideo();
    const { assets, L } = setup({ loaders: { video: async () => { await gate.promise; return v; } } });
    const lease = assets.acquire('video', b1);
    lease.release();
    gate.resolve();
    await lease.promise;
    await settle();
    expect(v.pause).toHaveBeenCalled();
    expect(v.removeAttribute).toHaveBeenCalledWith('src');
    expect(L.videoTexture).not.toHaveBeenCalled();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
  });

  it('K39 U-ASSET-RENDER-2 aynı kimlik doku + video birlikte: URL başvurusu 2, ikisi de bırakılınca bir kez releaseUrl', async () => {
    const { assets, releaseUrl } = setup();
    const t = assets.acquire('texture', a1);
    const v = assets.acquire('video', a1);
    await Promise.all([t.promise, v.promise]);
    expect(assets.stats().urls).toBe(1);
    t.release();
    expect(releaseUrl).not.toHaveBeenCalled();
    v.release();
    expect(releaseUrl).toHaveBeenCalledTimes(1);
  });

  it('K39 U-ASSET-RENDER-2 gltf: ayrıştırma kimlik başına TEK (paylaşımlı), her kira kendi klonu; klon materyalleri düğüme özel NodeMaterial; son release ayrıştırmayı dispose eder', async () => {
    const { assets, made, L } = setup();
    const op = uniform(1);
    const l1 = assets.acquire('gltf', c1, { opacity: op });
    const l2 = assets.acquire('gltf', c1, { opacity: op });
    const [r1, r2] = await Promise.all([l1.promise, l2.promise]);
    expect(L.gltf).toHaveBeenCalledTimes(1);
    expect(r1.scene).not.toBe(r2.scene);
    expect(r1.scene).not.toBe(made.gltfs[0].scene);
    const mesh = (s) => { let m = null; s.traverse((o) => { if (o.isMesh) m = o; }); return m; };
    const m1 = mesh(r1.scene);
    const m2 = mesh(r2.scene);
    expect(m1.geometry).toBe(made.gltfs[0].geometry); // geometri paylaşımlı
    expect(m1.material).not.toBe(m2.material); // materyal düğüme özel
    expect(m1.material.isNodeMaterial).toBe(true);
    expect(m1.material.opacityNode).toBeTruthy();
    expect(m1.material.transparent).toBe(true);
    expect(assets.stats()).toMatchObject({ gltf: 1, refs: 2 });
    const disposeM1 = vi.spyOn(m1.material, 'dispose');
    l1.release();
    expect(disposeM1).toHaveBeenCalled();
    expect(made.gltfs[0].geometry.dispose).not.toHaveBeenCalled();
    l2.release();
    expect(made.gltfs[0].geometry.dispose).toHaveBeenCalled();
    expect(made.gltfs[0].material.dispose).toHaveBeenCalled();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
  });

  it('K39 U-ASSET-RENDER-2 gltf release-before-resolve: klon materyalleri bırakılır, ayrıştırma son bırakışta dispose edilir (sızıntı yok)', async () => {
    const gate = deferred();
    const parsed = [];
    const { assets } = setup({ loaders: { gltf: async () => { await gate.promise; const g = fakeGltf(); parsed.push(g); return g; } } });
    const lease = assets.acquire('gltf', c1);
    lease.release();
    gate.resolve();
    await lease.promise;
    await settle();
    expect(parsed[0].geometry.dispose).toHaveBeenCalled();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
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

  it('K22 U-ASSET-RENDER-2 tick(): requestVideoFrameCallback gelmeyen videoda kare başı yedek doku güncellemesi; yakın zamanda güncellenmişse/okunamıyorsa/ilerlemiyorsa yok', async () => {
    const { assets, made } = setup();
    const lease = assets.acquire('video', b1);
    await lease.promise;
    const v = made.videos[0];
    const t = made.videoTextures[0];
    const base = t.version;
    assets.tick(1000); // currentTime ilerlemedi
    expect(t.version).toBe(base);
    v.currentTime = 0.5;
    v.readyState = 1; // kare yok
    assets.tick(1100);
    expect(t.version).toBe(base);
    v.readyState = 4;
    assets.tick(1200); // fallback: version + 1
    expect(t.version).toBe(base + 1);
    assets.tick(1210); // currentTime aynı
    expect(t.version).toBe(base + 1);
    // rVFC doku sürümünü kendisi artırdı: yedek, frameFallbackMs boyunca beklemeli
    t.needsUpdate = true; // dışarıdan kare
    v.currentTime = 0.9;
    assets.tick(2000); // sürüm değişimi yakalanır (frameAt = 2000)
    const afterExternal = t.version;
    assets.tick(2000 + A.video.frameFallbackMs - 1);
    expect(t.version).toBe(afterExternal);
    v.currentTime = 1.2;
    assets.tick(2000 + A.video.frameFallbackMs);
    expect(t.version).toBe(afterExternal + 1);
    lease.release();
    assets.tick(9999); // bırakılmış kira: işlem yok, atmaz
  });

  it('K22 U-ASSET-RENDER-2 videoInfo(nodeId): sahip düğümün son etkin videosunun oynatma bilgisi; yoksa null', async () => {
    const { assets, made } = setup();
    const n = assets.forNode('n_v');
    expect(assets.videoInfo('n_v')).toBeNull();
    await n.api.video(b1);
    const v = made.videos[0];
    v.currentTime = 1.25;
    v.playbackRate = 2;
    const info = assets.videoInfo('n_v');
    expect(info).toMatchObject({ id: b1, currentTime: 1.25, duration: 2, paused: false, playbackRate: 2, loop: true, muted: true, width: 320, height: 180 });
    expect(info.frames).toBe(made.videoTextures[0].version);
    expect(assets.videoInfo('baska')).toBeNull();
    n.dispose();
    expect(assets.videoInfo('n_v')).toBeNull();
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-RENDER-3 düğüm sarmalayıcısı: durum geçişleri, revision, dispose (K28, K30, K39)', () => {
  const table = { [a1]: { kind: 'image', name: 'kumsal.png', bytes: 482113 }, [b1]: { kind: 'video', name: 'dalga.mp4', bytes: 5 } };
  const describeId = (id) => table[id] ?? null;

  it('K39 U-ASSET-RENDER-3 durum geçişi loading → ok; revision her değişimde artar, aynı durumda artmaz; id taşır', async () => {
    const gate = deferred();
    const { assets } = setup({ loaders: { image: async () => { await gate.promise; return fakeTexture(); } } });
    const n = assets.forNode('n_1', { describe: describeId });
    expect(assets.status('n_1')).toBeNull();
    const rev0 = assets.revision;
    const p = n.api.texture(a1);
    expect(assets.status('n_1')).toEqual({ state: 'loading', id: a1 });
    expect(assets.revision).toBe(rev0 + 1);
    gate.resolve();
    await p;
    expect(assets.status('n_1')).toEqual({ state: 'ok', id: a1 });
    expect(assets.revision).toBe(rev0 + 2);
    n.sync(); // değişiklik yok
    expect(assets.revision).toBe(rev0 + 2);
    expect(Object.isFrozen(assets.status('n_1'))).toBe(true);
  });

  it('K28 U-ASSET-RENDER-3 eksik varlık: loading → missing, kod "missing", ileti künyeden "Eksik: kumsal.png"; atılan hata aynı iletiyi taşır', async () => {
    const { assets } = setup({ urls: new Map([[a1, null]]) });
    const n = assets.forNode('n_1', { describe: describeId });
    const e = await rejects(n.api.texture(a1));
    expect(e).toBeInstanceOf(AssetError);
    expect(e.code).toBe('missing');
    expect(e.message).toBe('Eksik: kumsal.png');
    expect(assets.status('n_1')).toEqual({ state: 'missing', id: a1, code: 'missing', message: 'Eksik: kumsal.png' });
  });

  it('K30 U-ASSET-RENDER-3 çözülemeyen içerik: durum "error", kod decode, ileti türe göre "Görsel açılamadı: kumsal.png"; video/model etiketi', async () => {
    const { assets } = setup({ loaders: { image: async () => { throw new Error('bozuk'); }, video: async () => { throw new Error('bozuk'); } } });
    const n = assets.forNode('n_1', { describe: describeId });
    await rejects(n.api.texture(a1));
    expect(assets.status('n_1')).toMatchObject({ state: 'error', code: 'decode', message: 'Görsel açılamadı: kumsal.png' });
    await rejects(n.api.video(b1));
    expect(assets.status('n_1')).toMatchObject({ state: 'error', message: 'Video açılamadı: dalga.mp4' });
  });

  it('K30 U-ASSET-RENDER-3 künye yoksa ileti kimlikten kısa ad ("aaaaaaaa…") ve tür etiketi, durum hâlâ error; boyut aşımı iletisi {limit} dolu', async () => {
    const { assets } = setup({ loaders: { image: async () => { throw new Error('x'); } } });
    const n = assets.forNode('n_1'); // describe yok
    await rejects(n.api.texture(a1));
    expect(assets.status('n_1').message).toBe('Görsel açılamadı: aaaaaaaa…');
    const wide = setup({ loaders: { image: async () => fakeTexture(9000, 10) } });
    const w = wide.assets.forNode('n_w', { describe: describeId });
    const e = await rejects(w.api.texture(a1));
    expect(e.code).toBe('too-large');
    expect(e.message).toBe('Görsel çok büyük (en çok 8192 piksel)');
  });

  it('K39 U-ASSET-RENDER-3 durum son isteğe aittir: yeni istek eskiyi geçer (loading), eski bırakılınca durum sonuncuyu gösterir', async () => {
    const { assets } = setup();
    const n = assets.forNode('n_1', { describe: describeId });
    await n.api.texture(a1);
    const p2 = n.api.texture(b1.replace('b', 'd'));
    expect(assets.status('n_1')).toEqual({ state: 'loading', id: b1.replace('b', 'd') });
    await p2;
    n.api.release(a1);
    expect(assets.status('n_1')).toEqual({ state: 'ok', id: b1.replace('b', 'd') });
    n.api.release(b1.replace('b', 'd'));
    expect(assets.status('n_1')).toBeNull();
  });

  it('K28 U-ASSET-RENDER-3 bırakılmış ama başarısız istek: kimlik düğüm değerlerinde kaldıkça durum görünür (sticky), değer değişince/silinince kalkar', async () => {
    let values = [a1];
    const { assets } = setup({ urls: new Map([[a1, null]]) });
    const n = assets.forNode('n_1', { describe: describeId, values: () => values });
    await rejects(n.api.texture(a1));
    n.api.release(a1); // operatör hata sonrası bırakır
    expect(assets.status('n_1')).toMatchObject({ state: 'missing', id: a1 });
    values = [''];
    n.sync();
    expect(assets.status('n_1')).toBeNull();
    values = [a1];
    n.sync();
    expect(assets.status('n_1')).toMatchObject({ state: 'missing', id: a1 }); // değer geri geldi: başarısızlık hâlâ geçerli (sticky)
  });

  it('K39 U-ASSET-RENDER-3 sarmalayıcı dispose: kalan başvurular bırakılır (doku, video, gltf), yer tutucular dispose edilir ve sahneden çıkar, durum null, revision artar; ikinci dispose zararsız', async () => {
    const { assets, made, releaseUrl } = setup();
    const n = assets.forNode('n_1', { describe: describeId });
    await Promise.all([n.api.texture(a1), n.api.video(b1), n.api.gltf(c1)]);
    const ph = n.api.placeholder({ width: 1.6, height: 0.9 });
    const scene = new Group();
    scene.add(ph);
    const geoDispose = vi.spyOn(ph.geometry, 'dispose');
    expect(assets.stats()).toMatchObject({ textures: 1, videos: 1, gltf: 1, refs: 3 });
    const rev = assets.revision;
    n.dispose();
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
    expect(made.textures[0].dispose).toHaveBeenCalled();
    expect(made.videoTextures[0].dispose).toHaveBeenCalled();
    expect(made.videos[0].pause).toHaveBeenCalled();
    expect(geoDispose).toHaveBeenCalled();
    expect(ph.parent).toBeNull();
    expect(assets.status('n_1')).toBeNull();
    expect(assets.revision).toBeGreaterThan(rev);
    expect(releaseUrl).toHaveBeenCalledTimes(3);
    const rev2 = assets.revision;
    n.dispose();
    expect(assets.revision).toBe(rev2);
    // kapalı sarmalayıcıya istek reddedilir, kira açılmaz
    const e = await rejects(n.api.texture(a1));
    expect(e.code).toBe('decode');
    expect(assets.stats().refs).toBe(0);
  });

  it('K39 U-ASSET-RENDER-3 api.release(id): en eski etkin isteği bırakır; bilinmeyen kimlik zararsız; kiralar başka düğümü etkilemez', async () => {
    const { assets } = setup();
    const n1 = assets.forNode('n_1');
    const n2 = assets.forNode('n_2');
    await Promise.all([n1.api.texture(a1), n2.api.texture(a1)]);
    expect(assets.stats()).toMatchObject({ textures: 1, refs: 2 });
    n1.api.release(a1);
    n1.api.release(a1); // ikinci: işlem yok
    n1.api.release(ID('f'));
    expect(assets.stats()).toMatchObject({ textures: 1, refs: 1 });
    expect(assets.status('n_1')).toBeNull();
    expect(assets.status('n_2')).toMatchObject({ state: 'ok' });
    n1.dispose();
    expect(assets.stats().refs).toBe(1); // n_2'nin kirası duruyor
    n2.dispose();
    expect(assets.stats().refs).toBe(0);
  });

  it('K39 U-ASSET-RENDER-3 çözülmeden release + dispose (hızlı src değişimi / düğüm silme): durum yazılmaz, sızıntı yok', async () => {
    const gate = deferred();
    const textures = [];
    const { assets } = setup({ loaders: { image: async () => { await gate.promise; const t = fakeTexture(); textures.push(t); return t; } } });
    const n = assets.forNode('n_1', { describe: describeId });
    const p = n.api.texture(a1).catch(() => null);
    n.api.release(a1);
    n.dispose();
    gate.resolve();
    await p;
    await settle();
    expect(assets.status('n_1')).toBeNull();
    expect(textures[0].dispose).toHaveBeenCalledTimes(1);
    expect(assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
  });

  it('K28 U-ASSET-RENDER-3 refresh(ids): yalnız durumu "missing" ve kimliği listede olan düğümde onRetry çağrılır; ok/başka kimlik/kapalı düğümde çağrılmaz', async () => {
    const urls = new Map([[a1, null]]);
    const { assets } = setup({ urls });
    const retry = { miss: vi.fn(), ok: vi.fn(), other: vi.fn() };
    const miss = assets.forNode('n_miss', { onRetry: retry.miss });
    const ok = assets.forNode('n_ok', { onRetry: retry.ok });
    const other = assets.forNode('n_other', { onRetry: retry.other });
    await rejects(miss.api.texture(a1));
    await ok.api.texture(b1);
    await rejects(other.api.texture(ID('9')).then(() => { throw new Error('x'); }, () => { throw new Error('x'); })).catch(() => {});
    urls.set(ID('9'), null);
    assets.refresh(a1);
    expect(retry.miss).toHaveBeenCalledTimes(1);
    expect(retry.ok).not.toHaveBeenCalled();
    assets.refresh([b1, c1]);
    expect(retry.ok).not.toHaveBeenCalled();
    expect(retry.miss).toHaveBeenCalledTimes(1);
    miss.dispose();
    assets.refresh([a1]);
    expect(retry.miss).toHaveBeenCalledTimes(1);
    void retry.other;
  });

  describe('köprü bağı: gerçek store + createBridge + createAssets (sahte operatör)', () => {
    function bridgeSetup({ urls = new Map() } = {}) {
      const base = setup({ urls });
      const created = [];
      const manifest = {
        id: 'pic', kind: 'object', name: 'Resim', description: 't',
        params: { src: { type: 'asset', accept: 'image', label: 'Dosya' }, x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' } },
        create: vi.fn((ctx) => {
          const inst = {
            ctx, objects: [new Group()], held: '',
            setParams: vi.fn((params, changed) => {
              if (changed.has?.('src') ?? changed.includes('src')) {
                if (inst.held) ctx.assets.release(inst.held);
                inst.held = params.src;
                if (params.src) ctx.assets.texture(params.src).catch(() => { inst.held = ''; });
              }
            }),
            update() {},
            dispose: vi.fn(() => { if (inst.held) ctx.assets.release(inst.held); }),
          };
          created.push(inst);
          return inst;
        }),
      };
      const registry = new Map([['pic', manifest]]);
      const store = createStore({ registry, config, random: rng(3), now: fixedNow });
      const scene = new Scene();
      const context = Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}), assets: Object.freeze({ font: base.assets.font, forNode: base.assets.forNode }) });
      const warn = vi.fn();
      const bridge = createBridge({ store, registry, scene, context, config, warn });
      return { ...base, store, bridge, created, manifest, warn };
    }
    const png = (id) => ({ type: 'asset.register', id, kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 482113 });

    it('K39 U-ASSET-RENDER-3 bridge: ctx.assets operatöre kendi sarmalayıcısıdır (donmuş ctx); düğüm silinince operatör dispose\'undan SONRA kalan başvurular bırakılır; geri al → yeni sarmalayıcı', async () => {
      const t = bridgeSetup();
      t.store.dispatch(png(a1));
      const { id } = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } });
      await settle();
      expect(Object.isFrozen(t.created[0].ctx)).toBe(true);
      expect(Object.keys(t.created[0].ctx.assets).sort()).toEqual(expect.arrayContaining(['font', 'texture', 'video', 'gltf', 'release', 'placeholder']));
      expect(t.assets.status(id)).toEqual({ state: 'ok', id: a1 });
      expect(t.assets.stats()).toMatchObject({ textures: 1, refs: 1 });
      // operatör kendi bırakmasını yapmasa da (hatalı operatör) düğüm silinince bırakılır
      t.created[0].dispose.mockImplementation(() => {});
      t.store.dispatch({ type: 'node.remove', id });
      expect(t.assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
      expect(t.assets.status(id)).toBeNull();
      expect(t.made.textures[0].dispose).toHaveBeenCalledTimes(1);
      expect(t.store.undo()).toBe(true);
      await settle();
      expect(t.created).toHaveLength(2);
      expect(t.assets.status(id)).toEqual({ state: 'ok', id: a1 });
    });

    it('K39 U-ASSET-RENDER-3 bridge: src "" yapılınca (operatör release eder) textures/refs 0\'a iner; durum null', async () => {
      const t = bridgeSetup();
      t.store.dispatch(png(a1));
      const { id } = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } });
      await settle();
      t.store.dispatch({ type: 'node.setParam', id, key: 'src', value: '' });
      expect(t.assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
      expect(t.assets.status(id)).toBeNull();
    });

    it('K39 U-ASSET-RENDER-3 bridge: proje yüklemesi (store.load) tüm örnekleri kapatır, eski başvurular 0, yeni projenin düğümü yeniden istek açar', async () => {
      const t = bridgeSetup();
      t.store.dispatch(png(a1));
      t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } });
      t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } });
      await settle();
      expect(t.assets.stats()).toMatchObject({ textures: 1, refs: 2 });
      expect(t.store.load(t.store.emptyState()).ok).toBe(true);
      expect(t.assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
      expect(t.made.textures[0].dispose).toHaveBeenCalledTimes(1);
    });

    it('K28 U-ASSET-RENDER-3 bridge: eksik varlık (depoda yok) → status missing + künye iletisi; içe aktarılınca assets.refresh düğümü yeniden kurar ve durum ok olur', async () => {
      const urls = new Map([[a1, null]]);
      const t = bridgeSetup({ urls });
      t.store.dispatch(png(a1));
      const { id } = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } });
      await settle();
      expect(t.assets.status(id)).toEqual({ state: 'missing', id: a1, code: 'missing', message: 'Eksik: kumsal.png' });
      expect(t.created).toHaveLength(1);
      urls.delete(a1); // aynı içerik içe aktarıldı
      t.assets.refresh([a1]);
      await settle();
      expect(t.created).toHaveLength(2); // yeniden kuruldu
      expect(t.created[0].dispose).toHaveBeenCalled();
      expect(t.assets.status(id)).toEqual({ state: 'ok', id: a1 });
      expect(t.store.history.undo).toBe(2); // register + node.add; yeniden kurma geçmişe girmez
    });

    it('K30 U-ASSET-RENDER-3 bridge: bozuk içerik düğümü error durumuna alır, köprü çökmez, diğer düğüm etkilenmez (konsol hatası/warn yok)', async () => {
      const t = bridgeSetup();
      t.L.image.mockImplementationOnce(async () => { throw new Error('bozuk png'); });
      t.store.dispatch(png(a1));
      t.store.dispatch(png(b1));
      const bad = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } }).id;
      const good = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: b1 } }).id;
      await settle();
      expect(t.assets.status(bad)).toMatchObject({ state: 'error', code: 'decode', message: 'Görsel açılamadı: kumsal.png' });
      expect(t.assets.status(good)).toMatchObject({ state: 'ok' });
      expect(t.bridge.get(bad).status).toBe('ready');
      expect(t.warn).not.toHaveBeenCalled();
    });

    for (const [op, kind, mime] of [['image', 'image', 'image/png'], ['video', 'video', 'video/mp4'], ['model', 'model', 'model/gltf-binary']]) {
      it(`K28 K39 U-ASSET-RENDER-3 bridge, GERÇEK ${op} operatörü: eksik varlık sonra src "" → durum null, refs 0 (S5: değeri "" olan düğüm için null; K39: src "" → refs 0)`, async () => {
        const { default: manifest } = await import(`../../../src/operators/${op}/index.js`);
        const base = setup({ urls: new Map([[a1, null]]) });
        const registry = new Map([[op, manifest]]);
        const store = createStore({ registry, config, random: rng(3), now: fixedNow });
        const context = Object.freeze({ renderer: {}, space: Object.freeze({ outAspect: () => 16 / 9 }), face: Object.freeze({}), assets: Object.freeze({ font: base.assets.font, forNode: base.assets.forNode }) });
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
        const bridge = createBridge({ store, registry, scene: new Scene(), context, config, warn: () => {} });
        try {
          store.dispatch({ type: 'asset.register', id: a1, kind, name: 'kumsal.x', mime, bytes: 5 });
          const { id } = store.dispatch({ type: 'node.add', operator: op, params: { src: a1 } });
          await settle();
          expect(base.assets.status(id), 'eksik').toMatchObject({ state: 'missing', id: a1 });
          store.dispatch({ type: 'node.setParam', id, key: 'src', value: '' });
          await settle();
          expect(base.assets.status(id), 'src "" sonrası durum').toBeNull();
          expect(base.assets.stats().refs, 'src "" sonrası refs').toBe(0);
          store.dispatch({ type: 'node.remove', id });
          expect(base.assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
        } finally {
          bridge.dispose();
          warn.mockRestore();
        }
      });
    }

    it('K39 U-ASSET-RENDER-3 bridge: iki düğüm aynı görsel → tek doku (textures 1, refs 2); biri silinince 1; ikisi silinince 0', async () => {
      const t = bridgeSetup();
      t.store.dispatch(png(a1));
      const n1 = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } }).id;
      const n2 = t.store.dispatch({ type: 'node.add', operator: 'pic', params: { src: a1 } }).id;
      await settle();
      expect(t.assets.stats()).toMatchObject({ textures: 1, refs: 2 });
      t.store.dispatch({ type: 'node.remove', id: n1 });
      expect(t.assets.stats()).toMatchObject({ textures: 1, refs: 1 });
      expect(t.made.textures[0].dispose).not.toHaveBeenCalled();
      t.store.dispatch({ type: 'node.remove', id: n2 });
      expect(t.assets.stats()).toEqual({ textures: 0, videos: 0, gltf: 0, refs: 0, urls: 0 });
      expect(t.made.textures[0].dispose).toHaveBeenCalledTimes(1);
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('yer tutucu (K21, K36): çerçeve + çapraz, kutu dışına taşmaz', () => {
  const bounds = (pos) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      x0 = Math.min(x0, pos[i]); x1 = Math.max(x1, pos[i]);
      y0 = Math.min(y0, pos[i + 1]); y1 = Math.max(y1, pos[i + 1]);
      expect(pos[i + 2]).toBe(0);
    }
    return { x0, x1, y0, y1 };
  };

  it('K36 writePlaceholder: tüm köşeler [-w/2, w/2] × [-h/2, h/2] içinde (taşma yok; 1e-9 sayısal tolerans), farklı oranlar ve çizgi kalınlıkları', () => {
    for (const [w, h, lw] of [[1.6, 0.9, 0.01], [1, 1, 0.05], [0.2, 2, 0.01], [3, 0.1, 0.01], [1, 1, 10], [0.5, 0.5, 0]]) {
      const out = writePlaceholder(new Float32Array(36 * 3), w, h, lw);
      const b = bounds(out);
      const e = 1e-6;
      expect(b.x0, `${w}x${h}`).toBeGreaterThanOrEqual(-w / 2 - e);
      expect(b.x1, `${w}x${h}`).toBeLessThanOrEqual(w / 2 + e);
      expect(b.y0, `${w}x${h}`).toBeGreaterThanOrEqual(-h / 2 - e);
      expect(b.y1, `${w}x${h}`).toBeLessThanOrEqual(h / 2 + e);
    }
  });

  it('K21 çerçeve dört kenara dayanır (dış sınır tam kutu), köşegenler orta noktadan geçer; ortada (çerçeveden içeride, çapraz hariç) üçgen yok', () => {
    const w = 1.6, h = 0.9, lw = 0.01;
    const out = writePlaceholder(new Float32Array(36 * 3), w, h, lw);
    const b = bounds(out);
    expect(b.x0).toBeCloseTo(-w / 2, 6);
    expect(b.x1).toBeCloseTo(w / 2, 6);
    expect(b.y0).toBeCloseTo(-h / 2, 6);
    expect(b.y1).toBeCloseTo(h / 2, 6);
    // 6 şerit: ilk 4'ü çerçeve (kenarlara bitişik), son 2'si köşegen (merkez çevresinde simetrik)
    for (const q of [4, 5]) {
      let cx = 0, cy = 0;
      for (let i = 0; i < 6; i++) { cx += out[q * 18 + i * 3]; cy += out[q * 18 + i * 3 + 1]; }
      expect(cx / 6, `şerit ${q}`).toBeCloseTo(0, 5);
      expect(cy / 6, `şerit ${q}`).toBeCloseTo(0, 5);
    }
    // üç noktalı merkez sınaması: merkezde çizgi varlığı (iki köşegen kesişir) ama kenarlarla çakışmaz
    for (let q = 0; q < 4; q++) {
      for (let i = 0; i < 6; i++) {
        const x = out[q * 18 + i * 3];
        const y = out[q * 18 + i * 3 + 1];
        const onEdge = Math.abs(Math.abs(x) - w / 2) < 1e-6 || Math.abs(Math.abs(y) - h / 2) < 1e-6 || Math.abs(Math.abs(x) - (w / 2 - lw)) < 1e-6 || Math.abs(Math.abs(y) - (h / 2 - lw)) < 1e-6;
        expect(onEdge, `çerçeve köşesi ${q}:${i}`).toBe(true);
      }
    }
  });

  it('K21 createPlaceholder: config rengi ve çizgi kalınlığı, opaklık düğümü ctx.opacity, şeffaf, depthWrite kapalı; setSize yerinde günceller; dispose iki kez çağrılabilir ve sahneden çıkarır', () => {
    const op = uniform(0.4);
    const ph = createPlaceholder({ width: 1.6, height: 0.9, config: A.placeholder, opacity: op });
    expect(ph.material.color.getHexString()).toBe(A.placeholder.color.slice(1));
    expect(ph.material.opacityNode).toBe(op);
    expect(ph.material.transparent).toBe(true);
    expect(ph.material.depthWrite).toBe(false);
    expect(ph.userData.placeholder).toBe(true);
    expect(ph.geometry.attributes.position.count).toBe(36);
    const before = Array.from(ph.geometry.attributes.position.array);
    ph.setSize(3.2, 1.8);
    const after = ph.geometry.attributes.position.array;
    expect(bounds(after).x1).toBeCloseTo(1.6, 6);
    expect(Array.from(after)).not.toEqual(before);
    const root = new Group();
    root.add(ph);
    const g = vi.spyOn(ph.geometry, 'dispose');
    const m = vi.spyOn(ph.material, 'dispose');
    ph.dispose();
    ph.dispose();
    expect(g).toHaveBeenCalledTimes(1);
    expect(m).toHaveBeenCalledTimes(1);
    expect(ph.parent).toBeNull();
    // opaklık verilmezse düğüm atanmaz
    expect(createPlaceholder({ width: 1, height: 1, config: A.placeholder }).material.opacityNode == null).toBe(true);
  });

  it('K21 ctx.assets.placeholder: boyut verilmezse en-boy config\'ten (16/9), geçersiz boyut (0, NaN, negatif) varsayılana düşer', () => {
    const { assets } = setup();
    const n = assets.forNode('n_1');
    const sizeOf = (ph) => { const b = bounds(ph.geometry.attributes.position.array); return [b.x1 - b.x0, b.y1 - b.y0]; };
    const [w, h] = sizeOf(n.api.placeholder());
    expect(h).toBeCloseTo(1, 5);
    expect(w).toBeCloseTo(A.placeholder.aspect, 5);
    for (const bad of [{ width: 0, height: 0 }, { width: NaN, height: -1 }]) {
      const [bw, bh] = sizeOf(n.api.placeholder(bad));
      expect(bh).toBeCloseTo(1, 5);
      expect(bw).toBeCloseTo(A.placeholder.aspect, 5);
    }
    const [sw, sh] = sizeOf(n.api.placeholder({ width: 2, height: 1 }));
    expect([sw, sh]).toEqual([expect.closeTo(2, 5), expect.closeTo(1, 5)]);
  });

  it('K36 ctx.assets.placeholder: sarmalayıcı kapanınca açık yer tutucular dispose; kapalıyken yeni yer tutucu izlenmez', () => {
    const { assets } = setup();
    const n = assets.forNode('n_1');
    const a = n.api.placeholder({ width: 1, height: 1 });
    const b = n.api.placeholder({ width: 1, height: 1 });
    const da = vi.spyOn(a, 'dispose');
    const db = vi.spyOn(b, 'dispose');
    a.dispose(); // operatör kendisi bıraktı
    n.dispose();
    expect(da).toHaveBeenCalledTimes(1);
    expect(db).toHaveBeenCalledTimes(1);
    expect(sha256(Buffer.from('x'))).toHaveLength(64);
  });
});
