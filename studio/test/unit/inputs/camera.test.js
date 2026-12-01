// camera.test.js: kamera sağlayıcısı durum makinesi (F8 T3). getUserMedia, <video>, ayar deposu sahtedir (enjekte).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { cameraConstraints, cameraView, createCameraInput } from '../../../src/core/inputs/camera.js';
import { config } from '../../../src/config.js';

const KEY = config.inputs.camera.settingsKey;

function eventful(obj) {
  const ls = new Map();
  obj.addEventListener = (t, fn) => ls.set(t, [...(ls.get(t) ?? []), fn]);
  obj.removeEventListener = (t, fn) => ls.set(t, (ls.get(t) ?? []).filter((f) => f !== fn));
  obj.fire = (t) => { for (const fn of ls.get(t) ?? []) fn({ type: t }); };
  return obj;
}

function makeStream(id = 'cam-a') {
  const track = eventful({ stopped: 0, stop() { this.stopped++; }, getSettings: () => ({ deviceId: id }) });
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
}

/** Sahte <video>: srcObject atanınca metadata (boyut) hemen gelir; `hold` ise elle. */
function makeVideo({ hold = false } = {}) {
  const v = eventful({ videoWidth: 0, videoHeight: 0, paused: false, muted: false, playsInline: false, autoplay: false });
  let src = null;
  Object.defineProperty(v, 'srcObject', {
    get: () => src,
    set(s) {
      src = s;
      if (s && !hold) { v.videoWidth = 1280; v.videoHeight = 720; }
      if (!s) { v.videoWidth = 0; v.videoHeight = 0; }
    },
  });
  v.play = async () => {};
  v.pause = () => { v.paused = true; };
  v.arrive = () => { v.videoWidth = 1280; v.videoHeight = 720; v.fire('loadedmetadata'); };
  return v;
}

function makeSettings(initial = {}) {
  const store = new Map(Object.entries(initial));
  return { store, get: (k) => store.get(k) ?? null, set: (k, v) => (store.set(k, JSON.parse(JSON.stringify(v))), true) };
}

function setup({ gum, settings = makeSettings(), video = makeVideo(), devices = [] } = {}) {
  const notes = [];
  const streams = [];
  const calls = [];
  const mediaDevices = {
    getUserMedia: gum ?? (async (c) => { calls.push(c); const s = makeStream(c.video.deviceId?.exact ?? 'default'); streams.push(s); return s; }),
    enumerateDevices: async () => devices,
  };
  const cam = createCameraInput({ config, mediaDevices, notify: (l, m) => notes.push([l, m]), settings, createVideo: () => video });
  return { cam, notes, streams, calls, settings, video };
}

afterEach(() => vi.useRealTimers());

describe('cameraConstraints', () => {
  it('ideal boyut/kare hızı config\'ten; deviceId yalnız verilince exact; ses yok', () => {
    const c = config.inputs.camera;
    expect(cameraConstraints(c)).toEqual({ video: { width: { ideal: c.width }, height: { ideal: c.height }, frameRate: { ideal: c.frameRate } }, audio: false });
    expect(cameraConstraints(c, 'x').video.deviceId).toEqual({ exact: 'x' });
  });
});

describe('createCameraInput', () => {
  it('başlangıçta off, kendiliğinden açılmaz; start → running, video bağlı, size/ready dolu', async () => {
    const { cam, calls, video } = setup();
    expect(cam.status).toBe('off');
    expect(calls.length).toBe(0);
    expect(cam.ready).toBe(false);
    const r = await cam.start();
    expect(r.ok).toBe(true);
    expect(cam.status).toBe('running');
    expect(cam.video).toBe(video);
    expect(video.muted).toBe(true);
    expect(cam.size).toEqual({ w: 1280, h: 720 });
    expect(cam.ready).toBe(true);
    expect(cam.deviceId).toBe('default');
  });

  it('metadata gelene dek starting; gelince running', async () => {
    const video = makeVideo({ hold: true });
    const { cam } = setup({ video });
    const p = cam.start();
    await new Promise((r) => setTimeout(r, 0));
    expect(cam.status).toBe('starting');
    expect(cam.ready).toBe(false);
    video.arrive();
    expect((await p).ok).toBe(true);
    expect(cam.ready).toBe(true);
  });

  it('stop: izler durur, video boşalır, status off; kayıtlı aygıt silinmez', async () => {
    const settings = makeSettings();
    const { cam, streams, video } = setup({ settings });
    await cam.start('cam-b');
    cam.stop();
    expect(cam.status).toBe('off');
    expect(streams[0].track.stopped).toBe(1);
    expect(video.srcObject).toBeNull();
    expect(cam.ready).toBe(false);
    expect(settings.get(KEY).camera.deviceId).toBe('cam-b');
  });

  it('izin reddi → denied + tek uyarı; diğer hata → error', async () => {
    const a = setup({ gum: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } });
    const r = await a.cam.start();
    expect(r).toMatchObject({ ok: false, status: 'denied' });
    expect(a.cam.status).toBe('denied');
    expect(a.notes.filter(([l]) => l === 'warn').length).toBe(1);
    const b = setup({ gum: async () => { throw Object.assign(new Error('meşgul'), { name: 'NotReadableError' }); } });
    expect((await b.cam.start()).status).toBe('error');
    expect(b.notes[0][1]).toMatch(/meşgul/);
  });

  it('getUserMedia yoksa error', async () => {
    const cam = createCameraInput({ config, mediaDevices: undefined, createVideo: makeVideo });
    expect((await cam.start()).status).toBe('error');
  });

  it('açık seçim (start(id)) başarılıysa kuruluma yazılır; kayıttaki kalibrasyon/segmentasyon korunur', async () => {
    const settings = makeSettings();
    const { cam } = setup({ settings });
    await cam.start('cam-b');
    const rec = settings.get(KEY);
    expect(rec).toMatchObject({ format: config.setup.format, version: config.setup.version, camera: { deviceId: 'cam-b' }, latencyMs: null });
    rec.latencyMs = 87;
    rec.segmentation.maskLo = 0.2;
    settings.set(KEY, rec);
    await cam.start('cam-c');
    const after = settings.get(KEY);
    expect(after.camera.deviceId).toBe('cam-c');
    expect(after.latencyMs).toBe(87);
    expect(after.segmentation.maskLo).toBe(0.2);
  });

  it('start() kayıtlı aygıtı exact ister; kayıt yoksa deviceId kısıtı yok ve kayıt yazılmaz', async () => {
    const withSaved = setup({ settings: makeSettings({ [KEY]: { format: config.setup.format, version: config.setup.version, camera: { deviceId: 'cam-saved' } } }) });
    await withSaved.cam.start();
    expect(withSaved.calls[0].video.deviceId).toEqual({ exact: 'cam-saved' });
    const none = setup();
    await none.cam.start();
    expect(none.calls[0].video.deviceId).toBeUndefined();
    expect(none.settings.get(KEY)).toBeNull();
  });

  it('kayıtlı aygıt yok (OverconstrainedError) → varsayılana düşer, info bildirimi, kayıt korunur', async () => {
    const settings = makeSettings({ [KEY]: { format: config.setup.format, version: config.setup.version, camera: { deviceId: 'gone' } } });
    const seen = [];
    const gum = async (c) => {
      seen.push(c.video.deviceId?.exact ?? null);
      if (c.video.deviceId) throw Object.assign(new Error('yok'), { name: 'OverconstrainedError' });
      return makeStream('default');
    };
    const { cam, notes } = setup({ gum, settings });
    expect((await cam.start()).ok).toBe(true);
    expect(seen).toEqual(['gone', null]);
    expect(cam.status).toBe('running');
    expect(notes.some(([l, m]) => l === 'info' && /varsayılan/.test(m))).toBe(true);
    expect(settings.get(KEY).camera.deviceId).toBe('gone');
  });

  it('açık seçilen aygıt yoksa düşmez: error', async () => {
    const gum = async () => { throw Object.assign(new Error('yok'), { name: 'OverconstrainedError' }); };
    const { cam } = setup({ gum });
    expect((await cam.start('x')).status).toBe('error');
  });

  it('bozuk kayıt: varsayılan kullanılır + tek uyarı; açık seçim kaydı onarır', async () => {
    const settings = makeSettings({ [KEY]: { format: 'baska', version: 1 } });
    const { cam, notes } = setup({ settings });
    await cam.start();
    await cam.start();
    expect(notes.filter(([l]) => l === 'warn').length).toBe(1);
    await cam.start('cam-b');
    expect(settings.get(KEY).camera.deviceId).toBe('cam-b');
  });

  it('settings verilmezse çalışır (kalıcılık yok)', async () => {
    const { cam } = setup({ settings: null });
    expect((await cam.start('cam-b')).ok).toBe(true);
  });

  it('yeni start() öncekini iptal eder: geç gelen eski akış bırakılır', async () => {
    const pending = [];
    const gum = (c) => new Promise((res) => pending.push(() => res(makeStream(c.video.deviceId?.exact ?? 'd'))));
    const { cam } = setup({ gum });
    const p1 = cam.start('a');
    const p2 = cam.start('b');
    pending[1]();
    expect((await p2).ok).toBe(true);
    pending[0]();
    const r1 = await p1;
    expect(r1.canceled).toBe(true);
    expect(cam.status).toBe('running');
    expect(cam.deviceId).toBe('b');
  });

  it('F8a-4 zaman aşımı izin istemini KAPSAMAZ: getUserMedia startTimeoutMs\'den uzun beklese de başlatma sürer, sonra açılır', async () => {
    vi.useFakeTimers();
    const stream = makeStream('slow');
    let release;
    const gum = () => new Promise((res) => { release = () => res(stream); });
    const { cam } = setup({ gum });
    const p = cam.start();
    await vi.advanceTimersByTimeAsync(config.inputs.camera.startTimeoutMs * 3); // kullanıcı izin penceresinde düşünüyor
    expect(cam.status).toBe('starting');
    release();
    expect((await p).ok).toBe(true);
    expect(cam.status).toBe('running');
  });

  it('F8a-4 zaman aşımı getUserMedia çözüldükten sonra sayılır: ilk kare (metadata) startTimeoutMs içinde gelmezse error, akış bırakılır', async () => {
    vi.useFakeTimers();
    const video = makeVideo({ hold: true }); // metadata hiç gelmez
    const { cam, streams } = setup({ video });
    const p = cam.start();
    await vi.advanceTimersByTimeAsync(config.inputs.camera.startTimeoutMs - 1);
    expect(cam.status).toBe('starting');
    await vi.advanceTimersByTimeAsync(2);
    expect(await p).toMatchObject({ ok: false, status: 'error' });
    expect(streams[0].track.stopped).toBe(1);
    expect(cam.status).toBe('error');
  });

  it('çalışırken iz ended → error + tek uyarı, akış bırakılır', async () => {
    const { cam, streams, notes } = setup();
    await cam.start();
    streams[0].track.fire('ended');
    expect(cam.status).toBe('error');
    expect(streams[0].track.stopped).toBe(1);
    expect(notes.filter(([l]) => l === 'warn').length).toBe(1);
    expect(cam.ready).toBe(false);
  });

  it('listDevices yalnız videoinput; etiket boşsa "Kamera N"; hata → []', async () => {
    const { cam } = setup({ devices: [{ kind: 'audioinput', deviceId: 'm', label: 'Mik' }, { kind: 'videoinput', deviceId: 'a', label: '' }, { kind: 'videoinput', deviceId: 'b', label: 'HD' }] });
    expect(await cam.listDevices()).toEqual([{ deviceId: 'a', label: 'Kamera 1' }, { deviceId: 'b', label: 'HD' }]);
    const bad = createCameraInput({ config, mediaDevices: { enumerateDevices: async () => { throw new Error('x'); } }, createVideo: makeVideo });
    expect(await bad.listDevices()).toEqual([]);
  });

  it('subscribe durum değişimlerini bildirir; cameraView salt okunur (start/stop yok)', async () => {
    const { cam } = setup();
    const seen = [];
    const off = cam.subscribe((s) => seen.push(s.status));
    await cam.start();
    cam.stop();
    off();
    expect(seen).toEqual(['starting', 'running', 'off']);
    const view = cameraView(cam);
    expect(Object.keys(view).sort()).toEqual(['ready', 'size', 'status', 'video']);
    expect(Object.isFrozen(view)).toBe(true);
  });
});
