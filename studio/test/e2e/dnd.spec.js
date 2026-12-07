// F9b-1 sürükle-bırak e2e'si (T53a): E124 Kütüphane → önizleme, E125 Kütüphane → Outliner/spring-load/sekme başlığı,
// E126 dosya bırakma, E127 vurgu çerçevesi, E128 regresyon + FPS. Yöntem: sentetik DataTransfer + dispatchEvent (assets.spec emsali).
// Okuma window.studio.test (düğüm sayısı, seçim); toast = console.warn `[studio] …` (tarayıcı notify). Yalnız chromium.
import { test, expect } from './helpers/studio.js';
import { config } from '../../src/config.js';
import { openUi, uiOf } from './helpers/ui-flows.js';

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
    if (spec.plain !== undefined) t.setData('text/plain', spec.plain);
    for (const f of spec.files ?? []) {
      const bytes = Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0));
      t.items.add(new File([bytes], f.name, { type: f.type }));
    }
    return t;
  }, { spec, mime: D.operatorMime });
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

    const n0 = await nodeCount(s);
    const h0 = await ui.history();
    await dropOn(s, stage(s), op(opId));
    await settle(s);
    expect(await nodeCount(s), '+1 düğüm').toBe(n0 + 1);
    const id = (await s.api.state()).order.at(-1);
    expect(await selected(s), 'yeni düğüm seçili').toBe(id);
    expect((await ui.history()).undo - h0.undo, 'tek geri alma adımı').toBe(1);
    await ui.undo();
    await settle(s);
    expect(await nodeCount(s), 'tek undo geri alır').toBe(n0);

    const w = warns(s.page);
    await dropOn(s, stage(s), op('yok-boyle-bir-operator'));
    await settle(s);
    await sleep(s, 100);
    expect(await nodeCount(s), 'bilinmeyen id → düğüm yok').toBe(n0);
    expect(w.filter((x) => x.includes('[studio]')).length, 'uyarı (toast)').toBeGreaterThanOrEqual(1);
  });
});
