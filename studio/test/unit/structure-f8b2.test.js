// structure-f8b2.test.js: F8b2 katman sınırları (K52, K58; U-STR-F8B2-1..4).
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { strip, violations, walk, read, relStudio, studioRoot } from './support/scan.js';

const abs = (p) => join(studioRoot, p);
const DOM = /\b(window|document|localStorage|sessionStorage|HTMLElement|HTMLCanvasElement|OffscreenCanvas|requestAnimationFrame|navigator)\b/;

describe('U-STR-F8B2 K52/K58 katman sınırları', () => {
  it('U-STR-F8B2-1 K52 ui/shell.js yok; main.js mountTechShell içermez; kaynakta .tech-shell / data-tech-shell yok', () => {
    expect(existsSync(abs('src/ui/shell.js'))).toBe(false);
    expect(strip(read(abs('src/main.js'))).bare).not.toMatch(/mountTechShell/);
    const bad = walk(abs('src')).filter((f) => /mountTechShell|tech-shell|data-tech-shell/.test(strip(read(f)).bare));
    expect(bad.map(relStudio)).toEqual([]);
  });

  it('U-STR-F8B2-2 K58 ui/setup-model.js: içe aktarma yok (three/DOM yok), DOM globali yok', () => {
    const f = abs('src/ui/setup-model.js');
    expect(violations([f], ({ spec }) => `içe aktarma: ${spec}`)).toEqual([]);
    expect(strip(read(f)).bare).not.toMatch(DOM);
  });

  it('U-STR-F8B2-3 K58 ui/setup/**: three/WebGPU ve platform/electron içe aktarmaz (yalnız deps)', () => {
    const files = walk(abs('src/ui/setup'));
    expect(files.length).toBeGreaterThanOrEqual(4);
    const v = violations(files, ({ spec, resolved }) => {
      if (spec === null) return 'değişken belirteç';
      if (resolved === null) return `paket yasak: ${spec}`;
      if (/^src\/ui\/(setup\/|dom\.js$)/.test(resolved) || resolved === 'src/core/calib/setup.js') return null;
      return `izinli olmayan modül: ${resolved}`;
    });
    expect(v).toEqual([]);
    for (const f of files) expect(strip(read(f)).bare, relStudio(f)).not.toMatch(/\bwindow\.studio\b|\bstudioShell\b/);
  });

  it('U-STR-F8B2-4 K58 `window.studio.test` ataması yalnız src/main.js\'te (ui/setup dahil)', () => {
    const files = walk(abs('src')).filter((f) => /\bstudio\.test\s*=[^=]/.test(strip(read(f)).bare));
    expect(files.map(relStudio)).toEqual(['src/main.js']);
  });
});
