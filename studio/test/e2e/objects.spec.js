// F6a nesne e2e'si (T8b): E56 ekle → görünür (K1, K13), E57 Inspector değişikliği çıktıyı değiştirir (K2), E58 geri al
// (K3), E70 çizgi + metin + bağlantı kaydet → aç (K17). DOM üzerinden kullanıcı yolu (Kütüphane, Outliner, Inspector);
// okuma window.studio.test. Eşikler e2e.config.js `ui` / `objects`. chromium + electron.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { stats, worldRect, cornerPatches } from './helpers/pixels.js';
import { ADD_CLICK_SRC, cellsLit, framesUntilLit, litCentroid, litColumnRuns, litInRegion, ribbonRegion } from './helpers/ui.js';
import { openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { queueOpen, queueSave } from './helpers/electron.js';

const U = e2e.ui;
const O = e2e.objects;
const FULL = { x0: 0, y0: 0, x1: 1, y1: 1 };
const proj = (studio) => (studio.isElectron ? 'electron' : 'chromium');

/** Nesne dışındaki 4 köşe yamasının maks. kanalı (0 olmalı). */
const cornerMax = (img) => Math.max(...cornerPatches().map((c) => stats(img, c).max));

test.describe('E56 ekle → görünür', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E56 Kütüphane\'den Şekil, Çizgi, Metin: ≤ 2 karede önizleme ve projektörde bbox içi lit oran, köşe yaması 0, Türkçe glifler', async ({ studio }, testInfo) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    expect((await s.api.state()).nodes, 'başlangıç sahnesi boş').toEqual({});
    const result = { frames: {} };

    // Beklenen bbox (dünya birimi → normalize): şekil varsayılanı 0,5 × 0,5; çizgi düz şerit (waves 0); metin ±0,65 × ±0,15
    const shapeP = e2e.scenes.shape.params;
    const regions = (img) => ({
      shape: worldRect({ cx: shapeP.x, cy: shapeP.y, w: shapeP.width, h: shapeP.height }, img.w / img.h),
      text: worldRect({ cx: 0, cy: 0, w: 1.3, h: 0.3 }, img.w / img.h),
    });

    // --- ekle: her tür için projektör ve önizlemede "≤ 2 kare" (tıklama sayfa içinde; IPC gecikmesi sayılmaz) ---------------
    for (const [kind, name] of [['shape', O.names.shape], ['line', O.names.line], ['text', O.names.text]]) {
      for (const which of ['projector', 'preview']) {
        await ui.pickLibraryItem(name);
        const r = await framesUntilLit(s, ADD_CLICK_SRC, FULL, { which, minPixels: 20 });
        result.frames[`${kind}.${which}`] = r.frames;
        expect(r.ok, `${name} ekle → ${which}: görünmedi (okuma ${r.reads}, kare ${r.frames})`).toBe(true);
        expect(r.frames, `${name} ekle → ${which}: ≤ ${U.frames.visible} kare`).toBeLessThanOrEqual(U.frames.visible);
        if (which === 'preview') continue; // sahnede kalır (aşağıda ölçülecek)
        await s.api.storeUndo(); // projektör ölçümünden sonra kaldır, önizleme ölçümü temiz sahnede yapılsın
        expect(Object.keys((await s.api.state()).nodes), 'geri al → sahne boş').toHaveLength(0);
      }

      // --- bbox içi lit oran + köşe yaması, projektör ve önizleme ---------------------------------------------------------
      const id = Object.keys((await s.api.state()).nodes)[0];
      if (kind === 'line') await s.api.setParam(id, 'waves', 0); // düz şerit: beklenen alan = şerit dikdörtgeni
      for (const which of ['projector', 'preview']) {
        const img = await readStable(s, which);
        const R = regions(img);
        const node = (await s.api.state()).nodes[id];
        if (kind === 'shape') {
          const lit = litInRegion(img, R.shape);
          result[`shape.${which}`] = lit.fraction;
          expect(lit.fraction, `şekil ${which}: bbox içi lit oran`).toBeGreaterThanOrEqual(U.lit.shape);
        } else if (kind === 'line') {
          const band = ribbonRegion({ length: node.params.length, thickness: node.params.thickness }, img.w / img.h);
          const lit = litInRegion(img, band);
          result[`line.${which}`] = lit.fraction;
          expect(lit.fraction, `çizgi ${which}: şerit içi lit oran`).toBeGreaterThanOrEqual(U.lit.line);
        } else {
          const lit = litInRegion(img, R.text);
          result[`text.${which}`] = lit.fraction;
          expect(lit.fraction, `metin ${which}: bbox içi lit oran`).toBeGreaterThanOrEqual(U.lit.text);
        }
        expect(cornerMax(img), `${kind} ${which}: nesne dışı köşe yamaları 0`).toBe(U.lit.cornerMax);
      }
      if (kind !== 'text') await s.api.storeUndo().then(() => s.api.storeUndo()); // ayar + ekleme (line: waves ayarı da adım)
      else break;
    }
    // metin sahnede kaldı → Türkçe glifler (K13)
    const tid = (await s.api.state()).order.at(-1);
    expect((await s.api.state()).nodes[tid].type, 'sahnede kalan düğüm metin').toBe('text');

    // 12 glif hücresi: DM Mono (tek aralıklı) → her harf ayrı sütun öbeği; her hücrede ≥ 1 lit piksel
    await s.api.setParam(tid, 'font', 'dmmono');
    await ui.select(O.names.text);
    await ui.setText('Metin', O.turkishGlyphs);
    await s.page.locator('body').click({ position: { x: 5, y: 5 } }); // odağı bırak (düzenleme oturumu biter)
    expect((await s.api.state()).nodes[tid].params.text, 'Inspector → store metni').toBe(O.turkishGlyphs);
    const img = await readStable(s, 'projector', 3);
    const band = { x0: 0, x1: 1, y0: 0.3, y1: 0.7 };
    const runs = litColumnRuns(img, band);
    result.glyphRuns = runs.length;
    expect(runs.length, `"${O.turkishGlyphs}" → ${O.turkishGlyphCount} glif öbeği (boşluk atlanır); bulunan: ${JSON.stringify(runs)}`).toBe(O.turkishGlyphCount);
    // her glif hücresi (öbek) ≥ glyphMinPixels lit piksel
    const cells = runs.map((r) => ({ x0: r.x0 / img.w, x1: (r.x1 + 1) / img.w, y0: band.y0, y1: band.y1 }));
    expect(cellsLit(img, cells).every((n) => n >= U.lit.glyphMinPixels), 'her glif hücresinde ≥ 1 lit piksel').toBe(true);
    await s.shot('e56-turkce-glifler', 'projector');

    // atlasta olmayan karakter: tek warn, hata yok (konsol hatası fixture sonunda denetlenir)
    const warns = [];
    s.page.on('console', (m) => m.type() === 'warning' && /\[metin\]/.test(m.text()) && warns.push(m.text()));
    await ui.setText('Metin', `a${O.missingChar}b`);
    await s.page.locator('body').click({ position: { x: 5, y: 5 } });
    await s.api.frames(3);
    expect(warns, 'atlasta olmayan karakter için tek [metin] uyarısı').toHaveLength(1);

    console.log(`[e2e] E56 ${proj(studio)}: kare ${JSON.stringify(result.frames)}; lit oranlar ${JSON.stringify(Object.fromEntries(Object.entries(result).filter(([k]) => /\./.test(k) && k !== 'frames')))}; glif öbeği ${result.glyphRuns}`);
    recordMetric(`${proj(studio)}.e56`, result);
    await s.shot('e56-tam-arayuz', 'control');
  });
});

test.describe('E70 çizgi + metin + bağlantı kaydet → aç', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E70 line + text + bağlantı kaydet → yeni → aç → kaydet: kanonik bayt aynı, çizim geri gelir', async ({ studio }) => {
    const dir = mkdtempSync(join(tmpdir(), 'studio-e2e-obj-'));
    try {
      const s = await openUi(studio);
      const line = await s.api.addNode('line', { x: 0, y: -0.4, length: 1.5, waves: 3, amplitude: 0.15, thickness: 0.03, color: '#33aaff' });
      const text = await s.api.addNode('text', { text: O.turkishGlyphs, size: 0.25, y: 0.4, font: 'dmmono' });
      const lfo = await s.api.addNode('lfo');
      await s.api.setParam(lfo, 'rate', 0.5);
      await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: line, param: 'x' }, map: { range: [-0.5, 0.5], smooth: 0, curve: 'linear', invert: false } });
      const before = await s.api.state();
      const lit0 = litCentroid(await readStable(s, 'projector')).n;
      expect(lit0, 'kaydetmeden önce çizim var (pozitif kontrol)').toBeGreaterThan(0);

      const saveTo = async (path) => {
        if (studio.isElectron) {
          await queueSave(s.electron.app, path);
          expect((await s.api.saveProjectAs()).ok).toBe(true);
        } else {
          const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
          await dl.saveAs(path);
        }
        return readFileSync(path, 'utf8');
      };
      const file1 = join(dir, 'nesne.studyo');
      const file2 = join(dir, 'nesne-2.studyo');
      const text1 = await saveTo(file1);
      expect((await s.api.newProject()).ok, 'Yeni (kaydedilmiş proje: onay sorulmaz)').toBe(true);
      expect(Object.keys((await s.api.state()).nodes)).toHaveLength(0);
      if (studio.isElectron) {
        await queueOpen(s.electron.app, file1);
        expect((await s.api.openProject()).ok).toBe(true);
      } else {
        const fc = s.page.waitForEvent('filechooser');
        const open = s.api.openProject();
        await (await fc).setFiles(file1);
        expect((await open).ok).toBe(true);
      }
      await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { timeout: 5000 }).toBe(3);
      const after = await s.api.state();
      expect(after.nodes, 'düğümler derin eşit').toEqual(before.nodes);
      expect(after.connections, 'bağlantı derin eşit').toEqual(before.connections);
      expect(await saveTo(file2), 'kanonik bayt aynı (kaydet → aç → kaydet)').toBe(text1);
      expect(litCentroid(await readStable(s, 'projector')).n, 'açılan projede çizim geri geldi').toBeGreaterThan(0);
      // Outliner yalnız nesneleri listeler (sinyal düğümü LFO şeritte): iki satır, üstteki (metin) önce
      expect(await uiOf(s).rowIds(), 'Outliner: nesneler, üstteki önce').toEqual([text, line]);
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});
