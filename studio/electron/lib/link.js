// link.js — otomatik kayıt ↔ proje dosyası bağı (ADR-0036; saf Node fs, Electron'suz → Vitest ile test edilir).
// userData/projeler/otomatik-kayit.bag.json = { version: 1, path }. Bozuk/yanlış biçimli bağ "yok" sayılır (fırlatmaz).
// Yol yalnız ana süreçte kalır; renderer'a gitmez.
import * as nodeFs from 'node:fs';
import { isAbsolute } from 'node:path';
import { writeAtomicSync } from './files.js';

export const LINK_VERSION = 1;

/**
 * Bağdaki proje yolunu okur.
 * @param {string} linkFile bağ dosyasının yolu
 * @param {{ maxBytes?: number }} [opts] maxBytes: üst boyut (üretimde shell.files.linkMaxBytes; varsayılan yalnız saf kullanım için)
 * @returns {string|null} mutlak yol; dosya yok/bozuk/sürüm uyumsuz → null
 */
export function readLink(linkFile, { fs = nodeFs, maxBytes = 64 * 1024 } = {}) {
  try {
    const st = fs.statSync(linkFile);
    if (!st.isFile() || st.size > maxBytes) return null;
    const v = JSON.parse(fs.readFileSync(linkFile, 'utf8'));
    if (!v || typeof v !== 'object' || v.version !== LINK_VERSION) return null;
    if (typeof v.path !== 'string' || v.path === '' || !isAbsolute(v.path)) return null;
    return v.path;
  } catch {
    return null;
  }
}

/** Bağı atomik yazar. Hata fırlatır (çağıran yakalar; bağ yazılamaması projeyi bozmaz). */
export function writeLink(linkFile, projectPath, { retry, fs } = {}) {
  writeAtomicSync(linkFile, JSON.stringify({ version: LINK_VERSION, path: projectPath }), { retry, ...(fs ? { fs } : {}) });
}

/** Bağı siler. Yoksa sessiz; başka hata fırlatılmaz (false döner). @returns {boolean} silindi mi */
export function deleteLink(linkFile, { fs = nodeFs } = {}) {
  try {
    fs.unlinkSync(linkFile);
    return true;
  } catch {
    return false;
  }
}
