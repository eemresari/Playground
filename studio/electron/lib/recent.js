// recent.js — son projeler listesi (ADR-0034 §6). Saf mantık + küçük dosya okuma/yazma (Electron'suz → Vitest).
// Kayıt: { path, name, tur, at }. Liste en yeni başta; aynı yol tekrar eklenince en üste taşınır; en çok `max` kayıt.
import * as nodeFs from 'node:fs';
import { dirname } from 'node:path';
import { writeAtomicSync } from './files.js';

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Yol karşılaştırma anahtarı (Windows'ta büyük/küçük harf duyarsız). */
export const pathKey = (p, platform = process.platform) => (platform === 'win32' ? p.toLowerCase() : p);

/**
 * Proje metninin `meta`'sından ad ve tür (güvenli parse; hata → boş ad, 'bos').
 * @param {unknown} text
 * @param {string[]} turler izinli türler (tür yoksa/geçersizse 'bos')
 * @param {number} nameMax
 * @returns {{ name: string, tur: string }}
 */
export function parseMeta(text, turler, nameMax = 200) {
  let meta = null;
  try {
    const data = JSON.parse(typeof text === 'string' ? text : '');
    meta = isObj(data) && isObj(data.meta) ? data.meta : null;
  } catch {
    meta = null;
  }
  const name = typeof meta?.name === 'string' ? [...meta.name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim()].slice(0, nameMax).join('') : '';
  const tur = typeof meta?.tur === 'string' && turler.includes(meta.tur) ? meta.tur : 'bos';
  return { name, tur };
}

/** Listeye kayıt ekler: aynı yol varsa kaldırılıp en üste konur; `max` ile kesilir. Girdi değişmez. */
export function addRecent(list, entry, max, platform = process.platform) {
  const key = pathKey(entry.path, platform);
  const rest = list.filter((e) => pathKey(e.path, platform) !== key);
  return [entry, ...rest].slice(0, max);
}

/**
 * Yeniden adlandırma: eski yolun girdisi çıkar, aynı `at`/`tur` ile yeni yol + ad en üste değil AYNI sıraya konur.
 * Eski yol listede yoksa liste aynen döner. Girdi değişmez.
 */
export function renameRecent(list, oldPath, newPath, name, platform = process.platform) {
  const oldKey = pathKey(oldPath, platform);
  const newKey = pathKey(newPath, platform);
  const old = list.find((e) => pathKey(e.path, platform) === oldKey);
  if (!old) return list;
  const out = [];
  for (const e of list) {
    const k = pathKey(e.path, platform);
    if (k === oldKey) out.push({ ...e, path: newPath, name });
    else if (k !== newKey) out.push(e); // yeni yolda önceden girdi varsa tekrar olmasın
  }
  return out;
}

/** Var olmayan dosyaları düşürür (`exists(path) → boolean`). */
export const pruneRecent = (list, exists) => list.filter((e) => exists(e.path));

/**
 * Dosya içeriğinden liste. Bozuk JSON / beklenmeyen biçim → boş liste ve `warn` true. Geçersiz kayıtlar atılır.
 * @param {string|null} raw
 * @param {string[]} turler
 * @returns {{ list: Array<{path,name,tur,at}>, warn: boolean }}
 */
export function parseRecent(raw, turler) {
  if (raw === null || raw === undefined) return { list: [], warn: false };
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { list: [], warn: true };
  }
  if (!Array.isArray(data)) return { list: [], warn: true };
  const list = [];
  for (const e of data) {
    if (!isObj(e) || typeof e.path !== 'string' || e.path === '') continue;
    list.push({
      path: e.path,
      name: typeof e.name === 'string' ? e.name : '',
      tur: typeof e.tur === 'string' && turler.includes(e.tur) ? e.tur : 'bos',
      at: Number.isFinite(e.at) ? e.at : 0,
    });
  }
  return { list, warn: false };
}

/**
 * Listeyi diskten okur; var olmayan dosyalar düşer.
 * @param {string} file son-projeler.json
 * @param {{ turler: string[], max: number, fs?: object, log?: (m: string) => void }} o
 */
export function readRecent(file, { turler, max, fs = nodeFs, log = () => {} }) {
  let raw = null;
  try {
    raw = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') log(`uyarı: son projeler okunamadı: ${e.message}`);
  }
  const { list, warn } = parseRecent(raw, turler);
  if (warn) log('uyarı: son-projeler.json bozuk, boş liste kullanılıyor');
  return pruneRecent(list.slice(0, max), (p) => fs.existsSync(p)); // önce kes: şişirilmiş dosyada sınırsız disk erişimi yok
}

/** Kaydı ekleyip yazar (atomik). Başarısızlık projeyi bozmaz: hata log'a düşer, dönüş yeni liste. */
export function recordRecent(file, entry, { turler, max, retry, fs = nodeFs, log = () => {} }) {
  const list = addRecent(readRecent(file, { turler, max, fs, log }), entry, max);
  try {
    fs.mkdirSync(dirname(file), { recursive: true });
    writeAtomicSync(file, JSON.stringify(list), { retry, fs });
  } catch (e) {
    log(`uyarı: son projeler yazılamadı: ${e.message}`);
  }
  return list;
}

/** Listedeki `oldPath` girdisini yeni yol + adla değiştirip yazar (atomik; hata projeyi bozmaz). Dönüş: yeni liste. */
export function renameRecentFile(file, oldPath, newPath, name, { turler, max, retry, fs = nodeFs, log = () => {} }) {
  // Eski yol çağrı sırasında diskte olmayabilir (dosya zaten yeniden adlandırıldı): budamadan oku.
  const list = renameRecent(readRecent(file, { turler, max, fs: { ...fs, existsSync: () => true }, log }), oldPath, newPath, name);
  try {
    fs.mkdirSync(dirname(file), { recursive: true });
    writeAtomicSync(file, JSON.stringify(list), { retry, fs });
  } catch (e) {
    log(`uyarı: son projeler yazılamadı: ${e.message}`);
  }
  return list;
}
