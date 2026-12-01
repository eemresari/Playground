// assets.js — varlık deposu (ADR-0020 §2): userData/varliklar/<sha256>.<uzantı>, içerik adresli, salt ekleme.
// Yalnız node:* + src/config.js (ADR-0016 §2; U-STR-9). Electron'u içe aktarmaz → Vitest ile gerçek ya da sahte fs'le
// test edilir. fs (promises), rastgele kimlik ve bekleme parametreyle değiştirilebilir.
// İçe aktarma oturumu: begin (beyan: tür, ad, boyut; tür sınırı) → chunk* (geçici dosyaya yazım + artımlı sha256;
// sayılan bayt beyanı aşarsa iptal) → end (imza ve tür denetimi, `rename` + yeniden deneme, tekilleştirme) | abort.
// Hata: AssetFailure { code: 'unsupported'|'too-large'|'busy'|'io', message } (Türkçe, config iletileri).
// Renderer hiçbir yönde dosya yolu görmez: dönen künye { id, kind, name, mime, bytes }.
import { createHash, randomBytes } from 'node:crypto';
import * as nodeFsp from 'node:fs/promises';
import { join } from 'node:path';
import { config as appConfig } from '../../src/config.js';

// --- İmza eşleştirici (ikinci kopya; core/assets/sniff.js ile aynı veri ve aynı sonuç, U-ASSET-3) ------------------

const hexCache = new Map();

/** '89504e47' → bayt dizisi (önbellekli); geçersiz onaltılık → null. */
function hexBytes(hex) {
  let out = hexCache.get(hex);
  if (out !== undefined) return out;
  out = null;
  if (typeof hex === 'string' && hex.length > 0 && hex.length % 2 === 0 && /^[0-9a-fA-F]+$/.test(hex)) {
    out = [];
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
  }
  hexCache.set(hex, out);
  return out;
}

function matchOne(bytes, m) {
  const offset = m?.offset;
  if (!Number.isInteger(offset) || offset < 0) return false;
  if (typeof m.hex === 'string') {
    const want = hexBytes(m.hex);
    if (!want || bytes.length < offset + want.length) return false;
    for (let i = 0; i < want.length; i++) if (bytes[offset + i] !== want[i]) return false;
    return true;
  }
  if (typeof m.u32le === 'number') {
    if (bytes.length < offset + 4) return false;
    const v = (bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16) | (bytes[offset + 3] << 24)) >>> 0;
    return v === m.u32le;
  }
  return false; // bilinmeyen eşleştirici: güvenli tarafta kal
}

function brandAt(bytes, offset) {
  if (!Number.isInteger(offset) || offset < 0 || bytes.length < offset + 4) return null;
  return String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3]);
}

/**
 * İçerik imzası → { kind, mime, ext } | null. Tablo sırasıyla ilk eşleşen; `excludeBrands` markası okunamıyorsa
 * (kısa girdi) ya da listedeyse imza eşleşmez.
 * @param {Uint8Array} bytes dosyanın ilk baytları (config.assets.sniffBytes)
 * @param {object[]} signatures config.assets.signatures
 */
export function sniff(bytes, signatures) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0 || !Array.isArray(signatures)) return null;
  for (const sig of signatures) {
    if (!sig || !Array.isArray(sig.match) || sig.match.length === 0) continue;
    if (!sig.match.every((m) => matchOne(bytes, m))) continue;
    const ex = sig.excludeBrands;
    if (ex) {
      const brand = brandAt(bytes, ex.offset);
      if (brand === null || ex.list.includes(brand)) continue;
    }
    return { kind: sig.kind, mime: sig.mime, ext: sig.ext };
  }
  return null;
}

// --- Yardımcılar --------------------------------------------------------------------------------------------------

/** Depodaki dosya adı deseni: <64 hex>.<imza tablosundaki uzantılardan biri>. */
export function storeFilePattern(signatures = appConfig.assets.signatures) {
  const exts = [...new Set(signatures.map((s) => s.ext))].join('|');
  return new RegExp(`^([0-9a-f]{64})\\.(${exts})$`);
}

/** Uzantı → MIME (imza tablosundan). */
export function mimeByExt(signatures = appConfig.assets.signatures) {
  return Object.fromEntries(signatures.map((s) => [s.ext, s.mime]));
}

/** Görünen ad: yalnız son yol bileşeni, denetim karakterleri atılır, kod noktasıyla kırpılır; boşsa 'adsız'. */
export function cleanName(name, maxLength = appConfig.assets.nameMaxLength) {
  const raw = typeof name === 'string' ? name : '';
  const last = raw.split(/[\\/]/).pop() ?? '';
  // Denetim karakterleri (C0, DEL, C1) ve yön denetimi biçim karakterleri (core/assets sanitizeName ile aynı küme)
  // eslint-disable-next-line no-control-regex
  const clean = last.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim();
  const s = [...clean].slice(0, maxLength).join('').trim();
  return s || 'adsız';
}

/** Türkçe bayt metni, 1000 tabanlı (core/assets formatBytes ile aynı): "482 KB", "1,2 MB", "2 GB". */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '?';
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = -1;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit++;
  }
  let rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  if (rounded >= 1000 && unit < units.length - 1) {
    unit++;
    rounded = Math.round((rounded / 1000) * 10) / 10;
  }
  return `${String(rounded).replace('.', ',')} ${units[unit]}`;
}

/** Varlık hatası (IPC'de { ok: false, code, error } olur). */
export class AssetFailure extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AssetFailure';
    this.code = code;
  }
}

/**
 * Config iletisinden AssetFailure. Tüm yer tutucular doldurulur ({kind} {limit} {name} {size}); bilinmeyen tür →
 * 'Dosya', ad yoksa 'adsız' (ileti hiçbir zaman ham `{…}` taşımaz). Renderer koda göre iletiyi yeniden kurar; bu
 * metin günlük ve yedek içindir.
 */
function failure(code, cfg, { kind, limit, name, size } = {}) {
  const key = code === 'unsupported' && kind && cfg.messages?.[`unsupported.${kind}`] ? `unsupported.${kind}` : code;
  const tpl = cfg.messages?.[key] ?? cfg.messages?.io ?? code;
  const values = {
    kind: (kind && cfg.kindLabels?.[kind]) || 'Dosya',
    limit: limit === undefined ? '' : code === 'too-large' ? formatBytes(limit) : String(limit),
    name: typeof name === 'string' && name ? name : 'adsız',
    size: typeof size === 'number' ? formatBytes(size) : '',
  };
  return new AssetFailure(code, tpl.replace(/\{(kind|limit|name|size)\}/g, (_, k) => values[k]));
}

const isRetryable = (e, codes) => Boolean(e && codes.includes(e.code));
const defaultSleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Varlık deposu + içe aktarma oturumları.
 * @param {object} deps
 * @param {string} deps.root depo klasörü (userData/varliklar)
 * @param {string} deps.tempDir geçici klasör adı (root altında; '.gecici')
 * @param {object} [deps.cfg] src/config.js assets
 * @param {{ attempts: number, delayMs: number, codes: string[], backoff?: number, maxDelayMs?: number }} [deps.retry]
 *   rename yeniden denemesi (Windows antivirüs EPERM/EBUSY): i. bekleme = min(delayMs × backoff^(i-1), maxDelayMs)
 * @param {number} [deps.idleMs] oturum bu kadar ms parça almazsa iptal (0: kapalı)
 * @param {{ set: (fn: () => void, ms: number) => any, clear: (t: any) => void }} [deps.timers] saat (testte sahte)
 * @param {object} [deps.fsp] node:fs/promises benzeri
 * @param {() => string} [deps.random] oturum/geçici dosya kimliği
 * @param {(ms: number) => Promise<void>} [deps.sleep]
 */
export function createAssetStore({
  root,
  tempDir = '.gecici',
  cfg = appConfig.assets,
  retry = { attempts: 1, delayMs: 0, codes: [] },
  fsp = nodeFsp,
  random = () => randomBytes(16).toString('hex'),
  sleep = defaultSleep,
  idleMs = 0,
  timers = {
    set: (fn, ms) => {
      const t = setTimeout(fn, ms);
      t.unref?.();
      return t;
    },
    clear: (t) => clearTimeout(t),
  },
}) {
  const tmpRoot = join(root, tempDir);
  const pattern = storeFilePattern(cfg.signatures);
  const mimes = mimeByExt(cfg.signatures);
  const idRe = new RegExp(cfg.idPattern);
  /** @type {Map<string, { file: string, mime: string, bytes: number }>} */
  const index = new Map();
  /** @type {Map<string, object>} oturum kimliği → oturum */
  const sessions = new Map();

  async function ensureDirs() {
    await fsp.mkdir(tmpRoot, { recursive: true });
  }

  /** Açılış: klasörleri kurar, .gecici/'yi boşaltır, depoyu tarar (yalnız <64 hex>.<izinli uzantı>). */
  async function init() {
    await fsp.rm(tmpRoot, { recursive: true, force: true });
    await ensureDirs();
    index.clear();
    const names = await fsp.readdir(root);
    for (const name of names) {
      const m = pattern.exec(name);
      if (!m) continue;
      const file = join(root, name);
      try {
        const st = await fsp.stat(file);
        if (!st.isFile() || st.size <= 0) continue;
        if (!index.has(m[1])) index.set(m[1], { file, mime: mimes[m[2]], bytes: st.size });
      } catch {
        /* tarama sırasında silinmiş */
      }
    }
    return index.size;
  }

  /** Kimlik → { file, mime, bytes } | null (protokol işleyicisi kullanır). */
  const lookup = (id) => (typeof id === 'string' && idRe.test(id) ? index.get(id) ?? null : null);

  /** Dizinde bulunan kimlikler (girdi sırasıyla, yinelenensiz; diske bakmaz). */
  const has = (ids) => [...new Set(ids)].filter((id) => lookup(id) !== null);

  /**
   * Diskte gerçekten bulunan kimlikler: dizindekiler `stat` ile doğrulanır, silinmiş/boşalmış dosya dizinden düşer
   * (kullanıcı depodan dosya silerse eksik uyarısı gelsin; protokol de 404 versin). IPC assetHas bunu kullanır.
   * @returns {Promise<string[]>}
   */
  async function check(ids) {
    const list = has(ids);
    const alive = await Promise.all(
      list.map(async (id) => {
        const e = index.get(id);
        try {
          const st = await fsp.stat(e.file);
          if (st.isFile() && st.size > 0) return true;
        } catch {
          /* silinmiş */
        }
        if (index.get(id) === e) index.delete(id);
        return false;
      }),
    );
    return list.filter((_, i) => alive[i]);
  }

  function session(id, owner) {
    const s = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!s || s.owner !== owner) throw failure('io', cfg);
    return s;
  }

  /** Boşta kalma süresi: her parça yeniden kurar; dolarsa oturum iptal (geçici silinir). */
  function touch(s) {
    if (!idleMs) return;
    if (s.timer) timers.clear(s.timer);
    s.timer = timers.set(() => {
      s.timer = null;
      if (sessions.get(s.id) === s) serial(s, () => discard(s)).catch(() => {});
    }, idleMs);
  }

  async function discard(s) {
    if (s.timer) timers.clear(s.timer);
    s.timer = null;
    sessions.delete(s.id);
    s.closed = true;
    await s.fh?.close().catch(() => {});
    s.fh = null;
    await fsp.rm(s.tmp, { force: true }).catch(() => {});
  }

  /**
   * @param {{ kind: string, name: string, bytes: number }} decl beyan; `kind` beklenen tür (accept)
   * @param {unknown} owner oturum sahibi (webContents.id)
   * @returns {Promise<{ session: string }>}
   */
  async function begin(decl, owner) {
    const d = decl && typeof decl === 'object' ? decl : {};
    const kind = d.kind;
    const name = cleanName(d.name, cfg.nameMaxLength);
    if (typeof kind !== 'string' || !cfg.kinds.includes(kind)) throw failure('unsupported', cfg, { name });
    const limit = cfg.maxBytes[kind];
    if (!Number.isSafeInteger(d.bytes) || d.bytes <= 0) throw failure('io', cfg, { kind, name });
    if (d.bytes > limit) throw failure('too-large', cfg, { kind, limit, name });
    if (sessions.size >= cfg.maxSessions) throw failure('busy', cfg, { kind, name });
    const id = random();
    const tmp = join(tmpRoot, id);
    const s = { id, owner, kind, name, declared: d.bytes, count: 0, tmp, fh: null,
      hash: createHash('sha256'), head: new Uint8Array(cfg.sniffBytes), headLen: 0, queue: Promise.resolve(), closed: false,
      timer: null };
    sessions.set(id, s); // oturum sınırı open beklenirken de sayılsın
    touch(s);
    try {
      await ensureDirs();
      s.fh = await fsp.open(tmp, 'w');
    } catch {
      await discard(s);
      throw failure('io', cfg);
    }
    return { session: id };
  }

  /** Parçalar oturum başına sırayla işlenir (renderer beklemese de). */
  function serial(s, fn) {
    const run = s.queue.then(fn);
    s.queue = run.catch(() => {});
    return run;
  }

  /**
   * @param {string} id oturum
   * @param {Uint8Array} data parça (≤ chunkBytes)
   * @returns {Promise<{ received: number }>}
   */
  async function chunk(id, data, owner) {
    const s = session(id, owner);
    if (!(data instanceof Uint8Array) || data.byteLength === 0 || data.byteLength > cfg.chunkBytes) {
      await discard(s);
      throw failure('io', cfg);
    }
    touch(s);
    return serial(s, async () => {
      if (s.closed) throw failure('io', cfg);
      if (s.count + data.byteLength > s.declared) {
        await discard(s);
        throw failure('too-large', cfg, { kind: s.kind, limit: cfg.maxBytes[s.kind] });
      }
      if (s.headLen < s.head.length) {
        const n = Math.min(s.head.length - s.headLen, data.byteLength);
        s.head.set(data.subarray(0, n), s.headLen);
        s.headLen += n;
      }
      try {
        let off = 0;
        while (off < data.byteLength) {
          const { bytesWritten } = await s.fh.write(data, off, data.byteLength - off);
          off += bytesWritten;
        }
      } catch {
        await discard(s);
        throw failure('io', cfg);
      }
      s.hash.update(data);
      s.count += data.byteLength;
      touch(s);
      return { received: s.count };
    });
  }

  async function renameRetry(from, to) {
    for (let i = 1; ; i++) {
      try {
        await fsp.rename(from, to);
        return;
      } catch (e) {
        if (i >= retry.attempts || !isRetryable(e, retry.codes)) throw e;
        const d = retry.delayMs * (retry.backoff ?? 1) ** (i - 1);
        await sleep(Math.round(Math.min(d, retry.maxDelayMs ?? d)));
      }
    }
  }

  async function exists(file) {
    try {
      await fsp.stat(file);
      return true;
    } catch {
      return false;
    }
  }

  /** Hedef aynı boyutta bir dosya olarak var mı (tekilleştirme yarışı: başka oturum/süreç aynı içeriği yazdı). */
  async function sameSize(file, bytes) {
    try {
      const st = await fsp.stat(file);
      return st.isFile() && st.size === bytes;
    } catch {
      return false;
    }
  }

  /** @returns {Promise<{ id, kind, name, mime, bytes }>} */
  async function end(id, owner) {
    const s = session(id, owner);
    if (s.timer) timers.clear(s.timer); // sonlandırma (sync + rename) boşta sayılmaz
    s.timer = null;
    return serial(s, async () => {
      if (s.closed) throw failure('io', cfg);
      if (s.count !== s.declared) {
        await discard(s);
        throw failure('io', cfg);
      }
      const found = sniff(s.head.subarray(0, s.headLen), cfg.signatures);
      if (!found || found.kind !== s.kind) {
        await discard(s);
        throw failure('unsupported', cfg, { kind: s.kind, name: s.name });
      }
      const sha = s.hash.digest('hex');
      try {
        await s.fh.sync?.();
        await s.fh.close();
        s.fh = null;
        const target = join(root, `${sha}.${found.ext}`);
        if (index.has(sha) || (await exists(target))) {
          await fsp.rm(s.tmp, { force: true }); // tekilleştirme: aynı içerik zaten depoda
        } else {
          try {
            await renameRetry(s.tmp, target);
          } catch (e) {
            // Yarış: rename başarısız ama hedef aynı boyutla var → aynı içerik (ad = sha256), tekilleştirme say
            if (!(await sameSize(target, s.count))) throw e;
            await fsp.rm(s.tmp, { force: true }).catch(() => {});
          }
        }
        if (!index.has(sha)) index.set(sha, { file: target, mime: found.mime, bytes: s.count });
      } catch {
        await discard(s);
        throw failure('io', cfg);
      }
      sessions.delete(s.id);
      s.closed = true;
      return { id: sha, kind: found.kind, name: s.name, mime: found.mime, bytes: s.count };
    });
  }

  /** Oturumu iptal eder (bilinmeyen oturum sessizce yok sayılır). */
  async function abort(id, owner) {
    const s = typeof id === 'string' ? sessions.get(id) : undefined;
    if (!s || s.owner !== owner) return false;
    await serial(s, () => discard(s)).catch(() => {});
    return true;
  }

  /** Pencere kapanışı / uygulama çıkışı: sahibin (verilmezse tümünün) oturumları iptal. */
  async function abortAll(owner) {
    const list = [...sessions.values()].filter((s) => owner === undefined || s.owner === owner);
    await Promise.all(list.map((s) => discard(s)));
    return list.length;
  }

  return { init, lookup, has, check, begin, chunk, end, abort, abortAll, index, sessions, root, tmpRoot };
}
