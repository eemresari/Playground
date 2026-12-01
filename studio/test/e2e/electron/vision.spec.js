// F8 vision e2e, Electron (T12; K7, K16, K17, K19): sahte kamera dosyası + izin istemi bayrağı OLMADAN (kabuğun izin işleyicisi).
// Akışlar Chromium ile ortak (helpers/vision-flows.js). Yalnız Electron projesinde koşar.
import { test, expect } from '../helpers/studio.js';
import { fakeCameraElectronArgs } from '../helpers/vision.js';
import { visionFlows } from '../helpers/vision-flows.js';

const fx = visionFlows(test, expect, { electron: true });
void fakeCameraElectronArgs;

test.describe('F8 vision Electron', () => {
  test('E87 kamera hattı: fake-ui bayrağı olmadan sahte kamera açılır (K16)', fx.cameraPipeline);
  test('E94 el sinyali Electron: present=1 ≤ 5 s, σ ≤ 0,02 (K7)', fx.handSignal);
  test('E99 bütçe Electron: FPS oranı, ağ 0 (K17, K18)', fx.budget);
  test('E102 proje kaydet → aç: derin eşit, kamera kendiliğinden başlamaz (K19)', fx.projectFile);
});
