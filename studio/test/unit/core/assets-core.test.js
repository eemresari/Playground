// assets-core.test.js: F6b varlık çekirdeği ve graph varlık kuralları (U-ASSET-1..7; K29, K33 kısmı, K39 kısmı, K40).
// Saf mantık: core/assets (sniff, validate), asset ParamSpec, asset.register, kural 9, bağlanamazlık. Node'da çalışır.
// Fikstürler support/asset-fixtures.js (üretilenler bellekte, depodakiler test/fixtures/assets/).
import { describe, it, expect } from 'vitest';
import * as v from 'valibot';
import { sniff, looksLikeJson, toBytes, checkId, sanitizeName, codePointLength, limitFor, formatBytes, assetError, checkKind, checkSize, AssetError } from '../../../src/core/assets/index.js';
import { sniff as electronSniff, storeFilePattern, mimeByExt } from '../../../electron/lib/assets.js';
import { createStore, paramSchema, specDefault, referencedAssetIds, getModel, checkAssetParams } from '../../../src/core/graph/index.js';
import { validateManifest, paramDefaults } from '../../../src/operators/validate.js';
import { config, rng, fixedNow } from './fixtures.js';
import { generated, stored, fixture, sha256 } from '../support/asset-fixtures.js';
import { strip, read, studioRoot } from '../support/scan.js';
import { join } from 'node:path';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { buildGenerated, makeGeneratedAssets, checkStored, readKaynak, glbExtensions, storedDir } from '../../../scripts/make-asset-fixtures.mjs';
import { e2e } from '../../e2e/e2e.config.js';

const A = config.assets;
const S = A.signatures;
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
/** Bayt dizisi → Uint8Array; sayı, metin (ASCII) ve bayt dizisi karışık verilebilir. */
const B = (...parts) => Uint8Array.from(parts.flatMap((p) => (typeof p === 'string' ? ascii(p) : Array.isArray(p) ? p : [p])));
const u32le = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const u32be = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const PNG = B(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 'IHDR');

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-1 sniff (K29: içerik imzası, uzantıya bakılmaz)', () => {
  const positives = [
    ['PNG', PNG, { kind: 'image', mime: 'image/png', ext: 'png' }],
    ['JPEG', B(0xff, 0xd8, 0xff, 0xe0, 0, 16, 'JFIF'), { kind: 'image', mime: 'image/jpeg', ext: 'jpg' }],
    ['WebP', B('RIFF', u32le(1234), 'WEBP', 'VP8L'), { kind: 'image', mime: 'image/webp', ext: 'webp' }],
    ['MP4 (isom)', B(u32be(32), 'ftyp', 'isom', u32be(512)), { kind: 'video', mime: 'video/mp4', ext: 'mp4' }],
    ['MP4 (mp42)', B(u32be(24), 'ftyp', 'mp42', u32be(0)), { kind: 'video', mime: 'video/mp4', ext: 'mp4' }],
    ['MOV (qt)', B(u32be(20), 'ftyp', 'qt  ', u32be(0)), { kind: 'video', mime: 'video/mp4', ext: 'mp4' }],
    ['WebM', B(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86), { kind: 'video', mime: 'video/webm', ext: 'webm' }],
    ['GLB v2', B('glTF', u32le(2), u32le(1000)), { kind: 'model', mime: 'model/gltf-binary', ext: 'glb' }],
  ];
  for (const [name, bytes, want] of positives) {
    it(`K29 U-ASSET-1 olumlu: ${name} → ${want.mime}`, () => {
      expect(sniff(bytes, S)).toEqual(want);
    });
  }

  const negatives = [
    ['SVG metni', B('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['GIF89a', B('GIF89a', 1, 0, 1, 0)],
    ['GIF87a', B('GIF87a', 1, 0, 1, 0)],
    ['AVIF (ftyp avif)', B(u32be(28), 'ftyp', 'avif', u32be(0), 'mif1')],
    ['AVIF dizisi (avis)', B(u32be(28), 'ftyp', 'avis', u32be(0))],
    ['HEIC (heic)', B(u32be(24), 'ftyp', 'heic', u32be(0))],
    ['HEIC (heix)', B(u32be(24), 'ftyp', 'heix', u32be(0))],
    ['HEIF (mif1)', B(u32be(24), 'ftyp', 'mif1', u32be(0))],
    ['HEIF dizisi (msf1)', B(u32be(24), 'ftyp', 'msf1', u32be(0))],
    ['HEVC (hevc)', B(u32be(24), 'ftyp', 'hevc', u32be(0))],
    ['RIFF WAVE', B('RIFF', u32le(100), 'WAVE', 'fmt ')],
    ['RIFF AVI', B('RIFF', u32le(100), 'AVI ', 'LIST')],
    ['GLB sürüm 1', B('glTF', u32le(1), u32le(100))],
    ['GLB sürüm 3', B('glTF', u32le(3), u32le(100))],
    ['GLB sürüm baytları büyük-endian (0,0,0,2)', B('glTF', 0, 0, 0, 2)],
    ['.gltf JSON', B('{"asset":{"version":"2.0"}}')],
    ['boş', B()],
    ['3 bayt (PNG başı)', B(0x89, 0x50, 0x4e)],
    ['3 bayt (WebM başı)', B(0x1a, 0x45, 0xdf)],
    ['ftyp ama marka okunamıyor (11 bayt)', B(u32be(24), 'ftyp', 'iso')],
    ['yalnız ftyp (8 bayt)', B(u32be(24), 'ftyp')],
    ['PNG imzası bir bayt eksik', B(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a)],
    ['RIFF ama WEBP yok (kısa)', B('RIFF', u32le(1), 'WEB')],
  ];
  for (const [name, bytes] of negatives) {
    it(`K29 U-ASSET-1 olumsuz: ${name} → null`, () => {
      expect(sniff(bytes, S)).toBeNull();
    });
  }

  it('girdi türleri: ArrayBuffer ve DataView olumlu; sayı/metin/null/undefined → null; imza tablosu dizi değilse null', () => {
    expect(sniff(PNG.buffer.slice(PNG.byteOffset, PNG.byteOffset + PNG.byteLength), S)?.ext).toBe('png');
    expect(sniff(new DataView(PNG.buffer, PNG.byteOffset, PNG.byteLength), S)?.ext).toBe('png');
    // Uint8Array görünümü ofsetli bir tamponun içinde: ofset gözetilir
    const pad = new Uint8Array(10 + PNG.length);
    pad.set(PNG, 10);
    expect(sniff(pad.subarray(10), S)?.ext).toBe('png');
    for (const bad of [42, 'PNG', null, undefined, {}, []]) expect(sniff(bad, S)).toBeNull();
    expect(sniff(PNG, null)).toBeNull();
    expect(sniff(PNG, [])).toBeNull();
  });

  it('toBytes: kopyasız görünüm; tanınmayan girdi null', () => {
    const u = new Uint8Array([1, 2, 3]);
    expect(toBytes(u)).toBe(u);
    expect(toBytes(u.buffer)).toEqual(u);
    expect(toBytes(new Uint16Array([1]))).toHaveLength(2);
    expect(toBytes('x')).toBeNull();
  });

  it('imza tablosu veridir: yeni bir imza (config kopyası) tanınır, uzantıya bakılmaz', () => {
    const table = [...S, { kind: 'image', mime: 'image/x-deneme', ext: 'dnm', match: [{ offset: 2, hex: 'cafe' }] }];
    expect(sniff(B(0, 0, 0xca, 0xfe), table)).toEqual({ kind: 'image', mime: 'image/x-deneme', ext: 'dnm' });
    expect(sniff(B(0, 0, 0xca, 0xfe), S)).toBeNull();
  });

  it('gerçek fikstürler: depodakiler beklenen türe, sahte/ret fikstürleri null, bozuk-ama-imzalı olanlar kabul', () => {
    const kind = (buf) => sniff(buf.subarray(0, A.sniffBytes), S);
    expect(kind(stored('kare.jpg'))?.mime).toBe('image/jpeg');
    expect(kind(stored('kare.webp'))?.mime).toBe('image/webp');
    expect(kind(stored('hareket.webm'))?.mime).toBe('video/webm');
    expect(kind(stored('hareket-720p.webm'))?.mime).toBe('video/webm');
    expect(kind(stored('hareket.mp4'))?.mime).toBe('video/mp4');
    expect(kind(stored('kutu-draco.glb'))?.mime).toBe('model/gltf-binary');
    expect(kind(stored('kutu-meshopt.glb'))?.mime).toBe('model/gltf-binary');
    const g = generated();
    expect(kind(g['dort-renk.png'])?.mime).toBe('image/png');
    expect(kind(g['kutu.glb'])?.mime).toBe('model/gltf-binary');
    // reddedilecekler
    for (const n of ['sahte-svg.png', 'sahte.gif', 'avif.mp4', 'kutu.gltf', 'v1.glb']) expect(kind(g[n]), n).toBeNull();
    // imzası geçerli, içeriği bozuk: içe aktarılır, hata render'da (K30)
    expect(kind(g['bozuk.png'])?.kind).toBe('image');
    expect(kind(g['bozuk.mp4'])?.kind).toBe('video');
    expect(kind(g['bozuk.glb'])?.kind).toBe('model');
    expect(kind(g['dis-uri.glb'])?.kind).toBe('model');
  });

  it('looksLikeJson: ilk boşluk olmayan bayt { → true (BOM ve boşluk atlanır); aksi false', () => {
    expect(looksLikeJson(B('{"a":1}'))).toBe(true);
    expect(looksLikeJson(B('  \n\t{'))).toBe(true);
    expect(looksLikeJson(B(0xef, 0xbb, 0xbf, '{'))).toBe(true);
    expect(looksLikeJson(B('[1]'))).toBe(false);
    expect(looksLikeJson(B('   '))).toBe(false);
    expect(looksLikeJson(B())).toBe(false);
    expect(looksLikeJson('{')).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-2 validate (K29, K33 kimlik, K39)', () => {
  it('checkId: 64 küçük onaltılık hane; büyük harf, 63/65 hane, yol, boş, sayı, null → false', () => {
    const ok = 'a'.repeat(64);
    expect(checkId(ok)).toBe(true);
    expect(checkId('0123456789abcdef'.repeat(4))).toBe(true);
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), `${'a'.repeat(63)}g`, '../' + 'a'.repeat(61), '', ` ${ok}`, `${ok}\n`, 64, null, undefined, {}]) {
      expect(checkId(bad), String(bad)).toBe(false);
    }
  });

  describe('sanitizeName', () => {
    it('yol bileşenleri: yalnız son bileşen (/ ve \\)', () => {
      expect(sanitizeName('C:\\Users\\emre\\kumsal.png')).toBe('kumsal.png');
      expect(sanitizeName('/etc/passwd')).toBe('passwd');
      expect(sanitizeName('../../x/y.glb')).toBe('y.glb');
      expect(sanitizeName('a/b\\c.mp4')).toBe('c.mp4');
    });
    it('denetim ve yön karakterleri atılır, baş/son boşluk kırpılır', () => {
      expect(sanitizeName('ka\u0000m\u0007sal\u007f.png')).toBe('kamsal.png');
      expect(sanitizeName('  \t kare.png \n')).toBe('kare.png');
      expect(sanitizeName('a\u0085b\u009fc')).toBe('abc'); // C1
      // ad sahteciliği: RLO ile "gpj.exe" -> görünürde "exe.jpg"
      expect(sanitizeName('foto\u202Egpj.exe')).toBe('fotogpj.exe');
      expect(sanitizeName('a\u200eb\u200fc\u2066d\u2069')).toBe('abcd');
    });
    it('120 KOD NOKTASI sınırı: ASCII, Türkçe, emoji (vekil çift bölünmez)', () => {
      const max = A.nameMaxLength;
      expect(max).toBe(120);
      expect(sanitizeName('a'.repeat(300))).toBe('a'.repeat(max));
      expect(sanitizeName('ığ'.repeat(100))).toBe('ığ'.repeat(60));
      const e = sanitizeName('🎛'.repeat(500));
      expect(codePointLength(e)).toBe(max);
      expect(e).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/);
      expect(e).not.toMatch(/(?<![\ud800-\udbff])[\udc00-\udfff]/);
      // tam sınırda dokunulmaz
      expect(sanitizeName('b'.repeat(max))).toBe('b'.repeat(max));
      // kırpma sonrası sondaki boşluk atılır
      expect(sanitizeName(`${'c'.repeat(max - 1)} ${'d'.repeat(10)}`)).toBe('c'.repeat(max - 1));
    });
    it('boş / yalnız denetim / yalnız boşluk / dize olmayan → "adsız"', () => {
      for (const bad of ['', '   ', '\u0000\u0001', '/', 'a/', null, undefined, 5, {}]) {
        expect(sanitizeName(bad), String(bad)).toBe('adsız');
      }
    });
    it('config kopyası: nameMaxLength yürürlükte (varsayılan config değil parametre okunur)', () => {
      expect(sanitizeName('abcdef', { ...A, nameMaxLength: 3 })).toBe('abc');
    });
  });

  it('limitFor: tür sınırları config\'ten; tarayıcıda video 256 MB; bilinmeyen tür 0', () => {
    expect(limitFor('image')).toBe(A.maxBytes.image);
    expect(limitFor('video')).toBe(A.maxBytes.video);
    expect(limitFor('model')).toBe(A.maxBytes.model);
    expect(limitFor('video', { browser: true })).toBe(A.maxBytesBrowser.video);
    expect(A.maxBytesBrowser.video).toBe(256_000_000);
    expect(limitFor('image', { browser: true })).toBe(A.maxBytes.image); // maxBytesBrowser'da yok → genel sınır
    expect(limitFor('model', { browser: true })).toBe(A.maxBytes.model);
    expect(limitFor('ses')).toBe(0);
    expect(limitFor('toString')).toBe(0);
  });

  it('formatBytes Türkçe, 1000 tabanlı: ondalık virgül, 10 altında bir ondalık, üstünde tamsayı, birim taşması', () => {
    const cases = [
      [0, '0 B'], [512, '512 B'], [999, '999 B'], [1000, '1 KB'], [1500, '1,5 KB'], [9949, '9,9 KB'], [10_000, '10 KB'],
      [482_113, '482 KB'], [999_600, '1 MB'], [1_000_000, '1 MB'], [1_200_000, '1,2 MB'], [64_000_000, '64 MB'], [256_000_000, '256 MB'],
      [2_000_000_000, '2 GB'], [1_500_000_000_000, '1,5 TB'],
    ];
    for (const [n, want] of cases) expect(formatBytes(n), String(n)).toBe(want);
    for (const bad of [-1, NaN, Infinity, 'x', undefined]) expect(formatBytes(bad), String(bad)).toBe('?');
  });

  describe('mesajlar config\'ten (Türkçe, yer tutucular)', () => {
    it('too-large: {kind} etiketi + {limit} formatBytes; tarayıcı video sınırı 256 MB', () => {
      expect(assetError('too-large', { kind: 'image' }).message).toBe('Görsel çok büyük (en çok 64 MB)');
      expect(assetError('too-large', { kind: 'video' }).message).toBe('Video çok büyük (en çok 2 GB)');
      expect(assetError('too-large', { kind: 'video', browser: true }).message).toBe('Video çok büyük (en çok 256 MB)');
      expect(assetError('too-large', { kind: 'model' }).message).toBe('3D model çok büyük (en çok 256 MB)');
      expect(assetError('too-large', { kind: 'model', limit: 1500 }).message).toBe('3D model çok büyük (en çok 1,5 KB)');
    });
    it('unsupported: türe özgü ileti varsa o, yoksa genel ({name} dolar)', () => {
      expect(assetError('unsupported', { kind: 'image' }).message).toBe(A.messages['unsupported.image']);
      expect(assetError('unsupported', { kind: 'video' }).message).toBe(A.messages['unsupported.video']);
      expect(assetError('unsupported', { kind: 'model' }).message).toBe(A.messages['unsupported.model']);
      expect(assetError('unsupported', { name: 'a.gif' }).message).toBe('Desteklenmeyen dosya: a.gif (PNG, JPEG, WebP, MP4, MOV, WebM ya da GLB olmalı)');
      expect(assetError('unsupported', { kind: 'model', key: 'gltf-separate' }).message).toBe(A.messages['gltf-separate']);
      expect(A.messages['gltf-separate']).toMatch(/GLB olarak dışa aktarın/);
    });
    it('dimension: {limit} piksel (8192); missing-load: {name} ({size}); decode: {kind}', () => {
      expect(assetError('dimension').message).toBe('Görsel çok büyük (en çok 8192 piksel)');
      expect(assetError('dimension', { limit: 4096 }).message).toBe('Görsel çok büyük (en çok 4096 piksel)');
      expect(assetError('missing', { key: 'missing-load', name: 'kumsal.png', size: 482_113 }).message).toBe('Eksik varlık: kumsal.png (482 KB)');
      expect(assetError('decode', { kind: 'video', name: 'a.mp4' }).message).toBe('Video açılamadı: a.mp4');
      expect(assetError('busy').message).toBe(A.messages.busy);
      expect(assetError('io').message).toBe(A.messages.io);
    });
    it('bilinmeyen ileti anahtarı io\'ya düşer; yer tutucu kalmaz; AssetError kodu ve toJSON', () => {
      const e = assetError('yok', { key: 'olmayan-anahtar' });
      expect(e).toBeInstanceOf(AssetError);
      expect(e).toBeInstanceOf(Error);
      expect(e.message).toBe(A.messages.io);
      const t = assetError('too-large', { kind: 'image' });
      expect(t.code).toBe('too-large');
      expect(t.toJSON()).toEqual({ code: 'too-large', message: t.message });
      for (const code of ['too-large', 'unsupported', 'dimension', 'busy', 'io', 'missing', 'decode']) {
        expect(assetError(code, { kind: 'image', name: 'x' }).message, code).not.toMatch(/\{\w+\}/);
      }
    });
    it('config kopyasındaki metin kullanılır (ileti kodda gömülü değil)', () => {
      const c = { ...A, messages: { ...A.messages, io: 'ÖZEL' } };
      expect(assetError('io', {}, c).message).toBe('ÖZEL');
    });
  });

  describe('checkKind / checkSize', () => {
    it('accept eşleşirse ok; accept verilmezse (bırakma alanı) her desteklenen tür', () => {
      expect(checkKind(PNG, { accept: 'image' })).toEqual({ ok: true, kind: 'image', mime: 'image/png', ext: 'png' });
      expect(checkKind(PNG, {}).ok).toBe(true);
      expect(checkKind(B('glTF', u32le(2)), {}).kind).toBe('model');
    });
    it('yanlış tür (GLB → Görsel satırı) ret: türe özgü ileti', () => {
      const r = checkKind(B('glTF', u32le(2), u32le(9)), { accept: 'image', name: 'k.glb' });
      expect(r.ok).toBe(false);
      expect(r.error.code).toBe('unsupported');
      expect(r.error.message).toBe(A.messages['unsupported.image']);
    });
    it('tanınmayan: accept yoksa genel ileti ({name}); .gltf JSON ve accept model → "GLB olarak dışa aktarın"', () => {
      const gif = checkKind(B('GIF89a'), { name: 'sahte.gif' });
      expect(gif.error.message).toMatch(/^Desteklenmeyen dosya: sahte\.gif/);
      const gltf = checkKind(B('{"asset":{}}'), { accept: 'model', name: 'kutu.gltf' });
      expect(gltf.error.message).toBe(A.messages['gltf-separate']);
      // JSON ama accept image → gltf iletisi DEĞİL
      expect(checkKind(B('{"a":1}'), { accept: 'image' }).error.message).toBe(A.messages['unsupported.image']);
      expect(checkKind(B('<svg/>'), { accept: 'image' }).error.message).toBe(A.messages['unsupported.image']);
    });
    it('checkSize: sınır içi null; sınır üstü too-large; 0, negatif, kesirli, NaN → io', () => {
      expect(checkSize('image', 1)).toBeNull();
      expect(checkSize('image', A.maxBytes.image)).toBeNull();
      expect(checkSize('image', A.maxBytes.image + 1).code).toBe('too-large');
      expect(checkSize('image', A.maxBytes.image + 1).message).toMatch(/64 MB/);
      expect(checkSize('video', A.maxBytesBrowser.video, { browser: true })).toBeNull();
      expect(checkSize('video', A.maxBytesBrowser.video + 1, { browser: true }).code).toBe('too-large');
      expect(checkSize('video', A.maxBytesBrowser.video + 1)).toBeNull(); // Electron sınırı 2 GB
      for (const bad of [0, -5, 1.5, NaN]) expect(checkSize('image', bad)?.code, String(bad)).toBe('io');
      expect(checkSize('ses', 10)?.code).toBe('too-large'); // bilinmeyen tür: sınır 0
    });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
describe('U-ASSET-3 iki eşleştirici eşitliği (K40): core/assets/sniff.js ↔ electron/lib/assets.js', () => {
  /** ≥ 20 elle seçilmiş örnek + tohumlu rastgele bozulmalar. */
  const handmade = [
    PNG, B(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0b),
    B(0xff, 0xd8, 0xff, 0xdb), B(0xff, 0xd8, 0xfe),
    B('RIFF', u32le(9), 'WEBP'), B('RIFF', u32le(9), 'WAVE'), B('RIFF', u32le(9), 'AVI '), B('RIFF'),
    B(u32be(20), 'ftyp', 'isom'), B(u32be(20), 'ftyp', 'avif'), B(u32be(20), 'ftyp', 'heic'), B(u32be(20), 'ftyp', 'mif1'),
    B(u32be(20), 'ftyp', 'M4V '), B(u32be(20), 'ftyp', 'iso'), B(u32be(20), 'ftyp'),
    B(0x1a, 0x45, 0xdf, 0xa3), B(0x1a, 0x45, 0xdf),
    B('glTF', u32le(2)), B('glTF', u32le(1)), B('glTF', 0, 0, 0, 2), B('glTF'),
    B('GIF89a'), B('<svg/>'), B('{"a":1}'), B(), B(0), B(1, 2, 3),
  ];
  const fixtureFiles = [
    ...['kare.jpg', 'kare.webp', 'hareket.webm', 'hareket.mp4', 'kutu-draco.glb', 'kutu-meshopt.glb'].map((n) => stored(n)),
    ...Object.values(generated()).filter((b) => b.length > 0),
  ].map((b) => new Uint8Array(b.subarray(0, A.sniffBytes)));

  it('K40 U-ASSET-3 elle seçilmiş ≥ 20 örnek ve tüm fikstür başlıkları: iki eşleştirici aynı sonucu verir', () => {
    const samples = [...handmade, ...fixtureFiles];
    expect(samples.length).toBeGreaterThanOrEqual(20);
    const diffs = samples.map((s, i) => [i, sniff(s, S), electronSniff(s, S)]).filter(([, a, b]) => JSON.stringify(a) !== JSON.stringify(b));
    expect(diffs).toEqual([]);
    // karşılaştırma boşa geçmesin: örneklerin hem eşleşen hem eşleşmeyen kümesi var
    const hits = samples.filter((s) => sniff(s, S) !== null).length;
    expect(hits).toBeGreaterThan(8);
    expect(samples.length - hits).toBeGreaterThan(8);
  });

  it('K40 U-ASSET-3 2000 tohumlu bozulma (rastgele bayt, kısaltma, ofset/marka bölgesi): iki eşleştirici hep eşit', () => {
    const rand = rng(20261201);
    const pool = [...handmade, ...fixtureFiles].filter((s) => s.length > 0);
    let hits = 0;
    for (let i = 0; i < 2000; i++) {
      const src = pool[Math.floor(rand() * pool.length)];
      const cut = Math.floor(rand() * (src.length + 2));
      const s = Uint8Array.from(src.subarray(0, cut));
      const flips = Math.floor(rand() * 3);
      for (let f = 0; f < flips && s.length; f++) s[Math.floor(rand() * Math.min(s.length, 14))] = Math.floor(rand() * 256);
      const a = sniff(s, S);
      const b = electronSniff(s, S);
      expect(b, `örnek ${i}: ${Buffer.from(s).toString('hex')}`).toEqual(a);
      if (a) hits++;
    }
    expect(hits).toBeGreaterThan(100); // bozulmalar tamamen eşleşmeyi yok etmedi
  });

  it('K40 U-ASSET-3 ikisi de imza tablosunu OKUR: özel tablo verilince ikisi de onu uygular (kopya tablo yok)', () => {
    const table = [
      { kind: 'image', mime: 'image/x-deneme', ext: 'dnm', match: [{ offset: 1, hex: 'beef' }] },
      { kind: 'video', mime: 'video/x-deneme', ext: 'vdn', match: [{ offset: 0, u32le: 7 }], excludeBrands: { offset: 4, list: ['kapa'] } },
    ];
    const cases = [B(0, 0xbe, 0xef), B(7, 0, 0, 0, 'tmam'), B(7, 0, 0, 0, 'kapa'), B(7, 0, 0, 0), B(0xff, 0xd8, 0xff), PNG];
    for (const s of cases) expect(electronSniff(s, table), Buffer.from(s).toString('hex')).toEqual(sniff(s, table));
    expect(sniff(cases[0], table)?.mime).toBe('image/x-deneme');
    expect(electronSniff(cases[1], table)?.mime).toBe('video/x-deneme');
    expect(electronSniff(cases[2], table)).toBeNull(); // excludeBrands
    expect(electronSniff(cases[3], table)).toBeNull(); // marka okunamıyor
    expect(electronSniff(PNG, table)).toBeNull(); // yerleşik PNG imzası tabloda yok → kopya tablo yok
  });

  it('K40 U-ASSET-3 statik tarama: iki kaynakta imza onaltılığı / marka listesi / ZIP tablosu gömülü değil; depo desenleri imza tablosundan türer', () => {
    const forbidden = [...new Set(S.flatMap((s) => s.match.map((m) => m.hex).filter(Boolean)))];
    for (const s of S) for (const b of s.excludeBrands?.list ?? []) forbidden.push(b);
    expect(forbidden.length).toBeGreaterThan(8);
    for (const f of ['src/core/assets/sniff.js', 'electron/lib/assets.js']) {
      const { code } = strip(read(join(studioRoot, f)));
      for (const lit of forbidden) expect(code.toLowerCase(), `${f}: gömülü imza "${lit}"`).not.toContain(lit.toLowerCase());
    }
    // electron deposu varsayılanı config.assets.signatures'tan okur
    expect(strip(read(join(studioRoot, 'electron/lib/assets.js'))).code).toMatch(/cfg\.signatures/);
    // uzantı kümesi tablodan türer (elle liste yok)
    expect(storeFilePattern(S).source).toBe('^([0-9a-f]{64})\\.(png|jpg|webp|mp4|webm|glb)$');
    expect(mimeByExt(S)).toEqual({ png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', mp4: 'video/mp4', webm: 'video/webm', glb: 'model/gltf-binary' });
  });
});

// ---------------------------------------------------------------------------------------------------------------------
/** asset parametreli sahte operatörler: Görsel, Video, Model ve (olumsuz denetim için) bağlanabilir sayı + sinyal. */
const noop = () => ({ setParams() {}, dispose() {} });
const picManifest = {
  id: 'pic', kind: 'object', name: 'Resim', description: 't',
  params: {
    src: { type: 'asset', accept: 'image', label: 'Dosya' },
    x: { type: 'number', min: -2, max: 2, default: 0, label: 'X' },
  },
  create: noop,
};
const vidManifest = { ...picManifest, id: 'vid', name: 'Film', params: { src: { type: 'asset', accept: 'video', label: 'Dosya' }, x: picManifest.params.x } };
const twoManifest = {
  id: 'two', kind: 'object', name: 'İkili', description: 't',
  params: { a: { type: 'asset', accept: 'image', label: 'A' }, b: { type: 'asset', accept: 'model', label: 'B' } },
  create: noop,
};
const lfoManifest = {
  id: 'lfo', kind: 'signal', name: 'LFO', description: 't',
  params: { rate: { type: 'number', min: 0.01, max: 20, default: 1, label: 'Hız' } },
  outputs: { value: { label: 'Değer', min: 0, max: 1 } },
  create: noop,
};
const registry = new Map([picManifest, vidManifest, twoManifest, lfoManifest].map((m) => [m.id, m]));
const newStore = () => createStore({ registry, config, random: rng(5), now: fixedNow });

const id1 = sha256(Buffer.from('bir'));
const id2 = sha256(Buffer.from('iki'));
const png = (id = id1, over = {}) => ({ type: 'asset.register', id, kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 1234, ...over });
const mp4 = (id = id2, over = {}) => ({ type: 'asset.register', id, kind: 'video', name: 'dalga.mp4', mime: 'video/mp4', bytes: 99, ...over });

describe('U-ASSET-4 ParamSpec asset (K40: validateManifest, varsayılan, değer şeması)', () => {
  it('K40 U-ASSET-4 paramSchema: "" ve 64 küçük hex geçer; büyük harf, 63/65 hane, boşluklu, sayı → ret', () => {
    const schema = paramSchema({ type: 'asset', accept: 'image', label: 'x' }, config);
    const ok = (x) => v.safeParse(schema, x).success;
    expect(ok('')).toBe(true);
    expect(ok(id1)).toBe(true);
    for (const bad of ['A'.repeat(64), 'a'.repeat(63), 'a'.repeat(65), ` ${id1}`, 'kumsal.png', 0, null, true, undefined]) expect(ok(bad), String(bad)).toBe(false);
  });

  it('K40 U-ASSET-4 varsayılan her zaman "": specDefault, registry.defaults, paramDefaults; default yazılmaz', () => {
    expect(specDefault({ type: 'asset', accept: 'image' })).toBe('');
    expect(specDefault({ type: 'number', default: 3 })).toBe(3);
    const store = newStore();
    expect(store.registry.entry('pic').defaults()).toEqual({ src: '', x: 0, opacity: 1 });
    expect(paramDefaults(picManifest)).toEqual({ src: '', x: 0 });
    const r = store.dispatch({ type: 'node.add', operator: 'pic' });
    expect(store.state.nodes[r.id].params.src).toBe('');
  });

  it('K40 U-ASSET-4 registry girdisi assetParams: anahtar → accept (varlıksız türde boş)', () => {
    const store = newStore();
    expect(store.registry.entry('pic').assetParams).toEqual({ src: 'image' });
    expect(store.registry.entry('two').assetParams).toEqual({ a: 'image', b: 'model' });
    expect(store.registry.entry('lfo').assetParams).toEqual({});
  });

  describe('validateManifest', () => {
    const base = (spec) => ({ id: 'pic', kind: 'object', name: 'R', description: 'd', params: { src: spec }, create: noop });
    const errs = (spec, opts) => validateManifest(base(spec), { folder: 'pic', ...opts });
    it('geçerli: accept image|video|model', () => {
      for (const accept of ['image', 'video', 'model']) expect(errs({ type: 'asset', accept, label: 'Dosya' })).toEqual([]);
    });
    it('accept kümesi dışı / eksik → hata', () => {
      for (const accept of ['ses', 'Image', '', undefined, null, 3]) {
        const e = errs({ type: 'asset', accept, label: 'Dosya' });
        expect(e.length, String(accept)).toBeGreaterThan(0);
        expect(e.join('|')).toMatch(/accept/);
      }
    });
    it('default yazılmışsa hata ("" bile)', () => {
      for (const d of ['', id1, 0]) {
        const e = errs({ type: 'asset', accept: 'image', label: 'Dosya', default: d });
        expect(e.join('|'), String(d)).toMatch(/default/);
      }
    });
    it('bindable yok sayılır: true ya da false ikisi de geçerli manifest', () => {
      expect(errs({ type: 'asset', accept: 'image', label: 'Dosya', bindable: true })).toEqual([]);
      expect(errs({ type: 'asset', accept: 'image', label: 'Dosya', bindable: false })).toEqual([]);
    });
    it('assetKinds seçeneği: geçerli accept kümesi parametreyle daraltılabilir', () => {
      expect(errs({ type: 'asset', accept: 'video', label: 'D' }, { assetKinds: ['image'] }).length).toBeGreaterThan(0);
    });
  });

  it('K40 U-ASSET-4 graph\'ın en küçük manifest denetimi: geçersiz accept → tür "eksik operatör" (kullanılamaz)', () => {
    const bad = { ...picManifest, id: 'bad', params: { src: { type: 'asset', accept: 'ses', label: 'x' } } };
    const warn = console.warn;
    console.warn = () => {};
    try {
      const store = createStore({ registry: new Map([['bad', bad]]), config });
      expect(store.registry.entry('bad')).toBeFalsy();
      expect(store.dispatch({ type: 'node.add', operator: 'bad' }).ok).toBe(false);
    } finally {
      console.warn = warn;
    }
  });

  it('K40 U-ASSET-4 referencedAssetIds: bilinen operatörün asset parametreleri; eksik operatörlü düğümün metin değerleri; tabloda olmayan yok sayılır', () => {
    const store = newStore();
    const model = getModel(registry, config);
    const table = { [id1]: { kind: 'image', name: 'a', mime: 'image/png', bytes: 1 }, [id2]: { kind: 'video', name: 'b', mime: 'video/mp4', bytes: 1 } };
    const nodes = [
      { id: 'n1', type: 'pic', params: { src: id1, x: 0 } },
      { id: 'n2', type: 'pic', params: { src: '' } },
      { id: 'n3', type: 'bilinmeyen-operator', params: { dosya: id2, baska: 'metin', sayi: 4 } }, // eksik operatör: tüm metin değerleri
      { id: 'n4', type: 'pic', params: { src: 'f'.repeat(64) } }, // tabloda yok
    ];
    expect([...referencedAssetIds(nodes, table, model)].sort()).toEqual([id1, id2].sort());
    expect(referencedAssetIds(nodes, undefined, model).size).toBe(0);
    // bilinen operatör: asset OLMAYAN parametredeki metin sayılmaz (x sayı; label gibi metin param kimliğe benzese bile)
    expect(store.registry.entry('lfo').assetParams).toEqual({});
    expect(referencedAssetIds([{ id: 'n5', type: 'lfo', params: { rate: id1 } }], table, model).size).toBe(0);
  });

  it('K40 U-ASSET-4 checkAssetParams saf: kural 9 yalnız asset parametrelerinde, "" geçerli', () => {
    const table = { [id1]: { kind: 'image' }, [id2]: { kind: 'video' } };
    const of = (id) => table[id];
    const ap = { a: 'image', b: 'video' };
    expect(checkAssetParams({ a: '', b: '' }, ap, of)).toEqual([]);
    expect(checkAssetParams({ a: id1, b: id2 }, ap, of)).toEqual([]);
    expect(checkAssetParams({ a: id2 }, ap, of).map((e) => [e.code, e.key])).toEqual([['asset-kind', 'a']]);
    expect(checkAssetParams({ a: 'f'.repeat(64), b: id1 }, ap, of).map((e) => [e.code, e.key])).toEqual([['asset-unknown', 'a'], ['asset-kind', 'b']]);
    expect(checkAssetParams({ a: 5 }, ap, of)).toEqual([]); // tür hatası şemanın işi
    expect(checkAssetParams({ a: id1 }, {}, of)).toEqual([]);
  });
});

describe('U-ASSET-5 asset.register', () => {
  it('K39 U-ASSET-5 ekler: durumda { kind, name, mime, bytes }, geçmişe bir adım, bildirim', () => {
    const store = newStore();
    const events = [];
    store.subscribe((e) => events.push(e.origin));
    const r = store.dispatch(png());
    expect(r).toEqual({ ok: true, id: id1 });
    expect(store.state.assets).toEqual({ [id1]: { kind: 'image', name: 'kumsal.png', mime: 'image/png', bytes: 1234 } });
    expect(store.history.undo).toBe(1);
    expect(events).toEqual(['dispatch']);
    expect(Object.isFrozen(store.state.assets[id1])).toBe(true);
  });

  it('K28 K39 U-ASSET-5 aynı kimlik boş işlem: history uzunluğu, ad ve künye değişmez; bildirim yok', () => {
    const store = newStore();
    store.dispatch(png());
    const before = store.state;
    let notified = 0;
    store.subscribe(() => notified++);
    const again = store.dispatch(png(id1, { name: 'baska-ad.png', bytes: 5 })); // aynı içerik, farklı ad
    expect(again).toEqual({ ok: true, id: id1 });
    expect(store.state).toBe(before); // referans eşitliği: yama yok
    expect(store.state.assets[id1].name).toBe('kumsal.png');
    expect(store.history).toEqual({ undo: 1, redo: 0, limit: config.history.limit });
    expect(notified).toBe(0);
  });

  it('geri al kaydı kaldırır, yinele geri getirir', () => {
    const store = newStore();
    store.dispatch(png());
    expect(store.undo()).toBe(true);
    expect(store.state.assets).toEqual({});
    expect(store.redo()).toBe(true);
    expect(Object.keys(store.state.assets)).toEqual([id1]);
  });

  describe('alan doğrulaması (durum değişmez)', () => {
    const bad = [
      ['kimlik büyük harf', png('A'.repeat(64))],
      ['kimlik 63 hane', png('a'.repeat(63))],
      ['kimlik yol', png('../etc/passwd')],
      ['tür bilinmiyor', png(id1, { kind: 'ses' })],
      ['mime tabloda yok', png(id1, { mime: 'image/gif' })],
      ['mime türle uyumsuz (png → video)', png(id1, { kind: 'video' })],
      ['bayt 0', png(id1, { bytes: 0 })],
      ['bayt negatif', png(id1, { bytes: -1 })],
      ['bayt kesirli', png(id1, { bytes: 1.5 })],
      ['bayt NaN-benzeri metin', png(id1, { bytes: '12' })],
      ['bayt tür sınırını aşar (görsel 64 MB)', png(id1, { bytes: A.maxBytes.image + 1 })],
      ['ad boş', png(id1, { name: '' })],
      ['ad 121 kod noktası', png(id1, { name: 'a'.repeat(121) })],
      ['ad metin değil', png(id1, { name: 5 })],
      ['bilinmeyen alan', { ...png(), yol: '/tmp/x' }],
      ['alan eksik (mime)', { type: 'asset.register', id: id1, kind: 'image', name: 'a', bytes: 1 }],
    ];
    for (const [name, cmd] of bad) {
      it(`K39 U-ASSET-5 ret: ${name}`, () => {
        const store = newStore();
        const before = store.state;
        const r = store.dispatch(cmd);
        expect(r.ok, JSON.stringify(r)).toBe(false);
        expect(r.error.message.length).toBeGreaterThan(0);
        expect(store.state).toBe(before);
        expect(store.history.undo).toBe(0);
      });
    }
    it('sınırda: ad 120 kod noktası (emoji dahil) ve bayt = tür sınırı kabul', () => {
      const store = newStore();
      expect(store.dispatch(png(id1, { name: '🎛'.repeat(120), bytes: A.maxBytes.image })).ok).toBe(true);
      expect(store.dispatch(png(id2, { name: 'x'.repeat(120) })).ok).toBe(true);
      expect(store.dispatch(mp4(sha256(Buffer.from('v')), { bytes: A.maxBytes.video })).ok).toBe(true);
    });
  });
});

describe('U-ASSET-6 kural 9 (asset-unknown, asset-kind) ve tek geri al adımı (K25)', () => {
  const addPic = (store, extra = {}) => store.dispatch({ type: 'node.add', operator: 'pic', ...extra });

  it('K25 K39 U-ASSET-6 "" geçerli (tablo boş olsa da); setParam tabloda olmayan kimlik → asset-unknown, yol nodes.<id>.params.src', () => {
    const store = newStore();
    const { id } = addPic(store);
    expect(store.dispatch({ type: 'node.setParam', id, key: 'src', value: '' }).ok).toBe(true);
    const before = store.state;
    const r = store.dispatch({ type: 'node.setParam', id, key: 'src', value: id1 });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-unknown');
    expect(r.error.path).toBe(`nodes.${id}.params.src`);
    expect(store.state).toBe(before);
  });

  it('K39 U-ASSET-6 yanlış tür (video varlığı Görsel parametresinde) → asset-kind', () => {
    const store = newStore();
    store.dispatch(mp4());
    const { id } = addPic(store);
    const r = store.dispatch({ type: 'node.setParam', id, key: 'src', value: id2 });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-kind');
    expect(r.error.path).toBe(`nodes.${id}.params.src`);
    expect(store.state.nodes[id].params.src).toBe('');
  });

  it('doğru tür geçer; node.setParams (çoğul) kural 9\'u uygular', () => {
    const store = newStore();
    store.dispatch(png());
    const { id } = addPic(store);
    expect(store.dispatch({ type: 'node.setParam', id, key: 'src', value: id1 }).ok).toBe(true);
    expect(store.state.nodes[id].params.src).toBe(id1);
    const r = store.dispatch({ type: 'node.setParams', id, values: { x: 1, src: id2 } });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-unknown');
    expect(store.state.nodes[id].params.x).toBe(0); // kısmi uygulama yok
  });

  it('node.add params\'ta da: bilinmeyen kimlik → asset-unknown (yol nodes.<id>.params.src), kayıtlı kimlik geçer', () => {
    const store = newStore();
    const r = store.dispatch({ type: 'node.add', operator: 'pic', id: 'n_yeni', params: { src: id1 } });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-unknown');
    expect(r.error.path).toBe('nodes.n_yeni.params.src');
    expect(store.state.order).toEqual([]);
    store.dispatch(mp4());
    const k = store.dispatch({ type: 'node.add', operator: 'pic', id: 'n_tur', params: { src: id2 } });
    expect(k.error.code).toBe('asset-kind');
    store.dispatch(png());
    const ok = store.dispatch({ type: 'node.add', operator: 'pic', params: { src: id1 } });
    expect(ok.ok).toBe(true);
    expect(store.state.nodes[ok.id].params.src).toBe(id1);
  });

  it('iki asset parametreli tür: her anahtar kendi accept\'ine göre denetlenir (yol anahtarı doğru)', () => {
    const store = newStore();
    store.dispatch(png());
    const { id } = store.dispatch({ type: 'node.add', operator: 'two' });
    expect(store.dispatch({ type: 'node.setParam', id, key: 'a', value: id1 }).ok).toBe(true);
    const r = store.dispatch({ type: 'node.setParam', id, key: 'b', value: id1 }); // b model ister, png var
    expect(r.error.code).toBe('asset-kind');
    expect(r.error.path).toBe(`nodes.${id}.params.b`);
  });

  it('K25 U-ASSET-6 register + setParam aynı coalesceKey → TEK geçmiş adımı; geri al ikisini de kaldırır, yinele ikisini de getirir', () => {
    const store = newStore();
    const { id } = addPic(store);
    const base = store.history.undo;
    const key = 'asset:n:1';
    expect(store.dispatch(png(), { coalesceKey: key }).ok).toBe(true);
    expect(store.dispatch({ type: 'node.setParam', id, key: 'src', value: id1 }, { coalesceKey: key }).ok).toBe(true);
    expect(store.history.undo).toBe(base + 1);
    expect(store.undo()).toBe(true);
    expect(store.state.assets).toEqual({});
    expect(store.state.nodes[id].params.src).toBe('');
    expect(store.history.undo).toBe(base);
    expect(store.redo()).toBe(true);
    expect(store.state.nodes[id].params.src).toBe(id1);
    expect(Object.keys(store.state.assets)).toEqual([id1]);
  });

  it('K25 K37 U-ASSET-6 bırakma akışı: (register + node.add) × 3 aynı coalesceKey → tek adım; geri al üç düğümü ve üç künyeyi kaldırır', () => {
    const store = newStore();
    const base = store.history.undo;
    const key = 'asset:drop:7';
    const idv = sha256(Buffer.from('v'));
    const ids = [id1, id2, idv];
    store.dispatch(png(id1), { coalesceKey: key });
    store.dispatch({ type: 'node.add', operator: 'pic', params: { src: id1 } }, { coalesceKey: key });
    store.dispatch(mp4(id2), { coalesceKey: key });
    store.dispatch({ type: 'node.add', operator: 'vid', params: { src: id2 } }, { coalesceKey: key });
    store.dispatch(mp4(idv, { name: 'b.mp4' }), { coalesceKey: key });
    store.dispatch({ type: 'node.add', operator: 'vid', params: { src: idv } }, { coalesceKey: key });
    expect(store.history.undo).toBe(base + 1);
    expect(store.state.order).toHaveLength(3);
    expect(Object.keys(store.state.assets).sort()).toEqual([...ids].sort());
    expect(store.undo()).toBe(true);
    expect(store.state.order).toEqual([]);
    expect(store.state.assets).toEqual({});
  });

  it('K28 aynı içerik yeniden içe aktarma: register boş işlem + setParam aynı değer → geçmiş uzunluğu değişmez', () => {
    const store = newStore();
    store.dispatch(png());
    const { id } = addPic(store, { params: { src: id1 } });
    const before = store.history.undo;
    store.dispatch(png(), { coalesceKey: 'asset:x:2' });
    store.dispatch({ type: 'node.setParam', id, key: 'src', value: id1 }, { coalesceKey: 'asset:x:2' });
    expect(store.history.undo).toBe(before);
  });

  it('node.remove sonrası künye durumda kalır (sil → geri al künyeyi korur); başka düğüm onu kullanabilir', () => {
    const store = newStore();
    store.dispatch(png());
    const { id } = addPic(store, { params: { src: id1 } });
    store.dispatch({ type: 'node.remove', id });
    expect(Object.keys(store.state.assets)).toEqual([id1]);
    expect(store.undo()).toBe(true);
    expect(store.state.nodes[id].params.src).toBe(id1);
  });

  it('store.load: tabloda olmayan / yanlış türde başvuru reddedilir (kural 9 yüklemede de); kayıtlı olan yüklenir', () => {
    const store = newStore();
    store.dispatch(png());
    const { id } = addPic(store, { params: { src: id1 } });
    const good = structuredClone(store.state);
    const fresh = newStore();
    expect(fresh.load(good).ok).toBe(true);
    const dangling = structuredClone(good);
    dangling.assets = {};
    const r = newStore().load(dangling);
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('asset-unknown');
    expect(r.error.path).toBe(`nodes.${id}.params.src`);
    const wrongKind = structuredClone(good);
    wrongKind.assets[id1] = { kind: 'video', name: 'x.mp4', mime: 'video/mp4', bytes: 3 };
    expect(newStore().load(wrongKind).error.code).toBe('asset-kind');
  });
});

describe('U-ASSET-7 connection.add → asset parametresine ret (bağlanamaz)', () => {
  it('K40 U-ASSET-7 sinyal → asset parametresi: not-bindable; durum ve geçmiş değişmez; sayı parametresine bağlanır (karşılaştırma)', () => {
    const store = newStore();
    const { id: pic } = store.dispatch({ type: 'node.add', operator: 'pic' });
    const { id: lfo } = store.dispatch({ type: 'node.add', operator: 'lfo' });
    const before = store.state;
    const undoBefore = store.history.undo;
    const r = store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: pic, param: 'src' } });
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('not-bindable');
    expect(r.error.path).toMatch(/to\.param$/);
    expect(store.state).toBe(before);
    expect(store.history.undo).toBe(undoBefore);
    expect(store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: pic, param: 'x' } }).ok).toBe(true);
  });

  it('bindable: true yazılmış asset parametresi de bağlanamaz (yok sayılır)', () => {
    const odd = { ...picManifest, id: 'odd', params: { src: { type: 'asset', accept: 'image', label: 'D', bindable: true } } };
    const store = createStore({ registry: new Map([['odd', odd], ['lfo', lfoManifest]]), config, random: rng(2), now: fixedNow });
    const { id: a } = store.dispatch({ type: 'node.add', operator: 'odd' });
    const { id: l } = store.dispatch({ type: 'node.add', operator: 'lfo' });
    expect(store.dispatch({ type: 'connection.add', from: { node: l, output: 'value' }, to: { node: a, param: 'src' } }).error.code).toBe('not-bindable');
  });
});

describe('fikstür bütünlüğü (U-ASSET-1 destek): fixture() adlı erişim', () => {
  it('fixture(): üretilen ve depodaki dosyalar okunur, sha256 kararlı', () => {
    expect(fixture('dort-renk.png').length).toBeGreaterThan(100);
    expect(fixture('hareket.webm').length).toBeGreaterThan(1000);
    expect(sha256(fixture('dort-renk.png'))).toBe(sha256(fixture('dort-renk.png')));
  });
});

describe('U-ASSET-FIX-1 fikstür bütünlüğü (K29-K33 fikstürleri)', () => {
  const sha = (b) => sha256(Buffer.isBuffer(b) ? b : Buffer.from(b, 'utf8'));

  it('U-ASSET-FIX-1 üretilen fikstürler DETERMİNİSTİK: iki üretimde ve iki dizine yazımda aynı sha256; küme e2e.config.js assets.generated ile birebir', () => {
    const a = Object.fromEntries(Object.entries(buildGenerated()).map(([k, v]) => [k, sha(v)]));
    const b = Object.fromEntries(Object.entries(buildGenerated()).map(([k, v]) => [k, sha(v)]));
    expect(b).toEqual(a);
    expect(Object.keys(a).sort()).toEqual(Object.keys(e2e.assets.generated).sort());
    const d1 = mkdtempSync(join(tmpdir(), 'fix-a-'));
    const d2 = mkdtempSync(join(tmpdir(), 'fix-b-'));
    try {
      const h1 = makeGeneratedAssets(d1);
      const h2 = makeGeneratedAssets(d2);
      expect(h2).toEqual(h1);
      expect(h1).toEqual(a);
      expect(readdirSync(d1).sort()).toEqual(Object.keys(e2e.assets.generated).sort());
      for (const [name, hash] of Object.entries(h1)) expect(sha256(readFileSync(join(d1, name))), name).toBe(hash);
    } finally {
      rmSync(d1, { recursive: true, force: true });
      rmSync(d2, { recursive: true, force: true });
    }
  });

  it('U-ASSET-FIX-1 üretilenlerin içerik sözleşmesi: dort-renk.png 256×128 çeyrek renkleri; genis.png 8193 px; kutu.glb 3 anahtarlı GLB v2; eski-v1 sürüm 1 ve assets yok; eksik-varlik v2 künye adı kumsal.png', () => {
    const g = generated();
    const F = e2e.assets.fixtures;
    const png = g['dort-renk.png'];
    expect(png.readUInt32BE(16)).toBe(F.dortRenk.width);
    expect(png.readUInt32BE(20)).toBe(F.dortRenk.height);
    expect(g['genis.png'].readUInt32BE(16)).toBe(F.genis.width);
    expect(g['genis.png'].readUInt32BE(16)).toBe(A.image.maxDimension + 1);
    expect(g['kutu.glb'].readUInt32LE(4)).toBe(2);
    expect(g['kutu.glb'].readUInt32LE(8)).toBe(g['kutu.glb'].length);
    expect(g['v1.glb'].readUInt32LE(4)).toBe(1);
    expect(JSON.parse(g['eski-v1.studyo'].toString()).version).toBe(1);
    const miss = JSON.parse(g['eksik-varlik.studyo'].toString());
    expect(miss.version).toBe(2);
    expect(miss.assets[0].name).toBe(F.eksikAd);
    expect(miss.assets[0].id).toBe(sha256(png));
    expect(miss.assets[0].bytes).toBe(png.length);
    expect(g['kutu.gltf'].toString().trimStart()[0]).toBe('{');
  });

  it('U-ASSET-FIX-1 depodaki fikstürlerin sha256 ve baytı KAYNAK.md ile EŞİT; toplam ≤ 1,5 MB; hepsi mevcut ve boş değil', () => {
    const kaynak = readKaynak();
    expect(Object.keys(kaynak).sort()).toEqual(Object.keys(e2e.assets.stored).sort());
    let total = 0;
    for (const name of Object.keys(e2e.assets.stored)) {
      const buf = readFileSync(join(storedDir, name));
      total += buf.length;
      expect(buf.length, name).toBeGreaterThan(0);
      expect(sha256(buf), name).toBe(kaynak[name].sha256);
      expect(buf.length, name).toBe(kaynak[name].bytes);
    }
    expect(total).toBeLessThanOrEqual(e2e.assets.storedMaxBytes);
    const c = checkStored();
    expect(c.problems).toEqual([]);
    expect(c.ok).toBe(true);
    expect(c.total).toBe(total);
  });

  it('K23 U-ASSET-FIX-1 depodaki Draco ve Meshopt GLB\'ler gerçekten sıkıştırılmış (extensionsUsed); WebM/MP4/JPEG/WebP kendi türünde', () => {
    expect(glbExtensions(stored('kutu-draco.glb'))).toContain('KHR_draco_mesh_compression');
    expect(glbExtensions(stored('kutu-meshopt.glb'))).toContain('EXT_meshopt_compression');
    expect(glbExtensions(generated()['kutu.glb'])).not.toContain('KHR_draco_mesh_compression');
    const kinds = { 'hareket.webm': 'video/webm', 'hareket-720p.webm': 'video/webm', 'hareket.mp4': 'video/mp4', 'kare.jpg': 'image/jpeg', 'kare.webp': 'image/webp', 'kutu-draco.glb': 'model/gltf-binary', 'kutu-meshopt.glb': 'model/gltf-binary' };
    for (const [n, mime] of Object.entries(kinds)) expect(sniff(stored(n).subarray(0, A.sniffBytes), S)?.mime, n).toBe(mime);
    // e2e.config.js'teki MIME tablosu (setInputFiles türü) imza sonucuyla aynı
    for (const [n, mime] of Object.entries({ ...e2e.assets.stored })) expect(mime === kinds[n], n).toBe(true);
  });

  it('U-ASSET-FIX-1 KAYNAK.md komutları depodaki her dosyayı kapsar (yeniden üretilebilirlik notu)', () => {
    const text = readFileSync(join(storedDir, 'KAYNAK.md'), 'utf8');
    for (const name of Object.keys(e2e.assets.stored)) expect(text, name).toContain(`# ${name}`);
    expect(text).toMatch(/ffmpeg version/);
    expect(text).toMatch(/@gltf-transform\/cli \d+\.\d+\.\d+/);
    expect(text).not.toMatch(/\/Users\/|[A-Z]:\\/); // makineye özgü yol sızmaz
  });
});
