// registry.js: operatör kütüphanesi. operators/<id>/index.js dosyaları derlemede otomatik toplanır; yeni operatör
// için klasör açmak yeterli (operators/README.md). "_" ile başlayan klasörler (_template, _legacy) atlanır.
// Her manifest açılışta validateManifest'ten geçer; geçersiz olan atlanır, konsola uyarı verilir ve
// `registryErrors`'a yazılır (uygulama sürer, birim testi bu listenin boş olmasını bekler).
// Bu modül operatör değil platform tarafıdır: config'ten ayrılmış anahtarları ve anahtar desenini okuyabilir.

import { config } from '../config.js';
import { validateManifest } from './validate.js';

export { validateManifest, assertManifest, paramDefaults } from './validate.js';

/** Platformun tüm object düğümlerine eklediği ortak parametre anahtarları (ADR-0017 §1: operatör tanımlayamaz). */
export const reservedParamKeys = Object.keys(config.objectParams);
/** Platformun her fx düğümüne eklediği ortak parametre anahtarları (ADR-0030 §1: `mix`; operatör tanımlayamaz). */
export const reservedFxParamKeys = Object.keys(config.fxParams ?? {});

/**
 * Modül haritasından (glob çıktısı biçimi: { './shape/index.js': { default: manifest } }) kayıt kurar.
 * Saf ve test edilebilir; glob'dan bağımsız.
 * @param {Record<string, { default?: any }>} modules
 * @param {{ reservedKeys?: string[], fxReservedKeys?: string[], keyPattern?: string, warn?: (msg: string) => void,
 *   thumbs?: Record<string, string> }} [opts]  thumbs: './<id>/thumb.webp' → url (glob `?url`); dosya yoksa operatörde `thumbUrl` olmaz
 * @returns {{ operators: Map<string, import('./types.js').OperatorManifest>,
 *             list: import('./types.js').OperatorManifest[], errors: { path: string, errors: string[] }[] }}
 */
export function collectOperators(modules, opts = {}) {
  const { reservedKeys = reservedParamKeys, fxReservedKeys = reservedFxParamKeys, keyPattern = config.project.paramKeyPattern, warn = console.warn, thumbs = {} } = opts;
  const found = [];
  const errors = [];
  for (const [path, mod] of Object.entries(modules)) {
    const folder = path.split('/')[1];
    if (folder.startsWith('_')) continue;
    const errs = validateManifest(mod?.default, { folder, reservedKeys, fxReservedKeys, keyPattern });
    if (errs.length) {
      errors.push({ path, errors: errs });
      warn(`[operatör] ${path} atlandı: ${errs.join('; ')}`);
      continue;
    }
    const thumbUrl = thumbs[`./${folder}/thumb.webp`];
    found.push({ tags: [], order: 100, ...mod.default, ...(thumbUrl ? { thumbUrl } : {}) });
  }
  found.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, 'tr'));
  const operators = new Map();
  for (const m of found) {
    if (operators.has(m.id)) {
      errors.push({ path: m.id, errors: ['yinelenen id'] });
      continue;
    }
    operators.set(m.id, m);
  }
  return { operators, list: [...operators.values()], errors };
}

const thumbs = import.meta.glob('./*/thumb.webp', { query: '?url', import: 'default', eager: true });
const built = collectOperators(import.meta.glob('./*/index.js', { eager: true }), { thumbs });

/** id → manifest (sıralı). `createRegistry`'ye (core/graph) main.js bunu verir. */
export const operators = built.operators;
/** Kütüphane sırasıyla manifest listesi. */
export const operatorList = built.list;
/** Keşifte reddedilen manifestler (boş olmalı). */
export const registryErrors = built.errors;
