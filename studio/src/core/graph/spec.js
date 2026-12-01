// spec.js: ParamSpec (ADR-0018 §1) → valibot şeması ve graph'ın operatör kaydı. Saf: three/DOM/platform yok.
//
// Parametre tanımı TEK KAYNAK: operatör manifestinin `params`'ı + platformun object düğümlerine eklediği ortak
// parametreler (config `objectParams`, F5: opacity). Dosya şeması, komut doğrulaması, varsayılanlar ve
// bağlanabilirlik buradaki girdiden okunur. Manifestlerin tam denetimi (`validateManifest`) operators/validate.js'te
// (T5); burada yalnız graph'ın dayandığı en küçük denetim yapılır, bozuk manifest "eksik operatör" sayılır.
import * as v from 'valibot';

export const KINDS = ['object', 'signal', 'operator'];
const PARAM_TYPES = ['number', 'bool', 'color', 'enum', 'text'];
export const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const REGISTRY = Symbol('graph.registry');

const isPlainObject = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/**
 * ParamSpec → değer şeması. Mesajlar Türkçe ve açık.
 * @param {import('../../operators/types.js').ParamSpec} spec
 */
export function paramSchema(spec) {
  switch (spec.type) {
    case 'number':
      return v.pipe(
        v.number('sayı olmalı'),
        v.finite('sonlu bir sayı olmalı'),
        v.minValue(spec.min, `en az ${spec.min} olmalı`),
        v.maxValue(spec.max, `en çok ${spec.max} olmalı`),
      );
    case 'bool':
      return v.boolean('true ya da false olmalı');
    case 'color':
      return v.pipe(v.string('renk metni olmalı'), v.regex(COLOR_PATTERN, 'renk #rrggbb biçiminde olmalı'));
    case 'enum': {
      const values = spec.options.map((o) => o.value);
      return v.picklist(values, `şunlardan biri olmalı: ${values.join(', ')}`);
    }
    case 'text':
      return v.pipe(
        v.string('metin olmalı'),
        v.maxLength(spec.maxLength, `en çok ${spec.maxLength} karakter olmalı`),
      );
    default:
      throw new TypeError(`bilinmeyen parametre türü: ${spec.type}`);
  }
}

/** Graph'ın dayandığı en küçük manifest denetimi; sorun varsa açıklama, yoksa null. */
function manifestProblem(manifest, type, reserved) {
  if (!isPlainObject(manifest)) return 'manifest nesne değil';
  if (manifest.id !== type) return `id (${manifest.id}) tür adıyla (${type}) aynı değil`;
  if (!KINDS.includes(manifest.kind)) return `geçersiz kind: ${manifest.kind}`;
  if (!isPlainObject(manifest.params)) return 'params nesne değil';
  for (const [key, spec] of Object.entries(manifest.params)) {
    if (key in Object.prototype) return `params.${key}: ayrılmış ad`;
    if (manifest.kind === 'object' && Object.hasOwn(reserved, key)) return `params.${key}: platform parametresi`;
    if (!isPlainObject(spec) || !PARAM_TYPES.includes(spec.type)) return `params.${key}: geçersiz belirtim`;
    if (spec.type === 'enum' && !(Array.isArray(spec.options) && spec.options.length > 0)) return `params.${key}: options yok`;
  }
  if (manifest.kind === 'signal' && !isPlainObject(manifest.outputs)) return 'signal için outputs yok';
  return null;
}

/** Tür başına derlenmiş girdi: etkin belirtimler (manifest sırası + platform), şemalar, varsayılanlar. */
function buildEntry(manifest, config) {
  const reserved = config.objectParams ?? {};
  const problem = manifestProblem(manifest, manifest?.id, reserved);
  if (problem) {
    console.warn(`[graph] operatör "${manifest?.id}" kullanılamaz: ${problem}`);
    return null;
  }
  const specEntries = Object.entries(manifest.params);
  if (manifest.kind === 'object') specEntries.push(...Object.entries(reserved));
  const specs = Object.freeze(Object.fromEntries(specEntries));
  const keys = Object.freeze(specEntries.map(([key]) => key));
  const paramSchemas = Object.fromEntries(specEntries.map(([key, spec]) => [key, paramSchema(spec)]));
  const outputs = Object.freeze({ ...(manifest.outputs ?? {}) });
  return Object.freeze({
    type: manifest.id,
    kind: manifest.kind,
    name: manifest.name,
    manifest,
    specs,
    keys,
    outputs,
    paramSchemas,
    /** Varsayılan parametreler, belirtim sırasıyla (her çağrıda yeni nesne). */
    defaults: () => Object.fromEntries(specEntries.map(([key, spec]) => [key, spec.default])),
  });
}

/**
 * Graph'ın operatör kaydı. Kaynak: `Map<id, manifest>` (operators/registry.js `operators`), manifest dizisi,
 * `{ get(id) }` arayüzlü nesne ya da `{ [id]: manifest }`. Zaten kayıtsa aynen döner.
 * @param {*} source
 * @param {{ config: object }} opts
 * @returns {{ get(type: string): object|undefined, has(type: string): boolean, entry(type: string): object|undefined,
 *   specs(type: string): object|undefined, list(): object[], config: object }}
 */
export function createRegistry(source, { config }) {
  if (source && source[REGISTRY] && source.config === config) return source;
  let lookup;
  let all = () => [];
  if (source == null) {
    lookup = () => undefined;
  } else if (Array.isArray(source)) {
    const map = new Map();
    for (const m of source) {
      if (map.has(m?.id)) throw new Error(`yinelenen operatör: ${m?.id}`);
      map.set(m?.id, m);
    }
    lookup = (type) => map.get(type);
    all = () => [...map.values()];
  } else if (source[REGISTRY]) {
    lookup = (type) => source.get(type);
    all = () => source.list();
  } else if (typeof source.get === 'function') {
    lookup = (type) => source.get(type);
    if (typeof source.values === 'function') all = () => [...source.values()];
  } else if (isPlainObject(source)) {
    lookup = (type) => (Object.hasOwn(source, type) ? source[type] : undefined);
    all = () => Object.values(source);
  } else {
    throw new TypeError('registry: Map, dizi ya da { get } bekleniyordu');
  }

  const cache = new Map();
  const entry = (type) => {
    if (typeof type !== 'string') return undefined;
    if (!cache.has(type)) {
      const manifest = lookup(type);
      // Sahte/düz kaynakta `constructor` gibi kalıtılan değerler manifest sayılmaz: id eşleşmeli
      cache.set(type, isPlainObject(manifest) && manifest.id === type ? buildEntry(manifest, config) : null);
    }
    return cache.get(type) ?? undefined;
  };

  return Object.freeze({
    [REGISTRY]: true,
    config,
    entry,
    get: (type) => entry(type)?.manifest,
    has: (type) => entry(type) !== undefined,
    specs: (type) => entry(type)?.specs,
    list: () => all().filter((m) => entry(m?.id) !== undefined),
  });
}
