// F8 vision e2e (T12), el fikstürü (hand.mjpeg; victory): E87 kamera hattı, E94 el sinyali (K7). Akışlar helpers/vision-flows.js.
import { test, expect } from './helpers/studio.js';
import { visionFlows } from './helpers/vision-flows.js';

const fx = visionFlows(test, expect);
test.use({ fakeCamera: 'hand' });

test('E87 kamera hattı: status running, işlenen kare sayacı artar (K16)', fx.cameraPipeline);
test('E94 el sinyali: present=1 ≤ 5 s, x,y ∈ [0,1], σ ≤ 0,02, bağlı değer tutarlı (K7)', fx.handSignal);
