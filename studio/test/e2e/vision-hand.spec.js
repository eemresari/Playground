// El fikstürü (`fakeCamera` seçeneği worker kapsamlı: dosya başına, describe içinde olmaz). Beden akışları vision.spec.js'te.
import { test, expect } from './helpers/studio.js';
import { visionFlows } from './helpers/vision-flows.js';

const fx = visionFlows(test, expect);
test.use({ fakeCamera: 'hand' });

test('E94 el sinyali: present=1 ≤ 5 s, x,y ∈ [0,1], σ ≤ 0,02, bağlı değer tutarlı (K7)', fx.handSignal);
