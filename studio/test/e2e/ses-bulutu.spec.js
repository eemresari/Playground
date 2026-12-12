// Ses Bulutu (sesBulutu, GPU compute parçacık) duman testi. YALNIZ chromium.
// Kanıtlar: WGSL compute derlenir ve çizer (konsol hatası yok, fikstür denetler), sessizde nefes alır, sahte sesle (bas-2hz.wav)
// bulut kareden kareye değişir, köşeler saf siyah, kare hızı kaydedilir.
// İsteğe bağlı görsel: SB_WAV=<wav yolu> verilirse aynı sahneye izFx + bloomFx eklenip müzikle ek ekran görüntüleri alınır (ölçüt yok).
import { readFileSync } from 'node:fs';
import { test, expect } from './helpers/studio.js';
import { litBBox, nonZeroOutside } from './helpers/audio-viz.js';
import { cornerPatches, stats, whole, worldEllipse } from './helpers/pixels.js';
import { readStable } from './helpers/ui-flows.js';
import { useFixture } from './helpers/signals.js';
import { recordMetric } from './helpers/metrics.js';
import { readOut } from './helpers/scene.js';
import { e2e } from './e2e.config.js';
import { noBloom } from './helpers/body.js';
import { config } from '../../src/config.js';

test.beforeEach(({}, testInfo) => {
  test.skip(testInfo.project.name !== 'chromium', 'yalnız Chromium');
});

const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));
const LIT_MIN = 500; // sessizde yanan piksel tabanı (ölçülen ≈ 17 000)
const CHANGE_MIN = 200; // sesle yanan piksel sayısı salınımı tabanı (ölçülen ≈ 1 000+)
const SAMPLES = 8;
const FPS_FRAMES = 180;
const SIM = e2e.sim;

test('sesBulutu + F13d simülasyon nesneleri: sessiz nefes, sesle tepki, siyah köşe, fps; sim siyah zemin/flaş/yüz/fps', async ({ studio }) => {
  test.setTimeout(SIM.timeoutMs);
  // Bloom kapalı: dikdörtgen dışı ölçütü operatörün KENDİ ışığı içindir; platform bloom halesi postfx hale sınırıyla ayrıca denetlenir (E91).
  const s = await studio.open({ projector: true, prepare: noBloom });
  await s.api.addNode('sesBulutu');
  await s.api.frames(30);
  const quiet = await readStable(s, 'projector');
  const q = litBBox(quiet);
  await s.shot('ses-bulutu-sessiz', 'projector');
  expect(q.n, 'sessizde çiziliyor').toBeGreaterThan(LIT_MIN);
  expect(cornerMax(quiet), 'köşe saf siyah').toBe(0);

  const run = await useFixture(s);
  expect(run.result.ok, JSON.stringify(run.result)).toBe(true);
  const ns = [];
  for (let i = 0; i < SAMPLES; i++) {
    await s.api.frames(7);
    const { img } = await s.shot(`ses-bulutu-ses-${i}`, 'projector');
    ns.push(litBBox(img).n);
    expect(cornerMax(img), 'sesle köşe saf siyah').toBe(0);
  }
  const t0 = Date.now();
  await s.api.frames(FPS_FRAMES);
  const fps = FPS_FRAMES / ((Date.now() - t0) / 1000);
  console.log(`[e2e] sesBulutu sessiz=${q.n} ses=${JSON.stringify(ns)} fps=${fps.toFixed(1)}`);
  recordMetric('chromium.sesBulutu', { quietLit: q.n, lit: ns, fps: Math.round(fps * 10) / 10 });
  expect(Math.max(...ns) - Math.min(...ns), 'sesle bulut kareden kareye değişir').toBeGreaterThan(CHANGE_MIN);


  // --- F13d simülasyon nesneleri (sivi, reaksiyonDifuzyon, suru, parcacikAlani) ---------------------------------------
  const warns = [];
  for (const pg of s.page.context().pages()) pg.on('console', (m) => { if (m.type() === 'warning' && /wgsl|webgpu|shader|pipeline/i.test(m.text())) warns.push(m.text().slice(0, 200)); });
  for (const id of await s.api.get('store.state').then((st) => Object.keys(st.nodes ?? {}))) await s.api.removeNode(id);
  await s.api.frames(10);
  const lum = (img) => stats(img, { x0: 0, y0: 0, x1: 1, y1: 1 }).luma;
  const simFps = {};
  const simMsg = [];
  for (const id of SIM.ids) {
    const nid = await s.api.addNode(id);
    await s.api.frames(SIM.warmFrames);
    const imgs = [];
    for (let i = 0; i < SIM.samples; i++) { await s.api.frames(SIM.sampleGap); imgs.push(await readOut(s)); }
    const lits = imgs.map((im) => litBBox(im).n);
    const lums = imgs.map(lum);
    let flash = 0;
    for (let i = 1; i < lums.length; i++) flash = Math.max(flash, Math.abs(lums[i] - lums[i - 1]));
    await s.shot(`sim-${id}`, 'projector');
    expect.soft(Math.max(...lits), `${id}: otonom/varsayılan yanan piksel (litLevel üstü) ${JSON.stringify(lits)}`).toBeGreaterThan(SIM.litMin);
    expect.soft(Math.max(...lits) - Math.min(...lits) > SIM.changeMin || imgs.some((im, i) => i && (stats(im, { x0: 0, y0: 0, x1: 1, y1: 1 }).mean[0] !== stats(imgs[0], { x0: 0, y0: 0, x1: 1, y1: 1 }).mean[0])), `${id}: kareden kareye değişir`).toBe(true);
    expect.soft(flash, `${id}: ardışık örnek luma farkı (flaş) ${lums.map((l) => l.toFixed(2))}`).toBeLessThanOrEqual(SIM.maxFlashDelta);
    // köşe siyahlığı: varsayılan kutu çıktıyı kaplayabilir (suru/parcacikAlani) ya da köşe yamasına taşar (sivi): aşağıda küçük boyutla sınanır
    // fps (tek operatör)
    const t1 = Date.now();
    await s.api.frames(SIM.fpsFrames);
    simFps[id] = Math.round((SIM.fpsFrames / ((Date.now() - t1) / 1000)) * 10) / 10;
    expect.soft(simFps[id], `${id}: fps`).toBeGreaterThanOrEqual(SIM.fpsMin);
    simMsg.push(`${id}: lit=${Math.max(...lits)} dLit=${Math.max(...lits) - Math.min(...lits)} flash=${flash.toFixed(2)} fps=${simFps[id]}`);

    // dikdörtgen dışına ışık yok (küçük boyut)
    const sm = SIM.small[id];
    await s.api.setParam(nid, 'boyut', sm.boyut);
    await s.api.frames(SIM.smallWarmFrames);
    for (let i = 0; i < 3; i++) {
      await s.api.frames(SIM.sampleGap);
      const img = await readOut(s);
      if (i === 0) await s.shot(`sim-kucuk-${id}`, 'projector');
      const hw = (sm.half * img.w) / 2, hh = (sm.half * img.h) / 2;
      const box = { n: 1, x0: img.w / 2 - hw, x1: img.w / 2 + hw, y0: img.h / 2 - hh, y1: img.h / 2 + hh };
      expect.soft(litBBox(img).n, `${id}: küçük boyutta yanıyor (pozitif kontrol)`).toBeGreaterThan(0);
      let om = 0, ofar = 0;
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
        const dx = Math.max(box.x0 - x, 0, x - box.x1), dy = Math.max(box.y0 - y, 0, y - box.y1), d = Math.max(dx, dy);
        if (d <= SIM.rectMarginPx) continue;
        const k = (y * img.w + x) * 4, m = Math.max(img.data[k], img.data[k + 1], img.data[k + 2]);
        if (m > om) om = m;
        if (m > 0 && d > ofar) ofar = d;
      }
      if (i === 2) simMsg.push(`${id}: kutu dışı (>${SIM.rectMarginPx}px) maks kanal ${om}, en uzak yanan ${ofar}px`);
      expect.soft(nonZeroOutside(img, box, SIM.rectMarginPx), `${id}: dikdörtgen dışı sıfırdan farklı piksel (kutu ${JSON.stringify(box)})`).toBe(0);
      expect.soft(cornerMax(img), `${id}: küçük boyutta köşe saf siyah`).toBe(0);
    }
    await s.api.setParam(nid, 'boyut', sm.def);
    await s.api.frames(SIM.warmFrames);
    if (SIM.decayFrames[id]) {
      // otonom kapalı: enjeksiyon kesilince zemin saf siyaha iner (sivi ≤ 8 s, RD ≤ 12 s)
      await s.api.setParam(nid, 'otonom', false);
      let img, f = 0;
      do { await s.api.frames(SIM.decayStep); f += SIM.decayStep; img = await readOut(s); } while (whole(img).max > 0 && f < SIM.decayFrames[id]);
      const w = whole(img);
      simMsg.push(`${id}: siyaha iniş ${f} kare, kalan max=${w.max} sıfır-olmayan=${w.nonZero}`);
      recordMetric(`chromium.sim.${id}.decayFrames`, f);
      expect.soft(w.nonZero, `${id}: otonom kapalı, ${f} karede (≤ ${SIM.decayFrames[id]}) tam siyah değil (max ${w.max})`).toBe(0);
    }
    // opacity 0 → saf siyah
    await s.api.setParam(nid, 'otonom', true).catch(() => {});
    await s.api.setParam(nid, 'opacity', 0);
    await s.api.frames(20);
    expect.soft(whole(await readOut(s)).nonZero, `${id}: opacity 0 → (0,0,0)`).toBe(0);
    await s.api.setParam(nid, 'opacity', 1);
    await s.api.removeNode(nid);
  }

  // yüz koruma: aynı nesne, yüz yokken/varken elips çekirdeği luma'sı; kısma ≥ dimMin: yüzlü ≤ (1 - dimMin) × yüzsüz + faceTol (ışık eklenmez)
  // suru/parcacikAlani için B karartma tam siyah
  const EL = e2e.scenes.faceEllipse;
  const dimMin = config.safety.face.dimMin;
  const core = (img) => stats(img, worldEllipse(EL, img.w / img.h, e2e.thresholds.face.coreScale));
  const meanCore = async () => {
    let sum = 0, mx = 0, lit = 0;
    for (let i = 0; i < 6; i++) { await s.api.frames(SIM.sampleGap); const img = await readOut(s); const c = core(img); sum += c.luma; mx = Math.max(mx, c.max); lit = Math.max(lit, litBBox(img).n); }
    return { luma: sum / 6, max: mx, lit };
  };
  for (const id of SIM.faceIds) {
    const nid = await s.api.addNode(id);
    await s.api.setFace(null);
    await s.api.frames(SIM.warmFrames);
    const noFace = await meanCore();
    await s.api.setFace(EL);
    await s.api.frames(10);
    const withFace = await meanCore();
    simMsg.push(`${id}: yüz çekirdeği luma yüzsüz ${noFace.luma.toFixed(2)} yüzlü ${withFace.luma.toFixed(2)} (maks kanal ${noFace.max} -> ${withFace.max}), yanan ${withFace.lit}`);
    expect.soft(withFace.lit, `${id}: yüz testi pozitif kontrol (yanıyor)`).toBeGreaterThan(SIM.litMin);
    expect.soft(withFace.luma, `${id}: yüz elipsi çekirdeği (yüzsüz ${noFace.luma.toFixed(2)}) kısılır`).toBeLessThanOrEqual((1 - dimMin) * noFace.luma + SIM.faceTol);
    await s.shot(`sim-yuz-${id}`, 'projector');
    if (id === 'suru' || id === 'parcacikAlani') {
      await s.page.evaluate(() => window.studio.blackout.set(true));
      await s.api.frames(3);
      expect.soft(whole(await readOut(s)).nonZero, `${id}: B karartma tam siyah`).toBe(0);
      await s.page.evaluate(() => window.studio.blackout.set(false));
    }
    await s.api.removeNode(nid);
  }
  await s.api.setFace(null);

  // dördü birlikte fps
  for (const id of SIM.ids) await s.api.addNode(id);
  await s.api.frames(SIM.warmFrames);
  const t2 = Date.now();
  await s.api.frames(SIM.fpsFrames);
  const fpsAll = Math.round((SIM.fpsFrames / ((Date.now() - t2) / 1000)) * 10) / 10;
  await s.shot('sim-dortlu', 'projector');
  simMsg.push(`dörtlü fps=${fpsAll}`);
  console.log(`[e2e] F13d ${simMsg.join(' | ')} | WGSL/GPU uyarıları=${warns.length} ${warns.slice(0, 3).join(' ; ')}`);
  recordMetric('chromium.sim', { fps: simFps, fpsAll });
  expect.soft(fpsAll, 'dört simülasyon birlikte fps').toBeGreaterThanOrEqual(SIM.fpsAllMin);
  expect.soft(warns, 'WGSL/WebGPU uyarısı yok').toEqual([]);

  if (process.env.SB_WAV) {
    await s.api.addNode('izFx');
    await s.api.addNode('bloomFx');
    const b64 = readFileSync(process.env.SB_WAV).toString('base64');
    const r = await s.page.evaluate(async (b) => {
      const bin = atob(b);
      const u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      return window.studio.inputs.audio.useFile(u8.buffer);
    }, b64);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    await s.api.frames(60);
    for (let i = 0; i < 4; i++) {
      await s.api.frames(9);
      await s.shot(`ses-bulutu-muzik-${i}`, 'projector');
    }
  }
});
