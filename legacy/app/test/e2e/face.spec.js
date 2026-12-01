// E7, E8 (K8, K9): yüz koruma. Sentetik yüz elipsi (testmask kancası) → platform kısması piksel olarak ölçülür.
import { test, expect } from './helpers/studio.js';
import { sceneWith } from './helpers/seed.js';
import { geometry, stats, rect } from './helpers/pixels.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

async function faceRatio(studio, sceneKey, name) {
  const s = await studio.open({ scene: sceneWith(e2e.scenes[sceneKey]) });
  // Ön koşul (T2 kancası): yüz geçerli ve kısma uniform'u yüklü
  const f = await s.page.evaluate(() => {
    const e = window.gommage.engine;
    return { valid: e.face.face.valid, dim: e.U.faceDim.value };
  });
  expect(f.valid, 'testmask yüz elipsi geçerli değil').toBe(true);
  expect(f.dim, 'faceDim uniform değeri').toBeCloseTo(config.face.dim, 6);
  const { img } = await s.shot(name);
  const g = geometry(img.w, img.h);
  const core = stats(img, g.faceEllipse(e2e.thresholds.faceCoreScale));
  const tp = e2e.thresholds.torsoPatch;
  const torso = stats(img, rect(0.5, config.mask.testShape.torsoY, tp, tp));
  // Oran LİNEER ışıkta: kısma (1 - face.dim = 0.15) fiziksel ışık oranıdır; sRGB kodlu değerlerde oran ~0.41 çıkar.
  const ratio = core.linLuma / torso.linLuma;
  console.log(`[${name}] yüz luma=${core.luma.toFixed(2)} rgb=${core.mean.map((v) => v.toFixed(1))} | gövde luma=${torso.luma.toFixed(2)} rgb=${torso.mean.map((v) => v.toFixed(1))} | lineer: yüz=${core.linLuma.toFixed(4)} gövde=${torso.linLuma.toFixed(4)} | oran=${ratio.toFixed(4)} (sRGB-luma oranı ${(core.luma / torso.luma).toFixed(4)})`);
  return { ratio, core, torso };
}

test('E7 yüz elipsinde ışık kısık (postfx kapalı) (K8)', async ({ studio }) => {
  const { ratio, torso } = await faceRatio(studio, 'face', 'E7-popup');
  expect(torso.luma, 'gövde yaması yeterince parlak değil: test boş geçmesin').toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  expect(ratio, 'yüz/gövde luma oranı').toBeLessThanOrEqual(e2e.thresholds.faceRatioMax);
});

test('E8 bloom açıkken de yüzde kısık (K9)', async ({ studio }) => {
  const { ratio, torso } = await faceRatio(studio, 'faceBloom', 'E8-popup');
  expect(torso.luma).toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  expect(ratio, 'bloom açık yüz/gövde luma oranı').toBeLessThanOrEqual(e2e.thresholds.faceRatioBloomMax);
});
