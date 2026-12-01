// vision.js + workerCore.js + segmenter/pose/hand (F8 U-VIS-1..6): zamanlayıcı, monoton zaman damgası, GPU→CPU yedeği, hata →
// 'error' + tek uyarı, worker meşgulken kare atlama, çıktıların donması, istatistik. Worker sahte factory ile; workerCore döngüsü
// (loopback) gerçek mesaj protokolünü uçtan uca sınar. MediaPipe yüklenmez.
import { describe, expect, it, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createHand, handsFromResult } from '../../../src/core/inputs/hand.js';
import { createPose, poseFromResult } from '../../../src/core/inputs/pose.js';
import { createSegmenter } from '../../../src/core/inputs/segmenter.js';
import { createScheduler, createVision, createWindowStats, releaseMask } from '../../../src/core/inputs/vision.js';
import { createMask } from '../../../src/core/inputs/mask.js';
import { createWorkerCore } from '../../../src/core/inputs/workerCore.js';
import { fakeClock } from '../support/vision-helpers.js';

const cfg = { vision: config.inputs.vision, models: config.models };
const flush = async () => {
  for (let i = 0; i < 8; i++) await Promise.resolve();
};

// --- Sahte MediaPipe görevleri -----------------------------------------------------------------------------------------
const lms = (n, x = 0.5) => Array.from({ length: n }, (_, i) => ({ x: x + i * 0.001, y: 0.4, z: 0, visibility: 0.9 }));
function fakeTasks(over = {}) {
  const calls = { seg: [], pose: [], hand: [] };
  const mw = 8, mh = 6;
  const tasks = {
    seg: {
      segmentForVideo(src, ts, cb) {
        calls.seg.push({ ts, src });
        const buf = new Float32Array(mw * mh).fill(0.2);
        buf[10] = 1;
        cb({ confidenceMasks: [{ width: mw, height: mh, getAsFloat32Array: () => buf }] });
      },
    },
    pose: {
      detectForVideo(src, ts) {
        calls.pose.push({ ts });
        return { landmarks: [lms(33)] };
      },
    },
    hand: {
      detectForVideo(src, ts) {
        calls.hand.push({ ts });
        return { landmarks: [lms(21, 0.3)], handedness: [[{ categoryName: 'Right', score: 0.95 }]] };
      },
    },
    delegates: { seg: 'GPU', pose: 'GPU', hand: 'GPU' },
    errors: [],
    ...over,
  };
  return { tasks, calls };
}

/** workerCore'a bağlı sahte Worker. manual: sonuçlar `release()` ile teslim edilir (meşgul benzetimi). */
function loopback({ tasks, manual = false, loadError = null }) {
  const inbox = [];
  const posted = [];
  let held = [];
  const w = {
    onmessage: null,
    onerror: null,
    terminated: false,
    posted,
    postMessage(msg) {
      posted.push(msg);
      core.handle(msg);
    },
    terminate() {
      w.terminated = true;
    },
    release() {
      const h = held;
      held = [];
      for (const m of h) w.onmessage?.({ data: m });
    },
    inbox,
  };
  const deliver = (msg) => {
    inbox.push(msg);
    if (manual && msg.type === 'result') held.push(msg);
    else queueMicrotask(() => w.onmessage?.({ data: msg }));
  };
  const core = createWorkerCore({
    loadTasks: async () => {
      if (loadError) throw loadError;
      return tasks;
    },
    post: (m) => deliver(m),
    now: () => 0,
    makeCanvas: (w2, h2) => ({ width: w2, height: h2, getContext: () => ({ drawImage() {}, filter: '' }) }),
  });
  return w;
}

function rig({ tasks = fakeTasks().tasks, manual = false, loadError = null, notify = vi.fn() } = {}) {
  const clock = fakeClock(1000);
  const video = { readyState: 4, videoWidth: 640, videoHeight: 360, currentTime: 0 };
  const camera = { status: 'running', video };
  const worker = loopback({ tasks, manual, loadError });
  const bitmaps = [];
  const createBitmap = async () => {
    const b = { width: 640, height: 360, closed: false, close() { this.closed = true; } };
    bitmaps.push(b);
    return b;
  };
  const sinkCalls = [];
  const vision = createVision({
    camera, config: cfg, notify, now: clock.now, workerFactory: () => worker, createBitmap, baseUrl: 'http://localhost/app/',
    maskSink: (...a) => sinkCalls.push(a),
  });
  /** yeni kamera karesi + update + mesaj akıtma */
  const tick = async (advance = 33) => {
    clock.advance(advance);
    video.currentTime += advance / 1000;
    vision.update({ now: clock.now() / 1000 });
    await flush();
  };
  return { vision, camera, video, worker, clock, notify, bitmaps, sinkCalls, tick };
}

describe('U-VIS createScheduler', () => {
  it('U-VIS-1 seg her kare, poz her 2 işlenen karede (ilk karede), el poz karesinden 1 kaydırılmış', () => {
    const s = createScheduler({ segEvery: 1, poseEvery: 2, handEvery: 2 });
    const plans = Array.from({ length: 6 }, () => s.next());
    expect(plans.map((p) => p.seg)).toEqual([true, true, true, true, true, true]);
    expect(plans.map((p) => p.pose)).toEqual([true, false, true, false, true, false]);
    expect(plans.map((p) => p.hand)).toEqual([false, true, false, true, false, true]);
  });

  it('everyN 3 ve geçersiz değerler; demand kapalıyken seg/el atlanır, poz hiç kapanmaz', () => {
    const s = createScheduler({ segEvery: 3, poseEvery: 1, handEvery: 3 });
    expect(Array.from({ length: 6 }, () => s.next()).map((p) => p.seg)).toEqual([true, false, false, true, false, false]);
    const bad = createScheduler({ segEvery: 0, poseEvery: NaN, handEvery: -2 });
    expect(bad.next()).toEqual({ seg: true, pose: true, hand: true });
    const d = createScheduler({ segEvery: 1, poseEvery: 1, handEvery: 1 }).next({ seg: false, hand: false });
    expect(d).toEqual({ seg: false, pose: true, hand: false });
  });

  it('reset başa sarar', () => {
    const s = createScheduler({ segEvery: 1, poseEvery: 2, handEvery: 2 });
    s.next();
    s.next();
    s.reset();
    expect(s.next().pose).toBe(true);
  });
});

describe('createWindowStats', () => {
  it('p50/p95, pencere sınırı, null/NaN yok sayılır', () => {
    const w = createWindowStats(100);
    expect(w.summary()).toEqual({ n: 0, p50: null, p95: null });
    for (let i = 1; i <= 100; i++) w.add(i);
    w.add(null);
    w.add(Number.NaN);
    const s = w.summary();
    expect(s.n).toBe(100);
    expect(s.p50).toBe(51);
    expect(s.p95).toBe(96);
    const small = createWindowStats(3);
    [1, 2, 3, 4, 5].forEach((x) => small.add(x));
    expect(small.summary().n).toBe(3);
    expect(small.summary().p50).toBe(4);
  });
});

describe('U-VIS createVision (worker sahte factory)', () => {
  it('U-VIS-2 kendiliğinden başlamaz: kamera kapalıyken worker kurulmaz, çıktılar null', async () => {
    const r = rig();
    r.camera.status = 'off';
    const factory = vi.fn(() => r.worker);
    const v = createVision({ camera: r.camera, config: cfg, workerFactory: factory, now: r.clock.now });
    v.update({});
    await flush();
    expect(factory).not.toHaveBeenCalled();
    expect(v.status).toBe('idle');
    expect([v.frame(), v.face(), v.hands(), v.pose()]).toEqual([null, null, null, null]);
  });

  it('init mesajı: yerel mutlak URL, config sayıları, delegate', async () => {
    const r = rig();
    await r.tick();
    const init = r.worker.posted[0];
    expect(init.type).toBe('init');
    expect(init.wasmBase).toBe('http://localhost/app/mediapipe/wasm');
    expect(init.seg.url).toBe('http://localhost/app/models/selfie_segmenter.tflite');
    expect(init.pose.url).toBe('http://localhost/app/models/pose_landmarker_lite.task');
    expect(init.hand.url).toBe('http://localhost/app/models/hand_landmarker.task');
    expect(init.delegate).toBe('GPU');
    expect(init.fallbackDelegate).toBe('CPU');
    expect(init.seg.crop).toEqual(config.inputs.vision.segmentation.crop);
    expect(init.hand.numHands).toBe(2);
    expect(init.pose.numPoses).toBe(1);
    expect(r.vision.status).toBe('running');
  });

  it('uçtan uca: kare gönderilir, maske sink\'e (aktarılan tampon), poz/el/yüz çıktısı donmuş ve ADR-0021 §4 biçiminde', async () => {
    const r = rig();
    await r.tick(); // worker kurulumu
    expect(r.vision.frame()).toBeNull();
    await r.tick();
    await r.tick(); // sonuç teslim + işlenir
    const f = r.vision.frame();
    expect(f).toEqual({ id: 1, t: expect.any(Number), width: 640, height: 360 });
    expect(Object.isFrozen(f)).toBe(true);
    expect(r.sinkCalls.length).toBeGreaterThanOrEqual(1);
    const [data, w, h, bg] = r.sinkCalls[0];
    expect(data).toBeInstanceOf(Float32Array);
    expect([w, h, bg]).toEqual([8, 6, false]);
    const face = r.vision.face();
    expect(face).toHaveLength(33);
    expect(Object.isFrozen(face)).toBe(true);
    const pose = r.vision.pose();
    expect(pose.landmarks).toHaveLength(33);
    expect(pose.score).toBeCloseTo(0.9, 6);
    expect(Object.isFrozen(pose)).toBe(true);
    expect(Object.isFrozen(pose.landmarks[0])).toBe(true);
    await r.tick();
    await r.tick();
    const hands = r.vision.hands();
    expect(hands.hands).toHaveLength(1);
    expect(hands.hands[0].handedness).toBe('Right');
    expect(hands.hands[0].landmarks).toHaveLength(21);
    expect(Object.isFrozen(hands)).toBe(true);
    expect(Object.isFrozen(hands.hands[0].landmarks[0])).toBe(true);
  });

  it('yeni kamera karesi yoksa gönderilmez; bitmap worker\'a aktarılır ve kapatılır', async () => {
    const r = rig();
    await r.tick();
    await r.tick();
    const sentBefore = r.vision.stats().sent;
    r.vision.update({}); // currentTime aynı
    await flush();
    expect(r.vision.stats().sent).toBe(sentBefore);
    await r.tick();
    expect(r.vision.stats().sent).toBe(sentBefore + 1);
    expect(r.bitmaps.every((b) => b.closed)).toBe(true);
  });

  it('requestVideoFrameCallback varsa kare sayacı onunla (currentTime bakılmaz)', async () => {
    const r = rig();
    let cb = null;
    r.video.requestVideoFrameCallback = (fn) => { cb = fn; };
    await r.tick(); // izleyici kuruldu, kurulum
    await r.tick();
    expect(r.vision.stats().sent).toBe(0); // rVFC tetiklenmedi
    cb();
    await r.tick();
    expect(r.vision.stats().sent).toBe(1);
  });

  it('U-VIS-3 zaman damgaları kesin artan (aynı ms saatinde bile)', async () => {
    const f = fakeTasks();
    const r = rig({ tasks: f.tasks });
    await r.tick();
    for (let i = 0; i < 6; i++) {
      r.video.currentTime += 0.033; // yeni kare var ama ms saati ilerlemiyor
      r.vision.update({});
      await flush();
    }
    const ts = f.calls.seg.map((c) => c.ts);
    expect(ts.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < ts.length; i++) expect(ts[i]).toBeGreaterThan(ts[i - 1]);
    for (const k of ['pose', 'hand']) {
      const t = f.calls[k].map((c) => c.ts);
      for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThan(t[i - 1]);
    }
  });

  it('poz her 2 işlenen karede, el diğerlerinde (zamanlayıcı worker\'a plan olarak gider)', async () => {
    const f = fakeTasks();
    const r = rig({ tasks: f.tasks });
    await r.tick();
    for (let i = 0; i < 8; i++) await r.tick();
    expect(f.calls.seg.length).toBe(8);
    expect(f.calls.pose.length).toBe(4);
    expect(f.calls.hand.length).toBe(4);
  });

  it('U-VIS-4 worker meşgulken yeni kare atlanır (kuyruk yok), dropped sayılır; sonuç gelince devam', async () => {
    const r = rig({ manual: true });
    await r.tick();
    await r.tick(); // 1 kare gönderildi, sonuç tutuluyor
    expect(r.vision.stats().sent).toBe(1);
    await r.tick();
    await r.tick();
    expect(r.vision.stats().sent).toBe(1);
    expect(r.vision.stats().dropped).toBe(2);
    r.worker.release();
    await r.tick(); // sonuç işlenir + yeni kare gider
    expect(r.vision.stats().processed).toBe(1);
    expect(r.vision.stats().sent).toBe(2);
  });

  it('U-VIS-5 istatistik: segMs/poseMs/handMs/workerMs/rttMs özetleri, delegates', async () => {
    const f = fakeTasks();
    const worker = loopback({ tasks: f.tasks });
    const c = fakeClock(0);
    const video = { readyState: 4, videoWidth: 320, videoHeight: 180, currentTime: 0 };
    const v = createVision({
      camera: { status: 'running', video }, config: cfg, now: c.now, workerFactory: () => worker,
      createBitmap: async () => ({ width: 320, height: 180, close() {} }), baseUrl: 'http://x/',
    });
    for (let i = 0; i < 6; i++) {
      c.advance(33);
      video.currentTime += 0.033;
      v.update({});
      await flush();
    }
    const s = v.stats();
    expect(s.processed).toBeGreaterThanOrEqual(3);
    expect(s.segMs.n).toBe(s.processed);
    expect(s.poseMs.n).toBeGreaterThanOrEqual(1);
    expect(s.handMs.n).toBeGreaterThanOrEqual(1);
    expect(s.workerMs.n).toBe(s.processed);
    expect(s.rttMs.n).toBe(s.processed);
    expect(s.delegates).toEqual({ seg: 'GPU', pose: 'GPU', hand: 'GPU' });
    expect(s.error).toBeNull();
  });

  it('U-VIS-6a GPU kurulamayıp CPU\'ya düşünce tek uyarı; çalışmaya devam', async () => {
    const f = fakeTasks({ delegates: { seg: 'CPU', pose: 'CPU', hand: 'GPU' }, errors: ['seg/GPU: x'] });
    const r = rig({ tasks: f.tasks });
    await r.tick();
    await r.tick();
    await r.tick();
    await r.tick();
    expect(r.vision.status).toBe('running');
    const warns = r.notify.mock.calls.filter((c) => c[0] === 'warn');
    expect(warns).toHaveLength(1);
    expect(warns[0][1]).toMatch(/seg\/pose/);
    expect(warns[0][1]).toMatch(/CPU/);
  });

  it('U-VIS-6b model/wasm kurulamadı → status error + tek uyarı, kare döngüsü sürer (atmaz), yeniden denenmez', async () => {
    const r = rig({ tasks: { seg: null, pose: { detectForVideo() {} }, hand: null, delegates: {}, errors: ['seg/GPU: yok', 'seg/CPU: yok'] } });
    for (let i = 0; i < 5; i++) await r.tick();
    expect(r.vision.status).toBe('error');
    expect(r.vision.stats().error).toMatch(/segmentasyon/);
    expect(r.notify.mock.calls.filter((c) => c[0] === 'warn')).toHaveLength(1);
    expect(r.worker.terminated).toBe(true);
    expect(r.vision.frame()).toBeNull();
    expect(r.worker.posted.filter((m) => m.type === 'init')).toHaveLength(1);
  });

  it('worker yüklenirken fırlatırsa (loadTasks hatası) ve factory fırlatırsa error + tek uyarı', async () => {
    const r = rig({ loadError: new Error('wasm 404') });
    for (let i = 0; i < 3; i++) await r.tick();
    expect(r.vision.status).toBe('error');
    expect(r.vision.stats().error).toMatch(/wasm 404/);
    const notify = vi.fn();
    const v = createVision({
      camera: { status: 'running', video: { readyState: 4, videoWidth: 1, videoHeight: 1, currentTime: 0 } },
      config: cfg, notify, workerFactory: () => { throw new Error('Worker yok'); },
    });
    v.update({});
    v.update({});
    expect(v.status).toBe('error');
    expect(notify).toHaveBeenCalledTimes(1);
  });

  it('el modeli yoksa uyarı ama seg/poz sürer', async () => {
    const f = fakeTasks({ hand: null });
    const r = rig({ tasks: f.tasks });
    for (let i = 0; i < 5; i++) await r.tick();
    expect(r.vision.status).toBe('running');
    expect(r.vision.frame()).not.toBeNull();
    expect(r.vision.hands()).toBeNull();
    expect(r.notify.mock.calls.filter((c) => /el/.test(c[1]))).toHaveLength(1);
  });

  it('kare hatası: error + tek uyarı, sonraki başarılı sonuç running\'e döndürür', async () => {
    const f = fakeTasks();
    let fail = true;
    const orig = f.tasks.seg.segmentForVideo;
    f.tasks.seg.segmentForVideo = (...a) => {
      if (fail) throw new Error('segment çöktü');
      return orig(...a);
    };
    const r = rig({ tasks: f.tasks });
    await r.tick();
    await r.tick();
    await r.tick();
    expect(r.vision.status).toBe('error');
    await r.tick();
    expect(r.notify.mock.calls.filter((c) => c[0] === 'warn')).toHaveLength(1);
    fail = false;
    await r.tick();
    await r.tick();
    await r.tick();
    expect(r.vision.status).toBe('running');
    expect(r.vision.frame()).not.toBeNull();
    expect(r.bitmaps.every((b) => b.closed)).toBe(true);
  });

  it('worker onerror → terminal error, tek uyarı', async () => {
    const r = rig();
    await r.tick();
    r.worker.onerror({ message: 'patladı' });
    await r.tick();
    await r.tick();
    expect(r.vision.status).toBe('error');
    expect(r.worker.terminated).toBe(true);
    expect(r.notify.mock.calls.filter((c) => c[0] === 'warn')).toHaveLength(1);
  });

  it('kamera durunca çıktılar null olur, yeniden açılınca taze başlar', async () => {
    const r = rig();
    for (let i = 0; i < 5; i++) await r.tick();
    expect(r.vision.frame()).not.toBeNull();
    r.camera.status = 'off';
    expect(r.vision.frame()).toBeNull();
    expect(r.vision.pose()).toBeNull();
    r.vision.update({});
    r.camera.status = 'running';
    expect(r.vision.frame()).toBeNull(); // sıfırlandı, yeni sonuç henüz yok
    await r.tick();
    await r.tick();
    await r.tick();
    expect(r.vision.frame()).not.toBeNull();
  });

  it('kişi yoksa (maske yok) sink null alır; poz bulunamazsa face/pose null', async () => {
    const f = fakeTasks();
    f.tasks.seg.segmentForVideo = (src, ts, cb) => cb({ confidenceMasks: [] });
    f.tasks.pose.detectForVideo = () => ({ landmarks: [] });
    f.tasks.hand.detectForVideo = () => ({ landmarks: [], handedness: [] });
    const r = rig({ tasks: f.tasks });
    for (let i = 0; i < 5; i++) await r.tick();
    expect(r.sinkCalls.length).toBeGreaterThan(0);
    expect(r.sinkCalls.every((c) => c[0] === null)).toBe(true);
    expect(r.vision.face()).toBeNull();
    expect(r.vision.pose()).toBeNull();
    expect(r.vision.hands()).toBeNull();
    expect(r.vision.frame()).not.toBeNull(); // kare akışı sürer
  });

  it('maskSink atanabilir: nesne (update) ve işlev; setDemand el/seg\'i kapatır', async () => {
    const f = fakeTasks();
    const r = rig({ tasks: f.tasks });
    const mask = { update: vi.fn() };
    r.vision.maskSink = mask;
    r.vision.setDemand({ hand: false, seg: false });
    for (let i = 0; i < 4; i++) await r.tick();
    await r.tick();
    expect(f.calls.hand.length).toBe(0);
    expect(f.calls.seg.length).toBe(0);
    expect(mask.update).not.toHaveBeenCalled();
    r.vision.setDemand({ seg: true });
    for (let i = 0; i < 4; i++) await r.tick();
    expect(mask.update).toHaveBeenCalled();
    expect(mask.update.mock.calls[0][0]).toBeInstanceOf(Float32Array);
    expect(r.vision.maskSink).toBe(mask);
  });

  it('dispose worker\'ı sonlandırır ve update artık işlemez', async () => {
    const r = rig();
    await r.tick();
    r.vision.dispose();
    expect(r.worker.terminated).toBe(true);
    const before = r.worker.posted.length;
    await r.tick();
    expect(r.worker.posted.length).toBe(before);
  });

  it('config: tüm config kökü de kabul edilir', async () => {
    const r = rig();
    const v = createVision({ camera: r.camera, config, workerFactory: () => r.worker, now: r.clock.now, baseUrl: 'http://x/' });
    v.update({});
    expect(r.worker.posted.some((m) => m.type === 'init')).toBe(true);
    expect(() => createVision({ camera: r.camera, config: { vision: config.inputs.vision } })).toThrow(/models/);
  });
});

describe('workerCore + sarmalayıcılar', () => {
  it('segmenter: kırpma, tam kareye yerleştirme ve sonraki kare için bbox', () => {
    const W = 64, H = 48;
    const calls = [];
    const task = {
      segmentForVideo(src, ts, cb) {
        calls.push(src);
        const w = src.width ?? W, h = src.height ?? H;
        const d = new Float32Array(w * h);
        for (let y = h * 0.3; y < h * 0.7; y++) for (let x = w * 0.4; x < w * 0.6; x++) d[Math.floor(y) * w + Math.floor(x)] = 1;
        cb({ confidenceMasks: [{ width: w, height: h, getAsFloat32Array: () => d }] });
      },
    };
    const makeCanvas = (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {}, filter: '' }) });
    const seg = createSegmenter({ task, spec: { maskIndex: 0, background: false }, cfg: { brightness: 1, contrast: 1, crop: { ...config.inputs.vision.segmentation.crop, minSize: 0.5 } }, makeCanvas });
    const src = { width: W, height: H, videoWidth: undefined };
    const a = seg.segment(src, 1);
    expect(a.crop).toBeNull(); // ilk kare tam
    expect(calls[0]).toBe(src); // iyileştirme yok → özgün kaynak
    expect([a.width, a.height]).toEqual([W, H]);
    const b = seg.segment(src, 2);
    expect(b.crop).not.toBeNull(); // kişi bulundu → kırpma
    expect(calls[1]).not.toBe(src); // tuval
    expect([b.width, b.height]).toEqual([W, H]); // tam kare çıktı
    expect(b.data.length).toBe(W * H);
    expect(b.copyMs).not.toBeNull();
  });

  it('segmenter: parlaklık/kontrast ≠ 1 ise tuval filtresi uygulanır', () => {
    const ctx = { drawImage: vi.fn(), filter: '' };
    const task = { segmentForVideo: (s, t, cb) => cb({ confidenceMasks: [{ width: 4, height: 4, getAsFloat32Array: () => new Float32Array(16) }] }) };
    const seg = createSegmenter({ task, spec: { maskIndex: 0, background: false }, cfg: { brightness: 1.5, contrast: 1.2, crop: { ...config.inputs.vision.segmentation.crop, enabled: false } }, makeCanvas: (w, h) => ({ width: w, height: h, getContext: () => ctx }) });
    seg.segment({ width: 4, height: 4 }, 1);
    expect(ctx.filter).toBe('brightness(1.5) contrast(1.2)');
    expect(ctx.drawImage).toHaveBeenCalled();
  });

  it('poseFromResult / handsFromResult: düz nesne, skor, etiket; boş → null/[]', () => {
    expect(poseFromResult({ landmarks: [] })).toBeNull();
    expect(poseFromResult(undefined)).toBeNull();
    const p = poseFromResult({ landmarks: [[{ x: 0, y: 0, z: 0, visibility: 0.5 }, { x: 1, y: 1, z: 0 }]] });
    expect(p.score).toBeCloseTo(0.75, 6);
    expect(handsFromResult({ landmarks: [] })).toEqual([]);
    const h = handsFromResult({ landmarks: [[{ x: 0.1, y: 0.2 }]], handedness: [[{ categoryName: 'Left', score: 0.8 }]] });
    expect(h).toEqual([{ handedness: 'Left', score: 0.8, landmarks: [{ x: 0.1, y: 0.2, z: 0 }] }]);
    expect(handsFromResult({ landmarks: [[{ x: 0, y: 0, z: 0 }]] })[0].handedness).toBe('Unknown');
    const t = { detectForVideo: () => ({ landmarks: [] }) };
    expect(createPose({ task: t }).run({}, 1).pose).toBeNull();
    expect(createHand({ task: t }).run({}, 1).hands).toEqual([]);
  });

  it('workerCore: init sonrası frame → result (maske buffer aktarım listesinde), bitmap kapanır; hazır değilken frameError', () => {
    const f = fakeTasks();
    const out = [];
    const core = createWorkerCore({
      loadTasks: async () => f.tasks, post: (m, tr) => out.push({ m, tr }), now: () => 0,
      makeCanvas: (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {}, filter: '' }) }),
    });
    const bm = { width: 64, height: 36, close: vi.fn() };
    core.handle({ type: 'frame', n: 1, ts: 1, plan: { seg: true, pose: true, hand: true }, bitmap: bm, sentAt: 1 });
    expect(out[0].m.type).toBe('frameError');
    expect(bm.close).toHaveBeenCalled();
    return core
      .handle({ type: 'init', seg: { maskIndex: 0, background: false, brightness: 1, contrast: 1, crop: config.inputs.vision.segmentation.crop }, pose: {}, hand: {} })
      .then(() => {
        expect(out[1].m).toMatchObject({ type: 'ready', hand: true });
        const bm2 = { width: 64, height: 36, close: vi.fn() };
        core.handle({ type: 'frame', n: 2, ts: 5, plan: { seg: true, pose: true, hand: false }, bitmap: bm2, sentAt: 4 });
        const r = out[2];
        expect(r.m.type).toBe('result');
        expect(r.m.seg).toMatchObject({ empty: false, isBackground: false });
        expect(r.m.hand).toBeNull();
        expect(r.m.pose.found).toBe(true);
        expect(r.tr).toEqual([r.m.mask.buffer]);
        expect(bm2.close).toHaveBeenCalled();
      });
  });
});

describe('F8a düzeltme 1: kamera düşünce maske, hat kilitlenmesi, bekçi', () => {
  it('U-VIS-F1 kamera durduktan sonra GEÇ gelen sonuç maskeye yazılmaz ve hat serbest kalır', async () => {
    const r = rig({ manual: true });
    await r.tick();
    await r.tick();
    r.worker.release();
    await r.tick();
    const before = r.sinkCalls.length;
    r.camera.status = 'off';
    r.vision.update({}); // kamera yok
    r.worker.release(); // işteki kare sonucu şimdi gelir
    r.vision.update({});
    expect(r.sinkCalls.length).toBe(before);
    expect(r.vision.frame()).toBeNull();
    r.camera.status = 'running';
    await r.tick();
    expect(r.vision.stats().sent).toBeGreaterThan(0); // hat kilitli değil
  });

  it('U-VIS-F2 releaseMask: kamera yokken Mask holdMs sonra boşalır (bbox.empty, sıfır), sonra çağrı bırakılır (sürüm artmaz)', () => {
    const clock = fakeClock(1000);
    const mask = createMask(config.mask, { now: clock.now });
    mask.fillTestMask(config.mask.testSize.width, config.mask.testSize.height);
    expect(mask.bbox.empty).toBe(false);
    expect(releaseMask(mask)).toBe(true); // tutma başlar
    expect(mask.bbox.empty).toBe(false); // holdMs içinde son maske korunur (titreme tamponu)
    clock.advance(config.mask.holdMs + 1);
    expect(releaseMask(mask)).toBe(true);
    expect(mask.bbox.empty).toBe(true);
    expect(mask.cpu.every((x) => x === 0)).toBe(true);
    const v = mask.version;
    expect(releaseMask(mask)).toBe(false);
    expect(mask.version).toBe(v);
    expect(releaseMask(null)).toBe(false);
  });

  it('U-VIS-F3 postMessage fırlatırsa busy/inflight kilitlenmez: error + tek uyarı, bitmap kapanır, sonraki kare gönderilir', async () => {
    const r = rig();
    await r.tick();
    await r.tick();
    const orig = r.worker.postMessage;
    let boom = true;
    r.worker.postMessage = (m) => {
      if (m.type === 'frame' && boom) throw new Error('postMessage patladı');
      return orig(m);
    };
    await r.tick();
    expect(r.vision.status).toBe('error');
    expect(r.bitmaps.at(-1).closed).toBe(true);
    expect(r.notify.mock.calls.filter((c) => c[0] === 'warn')).toHaveLength(1);
    boom = false;
    const sent = r.vision.stats().sent;
    await r.tick();
    await r.tick();
    expect(r.vision.stats().sent).toBeGreaterThan(sent); // hat serbest
    expect(r.vision.status).toBe('running'); // sonuç gelince toparlanır
  });

  it('U-VIS-F3b createBitmap eşzamanlı fırlatırsa da kilitlenmez', async () => {
    const clock = fakeClock(1000);
    const video = { readyState: 4, videoWidth: 640, videoHeight: 360, currentTime: 0 };
    const worker = loopback({ tasks: fakeTasks().tasks });
    const notify = vi.fn();
    const vision = createVision({
      camera: { status: 'running', video }, config: cfg, notify, now: clock.now, workerFactory: () => worker,
      createBitmap: () => { throw new Error('bitmap yok'); }, baseUrl: 'http://localhost/',
    });
    for (let i = 0; i < 4; i++) {
      clock.advance(33);
      video.currentTime += 0.033;
      vision.update({});
      await flush();
    }
    expect(vision.status).toBe('error');
    expect(vision.stats().sent).toBeGreaterThan(1); // her karede yeniden denenir (kilit yok)
    expect(notify.mock.calls.filter((c) => c[0] === 'warn')).toHaveLength(1);
  });

  it('U-VIS-F4 bekçi: sonuç watchdogMs içinde gelmezse hat serbest, sayaç artar, tek uyarı; geç sonuç yeni kareyi bozmaz', async () => {
    const r = rig({ manual: true });
    await r.tick();
    await r.tick(); // ilk kare gönderildi, sonuç tutuluyor
    const sent0 = r.vision.stats().sent;
    expect(r.vision.stats().watchdogResets).toBe(0);
    await r.tick(config.inputs.vision.watchdogMs + 10);
    expect(r.vision.stats().watchdogResets).toBe(1);
    await r.tick();
    expect(r.vision.stats().sent).toBeGreaterThan(sent0); // yeni kare gitti
    expect(r.notify.mock.calls.filter((c) => /yanıt vermedi/.test(c[1]))).toHaveLength(1);
    const processed = r.vision.stats().processed;
    r.worker.release(); // eski karenin sonucu şimdi gelir
    r.vision.update({});
    expect(r.vision.stats().processed).toBeLessThanOrEqual(processed + 1);
    await r.tick(config.inputs.vision.watchdogMs + 10);
    expect(r.vision.stats().watchdogResets).toBeGreaterThanOrEqual(1);
    expect(r.notify.mock.calls.filter((c) => /yanıt vermedi/.test(c[1]))).toHaveLength(1); // tek uyarı
  });
});
