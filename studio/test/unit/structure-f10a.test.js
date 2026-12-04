// structure-f10a.test.js: F10a yapı kuralları (K200, K193 statik kısım; ADR-0030): değişmeyen dosyalar, kind tüketicilerinde fx, fx operatör/fx.js sınırları.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { readdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { strip, violations, read, walk, studioRoot, repoRoot } from './support/scan.js';

const abs = (p) => join(studioRoot, p);

/** `kind: 'fx'` manifestli operatör klasörlerinin dosyaları. */
function fxOperatorFiles() {
  const root = abs('src/operators');
  const files = [];
  for (const d of readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const idx = join(root, d.name, 'index.js');
    if (!existsSync(idx)) continue;
    if (/\bkind\s*:\s*['"]fx['"]/.test(strip(read(idx)).code)) files.push(...walk(join(root, d.name)));
  }
  return files;
}

describe('U-STR-F10A yapı (K200, K193)', () => {
  it('K200 safety.js, output.js, postfx.js ve electron/ main\'e göre değişmedi', () => {
    const out = execSync('git diff main -- studio/src/core/render/safety.js studio/src/core/render/output.js studio/src/core/render/postfx.js studio/electron', {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    expect(out).toBe('');
  });

  it('K200 package.json bağımlılık bölümleri main ile aynı', () => {
    const pick = (j) => {
      const p = JSON.parse(j);
      return { dependencies: p.dependencies ?? {}, devDependencies: p.devDependencies ?? {}, optionalDependencies: p.optionalDependencies ?? {}, peerDependencies: p.peerDependencies ?? {} };
    };
    const main = execSync('git show main:studio/package.json', { cwd: repoRoot, encoding: 'utf8' });
    expect(pick(read(abs('package.json')))).toEqual(pick(main));
  });

  it.each([
    ['src/core/graph/spec.js', /['"]fx['"]/],
    ['src/operators/validate.js', /['"]fx['"]/],
    ['src/core/render/bridge.js', /\bkind\s*===\s*['"]fx['"]/],
    ['src/ui/outliner-model.js', /kind:\s*['"]fx['"]/],
  ])('K193 kind tüketicisi %s fx türünü ele alır', (file, re) => {
    expect(strip(read(abs(file))).code).toMatch(re);
  });

  it('K193 outliner-model LIBRARY_GROUPS fx grubu içerir', () => {
    const { code } = strip(read(abs('src/ui/outliner-model.js')));
    expect(code).toMatch(/LIBRARY_GROUPS[\s\S]*?id:\s*['"]fx['"][\s\S]*?kind:\s*['"]fx['"]/);
  });

  it('K193 fx operatörleri bulunur (en az bir)', () => {
    expect(fxOperatorFiles().length).toBeGreaterThan(0);
  });

  it('K193 fx operatörleri ui/ içe aktarmaz', () => {
    const v = violations(fxOperatorFiles(), ({ resolved }) => (resolved && /^src\/ui\//.test(resolved) ? `ui yasak: ${resolved}` : null));
    expect(v).toEqual([]);
  });

  it('K193 fx operatörleri renderer/setRenderTarget/clearColor kullanmaz, renk sabiti içermez', () => {
    for (const f of fxOperatorFiles()) {
      if (!/\.js$/.test(f)) continue;
      const { code, bare } = strip(read(f));
      expect(bare, f).not.toMatch(/\b(renderer|setRenderTarget|clearColor|setClearColor)\b/);
      expect(code, f).not.toMatch(/\b0x[0-9a-fA-F]{6,8}\b|#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\s*\(/);
    }
  });

  it('K193 core/render/fx.js yalnız three, three/tsl, three/webgpu, three/addons/tsl ve core/render içi modülleri içe aktarır', () => {
    const v = violations([abs('src/core/render/fx.js')], ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (/^three(\/|$)/.test(spec)) {
        return spec === 'three' || spec === 'three/tsl' || spec === 'three/webgpu' || /^three\/addons\/tsl(\/|$)/.test(spec) ? null : `izinsiz three yolu: ${spec}`;
      }
      if (resolved && /^src\/core\/render\//.test(resolved)) return null;
      return `izinsiz içe aktarma: ${resolved ?? spec}`;
    });
    expect(v).toEqual([]);
  });
});
