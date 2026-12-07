// Vision e2e (ADR-0031 diyeti): gerçek MediaPipe hattı (worker, ADR-0024), beden fikstürü: E92 yüz koruma gerçek hat, E97 fail-safe.
// El sinyali vision-hand.spec.js'te. Akışlar helpers/vision-flows.js. Düşenler: poz, kalibrasyon, bütçe, izin reddi, proje turu.
import { test, expect } from './helpers/studio.js';
import { visionFlows } from './helpers/vision-flows.js';

const fx = visionFlows(test, expect);
test.use({ fakeCamera: 'body' });

test('E92 yüz koruma gerçek hat: elips ≤ 5 s, yüz bölgesinde ışık oranı (K3)', fx.faceRealPath);
test('E97 fail-safe: kamera durunca ışık 0; yüz yok → yedek elips (K5)', fx.failSafe);
