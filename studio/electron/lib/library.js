// library.js — proje kütüphanesi (ADR-0039) saf yardımcıları: çakışmayan ad üretimi ve "dosya kütüphane içinde mi".
// Electron'suz (Vitest). Platforma özel kabuk komutu yok; yalnız node:path / node:fs.
import * as nodeFs from 'node:fs';
import { extname, posix, win32 } from 'node:path';
import { shell } from '../config.js';
import { sanitizeFileName } from './ipcRules.js';
import { pathKey } from './recent.js';

/** Karşılaştırma biçimi: NFC + küçük harf (macOS APFS/Windows NTFS büyük/küçük harf duyarsız; HFS+ NFD). */
const norm = (name) => name.normalize('NFC').toLowerCase();

/**
 * Dizindeki `.ext` dosyalarının adları (uzantısız) — `norm` biçiminde Set. Dizin yoksa/okunamazsa boş Set.
 * @param {string} dir
 * @param {string} ext uzantı, noktasız ('studyo')
 * @param {object} [fs]
 * @returns {Set<string>}
 */
export function existingNamesIn(dir, ext, fs = nodeFs) {
  const out = new Set();
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return out;
  }
  const dotExt = `.${ext}`.toLowerCase();
  for (const n of names) {
    if (extname(n).toLowerCase() === dotExt) out.add(norm(n.slice(0, -dotExt.length)));
  }
  return out;
}

/**
 * Çakışmayan proje adı (uzantısız).
 * - `numbered: true`  → "<base> N", en küçük boş N ≥ 1 (Yeni boş proje: "Boş proje 1").
 * - `numbered: false` → önce "<base>", çakışırsa "<base> 2", "<base> 3"… (kaydederken önerilen ad).
 * `exists(name)` aday adı `norm` biçiminde (NFC + küçük harf, uzantısız) alır → büyük/küçük harf duyarsız karşılaştırma
 * çağıranın Set'iyle (`existingNamesIn`) yapılır. Ad `sanitizeFileName`'den geçer; uzunluk sınırı sıra ekini de kapsar
 * (taban kısalır, ek korunur).
 * @param {(name: string) => boolean} exists
 * @param {string} base
 * @param {{ numbered?: boolean, defaultName?: string, maxLength?: number }} [o]
 * @returns {string}
 */
export function uniqueName(exists, base, { numbered = false, defaultName = shell.files.defaultName, maxLength = shell.files.nameMaxLength } = {}) {
  const clean = sanitizeFileName(base, { defaultName, maxLength });
  const withSuffix = (n) => {
    const suffix = ` ${n}`;
    const head = [...clean].slice(0, Math.max(1, maxLength - suffix.length)).join('').trimEnd();
    return `${head}${suffix}`;
  };
  if (!numbered && !exists(norm(clean))) return clean;
  for (let n = numbered ? 1 : 2; ; n++) {
    const cand = withSuffix(n);
    if (!exists(norm(cand))) return cand;
  }
}

/**
 * `file` doğrudan `dir` içinde mi (alt klasör ve dışarısı hayır)? Windows'ta büyük/küçük harf duyarsız.
 * @param {string} file
 * @param {string} dir
 * @param {string} [platform]
 */
export function inLibrary(file, dir, platform = process.platform) {
  if (typeof file !== 'string' || typeof dir !== 'string' || !file || !dir) return false;
  const p = platform === 'win32' ? win32 : posix; // platforma göre yol kuralı (testte sahte platform da çalışsın)
  const rel = p.relative(p.resolve(pathKey(dir, platform)), p.resolve(pathKey(file, platform)));
  return rel !== '' && !rel.startsWith('..') && !p.isAbsolute(rel) && !/[\\/]/.test(rel);
}
