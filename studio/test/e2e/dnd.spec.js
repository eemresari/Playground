// F9b-1 sürükle-bırak e2e'si (T53a): E124 Kütüphane → önizleme, E125 Kütüphane → Outliner/spring-load/sekme başlığı,
// E126 dosya bırakma, E127 vurgu çerçevesi, E128 regresyon + FPS. Yöntem: sentetik DataTransfer + dispatchEvent (assets.spec emsali).
// Okuma window.studio.test (düğüm sayısı, seçim); toast = console.warn `[studio] …` (tarayıcı notify). Yalnız chromium.
import { readFileSync } from 'node:fs';
import { test, expect } from './helpers/studio.js';
import { config } from '../../src/config.js';
import { openUi, uiOf } from './helpers/ui-flows.js';
import { fixturePath, fixtureMime } from './helpers/assets.js';
import { toPage } from './helpers/edit.js';

const D = config.ui.dnd;
const stage = (s) => s.page.locator('.vp-stage');
const list = (s) => s.page.locator('.outliner-list[aria-label="Sahne nesneleri"]'); // F10a1: Çıktı efektleri listesi de .outliner-list
const nodeCount = async (s) => Object.keys((await s.api.state()).nodes).length;
const selected = (s) => s.page.evaluate(() => window.studio.test.ui.selection());
const sleep = (s, ms) => s.page.waitForTimeout(ms);
const warns = (page) => {
  const l = [];
  page.on('console', (m) => m.type() === 'warning' && l.push(m.text()));
  return l;
};

/** Sayfa içinde DataTransfer kurar: { operator?, plain?, files?: [{name,type,b64}] }. */
async function makeDt(page, spec) {
  return page.evaluateHandle(({ spec, mime }) => {
    const t = new DataTransfer();
    if (spec.operator !== undefined) t.setData(mime, spec.operator);
    if (spec.fx !== undefined) t.setData(spec.fxMime, spec.fx);
    if (spec.plain !== undefined) t.setData('text/plain', spec.plain);
    for (const f of spec.files ?? []) {
      const bytes = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0));
      t.items.add(new File([bytes], f.name, { type: f.type }));
    }
    return t;
  }, { spec: { ...spec, fxMime: D.fxMime }, mime: D.operatorMime });
}
const op = (id) => ({ operator: id });

/** Olay dizisi gönder (locator'a). */
async function fire(loc, dt, types) {
  for (const t of types) await loc.dispatchEvent(t, { dataTransfer: dt });
}
const DROP = ['dragenter', 'dragover', 'drop'];

/** Bırakma: dt kurar, olayları yollar, dt'yi bırakır. */
async function dropOn(s, loc, spec, types = DROP) {
  const dt = await makeDt(s.page, spec);
  await fire(loc, dt, types);
  await dt.dispose();
}
const settle = (s) => s.api.frames(3);

async function open(studio) {
  const s = await openUi(studio, { projector: false });
  return { s, ui: uiOf(s) };
}

test.describe('E124 Kütüphane → önizleme (K87, K88)', () => {
  test('E124 draggable + MIME; bırak → +1 düğüm, seçili, tek undo; bilinmeyen id → düğüm yok + uyarı', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.openLibrary();
    const items = s.page.locator('.library-item[draggable="true"]');
    expect(await items.count(), 'sürüklenebilir öğe').toBeGreaterThan(0);
    const first = items.first();
    const opId = await first.getAttribute('data-operator');
    expect(opId).toBeTruthy();
    // gerçek dragstart → MIME
    const mime = await first.evaluate((el, m) => {
      let got = null;
      const dt = new DataTransfer();
      const ev = new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt });
      el.dispatchEvent(ev);
      got = dt.getData(m);
      return got;
    }, D.operatorMime);
    expect(mime, 'dragstart MIME = data-operator').toBe(opId);
    // F15b2: panel kalıcı; sürüklerken data-dragging yok, panel görünür
    await expect(s.page.locator('aside.lib-dock'), 'sürüklerken panel görünür').toBeVisible();

    const n0 = await nodeCount(s);
    const h0 = await ui.history();
    await dropOn(s, stage(s), op(opId));
    await settle(s);
    expect(await nodeCount(s), '+1 düğüm').toBe(n0 + 1);
    await expect(s.page.locator('aside.lib-dock'), 'bırakınca panel açık kalır').toBeVisible();
    const id = (await s.api.state()).order.at(-1);
    expect(await selected(s), 'yeni düğüm seçili').toBe(id);
    expect((await ui.history()).undo - h0.undo, 'tek geri alma adımı').toBe(1);
    await s.page.evaluate(() => document.activeElement?.blur?.()); // panel açıkken ⌘Z için odak metin alanında olmasın
    await ui.undo();
    await settle(s);
    expect(await nodeCount(s), 'tek undo geri alır').toBe(n0);
    // C6d (e): gerçek fare sürüklemesi (dropEffect gerçek): bırakma +1 düğüm ekler, panel açık kalır
    await ui.openLibrary();
    {
      const a = await s.page.locator('aside.lib-dock .library-item[draggable="true"]').first().boundingBox();
      const b = await stage(s).boundingBox();
      await s.page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await s.page.mouse.down();
      await s.page.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2 + 10, { steps: 4 });
      await expect(s.page.locator('aside.lib-dock'), 'sürüklerken panel görünür').toBeVisible();
      await expect(s.page.locator('aside.lib-dock'), 'data-dragging yok').not.toHaveAttribute('data-dragging', /.*/);
      await s.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
      await s.page.mouse.up();
    }
    await settle(s);
    expect(await nodeCount(s), 'gerçek sürükle-bırak +1').toBe(n0 + 1);
    await expect(s.page.locator('aside.lib-dock'), 'bırakmadan sonra panel açık').toBeVisible();
    await s.page.evaluate(() => document.activeElement?.blur?.());
    await ui.undo();
    await settle(s);
    expect(await nodeCount(s), 'gerçek bırakmanın undo\'su').toBe(n0);

    const w = warns(s.page);
    await dropOn(s, stage(s), op('yok-boyle-bir-operator'));
    await settle(s);
    await sleep(s, 100);
    expect(await nodeCount(s), 'bilinmeyen id → düğüm yok').toBe(n0);
    expect(w.filter((x) => x.includes('[studio]')).length, 'uyarı (toast)').toBeGreaterThanOrEqual(1);

    // --- F14c C5: .studyo bırakma (File.text()) ------------------------------------------------------------------------
    await test.step('proje bırakma: temiz açılış, kirli + Vazgeç korur, bozuk ret, .txt açmaz, Ayarlar açıkken yok sayılır', async () => {
      const seen = [];
      let answer = 'accept';
      s.page.on('dialog', async (d) => {
        seen.push({ type: d.type(), message: d.message() });
        if (answer === 'accept') await d.accept();
        else await d.dismiss();
      });
      const b64 = (t) => Buffer.from(t, 'utf8').toString('base64');
      const download = async (name) => {
        const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
        return readFileSync(await dl.path(), 'utf8').replace(/"name"\s*:\s*"[^"]*"/, `"name":${JSON.stringify(name)}`);
      };
      const file = (name, text) => ({ files: [{ name, type: '', b64: b64(text) }] });
      const names = async () => Object.values((await s.api.state()).nodes).map((n) => n.operator ?? n.type).sort();
      const dirty = () => s.page.locator('.app-dirty').isVisible();

      // iki geçerli proje metni: A = 1 shape, B = boş
      await s.api.newProject();
      await s.api.addNode('shape');
      const textA = await download('Proje A');
      await s.api.newProject();
      const textB = await download('Proje B');
      expect(JSON.parse(textA).format, 'indirilen metin proje dosyası').toBe('playground');

      // temiz durum + sahne önizlemesine bırak → doğrudan açılır (onay yok)
      seen.length = 0;
      await dropOn(s, stage(s), file('a.studyo', textA));
      await expect.poll(async () => (await names()).length, { message: 'temiz: proje açıldı' }).toBe(1);
      expect(seen, 'temiz durumda onay sorulmaz').toHaveLength(0);
      expect((await s.api.state()).meta.name, 'proje adı uzantısız').toBe('Proje A');

      // kirli + pencere kalkanına (gövde) bırak → onay; Vazgeç durumu korur
      await s.api.addNode('shape');
      await expect.poll(dirty, { message: 'değişiklik sonrası kirli', timeout: 5_000 }).toBe(true);
      const keep = JSON.stringify(await s.api.state());
      answer = 'dismiss';
      seen.length = 0;
      await dropOn(s, s.page.locator('body'), file('b.studyo', textB));
      await expect.poll(() => seen.length, { message: 'kirli: Kaydet/Vazgeç onayı sorulur' }).toBeGreaterThanOrEqual(1);
      await settle(s);
      expect(seen[0].type).toBe('confirm');
      expect(JSON.stringify(await s.api.state()), 'Vazgeç: durum aynı').toBe(keep);

      // bozuk dosya: onay yok, durum aynı, hata iletisi
      seen.length = 0;
      const logs = [];
      s.page.on('console', (m) => logs.push(m.text()));
      await dropOn(s, stage(s), file('bozuk.studyo', '{bu json degil'));
      await expect.poll(() => logs.some((l) => l.includes('Proje açılamadı')), { message: 'bozuk dosya: hata iletisi' }).toBe(true);
      expect(seen, 'bozuk dosyada onay sorulmaz').toHaveLength(0);
      expect(JSON.stringify(await s.api.state()), 'bozuk dosya durumu değiştirmez').toBe(keep);
      s.errors.splice(0, s.errors.length, ...s.errors.filter((e) => !/Proje açılamadı/.test(e))); // beklenen hata iletisi

      // .txt pencere kalkanına bırakılınca proje açılmaz (geçerli proje metni olsa bile)
      await dropOn(s, s.page.locator('body'), file('notlar.txt', textB));
      await settle(s);
      await sleep(s, 150);
      expect(seen, '.txt onay sorduracak açılış başlatmaz').toHaveLength(0);
      expect(JSON.stringify(await s.api.state()), '.txt proje açmaz').toBe(keep);

      // Ayarlar (dialog[open]) açıkken .studyo bırakma yok sayılır (temiz duruma geçip denenir: açılsaydı düğüm sayısı değişirdi)
      answer = 'accept';
      await s.page.locator('.app-settings').click();
      expect(await s.page.locator('dialog.vz-dialog').evaluate((d) => d.open), 'Ayarlar açık').toBe(true);
      seen.length = 0;
      await dropOn(s, s.page.locator('body'), file('b.studyo', textB));
      await settle(s);
      await sleep(s, 150);
      expect(seen, 'Ayarlar açıkken bırakma onay bile sorduracak işlem başlatmaz').toHaveLength(0);
      expect(JSON.stringify(await s.api.state()), 'Ayarlar açıkken bırakma yok sayılır').toBe(keep);
      await s.page.keyboard.press('Escape');
    });

    // --- F15b T6: boş durum ipucu, Outliner/Canlı/Ekle katmanı/hedef dışı bırakma -------------------------------------
    await test.step('F15b: vp-empty-hint, .outliner-empty hedefi, Canlı reddi, Ekle katmanı bırakma (E126), hedef dışı png', async () => {
      const png = { name: 'dort-renk.png', type: fixtureMime('dort-renk.png'), b64: readFileSync(fixturePath('dort-renk.png')).toString('base64') };
      await s.api.newProject();
      await settle(s);
      expect(await nodeCount(s), 'yeni proje boş').toBe(0);
      const hint = s.page.getByTestId('vp-empty-hint');
      await expect(hint, 'boş sahnede ipucu görünür').toBeVisible();
      await expect(hint).toContainText('sürükle');
      const n0 = await nodeCount(s);
      await dropOn(s, s.page.locator('.outliner-empty'), op(opId));
      await settle(s);
      expect(await nodeCount(s), '.outliner-empty hedefi: +1').toBe(n0 + 1);
      await expect(hint, '≥1 düğümde ipucu gizli').toBeHidden();

      // Canlı: bırakma reddedilir + uyarı; Sahne'ye dönünce çalışır
      await s.page.evaluate(() => document.activeElement?.blur?.());
      await s.page.keyboard.press('Tab');
      await expect(s.page.locator('[data-scene-mode="1"]'), 'Canlı açık').toHaveCount(1);
      const wl = warns(s.page);
      await dropOn(s, stage(s), op(opId));
      await settle(s);
      await sleep(s, 100);
      expect(await nodeCount(s), 'Canlı: düğüm eklenmez').toBe(n0 + 1);
      expect(wl.some((x) => x.includes('Canlı modda nesne eklenmez')), `Canlı uyarısı: ${JSON.stringify(wl)}`).toBe(true);
      await dropOn(s, stage(s), { files: [png] });
      await settle(s);
      await sleep(s, 100);
      expect(await nodeCount(s), 'Canlı: png de eklenmez').toBe(n0 + 1);
      await s.page.keyboard.press('Tab');
      await expect(s.page.locator('[data-scene-mode="1"]'), 'Sahne\'ye dönüldü').toHaveCount(0);
      await dropOn(s, stage(s), op(opId));
      await settle(s);
      expect(await nodeCount(s), 'Sahne\'de bırakma çalışır').toBe(n0 + 2);

      // E126: Ekle katmanı gövdesine png → içe aktarılır, katman kapanır
      await ui.openLibrary();
      expect(await s.page.locator('aside.lib-dock p.lib-hint').count(), 'lib-hint DOM\'da').toBe(1);
      await dropOn(s, s.page.locator('aside.lib-dock .lib-dock-body'), { files: [png] });
      await expect.poll(() => nodeCount(s), { message: 'katman gövdesine png: +1' }).toBe(n0 + 3);
      await expect(s.page.locator('aside.lib-dock'), 'png sonrası panel açık kalır').toBeVisible();

      // katmandaki bırakma alanına .studyo → proje açılır
      const [dl] = await Promise.all([s.page.waitForEvent('download'), s.api.saveProjectAs()]);
      const studyo = readFileSync(await dl.path(), 'utf8');
      const total = await nodeCount(s);
      await s.api.newProject();
      await settle(s);
      await ui.openLibrary();
      await dropOn(s, s.page.locator('aside.lib-dock .drop-zone'), { files: [{ name: 'p.studyo', type: '', b64: Buffer.from(studyo, 'utf8').toString('base64') }] });
      await expect.poll(() => nodeCount(s), { message: 'katman bırakma alanı .studyo açar' }).toBe(total);
      await s.page.keyboard.press('Escape');

      // hedef dışı (body) png: düğüm yok, ≤1 uyarı, konsol hatası 0
      const w2 = warns(s.page);
      const e0 = s.errors.length;
      await dropOn(s, s.page.locator('body'), { files: [png] });
      await settle(s);
      await sleep(s, 200);
      expect(await nodeCount(s), 'body\'ye png: düğüm eklenmez').toBe(total);
      const bw = w2.filter((x) => x.includes('Buraya bırakılamaz'));
      expect(bw.length, `tek 'Buraya bırakılamaz' uyarısı: ${JSON.stringify(w2)}`).toBe(1);
      expect(w2.filter((x) => x.includes('[studio]')).length, '≤1 uyarı').toBeLessThanOrEqual(1);
      expect(s.errors.slice(e0), 'konsol hatası 0').toEqual([]);
    });

    // --- F19b2 K26/K27: fx kartı → nesne (ADR-0042) -----------------------------------------------------------------------
    await test.step('F19b2 K26/K27: fx kartı nesneye/boş alana/Sahne satırına/fx bölümüne; beden efekti reddi', async () => {
      await s.api.newProject();
      await settle(s);
      const fxOp = 'rgbKaydirFx';
      const fxd = (id) => ({ operator: id, fx: id });
      const A = await s.api.addNode('shape', { form: 'rect', x: -0.6, y: 0, width: 0.3, height: 0.3, color: '#ffffff' });
      const B = await s.api.addNode('shape', { form: 'rect', x: 0.6, y: 0, width: 0.3, height: 0.3, color: '#ffffff' });
      await settle(s);
      const fxNodes = async () => { const st = await s.api.state(); return st.order.filter((i) => st.nodes[i].kind === 'fx').map((i) => ({ id: i, ...st.nodes[i] })); };
      const msg = () => s.page.locator('.app-message').innerText();
      // kart dragstart: ek MIME
      await ui.openLibrary();
      const card = s.page.locator('.library-item[data-kind="fx"]').first();
      expect(await card.count(), 'fx kartı var').toBeGreaterThan(0);
      const types = await card.evaluate((el) => { const dt = new DataTransfer(); el.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt })); return [...dt.types]; });
      expect(types, 'fx kartı ek MIME yazar').toContain(D.fxMime);
      await s.page.keyboard.press('Escape');
      const pa = await toPage(s, -0.6, 0);
      const pe = await toPage(s, 0, 0.8); // boş alan (nesne yok)
      const at = (p) => ({ clientX: p.x, clientY: p.y });
      const fireAt = async (p, dt, types) => { for (const t of types) await stage(s).dispatchEvent(t, { dataTransfer: dt, ...at(p) }); };
      // dragover → vurgu, drop → kalkar
      let dt = await makeDt(s.page, fxd(fxOp));
      await fireAt(pa, dt, ['dragenter', 'dragover']);
      await expect(s.page.locator('.vp-edit-drop-target'), 'dragover: nesne vurgusu').toHaveCount(1);
      await fireAt(pa, dt, ['drop']);
      await dt.dispose();
      await settle(s);
      await expect(s.page.locator('.vp-edit-drop-target'), 'bırakınca vurgu kalkar').toHaveCount(0);
      let fx = await fxNodes();
      expect(fx.length, 'nesne üstüne bırakma +1 fx').toBe(1);
      expect(fx[0].targets, 'targets=[A]').toEqual([A]);
      const h0 = await ui.history();
      await s.page.evaluate(() => document.activeElement?.blur?.());
      await ui.undo();
      await settle(s);
      expect((await fxNodes()).length, 'tek ⌘Z fx düğümünü kaldırır').toBe(0);
      expect((await ui.history()).undo, 'tek adım').toBe(h0.undo - 1);
      // boş alan → targets yok
      dt = await makeDt(s.page, fxd(fxOp));
      await fireAt(pe, dt, ['dragenter', 'dragover']);
      await expect(s.page.locator('.vp-edit-drop-target'), 'boş alanda vurgu yok').toHaveCount(0);
      await fireAt(pe, dt, ['drop']);
      await dt.dispose();
      await settle(s);
      fx = await fxNodes();
      expect(fx.length, 'boş alana bırakma +1 fx').toBe(1);
      expect(fx[0].targets, 'boş alan: targets yok').toBeUndefined();
      await s.page.evaluate(() => document.activeElement?.blur?.());
      await ui.undo();
      await settle(s);
      // Sahne nesne satırı (K27)
      const rowA = list(s).locator(`[data-node-id="${A}"]`);
      dt = await makeDt(s.page, fxd(fxOp));
      await fire(rowA, dt, ['dragenter', 'dragover']);
      await expect(rowA, 'satır vurgusu').toHaveClass(/is-drop-over/);
      await fire(rowA, dt, ['drop']);
      await dt.dispose();
      await settle(s);
      fx = await fxNodes();
      expect(fx.length, 'satıra bırakma +1 fx').toBe(1);
      expect(fx[0].targets, 'satır: targets=[A]').toEqual([A]);
      const fx1 = fx[0].id;
      await expect(s.page.locator(`[data-testid="fx-row-target"]`).first(), 'fx satırı hedef metni').toBeVisible();
      await expect(s.page.locator(`[data-fx-target="objects"]`), 'fx satırı data-fx-target').toHaveCount(1);
      // A zaten katmanda: sahnedeki A'ya ikinci fx → katmana katılır + ileti
      dt = await makeDt(s.page, fxd('bloomFx'));
      await fireAt(pa, dt, ['dragenter', 'dragover', 'drop']);
      await dt.dispose();
      await settle(s);
      fx = await fxNodes();
      expect(fx.length, 'ikinci fx eklendi').toBe(2);
      expect(fx[1].targets, 'katman kümesi korunur').toEqual([A]);
      await expect(s.page.locator('.app-message'), 'katılma iletisi').toContainText('Katmana eklendi: 1 nesne');
      // fx bölümüne bırakma → tüm çıktı
      const sec = s.page.locator('.outliner-list').filter({ hasNot: s.page.locator('[aria-label="Sahne nesneleri"]') }).first();
      const before = (await fxNodes()).length;
      dt = await makeDt(s.page, fxd(fxOp));
      const fxSec = s.page.locator('[data-testid="fx-row-target"]').first().locator('xpath=ancestor::*[contains(@class,"outliner-list")][1]');
      await fire(fxSec, dt, DROP);
      await dt.dispose();
      await settle(s);
      fx = await fxNodes();
      expect(fx.length, 'fx bölümüne bırakma +1').toBe(before + 1);
      expect(fx.at(-1).targets, 'fx bölümü: tüm çıktı (targets yok)').toBeUndefined();
      void sec; void fx1; void B;
      // fx kartı beden efekti nesnesine (bodyLight) bırakılınca reddedilir
      const body = await s.api.addNode('gommage', {});
      await settle(s);
      const n1 = (await fxNodes()).length;
      dt = await makeDt(s.page, fxd(fxOp));
      await fire(list(s).locator(`[data-node-id="${body}"]`), dt, DROP);
      await dt.dispose();
      await settle(s);
      expect((await fxNodes()).length, 'beden efektine bırakma: düğüm eklenmez').toBe(n1);
      await expect(s.page.locator('.app-message'), 'ret iletisi').toContainText('Efekt eklenmedi');
      void msg;
    });
  });
});
