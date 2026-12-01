// setup.js: isteğe bağlı projector.displayId (U-SET-4..5, K47).
import { describe, it, expect } from 'vitest';
import { defaultSetup, makeSetup, parseSetup, readSetup, exportSetupText, importSetupText } from '../../../src/core/calib/setup.js';
import { config } from '../../../src/config.js';

const withCam = (over) => makeSetup({ camera: { deviceId: 'cam-1' }, latencyMs: 40, ...over }, config);

describe('U-SET-4 projector.displayId doğrulaması', () => {
  it('varsayılan kurulumda alan yok; şemadan geçince de eklenmez', () => {
    expect('projector' in defaultSetup(config)).toBe(false);
    const r = parseSetup(defaultSetup(config), config);
    expect(r.ok).toBe(true);
    expect('projector' in r.value).toBe(false);
  });

  it.each([0, 1, 7])('geçerli tam sayı %s korunur', (id) => {
    const r = parseSetup({ ...withCam(), projector: { displayId: id } }, config);
    expect(r.ok).toBe(true);
    expect(r.value.projector).toEqual({ displayId: id });
  });

  it.each([[-1], [1.5], ['2'], [null], [NaN], [Infinity]])(
    'bozuk displayId %s → yok sayılır; kamera/segmentasyon/gecikme korunur, uyarı yok',
    (id) => {
      const raw = { ...withCam(), projector: { displayId: id } };
      const r = parseSetup(raw, config);
      expect(r.ok).toBe(true);
      expect('projector' in r.value).toBe(false);
      expect(r.value.camera.deviceId).toBe('cam-1');
      expect(r.value.latencyMs).toBe(40);
      expect(readSetup(raw, config).warning).toBeNull();
    },
  );

  it('bozuk projector bölümü (nesne değil) yok sayılır', () => {
    const r = parseSetup({ ...withCam(), projector: 'x' }, config);
    expect(r.ok).toBe(true);
    expect('projector' in r.value).toBe(false);
    expect(r.value.camera.deviceId).toBe('cam-1');
  });
});

describe('U-SET-5 makeSetup/readSetup/dışa aktarma gidiş-dönüş', () => {
  it('makeSetup projector\'u taşır; export → import aynı displayId', () => {
    const s = withCam({ projector: { displayId: 3 } });
    expect(s.projector).toEqual({ displayId: 3 });
    const back = importSetupText(exportSetupText(s, config), config);
    expect(back.ok).toBe(true);
    expect(back.value.projector).toEqual({ displayId: 3 });
    expect(back.value.camera.deviceId).toBe('cam-1');
  });

  it('projector yoksa dışa aktarma metninde "projector" anahtarı yok', () => {
    expect(exportSetupText(withCam(), config)).not.toContain('projector');
  });

  it('readSetup geçerli kaydı aynen okur', () => {
    const { setup, warning } = readSetup(withCam({ projector: { displayId: 2 } }), config);
    expect(warning).toBeNull();
    expect(setup.projector).toEqual({ displayId: 2 });
  });
});
