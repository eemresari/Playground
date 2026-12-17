// audio.test.js: ses sağlayıcısı durum makinesi (U-AUD-5, K12, K15 ön koşulu). Web Audio, mediaDevices ve BPM
// analizörü sahtedir (enjekte); gerçek AudioContext/worklet e2e'de (E47, E52, E54). Zaman: sahte saat gerektiğinde.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createAudioInput, statusForMediaError } from '../../../src/core/inputs/audio.js';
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
function makeAudioEnv({ resumeNever = false, state = 'running', decodeFails = false, duration, sink } = {}) {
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
      this.analysers = [...(this.analysers ?? []), a]; // mikrofonda [ölçüm, analizör]
      this.analyser = a;
      return a;
    }
    createGain() { const n = makeNode('gain'); n.gain = { value: 1 }; this.gainNode = n; return n; }
    createMediaStreamSource(stream) { const n = makeNode('streamSource'); n.stream = stream; this.sources.push(n); return n; }
    createBufferSource() { const n = makeNode('bufferSource'); this.sources.push(n); return n; }
    async decodeAudioData(buf) {
      if (decodeFails) throw new Error('çözülemedi');
      return duration === undefined ? { decoded: buf.byteLength } : { decoded: buf.byteLength, duration };
    }
  }
  // sink: undefined → setSinkId yok (desteklenmiyor); işlev → sahte setSinkId(id) (reddedebilir)
  if (sink) FakeAC.prototype.setSinkId = function (id) { this.sinkCalls = [...(this.sinkCalls ?? []), id]; return sink(id); };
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
    expect(ac.sources[0].connected).toContain(ac.gainNode); // kaynak → otomatik kazanç → analizör (ADR-0044)
    expect(ac.gainNode.connected).toContain(ac.analyser);
    expect([...ac.sources[0].connected, ...ac.gainNode.connected]).not.toContain(ac.destination);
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

});

describe('otomatik kazanç ve sinyal yok (ADR-0044)', () => {
  const AG = config.inputs.audio.autoGain;
  it('kısık mikrofon hedef tepeye yükseltilir; sessizlik silentAfterSec sonra `silent`, sinyal gelince söner; stop sıfırlar', async () => {
    const { input, env } = setup({ mediaDevices: okDevices() });
    await input.useMic();
    const ac = env.last();
    const [meter] = ac.analysers;
    meter.time.fill(0.07); // BlackHole −22 dB
    input.update({ now: 0, dt: 1 / 60 });
    expect(ac.gainNode.gain.value).toBeCloseTo(AG.target / 0.07, 3);
    expect(input.silent).toBe(false);
    meter.time.fill(0);
    for (let i = 1; i <= config.inputs.audio.silentAfterSec * 60 + 2; i++) input.update({ now: i, dt: 1 / 60 });
    expect(input.silent).toBe(true);
    expect(ac.gainNode.gain.value, 'sessizlikte kazanç durur').toBeCloseTo(AG.target / 0.07, 3);
    meter.time.fill(0.07);
    input.update({ now: 9999, dt: 1 / 60 });
    expect(input.silent).toBe(false);
    await input.stop();
    expect(input.inputGain).toBe(1);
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

});

// --- F7 düzeltme turu 1 -------------------------------------------------------------------------------------------



describe('F14a cihaz seçimi (T6/T7)', () => {
  const noteText = (notes) => notes.map((n) => `${n.level}:${n.message}`);

  it('useMic({ deviceId }) → getUserMedia audio.deviceId { exact }; deviceId\'siz çağrı ve setPreferredInput davranışı', async () => {
    const md = okDevices();
    const { input } = setup({ mediaDevices: md });
    await input.useMic({ deviceId: 'abc' });
    expect(md.getUserMedia).toHaveBeenLastCalledWith({ audio: { ...config.inputs.audio.mic, deviceId: { exact: 'abc' } } });
    input.setPreferredInput('xyz');
    await input.useMic();
    expect(md.getUserMedia).toHaveBeenLastCalledWith({ audio: { ...config.inputs.audio.mic, deviceId: { exact: 'xyz' } } });
    await input.useMic({ deviceId: '' }); // açık varsayılan
    expect(md.getUserMedia).toHaveBeenLastCalledWith({ audio: config.inputs.audio.mic });
  });

  it('kayıtlı cihaz yok (NotFound/Overconstrained) → kimliksiz varsayılanla çalışır, uyarı yalnız bir kez', async () => {
    const stream = makeStream();
    const calls = [];
    const md = { getUserMedia: vi.fn(async (c) => {
      calls.push(c);
      if (c.audio.deviceId) throw domError(calls.length === 1 ? 'NotFoundError' : 'OverconstrainedError');
      return stream;
    }) };
    const { input, notes } = setup({ mediaDevices: md });
    expect((await input.useMic({ deviceId: 'eski' })).status).toBe('running');
    expect((await input.useMic({ deviceId: 'eski' })).status).toBe('running');
    expect(calls.map((c) => !!c.audio.deviceId)).toEqual([true, false, true, false]);
    expect(noteText(notes)).toEqual(['warn:Kayıtlı ses cihazı bulunamadı, varsayılan kullanılıyor']);
  });

  it('setOutput: setSinkId uygulanır (çalışan ve sonraki bağlama); hata → varsayılan \'\' + bir kez uyarı, seçim korunur; mikrofon destination\'a bağlanmaz', async () => {
    const sink = vi.fn(async (id) => { if (id === 'kayip') throw domError('NotFoundError'); });
    const md = okDevices();
    const { input, env, notes } = setup({ mediaDevices: md, audioOpts: { sink } });
    expect(input.outputSupported).toBe(true);
    await input.useMic();
    const ac = env.last();
    expect(ac.sinkCalls).toBeUndefined(); // varsayılan: gereksiz çağrı yok
    expect(await input.setOutput('hp1')).toEqual({ ok: true });
    expect(ac.sinkCalls).toEqual(['hp1']);
    expect(ac.sources[0].connected).not.toContain(ac.destination);
    expect(await input.setOutput('kayip')).toEqual({ ok: false, fellBack: true });
    expect(ac.sinkCalls.slice(-2)).toEqual(['kayip', '']);
    expect(input.outputId).toBe('kayip');
    await input.setOutput('kayip');
    expect(noteText(notes)).toEqual(['warn:Kayıtlı ses çıkışı bulunamadı, varsayılan kullanılıyor']);
    await input.useMic(); // yeni bağlama seçili çıkışı yeniden dener
    expect(env.last().sinkCalls[0]).toBe('kayip');
  });

  it('setSinkId desteklenmiyorsa outputSupported false; seçim varsa tek uyarı, ses yine başlar', async () => {
    const { input, notes } = setup({ mediaDevices: okDevices() });
    expect(input.outputSupported).toBe(false);
    await input.setOutput('hp1');
    expect((await input.useMic()).status).toBe('running');
    await input.useMic();
    expect(noteText(notes)).toEqual(['warn:Bu ortamda ses çıkışı seçimi desteklenmiyor, varsayılan kullanılıyor']);
  });
});
