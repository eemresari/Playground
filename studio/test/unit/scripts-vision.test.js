// scripts-vision.test.js: fetch-models (SHA-256, yedek URL, ağ yoksa uyarı) ve copy-wasm (F8 T3). Ağa çıkmaz (fetch sahte).
import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { createHash } from 'node:crypto';
import { MODEL_SOURCES, fetchModels, fetchVerified, modelList, sha256Hex } from '../../scripts/fetch-models.mjs';
import { WASM_SOURCE, copyWasm } from '../../scripts/copy-wasm.mjs';
import { download, spec as visionSpec, visionScope } from '../../scripts/make-vision-fixtures.mjs';
import { config } from '../../src/config.js';

const body = (s) => Buffer.from(s);
const hex = (b) => createHash('sha256').update(b).digest('hex');
const resp = (buf, status = 200) => ({ ok: status === 200, status, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
const quiet = { log: () => {}, warn: () => {} };

describe('fetch-models', () => {
  it('modelList: dosya adları config.models yollarından; üç model, sabitler 64 hex', () => {
    const list = modelList();
    expect(list.map((m) => m.path)).toEqual([config.models.selfie.path, config.models.poseLite.path, config.models.hand.path]);
    for (const s of Object.values(MODEL_SOURCES)) {
      expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(s.primary).toMatch(/^https:\/\/storage\.googleapis\.com\/mediapipe-models\//);
      expect(s.backup).toMatch(/^https:\/\/huggingface\.co\//);
    }
  });

  it('fetchVerified: birincil hash tutmazsa yedeğe düşer; hepsi başarısızsa fırlatır', async () => {
    const good = body('iyi');
    const f = async (url) => (url === 'p' ? resp(body('bozuk')) : resp(good));
    const r = await fetchVerified('m', ['p', 'b'], hex(good), f, () => {});
    expect(r.url).toBe('b');
    await expect(fetchVerified('m', ['p'], hex(good), f, () => {})).rejects.toThrow(/SHA-256 uyuşmuyor/);
    await expect(fetchVerified('m', ['x'], hex(good), async () => resp(body(''), 404), () => {})).rejects.toThrow(/tüm kaynaklar/);
  });

  it('fetchModels: ağ yoksa uyarıyla geçer (fırlatmaz), dosya yazmaz', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fm-'));
    try {
      const warns = [];
      const r = await fetchModels({ root, fetchImpl: async () => { throw new Error('ağ yok'); }, log: () => {}, warn: (m) => warns.push(m) });
      expect(r.failed.length).toBe(3);
      expect(warns.join('\n')).toMatch(/UYARI/);
      expect(existsSync(join(root, 'public', 'models'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('fetchModels: doğru hash yazılır, var olan doğru dosya atlanır; .part artığı kalmaz', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fm-'));
    const saved = Object.fromEntries(Object.entries(MODEL_SOURCES).map(([k, v]) => [k, v.sha256]));
    try {
      const payloads = {};
      for (const [k, v] of Object.entries(MODEL_SOURCES)) {
        payloads[k] = body(`model-${k}`);
        v.sha256 = hex(payloads[k]); // sabitler yalnız bu testte geçici
      }
      const byUrl = Object.fromEntries(Object.entries(MODEL_SOURCES).map(([k, v]) => [v.primary, payloads[k]]));
      let n = 0;
      const f = async (u) => (n++, resp(byUrl[u]));
      const r1 = await fetchModels({ root, fetchImpl: f, ...quiet });
      expect(r1.ok.length).toBe(3);
      expect(readFileSync(join(root, 'public', ...config.models.hand.path.split('/')))).toEqual(payloads.hand);
      expect(readdirSync(join(root, 'public', 'models')).some((x) => x.endsWith('.part'))).toBe(false);
      const r2 = await fetchModels({ root, fetchImpl: f, ...quiet });
      expect(r2.skipped.length).toBe(3);
      expect(n).toBe(3);
      expect(sha256Hex(payloads.selfie)).toBe(hex(payloads.selfie));
    } finally {
      for (const [k, h] of Object.entries(saved)) MODEL_SOURCES[k].sha256 = h;
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('fetch-models: zaman aşımı ve bozuk dosya (F8a düzeltme 7)', () => {
  it('her istek AbortSignal alır (config.models.fetchTimeoutMs); takılan istek sinyalle kesilince sıradaki URL denenir', async () => {
    const good = body('iyi');
    const seen = [];
    const f = async (url, init) => {
      seen.push(init?.signal);
      if (url === 'p') {
        await new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('zaman aşımı'))));
      }
      return resp(good);
    };
    const r = await fetchVerified('m', ['p', 'b'], hex(good), f, () => {}, 20);
    expect(r.url).toBe('b');
    expect(seen.every((s) => s instanceof AbortSignal)).toBe(true);
    expect(config.models.fetchTimeoutMs).toBeGreaterThan(0);
  });

  it('hash tutmayan mevcut dosya .bad olarak kenara alınır (indirme başarısız olsa da yerinde kalmaz); .bad yenilenir', async () => {
    const root = mkdtempSync(join(tmpdir(), 'fm-'));
    try {
      const dir = join(root, 'public', 'models');
      const file = join(root, 'public', ...config.models.selfie.path.split('/'));
      mkdirSync(dir, { recursive: true });
      writeFileSync(file, 'yarim');
      writeFileSync(`${file}.bad`, 'eski-bad');
      const warns = [];
      const r = await fetchModels({ root, fetchImpl: async () => { throw new Error('ağ yok'); }, log: () => {}, warn: (m) => warns.push(m) });
      expect(r.failed).toContain(basename(config.models.selfie.path));
      expect(existsSync(file)).toBe(false);
      expect(readFileSync(`${file}.bad`, 'utf8')).toBe('yarim');
      expect(warns.join('\n')).toMatch(/\.bad olarak kenara alındı/);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('copy-wasm', () => {
  it('kaynak klasördeki dosyaları public/<wasmPath>/ altına kopyalar; ikinci çağrıda atlar; kaynak yoksa fırlatır', () => {
    const root = mkdtempSync(join(tmpdir(), 'cw-'));
    try {
      expect(() => copyWasm(root)).toThrow(/wasm bulunamadı/);
      const src = join(root, WASM_SOURCE);
      mkdirSync(src, { recursive: true });
      writeFileSync(join(src, 'a.wasm'), 'AAAA');
      writeFileSync(join(src, 'b.js'), 'bb');
      const r1 = copyWasm(root);
      expect(r1.copied.sort()).toEqual(['a.wasm', 'b.js']);
      expect(readFileSync(join(root, 'public', ...config.models.wasmPath.split('/'), 'a.wasm'), 'utf8')).toBe('AAAA');
      expect(copyWasm(root).skipped.sort()).toEqual(['a.wasm', 'b.js']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('make-vision-fixtures (F8a düzeltme 8)', () => {
  const A = (...x) => ['node', 'playwright/cli.js', ...x];

  it('visionScope: dosya süzgeci yok → all; yalnız ilgisiz dosya → none (ağ/ffmpeg istenmez); vision/body-effects seçili → targeted', () => {
    expect(visionScope(A('test'))).toBe('all');
    expect(visionScope(A('test', '--project=chromium'))).toBe('all');
    expect(visionScope(A('test', '--project', 'electron', '-g', 'E5'))).toBe('all'); // bayrak değerleri dosya sayılmaz
    expect(visionScope(A('test', 'face.spec.js', '--project=chromium'))).toBe('none');
    expect(visionScope(A('test', '--project', 'chromium', 'ui.spec.js', 'signals.spec.js'))).toBe('none');
    expect(visionScope(A('test', 'face.spec.js', 'vision.spec.js'))).toBe('targeted');
    expect(visionScope(A('test', 'test/e2e/body-effects.spec.js'))).toBe('targeted');
    expect(visionScope(A('test', 'vision-hand'))).toBe('targeted');
  });

  it('download: SHA-256 tutarsa yazar; tutmazsa fırlatır ve dosya yazmaz; istek AbortSignal taşır', async () => {
    const root = mkdtempSync(join(tmpdir(), 'mv-'));
    try {
      const good = body('foto');
      let signal;
      const f = async (_u, init) => ((signal = init.signal), resp(good));
      const out = join(root, 'a.jpg');
      await download('u', out, hex(good), f, 1000);
      expect(readFileSync(out)).toEqual(good);
      expect(signal).toBeInstanceOf(AbortSignal);
      const bad = join(root, 'b.jpg');
      await expect(download('u', bad, hex(body('baska')), f, 1000)).rejects.toThrow(/SHA-256 uyuşmuyor/);
      expect(existsSync(bad)).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('her kaynak fotoğrafın 64 hex SHA-256 sabiti var', () => {
    for (const s of visionSpec.sources) expect(s.sha256).toMatch(/^[0-9a-f]{64}$/);
  });
});
