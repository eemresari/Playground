// safety.test.js: yüz koruma saf işlevleri (K18, U-SAFETY; ADR-0006). GPU gerektiren bileşim geçişi (createSafetyComposite)
// e2e'de (E39) sınanır; burada yalnız saf mantık, kaynak arayüzü ve "anahtar yok" değişmezleri.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { clampFaceDim, faceDimFor, faceFactorAt, isEllipse, noFace, createTestFaceSource } from '../../../src/core/render/safety.js';
import * as renderIndex from '../../../src/core/render/index.js';
import { config } from '../../../src/config.js';
import { strip } from '../support/scan.js';
import { parse } from '../../../src/core/project/file.js';
import { registry } from '../core/fixtures.js';

const face = config.safety.face;
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const E = { cx: 0.2, cy: -0.1, rx: 0.5, ry: 0.4 };

describe('U-SAFETY: clampFaceDim (K18)', () => {
  it('K18 dim, dimMin\'in altına inemez: dimMin ve 0 arası değerler dimMin\'e yükselir', () => {
    for (const dim of [0, 0.1, 0.5, 0.699999, -1, -1e9]) {
      expect(clampFaceDim(dim, 0.7), `dim=${dim}`).toBeCloseTo(0.7, 12);
    }
  });

  it('K18 aralıktaki değer olduğu gibi geçer; üst sınır 1', () => {
    expect(clampFaceDim(0.85, 0.7)).toBeCloseTo(0.85, 12);
    expect(clampFaceDim(0.7, 0.7)).toBeCloseTo(0.7, 12);
    expect(clampFaceDim(1, 0.7)).toBe(1);
    expect(clampFaceDim(5, 0.7)).toBe(1);
    expect(clampFaceDim(Infinity, 0.7)).toBe(1);
  });

  it('K18 güvenli taraf: dim/dimMin NaN ya da sayı değilse kısma tam (1), asla 0', () => {
    expect(clampFaceDim(NaN, 0.7)).toBe(1);
    expect(clampFaceDim(-Infinity, 0.7)).toBe(1); // sonlu olmayan girdi → en güvenli taraf (tam kısma)
    expect(clampFaceDim(undefined, 0.7)).toBe(1);
    expect(clampFaceDim(0.8, NaN)).toBe(1);
    expect(clampFaceDim(0.8, undefined)).toBe(1);
    expect(clampFaceDim(0.8, Infinity)).toBe(1);
  });

  it('K18 dimMin aralık dışıysa [0, 1]\'e kıstırılır (negatif dimMin → 0 tabanı)', () => {
    expect(clampFaceDim(0.3, -5)).toBeCloseTo(0.3, 12); // dimMin -5 → 0: dim kendi değerinde
    expect(clampFaceDim(0.3, 9)).toBe(1); // dimMin 9 → 1
  });

  it('K18 tarama: dim değerleri 0..1 ızgarasında hiçbir zaman dimMin\'in altında dönmez', () => {
    for (let dimMin = 0; dimMin <= 1.0001; dimMin += 0.05) {
      for (let dim = -0.5; dim <= 1.5; dim += 0.01) {
        expect(clampFaceDim(dim, dimMin)).toBeGreaterThanOrEqual(Math.min(1, dimMin) - 1e-12);
      }
    }
  });
});

describe('U-SAFETY: isEllipse ve faceDimFor', () => {
  it('K18 isEllipse: geçerli elips true; eksik/sonsuz/NaN/sıfır-negatif yarıçap/null/dizi false', () => {
    expect(isEllipse(E)).toBe(true);
    expect(isEllipse({ cx: 0, cy: 0, rx: 1e-9, ry: 1e-9 })).toBe(true);
    for (const bad of [null, undefined, 0, 'x', [], {}, { cx: 0, cy: 0, rx: 1 }, { ...E, rx: 0 }, { ...E, ry: -1 }, { ...E, cx: NaN }, { ...E, cy: Infinity }, { ...E, rx: NaN }, { ...E, ry: '1' }]) {
      expect(isEllipse(bad), JSON.stringify(bad)).toBe(false);
    }
  });

  it('K18 faceDimFor: yüz yok → 0; yüz var → config dim; dim dimMin altına inemez', () => {
    expect(faceDimFor(null, face)).toBe(0);
    expect(faceDimFor({ cx: 0, cy: 0, rx: 0, ry: 1 }, face)).toBe(0);
    expect(faceDimFor(E, face)).toBeCloseTo(face.dim, 12);
    expect(faceDimFor(E, { dim: 0.1, dimMin: 0.7, soft: 0.35 })).toBeCloseTo(0.7, 12); // config bozulsa da alt sınır
    expect(faceDimFor(E, { dim: 0, dimMin: 0.7, soft: 0.35 })).toBeCloseTo(0.7, 12);
    expect(faceDimFor(E, { dim: NaN, dimMin: 0.7, soft: 0.35 })).toBe(1);
  });

  it('K18 config değerleri: dim ≥ dimMin ≥ 0.7 (legacy değerleri), soft > 0', () => {
    expect(face.dim).toBeGreaterThanOrEqual(face.dimMin);
    expect(face.dimMin).toBeGreaterThanOrEqual(0.7);
    expect(face.soft).toBeGreaterThan(0);
  });
});

describe('U-SAFETY: faceFactorAt (shader çarpanının CPU karşılığı)', () => {
  const dim = 0.85;
  const soft = 0.35;

  it('K18 elips merkezinde ışık 1 - dim ile çarpılır; K22 oranı ≤ 0,20 sınırının altında kalır (1 - 0,85 = 0,15)', () => {
    const k = faceFactorAt(E.cx, E.cy, E, dim, soft);
    expect(k).toBeCloseTo(1 - dim, 12);
    expect(k).toBeLessThanOrEqual(0.2);
  });

  it('K18 elips içinde (d ≤ 1) tam kısma; (1 + soft)·yarıçap ve ötesinde hiç kısma (1); aradaki geçiş tekdüze', () => {
    expect(faceFactorAt(E.cx + E.rx * 0.99, E.cy, E, dim, soft)).toBeCloseTo(1 - dim, 12);
    expect(faceFactorAt(E.cx, E.cy + E.ry, E, dim, soft)).toBeCloseTo(1 - dim, 12);
    expect(faceFactorAt(E.cx + E.rx * (1 + soft), E.cy, E, dim, soft)).toBeCloseTo(1, 12);
    expect(faceFactorAt(E.cx + E.rx * 3, E.cy, E, dim, soft)).toBe(1);
    let prev = faceFactorAt(E.cx + E.rx, E.cy, E, dim, soft);
    for (let t = 1; t <= 20; t++) {
      const k = faceFactorAt(E.cx + E.rx * (1 + (soft * t) / 20), E.cy, E, dim, soft);
      expect(k).toBeGreaterThanOrEqual(prev - 1e-12);
      prev = k;
    }
  });

  it('K18 elips eksenlere göre ölçeklenir (rx ≠ ry): aynı normalleşmiş uzaklık aynı çarpan', () => {
    const a = faceFactorAt(E.cx + E.rx * 1.2, E.cy, E, dim, soft);
    const b = faceFactorAt(E.cx, E.cy + E.ry * 1.2, E, dim, soft);
    expect(a).toBeCloseTo(b, 12);
  });

  it('K18 yüz yok / geçersiz elips / dim 0 → çarpan 1 (ışık olduğu gibi)', () => {
    expect(faceFactorAt(0, 0, null, dim, soft)).toBe(1);
    expect(faceFactorAt(0, 0, { cx: 0, cy: 0, rx: 0, ry: 1 }, dim, soft)).toBe(1);
    expect(faceFactorAt(0, 0, E, 0, soft)).toBe(1);
  });

  it('K18 faceDimFor ile bileşim: elips merkezinde çarpan hiçbir koşulda 1 - dimMin\'den büyük olamaz', () => {
    for (const cfgDim of [0, 0.2, 0.5, 0.85, 1]) {
      const d = faceDimFor(E, { dim: cfgDim, dimMin: face.dimMin, soft });
      expect(faceFactorAt(E.cx, E.cy, E, d, soft)).toBeLessThanOrEqual(1 - face.dimMin + 1e-12);
    }
  });
});

describe('U-SAFETY: yüz kaynakları', () => {
  it('K18 noFace: dondurulmuş, current() null', () => {
    expect(Object.isFrozen(noFace)).toBe(true);
    expect(noFace.current()).toBeNull();
    expect(faceDimFor(noFace.current(), face)).toBe(0);
  });

  it('K18 test kaynağı yalnız sentetik elips girdisi üretir: set/null; geçersiz elips TypeError; dönen elips donmuş', () => {
    const src = createTestFaceSource();
    expect(src.kind).toBe('test');
    expect(src.current()).toBeNull();
    src.set(E);
    expect(src.current()).toEqual(E);
    expect(Object.isFrozen(src.current())).toBe(true);
    src.set(null);
    expect(src.current()).toBeNull();
    src.set(E);
    src.set(undefined);
    expect(src.current()).toBeNull();
    expect(() => src.set({ cx: 0, cy: 0, rx: 0, ry: 1 })).toThrow(TypeError);
    expect(() => src.set('yüz')).toThrow(TypeError);
    // test kaynağı kısmayı kapatmanın yolu değil: hiçbir "dim", "enabled", "disable" alanı yok
    expect(Object.keys(src).sort()).toEqual(['current', 'kind', 'set']);
  });

  it('K18 kaynağa verilen elips değişse de saklanan kopya etkilenmez (girdi kopyalanır)', () => {
    const src = createTestFaceSource();
    const e = { ...E };
    src.set(e);
    e.rx = 99;
    expect(src.current().rx).toBe(E.rx);
  });
});

describe('U-SAFETY: açma/kapama anahtarı YOK (K18, ADR-0006)', () => {
  it('K18 config.safety yalnız face + blackout + vision (ADR-0022, F9 T35); face yalnız dim, dimMin, soft: anahtar/enabled/off alanı yok', () => {
    expect(Object.keys(config.safety)).toEqual(['face', 'blackout', 'vision']);
    expect(Object.keys(config.safety.blackout)).toEqual(['shortcutKey']);
    expect(Object.keys(config.safety.face).sort()).toEqual(['dim', 'dimMin', 'soft']);
    expect(JSON.stringify(config.safety)).not.toMatch(/"(enabled|disable|disabled|bypass|off|skipSafety|faceProtection)"\s*:/i);
  });

  it('K18 render/index.js genel yüzeyi yüz korumayı kapatan bir işlev dışa aktarmaz', () => {
    const names = Object.keys(renderIndex);
    expect(names).toEqual(expect.arrayContaining(['clampFaceDim', 'createBridge', 'createRenderer', 'faceDimFor', 'faceFactorAt', 'isEllipse']));
    for (const n of names) expect(n).not.toMatch(/disable|bypass|enable|toggle|off/i);
  });

  it('K18 render kaynakları: çıktıyı kısma geçişsiz çizen bir yol yok (her canvas çizimi safety.render üzerinden)', () => {
    const src = strip(readFileSync(join(root, 'src/core/render/index.js'), 'utf8')).code;
    const renders = [...src.matchAll(/renderer\.render\(([^)]*)\)/g)].map((m) => m[1].trim());
    expect(renders).toEqual(['program.scene, program.camera']); // tek doğrudan render: render hedefine (setRenderTarget(program.target))
    const before = src.slice(0, src.indexOf('renderer.render(program.scene, program.camera)'));
    expect(before.slice(before.lastIndexOf('setRenderTarget'))).toMatch(/setRenderTarget\(program\.target\)/);
    // projektör + önizleme Çıktı + önizleme yedeği (F8b1: görünüm kamera yoksa Çıktı ile aynı)
    expect((src.match(/safety\.render\(/g) ?? []).length).toBe(3);
    // F8b1 önizleme bileşimi (preview.js): çıktı katmanı yalnız safety.render ile, ara hedefe çizilir;
    // tek doğrudan render kendi bileşim sahnesidir ve yalnız önizleme canvas'ına gider (projektör yolu değişmez).
    const pv = strip(readFileSync(join(root, 'src/core/render/preview.js'), 'utf8')).code;
    expect([...pv.matchAll(/renderer\.render\(([^)]*)\)/g)].map((m) => m[1].trim())).toEqual(['g.scene, g.camera']);
    expect(pv).toMatch(/setRenderTarget\(g\.rt\);\s*safety\.render\(/);
    expect(pv).not.toMatch(/setCanvasTarget|setClearColor|faceDim/);
  });

  it('K18 operatör kaynakları clearColor, canvas hedefi, render hedefi, döngü ve safety API\'sine dokunmaz', () => {
    const files = walkJs(join(root, 'src/operators')).filter((f) => !/\/(registry|validate|types)\.js$/.test(f));
    for (const f of files) {
      const { bare } = strip(readFileSync(f, 'utf8'));
      expect(bare, f).not.toMatch(/\b(setClearColor|setClearAlpha|setCanvasTarget|setRenderTarget|setAnimationLoop|clearColor)\b/);
      expect(bare, f).not.toMatch(/\bfaceDim|safety\b/i);
    }
  });

  it('K18 proje şeması safety/face gibi kök anahtarları reddeder (dosya, kullanıcı verisi yüz korumayı değiştiremez)', () => {
    const base = {
      format: config.project.format,
      version: 1,
      meta: { name: 'T', created: '2026-12-01T22:00:00.000Z' },
      nodes: [],
      connections: [],
    };
    for (const key of ['safety', 'face', 'faceDim', 'dimMin']) {
      const r = parse(JSON.stringify({ ...base, [key]: { dim: 0 } }), { registry, config });
      expect(r.ok, key).toBe(false);
      expect(r.error.message, key).toMatch(/\S/);
    }
    // olumlu karşılaştırma: aynı dosya fazla anahtarsız geçerli
    expect(parse(JSON.stringify(base), { registry, config }).ok).toBe(true);
  });
});

function walkJs(dir) {
  return readdirSync(dir).flatMap((n) => {
    const f = join(dir, n);
    return statSync(f).isDirectory() ? walkJs(f) : /\.js$/.test(f) ? [f] : [];
  });
}
