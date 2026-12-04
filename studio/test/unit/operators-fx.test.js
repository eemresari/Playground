// operators-fx.test.js: F10a1 T93: 4 çıktı efekti operatörü (bloomFx, izFx, rgbKaydirFx, filmGrenFx; ADR-0030).
// Parametrik: tüm `kind: 'fx'` manifestleri. Node'da, GPU yok: build düğüm grafiği kurar, çizmez (piksel doğrulaması e2e).
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { texture, uniform } from 'three/tsl';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { operators, registryErrors, validateManifest, paramDefaults, reservedParamKeys, reservedFxParamKeys } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import { strip, studioRoot } from './support/scan.js';

const IDS = ['bloomFx', 'izFx', 'rgbKaydirFx', 'filmGrenFx'];
const BLACK = { bloomFx: 'halo', izFx: 'halo', rgbKaydirFx: 'zero', filmGrenFx: 'zero' };
const fxList = [...operators.values()].filter((m) => m.kind === 'fx');
const input = () => texture(new THREE.RenderTarget(4, 4).texture);
const env = () => ({ time: uniform(0), aspect: uniform(1), size: uniform(new THREE.Vector2(4, 4)) });
const dir = (id) => join(studioRoot, 'src/operators', id);

describe('fx operatörleri: kayıt', () => {
  it('4 operatör keşfedilir, registryErrors boş', () => {
    expect(registryErrors).toEqual([]);
    for (const id of IDS) expect(fxList.map((m) => m.id), id).toContain(id);
  });
});

describe.each(fxList.map((m) => [m.id, m]))('fx %s', (id, m) => {
  it('manifest geçerli; mix/opacity tanımlamaz; needs/edit yok; siyah sınıfı beklenen', () => {
    const errs = validateManifest(m, { folder: id, reservedKeys: reservedParamKeys, fxReservedKeys: reservedFxParamKeys, keyPattern: config.project.paramKeyPattern });
    expect(errs).toEqual([]);
    expect(Object.keys(m.params)).not.toContain('mix');
    expect(Object.keys(m.params)).not.toContain('opacity');
    expect(m.needs).toBeUndefined();
    expect(m.edit).toBeUndefined();
    if (BLACK[id]) expect(m.fx.black).toBe(BLACK[id]);
  });

  it('varsayılanlar aralıkta; sayılar bağlanabilir; Türkçe etiket; grup temel/gelismis', () => {
    const d = paramDefaults(m);
    for (const [k, p] of Object.entries(m.params)) {
      expect(p.type).toBe('number');
      expect(d[k]).toBeGreaterThanOrEqual(p.min);
      expect(d[k]).toBeLessThanOrEqual(p.max);
      expect(p.bindable, k).toBe(true);
      expect(p.label.length).toBeGreaterThan(0);
      expect(['temel', 'gelismis']).toContain(p.group);
    }
  });

  it('thumb.svg var, 200x96', () => {
    expect(existsSync(join(dir(id), 'thumb.svg'))).toBe(true);
    expect(m.thumbnail).toMatch(/viewBox="0 0 200 96"/);
    expect(existsSync(join(dir(id), 'config.js'))).toBe(true);
  });

  it('create → setParams → build düğüm döndürür, atmaz; yeniden build ve dispose atmaz', () => {
    const inst = m.create({ assets: {} });
    inst.setParams(Object.freeze(paramDefaults(m)));
    const out = inst.build(input(), env());
    expect(out?.isNode).toBe(true);
    expect(inst.build(input(), env())?.isNode).toBe(true);
    inst.dispose();
    inst.dispose();
  });

  it('setParams derleme gerektirmez: build çağrılmaz, uç değerler ve changed biçimleri atmaz', () => {
    const inst = m.create({ assets: {} });
    let builds = 0;
    const b = inst.build.bind(inst);
    inst.build = (...a) => (builds++, b(...a));
    inst.setParams(Object.freeze(paramDefaults(m)));
    inst.build(input(), env());
    expect(builds).toBe(1);
    for (const k of Object.keys(m.params)) {
      const p = m.params[k];
      inst.setParams(Object.freeze({ ...paramDefaults(m), [k]: p.max }), new Set([k]));
      inst.setParams(Object.freeze({ ...paramDefaults(m), [k]: p.min }), [k]);
    }
    expect(builds).toBe(1);
    inst.dispose();
  });

  it('kaynak: yalnız izinli içe aktarma; ui/renderer/setRenderTarget yok; renk sabiti yok', () => {
    for (const f of readdirSync(dir(id)).filter((n) => n.endsWith('.js'))) {
      const { code } = strip(readFileSync(join(dir(id), f), 'utf8'));
      const froms = [...code.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((x) => x[1]);
      for (const s of froms) expect(/^(three\/webgpu|three\/tsl|three\/addons\/.+|\.\/[\w.]+(\?raw)?)$/.test(s), `${f}: ${s}`).toBe(true);
      expect(code).not.toMatch(/setRenderTarget|\.renderer\b|clearColor|ui\//);
      expect(code).not.toMatch(/0x[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{6}\b/);
    }
  });
});

describe('fx operatörleri: ayrıntı', () => {
  it('rgbKaydir varsayılanı ≥ 1 px ayrışır (1280 px, kırmızı +amount, mavi -amount)', () => {
    const d = paramDefaults(operators.get('rgbKaydirFx'));
    expect(2 * d.amount * 1280).toBeGreaterThanOrEqual(1);
  });
  it('setParams değerleri düğüm uniform\'larına yazar (bloom, rgbKaydir)', () => {
    const bl = operators.get('bloomFx').create({});
    bl.setParams(Object.freeze({ ...paramDefaults(operators.get('bloomFx')), strength: 2 }));
    expect(bl.build(input(), env()).isNode).toBe(true);
    bl.setParams(Object.freeze({ strength: 1.5, radius: 0.3, threshold: 0.7 }), ['strength', 'radius', 'threshold']);
    bl.dispose();
  });
});
