// operators-contract.test.js: operatör sözleşmesi, registry'deki HER manifest için (id listesi yok; ADR-0031, ADR-0018, ADR-0030).
// Node'da GPU yok: create/setParams/update/build düğüm grafiği kurar, çizmez (piksel doğrulaması e2e).
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { uniform, vec2, float, texture } from 'three/tsl';
import { operatorList, registryErrors, collectOperators, validateManifest, paramDefaults, reservedParamKeys, reservedFxParamKeys } from '../../src/operators/registry.js';
import { createStore, createRegistry } from '../../src/core/graph/index.js';
import { serialize, parse } from '../../src/core/project/file.js';
import { fxProtectRef } from '../../src/core/render/fx.js';
import { CATEGORIES } from '../../src/operators/validate.js';
import { config, manifests, rng, fixedNow } from './core/fixtures.js';

// ---- sahte ctx: tüm türlerin ihtiyacını karşılar (body ADR-0021 §3, assets ertelenmiş çözümler, girdi sağlayıcıları) ----
const fontJson = (id) => JSON.parse(readFileSync(new URL(`../../public/fonts/msdf/${id}.json`, import.meta.url), 'utf8'));
const dataTex = () => texture(new THREE.DataTexture(new Uint8Array(4), 2, 2, THREE.RedFormat));
function makeCtx(over = {}) {
  const defer = () => vi.fn(() => new Promise(() => {}));
  const body = {
    maskUV: vec2(0.5, 0.5), maskTex: dataTex(), distTex: dataTex(), mask: float(0.5), maskLo: uniform(0.35), maskHi: uniform(0.65),
    camAspect: uniform(16 / 9), camAspectValue: () => 16 / 9, time: float(0),
    store: { width: 16, height: 16, cpu: new Float32Array(256).fill(1), version: 1, hasMask: true, bbox: { empty: false, x0: 0.25, y0: 0.25, x1: 0.75, y1: 0.75 } },
    dist: { scale: 0.5, sample: () => 0, outward: (_u, _v, _a, o) => Object.assign(o, { x: 1, y: 0 }) },
    perlin: { texture: new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1), cpu: { data: new Float32Array([0.5, 0.6, 0.7, 0.8]), width: 2, height: 2 } },
    maskToWorld: vi.fn((u, v, o) => Object.assign(o, { x: u, y: v }) && true),
    maskDirToWorld: vi.fn((_u, _v, n, _a, _b, o) => Object.assign(o, { x: n.x, y: n.y })),
    snapToEdge: vi.fn((u, v, _n, _a, _o, _m, o) => Object.assign(o, { u, v }) && true),
    faceContains: vi.fn(() => false), maskThreshold: () => 0.5, outAspect: () => 16 / 9,
    ...over.body,
  };
  const petal = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  petal.name = 'PetalV2';
  const scene = new THREE.Group();
  scene.add(petal);
  const raw = { wave: Float32Array.from({ length: 2048 }, (_, i) => Math.sin(i / 20)), spectrum: Uint8Array.from({ length: 1024 }, (_, i) => (i * 7) % 256), sampleRate: 48000 };
  return {
    renderer: {}, opacity: uniform(1), space: { outAspect: () => 16 / 9 },
    face: { world: uniform(new THREE.Vector4(0, 0, 1, 1)), dim: uniform(0), soft: uniform(0.35) },
    builtin: { texture: vi.fn(async () => new THREE.Texture()), gltf: vi.fn(async () => ({ scene, animations: [] })) },
    assets: {
      texture: defer(), video: defer(), gltf: defer(), release: vi.fn(),
      placeholder: ({ width, height }) => new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial()),
      font: async (id) => ({ id, font: fontJson(id), texture: new THREE.Texture() }),
    },
    inputs: { audio: { status: 'running', frame: () => null, raw: () => raw }, hand: { frame: () => null }, pose: { frame: () => null } },
    ...over, body,
  };
}
const fxInput = () => texture(new THREE.RenderTarget(4, 4).texture);
const fxEnv = (m) => ({ time: uniform(0), aspect: uniform(1), size: uniform(new THREE.Vector2(4, 4)), ...(m?.fx?.feedback ? { previous: fxInput() } : {}) }); // feedback fx: env.previous (fx.js fbRT)
const fxList = operatorList.filter((m) => m.kind === 'fx');

describe('registry', () => {
  it('tüm manifestler geçerli, kind kümesi tanınır, id klasörle aynı, fx\'te siyah sınıfı bildirilir, her operatör kategorili (ADR-0032)', () => {
    expect(registryErrors).toEqual([]);
    expect(operatorList.length).toBeGreaterThan(10);
    for (const m of operatorList) {
      expect(['object', 'signal', 'operator', 'fx'], m.id).toContain(m.kind);
      if (m.kind === 'fx') expect(['zero', 'halo', 'lifts'], m.id).toContain(m.fx?.black);
      expect(CATEGORIES, m.id).toContain(m.category);
    }
    // category isteğe bağlı: yoksa geçerli, listede değilse hata
    const m = { id: 'ornek', kind: 'object', name: 'Ö', description: 'd', params: {}, create() {} };
    expect(validateManifest(m, { folder: 'ornek' })).toEqual([]);
    expect(validateManifest({ ...m, category: 'Işıklar' }, { folder: 'ornek' }).join()).toMatch(/category/);
  });

  it('platform parametreleri (opacity, mix) operatör tarafından tanımlanamaz; ayrılmış anahtarlar config ile aynı', () => {
    expect(reservedParamKeys).toEqual(Object.keys(config.objectParams));
    expect(reservedFxParamKeys).toEqual(Object.keys(config.fxParams));
    for (const m of operatorList) for (const k of [...reservedParamKeys, ...(m.kind === 'fx' ? reservedFxParamKeys : [])]) expect(m.params[k], `${m.id}.${k}`).toBeUndefined();
  });

  it('geçersiz ya da `_` önekli klasör kaydı bozmaz: atlanır ve rapor edilir', () => {
    const good = { id: 'ornek', kind: 'object', name: 'Örnek', description: 'd', params: {}, create() {} };
    const r = collectOperators({ './ornek/index.js': { default: good }, './_gizli/index.js': { default: { ...good, id: '_gizli' } }, './bozuk/index.js': { default: { ...good, id: 'bozuk', kind: 'x' } } }, { warn() {} });
    expect([...r.operators.keys()]).toEqual(['ornek']);
    expect(r.errors.map((e) => e.path)).toEqual(['./bozuk/index.js']);
  });
});

describe('validateManifest: ihlal örnekleri hata verir', () => {
  const good = () => ({ id: 'ornek', kind: 'object', name: 'Ö', description: 'd', params: { v: { type: 'number', min: 0, max: 1, default: 0.5, label: 'V' } }, create() {} });
  const fx = (extra = {}) => ({ ...good(), id: 'sepyaFx', kind: 'fx', fx: { black: 'zero' }, ...extra });
  it.each([
    ['id klasörden farklı', (m) => m, { folder: 'baska' }, /klasör/],
    ['varsayılan aralık dışı', (m) => { m.params.v.default = 2; return m; }, {}, /aralığında değil/],
    ['platform anahtarı (opacity)', (m) => { m.params.opacity = m.params.v; return m; }, {}, /platform parametresi/],
    ['signal outputs olmadan', (m) => ({ ...m, kind: 'signal' }), {}, /outputs gerekli/],
    ['create yok', (m) => ({ ...m, create: null }), {}, /create/],
    ['fx beyanı yok', (m) => ({ ...m, kind: 'fx' }), {}, /fx kind için fx/],
    ['fx.black geçersiz', (m) => ({ ...m, kind: 'fx', fx: { black: 'siyah' } }), {}, /fx\.black/],
    ['fx needs/edit taşır', (m) => ({ ...fx(), needs: ['body'] }), {}, /needs fx için yasak/],
    ['fx.gate geçersiz anahtar', () => fx({ fx: { black: 'zero', gate: 'yok' } }), {}, /fx\.gate: params\.yok bool/],
    ['fx.gate bool olmayan parametre', () => fx({ fx: { black: 'zero', gate: 'v' } }), {}, /fx\.gate: params\.v bool/],
    ['fx.gate dize değil', () => fx({ fx: { black: 'zero', gate: 3 } }), {}, /fx\.gate dize/],
    ['single bool değil', (m) => ({ ...m, single: 'evet' }), {}, /single true\/false/],
    ['fx mix tanımlar', (m) => { const f = fx(); f.params.mix = f.params.v; return f; }, {}, /platform parametresi/],
  ])('%s', (_n, mutate, opts, re) => {
    const m = mutate(good());
    expect(validateManifest(m, { folder: m.id, reservedKeys: ['opacity'], fxReservedKeys: ['mix'], ...opts }).join()).toMatch(re);
  });
  it('fx.gate: bool parametreyi gösterirse geçerli (F15c3)', () => {
    const m = fx({ fx: { black: 'lifts', gate: 'ac' } });
    m.params.ac = { type: 'bool', default: false, label: 'Aç' };
    expect(validateManifest(m, { folder: m.id, reservedKeys: ['opacity'], fxReservedKeys: ['mix'] })).toEqual([]);
  });
  it('single: true geçerli (ADR-0037)', () => {
    const m = { ...good(), single: true };
    expect(validateManifest(m, { folder: m.id, reservedKeys: ['opacity'], fxReservedKeys: ['mix'] })).toEqual([]);
  });
});

describe('her operatör: create → setParams → update/build → dispose', () => {
  it.each(operatorList.map((m) => [m.id, m]))('%s', async (_id, m) => {
    const ctx = fxList.includes(m) ? { assets: {} } : makeCtx();
    const inst = await m.create(ctx);
    const defaults = Object.freeze(paramDefaults(m));
    inst.setParams(defaults);
    for (const [k, p] of Object.entries(m.params)) {
      if (p.type !== 'number') continue;
      inst.setParams(Object.freeze({ ...defaults, [k]: p.max }), new Set([k]));
      inst.setParams(Object.freeze({ ...defaults, [k]: p.min }), [k]);
    }
    inst.setParams(defaults);
    if (m.kind === 'fx') {
      expect(inst.build(fxInput(), fxEnv(m))?.isNode).toBe(true);
      if (m.fx.feedback) { // F13c K1/K2: geri besleme ışık biriktirmez, siyaha iner (ADR-0030 §5)
        expect(m.fx.black, `${m.id}: feedback fx halo`).toBe('halo');
        for (const [k, q] of Object.entries(m.params)) {
          if (k.startsWith('sonum')) expect(q.max, `${m.id}.${k} ≤ 0,98`).toBeLessThanOrEqual(0.98);
          if (k === 'kazanc') expect(q.max, `${m.id}.kazanc ≤ 1`).toBeLessThanOrEqual(1);
        }
        inst.update?.({ dt: 1 / 30 });
      }
    } else {
      for (let i = 0; i < 3; i++) inst.update?.({ dt: 1 / 30, now: i / 30, outAspect: 16 / 9 });
      if (m.kind === 'object') expect(Array.isArray(inst.objects) || inst.light?.isNode, 'objects ya da light').toBeTruthy();
      if (m.kind === 'signal') {
        const r = inst.read();
        if (r) for (const k of Object.keys(r)) expect(Object.keys(m.outputs), k).toContain(k);
      }
      if (m.edit) {
        const b = inst.bounds();
        expect(Number.isFinite(b.w) && b.w > 0 && Number.isFinite(b.h) && b.h > 0, 'bounds sonlu pozitif').toBe(true);
      }
    }
    expect(() => inst.dispose()).not.toThrow();
  });
});

describe('edit.rotation sözleşmesi (F19a K5)', () => {
  const editable = operatorList.filter((m) => m.kind === 'object' && m.edit && m.id !== '_template');
  it.each(editable.map((m) => [m.id, m]))('%s: edit.rotation bindable number -180..180 varsayılan 0', (_id, m) => {
    expect(m.edit.rotation, 'edit.rotation dolu').toBeTruthy();
    const q = m.params[m.edit.rotation];
    expect(q, `param ${m.edit.rotation}`).toBeDefined();
    expect(q.type).toBe('number');
    expect([q.min, q.max]).toEqual([-180, 180]);
    expect(q.default).toBe(0);
    expect(q.bindable).toBe(true);
  });
  it('model: rotX, rotY, rotation üç eksen var', () => {
    const m = operatorList.find((x) => x.id === 'model');
    for (const k of ['rotX', 'rotY', 'rotation']) expect(m.params[k], k).toBeDefined();
  });
});

describe('fx siyah kuralı (ADR-0030, dokunulmaz): siyah girdide çıktı (0,0,0)', () => {
  it.each(fxList.map((m) => [m.id, m]))('%s', (_id, m) => {
    const F = config.fx;
    // her sınıf için en kötü izinli ham çıktı: zero 0 ekler; halo kuyruğu ≤ blackFloor; lifts ham çıktı parlak olsa bile girdi siyahsa 0
    const raw = { zero: [0, 0, 0], halo: [F.blackFloor, F.blackFloor, F.blackFloor], lifts: [1, 1, 1] }[m.fx.black];
    expect(fxProtectRef(m.fx.black, [0, 0, 0], raw, F)).toEqual([0, 0, 0]);
    expect(F.blackFloor).toBeLessThan(0.05);
  });
});

describe('fx düğümü graph\'ta', () => {
  const fxManifest = { id: 'sepyaFx', kind: 'fx', name: 'S', description: 'd', fx: { black: 'zero' }, create: () => ({ build: (i) => i, setParams() {}, dispose() {} }),
    params: { amount: { type: 'number', min: 0, max: 1, default: 0.5, label: 'A' }, fixed: { type: 'number', min: 0, max: 1, default: 0, label: 'F', bindable: false } } };
  const reg = createRegistry([fxManifest, ...manifests], { config });
  const store = () => createStore({ registry: new Map([fxManifest, ...manifests].map((m) => [m.id, m])), config, random: rng(11), now: fixedNow });
  const add = (s, operator) => { const r = s.dispatch({ type: 'node.add', operator }); expect(r.ok).toBe(true); return r.id; };

  it('platform `mix` parametresini ekler (opacity yok); aralık dışı mix reddedilir', () => {
    expect(reg.entry('sepyaFx').keys).toEqual(['amount', 'fixed', 'mix']);
    const s = store();
    const a = add(s, 'sepyaFx');
    expect(s.state.nodes[a].params).toMatchObject({ amount: 0.5, mix: 1 });
    expect(s.dispatch({ type: 'node.setParam', id: a, key: 'mix', value: 2 }).ok).toBe(false);
    expect(s.dispatch({ type: 'node.setParam', id: a, key: 'opacity', value: 0.5 }).ok).toBe(false);
  });

  it('sinyal bağlama: mix ve bindable sayı bağlanır, bindable:false reddedilir (not-bindable)', () => {
    const s = store();
    const lfo = add(s, 'lfo');
    const a = add(s, 'sepyaFx');
    const link = (param) => s.dispatch({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: a, param } });
    expect(link('mix').ok && link('amount').ok).toBe(true);
    expect(link('fixed').error.code).toBe('not-bindable');
  });

  it('kaydet → aç gidiş-dönüş eşit; fx kaydı yokken dosya açılır ve "eksik operatör" uyarısı verir', () => {
    const s = store();
    add(s, 'box');
    add(s, 'sepyaFx');
    const registry = new Map([fxManifest, ...manifests].map((m) => [m.id, m]));
    const text = serialize(s.state, { registry });
    const r = parse(text, { registry });
    expect(r.state).toStrictEqual(s.state);
    expect(parse(text, { registry: new Map(manifests.map((m) => [m.id, m])) }).warnings.map((w) => w.code)).toContain('missing-operator');
  });
});

// ---- özgün davranış: algoritması olan yerler ----
describe('gommage (köprü)', async () => {
  const { default: gommage, hiddenKeys } = await import('../../src/operators/gommage/index.js');
  const { default: legacyEffect } = await import('../../src/operators/gommage/effect.js');
  const { gommageConfig } = await import('../../src/operators/gommage/config.js');
  const leaves = (v, p = '', out = {}) => {
    if (v !== null && typeof v === 'object') for (const [k, x] of Object.entries(v)) leaves(x, p ? `${p}.${k}` : k, out);
    else out[p] = v;
    return out;
  };

  it('göz güvenliği: sürekli modda kenardan doğurur ama yüz elipsindeyken hiç doğurmaz', async () => {
    const run = async (faceContains) => {
      const ctx = makeCtx({ body: { faceContains } });
      const inst = await gommage.create(ctx);
      inst.setParams(paramDefaults(gommage));
      for (let i = 0; i < 10; i++) inst.update({ dt: 1 / 30, now: i / 30, outAspect: 16 / 9 });
      return { emitted: Number(inst.stats()[1].value), ctx };
    };
    expect((await run(vi.fn(() => false))).emitted).toBeGreaterThan(0);
    const blocked = await run(vi.fn(() => true));
    expect(blocked.emitted).toBe(0);
    expect(blocked.ctx.body.maskToWorld).not.toHaveBeenCalled();
  });

  it('K21: şema varsayılanları eski config ile birebir (görünen + gizli anahtarlar tüm yaprakları kapsar)', () => {
    const all = leaves(gommageConfig);
    const { source, ...defaults } = paramDefaults(gommage);
    for (const k of Object.keys(defaults)) expect(defaults[k], k).toEqual(all[k]);
    expect(new Set([...Object.keys(defaults), ...hiddenKeys])).toEqual(new Set(Object.keys(all)));
    expect(legacyEffect.defaults()).toEqual(gommageConfig);
  });
});

describe('sinyal operatörleri', async () => {
  const { default: lfo } = await import('../../src/operators/lfo/index.js');
  const { default: audio } = await import('../../src/operators/audio/index.js');
  const { dominantFrequency } = await import('./support/audio-sim.js');

  it('U-LFO-1 sin 1 Hz, dt=1/60, 2 s: baskın frekans 1,00 ± 0,02 Hz; değerler [0,1]', () => {
    const inst = lfo.create({});
    inst.setParams(Object.freeze({ ...paramDefaults(lfo), shape: 'sin', rate: 1 }));
    const s = [];
    for (let i = 0; i < 120; i++) { inst.update({ dt: 1 / 60, now: (i + 1) / 60, outAspect: 1.78 }); s.push(inst.read().value); }
    expect(Math.abs(dominantFrequency(s, 60, { minHz: 0.3, maxHz: 4, stepHz: 0.005 }).hz - 1)).toBeLessThanOrEqual(0.02);
    expect(Math.min(...s)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...s)).toBeLessThanOrEqual(1);
  });

  it('audio kazancı genlik çıkışlarına uygulanır ve 1\'e kırpılır; onset/beat/bpm etkilenmez; sağlayıcı yoksa read() null', () => {
    const frame = Object.freeze({ level: 0.4, bass: 0.5, mid: 0.2, treble: 0.1, flux: 0.3, onset: 0.9, beat: 0.8, bpm: 120 });
    const inst = audio.create({ inputs: { audio: { frame: () => frame } } });
    inst.setParams(Object.freeze({ ...paramDefaults(audio), gain: 3 }));
    const r = inst.read();
    expect(r.level).toBeCloseTo(1, 12);
    expect(r.mid).toBeCloseTo(0.6, 12);
    expect([r.onset, r.beat, r.bpm]).toEqual([0.9, 0.8, 120]);
    expect(audio.create({ inputs: {} }).read()).toBeNull();
  });
});

describe('hand eşlemesi', async () => {
  const { default: hand } = await import('../../src/operators/hand/index.js');
  const { handConfig: HC } = await import('../../src/operators/hand/config.js');
  function makeHand({ size = 0.1, reach = 1.9, gap = 1.2 } = {}) {
    const lm = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.8, z: 0 }));
    const px = (size * 0.4) / HC.aspect;
    const set = (i, dx, dy) => (lm[i] = { x: 0.5 + dx, y: 0.8 - dy, z: 0 });
    set(5, -px, size * 0.9); set(9, 0, size); set(13, px * 0.5, size * 0.95); set(17, px, size * 0.85);
    [8, 12, 16, 20].forEach((t, k) => set(t, [-px * 0.5, 0, px * 0.5, px][k], size * reach));
    set(4, lm[8].x - 0.5 - (size * gap) / HC.aspect, size * reach);
    return { handedness: 'Right', score: 0.9, landmarks: lm };
  }
  const read = (h) => { const i = hand.create({ inputs: { hand: { frame: () => ({ hands: h ? [h] : [] }) } } }); i.setParams(Object.freeze(paramDefaults(hand))); return i.read(); };

  it('open: açık el 1, yumruk 0, aradaki monoton; pinch el boyundan bağımsız', () => {
    const open = (reach) => read(makeHand({ reach })).open;
    expect(open(HC.openRatio.open + 0.3)).toBe(1);
    expect(open(HC.openRatio.closed - 0.2)).toBe(0);
    expect(open(1.3)).toBeLessThan(open(1.6));
    const pinch = (o) => read(makeHand(o)).pinch;
    expect(pinch({ gap: 0.6, size: 0.05 })).toBeCloseTo(pinch({ gap: 0.6, size: 0.2 }), 6);
  });

  it('el yok: present 0, count 0, geri kalanı NaN', () => {
    const r = read(null);
    expect([r.present, r.count]).toEqual([0, 0]);
    for (const k of ['x', 'y', 'pinch', 'open']) expect(r[k]).toBeNaN();
  });
});

// F13c K7: geri besleme sönümü kare hızından bağımsız (1 sn sonundaki kalan ışık dt=1/30 ve 1/60'ta ±%5); slit kayması tam piksel
describe('geri besleme fx: dt bağımsızlığı (F13c K7)', () => {
  const ids = ['zoomGeriBeslemeFx', 'kuyrukluYildizFx', 'rgbIzFx', 'slitScanFx'];
  it.each(ids)('%s geriBeslemeAdim', async (id) => {
    const mod = await import(`../../src/operators/${id}/config.js`);
    for (const sonum of [0.5, 0.9, 0.98]) {
      const at = (fps) => Math.pow(mod.geriBeslemeAdim(sonum, 1 / fps).decay, fps);
      expect(Math.abs(at(30) / at(60) - 1), `${id} sonum ${sonum}`).toBeLessThanOrEqual(0.05);
      expect(mod.geriBeslemeAdim(sonum, 1 / 60).decay).toBeLessThanOrEqual(0.98 + 1e-9);
    }
    const bad = mod.geriBeslemeAdim(0.9, NaN).decay;
    expect(Number.isFinite(bad) && bad <= 0.98, `${id}: geçersiz dt sonlu`).toBe(true);
  });
  it('slitKaymaPx tam piksel, en az 1', async () => {
    const { slitKaymaPx } = await import('../../src/operators/slitScanFx/config.js');
    for (const hiz of [1, 2, 5, 8]) for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
      const px = slitKaymaPx(hiz, dt);
      expect(Number.isInteger(px) && px >= 1, `hiz ${hiz} dt ${dt}`).toBe(true);
    }
  });
});
