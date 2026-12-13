// F18a T4: electron/lib/lyrics.js (ADR-0041). Sahte exec/fetch/fs/saat; K4-K8.
import { describe, it, expect } from 'vitest';
import { createLyricsService, parseNowPlaying, trackKey, NOW_PLAYING_SCRIPT, SEP } from '../../../electron/lib/lyrics.js';
import { shell } from '../../../electron/config.js';

const config = shell.lyrics;

const TRACK = { name: 'Ad, x|y', artist: 'Sanatçı', album: 'Albüm', durationMs: 201688 };
const DIR = '/ud/lirik';

function memFs() {
  const files = new Map();
  let tick = 0;
  return {
    files,
    mkdir: async () => {},
    readFile: async (p) => { if (!files.has(p)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' }); return files.get(p).data; },
    writeFile: async (p, data) => { files.set(p, { data, mtimeMs: ++tick }); },
    rename: async (a, b) => { files.set(b, files.get(a)); files.delete(a); },
    readdir: async () => [...files.keys()].map((p) => p.slice(DIR.length + 1)),
    stat: async (p) => ({ mtimeMs: files.get(p).mtimeMs, size: files.get(p).data.length }),
    rm: async (p) => { files.delete(p); },
  };
}

const res = (status, body, headers = {}) => ({ status, ok: status === 200, headers: { get: (n) => headers[n] ?? null }, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

function make(over = {}) {
  const t = { now: 1_000_000 };
  const fs = memFs();
  const calls = { exec: [], fetch: [] };
  const deps = {
    exec: async (f, a, o) => { calls.exec.push([f, a, o]); return { stdout: '1\n' }; },
    fetch: async (u, i) => { calls.fetch.push([u, i]); return res(200, { syncedLyrics: '[00:01.00] a', plainLyrics: 'a' }); },
    fs, clock: { now: () => t.now }, userDataDir: DIR, config, platform: 'darwin', version: '1.2.3', ...over,
  };
  return { svc: createLyricsService(deps), t, fs, calls };
}

describe('K4 nowPlaying', () => {
  it('K4: pgrep boş (stdout boş ya da çıkış 1) → notRunning ve osascript 0 çağrı', async () => {
    for (const exec of [async () => ({ stdout: '' }), async () => { throw Object.assign(new Error('x'), { code: 1 }); }]) {
      const seen = [];
      const { svc } = make({ exec: async (f, ...r) => { seen.push(f); return exec(f, ...r); } });
      expect(await svc.nowPlaying()).toEqual({ state: 'notRunning' });
      expect(seen).toEqual(['pgrep']);
    }
  });

  it('K4: ayrıştırma (ad içinde | ve virgül)', () => {
    const r = parseNowPlaying(['playing', 'Ad|x,y', 'Sanatçı', 'Albüm', '201688', '43307'].join(SEP) + '\n');
    expect(r).toEqual({ state: 'playing', track: { name: 'Ad|x,y', artist: 'Sanatçı', album: 'Albüm', durationMs: 201688 }, positionMs: 43307 });
  });

  it('K4: konum virgüllü "201,688" yedeği (201.688 → yuvarlanır)', () => {
    const r = parseNowPlaying(['paused', 'A', 'B', 'C', '1000', '201,688'].join(SEP));
    expect(r.state).toBe('paused');
    expect(r.positionMs).toBe(202);
  });

  it.each([
    ['-1743', Object.assign(new Error('Not authorized (-1743)'), { stderr: '' }), 'denied'],
    ['not authorized metni', Object.assign(new Error('x'), { stderr: 'Not authorised to send Apple events' }), 'denied'],
    ['zaman aşımı', Object.assign(new Error('timed out'), { killed: true, signal: 'SIGTERM' }), 'error'],
  ])('K4: osascript hatası %s → %s', async (_n, err, want) => {
    const exec = async (f) => { if (f === 'pgrep') return { stdout: '9\n' }; throw err; };
    expect(await make({ exec }).svc.nowPlaying()).toEqual({ state: want });
  });

  it('K4: macOS dışı → unsupported, exec çağrısı yok', async () => {
    const { svc, calls } = make({ platform: 'win32' });
    expect(await svc.nowPlaying()).toEqual({ state: 'unsupported' });
    expect(calls.exec).toHaveLength(0);
  });

  it('K4: NOW_PLAYING_SCRIPT koruması (-2741 gerilemesi)', () => {
    expect(NOW_PLAYING_SCRIPT).toContain('player state as string');
    for (const bad of ['set st ', 'set t ', 'set pos ']) expect(NOW_PLAYING_SCRIPT).not.toContain(bad);
  });
});

describe('K5 LRCLIB', () => {
  it('K5: URL parametreleri, User-Agent, 200 synced → ready', async () => {
    const { svc, calls } = make();
    const r = await svc.getLyrics(TRACK);
    expect(r).toEqual({ status: 'ready', synced: '[00:01.00] a', plain: 'a' });
    const u = new URL(calls.fetch[0][0]);
    expect(u.searchParams.get('track_name')).toBe(TRACK.name);
    expect(u.searchParams.get('artist_name')).toBe('Sanatçı');
    expect(u.searchParams.get('album_name')).toBe('Albüm');
    expect(u.searchParams.get('duration')).toBe('202');
    expect(calls.fetch[0][0]).not.toContain('Ad, x|y'); // kodlanmış
    expect(calls.fetch[0][1].headers['User-Agent'].startsWith('Playground-Studio/')).toBe(true);
  });

  it.each([
    ['instrumental', res(200, { instrumental: true }), 'instrumental'],
    ['404', res(404, {}), 'none'],
  ])('K5: %s → %s', async (_n, r, want) => {
    expect((await make({ fetch: async () => r }).svc.getLyrics(TRACK)).status).toBe(want);
  });

  it('K5: 429 Retry-After süresince ağ 0 (sahte saat), sonra yeniden dener', async () => {
    let n = 0;
    const { svc, t } = make({ fetch: async () => { n++; return res(429, {}, { 'Retry-After': '30' }); } });
    expect((await svc.getLyrics(TRACK)).status).toBe('offline');
    expect(n).toBe(1);
    t.now += 20_000; // engel sürüyor: farklı şarkı da ağa gitmez
    await svc.getLyrics({ ...TRACK, name: 'Başka' });
    expect(n).toBe(1);
    t.now += 11_000; // 31 sn: engel kalktı
    await svc.getLyrics({ ...TRACK, name: 'Bir daha' });
    expect(n).toBe(2);
  });
});

describe('LRCLIB sınırları', () => {
  const big = 'x'.repeat(config.lrclib.maxBytes + 1);

  it('content-length ya da gövde maxBytes aşarsa → none; redirect:error gönderilir', async () => {
    const a = make({ fetch: async () => res(200, { plainLyrics: 'p' }, { 'content-length': String(config.lrclib.maxBytes + 1) }) });
    expect((await a.svc.getLyrics(TRACK)).status).toBe('none');
    const b = make({ fetch: async () => res(200, JSON.stringify({ plainLyrics: big })) });
    expect((await b.svc.getLyrics(TRACK)).status).toBe('none');
    const c = make({ fetch: async () => res(200, '{bozuk') });
    expect((await c.svc.getLyrics(TRACK)).status).toBe('offline'); // ayrıştırılamayan yanıt ağ hatası sayılır
    const d = make();
    await d.svc.getLyrics(TRACK);
    expect(d.calls.fetch[0][1].redirect).toBe('error');
  });

  it('şişirilmiş önbellek dosyası yok sayılır ve yeniden çekilir', async () => {
    const { svc, calls, fs } = make();
    fs.files.set(`${DIR}/${trackKey(TRACK)}.json`, { data: JSON.stringify({ v: 1, fetchedAt: 1, status: 'ready', synced: null, plain: big }), mtimeMs: 1 });
    expect((await svc.getLyrics(TRACK)).status).toBe('ready');
    expect(calls.fetch).toHaveLength(1);
  });

  it('dakikalık tavan: maxPerMinute isteğten sonra ağ 0, dakika geçince yeniden', async () => {
    const { svc, t, calls } = make();
    const n = config.lrclib.maxPerMinute;
    for (let i = 0; i < n + 3; i++) await svc.getLyrics({ ...TRACK, name: `T${i}` });
    expect(calls.fetch).toHaveLength(n);
    t.now += 61_000;
    await svc.getLyrics({ ...TRACK, name: 'sonra' });
    expect(calls.fetch).toHaveLength(n + 1);
  });
});

describe('K6 önbellek', () => {
  it('K6: ilk çağrı 1 ağ + dosya, ikinci 0 ağ, yanıtta dosya yolu yok', async () => {
    const { svc, calls, fs } = make();
    const a = await svc.getLyrics(TRACK);
    await svc.getLyrics(TRACK);
    expect(calls.fetch).toHaveLength(1);
    expect(fs.files.has(`${DIR}/${trackKey(TRACK)}.json`)).toBe(true);
    expect(JSON.stringify(a)).not.toContain(DIR);
  });

  it('K6: fetch hata + önbellek var → önbellek sonucu', async () => {
    let fail = false;
    const { svc } = make({ fetch: async () => { if (fail) throw new Error('ağ'); return res(200, { plainLyrics: 'p' }); } });
    await svc.getLyrics(TRACK);
    fail = true;
    expect(await svc.getLyrics(TRACK)).toEqual({ status: 'ready', plain: 'p' });
  });

  it('K6: offline 60 sn sonra yeniden dener; none TTL 7 gün', async () => {
    let mode = 'fail';
    const { svc, t } = make({ fetch: async () => { if (mode === 'fail') throw new Error('x'); return mode === 'none' ? res(404, {}) : res(200, { plainLyrics: 'p' }); } });
    expect((await svc.getLyrics(TRACK)).status).toBe('offline');
    mode = 'ok';
    t.now += 30_000;
    expect((await svc.getLyrics(TRACK)).status).toBe('offline');
    t.now += 31_000;
    expect((await svc.getLyrics(TRACK)).status).toBe('ready');
    const T2 = { ...TRACK, name: 'N2' };
    mode = 'none';
    expect((await svc.getLyrics(T2)).status).toBe('none');
    mode = 'ok';
    t.now += 6 * 86400000;
    expect((await svc.getLyrics(T2)).status).toBe('none');
    t.now += 2 * 86400000;
    expect((await svc.getLyrics(T2)).status).toBe('ready');
  });

  it('K6: bozuk JSON → yeniden çekilir', async () => {
    const { svc, calls, fs } = make();
    fs.files.set(`${DIR}/${trackKey(TRACK)}.json`, { data: '{bozuk', mtimeMs: 1 });
    expect((await svc.getLyrics(TRACK)).status).toBe('ready');
    expect(calls.fetch).toHaveLength(1);
  });

  it('K6: maxFiles aşılınca en eski silinir', async () => {
    const small = { ...config, cache: { ...config.cache, maxFiles: 2 } };
    const { svc, fs } = make({ config: small });
    const ts = [1, 2, 3].map((i) => ({ ...TRACK, name: `T${i}` }));
    for (const x of ts) await svc.getLyrics(x);
    expect(fs.files.size).toBe(2);
    expect(fs.files.has(`${DIR}/${trackKey(ts[0])}.json`)).toBe(false);
  });

  it('K6: cacheInfo ve cacheClear', async () => {
    const { svc } = make();
    await svc.getLyrics(TRACK);
    const info = await svc.cacheInfo();
    expect(info.files).toBe(1);
    expect(info.bytes).toBeGreaterThan(0);
    expect(await svc.cacheClear()).toEqual({ files: 0, bytes: 0 });
    expect(await svc.cacheInfo()).toEqual({ files: 0, bytes: 0 });
  });

  it('K6: eşzamanlı aynı şarkı → tek ağ isteği', async () => {
    const { svc, calls } = make();
    await Promise.all([svc.getLyrics(TRACK), svc.getLyrics({ ...TRACK }), svc.getLyrics(TRACK)]);
    expect(calls.fetch).toHaveLength(1);
  });
});

describe('K8 sahte mod', () => {
  it('K8: fake fikstürü gerçek exec/fetch yerine geçer (servis düzeyi)', async () => {
    const fake = { state: 'playing', track: TRACK, positionMs: 1000, synced: '[00:01.00] x' };
    const boom = async () => { throw new Error('gerçek çağrı olmamalı'); };
    const { svc } = make({ fake, exec: boom, fetch: boom, platform: 'linux' });
    const np = await svc.nowPlaying();
    expect(np.state).toBe('playing');
    expect(np.track.name).toBe(TRACK.name);
    expect((await svc.getLyrics(TRACK)).status).toBe('ready');
  });
});
