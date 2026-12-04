// fx-contract.test.js: F10a1 T89: `kind: 'fx'` sözleşmesi (ADR-0030; K180-K182, K186 config, K193 statik kısım).
// Saf graph/manifest/config mantığı; Node'da çalışır (GPU/DOM yok).
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import * as v from 'valibot';
import { createStore, createRegistry, paramSchema, KINDS } from '../../src/core/graph/index.js';
import { serialize, parse } from '../../src/core/project/file.js';
import { validateManifest, paramDefaults } from '../../src/operators/validate.js';
import { collectOperators, operators, registryErrors, reservedFxParamKeys } from '../../src/operators/registry.js';
import { config, manifests, rng, fixedNow } from './core/fixtures.js';
import { strip, read, walk, violations, studioRoot } from './support/scan.js';

const abs = (p) => join(studioRoot, p);
const noop = () => ({ build: (input) => input, setParams() {}, dispose() {} });
const fxManifest = (extra = {}) => ({
  id: 'sepyaFx', kind: 'fx', name: 'Sepya', description: 'test', fx: { black: 'zero' },
  params: { amount: { type: 'number', min: 0, max: 1, default: 0.5, label: 'Miktar' }, fixed: { type: 'number', min: 0, max: 1, default: 0, label: 'Sabit', bindable: false } },
  create: noop, ...extra,
});
const errs = (m, opts = {}) => validateManifest(m, { folder: m.id, reservedKeys: ['opacity'], ...opts });

describe('K180 validateManifest: kind fx', () => {
  it('geçerli fx hatasız; üç siyah sınıfı ve feedback kabul', () => {
    expect(errs(fxManifest())).toEqual([]);
    for (const black of ['zero', 'halo', 'lifts']) expect(errs(fxManifest({ fx: { black } })), black).toEqual([]);
    expect(errs(fxManifest({ fx: { black: 'halo', feedback: true } }))).toEqual([]);
    expect(KINDS).toEqual(['object', 'signal', 'operator', 'fx']);
  });

  it('fx beyanı zorunlu; black geçerli olmalı; feedback boolean; bilinmeyen alan reddedilir', () => {
    const noFx = fxManifest();
    delete noFx.fx;
    expect(errs(noFx).join()).toMatch(/fx kind için fx/);
    expect(errs(fxManifest({ fx: {} })).join()).toMatch(/fx\.black/);
    expect(errs(fxManifest({ fx: { black: 'siyah' } })).join()).toMatch(/fx\.black/);
    expect(errs(fxManifest({ fx: { black: 'zero', feedback: 1 } })).join()).toMatch(/fx\.feedback/);
    expect(errs(fxManifest({ fx: { black: 'zero', fazla: 1 } })).join()).toMatch(/fx\.fazla: bilinmeyen/);
    expect(errs(fxManifest({ fx: 'zero' })).join()).toMatch(/fx kind için fx/);
  });

  it('needs, edit, maskSource yasak', () => {
    expect(errs(fxManifest({ needs: ['body'] })).join()).toMatch(/needs fx için yasak/);
    expect(errs(fxManifest({ needs: [] })).join()).toMatch(/needs fx için yasak/);
    const edit = { pos: ['amount', 'fixed'], rotation: null, size: { s: 'amount' } };
    expect(errs(fxManifest({ edit })).join()).toMatch(/edit fx için yasak/);
    expect(errs(fxManifest({ maskSource: { asset: 'x' } })).join()).toMatch(/maskSource fx için yasak/);
  });

  it('mix ve opacity platform parametresi: operatör tanımlayamaz (reservedKeys verilmese de)', () => {
    const spec = { type: 'number', min: 0, max: 1, default: 1, label: 'X' };
    for (const key of ['mix', 'opacity']) {
      const m = fxManifest();
      m.params[key] = spec;
      expect(errs(m).join(), key).toMatch(new RegExp(`params\\.${key}: platform parametresi`));
      expect(validateManifest(m, { folder: m.id }).join(), `${key} (opts yok)`).toMatch(/platform parametresi/);
    }
    expect(reservedFxParamKeys).toEqual(['mix']);
  });

  it('mix yalnız fx için ayrılmış: object/signal `mix` tanımlayabilir; fx alanı başka türde yasak; operator ayrılmış kalır', () => {
    const obj = { ...fxManifest(), id: 'ornek', kind: 'object', fx: undefined };
    delete obj.fx;
    obj.params.mix = { type: 'number', min: 0, max: 1, default: 1, label: 'M' };
    expect(errs(obj)).toEqual([]);
    expect(errs({ ...obj, fx: { black: 'zero' } }).join()).toMatch(/fx alanı yalnız kind: fx/);
    expect(errs({ ...obj, kind: 'operator' }).join()).toBe(''); // validate yalnız kind kümesini bilir; ayrılmışlık graph/bridge'de
  });

  it('fx için outputs yasak; create zorunlu; paramDefaults mix içermez (platform ekler)', () => {
    expect(errs(fxManifest({ outputs: { v: { label: 'V', min: 0, max: 1 } } })).join()).toMatch(/outputs yalnız signal/);
    expect(errs(fxManifest({ create: undefined })).join()).toMatch(/create/);
    expect(paramDefaults(fxManifest())).toEqual({ amount: 0.5, fixed: 0 });
  });
});

describe('K180 config: fxParams ve registry', () => {
  it('config.fxParams.mix: 0..1 sayı, varsayılan 1, temel grup; objectParams değişmedi', () => {
    expect(Object.keys(config.fxParams)).toEqual(['mix']);
    const mix = config.fxParams.mix;
    expect(mix).toMatchObject({ type: 'number', min: 0, max: 1, default: 1, group: 'temel' });
    expect(Object.keys(config.objectParams)).toEqual(['opacity']);
  });

  it('collectOperators: fx manifesti kütüphaneye girer, kind ile ayırt edilir; mix ya da eksik black atlanır + uyarı', () => {
    const warns = [];
    const mods = {
      './sepyaFx/index.js': { default: fxManifest() },
      './nesne/index.js': { default: { id: 'nesne', kind: 'object', name: 'N', description: 'd', params: {}, create() {} } },
      './mixFx/index.js': { default: fxManifest({ id: 'mixFx', params: { mix: { type: 'number', min: 0, max: 1, default: 1, label: 'M' } } }) },
      './bozukFx/index.js': { default: fxManifest({ id: 'bozukFx', fx: undefined }) },
    };
    const r = collectOperators(mods, { warn: (m) => warns.push(m) });
    expect(r.list.map((m) => m.id).sort()).toEqual(['nesne', 'sepyaFx']);
    expect(r.list.filter((m) => m.kind === 'fx').map((m) => m.id)).toEqual(['sepyaFx']);
    expect(r.errors.map((e) => e.path).sort()).toEqual(['./bozukFx/index.js', './mixFx/index.js']);
    expect(warns).toHaveLength(2);
  });

  it('gerçek registry hatasız (fx dahil kind kümesi geçerli)', () => {
    expect(registryErrors).toEqual([]);
    for (const m of operators.values()) expect(KINDS).toContain(m.kind);
  });

  it('createRegistry: fx girdisi mix + manifest parametrelerini taşır, opacity yok; bozuk fx "eksik operatör" sayılır', () => {
    const reg = createRegistry([fxManifest(), ...manifests], { config });
    const e = reg.entry('sepyaFx');
    expect(e.kind).toBe('fx');
    expect(e.keys).toEqual(['amount', 'fixed', 'mix']);
    expect(e.defaults()).toEqual({ amount: 0.5, fixed: 0, mix: 1 });
    expect(v.safeParse(paramSchema(e.specs.mix, config), 0.3).success).toBe(true);
    expect(v.safeParse(paramSchema(e.specs.mix, config), 1.5).success).toBe(false);
    expect(reg.entry('box').keys).toContain('opacity');
    expect(reg.entry('box').keys).not.toContain('mix');
    const warn = console.warn;
    console.warn = () => {};
    try {
      const bad = createRegistry([fxManifest({ id: 'a', fx: { black: 'x' } }), fxManifest({ id: 'b', fx: undefined })], { config });
      expect(bad.has('a')).toBe(false);
      expect(bad.has('b')).toBe(false);
    } finally {
      console.warn = warn;
    }
  });
});

describe('K181/K182 graph: fx düğümü', () => {
  const second = fxManifest({ id: 'filmFx', name: 'Film', fx: { black: 'zero', feedback: true } });
  const registry = new Map([fxManifest(), second, ...manifests].map((m) => [m.id, m]));
  const newStore = () => createStore({ registry, config, random: rng(11), now: fixedNow });
  const add = (store, operator, extra = {}) => {
    const r = store.dispatch({ type: 'node.add', operator, ...extra });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    return r.id;
  };

  it('eklenir (kind fx, mix varsayılan 1, opacity yok), sıralanır (node.move tek geri al), silinir', () => {
    const store = newStore();
    const box = add(store, 'box');
    const a = add(store, 'sepyaFx');
    const b = add(store, 'filmFx');
    expect(store.state.nodes[a].kind).toBe('fx');
    expect(store.state.nodes[a].params).toMatchObject({ amount: 0.5, mix: 1 });
    expect(store.state.nodes[a].params).not.toHaveProperty('opacity');
    expect(store.state.order).toEqual([box, a, b]);
    const undo0 = store.history.undo;
    expect(store.dispatch({ type: 'node.move', id: b, index: 1 }).ok).toBe(true);
    expect(store.state.order).toEqual([box, b, a]);
    expect(store.history.undo).toBe(undo0 + 1);
    expect(store.undo()).toBe(true);
    expect(store.state.order).toEqual([box, a, b]);
    expect(store.dispatch({ type: 'node.remove', id: a }).ok).toBe(true);
    expect(store.state.order).toEqual([box, b]);
    expect(store.undo()).toBe(true);
    expect(store.state.nodes[a].kind).toBe('fx');
  });

  it('setParam mix: aralık denetlenir; opacity fx düğümünde tanımsız', () => {
    const store = newStore();
    const a = add(store, 'sepyaFx');
    expect(store.dispatch({ type: 'node.setParam', id: a, key: 'mix', value: 0.25 }).ok).toBe(true);
    expect(store.state.nodes[a].params.mix).toBe(0.25);
    expect(store.dispatch({ type: 'node.setParam', id: a, key: 'mix', value: 2 }).ok).toBe(false);
    expect(store.dispatch({ type: 'node.setParam', id: a, key: 'opacity', value: 0.5 }).ok).toBe(false);
  });

  it('K182 sinyal bağlama: mix ve bindable sayı bağlanır; bindable:false reddedilir', () => {
    const store = newStore();
    const lfo = add(store, 'lfo');
    const a = add(store, 'sepyaFx');
    const link = (param) => store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: a, param } });
    expect(link('mix').ok).toBe(true);
    expect(link('amount').ok).toBe(true);
    const r = link('fixed');
    expect(r.ok).toBe(false);
    expect(r.error.code).toBe('not-bindable');
  });

  it('kaydet → aç gidiş-dönüş eşit; sürüm 2 kalır; fx\'siz eski dosya uyarısız açılır', () => {
    const store = newStore();
    const lfo = add(store, 'lfo');
    add(store, 'box');
    const a = add(store, 'sepyaFx');
    add(store, 'filmFx');
    store.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: a, param: 'mix' } });
    const text = serialize(store.state, { registry });
    expect(JSON.parse(text).version).toBe(config.project.version);
    expect(config.project.version).toBe(2);
    const r = parse(text, { registry });
    expect(r.ok, JSON.stringify(r.error)).toBe(true);
    expect(r.warnings).toEqual([]);
    expect(r.state).toStrictEqual(store.state);
    expect(serialize(r.state, { registry })).toBe(text);

    // fx içermeyen dosya: fx manifestleri kayıtlı olsa da aynen, uyarısız
    const plain = createStore({ registry, config, random: rng(3), now: fixedNow });
    add(plain, 'box');
    const old = parse(serialize(plain.state, { registry }), { registry });
    expect(old.ok).toBe(true);
    expect(old.warnings).toEqual([]);
    expect(old.migratedFrom).toBeUndefined();
  });

  it('fx kaydı yokken (eski sürüm) dosya açılır, düğüm "eksik operatör" uyarısı verir', () => {
    const store = newStore();
    add(store, 'sepyaFx');
    const text = serialize(store.state, { registry });
    const r = parse(text, { registry: new Map(manifests.map((m) => [m.id, m])) });
    expect(r.ok).toBe(true);
    expect(r.warnings.map((w) => w.code)).toContain('missing-operator');
  });
});

describe('K186 config.fx', () => {
  const f = config.fx;
  it('anahtarlar ve değerler', () => {
    expect(Object.keys(f).sort()).toEqual(['blackEps', 'blackFloor', 'feedbackType', 'haloCheckDistance', 'maxActive', 'targetType']);
    expect(Number.isInteger(f.maxActive)).toBe(true);
    expect(f.maxActive).toBeGreaterThanOrEqual(4); // K199: 4 fx birden
    for (const k of ['blackFloor', 'blackEps', 'haloCheckDistance']) {
      expect(Number.isFinite(f[k]), k).toBe(true);
      expect(f[k], k).toBeGreaterThan(0);
    }
    expect(f.blackFloor).toBeLessThan(0.05); // bloom kuyruğu köşede ~0,002: kırpma görünür ışığı yemez
    expect(f.blackEps).toBeLessThan(0.05);
    expect(f.haloCheckDistance).toBeLessThanOrEqual(1);
    expect(['half-float', 'unsigned-byte']).toContain(f.targetType);
    expect(['half-float', 'unsigned-byte']).toContain(f.feedbackType);
  });
});

describe('K193 statik: operatör ve fx sınırları', () => {
  const fxFolders = [...operators.values()].filter((m) => m.kind === 'fx').map((m) => m.id);

  it('fx operatörleri ui/ ve platform/ içe aktarmaz; renderer/setRenderTarget/clearColor kullanmaz', () => {
    const files = fxFolders.flatMap((id) => walk(abs(`src/operators/${id}`)));
    const v1 = violations(files, ({ resolved }) => (resolved && /^src\/(ui|platform)\//.test(resolved) ? `yasak katman: ${resolved}` : null));
    expect(v1).toEqual([]);
    for (const f of files) {
      const { code } = strip(read(f));
      expect(code, f).not.toMatch(/\.setRenderTarget\s*\(|\bclearColor\b|\bctx\.renderer\b|\bsetClearColor\b/);
    }
  });

  it('core/render/fx.js (varsa): ui/ ve platform/ içe aktarmaz, renk sabiti içermez', () => {
    const f = abs('src/core/render/fx.js');
    if (!existsSync(f)) return; // T90'da gelir
    expect(violations([f], ({ resolved }) => (resolved && /^src\/(ui|platform)\//.test(resolved) ? `yasak katman: ${resolved}` : null))).toEqual([]);
    expect(strip(read(f)).code).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\b(rgba?|hsla?)\s*\(/);
  });

  it('types.js ve README fx sözleşmesini anlatır (örnek arayüzü, env, siyah sınıfları)', () => {
    const types = read(abs('src/operators/types.js'));
    expect(types).toMatch(/@typedef \{object\} FxInstance/);
    expect(types).toMatch(/@typedef \{object\} FxEnv/);
    expect(types).toMatch(/'zero'\|'halo'\|'lifts'/);
    const readme = read(abs('src/operators/README.md'));
    expect(readme).toMatch(/## fx /);
    expect(readme).toMatch(/build\(input, env\)/);
    for (const k of ['zero', 'halo', 'lifts', 'mix']) expect(readme).toContain(`\`${k}\``);
  });
});
