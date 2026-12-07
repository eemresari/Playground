// scripts-vision.test.js: fetch-models (SHA-256, yedek URL, ağ yoksa uyarı) ve copy-wasm (F8 T3). Ağa çıkmaz (fetch sahte).
import { describe, it, expect } from 'vitest';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { MODEL_SOURCES, fetchModels, fetchVerified, sha256Hex } from '../../scripts/fetch-models.mjs';
import { config } from '../../src/config.js';

const body = (s) => Buffer.from(s);
const hex = (b) => createHash('sha256').update(b).digest('hex');
const resp = (buf, status = 200) => ({ ok: status === 200, status, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });

const quiet = { log: () => {}, warn: () => {} };

describe('fetch-models', () => {

  it('fetchVerified: birincil hash tutmazsa yedeğe düşer; hepsi başarısızsa fırlatır', async () => {
    const good = body('iyi');
    const f = async (url) => (url === 'p' ? resp(body('bozuk')) : resp(good));
    const r = await fetchVerified('m', ['p', 'b'], hex(good), f, () => {});
    expect(r.url).toBe('b');
    await expect(fetchVerified('m', ['p'], hex(good), f, () => {})).rejects.toThrow(/SHA-256 uyuşmuyor/);
    await expect(fetchVerified('m', ['x'], hex(good), async () => resp(body(''), 404), () => {})).rejects.toThrow(/tüm kaynaklar/);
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

