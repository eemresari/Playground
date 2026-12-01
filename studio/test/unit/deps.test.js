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
  it('K4 U-DEP-1 package.json three sürümü tam ve 0.181.x (ADR-0005)', () => {
    expect(pkg.dependencies.three).toMatch(/^0\.181\.\d+$/);
  });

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

  it('K4 U-DEP-4 plandaki sürümler: immer 11.2.14, valibot 1.5.0, vite 7.3.8, vitest 5.1.2, electron 45.5.0, electron-builder 26.18.0, playwright 1.65.1', () => {
    expect(pkg.dependencies.immer).toBe('11.2.14');
    expect(pkg.dependencies.valibot).toBe('1.5.0');
    expect(pkg.devDependencies.vite).toBe('7.3.8');
    expect(pkg.devDependencies.vitest).toBe('5.1.2');
    expect(pkg.devDependencies.electron).toBe('45.5.0');
    expect(pkg.devDependencies['electron-builder']).toBe('26.18.0');
    expect(pkg.devDependencies['@playwright/test']).toBe('1.65.1');
  });

  it('K4 U-DEP-5 gsap, meyda, MediaPipe, ws, qrcode, jsqr yok (sonraki fazlar / legacy)', () => {
    for (const name of ['gsap', 'meyda', '@mediapipe/tasks-vision', 'ws', 'qrcode', 'jsqr']) {
      expect(all[name], `${name} package.json'da`).toBeUndefined();
    }
    expect(existsSync(resolve(root, 'node_modules/gsap')), 'node_modules/gsap').toBe(false);
  });

  it('K4 U-DEP-6 electron ve electron-builder devDependencies\'te (dependencies\'te değil); three/immer/valibot dependencies\'te', () => {
    for (const name of ['electron', 'electron-builder']) {
      expect(pkg.devDependencies?.[name], `${name} devDependencies'te değil`).toBeTruthy();
      expect(pkg.dependencies?.[name], `${name} dependencies'te`).toBeUndefined();
    }
    for (const name of ['three', 'immer', 'valibot']) expect(pkg.dependencies?.[name], name).toBeTruthy();
  });

  it('K4 U-DEP-7 kurulu sürümler package.json ile eşleşir (three, immer, valibot, vite, vitest, electron)', () => {
    for (const name of ['three', 'immer', 'valibot', 'vite', 'vitest', 'electron']) {
      expect(readJson(`node_modules/${name}/package.json`).version, name).toBe(all[name]);
    }
  });

  it('K4 U-DEP-8 ad, type: module, main ve engines (legacy ile aynı)', () => {
    expect(pkg.name).toBe('playground');
    expect(pkg.type).toBe('module');
    expect(pkg.main).toBe('electron/main.js');
    const legacy = JSON.parse(readFileSync(resolve(root, '../legacy/app/package.json'), 'utf8'));
    expect(pkg.engines).toEqual(legacy.engines);
  });
});

describe('F7 ses bağımlılığı ve mikrofon izni (K15, K18)', () => {
  it('K18 U-STR-5 realtime-bpm-analyzer dependencies\'te TAM sürüm 6.3.1 (devDependencies\'te değil, ^/~ yok); kurulu sürüm eşleşir', () => {
    expect(pkg.dependencies['realtime-bpm-analyzer']).toBe('6.3.1');
    expect(pkg.devDependencies?.['realtime-bpm-analyzer']).toBeUndefined();
    expect(readJson('node_modules/realtime-bpm-analyzer/package.json').version).toBe('6.3.1');
  });

  it('K18 U-STR-6 ses işlemcisi (worklet) yerel pakette var: realtime-bpm-analyzer/processor çözülür (çalışma anında CDN yok)', () => {
    const exp = readJson('node_modules/realtime-bpm-analyzer/package.json').exports;
    expect(Object.keys(exp)).toContain('./processor');
  });

  it('K15 U-EL-MIC-3 electron-builder macOS: NSMicrophoneUsageDescription dolu; NSCameraUsageDescription yok (kamera F8); izin işleyicisi `media` içerir', async () => {
    const builder = (await import('../../electron-builder.config.mjs')).default;
    const info = builder.mac.extendInfo;
    expect(typeof info.NSMicrophoneUsageDescription).toBe('string');
    expect(info.NSMicrophoneUsageDescription.trim().length).toBeGreaterThan(10);
    expect(info.NSCameraUsageDescription).toBeUndefined();
    const { shell } = await import('../../electron/config.js');
    expect(shell.security.allowPermissions).toContain('media');
    expect(shell.security.allowPermissions).not.toContain('geolocation');
    // realtime-bpm-analyzer Vite ile dist/ içine gömülür: pakette node_modules'a gerek yok (dışlama listesinde)
    expect(builder.files.join('\n')).toMatch(/realtime-bpm-analyzer/);
  });
});


describe('F6a bağımlılıkları (K19, U-DEP-11)', () => {
  it('K19 U-DEP-11 dependencies: dockview-core 8.11.0, three-msdf-text-utils 1.2.1, UI fontları tam sürüm; kurulu sürümler eşleşir', () => {
    expect(pkg.dependencies['dockview-core']).toBe('8.11.0');
    expect(pkg.dependencies['three-msdf-text-utils']).toBe('1.2.1');
    for (const n of ['@fontsource-variable/manrope', '@fontsource/dm-mono']) {
      expect(pkg.dependencies[n], n).toMatch(EXACT);
      expect(pkg.devDependencies?.[n], n).toBeUndefined();
    }
    for (const n of ['dockview-core', 'three-msdf-text-utils', '@fontsource-variable/manrope', '@fontsource/dm-mono']) {
      expect(readJson(`node_modules/${n}/package.json`).version, n).toBe(pkg.dependencies[n]);
    }
  });

  it('K19 U-DEP-11 msdf-bmfont-xml devDependencies\'te (atlas üretimi, çalışma zamanında yok) tam sürüm 2.8.0; tweakpane dependencies\'te değil', () => {
    expect(pkg.devDependencies['msdf-bmfont-xml']).toBe('2.8.0');
    expect(pkg.dependencies['msdf-bmfont-xml']).toBeUndefined();
    expect(pkg.dependencies.tweakpane).toBeUndefined();
  });

  it('K19 three tek kopya kalır: three-msdf-text-utils kendi iç içe three kopyası getirmez', () => {
    expect(threeCopies().length).toBe(1);
    expect(existsSync(resolve(root, 'node_modules/three-msdf-text-utils/node_modules/three'))).toBe(false);
  });
});
