// postfx.test.js: son işlem saf mantığı ve zincir kurulumu (F8 T11; U-POST-1..3, K14). Node'da WebGPU'suz: düğüm grafiği
// kurulur, çizilmez. Köşe pikseli 0 / hale sınırı piksel doğrulaması e2e'dedir (E101); burada yalnız sözleşme.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { float, vec2 } from 'three/tsl';
import { createPostfx, postfxActive, postfxKey } from '../../../src/core/render/postfx.js';
import { config } from '../../../src/config.js';

const P = () => structuredClone(config.postfx);

function make() {
  const program = { target: new THREE.RenderTarget(4, 4), width: 4, height: 4 };
  const body = { projParts: () => ({ maskUV: vec2(0.5, 0.5), inside: float(1) }), outsideDist: () => float(0) };
  return createPostfx({ config, program, body });
}

describe('U-POST-1 devreye girme koşulu (saf)', () => {
  it('U-POST-1 K14 postfxActive: config varsayılanı bloom açık → true; hepsi kapalı → false; her biri tek başına true', () => {
    expect(postfxActive(config.postfx)).toBe(true);
    const off = P();
    for (const k of ['bloom', 'anamorphic', 'afterImage', 'film']) off[k].enabled = false;
    expect(postfxActive(off)).toBe(false);
    for (const k of ['bloom', 'anamorphic', 'afterImage', 'film']) {
      const p = structuredClone(off);
      p[k].enabled = true;
      expect(postfxActive(p), k).toBe(true);
    }
  });

  it('U-POST-1 postfxKey: yalnız açma/kapama ve anamorfik örnek sayısı anahtarı değiştirir; şiddetler değiştirmez', () => {
    const a = P();
    const k0 = postfxKey(a);
    const b = P();
    b.bloom.strength = 2;
    b.film.intensity = 0.1;
    b.anamorphic.color = '#ffffff';
    b.afterImage.damp = 0.5;
    expect(postfxKey(b)).toBe(k0);
    const c = P();
    c.film.enabled = true;
    expect(postfxKey(c)).not.toBe(k0);
    const d = P();
    d.anamorphic.samples = 16;
    expect(postfxKey(d)).not.toBe(k0);
  });
});

describe('U-POST-2 config (legacy birebir, siyah zemin kuralları)', () => {
  it('U-POST-2 K14 değerler: bloom açık, diğerleri kapalı; blackFloor > 0; hale: 0 < haloFade < haloRadius < distanceField.outsideRange', () => {
    const p = config.postfx;
    expect(p.bloom).toEqual({ enabled: true, strength: 0.4, radius: 0.5, threshold: 0.35 });
    expect(p.anamorphic.enabled).toBe(false);
    expect(p.afterImage.enabled).toBe(false);
    expect(p.film.enabled).toBe(false);
    expect(p.blackFloor).toBeGreaterThan(0);
    expect(p.blackFloor).toBeLessThan(0.05); // ışığın görünür kısmını silmez
    expect(p.haloFade).toBeGreaterThan(0);
    expect(p.haloFade).toBeLessThan(p.haloRadius);
    expect(p.haloRadius).toBeLessThan(config.distanceField.outsideRange); // dış uzaklık dokusu hale yarıçapını kapsar
  });

  it('U-POST-2 config donmuş: çalışma anında yazılamaz', () => {
    expect(Object.isFrozen(config.postfx)).toBe(true);
    expect(() => { config.postfx.blackFloor = 0; }).toThrow(TypeError);
  });
});

describe('U-POST-3 createPostfx (GPU yok)', () => {
  it('U-POST-3 kurulum: canlı ayar config kopyasıdır (config değişmez), active bloom ile true, ilk zincir 1 kez kurulur', () => {
    const fx = make();
    expect(fx.params).toEqual(config.postfx);
    expect(fx.params).not.toBe(config.postfx);
    expect(fx.active).toBe(true);
    expect(fx.stats().builds).toBe(1);
    fx.params.bloom.strength = 9;
    expect(config.postfx.bloom.strength).toBe(0.4);
    fx.dispose();
  });

  it('U-POST-3 apply: şiddet değişimi zinciri yeniden kurmaz; açma/kapama kurar; hepsi kapalı → active false', () => {
    const fx = make();
    fx.params.bloom.strength = 1;
    fx.params.film.intensity = 0.2;
    fx.apply();
    expect(fx.stats().builds).toBe(1);
    fx.params.film.enabled = true;
    fx.apply();
    expect(fx.stats().builds).toBe(2);
    fx.params.afterImage.enabled = true;
    fx.params.anamorphic.enabled = true;
    fx.apply();
    expect(fx.stats().builds).toBe(3);
    for (const k of ['bloom', 'anamorphic', 'afterImage', 'film']) fx.params[k].enabled = false;
    fx.apply();
    expect(fx.active).toBe(false);
    fx.dispose();
  });

  it('U-POST-3 setSize aynı boyutta tekrar iş yapmaz; dispose tekrarlanabilir', () => {
    const fx = make();
    expect(() => { fx.setSize(8, 8); fx.setSize(8, 8); }).not.toThrow();
    fx.dispose();
    expect(() => fx.dispose()).not.toThrow();
  });
});
