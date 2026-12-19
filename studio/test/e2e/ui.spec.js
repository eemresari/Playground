// F6a arayüz e2e'si (T8b): E59 coalesce (K4), E60 Outliner (K5), E61 klavye odağı (K6), E62 "+ Bağla" (K7, K8),
// E63 sinyal şeridi (K9), E64 paneller/düzen (K10), E65 tasarım uyumu (K11), E66 çevrimdışı (K12), E67 kaydedilmemiş
// değişiklik (K14, tarayıcı yolu; Electron'da electron/ui.spec.js), E68 yüz koruma tam arayüzle (K15), E69 bütçe (K16),
// E71 test kancaları paketsiz (K18). DOM üzerinden kullanıcı yolu; okuma window.studio.test. chromium + electron.
import { existsSync, readFileSync, readdirSync, copyFileSync } from 'node:fs';
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { worldEllipse } from './helpers/pixels.js';
import { readOut, pollOut, round } from './helpers/scene.js';
import { blackCheck, parseRgb } from './helpers/ui.js';
import { litMeanLinear, openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { dominantFrequency } from './helpers/series.js';
import { recordFrames, framesUntil } from './helpers/signals.js';
import { recordMetric } from './helpers/metrics.js';

const U = e2e.ui;
const O = e2e.objects;
async function dialogRemove(s, T) {
  await s.page.getByRole('button', { name: T.remove, exact: true }).click();
}
const proj = (studio) => (studio.isElectron ? 'electron' : 'chromium');

// =====================================================================================================================
test.describe('E62 "+ Bağla"', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E62 LFO 2 Hz → Konum X: 2,00 ± 0,10 Hz, bağlı satır rengi, çip, düzenle (setMap), kaldır ≤ 1 kare, geri al; döngü/kendisi menüde yok', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const T = U.bindText;

    // --- K8: bağlanamaz parametrede "+ Bağla" yok -------------------------------------------------------------------
    const shape = await ui.addFromLibrary(O.names.shape);
    expect(await ui.hasBindButton('Konum X'), 'sayı parametresinde "+ Bağla" var').toBe(true);
    expect(await ui.hasBindButton('Biçim'), 'enum (form) "+ Bağla" yok').toBe(false);
    expect(await ui.hasBindButton('Renk'), 'renk "+ Bağla" var (F15c, ADR-0037)').toBe(true);
    const textNode = await ui.addFromLibrary(O.names.text);
    expect(await ui.hasBindButton('Metin'), 'metin "+ Bağla" yok').toBe(false);
    expect(await ui.hasBindButton('Renk'), 'metin rengi "+ Bağla" var (F15c)').toBe(true);
    await s.api.removeNode(textNode);
    await ui.select(O.names.shape);

    // --- F14c C1/C2: alan-kaydırıcı (28 px satır, göreli sürükleme, eşik, yazma, klavye) + bağsız "Bağla" görünürlüğü -----
    await test.step('alan-kaydırıcı: satır 28 px, göreli sürükleme, eşik, çift tık yazma, Shift+ok; Bağla yalnız hover/odakta', async () => {
      const page = s.page;
      const row = ui.param('x');
      const track = row.locator('.st-track');
      const rb = await track.boundingBox(); // .st-param bağ satırını da içerir; 28 px sözleşmesi .st-track'in
      expect(Math.abs(rb.height - 28), `bağsız satır (track) yüksekliği ${rb.height}`).toBeLessThanOrEqual(1);
      const sl = ui.slider('Konum X');
      const lo = await sl.min();
      const hi = await sl.max();
      const range = hi - lo;
      const mid = lo + range / 2;
      const setMid = async () => { await s.api.setParam(shape, 'x', mid); await expect.poll(() => sl.value()).toBeCloseTo(mid, 6); };
      const press = async (fx, dx, moves = 20) => {
        await track.scrollIntoViewIfNeeded();
        const b = await track.boundingBox();
        const x = b.x + b.width * fx;
        const y = b.y + b.height / 2;
        await page.mouse.move(x, y);
        await page.mouse.down();
        for (let i = 1; i <= moves; i++) await page.mouse.move(x + (dx * i) / moves, y);
        await page.mouse.up();
        return b.width;
      };
      // sol / orta / sağ noktadan +60 px: Δ = 60/genişlik × aralık (±1 adım ≈ aralık/100 + pay)
      for (const fx of [0.1, 0.5, 0.85]) {
        await setMid();
        const h0 = await ui.history();
        const w = await press(fx, 60);
        const d = (await sl.value()) - mid;
        const want = (60 / w) * range;
        console.log(`[e2e] alan-kaydırıcı fx=${fx}: Δ=${d.toFixed(4)} beklenen ${want.toFixed(4)} (aralık ${range}, genişlik ${w.toFixed(0)})`);
        expect(d, `+60 px sürükleme değeri artırır (fx=${fx})`).toBeGreaterThan(0);
        expect(Math.abs(d - want), `Δ ≈ 60/genişlik × aralık (fx=${fx})`).toBeLessThanOrEqual(range / 100 + 1e-6);
        expect((await ui.history()).undo - h0.undo, `tek sürükleme = tek geri al adımı (fx=${fx})`).toBe(1);
      }
      // eşik: ≤ 2 px hareket değer değiştirmez, geçmiş artmaz
      await setMid();
      const hT = await ui.history();
      await press(0.5, 2, 2);
      expect(await sl.value(), '≤ 2 px hareket değeri değiştirmez').toBeCloseTo(mid, 6);
      expect((await ui.history()).undo, '≤ 2 px hareket geri al adımı eklemez').toBe(hT.undo);
      // çift tık satırın herhangi yerinde yazma kutusu; Esc vazgeçer, Enter uygular
      const box = () => page.getByRole('textbox', { name: 'Konum X değeri', exact: true });
      await track.dblclick({ position: { x: Math.round(rb.width * 0.3), y: 14 } });
      await expect(box(), 'çift tık yazma kutusunu açar').toBeVisible();
      await box().fill(String(lo));
      await page.keyboard.press('Escape');
      await expect(box(), 'Esc yazma kutusunu kapatır').toHaveCount(0);
      expect(await sl.value(), 'Esc değeri değiştirmez').toBeCloseTo(mid, 6);
      await track.dblclick({ position: { x: Math.round(rb.width * 0.6), y: 14 } });
      await expect(box()).toBeVisible();
      const typed = mid + range / 4;
      await box().fill(String(typed));
      await page.keyboard.press('Enter');
      await expect(box(), 'Enter yazma kutusunu kapatır').toHaveCount(0);
      expect(await sl.value(), 'Enter değeri uygular').toBeCloseTo(typed, 3);
      // klavye: ok 1 adım, Shift+ok 10 adım
      await setMid();
      await sl.press('ArrowRight');
      const d1 = (await sl.value()) - mid;
      await setMid();
      await sl.press('Shift+ArrowRight');
      const d10 = (await sl.value()) - mid;
      expect(d1, 'ok 1 adım artırır').toBeGreaterThan(0);
      expect(d10 / d1, `Shift+ok = 10 adım (d1=${d1}, d10=${d10})`).toBeCloseTo(10, 1);
      await setMid();
      // "Bağla": normalde görünmez (opacity 0), hover ve odakta görünür; metin "Bağla"
      const bind = row.locator('button.st-bind');
      await expect(bind, 'görünen metin Bağla').toHaveText(U.bindText.open);
      await page.mouse.move(5, 5);
      await sl.locator.blur();
      await expect.poll(async () => Number(await bind.evaluate((e) => getComputedStyle(e).opacity)), { message: 'bağsız Bağla normalde görünmez' }).toBe(0);
      await row.hover({ position: { x: 20, y: 14 } });
      await expect.poll(async () => Number(await bind.evaluate((e) => getComputedStyle(e).opacity)), { message: 'hover ile Bağla görünür' }).toBeGreaterThan(0.5);
      await page.mouse.move(5, 5);
      await bind.focus();
      await expect.poll(async () => Number(await bind.evaluate((e) => getComputedStyle(e).opacity)), { message: 'odakta Bağla görünür' }).toBeGreaterThan(0.5);
      await bind.evaluate((e) => e.blur());
    });

    // --- K8: sinyal yokken menü -------------------------------------------------------------------------------------
    const dlg = await ui.openBind('Konum X');
    await expect(dlg.getByText(T.noSignal, { exact: true })).toBeVisible();
    await expect(dlg.getByRole('button', { name: T.addLfo, exact: true })).toBeVisible();
    await expect(dlg.getByRole('button', { name: T.addAudio, exact: true })).toBeVisible();

    // --- LFO ekle (menüden); seçim değişmez -----------------------------------------------------------------------------
    await dlg.getByRole('button', { name: T.addLfo, exact: true }).click();
    const lfo = Object.values((await s.api.state()).nodes).find((n) => n.type === 'lfo')?.id;
    expect(lfo, 'menüden LFO eklendi').toBeTruthy();
    expect(await ui.hooks.selection(), 'LFO eklemek seçimi değiştirmez').toBe(shape);
    await expect(ui.bindChip('Değer')).toBeVisible();
    // varsayılan eşleme: Yumuşatma 0, Doğrusal
    await expect(dlg.getByLabel(T.smooth, { exact: true })).toHaveValue('0');
    await expect(dlg.getByLabel(T.curve, { exact: true })).toHaveValue('linear');
    const h0 = (await ui.history()).undo;
    const before0 = Object.keys((await s.api.state()).connections);
    await ui.bindChip('Değer').click();
    await expect(ui.bindChip('Değer')).toHaveAttribute('aria-pressed', 'true');
    await expect(dlg, 'çip tıklaması menüyü kapatmaz').toBeVisible();
    const connId = await (async () => {
      for (let k = 0; k < 40; k++) {
        const now = Object.keys((await s.api.state()).connections).find((c) => !before0.includes(c));
        if (now) return now;
        await s.page.waitForTimeout(50);
      }
      return undefined;
    })();
    expect((await ui.history()).undo - h0, 'çip tıklaması ≤ 1 komut (K5)').toBe(1);
    await test.step('K5 diyalog düğmeleri: yalnız Kapat + Bağı kaldır; Bağla/Uygula/Vazgeç yok', async () => {
      await expect(dlg.getByRole('button', { name: 'Kapat', exact: true })).toHaveCount(1);
      await expect(dlg.getByRole('button', { name: T.remove, exact: true })).toHaveCount(1);
      for (const n of ['Bağla', 'Uygula', 'Vazgeç']) await expect(dlg.getByRole('button', { name: n, exact: true }), `diyalogda "${n}" yok`).toHaveCount(0);
    });
    await ui.closeBind();
    expect(connId, 'Bağla → bağlantı').toBeTruthy();
    const conn = (await s.api.state()).connections[connId];
    expect(conn.map.smooth).toBe(0);
    expect(conn.map.curve).toBe('linear');
    expect(conn.to).toEqual({ node: shape, param: 'x' });

    // --- LFO hızı 2 Hz (strip çipi → Inspector → Hız) ----------------------------------------------------------------------
    await s.page.locator('.signal-chip').first().click();
    expect(await ui.hooks.selection(), 'şerit çipi LFO\'yu seçer').toBe(lfo);
    await ui.slider('Hız').type(String(U.bind.hz));
    expect((await s.api.state()).nodes[lfo].params.rate, 'LFO hızı Inspector ile 2 Hz').toBe(U.bind.hz);
    await ui.select(shape);

    // çözülmüş x serisi 2,00 ± 0,10 Hz
    const rec = await recordFrames(s, `(st) => st.test.resolved(${JSON.stringify(shape)})?.x`, { ms: e2e.signals.windowMs, warmupMs: 500 });
    const dom = dominantFrequency(rec.times, rec.values);
    console.log(`[e2e] E62 ${proj(studio)}: baskın ${dom.hz.toFixed(2)} Hz, örnek ${rec.values.length}`);
    expect(Math.abs(dom.hz - U.bind.hz), `çözülmüş x baskın frekansı ${dom.hz.toFixed(3)} Hz`).toBeLessThanOrEqual(U.bind.hzTol);

    // --- bağlı satır: dolgu rengi, çip -------------------------------------------------------------------------------------
    const row = ui.param('x');
    const fill = await ui.style(row.locator('.fill').first(), ['background-color']);
    expect(parseRgb(fill['background-color']), `bağlı satır dolgusu --signal-fill (${fill['background-color']})`).toEqual(parseRgb(U.bind.lfoColor));
    await expect(ui.bindChipOf('x')).toContainText(U.bind.sourceLabel);
    await test.step('bağlı kutu: etiket "LFO, değer", satır 28 px', async () => {
      await expect(row.locator('.st-bindbox-chip'), 'bağlı kutu etiketi').toHaveText(/^LFO, değer$/i);
      await expect(row.locator('.st-bindrange')).toHaveCount(1);
      await expect(row.locator('.st-bind-desc')).toHaveCount(1);
      const sb = await row.locator('.st-track').boundingBox();
      expect(Math.abs(sb.height - 28), `bağlı satır (track) yüksekliği ${sb.height}`).toBeLessThanOrEqual(1);
    });

    // --- düzenle → setMap (yumuşatma 200 ms → smooth 0,2) -------------------------------------------------------------------
    const ed = await ui.openBindEdit('x');
    await expect(ed.getByRole('button', { name: T.remove, exact: true })).toBeVisible();
    const smoothBox = ed.getByLabel(T.smooth, { exact: true });
    const smoothNow = async () => (await s.api.state()).connections[connId].map.smooth;
    const hS = (await ui.history()).undo;
    for (const v of ['100', '150', '300', '250', String(U.bind.smoothMs)]) await smoothBox.fill(v);
    await expect.poll(smoothNow, { message: 'yumuşatma 200 ms → smooth 0,2 (menü açıkken hemen)' }).toBeCloseTo(U.bind.smoothExpect, 6);
    await expect(ed, 'alan düzenlemesi menüyü kapatmaz').toBeVisible();
    expect((await ui.history()).undo - hS, 'K6: aynı alanda 5 yazım = 1 geri al adımı').toBe(1);
    await test.step('K6/K10/K11 kazanç: ikinci alan +1 adım, ×2 özeti, aralık dışı → hata, store aynı', async () => {
      const gainBox = ed.getByLabel(T.gain, { exact: true });
      const h1 = (await ui.history()).undo;
      await gainBox.fill('2');
      await expect.poll(async () => (await s.api.state()).connections[connId].map.gain, { message: 'Kazanç 2 hemen setMap' }).toBe(2);
      expect((await ui.history()).undo - h1, 'K6: farklı alan = +1 adım (toplam 2)').toBe(1);
      await expect(ui.param('x').locator('.st-bind-desc'), 'K11: kazanç 2 → "×2" ile başlar').toHaveText(/^×2/);
      for (const bad of ['0.1', '9']) {
        await gainBox.fill(bad);
        await expect(ed.getByRole('alert'), `Kazanç ${bad} → hata satırı`).toBeVisible();
        expect((await s.api.state()).connections[connId].map.gain, `Kazanç ${bad}: store aynı`).toBe(2);
      }
      await gainBox.fill('1');
      await expect.poll(async () => (await s.api.state()).connections[connId].map.gain ?? 1).toBe(1);
    });
    await test.step('K13 menü yatay taşma yok (geçerli genişlik ve 300 px), alan etiketleri, aria-pressed', async () => {
      const over = () => ed.evaluate((e) => ({ sw: e.scrollWidth, cw: e.clientWidth }));
      const o1 = await over();
      expect(o1.sw, `menü taşma yok (${o1.sw} ≤ ${o1.cw})`).toBeLessThanOrEqual(o1.cw);
      await s.page.evaluate(() => { const i = document.querySelector('.st-inspector'); if (i) { i.dataset.w = i.style.width; i.style.width = '300px'; i.style.minWidth = '0'; i.style.maxWidth = '300px'; } });
      const o2 = await over();
      console.log(`[e2e] K13 dar menü scrollWidth ${o2.sw} clientWidth ${o2.cw}`);
      expect(o2.sw, `300 px: menü taşma yok (${o2.sw} ≤ ${o2.cw})`).toBeLessThanOrEqual(o2.cw);
      await s.page.evaluate(() => { const i = document.querySelector('.st-inspector'); if (i) { i.style.width = i.dataset.w ?? ''; i.style.minWidth = ''; i.style.maxWidth = ''; } });
      const pressed = await ed.locator('[aria-pressed="true"]').count();
      expect(pressed, 'tek seçili kaynak çipi aria-pressed=true').toBe(1);
      if (!studio.isElectron) await s.page.screenshot({ path: 'test-results/f17-bag-menusu.png' });
    });
    await ui.closeBind();

    // --- "Bağı kaldır" → ≤ 1 karede taban ---------------------------------------------------------------------------------------
    await ui.openBindEdit('x');
    const rm = await framesUntil(
      s,
      `() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent === ${JSON.stringify(T.remove)}); if (!b) throw new Error('Bağı kaldır düğmesi yok'); b.click(); }`,
      `(st) => { const r = st.test.resolved(${JSON.stringify(shape)}); return (r ? r.x : st.store.state.nodes[${JSON.stringify(shape)}].params.x) === st.store.state.nodes[${JSON.stringify(shape)}].params.x; }`,
    );
    expect(rm.ok, 'kaldırınca çözülmüş değer tabana döndü').toBe(true);
    expect(rm.frames, `bağı kaldır → ≤ ${U.bind.unbindFrames} kare`).toBeLessThanOrEqual(U.bind.unbindFrames);
    expect(Object.keys((await s.api.state()).connections), 'bağlantı kalktı').not.toContain(connId);
    // geri al → yeniden bağlı
    await ui.undo();
    expect(Object.keys((await s.api.state()).connections), 'geri al bağlantıyı getirir').toContain(connId);
    await expect(ui.bindChipOf('x')).toContainText(U.bind.sourceLabel);

    // --- F17 K7: kaynak değiştirme (LFO → ses Bas), tek ⌘Z geri alır; değişimde "+ Bağla" yanıp sönmez ------------------------------
    await test.step('K7 kaynak değiştir: LFO → Bas, map aynen, tek ⌘Z eskiyi getirir, + Bağla görünmez (≥30 kare)', async () => {
      const audio = await s.api.addNode('audio');
      await ui.select(shape);
      const old = (await s.api.state()).connections[connId];
      const h = (await ui.history()).undo;
      await ui.openBindEdit('x');
      await s.page.evaluate(() => {
        window.__bindSeen = { frames: 0, shown: 0, stop: false };
        const tick = () => {
          const q = window.__bindSeen;
          q.frames++;
          if (document.querySelector('[data-param="x"] button.st-bind')) q.shown++;
          if (!q.stop) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      await ui.bindChip('Bas').click();
      await expect.poll(async () => s.page.evaluate(() => window.__bindSeen.frames), { message: '≥30 kare örneklendi' }).toBeGreaterThanOrEqual(30);
      const seen = await s.page.evaluate(() => { window.__bindSeen.stop = true; return window.__bindSeen; });
      expect(seen.shown, `değişim sırasında satırda "+ Bağla" görünmedi (${seen.shown}/${seen.frames} kare)`).toBe(0);
      const st1 = (await s.api.state()).connections;
      expect(st1[connId], 'eski kimlik yok').toBeUndefined();
      const nw = Object.values(st1).find((c) => c.to.node === shape && c.to.param === 'x');
      expect(nw.from.node, 'yeni kaynak ses').toBe(audio);
      expect(nw.map, 'map aynen').toEqual(old.map);
      expect((await ui.history()).undo - h, 'tek geri al adımı').toBe(1);
      await ui.closeBind();
      await ui.undo();
      const st2 = (await s.api.state()).connections;
      expect(st2[connId]?.from, 'tek ⌘Z eski bağı (eski kimlik, eski from) getirir').toEqual(old.from);
      expect(Object.values(st2).filter((c) => c.to.node === shape && c.to.param === 'x').length).toBe(1);
      await ui.redo();
      await ui.undo();
      await s.api.removeNode(audio);
      await ui.select(shape);
    });

    // --- kendisi ve döngü yaratacak kaynak menüde yok ----------------------------------------------------------------------------
    const lfo2 = await s.api.addNode('lfo');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: lfo2, param: 'rate' } }); // lfo → lfo2.rate
    await s.page.locator('.signal-chip').first().click(); // ilk çip: lfo
    expect(await ui.hooks.selection()).toBe(lfo);
    const d2 = await ui.openBind('Hız');
    const names = await ui.bindCandidates();
    expect(names.filter((n) => n === 'Değer'), `LFO kendi hızına bağlanamaz, lfo2 (lfo'dan sürülüyor) döngü yaratır; menüdeki düğmeler: ${JSON.stringify(names)}`).toEqual([]);
    await expect(d2.getByText(T.noSignal, { exact: true })).toBeVisible();
    await ui.closeBind();

    // --- F15c K7: renk satırı bağı (ADR-0037): menü → bağlı kutu (çip + A/B seçici + şerit), taban devre dışı, kaldır/geri al ---
    await test.step('K7 renk bağı: Bağla menüsü, bağlı kutu, taban devre dışı, taşma yok, kaldır, ⌘Z', async () => {
      await ui.select(shape);
      const colorRow = ui.param('color');
      const base = colorRow.locator('input[type="color"]').first();
      await expect(base, 'bağsız: taban seçici etkin').toBeEnabled();
      const connsBefore = Object.keys((await s.api.state()).connections);
      const cid = await ui.bind('Renk', { output: 'Değer' });
      expect(cid, 'renk bağı kuruldu').toBeTruthy();
      const cc = (await s.api.state()).connections[cid];
      expect(cc.to, 'hedef color').toEqual({ node: shape, param: 'color' });
      const baseColor = (await s.api.state()).nodes[shape].params.color;
      expect(cc.map.colors, 'varsayılan colors [taban, beyaz (taban beyazsa alt renk)]').toEqual([baseColor, baseColor.toLowerCase() === '#ffffff' ? '#00c8ff' : '#ffffff']);
      await expect(colorRow.locator('.st-bindbox-chip'), 'kaynak çipi').toBeVisible();
      await expect(colorRow.locator('.st-bindcolors input[type="color"]'), 'iki uç seçici (A/B)').toHaveCount(2);
      await expect(colorRow.locator('.st-bindstrip'), 'önizleme şeridi').toHaveCount(1);
      await expect(base, 'bağlıyken taban seçici devre dışı').toBeDisabled();
      const ov = await s.page.locator('.st-inspector-body').first().evaluate((e) => ({ sw: Math.max(e.scrollWidth, e.closest('.st-inspector').scrollWidth), cw: e.closest('.st-inspector').clientWidth }));
      expect(ov.sw, `Inspector yatay taşma yok (scrollWidth ${ov.sw} ≤ clientWidth ${ov.cw})`).toBeLessThanOrEqual(ov.cw);
      if (!studio.isElectron) await s.page.screenshot({ path: '/private/tmp/claude-501/s/163673447379/scratchpad/f15c1-renk.png' });
      // bağı kaldır → taban seçici geri
      await ui.openBindEdit('color');
      await dialogRemove(s, T);
      expect(Object.keys((await s.api.state()).connections), 'bağ kalktı').not.toContain(cid);
      await expect(base, 'bağ kalkınca taban seçici etkin').toBeEnabled();
      // tek ⌘Z kaldırmayı geri alır, bir ⌘Z daha bağı kurmayı geri alır
      await ui.undo();
      expect(Object.keys((await s.api.state()).connections), 'tek ⌘Z bağı geri getirir').toContain(cid);
      await expect(base).toBeDisabled();
      await ui.undo();
      expect(Object.keys((await s.api.state()).connections), 'ikinci ⌘Z bağı kurmayı geri alır').toEqual(connsBefore);
      await expect(base).toBeEnabled();
    });
    await test.step('K12 Canlı: menü görünmez, + Bağla tıklanamaz', async () => {
      await s.page.evaluate(() => document.activeElement?.blur?.());
      await s.page.keyboard.press('Tab');
      await expect(s.page.locator('[data-scene-mode="1"]'), 'Canlı açık').toHaveCount(1);
      await expect(s.page.locator('.st-bindmenu'), 'Canlı: menü görünmez').toBeHidden();
      await expect(ui.bindButton('Konum Y'), 'Canlı: + Bağla görünmez').toBeHidden();
      await s.page.keyboard.press('Tab');
      await expect(s.page.locator('[data-scene-mode="1"]')).toHaveCount(0);
    });
    recordMetric(`${proj(studio)}.e62`, { hz: round(dom.hz, 3) });
  });
});

// =====================================================================================================================
test.describe('E67 kaydedilmemiş değişiklik (tarayıcı)', () => {
  test('E67 Yeni/Aç: kirliyken onay; Vazgeç durumu korur; Tamam boş proje; temizken ve geri alınca sorulmaz', async ({ studio }) => {
    test.skip(studio.isElectron, 'Electron yolu (yerel diyalog) electron/ui.spec.js');
    const s = await openUi(studio, { projector: false });
    const ui = uiOf(s);
    const seen = [];
    let answer = 'dismiss';
    s.page.on('dialog', async (d) => {
      seen.push({ type: d.type(), message: d.message() });
      if (answer === 'accept') await d.accept();
      else await d.dismiss();
    });
    // Kullanıcının gördüğü işaret: üst çubuktaki "•" (hidden özniteliği kalkınca görünür)
    const dirtyFlag = async () => ((await s.page.locator('.app-dirty').isVisible()) ? '1' : '0');

    expect(await dirtyFlag(), 'başlangıçta temiz').toBe('0');
    // "•" gecikmeli güncellenir (config.autosave.delayMs); Yeni/Aç öncesi onay kararı ise eşzamanlı check() ile verilir
    await s.api.newProject();
    expect(seen, 'temiz projede Yeni onay sormaz').toHaveLength(0);

    const id = await ui.addFromLibrary(O.names.shape);
    await expect.poll(dirtyFlag, { message: 'değişiklik sonrası kirli (•)', timeout: 5_000 }).toBe('1');
    const state = JSON.stringify(await s.api.state());
    const h = await ui.history();
    // Vazgeç
    const r1 = await s.api.newProject();
    expect(seen.map((d) => d.type), 'kirli projede Yeni onay sorar').toEqual(['confirm']);
    expect(seen[0].message, 'onay metni proje adını içerir').toContain((await s.api.state()).meta.name);
    expect(r1, 'Vazgeç → iptal').toMatchObject({ ok: false, canceled: true });
    expect(JSON.stringify(await s.api.state()), 'Vazgeç: durum aynı').toBe(state);
    expect(await ui.history(), 'Vazgeç: geçmiş aynı').toEqual(h);
    // Aç için de aynısı (dosya seçici açılmadan onay)
    seen.length = 0;
    expect(await s.api.openProject(), 'Aç: Vazgeç → iptal').toMatchObject({ ok: false, canceled: true });
    expect(seen.map((d) => d.type), 'kirli projede Aç onay sorar').toEqual(['confirm']);
    expect(JSON.stringify(await s.api.state())).toBe(state);
    // Tamam (discard) → boş proje
    answer = 'accept';
    seen.length = 0;
    expect((await s.api.newProject()).ok).toBe(true);
    expect(seen).toHaveLength(1);
    expect(Object.keys((await s.api.state()).nodes), 'Tamam → boş proje').toHaveLength(0);
    await expect.poll(dirtyFlag, { message: 'boş proje temiz' }).toBe('0');
    // temizken sorulmaz
    seen.length = 0;
    await s.api.newProject();
    expect(seen, 'değişiklik yokken onay sorulmaz').toHaveLength(0);
    // değişiklik → geri al (kaydedilmiş duruma dönüş) → sorulmaz
    await ui.addFromLibrary(O.names.shape);
    await expect.poll(dirtyFlag, { timeout: 5_000 }).toBe('1');
    await ui.undo();
    await expect.poll(dirtyFlag, { message: 'başlangıç durumuna geri alınca temiz' }).toBe('0');
    await s.api.newProject();
    expect(seen, 'kaydedilmiş duruma geri alınca onay sorulmaz').toHaveLength(0);
    expect(id).toBeTruthy();
  });
});

// =====================================================================================================================
test.describe('E68 yüz koruma tam arayüzle', () => {
  test.setTimeout(e2e.timeouts.electronTest);
  const EL = e2e.scenes.faceEllipse;
  const F = e2e.thresholds.face;

  /** Yüz elipsi çekirdeği / elips dışı: yalnız lit pikseller üzerinden ortalama lineer ışık oranı (kapsama farkından arınır). */
  const ratio = (img) => {
    const aspect = img.w / img.h;
    const core = litMeanLinear(img, worldEllipse(EL, aspect, F.coreScale));
    const outer = worldEllipse(EL, aspect, F.outsideScale);
    const outside = litMeanLinear(img, { x0: 0, y0: 0, x1: 1, y1: 1, inside: (x, y) => !outer.inside(x, y) });
    return { core, outside, ratio: outside.mean > 0 ? core.mean / outside.mean : NaN };
  };

  test('E68 yüzü örten beyaz Metin ve Çizgi: yüz/gövde ≤ 0,20; boş sahne projektör + önizleme saf siyah; rozet durum değiştirmez', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    await s.api.setFace(EL);

    // boş sahne: yüz koruma açıkken de tüm pikseller 0 (arayüz renkleri çıktıya taşınmaz)
    for (const which of ['projector', 'preview']) {
      await s.api.frames(3);
      const img = await readOut(s, which);
      expect(blackCheck(img), `boş sahne ${which}: maks. kanal`).toEqual({ max: 0, nonZero: 0 });
    }

    // Metin (en büyük boyut, yüzü örter) — arayüzden eklenir
    const text = await ui.addFromLibrary(O.names.text);
    await s.api.setParam(text, 'text', 'MM');
    await s.api.setParam(text, 'size', 2);
    await s.api.setParam(text, 'y', EL.cy);
    const t = await pollOut(s, (i) => ratio(i).ratio <= F.ratioMax, { maxFrames: 8 });
    const rt = ratio(t.img);
    console.log(`[e2e] E68 ${proj(studio)}: metin çekirdek ${rt.core.mean.toFixed(4)} (${rt.core.n} px) / dışarı ${rt.outside.mean.toFixed(4)} (${rt.outside.n} px) = ${rt.ratio.toFixed(4)}`);
    expect(rt.core.n, 'metin yüzü örtüyor (pozitif kontrol: çekirdekte lit piksel)').toBeGreaterThan(200);
    expect(rt.outside.n, 'metin gövdeyi örtüyor (pozitif kontrol: dışarıda lit piksel)').toBeGreaterThan(200);
    expect(rt.ratio, `metin: yüz/gövde oranı ${rt.ratio.toFixed(4)}`).toBeLessThanOrEqual(U.face.ratioMax);
    await s.shot('e68-metin-yuz', 'projector');
    await s.api.removeNode(text);

    // Çizgi: yüzü örten en kalın şerit
    const line = await ui.addFromLibrary(O.names.line);
    for (const [k, v] of Object.entries({ length: 6, thickness: 0.5, waves: 0, y: EL.cy })) await s.api.setParam(line, k, v);
    const l = await pollOut(s, (i) => ratio(i).ratio <= F.ratioMax, { maxFrames: 8 });
    const rl = ratio(l.img);
    console.log(`[e2e] E68 ${proj(studio)}: çizgi çekirdek ${rl.core.mean.toFixed(4)} (${rl.core.n} px) / dışarı ${rl.outside.mean.toFixed(4)} (${rl.outside.n} px) = ${rl.ratio.toFixed(4)}`);
    expect(rl.core.n, 'çizgi yüzü örtüyor').toBeGreaterThan(200);
    expect(rl.outside.n, 'çizgi gövdeyi örtüyor').toBeGreaterThan(200);
    expect(rl.ratio, `çizgi: yüz/gövde oranı ${rl.ratio.toFixed(4)}`).toBeLessThanOrEqual(U.face.ratioMax);
    // önizleme canvas'ı da aynı kısmadan geçer
    const prev = await readStable(s, 'preview');
    const rp = ratio(prev);
    expect(rp.ratio, `çizgi önizleme: yüz/gövde oranı ${rp.ratio.toFixed(4)}`).toBeLessThanOrEqual(U.face.ratioMax);
    recordMetric(`${proj(studio)}.e68`, { text: round(rt.ratio, 4), line: round(rl.ratio, 4), linePreview: round(rp.ratio, 4) });

    // Düzenle (F9b-3a): rozet tıklamayı yutar (pointer-events: auto + edit-controller yok sayar) → seçim değişmez
    await s.page.locator('.vp-view[data-view="edit"]').click();
    const editBadge = s.page.getByText('Yüz koruma açık', { exact: true });
    await expect(editBadge).toBeVisible();
    await ui.select(line);
    const selBefore = await ui.hooks.selection();
    await editBadge.click();
    await s.api.frames(2);
    expect(await ui.hooks.selection(), 'Düzenle: rozete tıklamak seçimi değiştirmez').toBe(selBefore);
    // rozet: var ve tıklanınca hiçbir şey değişmez (Çıktı görünümü).
    await s.page.locator('.vp-view[data-view="output"]').click();
    const badge = s.page.getByText('Yüz koruma açık', { exact: true });
    await expect(badge).toBeVisible();
    const snap = async () => JSON.stringify({ state: await s.api.state(), history: await ui.history(), dim: await s.api.faceDim(), sel: await ui.hooks.selection() });
    const before = await snap();
    await badge.click({ force: true }); // rozet tıklamayı yutmaz/yönetmez (pointer-events: none olabilir): gerçek tıklama konumuna gider
    await s.api.frames(3);
    expect(await snap(), 'rozete tıklamak hiçbir durumu değiştirmez').toBe(before);
    expect(await s.api.faceDim(), 'kısma sürüyor').toBeGreaterThan(0);

    // F15a K9: Inspector'daki kontrol odaktayken Delete seçili düğümü siler (BUTTON/INPUT[range] odağı artık engel değil);
    // durum metni "Silindi" + "Geri al"; ⌘Z düğümü kimlik + parametrelerle geri getirir. K6: tarayıcıda dosya kutusu yok.
    await ui.select(line);
    const node0 = (await s.api.state()).nodes[line];
    expect(node0, 'K9 ön koşul: düğüm var').toBeTruthy();
    for (const [what, target] of [['slider', ui.slider('Konum X').locator], ['düğme', s.page.locator('[data-panel="inspector"] button:not([disabled])').first()]]) {
      await ui.select(line);
      await target.focus();
      const tag = await s.page.evaluate(() => `${document.activeElement?.tagName}${document.activeElement?.type ? `[${document.activeElement.type}]` : ''}`);
      console.log(`[e2e] E68 K9 odak (${what}): ${tag}`);
      await s.page.keyboard.press('Delete');
      await expect.poll(async () => line in (await s.api.state()).nodes, { message: `K9 ${what}: Delete düğümü sildi` }).toBe(false);
      await expect(s.page.locator('.app-message'), 'K9: durum metni').toContainText(/Silindi.*Geri al/);
      await s.page.keyboard.press('ControlOrMeta+z');
      await expect.poll(async () => (await s.api.state()).nodes[line], { message: `K9 ${what}: ⌘Z geri getirdi` }).toEqual(node0);
    }
    await s.page.locator('.app-settings').click();
    await expect(s.page.locator('dialog.vz-dialog[open]'), 'K6: Ayarlar açık').toBeVisible();
    await expect(s.page.getByTestId('ayar-otomatik-dosya'), 'K6: tarayıcıda dosyaya otomatik kayıt kutusu yok').toHaveCount(0);
    await s.page.keyboard.press('Escape');
  });
});

// =====================================================================================================================
test.describe('E71 test kancaları paketsiz', () => {
  test.setTimeout(120_000);

  test('E71 --mode paket derlemesi: dist/**/*.js içinde kanca dizgeleri 0; ?test=1 ile window.studio.test undefined; kip damgası uyumsuzluğu yeniden derletir', async ({ studio }, testInfo) => {
    test.skip(studio.isElectron, 'derleme ve statik tarama platformdan bağımsız (Chromium projesinde koşar)');
    const { mkdtempSync, readFileSync, rmSync, readdirSync: ls, statSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join, extname } = await import('node:path');
    const http = await import('node:http');
    const { build } = await import('vite');
    const { shell } = await import('../../electron/config.js');
    const { distStatus, readStamp } = await import('../../electron/lib/freshness.js');

    const out = mkdtempSync(join(tmpdir(), 'studio-e2e-paket-'));
    let server = null;
    try {
      await build({ root: e2e.appRoot, mode: shell.build.packMode, logLevel: 'warn', build: { outDir: out, emptyOutDir: true } });
      expect(readStamp('/', { distDir: out, stampFile: shell.build.stampFile }), 'derleme kipi damgası').toBe(shell.build.packMode);
      // dist tazeliği: paket damgalı klasör, e2e'nin beklediği 'production' kipiyle uyuşmaz → yeniden derlenmeli
      const st = distStatus(e2e.appRoot, { distDir: out, index: shell.protocol.index, inputs: [], mode: 'production' });
      expect(st, 'paket derlemesi e2e için bayat sayılır').toMatchObject({ stale: true });
      expect(st.reason).toMatch(/derleme kipi paket/);

      // kanca dizgeleri 0 (kelime sınırıyla)
      const files = [];
      const walk = (d) => ls(d).forEach((f) => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') && files.push(p); });
      walk(out);
      expect(files.length, 'derlenmiş js dosyaları').toBeGreaterThan(0);
      const leaks = [];
      for (const f of files) {
        const text = readFileSync(f, 'utf8');
        for (const w of shell.build.hookStrings) if (new RegExp(`\\b${w}\\b`).test(text)) leaks.push(`${w} (${f.slice(out.length)})`);
      }
      expect(leaks, 'paket derlemesinde test kancası dizgeleri').toEqual([]);

      // ?test=1 ile bile window.studio.test yok
      const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.wav': 'audio/wav' };
      server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://localhost');
        let p = join(out, decodeURIComponent(url.pathname));
        if (!p.startsWith(out)) { res.writeHead(403).end(); return; }
        if (existsSync(p) && statSync(p).isDirectory()) p = join(p, 'index.html');
        if (!existsSync(p)) { res.writeHead(404).end(); return; }
        res.writeHead(200, { 'content-type': MIME[extname(p)] ?? 'application/octet-stream' }).end(readFileSync(p));
      });
      await new Promise((r) => server.listen(0, '127.0.0.1', r));
      const port = server.address().port;
      const s = await studio.open({ ready: false });
      await s.page.goto(`http://127.0.0.1:${port}/?${e2e.testQuery}`);
      await waitReady(s.page);
      const hooks = await s.page.evaluate(() => ({ studio: typeof window.studio, test: typeof window.studio?.test }));
      expect(hooks, 'paket derlemesinde window.studio var, test kancası yok').toEqual({ studio: 'object', test: 'undefined' });
      await s.shot('e71-paket-derlemesi', 'control');
      s.errors.splice(0, s.errors.length, ...s.errors.filter((e) => !/Content Security Policy|favicon/i.test(e)));
    } finally {
      server?.close();
      rmSync(out, { recursive: true, force: true, maxRetries: 3 });
    }
    expect(testInfo.errors).toEqual([]);
  });
});

// =====================================================================================================================
// F20b1 (ADR-0046): Sahne listesi yüzey grubu + atama (K15), Inspector yüzey bölümü (K16), test deseni arayüzü (K14). Yalnız chromium.
test.describe('F20b1 yüzey arayüzü', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('F20b1 K15 liste/atama/geri al, K16 köşe alanları, K14 test deseni', async ({ studio }) => {
    test.skip(studio.isElectron, 'yalnız chromium (F20b1)');
    const s = await openUi(studio);
    const ui = uiOf(s);
    const page = s.page;
    const state = () => s.api.state();
    const sf = (m, ...a) => page.evaluate(([m, a]) => window.studio.test.surfaces[m](...a), [m, a]);
    const warns = [];
    page.on('console', (m) => m.type() === 'warning' && warns.push(m.text()));
    const nrow = (id) => page.locator(`[role=option][data-node-id="${id}"]`);
    const surfRow = (id) => page.locator(`[role=option][data-surface-id="${id}"]`);
    const dnd = async (from, to) => {
      const dt = await page.evaluateHandle(() => new DataTransfer());
      await from.dispatchEvent('dragstart', { dataTransfer: dt });
      for (const t of ['dragenter', 'dragover']) await to.dispatchEvent(t, { dataTransfer: dt });
      await s.page.waitForTimeout(50);
      const mid = await to.evaluate((e) => e.className);
      dnd.hint = await page.getByTestId('surface-hint').evaluate((e) => (e.hidden ? '' : e.textContent));
      await to.dispatchEvent('drop', { dataTransfer: dt });
      await dt.dispose();
      return mid;
    };

    const a = await s.api.addNode('shape', { form: 'rect', x: -0.5, y: 0, width: 0.3, height: 0.3, color: '#ff4020' });
    const b = await s.api.addNode('shape', { form: 'ellipse', x: 0.5, y: 0, width: 0.3, height: 0.3, color: '#20ff60' });
    const bodyNode = await s.api.addNode('gommage', {});
    await s.api.frames(3);

    await test.step('K15 Yüzey ekle → satır, state.surfaces=1', async () => {
      expect(((await state()).surfaces ?? []).length).toBe(0);
      await page.getByTestId('surface-add').click();
      await page.getByTestId('surface-add').click();
      const st = await state();
      expect(st.surfaces.length).toBe(2);
      await expect(page.locator('[role=option][data-surface-id]')).toHaveCount(2);
      await expect(page.locator('.surface-main-head')).toBeVisible();
    });
    const [s1, s2] = (await state()).surfaces.map((x) => x.id);

    await test.step('K15 sürükle-bırak → node.surface, girinti, tek geri al', async () => {
      const hist0 = (await ui.history()).undo ?? null;
      const mid = await dnd(nrow(a), surfRow(s1));
      expect(mid, 'hedef vurgusu sürükleme sırasında').toContain('is-drop-target');
      expect((await state()).nodes[a].surface).toBe(s1);
      const rowCls = await page.locator(`[role=option][data-node-id="${a}"]`).evaluate((e) => ({ c: e.className, s: e.dataset.surface }));
      expect(rowCls.c).toContain('in-surface');
      expect(rowCls.s).toBe(s1);
      await dnd(nrow(b), surfRow(s2));
      await s.shot('f20b1-sahne-listesi', 'control');
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      await ui.undo();
      await s.api.frames(2);
      expect((await state()).nodes[b].surface ?? null, 'tek geri al b').toBeNull();
      expect((await state()).nodes[a].surface, 'a yerinde').toBe(s1);
      await ui.undo();
      expect((await state()).nodes[a].surface ?? null, 'tek geri al a').toBeNull();
      void hist0;
    });

    await test.step('K15 Inspector node-surface seçici', async () => {
      await ui.select(a);
      await page.getByTestId('node-surface').selectOption(s2);
      expect((await state()).nodes[a].surface).toBe(s2);
      await page.getByTestId('node-surface').selectOption('');
      expect((await state()).nodes[a].surface ?? null).toBeNull();
      await page.getByTestId('node-surface').selectOption(s1);
    });

    await test.step('K15 sağ tık Ana katmana al', async () => {
      await nrow(a).click({ button: 'right' });
      await page.getByTestId('ctx-main-layer').click();
      expect((await state()).nodes[a].surface ?? null).toBeNull();
      await nrow(a).click({ button: 'right' });
      await page.getByTestId('ctx-move-surface').click();
      await page.getByTestId(`ctx-surface-${s1}`).click();
      expect((await state()).nodes[a].surface).toBe(s1);
    });

    await test.step('K15 beden ışığı reddedilir (sürükle + ileti; seçici)', async () => {
      warns.length = 0;
      const mid = await dnd(nrow(bodyNode), surfRow(s1));
      expect((await state()).nodes[bodyNode].surface ?? null).toBeNull();
      expect(mid, 'reddetme vurgusu').toContain('is-drop-reject');
      expect(dnd.hint, 'sürükleme sırasında ileti').toContain('Beden ışığı kameraya hizalı');
      expect(warns.some((w) => /Beden ışığı/.test(w)), `bırakınca uyarı (${JSON.stringify(warns)})`).toBe(true);
      await ui.select(bodyNode);
      const hint = await page.getByTestId('node-surface-hint').textContent();
      expect(hint ?? '').toMatch(/Beden ışığı/);
    });

    await test.step('K15 8 yüzey sınırı: Yüzey ekle devre dışı', async () => {
      for (let i = 0; i < 6; i++) await sf('add', {});
      expect((await state()).surfaces.length).toBe(8);
      await expect(page.getByTestId('surface-add')).toBeDisabled();
      await s.shot('f20b1-yuzey-8', 'control');
      for (const id of (await state()).surfaces.map((x) => x.id).slice(2)) await surfRow(id).getByTestId('surface-delete').click();
      expect((await state()).surfaces.length).toBe(2);
      await expect(page.getByTestId('surface-add')).toBeEnabled();
    });

    await test.step('K16 köşe alanları: geçerli değer, dışbükey bozan red, opaklık/kalite/en-boy', async () => {
      await surfRow(s1).click();
      await expect(page.locator('[data-surface]').first()).toBeVisible();
      const get = async () => (await state()).surfaces.find((x) => x.id === s1);
      const c0 = (await get()).corners.slice();
      const f = page.getByTestId('surface-corner-0-x');
      await f.fill('0,123');
      await f.press('Enter');
      expect(Math.abs((await get()).corners[0] - 0.123), 'köşe 0 x').toBeLessThanOrEqual(0.001);
      const f2 = page.getByTestId('surface-corner-2-y');
      await f2.fill('0.777');
      await f2.press('Enter');
      expect(Math.abs((await get()).corners[5] - 0.777), 'köşe 2 y').toBeLessThanOrEqual(0.001);
      // dışbükeyliği bozan: sol-üst köşeyi sağ-alt köşenin ötesine at
      const before = (await get()).corners.slice();
      const shown = await f.inputValue();
      warns.length = 0;
      await f.fill('0.95');
      await f.press('Enter');
      await s.api.frames(2);
      expect((await get()).corners, 'reddedilen değer durumu değiştirmez').toEqual(before);
      expect(await f.inputValue(), 'alan eski değere döner').toBe(shown);
      expect(warns.some((w) => /köşe/i.test(w)), `uyarı iletisi (${JSON.stringify(warns)})`).toBe(true);
      void c0;
      // opaklık
      await ui.slider('Opaklık').type('0.5');
      expect((await get()).opacity).toBeCloseTo(0.5, 2);
      await ui.slider('Kalite').type('0.6');
      expect((await get()).quality).toBeCloseTo(0.6, 2);
      await page.getByTestId('surface-aspect-16:9').click();
      expect((await get()).aspect).toBeCloseTo(16 / 9, 3);
      await page.getByTestId('surface-aspect-1:1').click();
      expect((await get()).aspect).toBeCloseTo(1, 3);
      await page.getByTestId('surface-aspect-output').click();
      expect((await get()).aspect).toBe(0);
      await s.shot('f20b1-yuzey-inspector', 'control');
    });

    // F20b2 K17/K18/K19 (ADR-0046): Yüzeyler görünümü (6) tutamaç/ok/pad/büyüteç/maske + Düzenle'de yüzey içeriği kipi. Yeni yüzey s3, kare köşeler.
    for (const id of [a, b, bodyNode]) await s.api.removeNode(id); // K19 piksel ölçümü yalnız s3 nesnesini görsün
    // SHOT_DIR verilirse (elle görsel inceleme) ekran görüntüleri oraya da kopyalanır ve görünüm 1440×900 olur; CI'da etkisiz
    const keep = (r, name) => { if (process.env.SHOT_DIR) copyFileSync(r.path, `${process.env.SHOT_DIR}/${name}.png`); };
    if (process.env.SHOT_DIR) await page.setViewportSize({ width: 1440, height: 900 });
    const s3 = await sf('add', { corners: [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8], aspect: 1 });
    const cen = async (loc) => { const b = await page.locator(loc).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
    const cornersOf = async () => (await state()).surfaces.find((x) => x.id === s3).corners.slice();
    const outW = (await readOut(s, 'projector')).w;
    const outH = (await readOut(s, 'projector')).h;
    await test.step('F20b2 K17 köşe sürükleme 40 px, ok 1 px / Shift+ok 10 px, tek geri al', async () => {
      await surfRow(s3).click();
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      await page.keyboard.press('6');
      await expect(page.getByTestId('surface-layer')).toBeVisible();
      await expect(page.getByTestId('surface-keys')).toBeVisible();
      const fb = await page.getByTestId(`surface-frame-${s3}`).boundingBox();
      const frameW = fb.width / 0.6; // çıktı çerçevesinin ekran genişliği (kare 0,6 uv)
      const c0 = await cornersOf();
      const h0 = await cen('[data-testid=surface-handle-0]');
      await page.mouse.move(h0.x, h0.y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(h0.x + (40 * i) / 8, h0.y);
      await expect(page.getByTestId('surface-loupe')).toBeVisible(); // sürükleme sırasında büyüteç
      await s.api.frames(2);
      keep(await s.shot('f20b2-yuzeyler-surukleme', 'control'), 'f20b2-yuzeyler-surukleme');
      await page.mouse.up();
      await s.api.frames(2);
      const c1 = await cornersOf();
      expect(Math.abs(c1[0] - c0[0] - 40 / frameW), `köşe 0 x farkı ≈ 40/${frameW.toFixed(1)}`).toBeLessThanOrEqual(1 / frameW + 1e-6);
      expect(Math.abs(c1[1] - c0[1]), 'y değişmez').toBeLessThanOrEqual(1 / frameW);
      await ui.undo();
      await s.api.frames(2);
      expect(await cornersOf(), 'tek geri al → eski köşe').toEqual(c0);
      // klavye: seçili köşe (tutamağa tıkla), ok = 1 çıktı px, Shift+ok = 10
      await page.mouse.click(h0.x, h0.y);
      const k0 = await cornersOf();
      await page.keyboard.press('ArrowRight');
      await s.api.frames(2);
      const k1 = await cornersOf();
      expect(Math.abs(k1[0] - k0[0] - 1 / outW), 'ok → 1 çıktı px').toBeLessThanOrEqual(1e-4);
      await page.keyboard.press('Shift+ArrowDown');
      await s.api.frames(2);
      const k2 = await cornersOf();
      expect(Math.abs(k2[1] - k1[1] - 10 / outH), 'Shift+ok → 10 çıktı px').toBeLessThanOrEqual(1e-4);
      // pad: yukarı düğmesi köşeyi 1 px oynatır (adım 1 px)
      await expect(page.getByTestId('surface-pad')).toBeVisible();
      await page.getByTestId('surface-pad-corner-0').click();
      await page.getByTestId('surface-pad-step-1').click();
      const p0 = await cornersOf();
      await page.getByTestId('surface-pad-up').click();
      await s.api.frames(2);
      const p1 = await cornersOf();
      expect(Math.abs(p0[1] - p1[1] - 1 / outH), 'pad yukarı = −1 çıktı px (y aşağı)').toBeLessThanOrEqual(1e-4);
      await expect(page.getByTestId('surface-pad-read')).toContainText('px');
      keep(await s.shot('f20b2-yuzeyler-pad', 'control'), 'f20b2-yuzeyler-pad');
    });

    await test.step('F20b2 K18 maske: ekle, kenara çift tık +1, Alt+tık −1', async () => {
      await page.getByTestId('surface-mask-toggle').click();
      await expect(page.locator('[data-testid^=surface-mask-point-]')).toHaveCount(4);
      const a0 = await cen('[data-testid=surface-mask-point-0]');
      const a1 = await cen('[data-testid=surface-mask-point-1]');
      await page.mouse.dblclick((a0.x + a1.x) / 2, (a0.y + a1.y) / 2);
      await expect(page.locator('[data-testid^=surface-mask-point-]')).toHaveCount(5);
      const m = await cen('[data-testid=surface-mask-point-1]');
      await page.keyboard.down('Alt');
      await page.mouse.click(m.x, m.y);
      await page.keyboard.up('Alt');
      await expect(page.locator('[data-testid^=surface-mask-point-]')).toHaveCount(4);
    });

    await test.step('F20b2 K19 yüzey içeriği kipi: nesne taşı → x,y yüzey en-boyuyla, çıktıda H ile beklenen yer', async () => {
      const n = await s.api.addNode('shape', { form: 'rect', x: 0, y: 0, width: 0.3, height: 0.3, color: '#ffffff' });
      await sf('assign', n, s3);
      await sf('update', s3, { mask: null, corners: [0.2, 0.2, 0.8, 0.2, 0.8, 0.8, 0.2, 0.8] });
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      await page.keyboard.press('5');
      await page.getByTestId('view-surface-menu').click();
      await page.getByTestId(`view-surface-${s3}`).click();
      await expect(page.getByTestId('content-badge')).toContainText('Yüzey içeriği');
      await expect(page.getByTestId('content-mini')).toBeVisible();
      await s.api.frames(3);
      keep(await s.shot('f20b2-yuzey-icerigi', 'control'), 'f20b2-yuzey-icerigi');
      const fr = await page.locator('.vp-edit-frame').boundingBox();
      const k = fr.height / 2;
      const p0 = { x: fr.x + fr.width / 2, y: fr.y + fr.height / 2 };
      const dx = 60, dy = -40; // sağ-yukarı
      await page.mouse.move(p0.x, p0.y);
      await page.mouse.down();
      for (let i = 1; i <= 8; i++) await page.mouse.move(p0.x + (dx * i) / 8, p0.y + (dy * i) / 8);
      await page.mouse.up();
      await s.api.frames(4);
      const pr = (await state()).nodes[n].params;
      const wantX = dx / k, wantY = -dy / k;
      expect(Math.abs(pr.x - wantX), `x ${pr.x} ≠ ${wantX}`).toBeLessThanOrEqual(0.01);
      expect(Math.abs(pr.y - wantY), `y ${pr.y} ≠ ${wantY}`).toBeLessThanOrEqual(0.01);
      // çıktıda: içerik uv u = (x/aspect+1)/2, v = (1−y)/2 → çıktı uv (kare yüzey 0,2..0,8)
      const a = 1; // yüzey aspect
      const u = (pr.x / a + 1) / 2, v = (1 - pr.y) / 2;
      const [ox, oy] = [0.2 + 0.6 * u, 0.2 + 0.6 * v];
      const img = await readOut(s, 'projector');
      let sx = 0, sy = 0, cnt = 0;
      for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) { const i = (y * img.w + x) * 4; if (Math.max(img.data[i], img.data[i + 1], img.data[i + 2]) > 128) { sx += x + 0.5; sy += y + 0.5; cnt++; } }
      expect(cnt, 'çıktıda nesne yanıyor').toBeGreaterThan(100);
      console.log(`[e2e] F20b2 K19 x,y=(${pr.x.toFixed(3)},${pr.y.toFixed(3)}) beklenen px (${(ox * img.w).toFixed(1)},${(oy * img.h).toFixed(1)}) ölçülen (${(sx / cnt).toFixed(1)},${(sy / cnt).toFixed(1)})`);
      expect(Math.abs(sx / cnt - ox * img.w), 'çıktı x px').toBeLessThanOrEqual(2);
      expect(Math.abs(sy / cnt - oy * img.h), 'çıktı y px').toBeLessThanOrEqual(2);
      await page.keyboard.press('Escape'); // içerik kipinden çık
      await s.api.removeNode(n);
      await sf('update', s3, { enabled: false });
      await page.keyboard.press('4');
    });

    await test.step('K14 test deseni: aria-pressed, çıktıda işaret, durumda/undo da iz yok, silinince düşer', async () => {
      // pozitif kontrol için sahne boş (a, b, bodyNode F20b2 bloğunun başında silindi)
      await s.api.frames(4);
      await surfRow(s1).click();
      const off = await readStable(s, 'projector', 3);
      const litOff = off.data.reduce((n, v, i) => n + (i % 4 !== 3 && v > 0 ? 1 : 0), 0);
      const hist0 = JSON.stringify(await ui.history());
      const json0 = JSON.stringify((await state()).surfaces);
      const btn = page.getByTestId('surface-test');
      await btn.click();
      await expect(btn).toHaveAttribute('aria-pressed', 'true');
      const on = await readStable(s, 'projector', 4);
      const litOn = on.data.reduce((n, v, i) => n + (i % 4 !== 3 && v > 0 ? 1 : 0), 0);
      await s.shot('f20b1-test-deseni', 'projector');
      expect(litOff, 'desen kapalıyken çıktı sıfır').toBe(0);
      expect(litOn, 'desen açıkken çıktıda piksel var').toBeGreaterThan(200);
      expect(JSON.stringify(await ui.history()), 'undo yığınında iz yok').toBe(hist0);
      expect(JSON.stringify((await state()).surfaces), 'durumda iz yok').toBe(json0);
      // yüzey silinince desen düşer
      await surfRow(s1).getByTestId('surface-delete').click();
      await s.api.frames(4);
      const gone = await readStable(s, 'projector', 3);
      expect(gone.data.reduce((n, v, i) => n + (i % 4 !== 3 && v > 0 ? 1 : 0), 0), 'yüzey silinince desen düşer').toBe(0);
    });
    expect(s.errors, 'konsol hataları').toEqual([]);
  });
});
