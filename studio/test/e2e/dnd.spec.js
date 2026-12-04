// F9b-1 sürükle-bırak e2e'si (T53a): E124 Kütüphane → önizleme, E125 Kütüphane → Outliner/spring-load/sekme başlığı,
// E126 dosya bırakma, E127 vurgu çerçevesi, E128 regresyon + FPS. Yöntem: sentetik DataTransfer + dispatchEvent (assets.spec emsali).
// Okuma window.studio.test (düğüm sayısı, seçim); toast = console.warn `[studio] …` (tarayıcı notify). Yalnız chromium.
import { readFileSync } from 'node:fs';
import { test, expect } from './helpers/studio.js';
import { config } from '../../src/config.js';
import { openUi, uiOf } from './helpers/ui-flows.js';
import { sampleFrames } from './helpers/scene.js';
import { recordMetric } from './helpers/metrics.js';
import { fixturePath } from './helpers/assets.js';

const D = config.ui.dnd;
const stage = (s) => s.page.locator('.vp-stage');
const list = (s) => s.page.locator('.outliner-list[aria-label="Sahne nesneleri"]'); // F10a1: Çıktı efektleri listesi de .outliner-list
const tabScene = (s) => s.page.locator('#sol-tab-sahne');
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
const fileSpec = (name, type) => ({ name, type, b64: readFileSync(fixturePath(name)).toString('base64') });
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

test.describe('E125 Kütüphane → Outliner / spring-load / sekme (K89)', () => {
  test('E125a Sahne sekmesinde Outliner\'a bırak → +1, satır görünür + seçili', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.openScene();
    const n0 = await nodeCount(s);
    await dropOn(s, list(s), op('shape'));
    await settle(s);
    expect(await nodeCount(s)).toBe(n0 + 1);
    const id = (await s.api.state()).order.at(-1);
    await expect(ui.row(id)).toBeVisible();
    expect(await ui.selectedId()).toBe(id);
  });

  test('E125b spring-load: ≥500 ms üstünde → Sahne ≤800 ms; erken dragleave → açılmaz; sekme başlığına drop → +1; sonra outliner drop', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.openLibrary();
    const isOpen = () => tabScene(s).getAttribute('aria-selected');
    expect(await isOpen(), 'başlangıç: Sahne kapalı').toBe('false');
    const tab = tabScene(s);

    // erken ayrılma
    let dt = await makeDt(s.page, op('shape'));
    await fire(tab, dt, ['dragenter', 'dragover']);
    await sleep(s, D.springLoadMs * 0.4);
    await fire(tab, dt, ['dragleave']);
    await sleep(s, D.springLoadMs * 1.5);
    expect(await isOpen(), 'erken dragleave → açılmaz').toBe('false');
    await dt.dispose();

    // tam bekleme
    dt = await makeDt(s.page, op('shape'));
    const t0 = Date.now();
    await fire(tab, dt, ['dragenter', 'dragover']);
    await expect.poll(isOpen, { timeout: 800, intervals: [25] }).toBe('true');
    const ms = Date.now() - t0;
    recordMetric('chromium.E125.springLoadMs', ms);
    expect(ms, 'spring-load ≥ springLoadMs').toBeGreaterThanOrEqual(D.springLoadMs - 50);

    // spring sonrası kaynak (Kütüphane) gizli: Outliner'a drop hâlâ ekler
    const n0 = await nodeCount(s);
    await fire(list(s), dt, DROP);
    await dt.dispose();
    await settle(s);
    expect(await nodeCount(s), 'spring-load sonrası outliner drop').toBe(n0 + 1);

    // sekme başlığına doğrudan drop
    await ui.openLibrary();
    await dropOn(s, tab, op('shape'));
    await settle(s);
    expect(await nodeCount(s), 'sekme başlığına drop → +1').toBe(n0 + 2);
    expect(await isOpen(), 'bırakma Sahne\'yi açar').toBe('true');
  });

  test('E125c gerçek fare sürüklemesi (Playwright dragTo): Kütüphane → önizleme ve spring sonrası Outliner', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.openLibrary();
    const item = s.page.locator('.library-item[draggable="true"]').first();
    const n0 = await nodeCount(s);
    await item.dragTo(stage(s));
    await settle(s);
    expect(await nodeCount(s), 'gerçek sürükleme → önizleme +1').toBe(n0 + 1);
    // spring-load ile Outliner'a gerçek sürükleme
    const a = await item.boundingBox();
    const b = await tabScene(s).boundingBox();
    await s.page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await s.page.mouse.down();
    await s.page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await sleep(s, D.springLoadMs + 200);
    const sceneOpen = await tabScene(s).getAttribute('aria-selected');
    const l = await list(s).boundingBox();
    if (l) await s.page.mouse.move(l.x + l.width / 2, l.y + Math.min(l.height / 2, 40), { steps: 10 });
    await s.page.mouse.up();
    await settle(s);
    expect(sceneOpen, 'gerçek sürükleme: spring-load Sahne\'yi açtı').toBe('true');
    expect(await nodeCount(s), 'spring sonrası gerçek bırakma +1').toBe(n0 + 2);
  });
});

test.describe('E126 dosya bırakma (K90, K91)', () => {
  const FILES = [
    ['dort-renk.png', 'image/png'],
    ['hareket.webm', 'video/webm'],
    ['kutu-draco.glb', 'model/gltf-binary'],
  ];

  for (const [where, getLoc] of [['önizleme', (s) => stage(s)], ['Outliner', (s) => list(s)]]) {
    test(`E126 ${where}: 3 dosya → 3 düğüm, son nesne seçili, tek undo`, async ({ studio }) => {
      const { s, ui } = await open(studio);
      await ui.openScene();
      const n0 = await nodeCount(s);
      const h0 = await ui.history();
      await dropOn(s, getLoc(s), { files: FILES.map(([n, t]) => fileSpec(n, t)) });
      await expect.poll(() => nodeCount(s), { timeout: 15000 }).toBe(n0 + 3);
      await settle(s);
      const st = await s.api.state();
      expect(await selected(s), 'son nesne seçili').toBe(st.order.at(-1));
      expect((await ui.history()).undo - h0.undo, 'tek geri alma adımı').toBe(1);
      await ui.undo();
      await settle(s);
      expect(await nodeCount(s), 'tek undo hepsini geri alır').toBe(n0);
    });
  }

  test('E126 desteklenmeyen dosya → düğüm yok + uyarı', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.openScene();
    const w = warns(s.page);
    const n0 = await nodeCount(s);
    await dropOn(s, stage(s), { files: [{ name: 'not.txt', type: 'text/plain', b64: Buffer.from('merhaba').toString('base64') }] });
    await sleep(s, 500);
    expect(await nodeCount(s)).toBe(n0);
    expect(w.filter((x) => x.includes('[studio]')).length, 'uyarı').toBeGreaterThanOrEqual(1);
  });

  test('E126 Inspector üstüne dosya → düğüm yok, URL sabit', async ({ studio }) => {
    const { s, ui } = await open(studio);
    const url = s.page.url();
    const n0 = await nodeCount(s);
    await ui.openLibrary();
    await ui.addFromLibrary('shape');
    const n1 = await nodeCount(s);
    expect(n1).toBe(n0 + 1);
    const dt = await makeDt(s.page, { files: [fileSpec('dort-renk.png', 'image/png')] });
    // varsayılan davranış engellenmediyse tarayıcı gezinirdi: drop olayının iptal edilip edilmediğini de ölç
    const prevented = await s.page.locator('.st-inspector').evaluate((el, d) => {
      const ev = new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: d });
      el.dispatchEvent(ev);
      return ev.defaultPrevented;
    }, dt);
    await dt.dispose();
    await sleep(s, 500);
    expect(await nodeCount(s), 'Inspector drop → düğüm yok').toBe(n1);
    expect(s.page.url(), 'URL sabit').toBe(url);
    recordMetric('chromium.E126.inspectorDropDefaultPrevented', prevented);
  });
});

test.describe('E127 vurgu çerçevesi (K92)', () => {
  const over = (loc) => loc.getAttribute('data-drop-over');
  const shadow = (loc) => loc.evaluate((el) => getComputedStyle(el).boxShadow);
  const gone = async (s, loc) => { await s.api.frames(1); expect(await over(loc), 'vurgu ≤1 rAF kalkar').toBeNull(); };

  test('E127 görünür + hesaplanan box-shadow; çocuk geçişinde kalır; drop/dragleave/dragend/Esc sonrası kalkar', async ({ studio }) => {
    const { s } = await open(studio);
    for (const [name, loc] of [['stage', stage(s)], ['outliner', list(s)], ['tab', tabScene(s)]]) {
      await s.page.locator('#sol-tab-kutuphane').click(); // sekme açıksa kapalı olsun
      if (name === 'outliner') await tabScene(s).click();
      const dt = await makeDt(s.page, op('shape'));
      await fire(loc, dt, ['dragenter', 'dragover']);
      await expect(loc, `${name} data-drop-over`).toHaveAttribute('data-drop-over', 'true');
      expect(await shadow(loc), `${name} box-shadow ≠ none`).not.toBe('none');

      // dragleave → kalkar
      await fire(loc, dt, ['dragleave']);
      await gone(s, loc);

      // çocuk geçişi: enter(parent) → enter(child) → leave(parent) ⇒ vurgu kalır
      await fire(loc, dt, ['dragenter']);
      const child = loc.locator('*').first();
      if (await child.count()) {
        await fire(child, dt, ['dragenter']);
        await fire(loc, dt, ['dragleave']);
        await s.api.frames(2);
        expect(await over(loc), `${name} çocuk geçişinde vurgu kalır`).toBe('true');
        await fire(child, dt, ['dragleave']);
        await gone(s, loc);
      } else await fire(loc, dt, ['dragleave']);

      // window dragend
      await fire(loc, dt, ['dragenter', 'dragover']);
      await expect(loc).toHaveAttribute('data-drop-over', 'true');
      await s.page.evaluate(() => window.dispatchEvent(new Event('dragend')));
      await gone(s, loc);

      // Esc
      await fire(loc, dt, ['dragenter', 'dragover']);
      await expect(loc).toHaveAttribute('data-drop-over', 'true');
      await s.page.keyboard.press('Escape');
      await gone(s, loc);

      // drop
      if (name !== 'tab') {
        await fire(loc, dt, DROP);
        await gone(s, loc);
      }
      await dt.dispose();
    }
  });

  test('E127 kabul edilmeyen sürükleme (yalnız text/plain) vurgulamaz, eklemez', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.openScene();
    const n0 = await nodeCount(s);
    for (const loc of [stage(s), list(s), tabScene(s)]) {
      const dt = await makeDt(s.page, { plain: 'x' });
      await fire(loc, dt, ['dragenter', 'dragover']);
      await s.api.frames(2);
      expect(await loc.getAttribute('data-drop-over'), 'vurgu yok').toBeNull();
      await fire(loc, dt, ['drop']);
      await dt.dispose();
    }
    await settle(s);
    expect(await nodeCount(s)).toBe(n0);
  });
});

test.describe('E128 regresyon + FPS (K93, K94)', () => {
  test('E128 Outliner satır sıralama (node.move) + Kütüphane bırakma kutusu çalışır', async ({ studio }) => {
    const { s, ui } = await open(studio);
    const a = await ui.addFromLibrary('shape');
    const b = await ui.addFromLibrary('shape');
    await ui.openScene();
    const n0 = await nodeCount(s);
    const h0 = await ui.history();
    const before = await ui.rowIds();
    await ui.dragRow(b, a, { above: false });
    await settle(s);
    const after = await ui.rowIds();
    expect(after, 'satır sırası değişti').not.toEqual(before);
    expect((await ui.history()).undo - h0.undo, 'node.move tek adım').toBe(1);
    expect(await nodeCount(s), 'sıralama düğüm eklemez').toBe(n0);

    // Kütüphane bırakma kutusu
    await ui.openLibrary();
    const zone = s.page.locator('.drop-zone').first();
    await expect(zone).toBeVisible();
    const dt = await makeDt(s.page, { files: [fileSpec('dort-renk.png', 'image/png')] });
    await fire(zone, dt, ['dragenter', 'dragover']);
    await expect(zone, 'drop-zone--over').toHaveClass(/drop-zone--over/);
    await fire(zone, dt, ['drop']);
    await dt.dispose();
    await expect.poll(() => nodeCount(s), { timeout: 15000 }).toBe(n0 + 1);
  });

  test('E128 ≥200 dragover sırasında önizleme FPS ≥ 55', async ({ studio }) => {
    const { s, ui } = await open(studio);
    await ui.addFromLibrary('shape');
    await s.api.frames(30);
    const dt = await makeDt(s.page, op('shape'));
    const target = stage(s);
    await fire(target, dt, ['dragenter']);
    const run = s.page.evaluate(async ([n]) => {
      const el = document.querySelector('.vp-stage');
      const t = window.studio.test;
      const f0 = t.frames;
      const t0 = performance.now();
      const dt2 = new DataTransfer();
      dt2.setData('application/x-studio-operator', 'shape');
      for (let i = 0; i < n; i++) {
        el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt2 }));
        await new Promise((r) => setTimeout(r, 8));
      }
      const ms = performance.now() - t0;
      return { frames: t.frames - f0, ms };
    }, [250]);
    const r = await run;
    const fps = (r.frames / r.ms) * 1000;
    recordMetric('chromium.E128.fpsDuringDragover', { fps: Math.round(fps * 10) / 10, dragovers: 250, ms: Math.round(r.ms) });
    console.log(`[e2e] E128 dragover FPS ${fps.toFixed(1)} (${r.frames} kare / ${r.ms.toFixed(0)} ms)`);
    await fire(target, dt, ['dragleave']);
    await dt.dispose();
    expect(fps, 'dragover sırasında FPS ≥ 55').toBeGreaterThanOrEqual(55);
    const idle = await sampleFrames(s, 1000);
    expect(idle.fps).toBeGreaterThan(0);
  });
});
