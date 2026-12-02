// structure-f9b1.test.js: F9b-1 yapı kuralları (K94 dragover'da düzen okuması yok; K95 katman sınırları, renk sabiti, electron'a dokunmama).
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { execSync } from 'node:child_process';
import { strip, violations, walk, read, relStudio, studioRoot, repoRoot } from './support/scan.js';
import { config } from '../../src/config.js';

const abs = (p) => join(studioRoot, p);
const dndFiles = ['src/ui/dnd.js', 'src/ui/dnd-model.js'].map(abs);
const LAYOUT = /getBoundingClientRect|getClientRects|\boffset(Width|Height|Top|Left)\b|\bclient(Width|Height|Top|Left)\b|getComputedStyle|\bscroll(Top|Left|Width|Height)\b|\binnerWidth\b|\binnerHeight\b/;
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?|oklch|oklab|hwb)\s*\(/;

describe('U-STR-F9B1 K94 dragover düzen okumaz', () => {
  it('U-STR-F9B1-1 K94 dnd.js: düzen okuyan API dosyada geçmez (dragover dahil)', () => {
    expect(strip(read(abs('src/ui/dnd.js'))).bare).not.toMatch(LAYOUT);
    expect(read(abs('src/ui/dnd.js'))).toMatch(/addEventListener\('dragover'/);
  });
});

describe('U-STR-F9B1 K95 katman sınırları', () => {
  it('U-STR-F9B1-2 K95 dnd*.js three, core/render ya da paket içe aktarmaz', () => {
    const v = violations(dndFiles, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return `paket yasak: ${spec}`;
      return /^src\/core\/render\//.test(resolved) ? `core/render yasak: ${resolved}` : null;
    });
    expect(v).toEqual([]);
  });

  it('U-STR-F9B1-3 K95 src/operators/** dnd/drop dizgesi içermez', () => {
    const bad = walk(abs('src/operators')).filter((f) => /\b(dnd|dragover|dragstart|ondrop|drop)\b/i.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });

  it('U-STR-F9B1-4 K95 dnd*.js ve preview.css/assets.css renk sabiti içermez (yalnız token)', () => {
    for (const f of [...dndFiles, abs('src/ui/styles/preview.css'), abs('src/ui/styles/assets.css')]) {
      expect(strip(read(f)).bare.replace(/\/\*[\s\S]*?\*\//g, ''), relStudio(f)).not.toMatch(COLOR);
    }
  });

  it('U-STR-F9B1-5 K95 F9b-1 electron/ ya da preload dosyasına dokunmaz', () => {
    let out = '';
    try {
      out = execSync('git diff main...HEAD --name-only; git diff HEAD --name-only; git ls-files --others --exclude-standard', { cwd: repoRoot, encoding: 'utf8' });
    } catch { out = ''; }
    expect(out.split('\n').filter((l) => /(^|\/)electron\/|preload/i.test(l))).toEqual([]);
  });
});

describe('U-STR-F9B1 config', () => {
  it('U-STR-F9B1-6 config.ui.dnd anahtarları ve vision.layers son öğesi sahne', () => {
    const d = config.ui.dnd;
    expect(typeof d.operatorMime).toBe('string');
    expect(d.springLoadMs).toBeGreaterThan(0);
    expect(typeof d.overClass).toBe('string');
    expect(d.maxIdLength).toBeGreaterThan(0);
    expect(config.ui.vision.layers.at(-1).id).toBe('sahne');
  });
});
