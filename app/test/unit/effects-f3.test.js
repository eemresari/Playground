// U-HTML (K13) ve U-ST-LIC (K15): HTML Kaynak yardımcıları ve Shadertoy çevirisinin lisans izi.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { percentile, summarize } from '../../src/effects/htmlSource/stats.js';
import { resolutions, measure, source, stats as statsCfg } from '../../src/effects/htmlSource/config.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

describe('htmlSource stats (U-HTML, K13)', () => {
  const v = Array.from({ length: 100 }, (_, i) => i + 1); // 1..100

  it('K13 U-HTML-1 percentile p50/p95 bilinen dizide doğru (doğrusal enterpolasyon)', () => {
    expect(percentile(v, 50)).toBeCloseTo(50.5, 9);
    expect(percentile(v, 95)).toBeCloseTo(95.05, 9);
    expect(percentile(v, 0)).toBe(1);
    expect(percentile(v, 100)).toBe(100);
    expect(percentile([5, 1, 3], 50)).toBe(3); // sırasız girdi
    expect(percentile([1, 2, 3, 4], 50)).toBeCloseTo(2.5, 9);
  });

  it('K13 U-HTML-1b percentile: tek eleman, boş dizi, sınır dışı p sıkıştırılır', () => {
    expect(percentile([7], 95)).toBe(7);
    expect(percentile([], 50)).toBeNaN();
    expect(percentile(v, -10)).toBe(1);
    expect(percentile(v, 500)).toBe(100);
  });

  it('K13 U-HTML-1c percentile girdiyi değiştirmez; ondalık sıralama sayısal (Float64)', () => {
    const a = [10, 9, 100, 1];
    percentile(a, 50);
    expect(a).toEqual([10, 9, 100, 1]);
    expect(percentile([10, 9, 100, 1], 100)).toBe(100); // sözlük sıralaması olsaydı 9 çıkardı
  });

  it('K13 U-HTML-2 summarize: n, p50, p95, mean, max; boş dizi NaN', () => {
    const s = summarize(v);
    expect(s.n).toBe(100);
    expect(s.p50).toBeCloseTo(50.5, 9);
    expect(s.p95).toBeCloseTo(95.05, 9);
    expect(s.mean).toBeCloseTo(50.5, 9);
    expect(s.max).toBe(100);
    const e = summarize([]);
    expect(e.n).toBe(0);
    expect(e.p50).toBeNaN();
    expect(e.max).toBeNaN();
  });
});

describe('htmlSource config (U-HTML, K13)', () => {
  it('K13 U-HTML-3 çözünürlük listesi 960x540 ve 1920x1080 içerir, değerleri pozitif', () => {
    const dims = resolutions.map((r) => `${r.w}x${r.h}`);
    expect(dims).toEqual(expect.arrayContaining(['960x540', '1920x1080']));
    for (const r of resolutions) {
      expect(r.w).toBeGreaterThan(0);
      expect(r.h).toBeGreaterThan(0);
      expect(r.value).toBeTruthy();
    }
    expect(new Set(resolutions.map((r) => r.value)).size).toBe(resolutions.length);
  });

  it('K13 U-HTML-4 ölçüm kare sayısı 300 (plan), ısınma ve diğer sayılar pozitif', () => {
    expect(measure.frames).toBe(300);
    for (const k of ['frames', 'warmupFrames', 'gpuEveryFrames', 'timeoutPerFrameMs', 'timeoutBaseMs', 'readyTimeoutMs']) {
      expect(measure[k], k).toBeGreaterThan(0);
    }
    expect(statsCfg.copyWindow).toBeGreaterThan(0);
  });

  it('K10 U-HTML-5 kaynak URL yerel: http/https ya da // ile başlamaz, dosya public/ altında var', () => {
    expect(source.url).not.toMatch(/^(https?:)?\/\//i);
    expect(source.url).not.toMatch(/^[a-z][a-z0-9+.-]*:/i);
    const rel = source.url.replace(/^\.\//, '');
    expect(existsSync(resolve(root, 'public', rel)), `public/${rel} yok`).toBe(true);
  });

  it('K10 U-HTML-5b kaynak sayfalarında dış bağlantı (http/https src/href) yok', () => {
    const dir = resolve(root, 'public/html-sources');
    const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(resolve(d, e.name)) : [resolve(d, e.name)]));
    const files = walk(dir).filter((f) => /\.(html|js|css)$/.test(f));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(/(?:src|href)\s*=\s*["'](?:https?:)?\/\//i.test(src), f).toBe(false);
      expect(/@import\s+url\(\s*["']?(?:https?:)?\/\//i.test(src), f).toBe(false);
    }
  });
});

describe('Shadertoy lisans izi (U-ST-LIC, K15)', () => {
  const URL_RE = /(shadertoy\.com\/view\/[A-Za-z0-9]+|gist\.github\.com\/[\w-]+\/[0-9a-f]+)/;
  const effectsDir = resolve(root, 'src/effects');
  const withOriginal = readdirSync(effectsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(resolve(effectsDir, e.name, 'original.glsl')))
    .map((e) => e.name);
  const third = readFileSync(resolve(root, 'THIRD_PARTY.md'), 'utf8');

  it('K15 U-ST-LIC-0 en az bir efektte original.glsl var (gridGlow)', () => {
    expect(withOriginal).toContain('gridGlow');
  });

  for (const id of ['gridGlow']) {
    it(`K15 U-ST-LIC-1 ${id}/original.glsl ilk satırlarında lisans (MIT/CC0/izin) ve kaynak URL'si`, () => {
      const head = readFileSync(resolve(effectsDir, id, 'original.glsl'), 'utf8').split('\n').slice(0, 5).join('\n');
      expect(head, 'lisans ifadesi').toMatch(/\b(MIT|CC0|izin|permission)\b/i);
      const url = URL_RE.exec(head);
      expect(url, 'kaynak URL (shadertoy.com/view/ ya da gist.github.com)').not.toBeNull();
    });

    it(`K15 U-ST-LIC-2 ${id}: aynı kaynak URL'si THIRD_PARTY.md'de, lisans adıyla aynı satırda`, () => {
      const head = readFileSync(resolve(effectsDir, id, 'original.glsl'), 'utf8').split('\n').slice(0, 5).join('\n');
      const url = URL_RE.exec(head)[1];
      const lines = third.split('\n').filter((l) => l.includes(url));
      expect(lines.length, `THIRD_PARTY.md'de ${url} yok`).toBeGreaterThan(0);
      expect(lines.some((l) => /CC0|MIT/.test(l)), 'lisans adı aynı satırda').toBe(true);
    });
  }

  it('K15 U-ST-LIC-3 T0 seçimi: Grid glow tracer, Mårten Rånge, CC0, gist 653cc6c3', () => {
    const head = readFileSync(resolve(effectsDir, 'gridGlow/original.glsl'), 'utf8').split('\n').slice(0, 5).join('\n');
    expect(head).toContain('gist.github.com/mrange/653cc6c3');
    expect(head).toContain('CC0');
    expect(head).toMatch(/Grid glow tracer/);
    expect(head).toMatch(/R[aå]nge/i);
  });
});
