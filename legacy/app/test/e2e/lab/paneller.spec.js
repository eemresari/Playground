// E34 (K15, D6): dockview-core ile üç panel. Kurulum + canvas boyutu (iki panel boyutu, iki DPR), toJSON→fromJSON→toJSON,
// yeniden boyutlandırırken render döngüsü, FPS kaybı (dockview'sız tabana göre), sürükleme/ayırma/popout API'si. İki projede.
// Sayfa kendini onaylamaz; eşik kararı burada. Sayılar lab/paneller/config.js ve lab/config.js'te.
import { test, expect } from '../helpers/studio.js';
import { openLab, readLab } from '../helpers/lab.js';
import { decodePng } from '../helpers/pixels.js';
import { e2e } from '../e2e.config.js';
import { lab as labCfg } from '../../../lab/config.js';
import { paneller as pc } from '../../../lab/paneller/config.js';

const stageMatches = (b, dpr = b.dpr) => {
  const tol = pc.canvasTolerancePx;
  return {
    w: Math.abs(b.canvas.width - b.stage.cssW * dpr),
    h: Math.abs(b.canvas.height - b.stage.cssH * dpr),
    tol,
  };
};
const expectCanvasTracksPanel = (b, label) => {
  const d = stageMatches(b);
  expect(d.w, `${label}: canvas genişliği ${b.canvas.width} ↔ viewport içeriği ${b.stage.cssW}×DPR ${b.dpr}`).toBeLessThanOrEqual(d.tol);
  expect(d.h, `${label}: canvas yüksekliği ${b.canvas.height} ↔ viewport içeriği ${b.stage.cssH}×DPR ${b.dpr}`).toBeLessThanOrEqual(d.tol);
  const vp = b.panels.find((p) => p.id === 'viewport');
  expect(Math.abs(vp.groupWidth - b.stage.cssW), `${label}: viewport grubu ${vp.groupWidth} ↔ içerik ${b.stage.cssW}`).toBeLessThanOrEqual(pc.canvasTolerancePx);
};

test('E34a üç panel kurulur, CSS yüklü, zemin siyah; canvas iki panel boyutunda ve iki DPR\'de panele uyar (K7, K8, K15)', async ({ studio }, testInfo) => {
  const lab = await openLab(studio, 'paneller', 'olcum=0');
  lab.assertRealWebGPU();
  const v = lab.result.values;
  expect(v.panelIds.sort(), 'üç panel').toEqual(['inspector', 'outliner', 'viewport']);
  expect(v.groups, 'üç grup').toBe(3);
  expect(v.cssInjected.dvRoot, '.dv-dockview kökü').toBe(true);
  expect(v.cssInjected.tabHeightVar, 'tema değişkeni uygulandı').toBe(`${pc.theme.tabHeight}px`);

  // K8: ışık × maske; köşeler 0, maske içi luma >= 16
  const px = await lab.page.evaluate(() => window.lab.api.analyze());
  expect(px.cornerMax, 'köşe yamaları maks. kanal').toBe(0);
  expect(px.insideMeanLuma, 'maske içi ortalama luma (pozitif kontrol)').toBeGreaterThanOrEqual(e2e.lab.insideMinLuma);

  // canvas ekran görüntüsü: köşeler siyah, ortada ışık
  const shot = decodePng(await lab.page.locator('canvas').screenshot({ path: testInfo.outputPath('E34a-canvas.png') }));
  const at = (x, y) => { const i = (y * shot.w + x) * 4; return Math.max(shot.data[i], shot.data[i + 1], shot.data[i + 2]); };
  const cs = Math.max(1, Math.round(shot.w * labCfg.corners.size));
  for (const [x, y] of [[0, 0], [shot.w - cs, 0], [0, shot.h - cs], [shot.w - cs, shot.h - cs]]) expect(at(x, y), `canvas köşe (${x},${y})`).toBe(0);
  expect(at(Math.round(shot.w / 2), Math.round(shot.h / 2)), 'canvas ortası (ışık)').toBeGreaterThan(labCfg.insideMinLuma);
  await lab.page.screenshot({ path: testInfo.outputPath('E34a-sayfa.png') });
  await testInfo.attach('E34a-sayfa', { path: testInfo.outputPath('E34a-sayfa.png'), contentType: 'image/png' });

  // iki panel boyutu
  const sizes = [];
  for (const [i, st] of pc.sizeStates.entries()) {
    await lab.page.evaluate((s) => window.lab.api.setSizes(s), st);
    const b = await lab.page.evaluate(() => window.lab.api.boxes());
    expectCanvasTracksPanel(b, `boyut ${i}`);
    sizes.push({ st, canvas: [b.canvas.width, b.canvas.height], stage: [b.stage.cssW, b.stage.cssH] });
  }
  expect(sizes[0].canvas[0], 'iki boyutta canvas genişliği farklı').not.toBe(sizes[1].canvas[0]);

  // DPR (CDP; Playwright'ta çalışma anında DPR değiştirmenin yolu)
  const dprOut = [];
  let dprNote = 'ok';
  try {
    const cdp = await lab.page.context().newCDPSession(lab.page);
    const vp = lab.page.viewportSize() ?? e2e.viewport;
    for (const dpr of pc.dprs) {
      // a) yalnız DPR değişir (CSS boyutu aynı): ResizeObserver tetiklenmez; matchMedia(resolution) ve window resize yedeği izler (kayıt, test düşürmez)
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width, height: vp.height, deviceScaleFactor: dpr, mobile: false });
      await lab.page.evaluate(() => window.lab.api.settle(6));
      const a = await lab.page.evaluate(() => window.lab.api.boxes());
      const followedAlone = stageMatches(a).w <= pc.canvasTolerancePx;
      // b) DPR + pencere genişliği 1 px farklı (gerçekte pencere ekran değiştirince boyut da değişir): canvas izlemeli
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vp.width - 1, height: vp.height, deviceScaleFactor: dpr, mobile: false });
      await lab.page.evaluate(() => window.lab.api.settle(6));
      const b = await lab.page.evaluate(() => window.lab.api.boxes());
      dprOut.push({ asked: dpr, dpr: b.dpr, followedWithoutSizeChange: followedAlone, dprChanges: b.dprChanges, canvas: [b.canvas.width, b.canvas.height], stage: [b.stage.cssW, b.stage.cssH] });
      expect(b.dpr, `DPR ${dpr} uygulandı`).toBe(dpr);
      expectCanvasTracksPanel(b, `DPR ${dpr}`);
    }
    await cdp.send('Emulation.clearDeviceMetricsOverride');
  } catch (e) {
    if (/expect|toBe|toBeLessThan/i.test(String(e?.matcherResult ?? '')) || e?.matcherResult) throw e;
    dprNote = `CDP DPR denemesi yapılamadı: ${String(e?.message ?? e).split('\n')[0]}`;
  }
  lab.record('E34a_boyut', { sizes, dpr: dprOut, dprNote, loadMs: lab.loadMs });
  await lab.finish();
});

test('E34b toJSON → fromJSON → toJSON derin eşit; panel içerikleri yeniden kurulsa da canvas ve döngü sürer (K15)', async ({ studio }) => {
  const lab = await openLab(studio, 'paneller', 'olcum=0');
  // özelleştirilmiş düzen: gidiş-dönüş yalnız varsayılan düzende değil, değiştirilmiş düzende de eşit olmalı
  await lab.page.evaluate((st) => window.lab.api.setSizes(st), pc.sizeStates[1]);
  const rt = await lab.page.evaluate(() => window.lab.api.roundTrip());
  expect(rt.b, 'toJSON → fromJSON → toJSON derin eşit').toEqual(rt.a);
  expect(Object.keys(rt.a.panels).sort(), 'JSON üç panel içerir').toEqual(['inspector', 'outliner', 'viewport']);
  expect(rt.loopAdvanced, 'fromJSON sırasında render döngüsü ilerledi').toBeGreaterThan(0);
  expectCanvasTracksPanel(rt.boxes, 'fromJSON sonrası');
  const px = await lab.page.evaluate(() => window.lab.api.analyze());
  expect(px.insideMeanLuma, 'fromJSON sonrası render yaşıyor (maske içi luma)').toBeGreaterThanOrEqual(e2e.lab.insideMinLuma);

  // ikinci tur: JSON'dan farklı düzene dönüp geri yükle
  const before = await lab.page.evaluate(() => window.lab.api.toJSON());
  await lab.page.evaluate((st) => window.lab.api.setSizes(st), pc.sizeStates[0]);
  const changed = await lab.page.evaluate(() => window.lab.api.toJSON());
  expect(changed, 'boyut değişince JSON değişir (pozitif kontrol)').not.toEqual(before);
  await lab.page.evaluate((j) => window.lab.api.fromJSON(j), before);
  const after = await lab.page.evaluate(() => window.lab.api.toJSON());
  expect(after, 'eski düzene fromJSON ile dönüş').toEqual(before);
  lab.record('E34b_json', { jsonBytes: JSON.stringify(before).length, keys: Object.keys(before), panels: Object.keys(before.panels) });
  await lab.finish();
});

test('E34c yeniden boyutlandırırken render döngüsü sürer; FPS kaybı dockview\'sız tabana göre ölçülür (K15, K9)', async ({ studio }) => {
  const lab = await openLab(studio, 'paneller');
  lab.assertRealWebGPU();
  const idle = await lab.page.evaluate((ms) => window.lab.api.countFrames(ms), pc.idleMs);
  const busy = await lab.page.evaluate((ms) => window.lab.api.countFramesWhileResizing(ms), pc.resize.durationMs);
  // süreler farklı olabilir: kare/sn'e normalle
  const idleFps = (idle.frames / idle.ms) * 1000;
  const busyFps = (busy.frames / busy.ms) * 1000;
  const ratio = busyFps / idleFps;
  console.log(`[E34c] boşta ${idleFps.toFixed(1)} kare/sn, yeniden boyutlandırma ${busyFps.toFixed(1)} kare/sn, oran ${ratio.toFixed(3)}, canvas yeniden boyutlandırma ${busy.canvasResizes}`);
  expect(busy.distinctStageWidths, `yük gerçek: viewport genişliği döngü boyunca ${busy.distinctStageWidths} farklı değer aldı`).toBeGreaterThanOrEqual(pc.resize.minDistinctWidths);
  expect(busy.canvasResizes, 'döngü sırasında canvas gerçekten yeniden boyutlandı (pozitif kontrol)').toBeGreaterThanOrEqual(pc.resize.minDistinctWidths);
  expect(ratio, `1 s yeniden boyutlandırmada kare sayısı >= ${pc.loopMinRatio} × boşta`).toBeGreaterThanOrEqual(pc.loopMinRatio);
  expectCanvasTracksPanel(busy.boxes, 'yeniden boyutlandırma sonrası');

  // FPS kaybı: in-page ölçüm (aynı sahne, dockview içi vs düz kapak) ve varsa bos tabanı
  const m = lab.summarizeMetrics();
  const lossFps = ((m.taban.fps - m.paneller.fps) / m.taban.fps) * 100;
  const cpuDiff = m.paneller.cpuMs.p50 - m.taban.cpuMs.p50;
  const bos = readLab(test.info().project.name, 'E28b_bos');
  const lossBos = bos ? ((bos.fps - m.paneller.fps) / bos.fps) * 100 : null;
  lab.record('E34c_dongu_fps', {
    idleFps: +idleFps.toFixed(2), resizeFps: +busyFps.toFixed(2), ratio: +ratio.toFixed(3), canvasResizes: busy.canvasResizes, distinctStageWidths: busy.distinctStageWidths, distinctOutlinerWidths: busy.distinctOutlinerWidths,
    paneller: m.paneller, taban: m.taban, fpsLossVsTabanPct: +lossFps.toFixed(2), cpuMsP50DiffVsTaban: +cpuDiff.toFixed(3),
    bosFps: bos?.fps ?? null, fpsLossVsBosPct: lossBos == null ? null : +lossBos.toFixed(2),
    thresholdPct: labCfg.selection.panelIdleFpsLossPct, passes: lossFps <= labCfg.selection.panelIdleFpsLossPct, // seçim verisi, test düşürmez
  });
  await lab.finish();
});

test('E34d panel taşıma/ayırma API\'si, gerçek sürükleme ve popout; canvas her düzende panele uyar (K15)', async ({ studio }, testInfo) => {
  const lab = await openLab(studio, 'paneller', 'olcum=0');
  const call = (name, ...args) => lab.page.evaluate(([n, a]) => window.lab.api[n](...a), [name, args]);

  // 1) gerçek fare sürüklemesi: Inspector sekmesi → Sahne (outliner) grubunun içeriği (merkez = sekme olarak birleştir)
  const tab = lab.page.locator('.dv-tab', { hasText: pc.layout.inspector.title });
  const target = lab.page.locator('.dv-groupview', { has: lab.page.locator('.dv-tab', { hasText: pc.layout.outliner.title }) }).locator('.dv-content-container');
  let dragged = { tried: true, merged: false, groupsBefore: await call('groupCount'), groupsAfter: null, note: '' };
  try {
    await tab.dragTo(target, { timeout: 5_000 });
    await call('settle', 6);
    dragged.groupsAfter = await call('groupCount');
    dragged.merged = dragged.groupsAfter === dragged.groupsBefore - 1;
  } catch (e) {
    dragged.note = String(e?.message ?? e).split('\n')[0];
  }
  const afterDrag = await call('boxes');
  expectCanvasTracksPanel(afterDrag, 'gerçek sürüklemeden sonra');
  await lab.page.screenshot({ path: testInfo.outputPath('E34d-surukleme.png') });

  // 2) API: sekme birleştir → sağa ayır → yüzdür (düzen sıfırlanmadan zincir; canvas her adımda panele uyar)
  const steps = {};
  if (dragged.merged) {
    steps.split = await call('splitInspectorRight');
    expectCanvasTracksPanel(steps.split.boxes, 'sağa ayırma');
  } else {
    steps.merge = await call('moveInspectorIntoOutliner');
    expect(steps.merge.sameGroup, 'API ile sekme birleştirme').toBe(true);
    expectCanvasTracksPanel(steps.merge.boxes, 'sekme birleştirme');
    steps.split = await call('splitInspectorRight');
    expectCanvasTracksPanel(steps.split.boxes, 'sağa ayırma');
  }
  steps.float = await call('floatOutliner');
  expectCanvasTracksPanel(steps.float.boxes, 'yüzen grup');

  // 3) popout (ayrı pencere)
  // Electron: kabuğun setWindowOpenHandler'ı projektör dışı window.open'ı reddeder (ADR güvenlik kuralı; gevşetilmez) → dockview
  // popout'u console.error verir. Bu beklenen bir ret; Electron'da popout atlanır, gerçek kabukta çalışmaması kullanıcıya bildirilir.
  const isElectronProject = test.info().project.name === 'electron';
  let popout = { ok: null, note: '' };
  if (isElectronProject) {
    popout = { ok: null, skipped: true, note: 'Electron kabuğu window.open reddeder (setWindowOpenHandler izin listesi)' };
    testInfo.annotations.push({ type: 'E34d_popout_atlandi', description: popout.note });
  } else try {
    const popupP = lab.page.context().waitForEvent('page', { timeout: pc.popoutWaitMs });
    const res = await call('popout', 'inspector');
    const pop = await popupP.catch(() => null);
    popout = { ok: res.ok, popupOpened: !!pop, popupUrl: pop?.url() ?? null, groups: res.groups };
    if (pop) await pop.close().catch(() => {});
  } catch (e) {
    popout = { ok: false, note: String(e?.message ?? e).split('\n')[0] };
  }
  lab.record('E34d_tasima', { dragged, steps: Object.fromEntries(Object.entries(steps).map(([k, s]) => [k, { groups: s.groups }])), popout });
  await lab.page.evaluate(() => window.lab.api.settle(4));
  await lab.finish();
});
