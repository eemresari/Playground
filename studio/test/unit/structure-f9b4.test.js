// structure-f9b4.test.js: F9b-4a yapı kuralları (K165, K175; ADR-0027): bodyImage saflığı, katman sınırı, renk sabiti, config, değişmeyen dosyalar.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { strip, violations, read, walk, studioRoot, repoRoot } from './support/scan.js';
import { config } from '../../src/config.js';

const abs = (p) => join(studioRoot, p);

describe('U-STR-F9B4 yapı (K175)', () => {
  it('K175 bodyImage.js three/DOM/core/render içe aktarmaz (rasterizeImage tuval yedeği DOM kullanır: rapora not)', () => {
    const f = abs('src/core/render/bodyImage.js');
    const v = violations([f], ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (/^three(\/|$)/.test(spec)) return `three yasak: ${spec}`;
      if (resolved && /^src\/core\/render\//.test(resolved)) return `core/render yasak: ${resolved}`;
      return null;
    });
    expect(v).toEqual([]);
  });

  it('K175 operators/** ui/ içe aktarmaz', () => {
    const v = violations(walk(abs('src/operators')), ({ resolved }) => (resolved && /^src\/ui\//.test(resolved) ? `ui yasak: ${resolved}` : null));
    expect(v).toEqual([]);
  });

  it('K175 yeni render dosyaları (bodyImage/bodySources) renk sabiti içermez', () => {
    for (const n of ['bodyImage', 'bodySources']) {
      const { code } = strip(read(abs(`src/core/render/${n}.js`)));
      expect(code, n).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\s*\(/);
    }
  });

  it('K175 config.bodySource anahtarları ve tipleri', () => {
    const b = config.bodySource;
    expect(Object.keys(b).sort()).toEqual(['alphaMinFraction', 'alphaOpaque', 'luma', 'maxSide']);
    expect(b.maxSide).toBeGreaterThan(0);
    expect(b.alphaMinFraction).toBeGreaterThan(0);
    expect(b.alphaMinFraction).toBeLessThan(1);
    expect(b.alphaOpaque).toBeGreaterThan(0);
    expect(b.alphaOpaque).toBeLessThanOrEqual(255);
    expect(b.luma).toHaveLength(3);
    expect(b.luma.reduce((s, x) => s + x, 0)).toBeCloseTo(1, 6);
  });

  it('K165/K175 safety.js, output.js, postfx.js, electron/ ve package.json main\'e göre değişmedi', () => {
    const out = execSync(
      'git diff main -- studio/src/core/render/safety.js studio/src/core/render/output.js studio/src/core/render/postfx.js studio/electron',
      { cwd: repoRoot, encoding: 'utf8' },
    );
    expect(out).toBe('');
    // package.json: yalnız bağımlılık bölümleri (sürüm numarası artışı serbest; 2026-12-05 sürüm etiketi)
    const deps = (j) => JSON.stringify(['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'].map((k) => j[k] ?? null));
    const head = JSON.parse(execSync('git show main:studio/package.json', { cwd: repoRoot, encoding: 'utf8' }));
    const now = JSON.parse(readFileSync(join(repoRoot, 'studio/package.json'), 'utf8'));
    expect(deps(now)).toBe(deps(head));
  });
});
