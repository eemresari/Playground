// operators.test.js: manifest denetimi, keşif ve shape belirtimi (K17, U-OP). Node'da WebGPU olmadan çalışır.
import { describe, it, expect } from 'vitest';
import * as THREE from 'three/webgpu';
import { validateManifest, assertManifest, paramDefaults } from '../../src/operators/validate.js';
import { collectOperators, operators, operatorList, registryErrors, reservedParamKeys } from '../../src/operators/registry.js';
import shape from '../../src/operators/shape/index.js';
import template from '../../src/operators/_template/index.js';
import { config } from '../../src/config.js';

const good = () => ({
  id: 'ornek',
  kind: 'object',
  name: 'Örnek',
  description: 'Deneme.',
  params: { v: { type: 'number', min: 0, max: 1, default: 0.5, label: 'V' } },
  create() {},
});
const opts = { folder: 'ornek', reservedKeys: ['opacity'] };

describe('validateManifest', () => {
  it('geçerli manifest hatasız', () => expect(validateManifest(good(), opts)).toEqual([]));

  it('id klasörle aynı olmalı', () => {
    expect(validateManifest(good(), { ...opts, folder: 'baska' }).join()).toMatch(/klasör/);
  });
  it('geçersiz kind', () => {
    const m = { ...good(), kind: 'x' };
    expect(validateManifest(m, opts).join()).toMatch(/kind/);
  });
  it('min < max', () => {
    const m = good();
    m.params.v = { ...m.params.v, min: 1, max: 1 };
    expect(validateManifest(m, opts).join()).toMatch(/min < max/);
  });
  it('varsayılan aralıkta olmalı', () => {
    const m = good();
    m.params.v.default = 2;
    expect(validateManifest(m, opts).join()).toMatch(/aralığında değil/);
  });
  it('opacity gibi platform anahtarı tanımlanamaz', () => {
    const m = good();
    m.params.opacity = { type: 'number', min: 0, max: 1, default: 1, label: 'O' };
    expect(validateManifest(m, opts).join()).toMatch(/platform parametresi/);
  });
  it('anahtar deseni (iç içe yol değil, düz; büyük harfle başlayamaz)', () => {
    const m = good();
    m.params['Bad'] = m.params.v;
    expect(validateManifest(m, opts).join()).toMatch(/desenine uymuyor/);
    const ok = good();
    ok.params['cont.erosion'] = ok.params.v;
    expect(validateManifest(ok, opts)).toEqual([]);
  });
  it('enum varsayılanı seçeneklerde olmalı, color #rrggbb, text maxLength', () => {
    const m = good();
    m.params.e = { type: 'enum', options: [{ value: 'a', label: 'A' }], default: 'b', label: 'E' };
    m.params.c = { type: 'color', default: 'kırmızı', label: 'C' };
    m.params.t = { type: 'text', default: 'abcdef', maxLength: 3, label: 'T' };
    const e = validateManifest(m, opts).join();
    expect(e).toMatch(/params\.e: default seçeneklerden/);
    expect(e).toMatch(/params\.c: default #rrggbb/);
    expect(e).toMatch(/params\.t: default maxLength/);
  });
  it('signal için outputs gerekli; object için yasak', () => {
    expect(validateManifest({ ...good(), kind: 'signal' }, opts).join()).toMatch(/outputs gerekli/);
    expect(validateManifest({ ...good(), kind: 'signal', outputs: { v: { label: 'V', min: 0, max: 1 } } }, opts)).toEqual([]);
    expect(validateManifest({ ...good(), outputs: {} }, opts).join()).toMatch(/yalnız signal/);
  });
  it('create fonksiyonu ve needs', () => {
    expect(validateManifest({ ...good(), create: null }, opts).join()).toMatch(/create/);
    expect(validateManifest({ ...good(), needs: ['x'] }, opts).join()).toMatch(/needs/);
  });
  it('assertManifest geçersizde fırlatır', () => {
    expect(() => assertManifest({ ...good(), kind: 'x' }, opts)).toThrow(/Geçersiz operatör/);
  });
});

describe('registry', () => {
  it('_ önekli klasörler alınmaz, geçersiz atlanır ve rapor edilir', () => {
    const warns = [];
    const r = collectOperators(
      {
        './ornek/index.js': { default: good() },
        './_gizli/index.js': { default: { ...good(), id: '_gizli' } },
        './bozuk/index.js': { default: { ...good(), id: 'bozuk', kind: 'x' } },
        './bos/index.js': {},
      },
      { warn: (m) => warns.push(m) },
    );
    expect([...r.operators.keys()]).toEqual(['ornek']);
    expect(r.errors.map((e) => e.path).sort()).toEqual(['./bos/index.js', './bozuk/index.js']);
    expect(warns).toHaveLength(2);
  });
  it('gerçek keşif: tüm manifestler geçerli, shape var, şablon ve _legacy yok', () => {
    expect(registryErrors).toEqual([]);
    expect(operators.has('shape')).toBe(true);
    expect(operators.has('template')).toBe(false);
    expect(operatorList.length).toBe(operators.size);
  });
  it('ayrılmış anahtarlar config.objectParams ile aynı', () => {
    expect(reservedParamKeys).toEqual(Object.keys(config.objectParams));
    expect(reservedParamKeys).toContain('opacity');
  });
  it('şablon manifesti geçerli', () => {
    expect(validateManifest(template, { folder: 'template', reservedKeys: reservedParamKeys })).toEqual([]);
  });
});

describe('shape', () => {
  it('manifest geçerli, object, opacity tanımlamaz', () => {
    expect(validateManifest(shape, { folder: 'shape', reservedKeys: reservedParamKeys, keyPattern: config.project.paramKeyPattern })).toEqual([]);
    expect(shape.kind).toBe('object');
    expect(Object.keys(shape.params)).toEqual(['form', 'x', 'y', 'width', 'height', 'rotation', 'color']);
    expect(shape.params.opacity).toBeUndefined();
  });
  it('varsayılanlar: dikdörtgen, merkez, 0,5 x 0,5, beyaz', () => {
    expect(paramDefaults(shape)).toEqual({ form: 'rect', x: 0, y: 0, width: 0.5, height: 0.5, rotation: 0, color: '#ffffff' });
    expect(shape.params.form.options.map((o) => o.value)).toEqual(['rect', 'ellipse']);
  });
  it('create + setParams: yalnız değişeni uygular, opaklık düğümü bağlı, dispose', () => {
    const opacity = { isNode: true, tag: 'opacity' };
    const inst = shape.create({ opacity, space: { outAspect: () => 16 / 9 } });
    const mesh = inst.objects[0];
    expect(mesh.material.opacityNode).toBe(opacity);
    inst.setParams(Object.freeze(paramDefaults(shape)));
    expect(mesh.scale.x).toBe(0.5);
    expect(mesh.material.color.getHexString()).toBe('ffffff');
    const before = mesh.geometry;
    inst.setParams({ ...paramDefaults(shape), x: 0.3, y: -0.2, width: 9, rotation: 90, color: '#ff0000', form: 'ellipse' }, ['x', 'y']);
    expect(mesh.position.x).toBeCloseTo(0.3);
    expect(mesh.position.y).toBeCloseTo(-0.2);
    expect(mesh.scale.x).toBe(0.5); // width değişmedi listesinde yok
    expect(mesh.rotation.z).toBe(0);
    expect(mesh.geometry).toBe(before);
    inst.setParams({ ...paramDefaults(shape), width: 1, rotation: 90, color: '#ff0000', form: 'ellipse' }, new Set(['width', 'rotation', 'color', 'form']));
    expect(mesh.scale.x).toBe(1);
    expect(mesh.rotation.z).toBeCloseTo(Math.PI / 2);
    expect(mesh.material.color.r).toBeCloseTo(1);
    expect(mesh.geometry).toBeInstanceOf(THREE.CircleGeometry);
    let disposed = 0;
    for (const g of [mesh.geometry, before]) g.addEventListener('dispose', () => disposed++);
    mesh.material.addEventListener('dispose', () => disposed++);
    inst.dispose();
    expect(disposed).toBe(3);
  });
});
