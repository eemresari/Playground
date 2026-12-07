// setup.js: isteğe bağlı projector.displayId (U-SET-4..5, K47).
import { describe, it, expect } from 'vitest';
import { makeSetup, parseSetup, readSetup, exportSetupText, importSetupText } from '../../../src/core/calib/setup.js';
import { config } from '../../../src/config.js';

const withCam = (over) => makeSetup({ camera: { deviceId: 'cam-1' }, latencyMs: 40, ...over }, config);

describe('projector.displayId', () => {
  it('U-SET-4 geçerli tam sayı korunur, bozuk değer yok sayılır (uyarısız); export → import gidiş-dönüş', () => {
    for (const id of [0, 7]) {
      const r = parseSetup({ ...withCam(), projector: { displayId: id } }, config);
      expect(r.value.projector).toEqual({ displayId: id });
    }
    for (const id of [-1, 1.5, '2', null]) {
      const raw = { ...withCam(), projector: { displayId: id } };
      const r = parseSetup(raw, config);
      expect(r.ok).toBe(true);
      expect('projector' in r.value).toBe(false);
      expect(r.value.camera.deviceId).toBe('cam-1');
      expect(readSetup(raw, config).warning).toBeNull();
    }
    const back = importSetupText(exportSetupText(withCam({ projector: { displayId: 3 } }), config), config);
    expect(back.value.projector).toEqual({ displayId: 3 });
  });
});
