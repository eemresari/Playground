// files.js — proje ve otomatik kayıt dosya işlemleri (saf Node fs; Electron'suz → Vitest ile test edilir).
// Atomik yazım: aynı klasörde geçici dosya → fsync → rename (yarım yazılmış dosya kalmaz). Windows'ta rename hedefin
// üstüne yazarken antivirüs/indeksleyici EPERM/EBUSY verebilir: config'teki sınırlı yeniden deneme (ADR-0016, R9).
// fs işlevleri parametreyle değiştirilebilir (testte hata enjeksiyonu).
import * as nodeFs from 'node:fs';
import * as nodeFsp from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

let tmpCounter = 0;

/** Hedefle aynı klasörde benzersiz geçici dosya adı (rename aynı birimde kalsın). */
export function tempPathFor(file, pid = process.pid) {
  tmpCounter += 1;
  return join(dirname(file), `.${basename(file)}.${pid}-${Date.now().toString(36)}-${tmpCounter}.tmp`);
}

/** Yeniden denenebilir rename hatası mı (config: renameRetry.codes). */
export const isRetryable = (err, codes) => Boolean(err && codes.includes(err.code));

/** Eşzamanlı bekleme (yalnız eşzamanlı yazım yolunda, kısa süre). */
function sleepSync(ms) {
  if (ms > 0) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

const noRetry = { attempts: 1, delayMs: 0, codes: [] };

/**
 * Atomik yazım (eşzamansız). Başarısızlıkta geçici dosya silinir ve hata fırlatılır.
 * @param {string} file hedef yol
 * @param {string} text UTF-8 metin
 * @param {{ retry?: { attempts: number, delayMs: number, codes: string[] }, fsp?: object }} [opts]
 */
export async function writeAtomic(file, text, { retry = noRetry, fsp = nodeFsp } = {}) {
  const tmp = tempPathFor(file);
  try {
    const fh = await fsp.open(tmp, 'w');
    try {
      await fh.writeFile(text, 'utf8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    for (let i = 1; ; i++) {
      try {
        await fsp.rename(tmp, file);
        return;
      } catch (e) {
        if (i >= retry.attempts || !isRetryable(e, retry.codes)) throw e;
        await new Promise((r) => setTimeout(r, retry.delayMs));
      }
    }
  } catch (e) {
    await fsp.rm(tmp, { force: true }).catch(() => {});
    throw e;
  }
}

/**
 * Atomik yazım (eşzamanlı). Otomatik kayıt bunu kullanır: ana süreçte sıralı, kapanış boşaltmasıyla (sendSync)
 * yarışmaz (eski bir eşzamansız rename yenisinin üstüne yazamaz).
 */
export function writeAtomicSync(file, text, { retry = noRetry, fs = nodeFs } = {}) {
  const tmp = tempPathFor(file);
  try {
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, text, 'utf8');
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    renameSyncRetry(tmp, file, { retry, fs });
  } catch (e) {
    try {
      fs.rmSync(tmp, { force: true });
    } catch {
      /* geçici dosya zaten yok */
    }
    throw e;
  }
}

/** Eşzamanlı rename; yeniden denenebilir hatada (Windows EPERM/EBUSY) config'teki sınırla yeniden dener. */
export function renameSyncRetry(from, to, { retry = noRetry, fs = nodeFs } = {}) {
  for (let i = 1; ; i++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (e) {
      if (i >= retry.attempts || !isRetryable(e, retry.codes)) throw e;
      sleepSync(retry.delayMs);
    }
  }
}

/** Dosya adı için zaman damgası: 2026-12-01T22-00-00-000Z (Windows dosya adında ':' olmaz). */
export const stamp = (date) => date.toISOString().replace(/[:.]/g, '-');

/** Bozuk otomatik kayıt adı: otomatik-kayit.studyo → otomatik-kayit.bozuk-<zaman>.studyo (ADR-0016 §3). */
export function corruptName(fileName, date = new Date()) {
  const ext = extname(fileName);
  return `${basename(fileName, ext)}.bozuk-${stamp(date)}${ext}`;
}

/**
 * Bozuk otomatik kaydı saklar. Dosya diskte duruyorsa olduğu gibi yeniden adlandırılır (ham baytlar korunur, UTF-8
 * çözülemeyen içerik de); yoksa renderer'ın verdiği metin yazılır. Dönüş: saklanan dosyanın yolu.
 */
export function keepCorruptSync(file, text, { date = new Date(), retry = noRetry, fs = nodeFs } = {}) {
  const target = join(dirname(file), corruptName(basename(file), date));
  if (fs.existsSync(file)) {
    renameSyncRetry(file, target, { retry, fs });
    return target;
  }
  writeAtomicSync(target, text, { retry, fs });
  return target;
}

/**
 * Boyut sınırlı metin okuma. Yoksa `{ ok: true, text: null }`.
 * @returns {{ ok: true, text: string|null } | { ok: false, error: string }}
 */
export function readTextSync(file, maxBytes, { fs = nodeFs } = {}) {
  let st;
  try {
    st = fs.statSync(file);
  } catch (e) {
    if (e.code === 'ENOENT') return { ok: true, text: null };
    return { ok: false, error: `Dosya okunamadı: ${e.message}` };
  }
  if (!st.isFile()) return { ok: false, error: 'Bu bir dosya değil.' };
  if (st.size > maxBytes) return { ok: false, error: tooLarge(st.size, maxBytes) };
  try {
    return { ok: true, text: fs.readFileSync(file, 'utf8') };
  } catch (e) {
    return { ok: false, error: `Dosya okunamadı: ${e.message}` };
  }
}

/** Eşzamansız boyut sınırlı okuma (kullanıcının seçtiği dosya). */
export async function readText(file, maxBytes, { fsp = nodeFsp } = {}) {
  try {
    const st = await fsp.stat(file);
    if (!st.isFile()) return { ok: false, error: 'Bu bir dosya değil.' };
    if (st.size > maxBytes) return { ok: false, error: tooLarge(st.size, maxBytes) };
    return { ok: true, text: await fsp.readFile(file, 'utf8') };
  } catch (e) {
    if (e.code === 'ENOENT') return { ok: false, error: 'Dosya bulunamadı.' };
    return { ok: false, error: `Dosya okunamadı: ${e.message}` };
  }
}

const mb = (n) => (n / 1e6).toFixed(1).replace('.', ',');
const tooLarge = (size, max) => `Dosya çok büyük (${mb(size)} MB; sınır ${mb(max)} MB).`;
