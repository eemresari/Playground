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

  it('K4 U-DEP-5 gsap, meyda, ws, qrcode, jsqr yok (sonraki fazlar / legacy); MediaPipe F8 T3 ile geldi (U-DEP-5b)', () => {
    for (const name of ['gsap', 'meyda', 'ws', 'qrcode', 'jsqr']) {
      expect(all[name], `${name} package.json'da`).toBeUndefined();
    }
    expect(existsSync(resolve(root, 'node_modules/gsap')), 'node_modules/gsap').toBe(false);
  });

  it('F8 T3 U-DEP-5b @mediapipe/tasks-vision tam sürüm 1.2.3 (dependencies, aralıksız); kurulu sürüm eşleşir; wasm dosyaları pakette', () => {
    expect(pkg.dependencies['@mediapipe/tasks-vision']).toBe('1.2.3');
    expect(pkg.devDependencies?.['@mediapipe/tasks-vision']).toBeUndefined();
    expect(readJson('node_modules/@mediapipe/tasks-vision/package.json').version).toBe('1.2.3');
    expect(existsSync(resolve(root, 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm'))).toBe(true);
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

describe('F6b bağımlılıkları (K31, K40, U-DEP-12)', () => {
  it('K40 U-DEP-12 yeni çalışma zamanı bağımlılığı YOK: dependencies kümesi F6a sonundakiyle aynı + F8 T3 @mediapipe/tasks-vision (varlık çözücüleri three paketinden)', () => {
    expect(Object.keys(pkg.dependencies).sort()).toEqual([
      '@fontsource-variable/manrope', '@fontsource/dm-mono', '@mediapipe/tasks-vision', 'dockview-core', 'immer', 'realtime-bpm-analyzer', 'three', 'three-msdf-text-utils', 'valibot',
    ]);
    for (const n of ['draco3d', 'draco3dgltf', 'meshoptimizer', '@gltf-transform/core', '@gltf-transform/cli', 'fake-indexeddb', 'jsdom', 'happy-dom', 'ffmpeg-static']) {
      expect(pkg.dependencies[n], `${n} dependencies'te`).toBeUndefined();
      expect(pkg.devDependencies?.[n], `${n} devDependencies'te`).toBeUndefined(); // fikstür araçları yalnız npx (package.json'a girmez)
    }
  });

  it('K40 U-DEP-12 three TEK kopya kalır (GLTFLoader/DRACOLoader/Meshopt three/examples içinden; iç içe ikinci kopya yok)', () => {
    expect(threeCopies().length).toBe(1);
    for (const f of ['loaders/GLTFLoader.js', 'loaders/DRACOLoader.js', 'libs/meshopt_decoder.module.js', 'utils/SkeletonUtils.js']) {
      expect(existsSync(resolve(root, 'node_modules/three/examples/jsm', f)), f).toBe(true);
    }
  });

  it('K31 U-DEP-12 public/decoders/ .gitignore\'da; copy-decoders kaynak dosyaları kurulu three\'de var; package.json predev/prebuild kopyalar', async () => {
    const ignore = readFileSync(resolve(root, '.gitignore'), 'utf8').split('\n').map((l) => l.trim());
    expect(ignore).toContain('public/decoders/');
    const { DRACO_SOURCE, DRACO_FILES } = await import('../../scripts/copy-decoders.mjs');
    expect(DRACO_FILES.length).toBeGreaterThanOrEqual(2);
    for (const name of DRACO_FILES) expect(existsSync(resolve(root, DRACO_SOURCE, name)), name).toBe(true);
    expect(pkg.scripts.predev).toBe('node scripts/copy-decoders.mjs');
    expect(pkg.scripts.prebuild).toBe('node scripts/copy-decoders.mjs');
  });

  it('K31 U-DEP-12 copyDecoders: dosyaları public/<dracoDir>/\'ye kopyalar; ikinci çalışma atlar (idempotent); kaynak eksikse anlaşılır hata (sahte kök, gerçek fs)', async () => {
    const { copyDecoders, DRACO_SOURCE, DRACO_FILES } = await import('../../scripts/copy-decoders.mjs');
    const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { config: cfg } = await import('../../src/config.js');
    const tmp = mkdtempSync(join(tmpdir(), 'decoders-'));
    try {
      expect(() => copyDecoders(tmp)).toThrow(/Draco çözücüsü bulunamadı/);
      mkdirSync(join(tmp, DRACO_SOURCE), { recursive: true });
      for (const n of DRACO_FILES) writeFileSync(join(tmp, DRACO_SOURCE, n), `içerik-${n}`);
      const first = copyDecoders(tmp);
      expect(first.copied.sort()).toEqual([...DRACO_FILES].sort());
      expect(first.skipped).toEqual([]);
      expect(first.target).toBe(join(tmp, 'public', ...cfg.assets.decoders.dracoDir.split('/')));
      for (const n of DRACO_FILES) expect(readFileSync(join(first.target, n), 'utf8')).toBe(`içerik-${n}`);
      const second = copyDecoders(tmp);
      expect(second.copied).toEqual([]);
      expect(second.skipped.sort()).toEqual([...DRACO_FILES].sort());
      // yol BASE_URL'e göreli: mutlak/dış değil
      expect(cfg.assets.decoders.dracoDir).not.toMatch(/^(\/|[a-z]+:)/i);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('K31 U-DEP-12 vite eklentisi decodersPlugin: buildStart ve configureServer çözücüleri kopyalar (npm kancaları çalışmayan e2e webServer/global-setup için)', async () => {
    const { decodersPlugin } = await import('../../vite.config.js');
    let n = 0;
    const p = decodersPlugin(() => { n++; });
    expect(p.name).toBe('studio-decoders');
    expect(p.buildStart()).toBeUndefined();
    expect(n).toBe(1);
    expect(p.configureServer()).toBeUndefined(); // dönüş değeri "sonra çalışacak kanca" sayılmasın
    expect(n).toBe(2);
  });
});
