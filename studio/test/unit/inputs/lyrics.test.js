// lyrics.test.js: lirik sağlayıcısı (F18 K9, K10) ve `lirik` operatörü (K11). Sahte saat + sahte host (anında dönen; gidiş-dönüş 0).
import { describe, it, expect, vi } from 'vitest';
import { createLyricsInput, unsupportedHost } from '../../../src/core/inputs/lyrics.js';
import lirik from '../../../src/operators/lirik/index.js';
import { config } from '../core/fixtures.js';

const LRC = '[00:10.00]bir iki\n[00:12.00]üç dört\n[00:14.00]beş';
const TRACK = { name: 'Şarkı', artist: 'Sanatçı', album: 'Albüm', durationMs: 60000 };
const flush = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

/** Sahte host: konum = base + clock (playing) ya da base (paused). */
function setup({ state = 'playing', base = 9000, track = TRACK, settingsMap = {}, getRes } = {}) {
  const t = { now: 0 };
  const h = { state, base, track, offset: 0, pending: null };
  const host = {
    nowPlaying: vi.fn(() => {
      const res = { state: h.state, track: h.track, positionMs: h.base + h.offset + (h.state === 'playing' ? t.now : 0) };
      return h.pending ? h.pending.then(() => res) : Promise.resolve(res);
    }),
    get: vi.fn(async () => getRes ?? { status: 'ready', synced: LRC, plain: null }),
  };
  const settings = { get: (k) => settingsMap[k], set: vi.fn() };
  const input = createLyricsInput({ host, clock: () => t.now, config, settings });
  const step = async (now) => {
    t.now = now;
    input.tick(now);
    await flush();
    return input.tick(now);
  };
  return { t, h, host, input, step };
}

describe('U-LYRICS K9 konum modeli', () => {
  it('K9 playing: pos 10000 @t0 → t0+500 ms de 10500 ±1', async () => {
    const { input, step } = setup({ base: 10000 });
    input.use('a', true);
    await step(0);
    const f = input.frame(500);
    expect(Math.abs(f.songProgress * 60000 - 10500)).toBeLessThan(1);
  });

  it('K9 paused ilerlemez', async () => {
    const { input, step } = setup({ state: 'paused', base: 10000 });
    input.use('a', true);
    await step(0);
    expect(input.frame(500).songProgress * 60000).toBeCloseTo(10000, 3);
  });

  it('K9 sapma > resyncMs sıçrar', async () => {
    const { input, h, step } = setup({ base: 10000 });
    input.use('a', true);
    await step(0);
    h.offset = 2000; // gerçek = tahmin + 2000 > 400
    await step(1000);
    expect(input.frame(1000).songProgress * 60000).toBeCloseTo(13000, 3);
  });

  it('K9 sapma ≤ resyncMs blend ile yaklaşır: 3 yoklamada fark azalır', async () => {
    const { input, h, step } = setup({ base: 10000 });
    input.use('a', true);
    await step(0);
    h.offset = 100;
    const errs = [];
    for (const t of [1000, 2000, 3000]) {
      await step(t);
      errs.push(Math.abs(input.frame(t).songProgress * 60000 - (10000 + t + 100)));
    }
    expect(errs[0]).toBeCloseTo(80, 3); // 100 → 80 (blend 0,2)
    expect(errs[1]).toBeLessThan(errs[0]);
    expect(errs[2]).toBeLessThan(errs[1]);
  });

  it('K9 use(false) ve ayarlar kapalı → host çağrısı 0', async () => {
    const a = setup();
    a.input.use('a', true);
    a.input.use('a', false);
    await a.step(0);
    await a.step(5000);
    expect(a.host.nowPlaying).not.toHaveBeenCalled();
    const b = setup({ settingsMap: { [config.inputs.lyrics.settingsKeys.enabled]: false } });
    b.input.use('a', true);
    await b.step(0);
    expect(b.host.nowPlaying).not.toHaveBeenCalled();
    expect(b.input.status).toBe('off');
  });

  it('K9 yavaş host: promise dönmeden ikinci nowPlaying yok', async () => {
    const { input, h, host, step } = setup();
    let release;
    h.pending = new Promise((r) => (release = r));
    input.use('a', true);
    await step(0);
    await step(1000);
    await step(2000);
    expect(host.nowPlaying).toHaveBeenCalledTimes(1);
    release();
    await flush();
    await step(3000);
    expect(host.nowPlaying).toHaveBeenCalledTimes(2);
  });
});

describe('U-LYRICS K10 frame', () => {
  it('K10 satır geçişi: sinceLine ≈ 0, lineIndex +1; wordsShown satır içinde monoton', async () => {
    const { input, step } = setup(); // pos = 9000 + t
    input.use('a', true);
    await step(0);
    let f = input.frame(1000); // pos 10,0
    expect(f.lineIndex).toBe(0);
    expect(f.sinceLine).toBeCloseTo(0, 2);
    const shown = [];
    for (let t = 1000; t < 3000; t += 100) shown.push(input.frame(t).wordsShown);
    for (let i = 1; i < shown.length; i++) expect(shown[i]).toBeGreaterThanOrEqual(shown[i - 1]);
    expect(shown[0]).toBeLessThanOrEqual(1);
    expect(shown.at(-1)).toBe(2);
    f = input.frame(3000); // pos 12,0
    expect(f.lineIndex).toBe(1);
    expect(f.sinceLine).toBeCloseTo(0, 2);
  });

  it('K10 şarkı değişince yeni get çağrısı', async () => {
    const { input, h, host, step } = setup();
    input.use('a', true);
    await step(0);
    expect(host.get).toHaveBeenCalledTimes(1);
    h.track = { ...TRACK, name: 'Başka' };
    await step(1000);
    expect(host.get).toHaveBeenCalledTimes(2);
    expect(host.get.mock.calls[1][0].name).toBe('Başka');
  });

  it.each(['notRunning', 'denied', 'unsupported'])('K10 %s → frame null, durum aynı', async (state) => {
    const { input, step } = setup({ state });
    input.use('a', true);
    expect(await step(0)).toBeNull();
    expect(input.status).toBe(state);
  });

  it('K10 get none → frame null, status none', async () => {
    const { input, step } = setup({ getRes: { status: 'none' } });
    input.use('a', true);
    expect(await step(0)).toBeNull();
    expect(input.status).toBe('none');
  });

  it('K10 offsetMs +500 satırı 0,5 sn erken geçirir', async () => {
    const { input, step } = setup(); // t=500 → pos 9,5
    input.use('a', true);
    await step(0);
    expect(input.frame(500).lineIndex).toBe(-1);
    input.setSettings({ offsetMs: 500 });
    expect(input.frame(500).lineIndex).toBe(0);
  });
});

describe('U-LYRICS dropAfterPolls toleransı', () => {
  it('tek error/stopped yoklaması modeli düşürmez; ardışık dropAfterPolls sonra düşer; başarılı yoklama sayacı sıfırlar', async () => {
    for (const bad of ['error', 'stopped']) {
      const { input, h, step } = setup({ base: 10000 });
      input.use('a', true);
      await step(0);
      expect(input.frame(0)).not.toBeNull();
      const n = config.inputs.lyrics.dropAfterPolls;
      h.state = bad;
      for (let i = 1; i < n; i++) {
        await step(i * 1000);
        expect(input.frame(i * 1000)).not.toBeNull(); // tolerans: söz kaybolmaz, konum tahmini sürer
      }
      h.state = 'playing';
      await step(n * 1000); // başarılı: sayaç sıfır
      h.state = bad;
      await step((n + 1) * 1000);
      expect(input.frame((n + 1) * 1000)).not.toBeNull(); // sayaç sıfırlanmıştı: yine tek başarısızlık
      await step((n + 2) * 1000);
      expect(input.frame((n + 2) * 1000)).toBeNull(); // ardışık N: model düştü
    }
  });

  it('unsupportedHost: status yoklamasız unsupported', () => {
    const { input } = setup();
    expect(input.status).toBe('idle');
    expect(createLyricsInput({ host: unsupportedHost, config }).status).toBe('unsupported');
  });
});

describe('U-LYRICS K11 lirik operatörü', () => {
  const mk = (frame) => {
    const src = { use: vi.fn(), frame: vi.fn(() => frame.cur) };
    const inst = lirik.create({ inputs: { lyrics: src } });
    inst.setParams({ sonum: 0.25 });
    return { src, inst };
  };
  const F = (o) => ({ lineIndex: 0, sinceLine: 5, sinceWord: Infinity, lineProgress: 0.5, songProgress: 0.2, playing: true, ...o });

  it('K11 satir: geçişte 1, sonum sonra e⁻¹ (0,368 ±0,01), monoton azalır', () => {
    const fr = { cur: F({ sinceLine: 0 }) };
    const { inst } = mk(fr);
    expect(inst.read().satir).toBeCloseTo(1, 6);
    fr.cur = F({ sinceLine: 0.25 });
    expect(inst.read().satir).toBeCloseTo(0.368, 2);
    let prev = 1;
    for (const s of [0.05, 0.1, 0.5, 1, 3]) {
      fr.cur = F({ sinceLine: s });
      const v = inst.read().satir;
      expect(v).toBeLessThan(prev);
      prev = v;
    }
  });

  it('K11 kelime her kelimede 1; satirIlerleme ∈ [0,1]; caliyor 1/0', () => {
    const fr = { cur: F({ sinceWord: 0, lineProgress: 7 }) };
    const { inst } = mk(fr);
    expect(inst.read().kelime).toBeCloseTo(1, 6);
    expect(inst.read().satirIlerleme).toBe(1);
    fr.cur = F({ lineProgress: 0.4, playing: false });
    const r = inst.read();
    expect(r.satirIlerleme).toBeCloseTo(0.4, 6);
    expect(r.caliyor).toBe(0);
    expect(r.kelime).toBe(0);
    fr.cur = F({});
    expect(inst.read().caliyor).toBe(1);
  });

  it('K11 frame null → read null; create use(id,true), dispose use(id,false)', () => {
    const fr = { cur: null };
    const { src, inst } = mk(fr);
    expect(inst.read()).toBeNull();
    expect(src.use).toHaveBeenCalledWith(expect.any(String), true);
    const id = src.use.mock.calls[0][0];
    inst.dispose();
    expect(src.use).toHaveBeenLastCalledWith(id, false);
  });
});
