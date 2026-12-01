// E4, E5, E6 (K6, K7): projektör çıktısında zemin saf siyah (0,0,0), ADR-0006.
import { test, expect } from './helpers/studio.js';
import { sceneWith } from './helpers/seed.js';
import { assertRealWebGPU } from './helpers/gpu.js';
import { cornerPatches, geometry, rect, stats, whole } from './helpers/pixels.js';
import { config } from '../../src/config.js';
import { e2e } from './e2e.config.js';

// Pozitif kontroller: "siyah" sonucu yanlış-geçmesin diye (popup çizmiyor, device lost, SwiftShader → siyah ekran)
// gerçek WebGPU + dönen döngü + (E5/E6) ışığın gerçekten çizildiği kanıtlanır.
async function expectAlive(s) {
  assertRealWebGPU(await s.gpu());
  await s.loopAlive();
}

async function expectCornersBlack(s, name, control) {
  const { img } = await s.shot(name);
  control(img);
  const rows = [], bad = [];
  for (const c of cornerPatches()) {
    const st = stats(img, c);
    rows.push(`${c.name}: maks=${st.max} sıfırdışı=${st.nonZero}/${st.n}`);
    bad.push(...(st.max === 0 ? [] : [`${c.name} maks. kanal=${st.max}`]));
  }
  console.log(`[${name}] ${rows.join(' | ')}`);
  expect(bad, `${name}: saf siyah olmayan köşe yamaları`).toEqual([]); // dördü de raporlansın diye toplayıp sonda doğrula
  return img;
}

test('E4 boş sahne: tüm pikseller (0,0,0), bloom açık (K6)', async ({ studio }) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.empty) });
  await expectAlive(s);
  const { img } = await s.shot('E4-popup');
  expect(img.w, 'popup ekran görüntüsü boyutu').toBe(e2e.viewport.width);
  expect(img.h).toBe(e2e.viewport.height);
  const w = whole(img);
  console.log(`[E4] ${img.w}x${img.h} maks=${w.max} sıfırdışı=${w.nonZero}/${w.n}`);
  expect(w.max, 'boş sahnede sıfırdan farklı piksel').toBe(0);
});

test('E5 gommage gövde ışığı tam, bloom açık: 4 köşe (0,0,0) (K7a)', async ({ studio }) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.gommageLit) });
  await expectAlive(s);
  await expectCornersBlack(s, 'E5-popup', (img) => {
    // pozitif kontrol: gövde yaması gerçekten aydınlık
    const p = e2e.thresholds.torsoControlPatch;
    const body = stats(img, rect(0.5, config.mask.testShape.torsoY, p, p));
    console.log(`[E5] kontrol: gövde yaması luma=${body.luma.toFixed(1)}`);
    expect(body.luma, `E5 gövde yaması luma ${body.luma.toFixed(1)}: ışık çizilmemiş, siyah sonuç anlamsız`).toBeGreaterThanOrEqual(e2e.thresholds.torsoLumaMin);
  });
});

test('E6 Silüet Işığı, bloom açık: 4 köşe (0,0,0) (K7b)', async ({ studio }) => {
  const s = await studio.open({ scene: sceneWith(e2e.scenes.glow) });
  await expectAlive(s);
  await expectCornersBlack(s, 'E6-popup', (img) => {
    // pozitif kontrol: Silüet Işığı yalnız kenarda yanar (gövde içi siyah); gövde sağ kenarı yamasında ışık var
    const g = geometry(img.w, img.h);
    const p = e2e.thresholds.torsoControlPatch;
    const edge = stats(img, rect(g.torsoEdgeX(p / 2 * img.w / img.h) / img.w, g.torsoRowY / img.h, p, p));
    console.log(`[E6] kontrol: kenar yaması maks=${edge.max}`);
    expect(edge.max, `E6 kenar yaması maks. kanal ${edge.max}: ışık çizilmemiş, siyah sonuç anlamsız`).toBeGreaterThanOrEqual(e2e.thresholds.glowControlMin);
  });
});
