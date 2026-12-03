// F6a arayüz e2e'si (T8b): E59 coalesce (K4), E60 Outliner (K5), E61 klavye odağı (K6), E62 "+ Bağla" (K7, K8),
// E63 sinyal şeridi (K9), E64 paneller/düzen (K10), E65 tasarım uyumu (K11), E66 çevrimdışı (K12), E67 kaydedilmemiş
// değişiklik (K14, tarayıcı yolu; Electron'da electron/ui.spec.js), E68 yüz koruma tam arayüzle (K15), E69 bütçe (K16),
// E71 test kancaları paketsiz (K18). DOM üzerinden kullanıcı yolu; okuma window.studio.test. chromium + electron.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { test, expect, waitReady } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { stats, worldEllipse } from './helpers/pixels.js';
import { sampleFrames, readOut, pollOut, round } from './helpers/scene.js';
import { blackCheck, parseRgb } from './helpers/ui.js';
import { litMeanLinear, openUi, readStable, uiOf } from './helpers/ui-flows.js';
import { dominantFrequency } from './helpers/series.js';
import { recordFrames, framesUntil } from './helpers/signals.js';
import { recordMetric } from './helpers/metrics.js';

const U = e2e.ui;
const O = e2e.objects;
const proj = (studio) => (studio.isElectron ? 'electron' : 'chromium');
/** Odağı düzenlenebilir alandan çıkarır (gövdeye tıkla). */
const blur = (s) => s.page.locator('body').click({ position: { x: 5, y: 5 } });

// =====================================================================================================================
test.describe('E59 coalesce', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E59 kaydırıcı sürükleme (30 pointermove) tek geçmiş adımı; metin alanında her düzenleme oturumu tek adım', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const id = await ui.addFromLibrary(O.names.text);
    // Sayaç: sürükleme sırasında kaç ayrı node.setParam bildirimi geldi (pozitif kontrol: çoğu adım olmalı)
    await s.page.evaluate(() => {
      window.__setParamNotes = 0;
      window.studio.store.subscribe(() => { window.__setParamNotes++; });
    });
    const h0 = await ui.history();
    const x0 = (await s.api.state()).nodes[id].params.x;
    await ui.slider('Konum X').drag(120, U.drag.moves);
    const notes = await s.page.evaluate(() => window.__setParamNotes);
    const h1 = await ui.history();
    const x1 = (await s.api.state()).nodes[id].params.x;
    expect(x1, 'sürükleme değeri değiştirmeli (pozitif kontrol)').not.toBe(x0);
    expect(notes, `sürükleme çok sayıda store bildirimi üretmeli (${notes})`).toBeGreaterThan(5);
    expect(h1.undo - h0.undo, `${U.drag.moves} pointermove tek geçmiş adımı (bildirim ${notes})`).toBe(1);
    await ui.undo();
    expect((await s.api.state()).nodes[id].params.x, 'tek geri al sürüklemenin tamamını geri alır').toBe(x0);
    await ui.redo();

    // Metin: ilk oturum çok karakter → tek adım; odak bırakılıp yeniden girilince yeni oturum → ikinci adım
    const h2 = await ui.history();
    await ui.setText('Metin', 'Merhaba dünya');
    await blur(s);
    const h3 = await ui.history();
    expect((await s.api.state()).nodes[id].params.text).toBe('Merhaba dünya');
    expect(h3.undo - h2.undo, '13 karakterlik düzenleme oturumu tek adım').toBe(1);
    await ui.setText('Metin', 'Üç');
    await blur(s);
    const h4 = await ui.history();
    expect(h4.undo - h3.undo, 'yeni düzenleme oturumu yeni adım').toBe(1);
    await ui.undo();
    expect((await s.api.state()).nodes[id].params.text, 'geri al yalnız ikinci oturumu alır').toBe('Merhaba dünya');
  });
});

// =====================================================================================================================
test.describe('E60 Outliner', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E60 sıra (üstteki önce), sürükle-bırak çakışma rengi, F2 yeniden adlandırma, Görünür, Delete + tek geri al', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const a = await s.api.addNode('shape', { ...e2e.scenes.shape.params, x: -0.1, color: '#ff0000' });
    const b = await s.api.addNode('shape', { ...e2e.scenes.shape.params, x: 0.1, color: '#00ff00' });
    await ui.openScene();
    // sıra: state.order ters (son eklenen üstte)
    const order = (await s.api.state()).order;
    expect(order).toEqual([a, b]);
    expect(await ui.rowIds(), 'Outliner: üstteki önce').toEqual([b, a]);

    // çakışma bölgesi (x ∈ [-0,15; 0,15]): üstteki nesne b (yeşil)
    const centerColor = async () => {
      const img = await readStable(s, 'projector');
      return stats(img, { x0: 0.49, x1: 0.51, y0: 0.49, y1: 0.51 }).mean.map(Math.round);
    };
    expect(await centerColor(), 'çakışmada üstteki (b) yeşil').toEqual([0, 255, 0]);
    // sürükle-bırak: b'yi a'nın altına bırak (node.move)
    const h0 = await ui.history();
    await ui.dragRow(b, a, { above: false });
    await expect.poll(async () => (await s.api.state()).order, { message: 'sürükle-bırak state.order değiştirmeli' }).toEqual([b, a]);
    expect(await ui.rowIds(), 'sürüklenince Outliner sırası').toEqual([a, b]);
    expect((await ui.history()).undo - h0.undo, 'node.move tek adım').toBe(1);
    expect(await centerColor(), 'sıra değişince çakışmada üstteki (a) kırmızı').toEqual([255, 0, 0]);

    // F2: yeniden adlandır → node.rename
    const h1 = await ui.history();
    await ui.rename(a, 'Kırmızı Kutu');
    await expect.poll(async () => (await s.api.state()).nodes[a].name, { message: 'F2 ile yeniden adlandırma' }).toBe('Kırmızı Kutu');
    expect((await ui.history()).undo - h1.undo, 'node.rename tek adım').toBe(1);
    expect((await ui.rows()).find((r) => r.id === a).text, 'satır yeni adı gösterir').toContain('Kırmızı Kutu');

    // Görünür kapalı → nesnenin pikselleri 0, satırda "gizli"
    await ui.select(b);
    const sw = ui.visibleToggle();
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    const img = await readStable(s, 'projector');
    // b'nin yalnız-kendi bölgesi (x ≈ +0,2, a'nın kapsamı dışında): çıktıda 0
    expect(stats(img, { x0: 0.567, x1: 0.58, y0: 0.45, y1: 0.55 }).max, 'gizli nesnenin pikselleri 0').toBe(0);
    expect((await ui.rows()).find((r) => r.id === b).text, 'satırda "gizli"').toContain('gizli');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    expect(stats(await readStable(s, 'projector'), { x0: 0.567, x1: 0.58, y0: 0.45, y1: 0.55 }).max, 'görünür yapılınca pikseller geri').toBeGreaterThan(0);

    // Delete: düğüm + bağlantıları silinir; tek geri al ikisini de getirir
    const lfo = await s.api.addNode('lfo');
    const conn = await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: a, param: 'y' } });
    await ui.select(a);
    const h2 = await ui.history();
    await ui.removeSelected();
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).includes(a), { message: 'Delete düğümü silmeli' }).toBe(false);
    expect(Object.keys((await s.api.state()).connections), 'bağlantılar da silindi').not.toContain(conn);
    expect((await ui.history()).undo - h2.undo, 'silme (bağlantılarla) tek adım').toBe(1);
    await ui.undo();
    expect(Object.keys((await s.api.state()).nodes), 'tek geri al düğümü getirir').toContain(a);
    expect(Object.keys((await s.api.state()).connections), 'tek geri al bağlantıyı da getirir').toContain(conn);
    expect((await ui.history()).undo, 'geri alma adımı tüketti').toBe(h2.undo);
  });
});

// =====================================================================================================================
test.describe('E61 klavye odağı', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E61 metin alanında Delete/Backspace düğüm silmez, geri al graph\'ı değiştirmez; liste odaktayken Delete siler', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const id = await ui.addFromLibrary(O.names.text);
    const before = JSON.stringify(await s.api.state());
    const h0 = await ui.history();
    const box = ui.inspector().getByRole('textbox', { name: 'Metin', exact: true });
    await box.focus();
    // metni değiştirmeyen tuşlar: Home → Backspace (başta silinecek yok), End → Delete (sonda silinecek yok)
    // (macOS'ta End/Home caret'i oynatmaz: seçim aralığı doğrudan ayarlanır)
    const caret = (at) => box.evaluate((el, where) => { const n = where === 'start' ? 0 : el.value.length; el.setSelectionRange(n, n); }, at);
    await caret('start');
    await box.press('Backspace');
    await caret('end');
    await box.press('Delete');
    expect(Object.keys((await s.api.state()).nodes), 'metin alanında Delete/Backspace düğümü silmez').toContain(id);
    expect(await ui.hooks.selection(), 'seçim korunur').toBe(id);
    // geri al: odak metin alanındayken graph geri alınmaz (Chromium: klavye, Electron: menü öğesi odağa bakar)
    await ui.undo();
    expect(Object.keys((await s.api.state()).nodes), 'odak metin alanındayken geri al düğümü kaldırmaz').toContain(id);
    expect(await ui.history(), 'store history aynı').toEqual(h0);
    expect(JSON.stringify(await s.api.state()), 'graph aynı').toBe(before);

    // liste odaktayken Delete siler: satır tıklaması listeyi odaklar
    await ui.openScene();
    await ui.row(id).click();
    expect(await s.page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'odak Outliner listesinde').toBe('Sahne nesneleri');
    await ui.removeSelected();
    await expect.poll(async () => Object.keys((await s.api.state()).nodes).length, { message: 'liste odaktayken Delete siler' }).toBe(0);
  });
});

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
    expect(await ui.hasBindButton('Renk'), 'renk "+ Bağla" yok').toBe(false);
    const textNode = await ui.addFromLibrary(O.names.text);
    expect(await ui.hasBindButton('Metin'), 'metin "+ Bağla" yok').toBe(false);
    expect(await ui.hasBindButton('Renk'), 'metin rengi "+ Bağla" yok').toBe(false);
    await s.api.removeNode(textNode);
    await ui.select(O.names.shape);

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
    await ui.bindChip('Değer').click();
    await expect(ui.bindChip('Değer')).toHaveAttribute('aria-pressed', 'true');
    const connId = await (async () => {
      const before = Object.keys((await s.api.state()).connections);
      await dlg.getByRole('button', { name: T.confirm, exact: true }).click();
      await dlg.waitFor({ state: 'hidden' });
      return Object.keys((await s.api.state()).connections).find((c) => !before.includes(c));
    })();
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
    expect(parseRgb(fill['background-color']), `bağlı satır dolgusu --sig-lfo (${fill['background-color']})`).toEqual(parseRgb(U.bind.lfoColor));
    await expect(ui.bindChipOf('x')).toContainText(U.bind.sourceLabel);

    // --- düzenle → setMap (yumuşatma 200 ms → smooth 0,2) -------------------------------------------------------------------
    const ed = await ui.openBindEdit('x');
    await expect(ed.getByRole('button', { name: T.remove, exact: true })).toBeVisible();
    await ed.getByLabel(T.smooth, { exact: true }).fill(String(U.bind.smoothMs));
    await ed.getByRole('button', { name: 'Uygula', exact: true }).click();
    await ed.waitFor({ state: 'hidden' });
    expect((await s.api.state()).connections[connId].map.smooth, 'yumuşatma 200 ms → smooth 0,2').toBeCloseTo(U.bind.smoothExpect, 6);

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

    // --- kendisi ve döngü yaratacak kaynak menüde yok ----------------------------------------------------------------------------
    const lfo2 = await s.api.addNode('lfo');
    await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: lfo2, param: 'rate' } }); // lfo → lfo2.rate
    await s.page.locator('.signal-chip').first().click(); // ilk çip: lfo
    expect(await ui.hooks.selection()).toBe(lfo);
    const d2 = await ui.openBind('Hız');
    const names = await ui.bindCandidates();
    expect(names.filter((n) => n === 'Değer'), `LFO kendi hızına bağlanamaz, lfo2 (lfo'dan sürülüyor) döngü yaratır; menüdeki düğmeler: ${JSON.stringify(names)}`).toEqual([]);
    await expect(d2.getByText(T.noSignal, { exact: true })).toBeVisible();
    await ui.cancelBind();
    recordMetric(`${proj(studio)}.e62`, { hz: round(dom.hz, 3) });
  });
});

// =====================================================================================================================
test.describe('E63 sinyal şeridi', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E63 şerit: çubuk = çıkış (±%5), ≤ liveHz güncelleme; ses dosyasıyla Seviye > 0 ve Bas 5 s\'de ≥ 8 kez %50 üstü', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const shape = await ui.addFromLibrary(O.names.shape);
    const lfo = await ui.addFromLibrary('LFO');
    await s.api.setParam(lfo, 'rate', 0.2); // yavaş: bir UI karesi gecikmesi ±%5'i aşmaz
    await ui.select(O.names.shape);
    await ui.bind('Konum X', { output: 'Değer' });
    // şerit: LFO birincil çıkışı görünür, çubuk sayısal oran taşır
    const items = await ui.stripItems();
    expect(items.map((i) => i.text), 'şeritte LFO · Değer').toEqual(expect.arrayContaining([expect.stringContaining('LFO')]));
    expect(items.every((i) => i.barRatio !== null), 'her çipin çubuğu var').toBe(true);

    // çubuk genişliği çıkış değeriyle ±%5 (aynı UI karesinde: rAF'te çubuk değeri ve çıkış birlikte okunur)
    const match = await s.page.evaluate(
      ({ lfo, ms }) =>
        new Promise((resolve) => {
          const meter = [...document.querySelectorAll('[role=meter]')].find((m) => /LFO/.test(m.getAttribute('aria-label') ?? ''));
          const diffs = [];
          const t0 = performance.now();
          let last = -1;
          const tick = () => {
            const f = window.studio.test.frames;
            if (f !== last) {
              last = f;
              const bar = Number(meter.getAttribute('aria-valuenow'));
              const out = window.studio.test.outputs(lfo)?.value;
              if (typeof out === 'number') diffs.push(Math.abs(bar - out));
            }
            if (performance.now() - t0 > ms) resolve(diffs);
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      { lfo, ms: 4_000 },
    );
    const worst = Math.max(...match);
    console.log(`[e2e] E63 ${proj(studio)}: şerit çubuğu - çıkış en büyük fark ${worst.toFixed(4)} (${match.length} örnek)`);
    expect(match.length, 'yeterli örnek').toBeGreaterThan(30);
    expect(worst, `şerit çubuğu çıkıştan en çok ${U.strip.barTol} sapar`).toBeLessThanOrEqual(U.strip.barTol);

    // güncelleme sıklığı ≤ liveHz: hızlı LFO (2 Hz) ile çubuk özniteliği saniyede en çok liveHz kez değişir
    await s.api.setParam(lfo, 'rate', 2);
    const changes = await s.page.evaluate(
      (ms) =>
        new Promise((resolve) => {
          const meter = [...document.querySelectorAll('[role=meter]')].find((m) => /LFO/.test(m.getAttribute('aria-label') ?? ''));
          let n = 0;
          const mo = new MutationObserver((recs) => { n += recs.length; });
          mo.observe(meter, { attributes: true, attributeFilter: ['aria-valuenow'] });
          setTimeout(() => { mo.disconnect(); resolve(n); }, ms);
        }),
      3_000,
    );
    const perSec = changes / 3;
    console.log(`[e2e] E63 ${proj(studio)}: şerit güncelleme ${perSec.toFixed(1)} /s (liveHz ${U.strip.liveHzMax})`);
    expect(perSec, 'şerit canlı güncelleniyor (pozitif kontrol)').toBeGreaterThan(5);
    expect(perSec, `şerit ≤ ${U.strip.liveHzMax} güncelleme/s`).toBeLessThanOrEqual(U.strip.liveHzMax);

    // --- ses dosyası (Inspector Kaynak › Dosya…) ----------------------------------------------------------------------------
    const audio = await ui.addFromLibrary('audio');
    await ui.chooseAudioFile(resolve(e2e.appRoot, e2e.audio.fixture.file));
    await s.page.waitForFunction(() => window.studio.inputs.audio.status === 'running', null, { timeout: e2e.signals.runningMs });
    await ui.select(O.names.shape);
    await ui.bind('Opaklık', { output: 'Bas' });
    const labels = (await ui.stripItems()).map((i) => i.text);
    expect(labels.some((t) => t.includes('Ses') && t.includes('Seviye')), `şeritte Ses · Seviye (${JSON.stringify(labels)})`).toBe(true);
    expect(labels.some((t) => t.includes('Ses') && t.includes('Bas')), 'şeritte Ses · Bas (bağlı çıkış)').toBe(true);
    const rec = await s.page.evaluate(
      ({ ms }) =>
        new Promise((resolve) => {
          const find = (re) => [...document.querySelectorAll('[role=meter]')].find((m) => re.test(m.getAttribute('aria-label') ?? ''));
          const level = find(/Ses.*Seviye/);
          const bass = find(/Ses.*Bas/);
          const times = [];
          const bassV = [];
          let levelMax = 0;
          const t0 = performance.now();
          const tick = () => {
            const now = performance.now();
            times.push(now);
            bassV.push(Number(bass.getAttribute('aria-valuenow')));
            levelMax = Math.max(levelMax, Number(level.getAttribute('aria-valuenow')));
            if (now - t0 > ms) resolve({ times, bassV, levelMax });
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      { ms: U.strip.windowMs },
    );
    let crossings = 0;
    for (let i = 1; i < rec.bassV.length; i++) if (rec.bassV[i - 1] < U.strip.bassThreshold && rec.bassV[i] >= U.strip.bassThreshold) crossings++;
    console.log(`[e2e] E63 ${proj(studio)}: Seviye en büyük ${rec.levelMax.toFixed(3)}, Bas %50 geçişi ${crossings} (5 s)`);
    expect(rec.levelMax, '"Ses · Seviye" çubuğu > 0').toBeGreaterThan(0);
    expect(crossings, `"Ses · Bas" 5 s'de ≥ ${U.strip.bassPeaksMin} kez %50'yi geçer`).toBeGreaterThanOrEqual(U.strip.bassPeaksMin);
    recordMetric(`${proj(studio)}.e63`, { barWorst: round(worst, 4), updatesPerSec: round(perSec, 1), bassCrossings: crossings, levelMax: round(rec.levelMax, 3) });
    await s.shot('e63-seritli-tam-arayuz', 'control');
  });
});

// =====================================================================================================================
test.describe('E64 paneller / düzen', () => {
  test.setTimeout(e2e.timeouts.electronTest);
  const L = U.layout;

  test('E64 varsayılan 280/360 ± 2, ayraç 120 px sürüklenip yenilenince korunur, Viewport taşıma, yeniden boyut FPS, sıfırla, çekirdek panel kapatılamaz', async ({ studio }) => {
    const s = await openUi(studio, { projector: false });
    const ui = uiOf(s);
    const near = (a, b, tol, msg) => expect(Math.abs(a - b), `${msg}: ${a} (beklenen ${b} ± ${tol})`).toBeLessThanOrEqual(tol);

    // varsayılan düzen
    let w = await ui.columnWidths();
    near(w.left, L.leftPx, L.panelTolPx, 'sol sütun');
    near(w.right, L.rightPx, L.panelTolPx, 'sağ sütun');
    for (const id of U.panels) expect(await ui.panel(id).count(), `panel ${id} var`).toBe(1);
    await s.shot('e64-varsayilan-1440x900', 'control');

    // ayraç sürükle + yenile
    const leftBox = await ui.groupBox('sahne');
    const sash = await ui.sashNear(leftBox.x + leftBox.width);
    expect(sash, 'sol ayraç bulundu').toBeGreaterThanOrEqual(0);
    await ui.dragSash(sash, L.dragPx);
    await s.page.waitForTimeout(800); // kayıt gecikmesi (config.ui.layout.saveDelayMs)
    w = await ui.columnWidths();
    near(w.left, L.leftPx + L.dragPx, 3, 'sürüklenen sol sütun');
    const dragged = w.left;
    await s.page.reload();
    await waitReady(s.page);
    await s.page.waitForTimeout(500);
    w = await ui.columnWidths();
    near(w.left, dragged, L.persistTolPx, 'yenileme sonrası sol sütun korunur');
    near(w.right, L.rightPx, L.panelTolPx, 'yenileme sonrası sağ sütun');

    // Viewport'u başka gruba taşı (Önizleme sekmesi → Sinyaller grubuna)
    const initialCanvas = await ui.canvasInfo();
    const sig = await ui.groupBox('sinyaller');
    const f0 = await s.page.evaluate(() => window.studio.test.frames);
    // grubun içerik alanının ortası = sekme olarak birleştir (kenarlar yeni grup böler); düzen kaydı doğrulanana dek en çok 3 deneme
    const leavesOf = async () => {
      const out = [];
      const walk = (n) => (n?.type === 'leaf' ? out.push(n.data.views) : (n?.data ?? []).forEach?.(walk));
      walk((await ui.hooks.layout()).dock.grid.root);
      return out;
    };
    for (const frac of [0.6, 0.65, 0.55]) {
      await ui.dragPanelTab('Önizleme', { x: sig.x + sig.width / 2, y: sig.y + sig.height * frac });
      await s.page.waitForTimeout(500);
      if ((await leavesOf()).some((v) => v.includes('onizleme') && v.includes('sinyaller'))) break;
    }
    const moved = await ui.canvasInfo();
    expect(moved, 'canvas var').not.toBeNull();
    // Önizleme artık Sinyaller ile aynı grupta (dockview leaf.views)
    const leaves = await leavesOf();
    const group = leaves.find((v) => v.includes('onizleme'));
    expect(group, `Önizleme Sinyaller grubuna taşındı (gruplar: ${JSON.stringify(leaves)})`).toContain('sinyaller');
    // Önizleme eski grubundan ayrılınca Sinyaller grubu sütunu doldurur: canvas kutusu değişir (636 → 744 px ölçüldü)
    expect(moved.boxH, `canvas kutusu taşıma sonrası değişti (yükseklik ${initialCanvas.boxH} → ${moved.boxH})`).not.toBe(initialCanvas.boxH);
    near(moved.width, moved.boxW * moved.dpr, L.canvasTolPx + 1, 'taşıma sonrası canvas genişliği = kutu × DPR');
    near(moved.height, moved.boxH * moved.dpr, L.canvasTolPx + 1, 'taşıma sonrası canvas yüksekliği = kutu × DPR');
    const f1 = await s.page.evaluate(() => window.studio.test.frames);
    await s.page.waitForTimeout(500);
    const f2 = await s.page.evaluate(() => window.studio.test.frames);
    expect(f2, `taşıma sonrası kare sayacı artar (${f0} → ${f1} → ${f2})`).toBeGreaterThan(f1);
    // Sekme grubunda etkin olmayan panelin DOM'u yoktur (dockview): beş çekirdek paneli düzen kaydından doğrula
    const moved5 = Object.keys((await ui.hooks.layout()).dock.panels).sort();
    expect(moved5, 'taşımadan sonra beş çekirdek panel düzende').toEqual([...U.panels].sort());
    await s.shot('e64-viewport-tasindi', 'control');

    // Düzeni sıfırla → varsayılan
    await ui.hooks.resetLayout();
    await s.page.waitForTimeout(600);
    w = await ui.columnWidths();
    near(w.left, L.leftPx, L.panelTolPx, 'sıfırla: sol sütun');
    near(w.right, L.rightPx, L.panelTolPx, 'sıfırla: sağ sütun');
    const back = await ui.canvasInfo();
    expect(back.boxW, 'sıfırla: Önizleme orta sütunda (geniş)').toBeGreaterThan(500);
    near(back.width, back.boxW * back.dpr, L.canvasTolPx + 1, 'sıfırla: canvas genişliği = kutu × DPR');

    // yeniden boyutlandırma sırasında FPS ≥ %90
    const steady = await sampleFrames(s, 2_000);
    const leftNow = await ui.groupBox('sahne');
    const sash2 = await ui.sashNear(leftNow.x + leftNow.width);
    const t = await s.page.evaluate(() => ({ f: window.studio.test.frames, t: performance.now() }));
    const t0 = Date.now();
    while (Date.now() - t0 < L.resizeMs) {
      await ui.dragSash(sash2, 60, 6);
      await ui.dragSash(sash2, -60, 6);
    }
    const t1 = await s.page.evaluate(() => ({ f: window.studio.test.frames, t: performance.now() }));
    const resizeFps = ((t1.f - t.f) * 1000) / (t1.t - t.t);
    console.log(`[e2e] E64 ${proj(studio)}: FPS durağan ${steady.fps.toFixed(1)}, yeniden boyutlandırma ${resizeFps.toFixed(1)} (oran ${(resizeFps / steady.fps).toFixed(3)})`);
    recordMetric(`${proj(studio)}.e64`, { steadyFps: round(steady.fps, 1), resizeFps: round(resizeFps, 1), ratio: round(resizeFps / steady.fps, 3) });
    expect(resizeFps / steady.fps, 'yeniden boyutlandırma FPS / durağan FPS').toBeGreaterThanOrEqual(L.resizeFpsRatioMin);

    // çekirdek panel kapatılamaz: sekmelerde kapat düğmesi yok
    expect(await s.page.locator('.dv-tab').count(), 'her çekirdek panelin sekmesi var').toBeGreaterThanOrEqual(U.panels.length);
    expect(await s.page.locator('.dv-tab .dv-default-tab-action, .dv-tab [aria-label*="apat"]').count(), 'sekmede kapat düğmesi yok').toBe(0);
  });

  test('E64 bozuk düzen kaydı → varsayılan düzen + tek uyarı', async ({ studio }) => {
    const s = await openUi(studio, { projector: false });
    const ui = uiOf(s);
    const { layoutStorageKey } = await import('./helpers/ui.js');
    const key = await layoutStorageKey();
    const warns = [];
    s.page.on('console', (m) => m.type() === 'warning' && m.text().includes('[studio]') && warns.push(m.text()));
    for (const bad of L.badSamples) {
      warns.length = 0;
      await s.page.evaluate(([k, v]) => localStorage.setItem(k, v), [key, bad]);
      await s.page.reload();
      await waitReady(s.page);
      await s.page.waitForTimeout(400);
      expect(warns, `bozuk kayıt ${JSON.stringify(bad)} → tek uyarı`).toHaveLength(1);
      const w = await ui.columnWidths();
      expect(Math.abs(w.left - L.leftPx), `varsayılan sol (${w.left})`).toBeLessThanOrEqual(L.panelTolPx);
      expect(Math.abs(w.right - L.rightPx), `varsayılan sağ (${w.right})`).toBeLessThanOrEqual(L.panelTolPx);
      for (const id of U.panels) expect(await ui.panel(id).count(), `bozuk kayıttan sonra panel ${id}`).toBe(1);
    }
    await s.page.evaluate((k) => localStorage.removeItem(k), key);
  });
});

// =====================================================================================================================
test.describe('E65 tasarım uyumu', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E65 hesaplanmış stil: kontrol 40, çip 28, tutamak 20, panel köşesi 16, font aileleri, zemin renkleri, fontlar yüklü, CSS token dışı renk 0', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    const D = U.design;
    await ui.addFromLibrary(O.names.shape);
    await ui.addFromLibrary('LFO');
    await ui.select(O.names.shape);
    await ui.bind('Konum X', { output: 'Değer' }); // bağ çipi + şerit çipi

    const px = async (loc, prop) => parseFloat((await ui.style(loc.first(), [prop]))[prop]);
    expect(await px(ui.row(O.names.shape), 'height'), 'Outliner satır (kontrol) yüksekliği').toBe(D.controlHeightPx);
    await ui.openLibrary();
    expect(await px(s.page.getByRole('searchbox', { name: 'Kütüphanede ara' }), 'height'), 'arama kutusu (kontrol) yüksekliği').toBe(D.controlHeightPx);
    await ui.openScene();
    expect(await px(s.page.locator('.signal-chip'), 'height'), 'şerit çipi yüksekliği').toBe(D.chipHeightPx);
    expect(await px(ui.param('x').locator('button.st-chip'), 'height'), 'bağ çipi yüksekliği').toBe(D.chipHeightPx);
    expect(await px(ui.param('y').locator('.knob'), 'width'), 'tutamak genişliği').toBe(D.knobPx);
    expect(await px(ui.param('y').locator('.knob'), 'height'), 'tutamak yüksekliği').toBe(D.knobPx);
    const group = ui.panel('inspector').locator('xpath=ancestor::*[contains(@class,"dv-groupview")][1]');
    expect(await px(group, 'border-top-left-radius'), 'panel köşesi').toBe(D.panelRadiusPx);
    expect((await ui.style(ui.panel('inspector').locator('xpath=ancestor::*[contains(@class,"dv-content-container")][1]'), ['background-color']))['background-color'], 'panel zemini #11141a').toBe(D.panelBg);
    expect((await ui.style(s.page.locator('body'), ['background-color']))['background-color'], 'uygulama zemini #0b0d10').toBe(D.appBg);
    const lab = (await ui.style(ui.param('y').locator('.lab'), ['font-family']))['font-family'];
    const val = (await ui.style(ui.param('y').locator('.val'), ['font-family']))['font-family'];
    const first = (f) => f.split(',')[0].trim().replace(/^["']|["']$/g, '');
    console.log(`[e2e] E65 ${proj(studio)}: etiket font-family ${JSON.stringify(lab)}; değer ${JSON.stringify(val)}`);
    expect(first(lab), 'etiket fontu ilk aile').toMatch(new RegExp(`^${D.labelFont}`));
    expect(first(val), 'değer fontu ilk aile').toBe(D.valueFont);
    const fonts = await ui.fontsOk();
    for (const [rule, ok] of Object.entries(fonts)) expect(ok, `document.fonts.check(${rule})`).toBe(true);
    // gerçekten yüklendi (check boş kümede de true döner): Manrope ve DM Mono yüzleri 'loaded'
    const loaded = await s.page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, ''));
    });
    expect(loaded.some((f) => /^Manrope/.test(f)), `Manrope yüzü yüklü (${JSON.stringify([...new Set(loaded)])})`).toBe(true);
    expect(loaded.some((f) => /DM Mono/.test(f)), 'DM Mono yüzü yüklü').toBe(true);

    // CSS taraması: stil dosyalarında (tokens.css hariç) renk literali yok (yorumlar atılır). Dockview'un kendi CSS'i bizim değil.
    const dir = resolve(e2e.appRoot, 'src/ui/styles');
    const offenders = [];
    for (const f of readdirSync(dir).filter((x) => x.endsWith('.css') && x !== 'tokens.css')) {
      const css = readFileSync(resolve(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const hits = css.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/g);
      if (hits) offenders.push(`${f}: ${hits.slice(0, 3).join(' ')}`);
    }
    expect(offenders, 'token dışı renk literali (tokens.css dışında)').toEqual([]);
    await s.shot('e65-tam-arayuz', 'control');
  });
});

// =====================================================================================================================
test.describe('E66 çevrimdışı', () => {
  test.setTimeout(e2e.timeouts.electronTest);

  test('E66 açılıştan K1–K9 akışı sonuna dış ağ isteği 0; fontlar ve atlaslar dist/ içinde', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    // akış: üç nesne ekle, Inspector düzenle, LFO bağla, şerit, düzen sürükle
    await ui.addFromLibrary(O.names.shape);
    await ui.addFromLibrary(O.names.line);
    const text = await ui.addFromLibrary(O.names.text);
    await ui.setText('Metin', O.turkishGlyphs);
    await blur(s);
    await ui.slider('Konum X').press('ArrowRight', 5);
    await ui.addFromLibrary('LFO');
    await ui.select(O.names.text);
    await ui.bind('Konum X', { output: 'Değer' });
    await s.api.frames(30);
    const left = await ui.groupBox('sahne');
    await ui.dragSash(await ui.sashNear(left.x + left.width), 40);
    await s.api.frames(10);
    expect(s.external, `dış ağ isteği (yalnız studio://, localhost, blob:, data: serbest): ${JSON.stringify(s.external)}`).toHaveLength(e2e.ui.offlineMaxExternal);
    expect(Object.keys((await s.api.state()).nodes).length, 'akış tamamlandı').toBe(4);
    expect(text).toBeTruthy();

    // varlıklar derleme çıktısında (CDN yok)
    const dist = resolve(e2e.appRoot, 'dist');
    const assets = existsSync(resolve(dist, 'assets')) ? readdirSync(resolve(dist, 'assets')) : [];
    expect(assets.some((f) => /manrope.*\.woff2$/i.test(f)), 'dist/assets içinde Manrope woff2').toBe(true);
    expect(assets.some((f) => /dm-mono.*\.woff2$/i.test(f)), 'dist/assets içinde DM Mono woff2').toBe(true);
    const atlas = existsSync(resolve(dist, 'fonts/msdf')) ? readdirSync(resolve(dist, 'fonts/msdf')) : [];
    for (const f of ['manrope-700', 'dmmono-400']) {
      expect(atlas, `dist/fonts/msdf/${f}.json`).toContain(`${f}.json`);
      expect(atlas, `dist/fonts/msdf/${f}.png`).toContain(`${f}.png`);
    }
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
  });
});

// =====================================================================================================================
test.describe('E69 bütçe', () => {
  test.setTimeout(120_000);
  const B = U.budget;

  test('E69 20 nesne + 10 bağlantı + Inspector\'da 6 bağlı satır: UI saati p95 ≤ 1,5 ms; kare sayısı ≥ %90; Electron FPS ≥ 0,9 × tazeleme', async ({ studio }) => {
    const s = await openUi(studio);
    const ui = uiOf(s);
    // sahne: 1 LFO + 19 şekil = 20 düğüm; 10 bağlantı (6'sı seçili şekilde: x, y, width, height, rotation, opacity)
    const lfo = await s.api.addNode('lfo');
    await s.api.setParam(lfo, 'rate', 1);
    const shapes = [];
    for (let i = 0; i < B.nodes - 1; i++) shapes.push(await s.api.addNode('shape', { x: -1 + (i % 10) * 0.2, y: i < 10 ? 0.4 : -0.4, width: 0.15, height: 0.15 }));
    const heavy = shapes[0];
    const heavyParams = ['x', 'y', 'width', 'height', 'rotation', 'opacity'];
    expect(heavyParams).toHaveLength(B.boundRows);
    for (const param of heavyParams) await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: heavy, param } });
    for (let i = 1; i <= B.connections - B.boundRows; i++) await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: shapes[i], param: 'rotation' } });
    const st = await s.api.state();
    expect(Object.keys(st.nodes)).toHaveLength(B.nodes);
    expect(Object.keys(st.connections)).toHaveLength(B.connections);

    const fpsOf = async () => (await sampleFrames(s, B.sampleMs)).fps;
    // Inspector kapalı (seçim yok: Inspector boş durumda)
    await ui.openScene();
    await blur(s);
    await s.page.keyboard.press('Escape');
    expect(await ui.hooks.selection(), 'seçim yok').toBeNull();
    await s.api.frames(30);
    const closed1 = await fpsOf();
    // Inspector açık: bağlı 6 satır
    await ui.select(heavy);
    for (const k of heavyParams) await expect(ui.param(k).locator('button.st-chip').first(), `bağlı satır ${k}`).toBeVisible();
    await s.page.waitForTimeout(9_000); // UI saati ölçüm penceresi (240 tur / 30 Hz = 8 s) bu sahneyle dolsun
    const uiStats = await ui.hooks.stats();
    const open = await fpsOf();
    await blur(s);
    await s.page.keyboard.press('Escape');
    await s.api.frames(30);
    const closed2 = await fpsOf();
    const closed = (closed1 + closed2) / 2;
    const hz = studio.isElectron ? await s.electron.app.evaluate(({ screen }) => screen.getPrimaryDisplay().displayFrequency) : null;
    console.log(`[e2e] E69 ${proj(studio)}: UI saati p95 ${uiStats.p95Ms.toFixed(3)} ms (tur ${uiStats.ticks}, abone ${uiStats.subscribers}); FPS Inspector kapalı ${closed1.toFixed(1)}/${closed2.toFixed(1)}, açık ${open.toFixed(1)} (oran ${(open / closed).toFixed(3)}); ekran tazeleme ${hz}`);
    recordMetric(`${proj(studio)}.e69`, { uiP95Ms: round(uiStats.p95Ms, 3), fpsClosed: round(closed, 1), fpsOpen: round(open, 1), ratio: round(open / closed, 3), refreshHz: hz });
    expect(uiStats.p95Ms, `UI saati p95 ${uiStats.p95Ms.toFixed(3)} ms`).toBeLessThanOrEqual(B.uiP95Ms);
    expect(open / closed, `Inspector açıkken kare sayısı / kapalıyken = ${(open / closed).toFixed(3)}`).toBeGreaterThanOrEqual(B.frameRatioMin);
    if (studio.isElectron) {
      expect(hz, 'ekran tazeleme bilgisi').toBeGreaterThan(0);
      expect(open, `Electron FPS ${open.toFixed(1)} ≥ ${B.refreshRatioMin} × ${hz} Hz`).toBeGreaterThanOrEqual(B.refreshRatioMin * hz);
    }
    await s.shot('e69-yuk-tam-arayuz', 'control');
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
