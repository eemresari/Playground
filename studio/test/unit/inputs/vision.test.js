// vision.js + workerCore.js + segmenter/pose/hand (F8 U-VIS-1..6): zamanlayıcı, monoton zaman damgası, GPU→CPU yedeği, hata →
// 'error' + tek uyarı, worker meşgulken kare atlama, çıktıların donması, istatistik. Worker sahte factory ile; workerCore döngüsü
// (loopback) gerçek mesaj protokolünü uçtan uca sınar. MediaPipe yüklenmez.
import { describe, expect, it, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { createRateMeter, createScheduler, createVision } from '../../../src/core/inputs/vision.js';
import { createWorkerCore } from '../../../src/core/inputs/workerCore.js';
import { fakeClock } from '../support/vision-helpers.js';

const cfg = { vision: config.inputs.vision, models: config.models, mask: config.mask };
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
    await r.tick(); // kare gönderilir; F21b: sonuç onmessage'da aynı tikte işlenir (eskiden bir sonraki update)
    const f = r.vision.frame();
    expect(f).toEqual({ id: 1, t: expect.any(Number), width: 640, height: 360 });
    expect(Object.isFrozen(f)).toBe(true);
    expect(r.sinkCalls.length).toBeGreaterThanOrEqual(1);
    const [data, w, h, bg] = r.sinkCalls[0];
    expect(data).toBeInstanceOf(Float32Array);
    expect([w, h, bg]).toEqual([640, 360, false]); // F21c: sabit çıktı boyutu (config.mask.out.width), kişi olasılığı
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

describe('F21 L3 ölçüm kancaları', () => {
  /** rVFC'li kamera: her karede geri çağrı elle tetiklenir (captureTime = şimdi - lag). */
  function rvfcRig(lag) {
    const r = rig();
    let cb = null;
    r.video.requestVideoFrameCallback = (f) => { cb = f; };
    const rtick = async (advance = 33) => {
      r.clock.advance(advance);
      r.video.currentTime += advance / 1000;
      cb?.(0, lag === null ? {} : { captureTime: r.clock.now() - lag });
      r.vision.update({ now: r.clock.now() / 1000 });
      await flush();
    };
    return { ...r, rtick };
  }

  it('F21-L3 rVFC geri çağrı zamanı ve captureTime → camLagMs; stamp sink\'e 5. argüman', async () => {
    const r = rvfcRig(12);
    await r.rtick(); await r.rtick(); await r.rtick(); await r.rtick();
    const st = r.vision.stats();
    expect(st.camLagMs.n).toBeGreaterThanOrEqual(1);
    expect(st.camLagMs.p50).toBeCloseTo(12, 6);
    const stamp = r.sinkCalls[0][4];
    expect(Number.isFinite(stamp)).toBe(true);
    expect(stamp).toBeLessThanOrEqual(r.clock.now());
  });

  it('F21-L3 rVFC yok yedeği: camLag ölçülmez ama stamp (yoklamanın yeni kare gördüğü an) yine sink\'e gider', async () => {
    const r = rig();
    for (let i = 0; i < 4; i++) await r.tick();
    expect(r.sinkCalls.length).toBeGreaterThanOrEqual(1);
    expect(Number.isFinite(r.sinkCalls[0][4])).toBe(true);
    expect(r.vision.stats().camLagMs).toEqual({ n: 0, p50: null, p95: null });
  });

  it('F21-L3 capT meta → glassToApplyMs ve maskApplyMs (sink 5 ms sürer, sahte saat)', async () => {
    const r = rig();
    r.vision.maskSink = () => r.clock.advance(5);
    for (let i = 0; i < 4; i++) await r.tick();
    const st = r.vision.stats();
    expect(st.maskApplyMs.n).toBeGreaterThanOrEqual(1);
    expect(st.maskApplyMs.p50).toBeCloseTo(5, 6);
    expect(st.glassToApplyMs.n).toBe(st.maskApplyMs.n);
    expect(st.glassToApplyMs.p50).toBeGreaterThanOrEqual(5);
  });

  it('F21-L3 camHz/visionHz sahte saatle ~30 Hz; kamera durunca pencere boşalır → 0', async () => {
    const r = rig();
    for (let i = 0; i < 20; i++) await r.tick(33);
    const st = r.vision.stats();
    expect(st.camHz).toBeCloseTo(1000 / 33, 0);
    expect(st.visionHz).toBeGreaterThan(5);
    r.clock.advance(config.inputs.vision.rateWindowMs + 100);
    const idle = r.vision.stats();
    expect(idle.camHz).toBe(0);
    expect(idle.visionHz).toBe(0);
  });

  it('F21-L3 markUploaded: aynı stamp iki kez sayılmaz, null/NaN yok sayılır, yeni stamp glassToMaskMs\'e now-stamp', () => {
    const r = rig();
    r.vision.markUploaded(null);
    r.vision.markUploaded(NaN);
    expect(r.vision.stats().glassToMaskMs.n).toBe(0);
    r.vision.markUploaded(970);
    r.vision.markUploaded(970);
    const st = r.vision.stats().glassToMaskMs;
    expect(st.n).toBe(1);
    expect(st.p50).toBeCloseTo(r.clock.now() - 970, 6);
    r.vision.markUploaded(980);
    expect(r.vision.stats().glassToMaskMs.n).toBe(2);
  });
});

describe('F21 L3 createRateMeter', () => {
  it('F21-L3 createRateMeter pencere dışını atar; <2 olay 0 Hz', () => {
    const m = createRateMeter(1000);
    expect(m.hz(0)).toBe(0);
    m.tick(0);
    expect(m.hz(0)).toBe(0);
    for (let t = 100; t <= 1000; t += 100) m.tick(t);
    expect(m.hz(1000)).toBeCloseTo(10, 6);
    m.tick(2000); // 0..1000 olayları pencere (1000..2000) dışında kalır, yalnız 1000 ve 2000 → 1 aralık
    expect(m.hz(2000)).toBeCloseTo(1, 6);
    expect(m.hz(5000)).toBe(0);
  });
});

describe('F21 L5/L6 maskResult → result ayrımı (ADR-0047 §2)', () => {
  /** workerCore'u doğrudan sür: init mesajı gerçek vision'dan alınır. */
  async function coreRig(tasks) {
    const r = rig();
    await r.tick();
    const init = r.worker.posted.find((m) => m.type === 'init');
    const out = [];
    const core = createWorkerCore({
      loadTasks: async () => tasks,
      post: (m) => out.push(m),
      now: () => 0,
      makeCanvas: (w, h) => ({ width: w, height: h, getContext: () => ({ drawImage() {}, filter: '' }) }),
    });
    await core.handle(init);
    out.length = 0;
    const frame = (n, plan) => core.handle({ type: 'frame', n, ts: n * 33, plan, bitmap: { width: 640, height: 360, close() {} }, sentAt: 1 });
    return { out, frame };
  }

  function rvfcRig2() {
    const r = rig({ manual: true });
    let cb = null;
    r.video.requestVideoFrameCallback = (f) => { cb = f; };
    const fire = (advance = 33) => {
      r.clock.advance(advance);
      r.video.currentTime += advance / 1000;
      cb?.(0, { captureTime: r.clock.now() - 5 });
    };
    return { ...r, fire };
  }

  it('F21-L5 workerCore: post sırası maskResult → result; result\'ta maske yok, seg özeti + ms var', async () => {
    const { out, frame } = await coreRig(fakeTasks().tasks);
    frame(1, { seg: true, pose: true, hand: false });
    expect(out.map((m) => m.type)).toEqual(['maskResult', 'result']);
    expect(out[0].mask).toBeInstanceOf(Float32Array);
    expect(out[0].n).toBe(1);
    expect(out[0].ms).toEqual({ seg: expect.any(Number), copy: expect.any(Number) });
    expect(out[1].mask).toBeUndefined();
    expect(out[1].seg).toEqual(expect.objectContaining({ width: 640, height: 360 }));
    expect(out[1].pose.found).toBe(true);
  });

  it('F21-L5 workerCore: plan seg\'siz ise maskResult yok, yalnız result', async () => {
    const { out, frame } = await coreRig(fakeTasks().tasks);
    frame(1, { seg: false, pose: true, hand: false });
    expect(out.map((m) => m.type)).toEqual(['result']);
    expect(out[0].seg).toBeNull();
  });

  it('F21-L5 workerCore: poz fırlatırsa maskResult gitmiş olur, ardından frameError (result yok)', async () => {
    const t = fakeTasks({ pose: { detectForVideo() { throw new Error('poz patladı'); } } }).tasks;
    const { out, frame } = await coreRig(t);
    frame(1, { seg: true, pose: true, hand: false });
    expect(out.map((m) => m.type)).toEqual(['maskResult', 'frameError']);
    expect(out[1].n).toBe(1);
  });

  it('F21-L6 maskResult sink\'i result\'tan önce çağırır; busy yalnız result\'ta düşer; processed/frame().id yalnız result\'ta artar; seg/copy çift sayılmaz', async () => {
    const r = rvfcRig2();
    await r.tick(); await r.tick(); // kurulum, sonra update (attach)
    r.fire(); await flush(); // gönderim: maskResult teslim, result tutuluyor
    expect(r.worker.inbox.filter((m) => m.type === 'maskResult')).toHaveLength(1);
    expect(r.sinkCalls).toHaveLength(1);
    expect(r.vision.frame()).toBeNull();
    expect(r.vision.stats().processed).toBe(0);
    r.fire(); await flush(); // maskResult sonrası yeni kare: hat hâlâ dolu
    expect(r.vision.stats().dropped).toBe(1);
    expect(r.vision.stats().sent).toBe(1);
    r.worker.release();
    expect(r.vision.stats().processed).toBe(1);
    expect(r.vision.frame().id).toBe(1);
    const st = r.vision.stats();
    expect(st.segMs.n).toBe(1);
    expect(st.copyMs.n).toBe(1);
    expect(r.sinkCalls).toHaveLength(1);
  });

  it('F21-L6 rVFC tetiklemeli gönderim update() çağrılmadan çalışır (wasRunning sonrası); wasRunning öncesi gönderilmez', async () => {
    const r = rvfcRig2();
    r.fire(); await flush();
    expect(r.vision.stats().sent).toBe(0);
    await r.tick(); await r.tick(); // worker kuruldu, rVFC bağlandı
    r.worker.release();
    const before = r.vision.stats().sent;
    r.fire(); await flush(); // update() YOK
    expect(r.vision.stats().sent).toBe(before + 1);
  });

  it('F21-L6 kamera durunca gelen maskResult ve result yutulur (maske yazılmaz, frame null)', async () => {
    const r = rvfcRig2();
    await r.tick(); await r.tick();
    r.fire(); await flush(); // maskResult sink'e gitti, result tutuluyor
    const before = r.sinkCalls.length;
    r.camera.status = 'off';
    r.vision.update({});
    // geç maskResult + result
    const base = r.worker.inbox.find((m) => m.type === 'maskResult');
    r.worker.onmessage({ data: { ...base } });
    r.worker.release();
    expect(r.sinkCalls.length).toBe(before);
    expect(r.vision.stats().processed).toBe(0);
    expect(r.vision.frame()).toBeNull();
  });

  it('F21-L6 inflight.n uyuşmazlığı: eski kareden gelen maskResult/result yutulur; inflight null iken geç mesaj uygulanır', async () => {
    const r = rvfcRig2();
    await r.tick(); await r.tick();
    r.fire(); await flush();
    const mr = r.worker.inbox.find((m) => m.type === 'maskResult');
    const before = r.sinkCalls.length;
    r.worker.onmessage({ data: { ...mr, n: mr.n + 99 } });
    r.worker.onmessage({ data: { type: 'result', n: mr.n + 99, ts: 1, sentAt: 1, seg: mr.seg, pose: null, hand: null, ms: {} } });
    expect(r.sinkCalls.length).toBe(before);
    expect(r.vision.stats().processed).toBe(0);
    // bekçi inflight'ı sıfırlar → geç mesaj uygulanır
    r.clock.advance(config.inputs.vision.watchdogMs + 50);
    r.vision.update({ now: r.clock.now() / 1000 });
    expect(r.vision.stats().watchdogResets).toBe(1);
    r.worker.release();
    expect(r.vision.stats().processed).toBe(1);
  });

  it('F21-L6 rVFC yok yedeği: update() yoklaması gönderir, maskResult sink\'e result\'tan önce gelir', async () => {
    const r = rig();
    for (let i = 0; i < 3; i++) await r.tick();
    const types = r.worker.inbox.map((m) => m.type).filter((t) => t === 'maskResult' || t === 'result');
    expect(types.slice(0, 2)).toEqual(['maskResult', 'result']);
    expect(r.vision.stats().sent).toBeGreaterThanOrEqual(1);
    expect(r.vision.stats().segMs.n).toBe(r.vision.stats().processed);
  });
});

describe('F21 L12 workerCore maskConfig + kopya aktarımı + vision.setMaskParams (ADR-0047 §3-4)', () => {
  const initMsg = (over = {}) => ({
    type: 'init',
    seg: { maskIndex: 0, background: false, brightness: 1, contrast: 1, crop: { ...config.inputs.vision.segmentation.crop, enabled: false } },
    mask: { outWidth: 640, alphaMin: 0.4, d0: config.mask.adaptive.d0, d1: config.mask.adaptive.d1, invert: false, bboxThreshold: 0.5, ...over },
  });
  const make = () => {
    const out = [];
    const core = createWorkerCore({ loadTasks: async () => fakeTasks().tasks, post: (m) => out.push(m), now: () => 0, makeCanvas: () => null });
    const frame = (n) => core.handle({ type: 'frame', n, ts: n * 33, plan: { seg: true, pose: true, hand: false }, bitmap: { width: 640, height: 360, close() {} }, sentAt: 1 });
    const masks = () => out.filter((m) => m.type === 'maskResult');
    return { core, out, frame, masks };
  };

  it('F21-L12 maskConfig init ÖNCESİ gelirse saklanır ve init sonrası uygulanır (invert: model 0,2 → kişi 0,8)', async () => {
    const { core, frame, masks } = make();
    core.handle({ type: 'maskConfig', invert: true });
    await core.handle(initMsg());
    frame(1);
    expect(masks()[0].mask[0]).toBeCloseTo(0.8, 5);
  });

  it('F21-L12 maskConfig init SONRASI canlı uygulanır; alphaMin güncellemesi invert\'ü bozmaz', async () => {
    const { core, frame, masks } = make();
    await core.handle(initMsg());
    frame(1);
    expect(masks()[0].mask[0]).toBeCloseTo(0.2, 5);
    core.handle({ type: 'maskConfig', invert: true });
    frame(2);
    expect(masks()[1].mask[0]).toBeCloseTo(0.8, 5); // fark 0,6 > d1 → alfa = 1
    core.handle({ type: 'maskConfig', alphaMin: 1 });
    frame(3);
    expect(masks()[2].mask[0]).toBeCloseTo(0.8, 5);
  });

  it('F21-L12 maskResult dizileri worker durum dizisi DEĞİL (kopya): aktarım sonrası bozulsa da sonraki kare doğru', async () => {
    const { core, frame, masks } = make();
    await core.handle(initMsg());
    frame(1);
    const m1 = masks()[0];
    m1.mask.fill(99); // aktarım / alıcı yazması benzetimi
    m1.bytes.fill(7);
    frame(2);
    const m2 = masks()[1];
    expect(m2.mask).not.toBe(m1.mask);
    expect(m2.bytes).not.toBe(m1.bytes);
    expect(m2.mask[0]).toBeCloseTo(0.2, 5);
    expect(m2.bytes[0]).toBe(Math.round(0.2 * 255));
    expect(m2.smoothed).toBe(true);
    expect([m2.width, m2.height]).toEqual([640, 360]);
  });

  it('F21-L12 vision.setMaskParams worker\'a maskConfig mesajı yollar (worker yokken sessiz, sonra init değerleri)', async () => {
    const r = rig();
    expect(() => r.vision.setMaskParams({ alphaMin: 0.7 })).not.toThrow(); // worker henüz yok
    await r.tick();
    expect(r.worker.posted.find((m) => m.type === 'init').mask.alphaMin).toBeCloseTo(0.7, 6);
    r.vision.setMaskParams({ invert: true });
    const cfgMsgs = r.worker.posted.filter((m) => m.type === 'maskConfig');
    expect(cfgMsgs.at(-1)).toEqual({ type: 'maskConfig', alphaMin: expect.closeTo(0.7, 6), invert: true });
  });
});
