// U-DEP (K4): değişmezler. three 0.181.x ve tek kopya, bağımlılıklar tam sürüm, gsap yok, Electron devDependencies'te.
// legacy/app/test/unit/deps.test.js'ten uyarlandı (ADR-0016 §2: içe aktarma yok).
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (p) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));
const pkg = readJson('package.json');
const all = { ...pkg.dependencies, ...pkg.devDependencies };
const EXACT = /^\d+\.\d+\.\d+$/;

/** node_modules altındaki tüm `three` paket kopyaları (iç içe dahil) → [{ path, version }]. */
function threeCopies(dir = resolve(root, 'node_modules'), depth = 0) {
  if (!existsSync(dir) || depth > 4) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === 'three' && existsSync(join(p, 'package.json'))) out.push({ path: p, version: readJson(join(p, 'package.json')).version });
    if (name.startsWith('.')) continue;
    if (name.startsWith('@')) out.push(...threeCopies(p, depth + 1));
    else if (existsSync(join(p, 'node_modules'))) out.push(...threeCopies(join(p, 'node_modules'), depth + 1));
  }
  return out;
}

describe('bağımlılıklar (U-DEP, K4)', () => {

  it('K4 U-DEP-2 node_modules altındaki tüm three kopyaları 0.181.x ve TEK kopya', () => {
    const copies = threeCopies();
    expect(copies.length, JSON.stringify(copies)).toBe(1);
    expect(copies[0].version).toMatch(/^0\.181\.\d+$/);
    expect(copies[0].version).toBe(pkg.dependencies.three);
  });

  it('K4 U-DEP-3 package.json\'daki hiçbir bağımlılıkta ^ ya da ~ yok; hepsi tam sürüm (x.y.z)', () => {
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const [name, v] of Object.entries(pkg[section] ?? {})) {
        expect(v, `${section}.${name}: ${v}`).toMatch(EXACT);
      }
    }
    expect(JSON.stringify(pkg.dependencies ?? {})).not.toMatch(/[\^~]/);
    expect(JSON.stringify(pkg.devDependencies ?? {})).not.toMatch(/[\^~]/);
  });

});

describe('F7 ses bağımlılığı ve mikrofon izni (K15, K18)', () => {

  it('K15 U-EL-MIC-3 electron-builder macOS: NSMicrophoneUsageDescription ve NSCameraUsageDescription (F8 T3, ADR-0021) dolu; izin işleyicisi `media` içerir', async () => {
    const builder = (await import('../../electron-builder.config.mjs')).default;
    const info = builder.mac.extendInfo;
    expect(typeof info.NSMicrophoneUsageDescription).toBe('string');
    expect(info.NSMicrophoneUsageDescription.trim().length).toBeGreaterThan(10);
    expect(typeof info.NSCameraUsageDescription).toBe('string');
    expect(info.NSCameraUsageDescription.trim().length).toBeGreaterThan(10);
    const { shell } = await import('../../electron/config.js');
    expect(shell.security.allowPermissions).toContain('media');
    expect(shell.security.allowPermissions).not.toContain('geolocation');
    // realtime-bpm-analyzer Vite ile dist/ içine gömülür: pakette node_modules'a gerek yok (dışlama listesinde)
    expect(builder.files.join('\n')).toMatch(/realtime-bpm-analyzer/);
  });
});

