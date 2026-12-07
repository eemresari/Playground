// U-EL-RUN (K18): dist tazelik ve model denetimi (freshness.js; run.mjs bunu kullanır). Geçici klasörde, sahte mtime.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, utimesSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { distStatus, newestMtime } from '../../../electron/lib/freshness.js';

const OPTS = { distDir: 'dist', index: 'index.html', inputs: ['src', 'public', 'index.html', 'projector.html', 'vite.config.js'], mode: 'any' };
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

});
