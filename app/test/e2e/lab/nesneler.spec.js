// E33 (K14): lab/nesneler: 6 tür (?tur=gltf|cizgi|sekil|gorsel|video|metin). Işık × sentetik maske: maske içi luma ≥ 16/255,
// köşeler 0; yükleme ms ve kare farkı (taban = aynı sayfada boş sahne) rapora; video: readyState ≥ 2 ve 0,5 s arayla iki kare
// farklı; metin: ğĞüÜşŞıİöÖçÇ için eksik glif sayısı rapora (≠ 0 ise F6 bulgusu, test düşürmez). İki projede.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect } from '../helpers/studio.js';
import { openLab, readLab } from '../helpers/lab.js';
import { e2e } from '../e2e.config.js';
import { lab as labCfg } from '../../../lab/config.js';
import { nesneler as cfg } from '../../../lab/nesneler/config.js';
import { makeLabAtlas, atlasPaths } from '../../../scripts/make-lab-atlas.mjs';

/** Ortak: gerçek WebGPU, köşeler 0, maske içi luma, tek three, kare maliyeti kaydı. */
async function checkTur(studio, tur, { query = '', strictThree = true, name = tur } = {}) {
  const lab = await openLab(studio, 'nesneler', `tur=${tur}${query ? `&${query}` : ''}`);
  const shot = test.info().outputPath(`E33-${name}.png`);
  await lab.page.locator('canvas').screenshot({ path: shot }); // görsel denetim için (test-results altında)
  await test.info().attach(`E33-${name}`, { path: shot, contentType: 'image/png' });
  lab.assertRealWebGPU();
  const v = lab.result.values;
  expect(v.tur).toBe(tur);
  const px = v.pixels;
  expect(px.cornerMax, `${tur}: 4 köşe yaması maks. kanal (zemin siyah)`).toBe(0);
  expect(px.insideMeanLuma, `${tur}: maske içi ortalama luma (0..255), en az ${labCfg.insideMinLuma}`).toBeGreaterThanOrEqual(labCfg.insideMinLuma);
  expect(px.nonZero, `${tur}: boş çıktı olmamalı`).toBeGreaterThan(0);
  if (strictThree) expect(Object.values(v.singleThree).every((x) => x === true), `tek three (instanceof): ${JSON.stringify(v.singleThree)}`).toBe(true);
  else expect([v.singleThree.revisionEqual, v.singleThree.meshInstance, v.singleThree.materialInstance], 'three / three/webgpu çekirdeği aynı olmalı').toEqual([true, true, true]);

  const m = lab.summarizeMetrics();
  const base = m.taban;
  const obj = m.nesne;
  const diffCpuP50 = +(obj.cpuMs.p50 - base.cpuMs.p50).toFixed(3);
  const diffGpuP50 = obj.gpuMs && base.gpuMs ? +(obj.gpuMs.p50 - base.gpuMs.p50).toFixed(3) : null;
  const bosE28 = readLab(test.info().project.name, 'E28b_bos');
  const limit = tur === 'gltf' ? labCfg.selection.model3dDiffMsP50 : labCfg.selection.objectDiffMsP50;
  const report = {
    tur: name,
    assetMs: v.load.assetMs,
    firstRenderMs: v.load.firstRenderMs,
    pageLoadMs: lab.loadMs,
    insideMeanLuma: +px.insideMeanLuma.toFixed(2),
    cornerMax: px.cornerMax,
    nonZero: px.nonZero,
    cpuP50: obj.cpuMs.p50,
    tabanCpuP50: base.cpuMs.p50,
    diffCpuP50,
    diffGpuP50,
    bosE28CpuP50: bosE28?.cpuMs?.p50 ?? null,
    selection: { limitMsP50: limit, within: diffCpuP50 <= limit },
    fps: obj.fps,
    hasTimestamp: v.hasTimestamp,
  };
  return { lab, v, report };
}


test('E33a gltf: GLTFLoader + DRACOLoader (yerel çözücü), Lantern Draco', async ({ studio }) => {
  const { lab, v, report } = await checkTur(studio, 'gltf');
  expect(v.gltf.dracoUsed, 'KHR_draco_mesh_compression kullanılmış olmalı (yerel çözücüyle çözüldü)').toBe(true);
  expect(v.gltf.triangles, 'üçgen sayısı').toBeGreaterThan(0);
  expect(v.gltf.sceneInstanceOfObject3D, 'GLTFLoader sahnesi tek three').toBe(true);
  lab.record('E33_gltf', { ...report, gltf: v.gltf });
  await lab.finish();
});

test('E33b cizgi: Line2 + Line2NodeMaterial (WebGPU)', async ({ studio }) => {
  const { lab, v, report } = await checkTur(studio, 'cizgi');
  expect(v.cizgi.materialIsLine2NodeMaterial).toBe(true);
  lab.record('E33_cizgi', { ...report, cizgi: v.cizgi });
  await lab.finish();
});

test('E33c sekil: SVGLoader (kendi SVG\'miz) → ShapeGeometry / stroke', async ({ studio }) => {
  const { lab, v, report } = await checkTur(studio, 'sekil');
  expect(v.sekil.shapes, 'dolgu şekilleri').toBeGreaterThan(0);
  expect(v.sekil.strokes, 'çizgi (stroke) geometrileri').toBeGreaterThan(0);
  lab.record('E33_sekil', { ...report, sekil: v.sekil });
  await lab.finish();
});

test('E33d gorsel: TextureLoader (fikstür görseli)', async ({ studio }) => {
  const { lab, v, report } = await checkTur(studio, 'gorsel');
  lab.record('E33_gorsel', { ...report, gorsel: v.gorsel });
  await lab.finish();
});

test('E33e video: kendi ürettiğimiz WebM → VideoTexture, kare değişiyor', async ({ studio }) => {
  const { lab, v, report } = await checkTur(studio, 'video');
  expect(v.video.readyState, 'video.readyState').toBeGreaterThanOrEqual(cfg.video.readyStateMin);
  expect(v.video.mime, 'WebM').toContain('webm');
  expect(v.video.textureColorSpace, 'VideoTexture colorSpace (WebGPU için SRGB)').toBe('srgb');
  const d = await lab.page.evaluate((ms) => window.lab.api.frameDiff(ms), cfg.video.changeWaitMs);
  expect(d.meanAbsDiff, `iki video karesi (${cfg.video.changeWaitMs} ms arayla) farklı olmalı`).toBeGreaterThan(cfg.video.changeMinMean);
  const t = await lab.page.evaluate(() => window.lab.api.video.currentTime);
  expect(t, 'video ilerliyor').not.toBe(v.video.currentTime);
  lab.record('E33_video', { ...report, video: v.video, frameDiff: d, currentTime: [v.video.currentTime, t] });
  await lab.finish();
});

test('E33f metin: three-msdf-text-utils, Cinzel (mevcut) ve DM Mono Türkçe atlası; eksik glif raporu', async ({ studio }) => {
  const p = atlasPaths();
  if (!existsSync(p.json) || !existsSync(p.png)) {
    const r = await makeLabAtlas(); // msdf-bmfont-xml, dev-time, çevrimdışı; fikstür font yoksa açık hata verir
    console.log(`[E33f] atlas üretildi: ${r.chars} glif → ${resolve(e2e.appRoot, p.json)}`);
  }
  const { lab, v, report } = await checkTur(studio, 'metin');
  const mt = v.metin;
  expect(mt.glyphs['cinzel:ascii'].visibleGlyphs, 'Cinzel ASCII satırı çizildi').toBeGreaterThan(0);
  expect(mt.glyphs['dmmono:tr'].visibleGlyphs, 'DM Mono Türkçe satırı çizildi').toBeGreaterThan(0);
  // Rapor (düşürmez): eksik glifler. DM Mono atlasında Türkçe tam olmalı (atlas bunun için üretildi).
  const missingCount = Object.fromEntries(Object.entries(mt.missing).map(([k, a]) => [k, a.length]));
  expect(mt.missing['dmmono:tr'], 'DM Mono (üretilen atlas) Türkçe eksik glifi').toEqual([]);
  lab.record('E33_metin', { ...report, metin: mt, missingCount });
  await lab.finish();
});

test('E33g metin (bulgu): three-msdf-text-utils paketin UMD main\'i ikinci bir three kopyası getirir; ESM kaynağı getirmez', async ({ studio }) => {
  const p = atlasPaths();
  if (!existsSync(p.json) || !existsSync(p.png)) await makeLabAtlas();
  const { lab, v, report } = await checkTur(studio, 'metin', { query: 'msdf=bundle', strictThree: false, name: 'metin-bundle' });
  expect(v.metin.msdfImport).toBe('bundle');
  expect(v.singleThree.textMaterialIsNodeMaterial, 'malzeme three/webgpu NodeMaterial\'ından türer (render çalışıyor)').toBe(true);
  // Bulgu (düşürmez): bundle yolunda geometri sınıfı çekirdek BufferGeometry'den değilse ikinci three kopyası vardır
  lab.record('E33_metin_bundle', { ...report, singleThree: v.singleThree, duplicateThree: v.singleThree.textGeometryIsCore === false });
  await lab.finish();
});
