// asset-fixtures.js: F6b birim testleri için varlık fikstürleri. Üretilenler (PNG, düz GLB, sahte/bozuk dosyalar, proje
// dosyaları) bellekte deterministik üretilir (scripts/make-asset-fixtures.mjs buildGenerated; diske bağımlı değil);
// depodakiler (WebM, MP4, JPEG, WebP, Draco/Meshopt GLB) test/fixtures/assets/'ten okunur.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { buildGenerated } from '../../../scripts/make-asset-fixtures.mjs';
import { studioRoot } from './scan.js';

export const storedDir = join(studioRoot, 'test/fixtures/assets');

/** @type {Record<string, Buffer>} */
let cache = null;
/** Üretilen fikstürler { ad: Buffer } (ilk çağrıda bir kez üretilir). */
export function generated() {
  cache ??= Object.fromEntries(Object.entries(buildGenerated()).map(([k, v]) => [k, Buffer.isBuffer(v) ? v : Buffer.from(v, 'utf8')]));
  return cache;
}

/** Depodaki fikstür baytları. */
export const stored = (name) => readFileSync(join(storedDir, name));

/** Ad ne olursa olsun: önce üretilenlerde, sonra depodakilerde. */
export const fixture = (name) => (Object.hasOwn(generated(), name) ? generated()[name] : stored(name));

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** Buffer → Node File (tarayıcı File arayüzü: name, size, slice().arrayBuffer(), arrayBuffer()). */
export const fileOf = (name, buf, type = '') => new File([buf], name, { type });
