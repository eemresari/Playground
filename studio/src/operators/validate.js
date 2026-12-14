// validate.js: manifest denetimi (ADR-0018 §1). Saf JS (three/DOM yok), Node'da çalışır.
// Tek kaynak: manifestin `params` belirtimi. Sayılar operatörün config.js'inden gelir; burada sayı yok
// (varsayılan anahtar deseni ve ayrılmış anahtarlar registry.js'ten, config.js'ten, verilir).
// `asset` türü (ADR-0020 §7): `accept` varlık türlerinden biri (config `assets.kinds`), `default` YAZILMAZ (her zaman
// ''), `bindable` yok sayılır (bağlanamaz).
// `node` türü (F9b-4): `accept: 'maskSource'`, `default` YAZILMAZ (her zaman '' = Kamera bedeni), bağlanamaz.
// `maskSource: { asset }` beyanı: bu nesne başka düğümlerin beden maskesi kaynağı olabilir; `asset` aynı manifestteki
// `accept: 'image'` varlık parametresidir ve `edit` (`pos` + `size.h`) şarttır.
// `fx` türü (ADR-0030): `fx: { black: 'zero'|'halo'|'lifts', feedback?: boolean, gate?: <bool param anahtarı> }` zorunlu; `needs`, `edit`, `maskSource` yasak;
// platform parametresi `mix` (config `fxParams`) ve `opacity` operatörce tanımlanamaz; `fx` alanı başka türde yasak.
import { config } from '../config.js';

export const KINDS = ['object', 'signal', 'operator', 'fx'];
export const FX_BLACK = ['zero', 'halo', 'lifts'];
export const NEEDS = ['body', 'camera', 'audio', 'hand', 'pose', 'lyrics'];
export const GROUPS = ['temel', 'gelismis'];
/** Kütüphane kategorileri (ADR-0032; görünen sıra). Manifest `category` isteğe bağlıdır, varsa bunlardan biri olmalı. */
export const CATEGORIES = ['Stilize', 'Retro/Glitch', 'Geometri', 'Geri besleme', 'Renk', 'Işık', 'Visualizer', 'Simülasyon', 'Beden', 'Sinyal'];
const PARAM_TYPES = ['number', 'bool', 'color', 'enum', 'text', 'asset', 'node'];
export const NODE_ACCEPTS = ['maskSource'];
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const FALLBACK_KEY_PATTERN = '^[a-z][A-Za-z0-9_.]*$';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string' && v.length > 0;

/**
 * @param {unknown} spec
 * @param {string} where  hata iletisi öneki
 * @param {readonly string[]} assetKinds  `asset` için geçerli `accept` değerleri
 * @returns {string[]}
 */
function validateParam(spec, where, assetKinds) {
  const errs = [];
  if (!isObj(spec)) return [`${where}: belirtim nesne değil`];
  if (!PARAM_TYPES.includes(spec.type)) return [`${where}: geçersiz type (${String(spec.type)})`];
  if (!isStr(spec.label)) errs.push(`${where}: label (dize) gerekli`);
  if (spec.group !== undefined && !GROUPS.includes(spec.group)) errs.push(`${where}: group temel|gelismis olmalı`);
  switch (spec.type) {
    case 'number':
      if (!isNum(spec.min) || !isNum(spec.max)) errs.push(`${where}: min ve max sayı olmalı`);
      else if (!(spec.min < spec.max)) errs.push(`${where}: min < max olmalı`);
      if (!isNum(spec.default)) errs.push(`${where}: default sayı olmalı`);
      else if (isNum(spec.min) && isNum(spec.max) && (spec.default < spec.min || spec.default > spec.max))
        errs.push(`${where}: default [${spec.min}, ${spec.max}] aralığında değil`);
      if (spec.step !== undefined && !(isNum(spec.step) && spec.step > 0)) errs.push(`${where}: step > 0 olmalı`);
      if (spec.unit !== undefined && typeof spec.unit !== 'string') errs.push(`${where}: unit dize olmalı`);
      if (spec.bindable !== undefined && typeof spec.bindable !== 'boolean') errs.push(`${where}: bindable boolean olmalı`);
      break;
    case 'bool':
      if (typeof spec.default !== 'boolean') errs.push(`${where}: default boolean olmalı`);
      break;
    case 'color':
      if (typeof spec.default !== 'string' || !COLOR_RE.test(spec.default)) errs.push(`${where}: default #rrggbb olmalı`);
      break;
    case 'enum': {
      const opts = spec.options;
      if (!Array.isArray(opts) || opts.length === 0) {
        errs.push(`${where}: options boş olmayan dizi olmalı`);
        break;
      }
      const values = [];
      for (const o of opts) {
        if (!isObj(o) || !isStr(o.label) || !(typeof o.value === 'string' || isNum(o.value))) {
          errs.push(`${where}: her seçenek { value, label } olmalı`);
          break;
        }
        values.push(o.value);
      }
      if (new Set(values).size !== values.length) errs.push(`${where}: seçenek değerleri tekil olmalı`);
      if (!values.includes(spec.default)) errs.push(`${where}: default seçeneklerden biri olmalı`);
      break;
    }
    case 'text':
      if (!(Number.isInteger(spec.maxLength) && spec.maxLength > 0)) errs.push(`${where}: maxLength pozitif tamsayı olmalı`);
      if (typeof spec.default !== 'string') errs.push(`${where}: default dize olmalı`);
      else if (Number.isInteger(spec.maxLength) && spec.default.length > spec.maxLength)
        errs.push(`${where}: default maxLength'ten uzun`);
      break;
    case 'asset':
      if (!assetKinds.includes(spec.accept)) errs.push(`${where}: accept ${assetKinds.join('|')} olmalı`);
      if (Object.hasOwn(spec, 'default')) errs.push(`${where}: asset için default yazılmaz (her zaman '')`);
      break;
    case 'node':
      if (!NODE_ACCEPTS.includes(spec.accept)) errs.push(`${where}: accept ${NODE_ACCEPTS.join('|')} olmalı`);
      if (Object.hasOwn(spec, 'default')) errs.push(`${where}: node için default yazılmaz (her zaman '')`);
      break;
  }
  return errs;
}

const SIZE_KEYS = ['w', 'h', 's'];

/**
 * `edit` beyanı (ADR-0029 §4): `pos` iki anahtar, `rotation` (null | anahtar), `size` ({w?,h?} | {h} | {s} | {w}).
 * Başvurulan her anahtar manifestte var olan `number` parametre olmalı. Yoksa (undefined) çağrılmaz.
 * @param {unknown} edit
 * @param {unknown} params
 * @returns {string[]}
 */
function validateEdit(edit, params) {
  if (!isObj(edit)) return ['edit nesne olmalı'];
  const errs = [];
  const isNumParam = (k) => isStr(k) && isObj(params) && Object.hasOwn(params, k) && isObj(params[k]) && params[k].type === 'number';
  const need = (k, where) => {
    if (!isNumParam(k)) errs.push(`edit.${where}: var olan bir number parametre olmalı (${String(k)})`);
  };
  if (!Array.isArray(edit.pos) || edit.pos.length !== 2) errs.push('edit.pos iki anahtarlı dizi olmalı');
  else {
    edit.pos.forEach((k, i) => need(k, `pos[${i}]`));
    if (edit.pos[0] === edit.pos[1]) errs.push('edit.pos iki anahtarı farklı olmalı');
  }
  if (edit.rotation !== null && edit.rotation !== undefined) need(edit.rotation, 'rotation');
  if (!isObj(edit.size)) errs.push('edit.size nesne olmalı');
  else {
    const keys = Object.keys(edit.size);
    if (keys.length === 0 || keys.some((k) => !SIZE_KEYS.includes(k))) errs.push('edit.size { w?, h? } | { h } | { s } | { w } olmalı');
    else if (keys.includes('s') && keys.length > 1) errs.push('edit.size.s tek başına olmalı (w/h ile karışmaz)');
    else for (const k of keys) need(edit.size[k], `size.${k}`);
  }
  return errs;
}

/**
 * `maskSource` beyanı (F9b-4): `{ asset }`; `asset` manifestte var olan `accept: 'image'` varlık parametresi; `edit` beyanı
 * `pos` (iki anahtar) ve `size.h` taşımalı (görselin dünya dönüşümü bu iki beyandan okunur). Yoksa çağrılmaz.
 * @param {unknown} maskSource
 * @param {unknown} params
 * @param {unknown} edit
 * @returns {string[]}
 */
function validateMaskSource(maskSource, params, edit) {
  if (!isObj(maskSource)) return ['maskSource nesne olmalı'];
  const errs = [];
  for (const k of Object.keys(maskSource)) if (k !== 'asset') errs.push(`maskSource.${k}: bilinmeyen alan`);
  const a = maskSource.asset;
  const spec = isStr(a) && isObj(params) && Object.hasOwn(params, a) ? params[a] : undefined;
  if (!isObj(spec) || spec.type !== 'asset' || spec.accept !== 'image') {
    errs.push(`maskSource.asset: accept 'image' olan bir asset parametresi olmalı (${String(a)})`);
  }
  if (!isObj(edit) || !Array.isArray(edit.pos) || !isObj(edit.size) || !isStr(edit.size.h)) {
    errs.push('maskSource için edit (pos ve size.h) gerekli');
  }
  return errs;
}

/**
 * `fx` beyanı (ADR-0030 §1): `{ black, feedback?, gate? }`; başka alan yok. `gate`: manifest.params'ta `bool` bir parametrenin anahtarı;
 * parametre `false` iken halka zincire hiç girmez (F15c3, ör. palet `eslestir`).
 * @param {unknown} fx
 * @param {unknown} [params] manifest.params (gate anahtarının doğrulanması için)
 * @returns {string[]}
 */
function validateFx(fx, params) {
  if (!isObj(fx)) return ['fx kind için fx: { black } beyanı gerekli'];
  const errs = [];
  if (!FX_BLACK.includes(fx.black)) errs.push(`fx.black ${FX_BLACK.join('|')} olmalı`);
  if (fx.feedback !== undefined && typeof fx.feedback !== 'boolean') errs.push('fx.feedback boolean olmalı');
  if (fx.gate !== undefined) {
    if (typeof fx.gate !== 'string') errs.push('fx.gate dize (bool parametre anahtarı) olmalı');
    else if (!isObj(params) || !isObj(params[fx.gate]) || params[fx.gate].type !== 'bool') errs.push(`fx.gate: params.${fx.gate} bool bir parametre olmalı`);
  }
  for (const k of Object.keys(fx)) if (k !== 'black' && k !== 'feedback' && k !== 'gate') errs.push(`fx.${k}: bilinmeyen alan`);
  return errs;
}

/**
 * Manifesti denetler; hata iletilerini döner (boş dizi = geçerli). Fırlatmaz.
 * @param {unknown} manifest
 * @param {{ folder?: string, reservedKeys?: string[], fxReservedKeys?: string[], keyPattern?: string, assetKinds?: readonly string[] }} [opts]
 *   folder: klasör adı (id ile aynı olmalı); reservedKeys: platform parametreleri (ör. 'opacity'),
 *   operatör bunları tanımlayamaz; fxReservedKeys: yalnız `fx` türüne eklenen platform parametreleri (varsayılan config
 *   `fxParams` anahtarları, ör. 'mix'); `fx` türü `reservedKeys` ve object ortak parametrelerini de reddeder (`opacity` fx'te yasak); keyPattern: anahtar deseni (varsayılan ADR-0018 §1);
 *   assetKinds: `asset` belirtiminde geçerli `accept` değerleri (varsayılan config `assets.kinds`).
 * @returns {string[]}
 */
export function validateManifest(manifest, opts = {}) {
  if (!isObj(manifest)) return ['manifest nesne değil'];
  const { folder, reservedKeys = [], fxReservedKeys = Object.keys(config.fxParams ?? {}), keyPattern = FALLBACK_KEY_PATTERN, assetKinds = config.assets.kinds } = opts;
  const errs = [];
  const id = manifest.id;
  if (!isStr(id)) errs.push('id (dize) gerekli');
  else {
    if (folder !== undefined && id !== folder) errs.push(`id (${id}) klasör adıyla (${folder}) aynı olmalı`);
    if (id.startsWith('_')) errs.push('id "_" ile başlayamaz');
  }
  if (!KINDS.includes(manifest.kind)) errs.push(`kind ${KINDS.join('|')} olmalı`);
  if (!isStr(manifest.name)) errs.push('name (dize) gerekli');
  if (!isStr(manifest.description)) errs.push('description (dize) gerekli');
  if (manifest.tags !== undefined && !(Array.isArray(manifest.tags) && manifest.tags.every((t) => typeof t === 'string')))
    errs.push('tags dize dizisi olmalı');
  if (manifest.category !== undefined && !CATEGORIES.includes(manifest.category))
    errs.push(`category ${CATEGORIES.join('|')} olmalı`);
  if (manifest.order !== undefined && !isNum(manifest.order)) errs.push('order sayı olmalı');
  if (manifest.thumbnail !== undefined && typeof manifest.thumbnail !== 'string') errs.push('thumbnail dize olmalı');
  if (typeof manifest.create !== 'function') errs.push('create fonksiyon olmalı');
  if (manifest.needs !== undefined) {
    if (!Array.isArray(manifest.needs) || manifest.needs.some((n) => !NEEDS.includes(n)))
      errs.push(`needs ${NEEDS.join('|')} dizisi olmalı`);
  }

  const isFx = manifest.kind === 'fx';
  const reserved = isFx ? [...reservedKeys, ...Object.keys(config.objectParams ?? {}), ...fxReservedKeys] : reservedKeys;
  const keyRe = new RegExp(keyPattern);
  if (!isObj(manifest.params)) errs.push('params nesne olmalı');
  else {
    for (const key of Object.keys(manifest.params)) {
      if (!keyRe.test(key)) errs.push(`params.${key}: anahtar ${keyPattern} desenine uymuyor`);
      else if (reserved.includes(key)) errs.push(`params.${key}: platform parametresi, operatör tanımlayamaz`);
      errs.push(...validateParam(manifest.params[key], `params.${key}`, assetKinds));
    }
  }

  if (isFx) {
    errs.push(...validateFx(manifest.fx, manifest.params));
    for (const k of ['needs', 'edit', 'maskSource']) if (manifest[k] !== undefined) errs.push(`${k} fx için yasak (ADR-0030)`);
  } else if (manifest.fx !== undefined) errs.push('fx alanı yalnız kind: fx içindir');

  if (manifest.single !== undefined && typeof manifest.single !== 'boolean') errs.push('single true/false olmalı');
  if (manifest.bodyLight !== undefined) {
    if (typeof manifest.bodyLight !== 'boolean') errs.push('bodyLight true/false olmalı');
    else if (manifest.kind !== 'object') errs.push('bodyLight yalnız kind: object içindir (ADR-0042)');
  }

  if (manifest.edit !== undefined && !isFx) errs.push(...validateEdit(manifest.edit, manifest.params));
  if (manifest.maskSource !== undefined && !isFx) errs.push(...validateMaskSource(manifest.maskSource, manifest.params, manifest.edit));

  if (manifest.kind === 'signal') {
    if (!isObj(manifest.outputs) || Object.keys(manifest.outputs).length === 0) errs.push('signal için outputs gerekli');
    else {
      for (const [key, o] of Object.entries(manifest.outputs)) {
        if (!keyRe.test(key)) errs.push(`outputs.${key}: anahtar ${keyPattern} desenine uymuyor`);
        if (!isObj(o) || !isStr(o.label) || !isNum(o.min) || !isNum(o.max) || !(o.min < o.max))
          errs.push(`outputs.${key}: { label, min < max } gerekli`);
      }
    }
  } else if (manifest.outputs !== undefined) errs.push('outputs yalnız signal içindir');

  return errs;
}

/** validateManifest'in fırlatan sürümü. */
export function assertManifest(manifest, opts) {
  const errs = validateManifest(manifest, opts);
  if (errs.length) throw new Error(`Geçersiz operatör manifesti (${manifest?.id ?? '?'}): ${errs.join('; ')}`);
  return manifest;
}

/**
 * Manifestin varsayılan parametre değerleri (düz nesne, her çağrıda yeni). `asset` ve `node` için ''.
 * @param {{ params: Object<string, {type: string, default?: any}> }} manifest
 * @returns {Object<string, number|boolean|string>}
 */
export function paramDefaults(manifest) {
  const out = {};
  for (const [key, spec] of Object.entries(manifest.params)) out[key] = spec.type === 'asset' || spec.type === 'node' ? '' : spec.default;
  return out;
}
