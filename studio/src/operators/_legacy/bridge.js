// _legacy/bridge.js: eski efekt köprüsü (ADR-0018 §7, ADR-0021 §3). "_" önekli klasör: kütüphaneye girmez.
// Efekt dosyaları legacy/app/src/effects/<id>/'den operators/<id>/'ye KOPYALANIR (içe aktarma yok, ADR-0016 §2);
// her operatörün index.js'i kopyalanan efekti (`legacy.js`) `fromLegacyEffect` ile yeni manifeste çevirir.

import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';

const HEX_RE = /^#[0-9a-fA-F]{6}$/;
const UNITS = { deg: '°', px: 'px', s: 's' };
const isFn = (v) => typeof v === 'function';
const isThenable = (v) => v !== null && typeof v === 'object' && isFn(v.then);

/** Düz anahtar yolu ('cont.erosion') ile iç içe nesneye yazma/okuma. */
function setPath(obj, path, value) {
  const parts = path.split('.');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (o[parts[i]] === null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
    o = o[parts[i]];
  }
  o[parts[parts.length - 1]] = value;
}

/** Varsayılan iç içe nesneyi [yol, değer] çiftlerine açar; yalnız düz nesneler iner, diziler yaprak sayılır. */
function flatten(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v !== null && typeof v === 'object' && !Array.isArray(v)) flatten(v, path, out);
    else out.push([path, v]);
  }
  return out;
}

/** basic + advanced kontrollerinden yol -> { control, group } haritası. basic önceliklidir ('temel'). */
function collectControls(effect) {
  const map = new Map();
  const add = (path, control, group) => {
    const prev = map.get(path);
    if (!prev) map.set(path, { control: control ?? {}, group });
    else if (control && !prev.control.type && !prev.control.options && !prev.control.label) prev.control = control;
  };
  const walkBasic = (items) => {
    for (const c of items ?? []) {
      if (c.type === 'group') walkBasic(c.items);
      else if (c.key) add(c.key, c, 'temel');
    }
  };
  walkBasic(effect.basic);
  for (const g of effect.advanced ?? []) {
    for (const it of g.items ?? []) {
      if (typeof it === 'string') add(it, null, 'gelismis');
      else if (it.key) add(it.key, it, 'gelismis');
    }
  }
  return map;
}

/** Sayı aralığı: kontrol (min/max/step) -> effect.ranges[son parça] -> portConfig.ranges[yol]. Bulunamazsa null. */
function resolveRange(path, control, effect, portConfig) {
  const norm = (r) => (Array.isArray(r) ? { min: r[0], max: r[1], step: r[2] } : r);
  if (Number.isFinite(control.min) && Number.isFinite(control.max)) return { min: control.min, max: control.max, step: control.step };
  const last = path.split('.').pop();
  const fromRanges = effect.ranges?.[last];
  if (fromRanges) return norm(fromRanges);
  const fromPort = portConfig.ranges?.[path];
  return fromPort ? norm(fromPort) : null;
}

function buildParam(path, value, entry, effect, portConfig) {
  const control = entry?.control ?? {};
  const base = {
    label: portConfig.labels?.[path] ?? control.label ?? path,
    group: entry?.group ?? 'gelismis',
  };
  let spec;
  if (typeof value === 'boolean') spec = { type: 'bool', default: value, ...base };
  else if (typeof value === 'number') {
    const r = resolveRange(path, control, effect, portConfig);
    if (!r) throw new Error(`fromLegacyEffect(${effect.id}): "${path}" için aralık yok (ranges ya da portConfig.ranges gerekli)`);
    spec = { type: 'number', min: r.min, max: r.max, default: value, ...base, bindable: true };
    if (Number.isFinite(r.step)) spec.step = r.step;
    const unit = portConfig.units?.[path] ?? UNITS[control.format];
    if (unit) spec.unit = unit;
  } else if (typeof value === 'string' && HEX_RE.test(value) && control.type === 'swatch') {
    // swatch = hazır renk düğmeleri; yeni sözleşmede serbest renk seçici (üst küme), varsayılan korunur
    spec = { type: 'color', default: value, ...base };
  } else if (typeof value === 'string' && Array.isArray(control.options) && control.options.length) {
    spec = { type: 'enum', options: control.options.map((o) => ({ value: o.value, label: o.label })), default: value, ...base };
  } else if (typeof value === 'string' && HEX_RE.test(value)) spec = { type: 'color', default: value, ...base };
  else throw new Error(`fromLegacyEffect(${effect.id}): "${path}" türü belirlenemedi (portConfig.overrides ile verin)`);
  const over = portConfig.overrides?.[path];
  return over ? { ...spec, ...over } : spec;
}

/**
 * Eski efektin `defaults()` iç içe nesnesinden düz `params` şeması çıkarır. Yalnız bu işlev saftır (three yok);
 * birim testi doğrudan çağırır.
 * @param {object} effect  eski EffectManifest
 * @param {object} [portConfig]
 * @returns {Object<string, import('../types.js').ParamSpec>}
 */
export function legacyParams(effect, portConfig = {}) {
  const controls = collectControls(effect);
  const skip = new Set(portConfig.skip ?? []);
  const params = {};
  for (const [path, value] of flatten(effect.defaults())) {
    if (skip.has(path)) continue; // canlı nesnede varsayılanında kalır, panelde yok
    params[path] = buildParam(path, value, controls.get(path), effect, portConfig);
  }
  return params;
}

/**
 * Yeni `ctx`'ten (ADR-0021 §3) eski EffectContext'i kurar.
 * Eşleme: layerOpacity <- ctx.opacity; faceU <- ctx.face; nodes.* <- ctx.body.*; store/dist/perlinTexture+perlinCPU/maskToWorld/
 * maskDirToWorld/snapToEdge/faceContains/maskThreshold <- ctx.body; loadTexture/loadGLTF <- ctx.builtin.
 */
export function buildLegacyContext(ctx) {
  const b = ctx.body;
  if (!b) throw new Error('fromLegacyEffect: ctx.body yok (needs: ["body"])');
  const bc = b.camAspect;
  // camAspect: ADR-0021 §3 hem düğüm hem işlev olarak anar. İşlevse düğüm `camAspectNode`'da, düğümse işlev değerinden.
  const camAspectNode = isFn(bc) ? b.camAspectNode : bc;
  const camAspect = isFn(b.camAspectValue) ? b.camAspectValue : isFn(bc) ? bc : () => bc?.value ?? 1;
  const outAspect = isFn(b.outAspect) ? b.outAspect : () => ctx.space.outAspect();
  const builtin = ctx.builtin;
  const need = (name) => () => Promise.reject(new Error(`ctx.builtin.${name} yok`));
  const face = ctx.face ?? {
    world: uniform(new THREE.Vector4(0, 0, 1, 1)),
    dim: uniform(0),
    soft: uniform(0),
  };
  return {
    renderer: ctx.renderer,
    nodes: {
      maskUV: b.maskUV,
      maskTex: b.maskTex,
      distTex: b.distTex,
      mask: b.mask,
      maskLo: b.maskLo,
      maskHi: b.maskHi,
      camAspect: camAspectNode,
      time: b.time,
    },
    faceU: face,
    layerOpacity: ctx.opacity,
    store: b.store,
    dist: b.dist,
    perlinTexture: b.perlin?.texture,
    perlinCPU: b.perlin?.cpu,
    loadTexture: builtin?.texture ? (url, repeat) => builtin.texture(url, { repeat: !!repeat }) : need('texture'),
    loadGLTF: builtin?.gltf ? (url) => builtin.gltf(url) : need('gltf'),
    maskThreshold: b.maskThreshold,
    camAspect,
    outAspect,
    maskToWorld: b.maskToWorld,
    maskDirToWorld: b.maskDirToWorld,
    snapToEdge: b.snapToEdge,
    faceContains: b.faceContains,
  };
}

/**
 * Eski efekt tanımını (`defaults/basic/advanced/ranges/create`) yeni operatör manifestine çevirir (ADR-0018 §7).
 *  - kind 'object', needs ['body']; params düz anahtarlar (legacyParams) + ilk sırada `source` (node, maskSource; efekte geçmez).
 *  - create(ctx): buildLegacyContext ile eski create çağrılır; setParams düz değerleri canlı params'a yazıp applyParams()'ı
 *    çağırır; light/objects/update/trigger/reset/stats/phase/dispose aynen geçer.
 * @param {object} effectManifest  eski EffectManifest
 * @param {{ ranges?: object, labels?: object, units?: object, skip?: string[], overrides?: object,
 *           name?: string, description?: string, tags?: string[], order?: number, category?: string }} [portConfig]
 *   ranges: { 'yol': [min, max, step] | {min,max,step} } (eksik aralık = hata); overrides: ParamSpec yamaları
 * @returns {import('../types.js').OperatorManifest}
 */
export function fromLegacyEffect(effectManifest, portConfig = {}) {
  const e = effectManifest;
  const legacy = legacyParams(e, portConfig);
  // `keys` yalnız eski efektin bildiği anahtarlar: `source` (F9b-4, K166) legacy params'a yazılmaz, efekti yeniden kurmaz.
  const keys = new Set(Object.keys(legacy));
  // Beden maskesi kaynağı (ADR-0027): ilk anahtar (Inspector sırası), varsayılan '' = Kamera bedeni, default yazılmaz.
  const params = { source: { type: 'node', accept: 'maskSource', label: 'Kaynak', group: 'temel' }, ...legacy };

  const wrap = (inst, frameAspect) => {
    const live = inst.params;
    const out = {
      objects: inst.objects ?? [],
      setParams(values, changed) {
        const has = (k) => !changed || (changed.has ? changed.has(k) : changed.includes(k));
        for (const k of Object.keys(values)) {
          if (keys.has(k) && has(k)) setPath(live, k, values[k]);
        }
        inst.applyParams?.();
      },
      update(frame) {
        inst.update?.({ ...frame, camAspect: frame.camAspect ?? frameAspect() });
      },
      dispose() {
        inst.dispose?.();
      },
    };
    if (inst.light) out.light = inst.light;
    if (isFn(inst.trigger)) out.trigger = () => inst.trigger();
    if (isFn(inst.reset)) out.reset = () => inst.reset();
    if (isFn(inst.stats)) out.stats = () => inst.stats();
    if (isFn(inst.phase)) out.phase = () => inst.phase();
    return out;
  };

  return {
    id: e.id,
    kind: 'object',
    name: portConfig.name ?? e.name,
    description: portConfig.description ?? e.description,
    tags: portConfig.tags ?? e.tags,
    ...(portConfig.category !== undefined ? { category: portConfig.category } : {}),
    order: portConfig.order ?? e.order,
    thumbnail: e.thumbnail,
    needs: ['body'],
    // Beden ışığı verir (tek gövde quad'ı): fx hedefi olamaz (ADR-0042 §6)
    bodyLight: true,
    params,
    create(ctx) {
      const legacyCtx = buildLegacyContext(ctx);
      const made = e.create(legacyCtx);
      return isThenable(made) ? made.then((inst) => wrap(inst, legacyCtx.camAspect)) : wrap(made, legacyCtx.camAspect);
    },
  };
}
