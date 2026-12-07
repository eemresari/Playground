// camera.test.js: kamera sağlayıcısı durum makinesi (F8 T3). getUserMedia, <video>, ayar deposu sahtedir (enjekte).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createCameraInput } from '../../../src/core/inputs/camera.js';
import { config } from '../../../src/config.js';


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

  it('çalışırken iz ended → error + tek uyarı, akış bırakılır', async () => {
    const { cam, streams, notes } = setup();
    await cam.start();
    streams[0].track.fire('ended');
    expect(cam.status).toBe('error');
    expect(streams[0].track.stopped).toBe(1);
    expect(notes.filter(([l]) => l === 'warn').length).toBe(1);
    expect(cam.ready).toBe(false);
  });

});
