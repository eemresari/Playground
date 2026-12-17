// F6a nesne e2e'si (T8b): E56 ekle → görünür (K1, K13), E57 Inspector değişikliği çıktıyı değiştirir (K2), E58 geri al
// (K3), E70 çizgi + metin + bağlantı kaydet → aç (K17). DOM üzerinden kullanıcı yolu (Kütüphane, Outliner, Inspector);
// okuma window.studio.test. Eşikler e2e.config.js `ui` / `objects`. chromium + electron.
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { stats, worldRect, cornerPatches } from './helpers/pixels.js';
import { ADD_CLICK_SRC, pixelAt, cellsLit, framesUntilLit, litCentroid, litColumnRuns, litInRegion, ribbonRegion } from './helpers/ui.js';
import { openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { queueOpen, queueSave } from './helpers/electron.js';
import { textConfig } from '../../src/operators/text/config.js';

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

    // F18b K21-K23: lirik metin (sahte sağlayıcı): kelime kelime belirme, sabit yerleşim kutusu, kurulum sayacı, perf
    if (!studio.isElectron) await test.step('K22 text source=satir reveal=kelime maxWords=3: glif 0 → n, bounds sabit, Kurulum satırda +0; sarkiSanatci; K23 fps/updateMs; K21 köşe siyah', async () => {
      const L = e2e.lyrics;
      const lrc = readFileSync(L.lrc, 'utf8');
      const meta = JSON.parse(readFileSync(L.json, 'utf8'));
      await s.api.setParam(tid, 'text', 'Merhaba');
      await s.api.setParam(tid, 'font', 'manrope');
      await s.api.setParam(tid, 'size', 0.2);
      await s.api.setParam(tid, 'maxWords', 3);
      await s.api.setParam(tid, 'source', 'satir');
      await s.api.setParam(tid, 'reveal', 'kelime');
      await s.api.frames(3);
      await s.page.evaluate(({ track, lrc }) => window.studio.test.lyrics.play({ track, lrc, startAtMs: 0 }), { track: meta.track, lrc });
      const samples = await s.page.evaluate(([id, ms]) => new Promise((res) => {
        const out = [];
        const t0 = performance.now();
        let last = t0;
        const tick = (now) => {
          const h = window.studio.test;
          const f = h.lyrics.frame();
          const info = h.instanceInfo(id);
          const g = (l) => Number(info?.stats?.find((r) => r.label === l)?.value);
          out.push({ line: f ? f.lineIndex : -1, glyphs: g('Glif'), total: g('Toplam glif'), builds: g('Kurulum'), w: info?.bounds?.w, h: info?.bounds?.h, dt: now - last });
          last = now;
          if (now - t0 < ms) requestAnimationFrame(tick); else res(out);
        };
        requestAnimationFrame(tick);
      }), [tid, 7000]);
      await s.shot('k22-lirik-metin', 'projector');
      const dts = samples.map((x) => x.dt).slice(5).sort((p, q) => p - q);
      const fps = 1000 / (dts.reduce((p, q) => p + q, 0) / dts.length);
      const p95 = dts[Math.floor(dts.length * 0.95)];
      const sig = await s.page.evaluate(() => window.studio.test.signalStats());
      let checked = 0;
      for (const ln of [...new Set(samples.map((x) => x.line))].filter((i) => i >= 0)) {
        if (!samples.some((x) => x.line === ln + 1)) continue; // pencere sonunda kesilen satır sayılmaz
        const rows = samples.filter((x) => x.line === ln && x.total > 0);
        if (rows.length < 5) continue;
        checked++;
        const first = rows[0], last = rows.at(-1);
        expect(first.glyphs, `satır ${ln} başı glif`).toBeLessThan(first.total);
        expect(last.glyphs, `satır ${ln} sonu glif = toplam`).toBe(last.total);
        expect(rows.some((x) => x.glyphs > 0 && x.glyphs < x.total), `satır ${ln} ortası 0 < glif < toplam`).toBe(true);
        expect(new Set(rows.map((x) => `${x.w}x${x.h}`)).size, `satır ${ln} bounds sabit`).toBe(1);
        expect(new Set(rows.map((x) => x.builds)).size, `satır ${ln} içinde Kurulum artmaz`).toBe(1);
      }
      expect(checked, 'örneklenen tam satır sayısı').toBeGreaterThanOrEqual(2);
      const buildsSeq = samples.filter((x) => x.line >= 0).map((x) => x.builds);
      const lineChanges = samples.filter((x, i, a) => i > 0 && x.line !== a[i - 1].line && x.line >= 0 && a[i - 1].line >= 0).length;
      expect(buildsSeq.at(-1) - buildsSeq[0], 'satır değişimi başına Kurulum +1').toBe(lineChanges);
      // kare süresi (K23) ve köşe siyah (K21)
      expect(fps, `fps ${fps.toFixed(1)}`).toBeGreaterThanOrEqual(30);
      expect(sig.updateMs, 'updateMs ≤ budgetMs').toBeLessThanOrEqual(sig.budgetMs);
      expect(cornerMax(await readStable(s, 'projector', 3)), 'projektör köşe yamaları saf siyah').toBe(0);
      console.log(`[e2e] K22 chromium: ${checked} satır, ${lineChanges} geçiş, ${fps.toFixed(1)} fps, kare p95 ${p95.toFixed(1)} ms, updateMs ${sig.updateMs}, bütçe ${sig.budgetMs}`);
      // şarkı · sanatçı
      await s.api.setParam(tid, 'source', 'sarkiSanatci');
      await s.api.setParam(tid, 'reveal', 'tum');
      await s.api.frames(10);
      await expect.poll(async () => {
        const i = await s.page.evaluate((id) => window.studio.test.instanceInfo(id), tid);
        return Number(i.stats.find((r) => r.label === 'Toplam glif').value);
      }, { timeout: 5000, message: 'sarkiSanatci toplam glif' }).toBe([...`${meta.track.name} · ${meta.track.artist}`].filter((c) => c !== ' ').length);
      await s.page.evaluate(() => window.studio.test.lyrics.stop());
    });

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

      // --- F15c2 T15 (ADR-0037): palet operatörü K8 tek örnek, K9 çekme + tek ⌘Z, K10 piksel, Inspector Palet ▾ ---------------
      if (!studio.isElectron) await test.step('F15c2 palet: K8, K9, K10, Inspector', async () => {
        const ui = uiOf(s);
        const SHOT = '/private/tmp/claude-501/-Users-emresari-Documents-GitHub-Playground-studio/518138fa-1bff-4538-8848-e2d255239fcc/scratchpad';
        const selectFx = (id) => s.page.getByRole("listbox", { name: "Çıktı efektleri" }).locator(`[role=option][data-node-id="${id}"]`).click();
        const near = (a, b, tol, msg) => { for (let i = 0; i < 3; i++) expect(Math.abs(a[i] - b[i]), `${msg}: kanal ${i} ${JSON.stringify(a)} ≈ ${JSON.stringify(b)} ±${tol}`).toBeLessThanOrEqual(tol); };
        const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
        const count = async () => { const st = await s.api.state(); return { n: Object.keys(st.nodes).length, c: Object.keys(st.connections).length }; };
        const pal = async () => Object.entries((await s.api.state()).nodes).find(([, n]) => n.type === 'palet')?.[0];
        expect((await s.api.newProject()).ok, 'Yeni').toBe(true);
        const a = await s.api.addNode('shape', { x: -0.5, y: 0, width: 0.4, height: 0.4, color: '#ff0000' });
        const b = await s.api.addNode('shape', { x: 0, y: 0, width: 0.4, height: 0.4, color: '#ff0000' });
        const base = await count();
        // K9: palet ekle → iki bağ (c1, c2), tek ⌘Z geri alır, ⇧⌘Z getirir
        const pid = await ui.addFromLibrary('palet');
        let st = await s.api.state();
        expect(st.nodes[pid].type, 'palet eklendi').toBe('palet');
        expect(st.nodes[pid].kind, 'kind fx').toBe('fx');
        expect(st.nodes[pid].params.count, 'count varsayılan 5').toBe(5);
        const pc = Object.values(st.connections).filter((c) => c.kind === 'palette');
        expect(pc.length, 'K9 palette bağı = 2').toBe(2);
        expect(pc.map((c) => `${c.to.node}:${c.to.param}:${c.from.output}`).sort(), 'K9 yuvalar c1, c2').toEqual([`${a}:color:c1`, `${b}:color:c2`].sort());
        expect(await count(), 'palet + 2 bağ').toEqual({ n: base.n + 1, c: base.c + 2 });
        await ui.undo();
        expect(await count(), 'K9 tek ⌘Z: palet + bağlar gitti').toEqual(base);
        await ui.redo();
        expect(await count(), 'K9 ⇧⌘Z geri getirdi').toEqual({ n: base.n + 1, c: base.c + 2 });
        const pid2 = await pal();
        // sonradan eklenen nesne bağlanmaz
        const c3 = await s.api.addNode('shape', { x: 0.5, y: 0, width: 0.4, height: 0.4, color: '#ff0000' });
        expect(Object.values((await s.api.state()).connections).filter((c) => c.to.node === c3), 'K9 sonradan eklenen bağlanmadı').toHaveLength(0);
        // K8: ikinci palet reddedilir, kart aria-disabled
        const n8 = await count();
        const r2 = await s.api.dispatch({ type: 'node.add', operator: 'palet' });
        expect(r2.ok, 'K8 ikinci palet reddedildi').toBe(false);
        expect(JSON.stringify(r2), 'K8 single-instance iletisi').toMatch(/single-instance|Sahnede zaten bir palet var\./);
        expect(await count(), 'K8 düğüm sayısı değişmedi').toEqual(n8);
        await (await ui.openLibrary()).fill('palet');
        await expect(s.page.locator('[role=option][data-operator="palet"]').first(), 'K8 kart aria-disabled').toHaveAttribute('aria-disabled', 'true');
        await s.page.locator('[role=option][data-operator="palet"]').first().click({ force: true });
        await expect(s.page.getByRole('button', { name: /Sahneye ekle/ }).first(), 'K8 Sahneye ekle devre dışı').toBeDisabled();
        await (await ui.openLibrary()).fill('');
        // K10 piksel: yalnız b (c2) kalsın
        await s.api.removeNode(a); await s.api.removeNode(c3);
        const c2 = (await s.api.state()).nodes[pid2].params.c2;
        const px = async () => pixelAt(await readStable(s, 'preview', 4), 0.5, 0.5);
        near(await px(), rgb(c2), 3, `K10 merkez = palet c2 ${c2}`);
        await s.api.setParam(pid2, 'c2', '#12ab34');
        near(await px(), rgb('#12ab34'), 3, 'K10 c2 değişti → piksel');
        await s.api.setParam(pid2, 'c2', c2);
        // Inspector görüntüleri + taşma: palet seçili
        const overflow = () => s.page.locator('.st-inspector-body').first().evaluate((e) => ({ sw: Math.max(e.scrollWidth, e.closest('.st-inspector').scrollWidth), cw: e.closest('.st-inspector').clientWidth }));
        await selectFx(pid2);
        await expect(s.page.locator('.st-palstrip'), 'palet şeridi').toBeVisible();
        let ov = await overflow();
        expect(ov.sw, `palet seçili: taşma yok (${ov.sw} ≤ ${ov.cw})`).toBeLessThanOrEqual(ov.cw);
        await s.page.screenshot({ path: `${SHOT}/f15c2-palet.png` });
        // bağlı satır
        await ui.select(b);
        await expect(ui.param('color').locator('.st-palchip'), 'bağlı satır çipi').toContainText('Palet 2');
        ov = await overflow();
        expect(ov.sw, `bağlı satır: taşma yok (${ov.sw} ≤ ${ov.cw})`).toBeLessThanOrEqual(ov.cw);
        await s.page.screenshot({ path: `${SHOT}/f15c2-bagli.png` });
        // UI: bağsız renk satırı (c3 eklenmişti ama silindi) → yeni shape'i Palet ▾ ile Palet 3'e bağla
        const d = await s.api.addNode('shape', { x: 0.5, y: 0, width: 0.4, height: 0.4, color: '#ff0000' });
        await ui.select(d);
        const row = ui.param('color');
        await row.hover();
        await row.getByRole('button', { name: /için palete bağla/ }).click();
        await s.page.getByRole('menuitem').filter({ hasText: 'Palet 3' }).click();
        await expect(row.locator('.st-palchip'), 'Palet 3 çipi').toContainText('Palet 3');
        await expect(row.locator('input[type="color"]').first(), 'bağlıyken taban devre dışı').toBeDisabled();
        await row.hover();
        await row.getByRole('button', { name: /palet bağını kaldır/ }).click();
        await expect(row.locator('input[type="color"]').first(), 'Bağı kaldır: taban seçici geri').toBeEnabled();
        // paleti sil → b taban rengine (#ff0000) döner
        await selectFx(pid2);
        await ui.removeSelected();
        await expect.poll(async () => await pal(), { message: 'palet silindi' }).toBeUndefined();
        expect(Object.values((await s.api.state()).connections).filter((c) => c.kind === 'palette'), 'palet bağları gitti').toHaveLength(0);
        near(await px(), [255, 0, 0], 3, 'K10 palet silindi → taban kırmızı');
      });
    } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    }
  });
});

test.describe('E-FONT yazı tipi kütüphanesi', () => {
  // Atlaslar seçilince yüklenir (yalnız varsayılan + config.assets.preloadFonts önceden): her font sahnede bir satır,
  // her satır bandında lit piksel; ilk kurulumda yanlış font görünmez, yüklenince çizilir.
  test('E-FONT her yazı tipi seçilince yüklenir ve Türkçe metni çizer', async ({ studio }) => {
    test.skip(studio.isElectron, 'atlas yükleme yolu tarayıcıyla aynı');
    const s = await openUi(studio);
    const keys = Object.keys(textConfig.fonts);
    const step = 1.8 / keys.length;
    const size = step * 0.8;
    const rows = [];
    for (const [i, key] of keys.entries()) {
      const y = 0.9 - step / 2 - i * step;
      await s.api.addNode('text', { text: `${textConfig.fonts[key].label} ĞŞİ 1984`, font: key, size, y, x: -1.6, align: 'left' });
      rows.push({ key, y });
    }
    const band = (y) => ({ x0: 0, x1: 1, y0: (1 - (y + size / 2)) / 2, y1: (1 - (y - size / 2)) / 2 });
    let img;
    await expect.poll(async () => {
      img = await readStable(s, 'projector', 3);
      return rows.filter((r) => stats(img, band(r.y), e2e.thresholds.litLevel).above === 0).map((r) => r.key);
    }, { timeout: 10000, message: 'çizilmeyen yazı tipleri' }).toEqual([]);
    await s.shot('e-font-kutuphane', 'projector'); // satırlar köşelere uzanır: köşe-siyah kontrolü burada anlamsız
  });
});
