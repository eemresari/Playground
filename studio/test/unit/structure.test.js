// structure.test.js: U-MOVE (K1) ve U-BOUND (K3): klasör yapısı ve katman sınırları, kaynak metin taramasıyla.
// ADR-0016 §1-§2. Tarama sezgiseldir (scan.js) ama yorum/dize içindeki sahte eşleşmeleri ayıklar.
import { describe, it, expect } from 'vitest';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strip, importSpecifiers, violations, walk, read, relStudio, studioRoot, repoRoot } from './support/scan.js';

const inDir = (d) => walk(join(studioRoot, d));
const isUnder = (resolved, dir) => resolved === dir || resolved.startsWith(`${dir}/`);
const FORBIDDEN_CORE = ['src/platform', 'src/ui', 'electron'];
/** ADR-0018 §7: `_legacy/bridge.js`'i içe aktarabilen operatör klasörleri (eski efektten taşınanlar). */
const LEGACY_EFFECTS = ['gommage', 'silhouetteGlow', 'neonGlitch', 'hologram', 'cyberScan'];
const legacyBridgeAllowed = (file, resolved) =>
  resolved === 'src/operators/_legacy/bridge.js' && LEGACY_EFFECTS.includes(file.split('/')[2]);
const isThree = (spec) => spec === 'three' || spec.startsWith('three/');

describe('U-MOVE (K1) taşıma', () => {
  it('K1 U-MOVE app/ yok, legacy/app/ var (package.json)', () => {
    expect(existsSync(join(repoRoot, 'app'))).toBe(false);
    expect(existsSync(join(repoRoot, 'legacy/app/package.json'))).toBe(true);
    expect(existsSync(join(repoRoot, 'studio/package.json'))).toBe(true);
  });
});

describe('U-BOUND-0 tarayıcının kendisi (olumlu/olumsuz örnekler)', () => {
  it('içe aktarma biçimlerini yakalar: from, çıplak import, dinamik, require, glob; yorum ve dize içindekini yakalamaz', () => {
    const src = [
      "import a from 'x-a';",
      "export { b } from './b.js';",
      "import 'x-side';",
      "const c = await import('x-dyn');",
      "const d = require('x-req');",
      "const g = import.meta.glob('./*/index.js', { eager: true });",
      "// import z from 'x-comment'",
      "/* import y from 'x-block' */",
      "const s = \"import q from 'x-string'\";",
      'const re = /from \'x-regex\'/;',
    ].join('\n');
    const specs = importSpecifiers(src).map((x) => x.spec).sort();
    expect(specs).toEqual(['./*/index.js', './b.js', 'x-a', 'x-dyn', 'x-req', 'x-side'].sort());
  });

  it('değişken belirteçli import() belirteçsiz (null) ihlal olarak döner; glob dizesi blok yorum sanılmaz', () => {
    expect(importSpecifiers('const m = await import(name);').map((x) => x.spec)).toEqual([null]);
    const { code } = strip("const g = import.meta.glob('./*/index.js');\n/** doc */\nconst x = 1;");
    expect(code).toContain("'./*/index.js'");
    expect(code).not.toContain('doc');
  });

  it('F6b T13a scan.js değişikliği: üye çağrısı `.import(değişken)` dinamik içe aktarma sayılmaz; çıplak/await import(değişken) hâlâ ihlal; `$import(`, `reimport(` de sayılmaz', () => {
    const member = 'const r = await platform.assets.import(file, { accept });\nconst q = a?.import(file);\nconst o = this.import(x);';
    expect(importSpecifiers(member)).toEqual([]);
    expect(importSpecifiers('const d = await import(name);').map((x) => x.spec)).toEqual([null]);
    expect(importSpecifiers('x = import( name )').map((x) => x.spec)).toEqual([null]);
    expect(importSpecifiers('const m = platform.assets.import(f);\nconst d = await import(name);').map((x) => x.spec)).toEqual([null]);
    expect(importSpecifiers('reimport(x); $import(y); my_import(z);')).toEqual([]);
    expect(importSpecifiers("const d = await import('./ok.js');").map((x) => x.spec)).toEqual(['./ok.js']);
  });

  it('violations: yasak içe aktarmayı gerçekten yakalar (geçici dosya)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bound-'));
    try {
      const f = join(dir, 'kotu.js');
      writeFileSync(f, "import * as T from 'three';\nconst w = window.innerWidth;\n");
      const v = violations([f], ({ spec }) => (spec === 'three' ? 'three yasak' : null));
      expect(v).toHaveLength(1);
      expect(v[0]).toMatch(/three yasak/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('strip: dize ve şablon içeriği bare çıktıda boşluk olur, uzunluk korunur', () => {
    const { code, bare } = strip("const w = 'window'; // document\nconst t = `localStorage`;");
    expect(bare.length).toBe(code.length);
    expect(bare).not.toMatch(/window|document|localStorage/);
  });
});

describe('U-BOUND (K3) katman sınırları', () => {
  it('K3 U-BOUND-1 taranan dosya kümeleri boş değil (tarama boşa geçmez)', () => {
    expect(inDir('src/core/graph').length).toBeGreaterThanOrEqual(8);
    expect(inDir('src/core/project').length).toBeGreaterThanOrEqual(3);
    expect(inDir('src/core/render').length).toBeGreaterThanOrEqual(5);
    expect(inDir('src/operators').length).toBeGreaterThanOrEqual(6);
    expect(inDir('electron').length).toBeGreaterThanOrEqual(8);
  });

  it('K3 U-BOUND-2 studio/** (src, electron, scripts, test) legacy/ içe aktarmaz ve studio/ dışına çıkan göreli yol yok', () => {
    const files = ['src', 'electron', 'scripts', 'test'].flatMap(inDir).filter((f) => !relStudio(f).startsWith('test/unit/support/'));
    expect(files.length).toBeGreaterThan(30);
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteçli içe aktarma denetlenemez';
      if (/(^|\/)legacy(\/|$)/.test(spec)) return 'legacy/ içe aktarılıyor';
      if (resolved !== null && (resolved.startsWith('..') || /^legacy(\/|$)/.test(resolved))) return 'studio/ dışına çıkıyor';
      return null;
    });
    expect(v).toEqual([]);
  });

  it('K3 U-BOUND-3 core/graph ve core/project: three, electron, platform, ui, render, operators içe aktarmaz; yalnız immer/valibot, kendi klasörleri ve src/config.js', () => {
    const files = [...inDir('src/core/graph'), ...inDir('src/core/project')];
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (isThree(spec) || spec === 'electron') return `${spec} yasak`;
      if (spec.startsWith('node:')) return 'Node modülü yasak (çekirdek saf)';
      if (resolved === null) return ['immer', 'valibot'].includes(spec) ? null : 'izinli olmayan paket';
      if (resolved === 'src/config.js' || isUnder(resolved, 'src/core/graph') || isUnder(resolved, 'src/core/project')) return null;
      return `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
  });

  it('K3 U-BOUND-4 core/graph ve core/project DOM globalleri kullanmaz (window, document, localStorage, navigator, ...)', () => {
    const DOM = /\b(window|document|localStorage|sessionStorage|navigator|location|HTMLElement|HTMLCanvasElement|Element|requestAnimationFrame|cancelAnimationFrame|alert|confirm|prompt|indexedDB|IDBDatabase)\b/;
    const bad = [];
    for (const f of [...inDir('src/core/graph'), ...inDir('src/core/project')]) {
      const { bare } = strip(read(f));
      const m = DOM.exec(bare);
      if (m) bad.push(`${relStudio(f)}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });

  it('K3 U-BOUND-5 core/** (render dahil) platform/, ui/ ve electron/ içe aktarmaz', () => {
    const v = violations(inDir('src/core'), ({ spec, resolved }) => {
      if (spec === 'electron') return 'electron yasak';
      if (resolved && FORBIDDEN_CORE.some((d) => isUnder(resolved, d))) return `${resolved} yasak`;
      return null;
    });
    expect(v).toEqual([]);
  });

  it('K3 U-BOUND-6 operators/<id>/ ve _template yalnız three, three/tsl, three/webgpu, three-msdf-text-utils/src/ alt modülleri, kendi klasörü (ve types.js) içe aktarır', () => {
    const files = inDir('src/operators').filter((f) => /^src\/operators\/[^/]+\/.+/.test(relStudio(f)));
    expect(files.map(relStudio)).toEqual(expect.arrayContaining(['src/operators/shape/index.js', 'src/operators/_template/index.js']));
    const v = violations(files, ({ file, spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      // F6a K19: metin glif yerleşimi için three-msdf-text-utils yalnız `src/` ESM alt modülleriyle (ana giriş
      // paketlenmiş ikinci three kopyası getirir; ana giriş ve build/ yasak)
      if (resolved === null && /^three-msdf-text-utils\/src\/[\w/.-]+\.js$/.test(spec)) return null;
      // F10a1 ADR-0030: çıktı efektleri three 0.181'in kendi TSL son işlem düğümlerini kullanır (yalnız tsl/display; yeni bağımlılık yok)
      if (resolved === null && /^three\/addons\/tsl\/display\/\w+\.js$/.test(spec)) return null;
      if (resolved === null) return ['three', 'three/tsl', 'three/webgpu'].includes(spec) ? null : 'izinli olmayan paket';
      const own = file.split('/').slice(0, 3).join('/');
      if (isUnder(resolved, own) || resolved === 'src/operators/types.js') return null;
      // ADR-0018 §7: eski efekt köprüsü tek paylaşılan istisna, yalnız eski efektleri taşıyan beş klasör için
      if (legacyBridgeAllowed(file, resolved)) return null;
      return `kendi klasörü dışına çıkıyor: ${resolved}`;
    });
    expect(v).toEqual([]);
  });

  it('K3 U-BOUND-6b `_legacy/bridge.js` istisnası yalnız beş taşınmış efekt klasörüne (gommage, silhouetteGlow, neonGlitch, hologram, cyberScan) tanınır', () => {
    const bridge = 'src/operators/_legacy/bridge.js';
    for (const id of LEGACY_EFFECTS) expect(legacyBridgeAllowed(`src/operators/${id}/index.js`, bridge), id).toBe(true);
    for (const id of ['hand', 'pose', 'shape', 'audio', 'lfo', '_template', '_cyber']) {
      expect(legacyBridgeAllowed(`src/operators/${id}/index.js`, bridge), id).toBe(false);
    }
    expect(legacyBridgeAllowed('src/operators/gommage/index.js', 'src/operators/_legacy/baska.js')).toBe(false);
  });

  it('K3 U-BOUND-7 operators/ kök altyapısı (registry, validate, types): yalnız ./, src/config.js ve core/graph', () => {
    const files = inDir('src/operators').filter((f) => /^src\/operators\/[^/]+\.js$/.test(relStudio(f)));
    expect(files.length).toBeGreaterThanOrEqual(3);
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return ['valibot'].includes(spec) ? null : 'izinli olmayan paket';
      if (resolved === 'src/config.js' || isUnder(resolved, 'src/core/graph') || isUnder(resolved, 'src/operators')) return null;
      return `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
  });

  it('K3 U-BOUND-8 electron/** src/\'den yalnız src/config.js\'i içe aktarır; paketlerden yalnız electron ve node:* (run.mjs: vite)', () => {
    const files = [...inDir('electron'), join(studioRoot, 'electron-builder.config.mjs')];
    const v = violations(files, ({ file, spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (spec === 'vite' && file === 'electron/run.mjs') return null; // yalnız `--dev` başlatıcısı (devDependency)
      if (resolved === null) return spec === 'electron' || spec.startsWith('node:') ? null : 'izinli olmayan paket';
      if (isUnder(resolved, 'electron') || resolved === 'src/config.js') return null;
      if (resolved === 'package.json') return null;
      return `electron/ dışına izinsiz çıkış: ${resolved}`;
    });
    expect(v).toEqual([]);
    // Kaynağın doğrudan src/ yoluna işaret eden dizeleri (fs ile okuma, yeniden yazma) de config dışında yok
    const bad = [];
    for (const f of inDir('electron')) {
      const { code } = strip(read(f));
      for (const m of code.matchAll(/['"`][^'"`\n]*\bsrc\/(?!config\.js)[^'"`\n]*['"`]/g)) bad.push(`${relStudio(f)}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it('K3 U-BOUND-9 test/unit içe aktarmaları yalnız studio/ içinde: src, electron, scripts, test, vitest, node:*', () => {
    const files = inDir('test/unit');
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved !== null) return resolved.startsWith('..') ? 'studio/ dışı' : null;
      return spec.startsWith('node:') || ['vitest', 'immer', 'valibot', 'three'].includes(spec) || spec.startsWith('three/') ? null : 'izinsiz paket';
    });
    expect(v).toEqual([]);
  });
});

// F7 (ADR-0019, K18) U-STR: sinyal çekirdeği, girdi sağlayıcıları ve sinyal operatörleri için katman kuralları.
describe('U-STR (F7, K18) sinyal katmanları', () => {
  const BPM_PKG = /^realtime-bpm-analyzer(\/|$)/;
  const DOM = /\b(window|document|localStorage|sessionStorage|location|HTMLElement|HTMLCanvasElement|requestAnimationFrame|cancelAnimationFrame|indexedDB)\b/;

  it('F7 U-STR-0 taranan kümeler boş değil (tarama boşa geçmez)', () => {
    expect(inDir('src/core/signals').length).toBeGreaterThanOrEqual(3);
    expect(inDir('src/core/inputs').length).toBeGreaterThanOrEqual(2);
    expect(inDir('src/operators/lfo').length).toBeGreaterThanOrEqual(2);
    expect(inDir('src/operators/audio').length).toBeGreaterThanOrEqual(2);
  });

  it('F7 U-STR-1 core/signals: yalnız kendi klasörü (paket, three, DOM, Web Audio, node:* yok)', () => {
    const files = inDir('src/core/signals');
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return `paket yasak: ${spec}`;
      return isUnder(resolved, 'src/core/signals') ? null : `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    const bad = files.filter((f) => DOM.test(strip(read(f)).bare) || /\b(navigator|AudioContext|performance)\b/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });

  it('F7 U-STR-2a core/inputs/features.js saf: içe aktarma yok, DOM/Web Audio/navigator globali yok', () => {
    const f = join(studioRoot, 'src/core/inputs/features.js');
    expect(importSpecifiers(strip(read(f)).code)).toEqual([]);
    const { bare } = strip(read(f));
    expect(bare).not.toMatch(DOM);
    expect(bare).not.toMatch(/\b(navigator|AudioContext|performance)\b/);
  });

  it('F7 U-STR-2b core/inputs: yalnız kendi klasörü, (yalnız audio.js) realtime-bpm-analyzer, (yalnız vision.worker.js) @mediapipe/tasks-vision; three/platform/ui/electron/operators yok', () => {
    const files = inDir('src/core/inputs');
    const v = violations(files, ({ file, spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) {
        if (file === 'src/core/inputs/audio.js' && BPM_PKG.test(spec)) return null;
        // ADR-0024: MediaPipe yalnız worker'ın giriş dosyasında yüklenir (görev sarmalayıcıları paket içe aktarmaz, görev enjekte edilir)
        if (file === 'src/core/inputs/vision.worker.js' && spec === '@mediapipe/tasks-vision') return null;
        return `paket yasak: ${spec}`;
      }
      // F8 T3 (ADR-0023 §1): kamera aygıt seçimi kurulum kaydında; yalnız camera.js, yalnız saf setup.js (readSetup/makeSetup)
      if (file === 'src/core/inputs/camera.js' && resolved === 'src/core/calib/setup.js') return null;
      return isUnder(resolved, 'src/core/inputs') ? null : `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
  });

  it('F7 U-STR-2c core/inputs/audio.js: DOM globali yok; Web Audio ve mediaDevices yalnız enjekte edilir (varsayılan globalThis üzerinden)', () => {
    const { bare } = strip(read(join(studioRoot, 'src/core/inputs/audio.js')));
    expect(bare).not.toMatch(DOM);
    // Çıplak `navigator`/`AudioContext` ya da `new AudioContext(` yok: yalnız globalThis.navigator / globalThis.AudioContext varsayılanı
    const noDefaults = bare.replace(/globalThis\.navigator\b/g, '').replace(/globalThis\.AudioContext\b/g, '');
    expect(noDefaults).not.toMatch(/\bnavigator\b/);
    expect(noDefaults).not.toMatch(/\bAudioContext\b/);
    expect(bare).not.toMatch(/\bnew\s+(Webkit)?AudioContext\b/);
  });

  it('F7 U-STR-2d realtime-bpm-analyzer yalnız core/inputs/audio.js\'te (src, electron, scripts altında başka dosya içe aktarmaz) ve dinamik içe aktarılır', () => {
    const files = ['src', 'electron', 'scripts'].flatMap(inDir);
    const holders = [];
    for (const f of files) {
      if (importSpecifiers(strip(read(f)).code).some((x) => x.spec && BPM_PKG.test(x.spec))) holders.push(relStudio(f));
    }
    expect(holders).toEqual(['src/core/inputs/audio.js']);
    // Üst düzey (statik) import yok: Node birim testleri ve ilk yükleme kütüphaneyi çekmez
    expect(strip(read(join(studioRoot, 'src/core/inputs/audio.js')).replace(/^\s*import\(.*$/gm, '')).code).not.toMatch(
      /^\s*import[^(]*from\s*['"]realtime-bpm-analyzer/m,
    );
  });

  it('F7 U-STR-3 operators/lfo ve operators/audio: yalnız kendi klasörü (+ types); ses kütüphanesi, core/inputs, core/signals, legacy/, DOM ve Web Audio yok', () => {
    const files = ['src/operators/lfo', 'src/operators/audio'].flatMap(inDir);
    expect(files.map(relStudio)).toEqual(
      expect.arrayContaining(['src/operators/lfo/index.js', 'src/operators/lfo/config.js', 'src/operators/audio/index.js', 'src/operators/audio/config.js']),
    );
    const v = violations(files, ({ file, spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (BPM_PKG.test(spec)) return 'ses kütüphanesi yasak';
      if (/(^|\/)legacy(\/|$)/.test(spec)) return 'legacy/ yasak';
      if (resolved === null) return `paket yasak: ${spec}`;
      if (/^src\/core\/(inputs|signals)(\/|$)/.test(resolved)) return `${resolved}: operatör çekirdeğe bağlanmaz (sağlayıcı ctx.inputs'tan gelir)`;
      const own = file.split('/').slice(0, 3).join('/');
      return isUnder(resolved, own) || resolved === 'src/operators/types.js' ? null : `kendi klasörü dışına çıkıyor: ${resolved}`;
    });
    expect(v).toEqual([]);
    const bad = files.filter((f) => {
      const { bare } = strip(read(f));
      return DOM.test(bare) || /\b(navigator|AudioContext|performance)\b/.test(bare);
    });
    expect(bad.map(relStudio)).toEqual([]);
  });

  it('F8a-1 src/main.js: kamera çalışmıyorken maske boşaltılır (releaseMask), yüz kaynağına live verilir; lastFrameAt kamera durumuna bakmaz (kamera durunca bayat kuralı işler)', () => {
    const { code } = strip(read(join(studioRoot, 'src/main.js')));
    expect(code).toMatch(/if \(!cameraLive\(\)\) releaseMask\(mask\)/);
    expect(code).toMatch(/live: \(\) => cameraLive\(\)/);
    const at = code.indexOf('lastFrameAt: () =>');
    expect(at).toBeGreaterThan(-1);
    const body = code.slice(at, code.indexOf('});', at));
    expect(body).not.toMatch(/camera\.status/);
  });

  it('F7 U-STR-4 src/main.js: kare sırası audio.update → bridge.update; sağlayıcı kendiliğinden başlatılmaz (useMic/useFile yalnız test kancası sarmalayıcılarında)', () => {
    const { code } = strip(read(join(studioRoot, 'src/main.js')));
    const a = code.indexOf('audio.update(');
    const b = code.indexOf('bridge.update(');
    expect(a).toBeGreaterThan(-1);
    expect(b).toBeGreaterThan(a);
    // Yalnız `window.studio.inputs.audio` sarmalayıcıları (`() => audio.useMic()`) var; doğrudan (açılışta) çağrı yok
    for (const m of code.matchAll(/[^\n]*\.(useMic|useFile)\s*\([^\n]*/g)) {
      expect(m[0], 'kendiliğinden başlatma').toMatch(/=>\s*audio\.(useMic|useFile)\(/);
    }
  });
});

describe('U-HOOK-1 (K18) test kancası kodu yalnız testHooks.js ve korumalı dallarda', () => {
  const HOOK_WORDS = ['readOutput', 'setFace', 'audioFrame', 'installTestHooks'];
  const wordRe = (w) => new RegExp(`(?<![\\w$])${w}(?![\\w$])`, 'g');
  /** `start` konumundaki ilk `{`'ten eşleşen `}`'ye kadar (bare metinde; dize/yorum içi brace yok sayılır). */
  const blockRange = (bare, start) => {
    const open = bare.indexOf('{', start);
    let depth = 0;
    for (let i = open; i < bare.length; i++) {
      if (bare[i] === '{') depth++;
      else if (bare[i] === '}' && --depth === 0) return [open, i];
    }
    return null;
  };

  it('kanca sözcükleri src/**: yalnız testHooks.js, main.js ve core/render/index.js; son ikisinde yalnız `if (__STUDIO_TEST_HOOKS__ && ...)` bloğunun içinde', () => {
    const outside = [];
    const seen = new Set();
    for (const f of inDir('src')) {
      const rel = relStudio(f);
      const { bare } = strip(read(f));
      for (const w of HOOK_WORDS) {
        const hits = [...bare.matchAll(wordRe(w))].map((m) => m.index);
        if (!hits.length) continue;
        seen.add(rel);
        if (rel === 'src/testHooks.js') continue;
        if (rel !== 'src/main.js' && rel !== 'src/core/render/index.js') {
          outside.push(`${rel}: ${w} (izinli olmayan dosya)`);
          continue;
        }
        const guard = [...bare.matchAll(/\bif\s*\(\s*__STUDIO_TEST_HOOKS__\s*&&/g)].map((m) => blockRange(bare, m.index)).filter(Boolean);
        for (const at of hits) if (!guard.some(([a, b]) => at > a && at < b)) outside.push(`${rel}: ${w} @${at} (koruma bloğu dışında)`);
      }
    }
    expect([...seen].sort()).toEqual(['src/core/render/index.js', 'src/main.js', 'src/testHooks.js']); // tarama boşa geçmesin
    expect(outside).toEqual([]);
  });

  it('`window.studio.test` atanması yalnız main.js\'te, `__STUDIO_TEST_HOOKS__` korumalı dalda; ui/ kancaya dokunmaz', () => {
    const files = inDir('src').filter((f) => /\bstudio\.test\s*=[^=]/.test(strip(read(f)).bare));
    expect(files.map(relStudio)).toEqual(['src/main.js']);
    const { bare } = strip(read(join(studioRoot, 'src/main.js')));
    const range = blockRange(bare, bare.search(/\bif\s*\(\s*__STUDIO_TEST_HOOKS__\s*&&/));
    const at = bare.search(/\bstudio\.test\s*=[^=]/);
    expect(at > range[0] && at < range[1]).toBe(true);
    for (const f of inDir('src/ui')) expect(strip(read(f)).bare, relStudio(f)).not.toMatch(/\b__STUDIO_TEST_HOOKS__\b|\bstudio\.test\b/);
  });

  it('`__STUDIO_TEST_HOOKS__` yalnız main.js ve core/render/index.js\'te kullanılır (başka dal bu sabitle sızmaz)', () => {
    const files = inDir('src').filter((f) => /\b__STUDIO_TEST_HOOKS__\b/.test(strip(read(f)).bare)).map(relStudio);
    expect(files.sort()).toEqual(['src/core/render/index.js', 'src/main.js']);
  });
});

describe('U-STR-4..6 (F6 K19) dockview-core ve metin kütüphanesi sınırları', () => {
  const spec = (files) => files.flatMap((f) => importSpecifiers(read(f)).map((x) => ({ file: relStudio(f), spec: x.spec })));

  it('F6 U-STR-4 dockview-core yalnız src/ui/**\'da içe aktarılır (src dışı ve src/core, operators, platform dahil hiçbirinde yok)', () => {
    const all = [...inDir('src'), ...inDir('electron'), ...inDir('scripts')];
    const users = spec(all).filter((x) => x.spec === 'dockview-core' || (x.spec ?? '').startsWith('dockview-core/'));
    expect(users.length).toBeGreaterThan(0);
    expect(users.filter((x) => !x.file.startsWith('src/ui/'))).toEqual([]);
  });

  it('F6 U-STR-5 operatörler ui/, platform/, legacy/ ve three-msdf-text-utils ana girişini içe aktarmaz (yalnız src/ alt modülleri)', () => {
    const v = violations(inDir('src/operators'), ({ spec: s, resolved }) => {
      if (s === null) return 'değişken belirteç';
      if (resolved && (isUnder(resolved, 'src/ui') || isUnder(resolved, 'src/platform'))) return `${resolved} yasak`;
      if (/(^|\/)legacy(\/|$)/.test(s)) return 'legacy yasak'; // `_legacy/` köprüsü (ADR-0018 §7) hariç
      if (s === 'three-msdf-text-utils' || /^three-msdf-text-utils\/(build|dist)/.test(s)) return 'ana giriş / paketlenmiş yapı yasak';
      return null;
    });
    expect(v).toEqual([]);
    const msdf = spec(inDir('src/operators')).filter((x) => (x.spec ?? '').startsWith('three-msdf-text-utils'));
    expect(msdf.length).toBeGreaterThan(0); // metin operatörü gerçekten kullanıyor; tarama boşa geçmiyor
    for (const x of msdf) expect(x.spec).toMatch(/^three-msdf-text-utils\/src\//);
  });

  it('F6 U-STR-6 core/** src/ui\'yi içe aktarmaz; msdf-bmfont-xml yalnız scripts/ altında (çalışma zamanı kodunda yok)', () => {
    const v = violations(inDir('src/core'), ({ resolved }) => (resolved && isUnder(resolved, 'src/ui') ? `${resolved} yasak` : null));
    expect(v).toEqual([]);
    const users = spec([...inDir('src'), ...inDir('electron')]).filter((x) => (x.spec ?? '').startsWith('msdf-bmfont-xml') || (x.spec ?? '').startsWith('tweakpane'));
    expect(users).toEqual([]);
  });
});

// F6b (ADR-0020, K40) U-STR-7..9: varlık katmanları.
describe('U-STR-7..9 (F6b K40) varlık katmanları', () => {
  const DOM = /\b(window|document|localStorage|sessionStorage|navigator|location|HTMLElement|HTMLCanvasElement|Image|createImageBitmap|indexedDB|IDBDatabase|crypto|fetch|XMLHttpRequest|Blob|File|URL|requestAnimationFrame|performance|process|Buffer)\b/;
  const LOADERS = ['GLTFLoader', 'DRACOLoader', 'MeshoptDecoder', 'VideoTexture'];
  const wordRe = (w) => new RegExp(`(?<![\\w$])${w}(?![\\w$])`);

  it('F6b U-STR-7 taranan küme boş değil (core/assets: index, sniff, validate)', () => {
    expect(inDir('src/core/assets').map(relStudio).sort()).toEqual(['src/core/assets/index.js', 'src/core/assets/sniff.js', 'src/core/assets/validate.js']);
  });

  it('K40 F6b U-STR-7 core/assets SAF: yalnız kendi klasörü ve src/config.js; three, DOM/Node globalleri, node:*, platform/, ui/, electron, paket yok', () => {
    const files = inDir('src/core/assets');
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (spec.startsWith('node:')) return 'Node modülü yasak (çekirdek saf)';
      if (isThree(spec) || spec === 'electron') return `${spec} yasak`;
      if (resolved === null) return `paket yasak: ${spec}`;
      if (resolved === 'src/config.js' || isUnder(resolved, 'src/core/assets')) return null;
      return `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    const bad = [];
    for (const f of files) {
      const { bare } = strip(read(f));
      const m = DOM.exec(bare);
      if (m) bad.push(`${relStudio(f)}: ${m[1]}`);
    }
    expect(bad).toEqual([]);
  });

  it('K40 F6b U-STR-7 olumsuz örnek: tarayıcı yasak içe aktarma ve DOM globalini gerçekten yakalar (geçici dosya)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'assets-bound-'));
    try {
      const f = join(dir, 'kirli.js');
      writeFileSync(f, "import * as T from 'three';\nimport fs from 'node:fs';\nconst u = URL.createObjectURL(x);\n");
      const v = violations([f], ({ spec }) => (isThree(spec) ? 'three yasak' : spec.startsWith('node:') ? 'node yasak' : null));
      expect(v).toHaveLength(2);
      expect(DOM.exec(strip(read(f)).bare)?.[1]).toBe('URL');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('K40 F6b U-STR-8 GLTFLoader, DRACOLoader, MeshoptDecoder, VideoTexture ve loaders/ içe aktarmaları YALNIZ src/core/render/assets.js\'te (src, electron, scripts; yorumlar hariç)', () => {
    const holders = new Set();
    for (const f of ['src', 'electron', 'scripts'].flatMap(inDir)) {
      const { bare, code } = strip(read(f));
      const words = LOADERS.filter((w) => wordRe(w).test(bare));
      const specs = importSpecifiers(read(f)).map((x) => x.spec ?? '').filter((s) => /three\/examples\/jsm\/(loaders|libs)\//.test(s));
      if (words.length || specs.length) holders.add(relStudio(f));
      void code;
    }
    expect([...holders]).toEqual(['src/core/render/assets.js']);
    // dosyada dördü de gerçekten kullanılıyor (tarama boşa geçmesin)
    const own = strip(read(join(studioRoot, 'src/core/render/assets.js'))).bare;
    for (const w of LOADERS) expect(wordRe(w).test(own), w).toBe(true);
  });

  it('K40 F6b U-STR-8 image/video/model operatörleri URL ÜRETMEZ ve platform/ + core/render/assets içe aktarmaz: createObjectURL, fetch, new URL, blob:, varlik:, XMLHttpRequest, Image yok', () => {
    const files = ['image', 'video', 'model'].flatMap((n) => inDir(`src/operators/${n}`));
    expect(files.map(relStudio).sort()).toEqual([
      'src/operators/image/config.js', 'src/operators/image/index.js', 'src/operators/model/config.js', 'src/operators/model/fit.js',
      'src/operators/model/index.js', 'src/operators/video/config.js', 'src/operators/video/index.js',
    ]); // taranan küme (thumb.svg js değil)
    const FORBIDDEN = /createObjectURL|revokeObjectURL|\bfetch\s*\(|\bnew\s+URL\b|\bXMLHttpRequest\b|\bnew\s+Image\b|\bImageLoader\b|\bTextureLoader\b|\bGLTFLoader\b|\bVideoTexture\b|document\.createElement/;
    const bad = [];
    for (const f of files) {
      const { code, bare } = strip(read(f));
      if (FORBIDDEN.test(bare)) bad.push(`${relStudio(f)}: ${FORBIDDEN.exec(bare)[0]}`);
      if (/blob:|varlik:|https?:\/\//.test(code.replace(/['"`]data:image\/svg[^'"`]*['"`]/g, ''))) bad.push(`${relStudio(f)}: URL dizesi`);
    }
    expect(bad).toEqual([]);
    const v = violations(files, ({ spec, resolved }) => {
      if (resolved && (isUnder(resolved, 'src/platform') || isUnder(resolved, 'src/core') || isUnder(resolved, 'src/ui') || isUnder(resolved, 'electron'))) return `${resolved} yasak`;
      return null;
    });
    expect(v).toEqual([]);
  });

  it('K40 F6b U-STR-9 electron/lib/assets.js ve assetProtocol.js yalnız node:* ve src/config.js içe aktarır (Electron, src/core, kardeş modül yok: ikinci sniff kopyası ADR-0016 §2)', () => {
    const files = ['assets.js', 'assetProtocol.js'].map((n) => join(studioRoot, 'electron/lib', n));
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return spec.startsWith('node:') ? null : `izinli olmayan paket: ${spec}`;
      return resolved === 'src/config.js' ? null : `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    for (const f of files) {
      const { bare } = strip(read(f));
      expect(bare, relStudio(f)).not.toMatch(/\b(window|document|localStorage|BrowserWindow|ipcMain|app\.)\b/);
    }
  });

  it('K40 F6b U-STR-9 electron/lib/assets.js imza tablosunu ve sınırları config\'ten okur (kopya sayı/imza yok); iki sniff ayrı dosyada', () => {
    const { code } = strip(read(join(studioRoot, 'electron/lib/assets.js')));
    expect(code).toMatch(/from\s+'\.\.\/\.\.\/src\/config\.js'/);
    expect(code).not.toMatch(/from\s+'\.\.\/\.\.\/src\/core/);
    expect(code).toMatch(/cfg\.maxBytes\[/);
    expect(code).toMatch(/cfg\.maxSessions/);
    expect(code).toMatch(/cfg\.chunkBytes/);
    expect(code).not.toMatch(/\b(64_?000_?000|256_?000_?000|2_?000_?000_?000|8_?388_?608)\b/);
  });
});
