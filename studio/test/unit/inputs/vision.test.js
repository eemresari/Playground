// vision.js + workerCore.js + segmenter/pose/hand (F8 U-VIS-1..6): zamanlayıcı, monoton zaman damgası, GPU→CPU yedeği, hata →
// 'error' + tek uyarı, worker meşgulken kare atlama, çıktıların donması, istatistik. Worker sahte factory ile; workerCore döngüsü
// (loopback) gerçek mesaj protokolünü uçtan uca sınar. MediaPipe yüklenmez.
import { describe, expect, it, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createScheduler, createVision } from '../../../src/core/inputs/vision.js';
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

});

describe('U-VIS createVision (worker sahte factory)', () => {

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

});
