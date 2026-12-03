// audio.test.js: ses sağlayıcısı durum makinesi (U-AUD-5, K12, K15 ön koşulu). Web Audio, mediaDevices ve BPM
// analizörü sahtedir (enjekte); gerçek AudioContext/worklet e2e'de (E47, E52, E54). Zaman: sahte saat gerektiğinde.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createAudioInput, statusForMediaError, loadRealtimeBpm, checkAudioFile, audioView } from '../../../src/core/inputs/audio.js';
import { config } from '../../../src/config.js';

const FFT = config.inputs.audio.fftSize;

function makeNode(name, log) {
  return {
    name,
    connected: [],
    stopped: 0,
    disconnected: 0,
    started: 0,
    connect(n) { this.connected.push(n); },
    disconnect() { this.disconnected++; },
    start() { this.started++; log?.push(`${name}.start`); },
    stop() { this.stopped++; },
  };
}

/** Basit olay hedefi: addEventListener/removeEventListener + fire(tür). */
function eventful(obj) {
  const ls = new Map();
  obj.addEventListener = (t, fn) => ls.set(t, [...(ls.get(t) ?? []), fn]);
  obj.removeEventListener = (t, fn) => ls.set(t, (ls.get(t) ?? []).filter((f) => f !== fn));
  obj.fire = (t) => { for (const fn of ls.get(t) ?? []) fn({ type: t }); };
  obj.listenerCount = (t) => (ls.get(t) ?? []).length;
  return obj;
}

/** Sahte AudioContext sınıfı + oluşturulan örneklerin kaydı. */
function makeAudioEnv({ resumeNever = false, state = 'running', decodeFails = false, duration } = {}) {
  const instances = [];
  class FakeAC {
    constructor() {
      eventful(this);
      this.resumeNever = resumeNever;
      this.state = state;
      this.sampleRate = 48_000;
      this.destination = { name: 'destination' };
      this.closed = 0;
      this.analyser = null;
      this.sources = [];
      this.resumed = 0;
      instances.push(this);
    }
    resume() {
      this.resumed++;
      if (this.resumeNever) return new Promise(() => {});
      this.state = 'running';
      return Promise.resolve();
    }
    close() { this.closed++; this.state = 'closed'; return Promise.resolve(); }
    createAnalyser() {
      const a = makeNode('analyser');
      a.frequencyBinCount = FFT / 2;
      a.fftSize = FFT;
      a.freq = new Uint8Array(FFT / 2);
      a.time = new Float32Array(FFT);
      a.reads = 0;
      a.getByteFrequencyData = (arr) => { a.reads++; arr.set(a.freq); };
      a.getFloatTimeDomainData = (arr) => arr.set(a.time);
      this.analyser = a;
      return a;
    }
    createMediaStreamSource(stream) { const n = makeNode('streamSource'); n.stream = stream; this.sources.push(n); return n; }
    createBufferSource() { const n = makeNode('bufferSource'); this.sources.push(n); return n; }
    async decodeAudioData(buf) {
      if (decodeFails) throw new Error('çözülemedi');
      return duration === undefined ? { decoded: buf.byteLength } : { decoded: buf.byteLength, duration };
    }
  }
  return { FakeAC, instances, last: () => instances.at(-1) };
}

function makeStream() {
  const track = eventful({ kind: 'audio', stopped: 0, stop() { this.stopped++; } });
  return { track, getAudioTracks: () => [track], getTracks: () => [track] };
}

/** Sahte BPM analizörü: on(olay, fn) → off; emit(olay, veri) ile tetiklenir. */
function makeBpm() {
  const handlers = new Map();
  const a = {
    input: makeNode('bpmInput'),
    stopped: 0,
    options: null,
    on(ev, fn) {
      handlers.set(ev, fn);
      return () => handlers.delete(ev);
    },
    emit: (ev, data) => handlers.get(ev)?.(data),
    stop() { a.stopped++; },
    handlers,
  };
  return a;
}

function setup({ mediaDevices, audioOpts, bpm = makeBpm(), loadBpm, cfg = config, extra = {} } = {}) {
  const env = makeAudioEnv(audioOpts);
  const notes = [];
  const bpmOptions = [];
  const input = createAudioInput({
    config: cfg,
    ...extra,
    mediaDevices,
    AudioContextCtor: env.FakeAC,
    notify: (level, message) => notes.push({ level, message }),
    loadBpm: loadBpm ?? (async (ac, options) => { bpmOptions.push(options); return bpm; }),
  });
  return { input, env, notes, bpm, bpmOptions };
}

const okDevices = (stream = makeStream()) => ({ getUserMedia: vi.fn(async () => stream), stream });
const domError = (name, message = name) => Object.assign(new Error(message), { name });

afterEach(() => vi.useRealTimers());

describe('statusForMediaError', () => {
  it('NotAllowedError ve SecurityError → denied; diğerleri (NotFoundError, bozuk) → error', () => {
    expect(statusForMediaError(domError('NotAllowedError'))).toBe('denied');
    expect(statusForMediaError(domError('SecurityError'))).toBe('denied');
    for (const e of [domError('NotFoundError'), domError('NotReadableError'), new Error('x'), null, undefined]) {
      expect(statusForMediaError(e)).toBe('error');
    }
  });
});

describe('U-AUD-5 durum geçişleri (K12)', () => {
  it('başlangıç: off, kaynak none, frame() null, kendiliğinden hiçbir şey başlamaz (AudioContext yok)', () => {
    const { input, env } = setup({ mediaDevices: okDevices() });
    expect(input.status).toBe('off');
    expect(input.source).toBe('none');
    expect(input.bpmStatus).toBe('off');
    expect(input.bpm).toBe(0);
    expect(input.frame()).toBeNull();
    expect(env.instances).toHaveLength(0);
  });

  it('useMic: off → starting → running; abone bildirimleri sırayla; getUserMedia cfg.mic ile; mikrofon hoparlöre bağlanmaz', async () => {
    const md = okDevices();
    const { input, env, bpmOptions } = setup({ mediaDevices: md });
    const seen = [];
    input.subscribe((s) => seen.push(`${s.status}/${s.source}/${s.bpmStatus}`));
    const p = input.useMic();
    await Promise.resolve(); // start(): önceki donanımı bırakma (await teardown) sonrası 'starting'
    await Promise.resolve();
    expect(input.status).toBe('starting');
    expect(input.source).toBe('mic');
    const r = await p;
    expect(r).toEqual({ ok: true, status: 'running' });
    expect(input.status).toBe('running');
    expect(seen[0]).toBe('starting/mic/off');
    expect(seen.at(-1)).toBe('running/mic/ready');
    expect(seen).toContain('starting/mic/loading');
    expect(md.getUserMedia).toHaveBeenCalledTimes(1);
    expect(md.getUserMedia).toHaveBeenCalledWith({ audio: config.inputs.audio.mic });
    const ac = env.last();
    expect(ac.analyser.fftSize).toBe(FFT);
    expect(ac.analyser.smoothingTimeConstant).toBe(0);
    expect(ac.analyser.minDecibels).toBe(config.inputs.audio.minDb);
    expect(ac.analyser.maxDecibels).toBe(config.inputs.audio.maxDb);
    expect(ac.sources[0].connected).toContain(ac.analyser);
    expect(ac.sources[0].connected).not.toContain(ac.destination);
    // BPM: canlı giriş izi + tempo aralığı
    expect(bpmOptions[0].liveInput).toBe(md.stream.track);
    expect(bpmOptions[0].tempoRange).toEqual(config.inputs.audio.tempoRange);
    expect(input.error).toBeNull();
  });

  it('izin reddi NotAllowedError → denied, tek warn, frame() null, update güvenli; sağlayıcı sürer (yeniden denenebilir)', async () => {
    const md = { getUserMedia: vi.fn(async () => { throw domError('NotAllowedError', 'Permission denied'); }) };
    const { input, env, notes } = setup({ mediaDevices: md });
    const r = await input.useMic();
    expect(r.ok).toBe(false);
    expect(r.status).toBe('denied');
    expect(input.status).toBe('denied');
    expect(input.source).toBe('mic');
    expect(input.error.name).toBe('NotAllowedError');
    expect(notes).toHaveLength(1);
    expect(notes[0].level).toBe('warn');
    expect(input.frame()).toBeNull();
    expect(() => input.update({ now: 1, dt: 1 / 60 })).not.toThrow();
    expect(input.frame()).toBeNull();
    // donanım bırakıldı
    expect(env.last().closed).toBe(1);
    // yeniden deneme çalışır (yakalanmamış hata yok)
    md.getUserMedia.mockImplementationOnce(async () => makeStream());
    expect((await input.useMic()).ok).toBe(true);
    expect(input.status).toBe('running');
  });

  it('SecurityError → denied (tek warn)', async () => {
    const { input, notes } = setup({ mediaDevices: { getUserMedia: async () => { throw domError('SecurityError'); } } });
    expect((await input.useMic()).status).toBe('denied');
    expect(input.status).toBe('denied');
    expect(notes.filter((n) => n.level === 'warn')).toHaveLength(1);
  });

  it('diğer hata (NotFoundError: cihaz yok) → error, tek warn, frame() null', async () => {
    const { input, notes } = setup({ mediaDevices: { getUserMedia: async () => { throw domError('NotFoundError', 'cihaz yok'); } } });
    const r = await input.useMic();
    expect(r).toMatchObject({ ok: false, status: 'error' });
    expect(input.status).toBe('error');
    expect(input.error.name).toBe('NotFoundError');
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toMatch(/NotFoundError/);
    expect(input.frame()).toBeNull();
  });

  it('mediaDevices yok → error (denied değil); AudioContext yok → error; ikisinde de fırlatmaz', async () => {
    const a = setup({ mediaDevices: undefined });
    expect((await a.input.useMic()).status).toBe('error');
    expect(a.notes).toHaveLength(1);
    const input = createAudioInput({ config, mediaDevices: okDevices(), AudioContextCtor: undefined, notify: () => {} });
    expect((await input.useMic()).status).toBe('error');
    expect(input.frame()).toBeNull();
  });

  it('AudioContext.resume() askıda kalırsa resumeTimeoutMs sonra error (sahte saat) ve bağlam kapanır', async () => {
    vi.useFakeTimers();
    const { input, env, notes } = setup({ mediaDevices: okDevices(), audioOpts: { resumeNever: true, state: 'suspended' } });
    const p = input.useMic();
    await vi.advanceTimersByTimeAsync(config.inputs.audio.resumeTimeoutMs + 10);
    const r = await p;
    expect(r.status).toBe('error');
    expect(input.status).toBe('error');
    expect(notes).toHaveLength(1);
    expect(env.last().closed).toBe(1);
  });

  it('BPM yüklenemezse öznitelikler sürer: running, bpmStatus error, tek warn, update/frame çalışır, beat/bpm 0', async () => {
    const { input, env, notes } = setup({
      mediaDevices: okDevices(),
      loadBpm: async () => { throw new Error('worklet yüklenemedi'); },
    });
    const r = await input.useMic();
    expect(r.ok).toBe(true);
    expect(input.status).toBe('running');
    expect(input.bpmStatus).toBe('error');
    expect(input.error.message).toMatch(/BPM analizörü yüklenemedi/);
    expect(notes).toHaveLength(1);
    expect(notes[0].level).toBe('warn');
    const an = env.last().analyser;
    an.freq.fill(200);
    an.time.fill(0.5);
    input.update({ now: 0, dt: 1 / 60 });
    const f = input.frame();
    expect(f).not.toBeNull();
    expect(f.level).toBeCloseTo(0.5, 6);
    expect(f.bass).toBeGreaterThan(0);
    expect(f.beat).toBe(0);
    expect(f.bpm).toBe(0);
  });
});

describe('update/frame', () => {
  async function running() {
    const ctx = setup({ mediaDevices: okDevices() });
    await ctx.input.useMic();
    return { ...ctx, an: ctx.env.last().analyser };
  }

  it('frame() donmuş, tüm öznitelikler var ve sonlu; level = RMS × levelScale', async () => {
    const { input, an } = await running();
    an.freq.fill(128);
    an.time.fill(0.25);
    input.update({ now: 0, dt: 1 / 60 });
    const f = input.frame();
    expect(Object.isFrozen(f)).toBe(true);
    for (const k of ['level', 'bass', 'mid', 'treble', 'flux', 'onset', 'beat', 'bpm']) {
      expect(Number.isFinite(f[k]), k).toBe(true);
    }
    expect(f.level).toBeCloseTo(0.25 * config.inputs.audio.levelScale, 6);
    for (const k of ['level', 'bass', 'mid', 'treble', 'flux', 'onset', 'beat']) {
      expect(f[k], k).toBeGreaterThanOrEqual(0);
      expect(f[k], k).toBeLessThanOrEqual(1);
    }
  });

  it('aynı now ile tekrar update yeniden hesaplamaz (analizöre ikinci okuma yok, aynı nesne); yeni now hesaplar', async () => {
    const { input, an } = await running();
    input.update({ now: 1, dt: 1 / 60 });
    const first = input.frame();
    const reads = an.reads;
    input.update({ now: 1, dt: 1 / 60 });
    input.update({ now: 1, dt: 1 / 60 });
    expect(an.reads).toBe(reads);
    expect(input.frame()).toBe(first);
    input.update({ now: 1 + 1 / 60, dt: 1 / 60 });
    expect(an.reads).toBe(reads + 1);
    expect(input.frame()).not.toBe(first);
  });

  it('BPM analizörü olayları: kick → beat 1\'den söner; reading → bpm (bpmMax kırpar); statechange → bpm', async () => {
    const { input, bpm } = await running();
    input.update({ now: 0, dt: 1 / 60 });
    expect(input.frame().beat).toBe(0);
    bpm.emit('kick');
    input.update({ now: 1, dt: 0 });
    expect(input.frame().beat).toBeCloseTo(1, 6);
    input.update({ now: 2, dt: config.inputs.audio.beat.decaySec });
    expect(input.frame().beat).toBeCloseTo(Math.exp(-1), 3);
    bpm.emit('reading', { bpm: 120 });
    input.update({ now: 3, dt: 1 / 60 });
    expect(input.frame().bpm).toBe(120);
    expect(input.bpm).toBe(120);
    bpm.emit('reading', { bpm: 1e6 });
    input.update({ now: 4, dt: 1 / 60 });
    expect(input.frame().bpm).toBe(config.inputs.audio.bpmMax);
    bpm.emit('reading', { bpm: NaN });
    bpm.emit('statechange', { to: { reading: { bpm: 90 } } });
    input.update({ now: 5, dt: 1 / 60 });
    expect(input.frame().bpm).toBe(90);
  });

  it('analizör error olayı: bpmStatus error, öznitelikler sürer', async () => {
    const { input, bpm } = await running();
    bpm.emit('error', new Error('worklet öldü'));
    expect(input.bpmStatus).toBe('error');
    expect(input.status).toBe('running');
    input.update({ now: 0, dt: 1 / 60 });
    expect(input.frame()).not.toBeNull();
  });
});

describe('useFile', () => {
  const bytes = () => new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);

  it('ArrayBuffer: decode → döngüde buffer kaynağı, hoparlöre (monitorFile) ve analizöre bağlı, start çağrılır; liveInput yok', async () => {
    const { input, env, bpmOptions } = setup({});
    const ab = bytes().buffer;
    const r = await input.useFile(ab);
    expect(r.ok).toBe(true);
    expect(input.source).toBe('file');
    const ac = env.last();
    const src = ac.sources[0];
    expect(src.name).toBe('bufferSource');
    expect(src.loop).toBe(true);
    expect(src.buffer).toEqual({ decoded: 8 });
    expect(src.started).toBe(1);
    expect(src.connected).toContain(ac.destination);
    expect(src.connected).toContain(ac.analyser);
    expect(bpmOptions[0]).not.toHaveProperty('liveInput');
  });

  it('TypedArray (alt görünüm dahil): yalnız kendi baytları çözülür', async () => {
    const { input, env } = setup({});
    const big = new Uint8Array(32);
    const view = big.subarray(8, 16);
    await input.useFile(view);
    expect(env.last().sources[0].buffer).toEqual({ decoded: 8 });
  });

  it('Blob/File benzeri (arrayBuffer()) kabul edilir', async () => {
    const { input, env } = setup({});
    const blob = { type: 'audio/wav', size: 16, arrayBuffer: async () => new ArrayBuffer(16) };
    expect((await input.useFile(blob)).ok).toBe(true);
    expect(env.last().sources[0].buffer).toEqual({ decoded: 16 });
  });

  it('monitorFile kapalıysa hoparlöre bağlanmaz', async () => {
    const cfg = structuredClone(config);
    cfg.inputs.audio.monitorFile = false;
    const env = makeAudioEnv();
    const input = createAudioInput({ config: cfg, AudioContextCtor: env.FakeAC, loadBpm: async () => makeBpm() });
    await input.useFile(bytes());
    expect(env.last().sources[0].connected).not.toContain(env.last().destination);
  });

  it('geçersiz girdi (bayt değil) ve decode hatası → error, tek warn, frame() null', async () => {
    const a = setup({});
    expect((await a.input.useFile('yol/dosya.wav')).status).toBe('error');
    expect(a.notes).toHaveLength(1);
    expect(a.input.frame()).toBeNull();
    const b = setup({ audioOpts: { decodeFails: true } });
    const r = await b.input.useFile(bytes());
    expect(r.status).toBe('error');
    expect(b.input.status).toBe('error');
    expect(b.notes).toHaveLength(1);
    expect(b.notes[0].message).toMatch(/çözülemedi/);
    expect(b.env.last().closed).toBe(1);
  });
});

describe('stop, dispose, yarış', () => {
  it('stop: iz, kaynak, analizör ve bağlam bırakılır; durum off/none; frame() null; abone düşmez', async () => {
    const md = okDevices();
    const { input, env, bpm } = setup({ mediaDevices: md });
    await input.useMic();
    const ac = env.last();
    const seen = [];
    input.subscribe((s) => seen.push(s.status));
    const r = await input.stop();
    expect(r).toEqual({ ok: true, status: 'off' });
    expect(input.status).toBe('off');
    expect(input.source).toBe('none');
    expect(input.bpmStatus).toBe('off');
    expect(input.bpm).toBe(0);
    expect(input.error).toBeNull();
    expect(md.stream.track.stopped).toBe(1);
    expect(ac.closed).toBe(1);
    expect(bpm.stopped).toBe(1);
    expect(bpm.handlers.size).toBe(0);
    expect(ac.sources[0].disconnected).toBeGreaterThan(0);
    expect(input.frame()).toBeNull();
    input.update({ now: 9, dt: 1 / 60 });
    expect(input.frame()).toBeNull();
    expect(seen.at(-1)).toBe('off');
  });

  it('stop çalışmıyorken de güvenli (iki kez)', async () => {
    const { input } = setup({ mediaDevices: okDevices() });
    expect((await input.stop()).ok).toBe(true);
    expect((await input.stop()).ok).toBe(true);
    expect(input.status).toBe('off');
  });

  it('dispose: durdurur, aboneleri temizler, ikinci çağrı güvenli', async () => {
    const { input, env } = setup({ mediaDevices: okDevices() });
    await input.useMic();
    const fn = vi.fn();
    input.subscribe(fn);
    await input.dispose();
    expect(input.status).toBe('off');
    expect(env.last().closed).toBe(1);
    const calls = fn.mock.calls.length;
    await input.dispose();
    expect(fn.mock.calls.length).toBe(calls);
  });

  it('abone hatası sağlayıcıyı durdurmaz; abonelikten çıkış çalışır', async () => {
    const { input } = setup({ mediaDevices: okDevices() });
    const good = vi.fn();
    input.subscribe(() => { throw new Error('abone patladı'); });
    const off = input.subscribe(good);
    await input.useMic();
    expect(input.status).toBe('running');
    expect(good).toHaveBeenCalled();
    off();
    const n = good.mock.calls.length;
    await input.stop();
    expect(good.mock.calls.length).toBe(n);
  });

  it('kaynak değiştirme: mic → file önceki bağlamı kapatır; başlatma sürerken stop() başlatmayı iptal eder (running olmaz)', async () => {
    const a = setup({ mediaDevices: okDevices() });
    await a.input.useMic();
    const first = a.env.last();
    await a.input.useFile(new Uint8Array(4));
    expect(first.closed).toBe(1);
    expect(a.input.source).toBe('file');
    expect(a.input.status).toBe('running');

    let release;
    const gate = new Promise((res) => { release = res; });
    const late = makeStream();
    const md = { getUserMedia: vi.fn(async () => { await gate; return late; }) };
    const b = setup({ mediaDevices: md });
    const p = b.input.useMic();
    await vi.waitFor(() => expect(md.getUserMedia).toHaveBeenCalled()); // izin istemi bekliyor
    const s = b.input.stop();
    release();
    const [r] = await Promise.all([p, s]);
    expect(r.canceled).toBe(true);
    expect(b.input.status).toBe('off');
    expect(b.input.frame()).toBeNull();
    expect(b.env.last().closed).toBe(1);
    expect(late.track.stopped).toBe(1); // iptal edilen başlatmanın mikrofonu açık kalmaz
  });
});

describe('loadRealtimeBpm (varsayılan yükleyici)', () => {
  it('dışa aktarılır (dinamik import: Node\'da kütüphane yüklenmez)', () => {
    expect(typeof loadRealtimeBpm).toBe('function');
  });
});

// --- F7 düzeltme turu 1 -------------------------------------------------------------------------------------------

describe('yarış: iptal edilen eski başlatma yeni çalışan kaynağı ezmez (inceleme #1)', () => {
  it('mikrofon izni beklenirken dosya running olur; izin sonra gelir → eski başlatma iptal, dosya running kalır, stop bırakır', async () => {
    let release;
    const gate = new Promise((res) => { release = res; });
    const late = makeStream();
    const md = { getUserMedia: vi.fn(async () => { await gate; return late; }) };
    const { input, env } = setup({ mediaDevices: md });
    const pMic = input.useMic();
    await vi.waitFor(() => expect(md.getUserMedia).toHaveBeenCalled()); // izin istemi bekliyor
    const micAc = env.last();
    expect((await input.useFile(new Uint8Array(8))).ok).toBe(true);
    const fileAc = env.last();
    expect(fileAc).not.toBe(micAc);
    expect(input.status).toBe('running');
    expect(input.source).toBe('file');

    release(); // izin onaylandı
    const r = await pMic;
    expect(r.canceled).toBe(true);
    expect(late.track.stopped).toBe(1); // eski mikrofon açık kalmaz
    expect(micAc.closed).toBe(1);
    // dosya düzeneği ezilmedi: running, frame() dolu, bağlam açık
    expect(input.status).toBe('running');
    expect(input.source).toBe('file');
    expect(fileAc.closed).toBe(0);
    input.update({ now: 1, dt: 1 / 60 });
    expect(input.frame()).not.toBeNull();
    // stop dosya bağlamını bırakabiliyor
    await input.stop();
    expect(fileAc.closed).toBe(1);
    expect(input.frame()).toBeNull();
  });
});

describe('dosya sınırları (inceleme #2)', () => {
  const cfgA = config.inputs.audio;

  it('checkAudioFile: boyut sınırı (bayt ve Blob); tür yalnız Blob/File (audio/* ya da bilinen uzantı)', () => {
    const small = { maxFileBytes: 10, fileExtensions: cfgA.fileExtensions };
    expect(checkAudioFile(new ArrayBuffer(10), small)).toBeNull();
    expect(checkAudioFile(new ArrayBuffer(11), small)).toMatch(/çok büyük/);
    expect(checkAudioFile(new Uint8Array(11), small)).toMatch(/çok büyük/);
    expect(checkAudioFile({ size: 11, type: 'audio/wav', arrayBuffer() {} }, small)).toMatch(/çok büyük/);
    // tür
    expect(checkAudioFile({ size: 1, type: 'audio/mpeg', name: 'a.bin', arrayBuffer() {} }, cfgA)).toBeNull();
    expect(checkAudioFile({ size: 1, type: '', name: 'Şarkı.FLAC', arrayBuffer() {} }, cfgA)).toBeNull();
    expect(checkAudioFile({ size: 1, type: 'video/webm', name: 'kayit.webm', arrayBuffer() {} }, cfgA)).toBeNull();
    expect(checkAudioFile({ size: 1, type: 'text/plain', name: 'not.txt', arrayBuffer() {} }, cfgA)).toMatch(/Ses dosyası değil/);
    expect(checkAudioFile({ size: 1, type: '', arrayBuffer() {} }, cfgA)).toMatch(/Ses dosyası değil/);
    expect(checkAudioFile({ size: 1, type: 'image/png', name: 'resim', arrayBuffer() {} }, cfgA)).toMatch(/Ses dosyası değil/);
    // bayt girdisinde tür yok; bayt olmayan girdi burada geçer (çözümde reddedilir)
    expect(checkAudioFile(new Uint8Array(4), cfgA)).toBeNull();
    expect(checkAudioFile('yol.wav', cfgA)).toBeNull();
    expect(cfgA.maxFileBytes).toBe(100_000_000);
  });

  it('büyük dosya useFile başında reddedilir: AudioContext açılmaz, error + tek warn, frame() null', async () => {
    const cfg = structuredClone(config);
    cfg.inputs.audio.maxFileBytes = 8;
    const { input, env, notes } = setup({ cfg });
    const seen = [];
    input.subscribe((x) => seen.push(x.status));
    const r = await input.useFile(new Uint8Array(9));
    expect(r).toMatchObject({ ok: false, status: 'error' });
    expect(input.status).toBe('error');
    expect(input.source).toBe('file');
    expect(input.error.message).toMatch(/çok büyük/);
    expect(env.instances).toHaveLength(0);
    expect(notes).toHaveLength(1);
    expect(notes[0].level).toBe('warn');
    expect(seen).toEqual(['error']);
    expect(input.frame()).toBeNull();
  });

  it('ses olmayan File reddedilir; çalışan önceki kaynak bırakılır (frame() null, bağlam kapanır)', async () => {
    const { input, env, notes } = setup({ mediaDevices: okDevices() });
    await input.useMic();
    const micAc = env.last();
    const file = { name: 'belge.pdf', type: 'application/pdf', size: 100, arrayBuffer: vi.fn(async () => new ArrayBuffer(100)) };
    const r = await input.useFile(file);
    expect(r.status).toBe('error');
    expect(file.arrayBuffer).not.toHaveBeenCalled(); // okunmadan reddedildi
    expect(micAc.closed).toBe(1);
    expect(env.instances).toHaveLength(1);
    expect(input.status).toBe('error');
    expect(input.frame()).toBeNull();
    expect(notes).toHaveLength(1);
    expect(notes[0].message).toMatch(/Ses dosyası değil/);
  });

  it('boyutu bildirilmeyen Blob okunduktan sonra aşarsa ve süre sınırı aşılırsa → error, bağlam kapanır', async () => {
    const cfg = structuredClone(config);
    cfg.inputs.audio.maxFileBytes = 8;
    const a = setup({ cfg });
    const r = await a.input.useFile({ type: 'audio/wav', arrayBuffer: async () => new ArrayBuffer(9) });
    expect(r.status).toBe('error');
    expect(a.notes[0].message).toMatch(/çok büyük/);
    expect(a.env.last().closed).toBe(1);

    const b = setup({ audioOpts: { duration: config.inputs.audio.maxFileSec + 1 } });
    const r2 = await b.input.useFile(new Uint8Array(8));
    expect(r2.status).toBe('error');
    expect(b.notes).toHaveLength(1);
    expect(b.notes[0].message).toMatch(/çok uzun/);
    expect(b.env.last().closed).toBe(1);
    const c = setup({ audioOpts: { duration: config.inputs.audio.maxFileSec } });
    expect((await c.input.useFile(new Uint8Array(8))).ok).toBe(true);
  });
});

describe('audioView: operatöre salt okunur cephe (inceleme #3)', () => {
  it('yalnız status, source, frame(); denetim yöntemleri yok; donmuş; canlı değerleri izler', async () => {
    const { input, env } = setup({ mediaDevices: okDevices() });
    const view = audioView(input);
    expect(Object.isFrozen(view)).toBe(true);
    expect(Object.keys(view).sort()).toEqual(['frame', 'raw', 'source', 'status']);
    for (const k of ['useMic', 'useFile', 'stop', 'dispose', 'subscribe', 'update', 'stats', 'error', 'bpm']) {
      expect(view[k], k).toBeUndefined();
    }
    expect(() => { 'use strict'; view.useMic = () => {}; }).toThrow(TypeError);
    expect(view.status).toBe('off');
    expect(view.frame()).toBeNull();
    await input.useMic();
    expect(view.status).toBe('running');
    expect(view.source).toBe('mic');
    env.last().analyser.time.fill(0.5);
    input.update({ now: 0, dt: 1 / 60 });
    expect(view.frame()).toBe(input.frame());
    expect(view.frame().level).toBeCloseTo(0.5, 6);
  });
});

describe('raw() ham veri cephesi (ADR-0028, K98-K99)', () => {
  async function running() {
    const ctx = setup({ mediaDevices: okDevices() });
    await ctx.input.useMic();
    return { ...ctx, an: ctx.env.last().analyser };
  }

  it('K98 running değilken null; running iken { wave, spectrum, sampleRate } ve değerler analizörden gelir', async () => {
    const { input, an, env } = await running();
    await input.stop();
    expect(input.raw()).toBeNull();
    const ctx = await running();
    ctx.an.time.fill(0.5);
    ctx.an.freq.fill(77);
    ctx.input.update({ now: 0, dt: 1 / 60 });
    const r = ctx.input.raw();
    expect(r.wave).toBeInstanceOf(Float32Array);
    expect(r.spectrum).toBeInstanceOf(Uint8Array);
    expect(r.wave.length).toBe(FFT);
    expect(r.spectrum.length).toBe(FFT / 2);
    expect(r.sampleRate).toBe(48_000);
    expect(r.wave[0]).toBe(0.5);
    expect(r.spectrum[0]).toBe(77);
    void an; void env;
  });

  it('K98 başlatmadan önce ve hata durumunda null', async () => {
    const { input } = setup({ mediaDevices: { getUserMedia: vi.fn(async () => { throw domError('NotAllowedError'); }) } });
    expect(input.raw()).toBeNull();
    await input.useMic();
    expect(input.status).toBe('denied');
    expect(input.raw()).toBeNull();
  });

  it('K98 ek hesap yok: raw() çağrısı analizöre okuma yapmaz; aynı karede iki çağrı aynı nesneleri döndürür', async () => {
    const { input, an } = await running();
    input.update({ now: 1, dt: 1 / 60 });
    const reads = an.reads;
    const a = input.raw();
    const b = input.raw();
    expect(an.reads).toBe(reads);
    expect(b).toBe(a);
    expect(b.wave).toBe(a.wave);
    expect(b.spectrum).toBe(a.spectrum);
  });

  it('K98 ardışık karelerde aynı dizi nesneleri, değerler yeni kareyle güncellenir (kopya yok)', async () => {
    const { input, an } = await running();
    an.time.fill(0.1);
    input.update({ now: 1, dt: 1 / 60 });
    const a = input.raw();
    const wave = a.wave;
    const spectrum = a.spectrum;
    expect(wave[10]).toBeCloseTo(0.1, 6);
    an.time.fill(0.3);
    an.freq.fill(200);
    input.update({ now: 2, dt: 1 / 60 });
    const b = input.raw();
    expect(b.wave).toBe(wave);
    expect(b.spectrum).toBe(spectrum);
    expect(wave[10]).toBeCloseTo(0.3, 6);
    expect(spectrum[5]).toBe(200);
  });

  it('K98 kaynak değişiminde tamponlar yeniden ayrılır; raw() yeni analizörün dizilerini verir', async () => {
    const { input, env } = await running();
    const first = input.raw().wave;
    await input.useMic();
    const an2 = env.last().analyser;
    an2.time.fill(0.2);
    input.update({ now: 5, dt: 1 / 60 });
    const r = input.raw();
    expect(r.wave).not.toBe(first);
    expect(r.wave[0]).toBeCloseTo(0.2, 6);
  });

  it('K99 audioView: raw var ve provider.raw()\'ya düşer; kaynak değiştiren yöntemler yok, görünüm donmuş', async () => {
    const { input, env } = setup({ mediaDevices: okDevices() });
    const view = audioView(input);
    expect(typeof view.raw).toBe('function');
    expect(Object.isFrozen(view)).toBe(true);
    for (const k of ['useMic', 'useFile', 'stop', 'dispose', 'subscribe']) expect(view[k], k).toBeUndefined();
    expect(view.raw()).toBeNull();
    await input.useMic();
    env.last().analyser.time.fill(0.5);
    input.update({ now: 0, dt: 1 / 60 });
    expect(view.raw()).toBe(input.raw());
    expect(view.raw().wave[0]).toBeCloseTo(0.5, 6);
  });
});

describe('çalışırken kaynak kaybı (inceleme #5)', () => {
  it('mikrofon izi ended → error, tek warn, bağlam kapanır, frame() null; yeniden başlatılabilir', async () => {
    const md = okDevices();
    const { input, env, notes } = setup({ mediaDevices: md });
    await input.useMic();
    const ac = env.last();
    expect(md.stream.track.listenerCount('ended')).toBe(1);
    md.stream.track.fire('ended');
    await vi.waitFor(() => expect(input.status).toBe('error'));
    expect(input.error.message).toMatch(/bağlantısı kesildi/);
    expect(notes).toHaveLength(1);
    expect(notes[0].level).toBe('warn');
    expect(ac.closed).toBe(1);
    expect(md.stream.track.listenerCount('ended')).toBe(0); // dinleyici bırakıldı
    expect(ac.listenerCount('statechange')).toBe(0);
    input.update({ now: 1, dt: 1 / 60 });
    expect(input.frame()).toBeNull();
    md.getUserMedia.mockImplementationOnce(async () => makeStream());
    expect((await input.useMic()).ok).toBe(true);
  });

  it('AudioContext suspended → resume denenir; başarılıysa running sürer, bildirim yok', async () => {
    const { input, env, notes } = setup({ audioOpts: {} });
    await input.useFile(new Uint8Array(8));
    const ac = env.last();
    const before = ac.resumed;
    ac.state = 'suspended';
    ac.fire('statechange');
    await vi.waitFor(() => expect(ac.resumed).toBe(before + 1));
    await Promise.resolve();
    expect(ac.state).toBe('running');
    expect(input.status).toBe('running');
    expect(notes).toHaveLength(0);
  });

  it('interrupted ve resume askıda → resumeTimeoutMs sonra error + warn (sahte saat); closed → error', async () => {
    vi.useFakeTimers();
    const a = setup({ mediaDevices: okDevices() });
    await a.input.useMic();
    const ac = a.env.last();
    ac.resumeNever = true;
    ac.state = 'interrupted';
    ac.fire('statechange');
    expect(a.input.status).toBe('running'); // deneme sürerken
    await vi.advanceTimersByTimeAsync(config.inputs.audio.resumeTimeoutMs + 10);
    expect(a.input.status).toBe('error');
    expect(a.input.error.message).toMatch(/askıda kaldı \(interrupted\)/);
    expect(a.notes).toHaveLength(1);
    expect(ac.closed).toBe(1);
    vi.useRealTimers();

    const b = setup({ mediaDevices: okDevices() });
    await b.input.useMic();
    const ac2 = b.env.last();
    ac2.state = 'closed';
    ac2.fire('statechange');
    await vi.waitFor(() => expect(b.input.status).toBe('error'));
    expect(b.notes).toHaveLength(1);
  });

  it('bırakılmış düzeneğin olayları yok sayılır (stop sonrası ended/statechange durumu değiştirmez)', async () => {
    const md = okDevices();
    const { input, env, notes } = setup({ mediaDevices: md });
    await input.useMic();
    const ac = env.last();
    await input.stop();
    md.stream.track.fire('ended');
    ac.state = 'suspended';
    ac.fire('statechange');
    await Promise.resolve();
    expect(input.status).toBe('off');
    expect(notes).toHaveLength(0);
  });
});

describe('stats (measure, inceleme #8)', () => {
  it('measure kapalı: ölçüm yok (samples 0, saat çağrılmaz)', async () => {
    const clock = vi.fn(() => 0);
    const { input } = setup({ mediaDevices: okDevices(), extra: { clock } });
    await input.useMic();
    input.update({ now: 0, dt: 1 / 60 });
    expect(clock).not.toHaveBeenCalled();
    expect(input.stats()).toEqual({ updateMs: 0, p95Ms: 0, samples: 0 });
  });

  it('measure açık: son statsWindow karenin p95\'i (halka)', async () => {
    let t = 0;
    const durations = [];
    let k = 0;
    const clock = () => {
      // her update iki çağrı: başlangıç, bitiş (bitişte süre eklenir)
      if (k++ % 2 === 1) t += durations.shift() ?? 0;
      return t;
    };
    const cfg = structuredClone(config);
    cfg.inputs.audio.statsWindow = 20;
    const { input } = setup({ mediaDevices: okDevices(), cfg, extra: { measure: true, clock } });
    await input.useMic();
    // önce 20 kare 100 ms (halkadan düşecek), sonra 1..20 ms
    for (let i = 0; i < 20; i++) durations.push(100);
    for (let i = 1; i <= 20; i++) durations.push(i);
    for (let i = 0; i < 40; i++) input.update({ now: i, dt: 1 / 60 });
    const s = input.stats();
    expect(s.samples).toBe(20);
    expect(s.updateMs).toBe(20);
    expect(s.p95Ms).toBe(19); // ceil(0,95·20) = 19. sıradaki
  });
});
