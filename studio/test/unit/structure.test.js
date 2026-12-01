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

  it('K3 U-BOUND-6 operators/<id>/ ve _template yalnız three, three/tsl, three/webgpu, kendi klasörü (ve types.js) içe aktarır', () => {
    const files = inDir('src/operators').filter((f) => /^src\/operators\/[^/]+\/.+/.test(relStudio(f)));
    expect(files.map(relStudio)).toEqual(expect.arrayContaining(['src/operators/shape/index.js', 'src/operators/_template/index.js']));
    const v = violations(files, ({ file, spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return ['three', 'three/tsl', 'three/webgpu'].includes(spec) ? null : 'izinli olmayan paket';
      const own = file.split('/').slice(0, 3).join('/');
      if (isUnder(resolved, own) || resolved === 'src/operators/types.js') return null;
      return `kendi klasörü dışına çıkıyor: ${resolved}`;
    });
    expect(v).toEqual([]);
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
