// tokens.test.js: Grafit belirteçleri (ADR-0035, F14a T11). Hex taraması structure.test.js'te (yinelenmez).
import { describe, it, expect } from 'vitest';
import { join } from 'node:path';
import { walk, read, studioRoot, repoRoot } from '../support/scan.js';

const css = read(join(studioRoot, 'src/ui/styles/tokens.css'));
const json = JSON.parse(read(join(repoRoot, 'docs/design/kaynak/v3/tokens.json')));
const cssVar = (n) => css.match(new RegExp(`--${n}:\\s*(#[0-9a-fA-F]{6})\\b`))?.[1].toLowerCase();
const kebab = (k) => k.replace(/[A-Z0-9]/g, (c) => `-${c.toLowerCase()}`);
// JSON anahtarı -> CSS değişkeni (farklı adlandırılanlar açık)
const ALIAS = { output: 'out-black', fieldFill: 'field-fill', kbdLine: 'kbd-line', previewSurround: 'preview-surround', rowSelected: 'row-selected' };
const varName = (k) => ALIAS[k] ?? kebab(k);

const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('tokens: Grafit (ADR-0035)', () => {
  it('renk değerleri tokens.json ile birebir (F14a T11)', () => {
    const farklar = Object.entries(json.renk).filter(([k, v]) => cssVar(varName(k)) !== v.toLowerCase()).map(([k, v]) => `${k}: json ${v} css ${cssVar(varName(k))}`);
    expect(Object.keys(json.renk).length).toBeGreaterThan(20);
    expect(farklar).toEqual([]);
  });

  const metinler = ['text', 'text-2', 'muted', 'accent', 'signal-text', 'danger', 'warn'];
  const zeminler = ['bg', 'panel', 'field'];
  it.each(metinler.flatMap((m) => zeminler.map((z) => [m, z])))('kontrast >= 4,5:1 (WCAG AA): --%s / --%s', (m, z) => {
    expect(cssVar(m)).toBeTruthy();
    expect(ratio(cssVar(m), cssVar(z))).toBeGreaterThanOrEqual(4.5);
  });

  // F14c1 C2b: bağlı kutu metni ve Bağla etiketi sinyal zeminlerinde
  it.each([['signal-text', 'signal-bg'], ['signal-text', 'signal-field'], ['signal-text', 'signal-fill'], ['signal', 'field'], ['signal', 'signal-field']])(
    'kontrast >= 4,5:1 (bağlı gösterim): --%s / --%s', (m, z) => {
      expect(ratio(cssVar(m), cssVar(z))).toBeGreaterThanOrEqual(4.5);
    });

  // F20b1: yüzey kimlik renkleri (ADR-0046) zeminlerde metin kontrastı >= 4,5:1; sekiz renk birbirinden farklı
  it.each(Array.from({ length: 8 }, (_, i) => `surface-${i + 1}`).flatMap((m) => zeminler.map((z) => [m, z])))(
    'kontrast >= 4,5:1 (yüzey rengi): --%s / --%s', (m, z) => {
      expect(cssVar(m)).toBeTruthy();
      expect(ratio(cssVar(m), cssVar(z))).toBeGreaterThanOrEqual(4.5);
    });
  it('sekiz yüzey rengi tekrarsız', () => {
    const renkler = Array.from({ length: 8 }, (_, i) => cssVar(`surface-${i + 1}`));
    expect(new Set(renkler).size).toBe(8);
  });

  it('text-transform: uppercase hiçbir stil dosyasında yok', () => {
    const bad = walk(join(studioRoot, 'src/ui/styles'), /\.css$/).filter((f) => /text-transform\s*:\s*uppercase/i.test(read(f)));
    expect(bad).toEqual([]);
  });

  it('fonts.css Atkinson Next + Mono içe aktarır; unicode-range Türkçe harfleri kapsar', () => {
    const fonts = read(join(studioRoot, 'src/ui/styles/fonts.css'));
    expect(fonts).toMatch(/@import\s+'@fontsource-variable\/atkinson-hyperlegible-next\//);
    expect(fonts).toMatch(/@import\s+'@fontsource\/atkinson-hyperlegible-mono\//);
    const faces = read(join(studioRoot, 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/index.css')).split('@font-face').slice(1);
    const range = (name) => faces.find((f) => f.includes(`-${name}-wght-normal`))?.match(/unicode-range:\s*([^;]+);/)?.[1] ?? '';
    const kapsar = (r, cp) => r.split(',').some((p) => {
      const [a, b = a] = p.trim().slice(2).split('-').map((h) => parseInt(h, 16));
      return cp >= a && cp <= b;
    });
    for (const cp of [0x11e, 0x11f, 0x130, 0x15e, 0x15f]) expect(kapsar(range('latin-ext'), cp), cp.toString(16)).toBe(true);
    expect(kapsar(range('latin'), 0x131)).toBe(true);
  });
});
