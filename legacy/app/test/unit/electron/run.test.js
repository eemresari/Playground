// U-EL-RUN (K18): dist tazelik ve model denetimi (freshness.js; run.mjs bunu kullanır). Geçici klasörde, sahte mtime.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { distStatus, missingModels, newestMtime } from '../../../electron/lib/freshness.js';
import { shell } from '../../../electron/config.js';

const OPTS = { distDir: 'dist', index: 'index.html', inputs: ['src', 'public', 'index.html', 'vite.config.js'] };
let root;
const put = (rel, sec) => {
  const f = join(root, rel);
  mkdirSync(join(f, '..'), { recursive: true });
  writeFileSync(f, 'x');
  utimesSync(f, sec, sec); // sabit mtime (saniye)
};

// Klasör mtime'ı da hesaba katılır (newestMtime); gerçek saatten gelen klasör zamanını sabit eski bir değere çek.
const settle = (dir = root) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) if (e.isDirectory()) settle(join(dir, e.name));
  utimesSync(dir, 10, 10);
};
const status = () => {
  settle();
  return distStatus(root, OPTS);
};

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'studio-fresh-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('freshness (U-EL-RUN, K18)', () => {
  it('K18 U-EL-RUN-1 dist yok -> derle', () => {
    put('src/a.js', 1000);
    const r = status();
    expect(r.stale).toBe(true);
    expect(r.reason).toContain('dist/index.html yok');
  });

  it('K18 U-EL-RUN-2 src dosyası daha yeni -> derle (iç içe klasör dahil)', () => {
    put('dist/index.html', 1000);
    put('index.html', 900);
    put('src/deep/er/a.js', 2000);
    const r = status();
    expect(r.stale).toBe(true);
    expect(r.reason).toContain('src');
  });

  it('K18 U-EL-RUN-2b public / index.html / vite.config.js daha yeni -> derle', () => {
    for (const input of ['public/m.bin', 'index.html', 'vite.config.js']) {
      rmSync(join(root, 'dist'), { recursive: true, force: true });
      put('dist/index.html', 1000);
      put(input, 2000);
      const r = status();
      expect(r.stale, input).toBe(true);
      expect(r.reason).toContain(input.startsWith('public') ? 'public' : input);
      rmSync(join(root, input), { recursive: true, force: true });
    }
  });

  it('K18 U-EL-RUN-3 hepsi daha eski ya da eksik girdi -> derleme', () => {
    put('dist/index.html', 5000);
    put('src/a.js', 1000);
    put('public/x', 1000);
    put('index.html', 1000);
    // vite.config.js yok: sorun değil
    expect(status()).toEqual({ stale: false, reason: 'güncel' });
  });

  it('K18 U-EL-RUN-3b .DS_Store tazeliği bozmaz', () => {
    put('dist/index.html', 5000);
    put('src/a.js', 1000);
    put('src/.DS_Store', 9000);
    expect(status().stale).toBe(false);
  });

  it('K18 U-EL-RUN-4 model eksik -> eksik yollar listelenir (anlaşılır hata girdisi)', () => {
    put('public/models/a.task', 1000);
    const miss = missingModels(root, ['public/models/a.task', 'public/models/b.task']);
    expect(miss).toEqual(['public/models/b.task']);
    expect(missingModels(root, [])).toEqual([]);
  });

  it('K18 U-EL-RUN-4b newestMtime: yok -> 0', () => {
    expect(newestMtime(join(root, 'yok'))).toBe(0);
  });

  it('K18 U-EL-RUN-5 config: requiredModels public/ ile başlar, buildInputs src ve public içerir', () => {
    expect(shell.requiredModels.length).toBeGreaterThan(0);
    for (const m of shell.requiredModels) expect(m.startsWith('public/')).toBe(true);
    expect(shell.buildInputs).toEqual(expect.arrayContaining(['src', 'public']));
  });
});
