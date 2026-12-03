// operators-edit.test.js: operatör `edit` beyanı ve `bounds()` (ADR-0029; K128, K129; F9b3 T62). Node'da WebGPU yok:
// geometri/materyal kurulur, çizilmez. Başka operatörlerin (image/video/text/model) denetimi kendi test dosyalarında.
import { describe, it, expect } from 'vitest';
import { uniform } from 'three/tsl';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { reservedParamKeys, registryErrors, operators, operatorList } from '../../src/operators/registry.js';
import { config } from '../../src/config.js';
import shape from '../../src/operators/shape/index.js';
import line from '../../src/operators/line/index.js';
import audioViz from '../../src/operators/audioViz/index.js';
import { shapeConfig as SC } from '../../src/operators/shape/config.js';
import { lineConfig as LC } from '../../src/operators/line/config.js';

const vopts = (folder) => ({ folder, reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern });
const num = (extra = {}) => ({ type: 'number', min: 0, max: 10, default: 1, label: 'S', ...extra });
const mk = (edit, params = { x: num(), y: num(), r: num(), w: num(), h: num(), s: num(), c: { type: 'color', default: '#ffffff', label: 'C' } }) => ({
  id: 'demo',
  kind: 'object',
  name: 'Demo',
  description: 'd',
  params,
  create: () => ({}),
  ...(edit === undefined ? {} : { edit }),
});
const errs = (m) => validateManifest(m, { keyPattern: config.project.paramKeyPattern });
const frozen = (m, over = {}) => Object.freeze({ ...paramDefaults(m), ...over });
const isPosFinite = (v) => Number.isFinite(v) && v > 0;
const NO_AUDIO = { opacity: uniform(1), inputs: { audio: { status: 'off', frame: () => null, raw: () => null } } };

describe('validateManifest edit (K128)', () => {
  it('edit yok → geçerli (geri uyum)', () => {
    expect(errs(mk(undefined))).toEqual([]);
  });
  it('geçerli biçimler: {w,h}, {w}, {h}, {s}; rotation null', () => {
    expect(errs(mk({ pos: ['x', 'y'], rotation: 'r', size: { w: 'w', h: 'h' } }))).toEqual([]);
    expect(errs(mk({ pos: ['x', 'y'], rotation: 'r', size: { w: 'w' } }))).toEqual([]);
    expect(errs(mk({ pos: ['x', 'y'], rotation: null, size: { h: 'h' } }))).toEqual([]);
    expect(errs(mk({ pos: ['x', 'y'], rotation: null, size: { s: 's' } }))).toEqual([]);
  });
  it('edit nesne değil → hata', () => {
    expect(errs(mk('x')).length).toBeGreaterThan(0);
    expect(errs(mk([])).length).toBeGreaterThan(0);
    expect(errs(mk(null)).length).toBeGreaterThan(0);
  });
  it('pos: eksik, tek, üç anahtar, dizi değil → hata', () => {
    expect(errs(mk({ rotation: null, size: { s: 's' } })).join()).toMatch(/edit\.pos/);
    expect(errs(mk({ pos: ['x'], rotation: null, size: { s: 's' } })).join()).toMatch(/edit\.pos/);
    expect(errs(mk({ pos: ['x', 'y', 'w'], rotation: null, size: { s: 's' } })).join()).toMatch(/edit\.pos/);
    expect(errs(mk({ pos: 'x', rotation: null, size: { s: 's' } })).join()).toMatch(/edit\.pos/);
  });
  it('pos: iki anahtar aynı → hata', () => {
    expect(errs(mk({ pos: ['x', 'x'], rotation: null, size: { s: 's' } })).join()).toMatch(/farklı/);
  });
  it('pos: olmayan ya da number olmayan anahtar → hata', () => {
    expect(errs(mk({ pos: ['x', 'yok'], rotation: null, size: { s: 's' } })).join()).toMatch(/pos\[1\]/);
    expect(errs(mk({ pos: ['c', 'y'], rotation: null, size: { s: 's' } })).join()).toMatch(/pos\[0\]/);
  });
  it('rotation: olmayan/number olmayan anahtar → hata; null geçerli', () => {
    expect(errs(mk({ pos: ['x', 'y'], rotation: 'yok', size: { s: 's' } })).join()).toMatch(/edit\.rotation/);
    expect(errs(mk({ pos: ['x', 'y'], rotation: 'c', size: { s: 's' } })).join()).toMatch(/edit\.rotation/);
    expect(errs(mk({ pos: ['x', 'y'], rotation: null, size: { s: 's' } }))).toEqual([]);
  });
  it('size: boş, bilinmeyen anahtar, s + w karışımı, olmayan/number olmayan anahtar → hata', () => {
    const base = { pos: ['x', 'y'], rotation: null };
    expect(errs(mk({ ...base, size: {} })).length).toBeGreaterThan(0);
    expect(errs(mk({ ...base })).length).toBeGreaterThan(0);
    expect(errs(mk({ ...base, size: { q: 'w' } })).length).toBeGreaterThan(0);
    expect(errs(mk({ ...base, size: { s: 's', w: 'w' } })).join()).toMatch(/size\.s/);
    expect(errs(mk({ ...base, size: { w: 'yok' } })).join()).toMatch(/size\.w/);
    expect(errs(mk({ ...base, size: { h: 'c' } })).join()).toMatch(/size\.h/);
  });
});

describe('shape / line / audioViz edit beyanı (K128)', () => {
  it('manifestler geçerli, kayıt hatasız', () => {
    expect(validateManifest(shape, vopts('shape'))).toEqual([]);
    expect(validateManifest(line, vopts('line'))).toEqual([]);
    expect(validateManifest(audioViz, vopts('audioViz'))).toEqual([]);
    expect(registryErrors).toEqual([]);
  });
  it('beyan değerleri', () => {
    expect(shape.edit).toEqual({ pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width', h: 'height' } });
    expect(line.edit).toEqual({ pos: ['x', 'y'], rotation: 'rotation', size: { w: 'length' } });
    expect(audioViz.edit).toEqual({ pos: ['x', 'y'], rotation: 'rotation', size: { w: 'width' } });
  });
});

describe('bounds() (K129)', () => {
  it('shape: varsayılan {w: width, h: height}, setParams ile güncellenir', () => {
    const inst = shape.create({ opacity: uniform(1) });
    inst.setParams(frozen(shape));
    expect(inst.bounds()).toEqual({ w: SC.defaults.width, h: SC.defaults.height });
    inst.setParams(frozen(shape, { width: 1.5, height: 0.3 }), new Set(['width', 'height']));
    expect(inst.bounds()).toEqual({ w: 1.5, h: 0.3 });
    inst.dispose();
  });
  it('line: w = length, h = kalınlık (sonlu pozitif)', () => {
    const inst = line.create({ opacity: uniform(1) });
    inst.setParams(frozen(line));
    expect(inst.bounds()).toEqual({ w: LC.defaults.length, h: LC.defaults.thickness });
    inst.setParams(frozen(line, { length: 2.5, thickness: 0.1 }), ['length', 'thickness']);
    const b = inst.bounds();
    expect(b).toEqual({ w: 2.5, h: 0.1 });
    expect(isPosFinite(b.w) && isPosFinite(b.h)).toBe(true);
    inst.dispose();
  });
  it('audioViz: w = width; daire w×w; bar/dalga h sonlu pozitif ve genlikle artar', () => {
    const inst = audioViz.create(NO_AUDIO);
    inst.setParams(frozen(audioViz, { form: 'circle', width: 1.2 }));
    expect(inst.bounds()).toEqual({ w: 1.2, h: 1.2 });
    inst.setParams(frozen(audioViz, { form: 'bars', width: 1.2, height: 0.4, gain: 1, thickness: 0.02 }));
    const bars = inst.bounds();
    expect(bars.w).toBe(1.2);
    expect(isPosFinite(bars.h)).toBe(true);
    inst.setParams(frozen(audioViz, { form: 'wave', width: 1.2, height: 0.4, gain: 1, thickness: 0.02 }));
    const wave = inst.bounds();
    expect(isPosFinite(wave.h)).toBe(true);
    expect(wave.h).toBeGreaterThan(bars.h);
    inst.setParams(frozen(audioViz, { form: 'wave', height: 0, gain: 0 })); // genlik 0: yine pozitif
    expect(isPosFinite(inst.bounds().h)).toBe(true);
    inst.dispose();
  });
  it('varsayılan parametrelerle üçü de sonlu pozitif', () => {
    for (const [m, ctx] of [[shape, { opacity: uniform(1) }], [line, { opacity: uniform(1) }], [audioViz, NO_AUDIO]]) {
      const inst = m.create(ctx);
      inst.setParams(frozen(m));
      const b = inst.bounds();
      expect(isPosFinite(b.w) && isPosFinite(b.h)).toBe(true);
      inst.dispose();
    }
  });
  it('dispose sonrası bounds() fırlatmaz', () => {
    for (const [m, ctx] of [[shape, { opacity: uniform(1) }], [line, { opacity: uniform(1) }], [audioViz, NO_AUDIO]]) {
      const inst = m.create(ctx);
      inst.setParams(frozen(m));
      inst.dispose();
      expect(() => inst.bounds()).not.toThrow();
      expect(isPosFinite(inst.bounds().w)).toBe(true);
    }
  });
});

describe('registry edit kaydı (K128)', () => {
  const EDIT_IDS = ['shape', 'image', 'video', 'text', 'model', 'line', 'audioViz'];
  it('K128 nesne operatörlerinden tam olarak shape/image/video/text/model/line/audioViz edit taşır ve validateManifest geçer', () => {
    const withEdit = operatorList.filter((m) => m.kind === 'object' && m.edit).map((m) => m.id).sort();
    expect(withEdit).toEqual([...EDIT_IDS].sort());
    for (const id of EDIT_IDS) expect(errs(operators.get(id)), id).toEqual([]);
  });
  it('K128 gövde efektleri (kind body) edit taşımaz', () => {
    const bodies = operatorList.filter((m) => m.kind !== 'object');
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.filter((m) => m.edit).map((m) => m.id)).toEqual([]);
  });
});
