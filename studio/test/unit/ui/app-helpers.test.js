// app-helpers.test.js: F6 T2 çerçevenin DOM'suz yardımcıları (UI saati, p95, ışık eşlemesi, projektör kartı, meta).
import { describe, it, expect, vi } from 'vitest';
import { createUiClock, percentile, audioLight } from '../../../src/ui/app.js';
import { projectorView } from '../../../src/ui/panels/projector.js';
import { frameRate, viewportMeta } from '../../../src/ui/panels/viewport.js';

function fakeRaf() {
  let next = null;
  let id = 0;
  return {
    request: vi.fn((cb) => {
      next = cb;
      return ++id;
    }),
    cancel: vi.fn(() => {
      next = null;
    }),
    frame(t) {
      const cb = next;
      next = null;
      cb?.(t);
    },
    get pending() {
      return next !== null;
    },
  };
}

describe('createUiClock', () => {
  it('aboneler en çok hz kez/s çağrılır (60 Hz ekranda 30 Hz)', () => {
    const raf = fakeRaf();
    const clock = createUiClock({ hz: 30, statsWindow: 10, now: () => 0, request: raf.request, cancel: raf.cancel });
    const fn = vi.fn();
    clock.tick(fn);
    for (let i = 0; i < 60; i++) raf.frame(i * (1000 / 60));
    expect(fn).toHaveBeenCalledTimes(30);
    expect(clock.stats().ticks).toBe(30);
  });

  it('abone yokken döngü durur, yenisi gelince başlar; dispose iptal eder', () => {
    const raf = fakeRaf();
    const clock = createUiClock({ hz: 30, statsWindow: 10, now: () => 0, request: raf.request, cancel: raf.cancel });
    expect(raf.pending).toBe(false);
    const off = clock.tick(() => {});
    expect(raf.pending).toBe(true);
    off();
    raf.frame(0);
    expect(raf.pending).toBe(false);
    clock.tick(() => {});
    expect(raf.pending).toBe(true);
    clock.dispose();
    expect(raf.cancel).toHaveBeenCalled();
    expect(clock.stats().subscribers).toBe(0);
  });

  it('tur süresi p95 olarak ölçülür (son statsWindow tur); hata veren abone diğerlerini durdurmaz', () => {
    const raf = fakeRaf();
    let t = 0;
    const clock = createUiClock({ hz: 1000, statsWindow: 20, now: () => t, request: raf.request, cancel: raf.cancel });
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const good = vi.fn();
    clock.tick(() => {
      throw new Error('x');
    });
    clock.tick(() => {
      t += 2; // her tur 2 ms
      good();
    });
    for (let i = 0; i < 40; i++) raf.frame(i * 10);
    expect(good).toHaveBeenCalledTimes(40);
    expect(clock.stats().p95Ms).toBe(2);
    err.mockRestore();
  });
});

describe('percentile', () => {
  it('yakın sıra; boş → 0', () => {
    expect(percentile([], 0.95)).toBe(0);
    expect(percentile([5], 0.95)).toBe(5);
    const xs = Array.from({ length: 100 }, (_, i) => 100 - i); // 1..100 ters
    expect(percentile(xs, 0.95)).toBe(95);
    expect(percentile(xs, 1)).toBe(100);
  });
});

describe('audioLight', () => {
  it('ses durumu → StatusLight', () => {
    expect(audioLight('running')).toBe('ok');
    expect(audioLight('starting')).toBe('warn');
    expect(audioLight('denied')).toBe('danger');
    expect(audioLight('error')).toBe('danger');
    expect(audioLight('off')).toBe('off');
    expect(audioLight(undefined)).toBe('off');
  });
});

describe('projectorView', () => {
  const V = { w: 1920, h: 1080 };
  it('renderer hazır değil → düğme kullanılamaz', () => {
    expect(projectorView(null, V)).toMatchObject({ available: false, action: 'open', windowMode: 'kapalı' });
  });
  it('kapalı: sanal çözünürlük, Aç', () => {
    expect(projectorView({ connected: false, message: '' }, V)).toEqual({
      light: 'off', status: 'kapalı', resolution: '1920×1080', windowMode: 'kapalı', action: 'open', available: true,
    });
  });
  it('açılamadı (ileti) → uyarı ışığı', () => {
    expect(projectorView({ connected: false, message: 'engellendi' }, V)).toMatchObject({ light: 'warn', status: 'açılamadı' });
  });
  it('bağlı: boyut ve pencere kipi size()\'dan; size() yoksa —', () => {
    expect(projectorView({ connected: true, size: () => ({ w: 1280, h: 720, fullscreen: false }) }, V)).toMatchObject({
      light: 'ok', resolution: '1280×720', windowMode: 'pencere', action: 'close',
    });
    expect(projectorView({ connected: true, size: () => ({ w: 1920, h: 1080, fullscreen: true }) }, V).windowMode).toBe('tam ekran');
    expect(projectorView({ connected: true }, V)).toMatchObject({ resolution: '—', windowMode: 'pencere' });
  });
});

describe('viewport meta', () => {
  it('fps ve kare süresi', () => {
    expect(frameRate(30, 500)).toEqual({ fps: 60, frameMs: 1000 / 60 });
    expect(frameRate(0, 500)).toBeNull();
    expect(frameRate(10, 0)).toBeNull();
    expect(viewportMeta({ w: 1920, h: 1080 }, frameRate(30, 500))).toBe('1920×1080 · 60 fps · 16.7 ms');
    expect(viewportMeta({ w: 1920, h: 1080 }, null)).toBe('1920×1080 · — fps · — ms');
  });
});
