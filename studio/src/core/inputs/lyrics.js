// lyrics.js: lirik girdi sağlayıcısı (ADR-0041; plan F18 karar 3-4). Çalan şarkıyı `host.nowPlaying()` ile yoklar, şarkı değişince
// `host.get(track)` ile sözü alır (`parseLrc`), kare başı konumu tahmin eder ve etkin satır/kelime bilgisini `frame()` ile verir.
// Saf: DOM, platform, zamanlayıcı yok. host ({ nowPlaying, get }) ve ms saati ENJEKTE edilir (Vitest'te sahteleri); yoklama
// `tick()` ile (kare başı, main döngüsü) sürülür, setInterval kullanılmaz: sanal saatle deterministiktir.
// Sayılar config.inputs.lyrics'ten (pollMs, resyncMs, blend, pad, maxLineSec, minWordSec, syllableWeight, charWeight, offsetMs,
// cache.ttlOfflineSec, settingsKeys). Ayarlar kurulum ayarıdır (proje dosyasına girmez): lyrics.enabled, lyrics.offsetMs.
//
// Durum kodları (`status`): 'off' (kapalı) | 'idle' (tüketici yok / çalmıyor / söz yükleniyor) | 'notRunning' | 'denied' | 'unsupported' |
// 'none' | 'instrumental' | 'plain' (yalnız zamansız söz) | 'ready' | 'offline' | 'error'.
// frame() null: kapalı, tüketici yok, çalmıyor (stopped), şarkı yok, notRunning/denied/unsupported/error, none, offline.
// instrumental ve plain için frame vardır (şarkı adı/sanatçı/ilerleme kullanılır; satır boş, lineIndex -1).

import { lineAt, parseLrc } from '../lyrics/lrc.js';
import { wordSpans, wordsShownAt } from '../lyrics/words.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const trackKey = (t) => `${t.artist}|${t.name}|${t.album}|${t.durationMs}`;
const HOST_STATUS = new Set(['none', 'instrumental', 'offline', 'unsupported']);
const POLL_STATUS = { notRunning: 'notRunning', denied: 'denied', unsupported: 'unsupported', error: 'error' };

/** Kendi desteklemeyen ortam için yedek host (tarayıcı, platform.lyrics yok). */
export const unsupportedHost = Object.freeze({
  nowPlaying: async () => ({ state: 'unsupported' }),
  get: async () => ({ status: 'unsupported' }),
});

/**
 * Operatörlere salt okunur cephe: { status, frame(), use(id, on) }. Kaynak/ayar denetimi yok; `use` yalnız tüketici sayacıdır.
 * @param {{ status: string, frame(): object | null, use(id: string, on: boolean): void }} provider
 */
export function lyricsView(provider) {
  return Object.freeze({
    get status() {
      return provider.status;
    },
    frame: () => provider.frame(),
    use: (id, on) => provider.use(id, on),
  });
}

/**
 * @param {object} o
 * @param {{ nowPlaying(): Promise<object>, get(track: object): Promise<object> }} o.host  platform.lyrics ya da yedek
 * @param {() => number} [o.clock]  ms saati (varsayılan performance.now)
 * @param {object} o.config  config (yalnız config.inputs.lyrics okunur)
 * @param {{ get(key: string): any, set(key: string, value: any): boolean } | null} [o.settings]  platform.settings
 */
export function createLyricsInput({ host, clock = () => globalThis.performance.now(), config, settings = null }) {
  const cfg = config.inputs.lyrics;
  const keys = cfg.settingsKeys;
  let curHost = host ?? unsupportedHost;

  const readSettings = () => {
    const en = settings?.get?.(keys.enabled);
    const off = settings?.get?.(keys.offsetMs);
    return {
      enabled: en !== false,
      offsetMs: Number.isFinite(off) ? Math.min(cfg.offsetMs.max, Math.max(cfg.offsetMs.min, off)) : cfg.offsetMs.default,
    };
  };
  let { enabled, offsetMs } = readSettings();

  const consumers = new Set();
  let epoch = 0; // her etkisizleşme/host değişiminde artar; eski yanıtlar atılır
  let inflight = false;
  let lastPollAt = -Infinity;
  let pollStatus = null; // son nowPlaying durumu (state) ya da null
  let track = null; // { name, artist, album, durationMs } | null
  let key = null;
  let playing = false;
  let model = null; // { pos (ms, şarkı içi), at (ms, saat) }
  let failures = 0; // ardışık başarısız yoklama (model varken; dropAfterPolls'a ulaşınca model düşer)
  const lyrics = new Map(); // key → { status, lines, fetchedAt } (küçük, şarkı başına)
  let fetchKey = null; // süren host.get anahtarı
  let cached = null; // son tick'in frame'i
  let cachedNow = NaN;
  let spansIdx = -2;
  let spansKey = null;
  let spans = [];

  const active = () => enabled && consumers.size > 0;

  function reset() {
    epoch++;
    inflight = false;
    lastPollAt = -Infinity;
    pollStatus = null;
    track = null;
    key = null;
    playing = false;
    model = null;
    failures = 0;
    fetchKey = null;
    cached = null;
    cachedNow = NaN;
    spansIdx = -2;
    spans = [];
  }

  const estimate = (now) => {
    if (!model) return 0;
    const raw = model.pos + (playing ? now - model.at : 0);
    return track?.durationMs > 0 ? Math.min(raw, track.durationMs) : raw;
  };

  function applyPoll(res, t0, t1) {
    const state = res?.state ?? 'error';
    const tr = res?.track;
    const live = (state === 'playing' || state === 'paused') && tr && Number.isFinite(res.positionMs);
    // Geçici başarısızlık (error/stopped/notRunning/denied): konum modeli varken ardışık dropAfterPolls yoklamaya kadar son model
    // korunur (konum tahmini sürer, söz sahnede kaybolmaz); durum satırı da son iyi durumda kalır.
    if (!live && model && state !== 'unsupported' && ++failures < cfg.dropAfterPolls) return;
    pollStatus = state;
    if (live) failures = 0;
    if (!live) {
      track = null;
      key = null;
      model = null;
      playing = false;
      return;
    }
    const k = trackKey(tr);
    const changed = k !== key;
    const wasPlaying = playing;
    const nowPlaying = state === 'playing';
    // osascript gidiş-dönüş süresinin yarısı: konum çağrının ortasında örneklendi
    const real = res.positionMs + (nowPlaying ? (t1 - t0) / 2 : 0);
    if (!model || changed || !wasPlaying || !nowPlaying) {
      model = { pos: real, at: t1 };
    } else {
      const est = estimate(t1);
      const diff = real - est;
      model = { pos: Math.abs(diff) > cfg.resyncMs ? real : est + diff * cfg.blend, at: t1 };
    }
    playing = nowPlaying;
    track = { name: tr.name, artist: tr.artist, album: tr.album, durationMs: tr.durationMs };
    if (changed) {
      key = k;
      spansIdx = -2;
    }
    const entry = lyrics.get(k);
    const retry = entry && (entry.status === 'offline' || entry.status === 'error') && t1 - entry.fetchedAt >= cfg.cache.ttlOfflineSec * 1000;
    if ((!entry || retry) && fetchKey !== k) void fetchLyrics(k, { ...track });
  }

  async function fetchLyrics(k, tr) {
    const myEpoch = epoch;
    fetchKey = k;
    let entry;
    try {
      const res = await curHost.get(tr);
      const st = res?.status;
      if (st === 'ready') {
        const parsed = parseLrc(res.synced, { plain: res.plain });
        entry = { status: parsed.status, lines: parsed.lines, fetchedAt: clock() };
      } else {
        entry = { status: HOST_STATUS.has(st) ? st : 'error', lines: [], fetchedAt: clock() };
      }
    } catch {
      entry = { status: 'error', lines: [], fetchedAt: clock() };
    }
    if (myEpoch !== epoch) return;
    if (fetchKey === k) fetchKey = null;
    lyrics.set(k, entry);
    if (lyrics.size > cfg.memoryEntries) lyrics.delete(lyrics.keys().next().value); // en eski (Map ekleme sırası)
  }

  function poll(now) {
    const myEpoch = epoch;
    inflight = true;
    lastPollAt = now;
    const t0 = now;
    Promise.resolve()
      .then(() => curHost.nowPlaying())
      .then((res) => ({ res, t1: clock() }), () => ({ res: { state: 'error' }, t1: clock() }))
      .then(({ res, t1 }) => {
        if (myEpoch !== epoch) return;
        inflight = false;
        applyPoll(res, t0, t1);
      });
  }

  function computeStatus() {
    if (curHost === unsupportedHost) return 'unsupported'; // yoklama beklemeden (tarayıcı)
    if (!enabled) return 'off';
    if (consumers.size === 0) return 'idle';
    if (pollStatus === null || pollStatus === 'stopped') return 'idle';
    if (POLL_STATUS[pollStatus]) return POLL_STATUS[pollStatus];
    if (!key) return 'idle';
    const entry = lyrics.get(key);
    return entry ? entry.status : 'idle'; // yükleniyor → idle
  }

  function build(now) {
    if (!active() || !track || !key) return null;
    const entry = lyrics.get(key);
    if (!entry || !['ready', 'plain', 'instrumental'].includes(entry.status)) return null;
    const durMs = track.durationMs;
    const dur = durMs > 0 ? durMs / 1000 : 0;
    const pos = estimate(now) / 1000 + offsetMs / 1000;
    const songProgress = dur > 0 ? clamp01(pos / dur) : 0;
    const base = { track: { name: track.name, artist: track.artist, album: track.album }, songProgress, playing };
    const lines = entry.lines;
    const idx = lines.length ? lineAt(lines, pos) : -1;
    if (idx < 0) {
      return { ...base, lineIndex: -1, line: '', nextT: lines.length ? lines[0].t : null, lineT: null, sinceLine: Infinity, lineProgress: 0, words: [], wordsShown: 0, sinceWord: Infinity };
    }
    const cur = lines[idx];
    const nextT = idx + 1 < lines.length ? lines[idx + 1].t : null;
    if (spansIdx !== idx || spansKey !== key) {
      spans = wordSpans(cur.text, cur.t, nextT, { ...cfg, trackEnd: dur > 0 ? dur : null });
      spansIdx = idx;
      spansKey = key;
    }
    const lineEnd = nextT ?? (dur > cur.t ? dur : cur.t + cfg.maxLineSec);
    const wordsShown = wordsShownAt(spans, pos);
    return {
      ...base,
      lineIndex: idx,
      line: cur.text,
      nextT,
      lineT: cur.t,
      sinceLine: Math.max(0, pos - cur.t),
      lineProgress: lineEnd > cur.t ? clamp01((pos - cur.t) / (lineEnd - cur.t)) : 0,
      words: spans,
      wordsShown,
      sinceWord: wordsShown > 0 ? Math.max(0, pos - spans[wordsShown - 1].t0) : Infinity,
    };
  }

  const provider = {
    /** Tüketici sayacı: on=true kaydeder, false bırakır (aynı kimlik tekrar sayılmaz). */
    use(id, on) {
      const before = active();
      if (on) consumers.add(id);
      else consumers.delete(id);
      if (before && !active()) reset();
    },
    /** Kare başı: yoklamayı (gerekirse) başlatır ve frame önbelleğini yeniler. */
    tick(now = clock()) {
      if (active() && !inflight && now - lastPollAt >= cfg.pollMs) poll(now);
      cached = build(now);
      cachedNow = now;
      return cached;
    },
    /** Son tick'in kare verisi; `now` verilir ve tick'ten farklıysa yeniden hesaplanır (tick yoksa lazy). */
    frame(now) {
      if (now !== undefined && now !== cachedNow) return provider.tick(now);
      if (Number.isNaN(cachedNow)) return provider.tick();
      return cached;
    },
    /** Kararlı durum kodu (üst yazıya bak). */
    get status() {
      return computeStatus();
    },
    get enabled() {
      return enabled;
    },
    get offsetMs() {
      return offsetMs;
    },
    get consumers() {
      return consumers.size;
    },
    /** Geçerli host (test kancası geri koymak için okur). */
    get host() {
      return curHost;
    },
    /** Host değiştirir (yalnız test kancası); durum sıfırlanır, söz önbelleği temizlenir. */
    setHost(h) {
      curHost = h ?? unsupportedHost;
      lyrics.clear();
      reset();
    },
    /** Ayarları uygular ve (settings varsa) yazar. Ayarlar penceresi ve test çağırır. */
    setSettings(next = {}) {
      const wasActive = active();
      if (typeof next.enabled === 'boolean') {
        enabled = next.enabled;
        settings?.set?.(keys.enabled, enabled);
      }
      if (Number.isFinite(next.offsetMs)) {
        offsetMs = Math.min(cfg.offsetMs.max, Math.max(cfg.offsetMs.min, next.offsetMs));
        settings?.set?.(keys.offsetMs, offsetMs);
      }
      if (wasActive && !active()) reset();
      cachedNow = NaN;
    },
    dispose() {
      consumers.clear();
      lyrics.clear();
      reset();
    },
  };
  return provider;
}
