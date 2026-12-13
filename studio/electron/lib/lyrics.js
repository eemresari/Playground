// lyrics.js — lirik ana süreç servisi (ADR-0041). Electron'suz: tüm dış bağımlılıklar enjekte edilir (Vitest'te sahteleriyle).
//  - nowPlaying(): macOS'ta Spotify'ın çalan şarkısı/konumu. Önce `pgrep -x Spotify`; süreç yoksa AppleScript ÇALIŞTIRILMAZ
//    (`tell application "Spotify"` kapalı uygulamayı açar). `execFile` (kabuk yok, ADR-0009). Yerel ayar virgülü yedeklenir.
//  - getLyrics(track): LRCLIB `/api/get` (yalnız bu süreçten, ADR-0006/0041) + userData/lirik/<sha1>.json önbelleği.
//    Ham LRC metni döner; ayrıştırma renderer'daki saf çekirdekte (core/lyrics). Dosya yolu hiçbir yerde dışarı çıkmaz.
//  - cacheInfo()/cacheClear(): önbellek özeti ve temizleme.
// Sahte mod (`fake`: fikstür nesnesi) gerçek osascript/ağ yerine lyricsFake.js'in sahte exec/fetch'ini kullanır.
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { createFakeDeps } from './lyricsFake.js';

/** Alan ayırıcı (AppleScript: `character id 31`). Ad/sanatçıda geçmesi olası olmayan kontrol karakteri. */
export const SEP = '\u001f';

/** Spotify'dan durum, ad, sanatçı, albüm, süre (ms), konum (ms tamsayı) okur; alanlar SEP ile ayrılır. */
export const NOW_PLAYING_SCRIPT = [
  'on txt(v)',
  '  try',
  '    if v is missing value then return ""',
  '    return v as text',
  '  on error',
  '    return ""',
  '  end try',
  'end txt',
  'tell application "Spotify"',
  // Değişken adları sözlükle çakışmasın (`st`, `t`, `pos` Spotify 1.3.13'te -2741 verdi); durum enum'u tell içinde metne çevrilir
  '  set sepChar to character id 31',
  '  set pState to (player state as string)',
  '  if pState is not "playing" and pState is not "paused" then return pState',
  '  set trk to current track',
  '  set posMs to (player position * 1000) as integer',
  '  return pState & sepChar & my txt(name of trk) & sepChar & my txt(artist of trk) & sepChar & my txt(album of trk) & sepChar & my txt(duration of trk) & sepChar & (posMs as text)',
  'end tell',
].join('\n');

const num = (s) => {
  const n = Number(String(s).trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
};

/**
 * osascript çıktısını ayrıştırır. `stopped` ve bilinmeyen durumlar tek alan olabilir.
 * @param {string} stdout
 * @returns {{ state: string, track?: { name: string, artist: string, album: string, durationMs: number }, positionMs?: number }}
 */
export function parseNowPlaying(stdout) {
  const raw = String(stdout ?? '').replace(/[\r\n]+$/, '');
  const parts = raw.split(SEP);
  const state = parts[0].trim();
  if (state === 'playing' || state === 'paused') {
    if (parts.length < 6) return { state: 'error' };
    const durationMs = num(parts[4]);
    const posRaw = num(parts[5]);
    if (!parts[1] && !parts[2]) return { state: 'stopped' }; // Connect/boş ad: şarkı bilgisi yok
    return {
      state,
      track: { name: parts[1], artist: parts[2], album: parts[3], durationMs: durationMs === null ? 0 : Math.round(durationMs) },
      positionMs: posRaw === null ? 0 : Math.max(0, Math.round(posRaw)),
    };
  }
  if (state === 'stopped') return { state: 'stopped' };
  return { state: 'error' };
}

/** @returns {'denied'|'error'} */
function classifyOsascriptError(e) {
  const msg = `${e?.stderr ?? ''} ${e?.message ?? ''}`;
  if (e?.code === -1743 || /-1743|not authori[sz]ed/i.test(msg)) return 'denied';
  return 'error';
}

/** Önbellek anahtarı: sha1(sanatçı|ad|albüm|süre). */
export function trackKey(t) {
  return createHash('sha1').update(`${t.artist}|${t.name}|${t.album}|${t.durationMs}`).digest('hex');
}

/**
 * @param {object} deps
 * @param {(file: string, args: string[], opts: { timeout: number }) => Promise<{ stdout: string, stderr?: string }>} deps.exec execFile benzeri
 * @param {(url: string, init: { headers: object, signal: AbortSignal }) => Promise<{ status: number, ok?: boolean, headers: { get(n: string): string|null }, json(): Promise<any>, text?(): Promise<string> }>} deps.fetch
 * @param {object} deps.fs fs/promises alt kümesi: mkdir, readFile, writeFile, rename, readdir, stat, rm
 * @param {{ now(): number }} deps.clock
 * @param {string} deps.userDataDir önbellek kökü (<userData>/<dir>); servis kendisi oluşturur
 * @param {object} deps.config src/config.js inputs.lyrics + { processName, userAgent } (electron/config.js lyrics)
 * @param {string} deps.platform process.platform
 * @param {string} deps.version uygulama sürümü (User-Agent)
 * @param {object|null} [deps.fake] STUDIO_FAKE_SPOTIFY fikstürü (yalnız e2e/paketsiz); verilirse exec/fetch/platform sahtedir
 */
export function createLyricsService({ exec, fetch, fs, clock, userDataDir, config, platform, version, fake = null }) {
  if (fake) {
    const f = createFakeDeps(fake, clock);
    exec = f.exec;
    fetch = f.fetch;
    platform = 'darwin';
  }
  const cache = config.cache;
  const ttlNoneMs = cache.ttlNoneDays * 86400000;
  const ttlOfflineMs = cache.ttlOfflineSec * 1000;
  const cacheDir = userDataDir;
  const userAgent = `${config.userAgent}/${version} (yerel)`;
  const maxBytes = config.lrclib.maxBytes;

  // --- nowPlaying ---------------------------------------------------------------------------------------------------
  let npInFlight = null;

  async function readNowPlaying() {
    if (platform !== 'darwin') return { state: 'unsupported' };
    const timeout = config.execTimeoutMs;
    try {
      const { stdout } = await exec('pgrep', ['-x', config.processName], { timeout });
      if (!String(stdout ?? '').trim()) return { state: 'notRunning' };
    } catch (e) {
      if (e?.code === 1 && !e?.killed) {
        return { state: 'notRunning' }; // pgrep: eşleşme yok (çıkış 1)
      }
      return { state: 'error' };
    }
    try {
      const { stdout } = await exec('osascript', ['-e', NOW_PLAYING_SCRIPT], { timeout });
      return parseNowPlaying(stdout);
    } catch (e) {
      if (/-600\b|isn.t running/i.test(`${e?.stderr ?? ''} ${e?.message ?? ''}`)) return { state: 'notRunning' }; // kapanma yarışı
      return { state: classifyOsascriptError(e) };
    }
  }

  /** Aynı anda tek yoklama (önceki dönmeden yeni osascript yok). */
  function nowPlaying() {
    if (!npInFlight) npInFlight = readNowPlaying().finally(() => { npInFlight = null; });
    return npInFlight;
  }

  // --- önbellek -----------------------------------------------------------------------------------------------------
  const fileOf = (key) => join(cacheDir, `${key}.json`);

  async function readEntry(key) {
    try {
      const file = fileOf(key);
      if ((await fs.stat(file)).size > maxBytes) return null; // şişirilmiş önbellek dosyası: yok say, yeniden çekilir
      const j = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!j || j.v !== 1 || typeof j.fetchedAt !== 'number' || !['ready', 'none', 'instrumental', 'offline'].includes(j.status)) return null;
      const text = (v) => (typeof v === 'string' && v.length <= maxBytes ? v : null);
      return { fetchedAt: j.fetchedAt, status: j.status, synced: text(j.synced), plain: text(j.plain) };
    } catch {
      return null; // yok ya da bozuk JSON: yok sayılır, yeniden çekilir
    }
  }

  const fresh = (e, now) => {
    if (e.status === 'ready') return true;
    const ttl = e.status === 'offline' ? ttlOfflineMs : ttlNoneMs;
    return now - e.fetchedAt < ttl;
  };

  async function pruneCache() {
    let names;
    try {
      names = (await fs.readdir(cacheDir)).filter((n) => n.endsWith('.json'));
    } catch {
      return;
    }
    if (names.length <= cache.maxFiles) return;
    const stats = [];
    for (const n of names) {
      try {
        stats.push({ n, t: (await fs.stat(join(cacheDir, n))).mtimeMs });
      } catch { /* yarışta silinmiş */ }
    }
    stats.sort((a, b) => a.t - b.t);
    for (const s of stats.slice(0, Math.max(0, stats.length - cache.maxFiles))) {
      await fs.rm(join(cacheDir, s.n), { force: true }).catch(() => {});
    }
  }

  async function writeEntry(key, status, synced, plain) {
    const file = fileOf(key);
    const tmp = `${file}.${process.pid}.tmp`;
    try {
      await fs.mkdir(cacheDir, { recursive: true });
      await fs.writeFile(tmp, JSON.stringify({ v: 1, fetchedAt: clock.now(), status, synced, plain }), 'utf8');
      await fs.rename(tmp, file);
      await pruneCache();
    } catch {
      await fs.rm(tmp, { force: true }).catch(() => {}); // önbellek yazılamazsa sonuç yine döner
    }
  }

  // --- LRCLIB -------------------------------------------------------------------------------------------------------
  const sent = []; // son saatteki istek zamanları (dakikalık + saatlik tavan, kayan pencere)
  let blockedUntil = 0; // 429 Retry-After bitişi

  /** Ağ çağrısı yapılabilir mi (429 beklemesi, dakikalık ve saatlik tavan)? */
  function canFetch(now) {
    if (now < blockedUntil) return false;
    while (sent.length && now - sent[0] >= 3600000) sent.shift();
    if (sent.length >= config.lrclib.maxPerHour) return false;
    let lastMinute = 0;
    for (let i = sent.length - 1; i >= 0 && now - sent[i] < 60000; i--) lastMinute++;
    return lastMinute < config.lrclib.maxPerMinute;
  }

  /** @returns {Promise<{ status: 'ready'|'none'|'instrumental', synced: string|null, plain: string|null }|null>} null: ağ yok/hata */
  async function fromNetwork(track) {
    const now = clock.now();
    if (!canFetch(now)) return null;
    sent.push(now);
    const q = new URLSearchParams({ track_name: track.name, artist_name: track.artist });
    if (track.album) q.set('album_name', track.album);
    if (track.durationMs > 0) q.set('duration', String(Math.round(track.durationMs / 1000)));
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), config.lrclib.timeoutMs);
    try {
      const res = await fetch(`${config.lrclib.base}?${q}`, { headers: { 'User-Agent': userAgent }, signal: ctl.signal, redirect: 'error' });
      if (res.status === 429) {
        const ra = Number(res.headers?.get?.('Retry-After'));
        blockedUntil = clock.now() + (Number.isFinite(ra) && ra > 0 ? ra : config.lrclib.defaultRetryAfterSec) * 1000;
        return null;
      }
      if (res.status === 404) return { status: 'none', synced: null, plain: null };
      if (res.status !== 200) return null;
      const len = Number(res.headers?.get?.('content-length'));
      if (Number.isFinite(len) && len > maxBytes) return { status: 'none', synced: null, plain: null };
      let j;
      if (typeof res.text === 'function') {
        const body = await res.text();
        if (typeof body !== 'string' || body.length > maxBytes) return { status: 'none', synced: null, plain: null };
        try {
          j = JSON.parse(body);
        } catch {
          return null;
        }
      } else {
        j = await res.json();
      }
      if (j?.instrumental === true) return { status: 'instrumental', synced: null, plain: null };
      const field = (v) => (typeof v === 'string' && v.trim() && v.length <= maxBytes ? v : null);
      const synced = field(j?.syncedLyrics);
      const plain = field(j?.plainLyrics);
      if (synced || plain) return { status: 'ready', synced, plain };
      return { status: 'none', synced: null, plain: null };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const shape = (e) => {
    const out = { status: e.status };
    if (e.status === 'ready') {
      if (e.synced) out.synced = e.synced;
      if (e.plain) out.plain = e.plain;
    }
    return out;
  };

  const validTrack = (t) =>
    t && typeof t === 'object' &&
    ['name', 'artist', 'album'].every((k) => typeof t[k] === 'string' && t[k].length <= config.maxFieldChars) &&
    t.name.trim() !== '' && t.artist.trim() !== '' && Number.isFinite(t.durationMs) && t.durationMs >= 0;

  const inFlight = new Map();

  async function resolveLyrics(track) {
    const key = trackKey(track);
    const stale = await readEntry(key);
    if (stale && fresh(stale, clock.now())) return shape(stale);
    const net = await fromNetwork(track);
    if (net) {
      await writeEntry(key, net.status, net.synced, net.plain);
      return shape(net);
    }
    // ağ yok/hata: eski ama gerçek sonuç varsa onu ver; yoksa kısa süreli offline kaydı
    if (stale && stale.status !== 'offline') return shape(stale);
    await writeEntry(key, 'offline', null, null);
    return { status: 'offline' };
  }

  /**
   * @param {{ name: string, artist: string, album: string, durationMs: number }} track
   * @returns {Promise<{ status: 'ready'|'none'|'instrumental'|'offline', synced?: string, plain?: string }>}
   */
  function getLyrics(track) {
    if (!validTrack(track)) return Promise.resolve({ status: 'none' });
    const t = { name: track.name, artist: track.artist, album: track.album, durationMs: Math.round(track.durationMs) };
    const key = trackKey(t);
    if (!inFlight.has(key)) inFlight.set(key, resolveLyrics(t).finally(() => inFlight.delete(key)));
    return inFlight.get(key);
  }

  // --- önbellek özeti / temizleme ------------------------------------------------------------------------------------
  async function cacheInfo() {
    let files = 0;
    let bytes = 0;
    try {
      for (const n of await fs.readdir(cacheDir)) {
        if (!n.endsWith('.json')) continue;
        try {
          bytes += (await fs.stat(join(cacheDir, n))).size;
          files += 1;
        } catch { /* yarışta silinmiş */ }
      }
    } catch { /* klasör yok */ }
    return { files, bytes };
  }

  async function cacheClear() {
    try {
      for (const n of await fs.readdir(cacheDir)) {
        if (n.endsWith('.json') || n.endsWith('.tmp')) await fs.rm(join(cacheDir, n), { force: true }).catch(() => {});
      }
    } catch { /* klasör yok */ }
    return { files: 0, bytes: 0 };
  }

  return { nowPlaying, getLyrics, cacheInfo, cacheClear };
}
