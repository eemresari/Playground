// F8 vision e2e (T12), beden fikstürü (body.mjpeg; male_full_height_hands): gerçek MediaPipe hattı (worker, ADR-0024).
// E92 yüz koruma gerçek hat · E95 poz · E96 kalibrasyon · E97 fail-safe · E98 kamera izni (reddet) · E99 bütçe + ağ 0 · E102 proje turu.
// El fikstürü (E87, E94) `vision-hand.spec.js`'te (worker kapsamlı `fakeCamera` seçeneği dosya başına). Akışlar helpers/vision-flows.js.
import { test, expect } from './helpers/studio.js';
import { visionFlows } from './helpers/vision-flows.js';

const fx = visionFlows(test, expect);
test.use({ fakeCamera: 'body' });

test('E95 poz sinyali: present=1 ≤ 5 s, x,y ∈ [0,1], spread > 0,3 (K8)', fx.poseSignal);
test('E92 yüz koruma gerçek hat: elips ≤ 5 s, yüz bölgesinde ışık oranı (K3)', fx.faceRealPath);
test('E97 fail-safe: kamera durunca ışık 0; yüz yok → yedek elips (K5)', fx.failSafe);
test('E96 kalibrasyon: yükle, gövde yeni piksele oturur, kalıcı, proje dışı (K11)', fx.calibration);
test('E99 bütçe: FPS oranı, ms, ağ 0 (K17, K18)', fx.budget);
test('E98 kamera izni reddi: denied, ışık 0, konsol temiz (K16)', fx.permissionDenied);
test('E102 beden efekti + hand: otomatik kayıt turu eşit, kamera kendiliğinden başlamaz (K19)', fx.projectRoundTrip);
