// structure-f9b3.test.js: F9b-3 yapı kuralları (K137; ADR-0029): ui/edit katman sınırı, DOM/renk yasağı, config.ui.edit, pointermove, güvenlik dosyaları.
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { strip, violations, read, walk, studioRoot, repoRoot, relStudio } from './support/scan.js';
import { config } from '../../src/config.js';

const abs = (p) => join(studioRoot, p);
const E = (n) => abs(`src/ui/edit/${n}.js`);
const editFiles = walk(abs('src/ui/edit'));

describe('U-STR-F9B3 ui/edit sınırları (K137)', () => {
  it('K137 edit-geometry/edit-layer/edit-controller three ve core/render içe aktarmaz', () => {
    const v = violations(['edit-geometry', 'edit-layer', 'edit-controller'].map(E), ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (/^three(\/|$)/.test(spec)) return `three yasak: ${spec}`;
      if (resolved && /^src\/core\/render\//.test(resolved)) return `core/render yasak: ${resolved}`;
      return null;
    });
    expect(v).toEqual([]);
  });

  it('K137 edit-geometry ve edit-model DOM kullanmaz (document./window.)', () => {
    for (const n of ['edit-geometry', 'edit-model']) {
      expect(strip(read(E(n))).bare, n).not.toMatch(/\b(document|window)\s*\./);
    }
  });

  it('K137 edit-model yalnız ../../config.js içe aktarır', () => {
    const v = violations([E('edit-model')], ({ spec, resolved }) => (resolved === 'src/config.js' ? null : `yasak: ${spec}`));
    expect(v).toEqual([]);
  });

  it('K137 src/ui/edit/** renk sabiti içermez (hex/rgb/hsl)', () => {
    expect(editFiles.length).toBeGreaterThan(0);
    const bad = [];
    for (const f of editFiles) {
      const { code } = strip(read(f));
      if (/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\s*\(/.test(code)) bad.push(relStudio(f));
    }
    expect(bad).toEqual([]);
  });

  it('K137 operators/** ui/ içe aktarmaz', () => {
    const v = violations(walk(abs('src/operators')), ({ spec, resolved }) => (resolved && /^src\/ui\//.test(resolved) ? `ui yasak: ${spec}` : null));
    expect(v).toEqual([]);
  });

  it('K137 config.ui.edit anahtarları var ve tipleri doğru', () => {
    const e = config.ui.edit;
    for (const k of ['padPx', 'thicknessFallback', 'hitSlopPx', 'handlePx', 'handleHitPx', 'minDragPx']) {
      expect(typeof e[k], k).toBe('number');
      expect(e[k], k).toBeGreaterThan(0);
    }
    expect(typeof e.cameraDefault).toBe('boolean');
    expect(typeof e.coalescePrefix).toBe('string');
    expect(e.coalescePrefix.length).toBeGreaterThan(0);
    expect(e.grid.step).toBeGreaterThan(0);
    expect(Number.isInteger(e.grid.majorEvery)).toBe(true);
    expect(e.grid.majorEvery).toBeGreaterThan(0);
  });

  it('K137 pointermove işleyicisi düzen okumaz: onMove ve çağırdığı yerel işlevler getBoundingClientRect/offset*/client* içermez', () => {
    const src = strip(read(E('edit-controller'))).bare;
    const body = (name) => {
      const at = src.indexOf(`function ${name}(`);
      if (at < 0) return '';
      const open = src.indexOf('{', src.indexOf(')', at));
      let d = 0;
      for (let i = open; i < src.length; i++) {
        if (src[i] === '{') d++;
        else if (src[i] === '}' && --d === 0) return src.slice(open, i + 1);
      }
      return '';
    };
    expect(body('onMove').length).toBeGreaterThan(0);
    const seen = new Set();
    const collect = (name) => {
      if (seen.has(name)) return '';
      seen.add(name);
      const b = body(name);
      let all = b;
      for (const m of b.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) all += collect(m[1]);
      return all;
    };
    const text = collect('onMove');
    expect(text).not.toMatch(/getBoundingClientRect|offsetWidth|offsetHeight|clientWidth|clientHeight/);
  });
});

describe('U-STR-F9B3 güvenlik ve çıktı dosyaları değişmedi (K137)', () => {
  it('K137 safety.js, output.js ve electron/ main\'e göre değişmedi', () => {
    const out = execSync('git diff main -- studio/src/core/render/safety.js studio/src/core/render/output.js studio/electron', { cwd: repoRoot, encoding: 'utf8' });
    expect(out).toBe('');
  });
});
