// F9b-3b: E145 tutamaçlar, E146 boyutlandırma, E147 Kütüphane bırakma, E148 zorunlu kontroller.
// F9b-3a Düzenle görünümü e2e (T69, ADR-0029): E137 açılış/DOM, E138 piksel, E139 seçme, E140 taşıma, E141 minDrag + sinyal kilidi,
// E142 görünüm-yerel kamera, E143 sürükleme performansı, E144 zorunlu kontroller. Yalnız Chromium (faz Electron'a dokunmadı).
// Sürükleme page.mouse ile gerçek işaretçi olayıdır. Sayılar src/config.js ui.edit + e2e.config.js edit.
import { test, expect } from './helpers/studio.js';
import { e2e } from './e2e.config.js';
import { config } from '../../src/config.js';
import { whole, cornerPatches, stats } from './helpers/pixels.js';
import { readOut, expectPureBlack, round } from './helpers/scene.js';
import { uiOf } from './helpers/ui-flows.js';
import { recordMetric } from './helpers/metrics.js';
import { openPreview } from './helpers/preview.js';
import { litBBox } from './helpers/audio-viz.js';
import { useFixture } from './helpers/signals.js';
import { ET, selectionId, nodeParams, toPage, dragBy } from './helpers/edit.js';

test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'chromium', 'F9b-3a e2e yalnız Chromium'); });

const shape = (s, x, y, extra = {}) => s.api.addNode(e2e.scenes.shape.operator, { ...e2e.scenes.shape.params, x, y, ...extra });

test.describe('E140 taşıma', () => {
  test('E140 sürükle: x,y = başlangıç + Δpx/ölçek ±0,01; Inspector aynı; tek undo/redo; iki sürükleme = iki adım', async ({ studio }) => {
    const s = await openPreview(studio);
    const ui = uiOf(s);
    const id = await shape(s, ET.shapeA.x, ET.shapeA.y);
    await s.api.frames(3);
    const { dxPx, dyPx, moves, second } = ET.drag;
    const p0 = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    await dragBy(s, p0, dxPx, dyPx, moves);
    await s.api.frames(2);
    const x1 = ET.shapeA.x + dxPx / p0.k, y1 = ET.shapeA.y - dyPx / p0.k;
    let pr = await nodeParams(s, id);
    console.log(`[e2e] E140 ölçek ${p0.k.toFixed(2)} px/birim; beklenen (${x1.toFixed(3)},${y1.toFixed(3)}) gerçek (${pr.x.toFixed(3)},${pr.y.toFixed(3)})`);
    recordMetric('chromium.E140.drag', { scale: round(p0.k, 2), want: [round(x1, 3), round(y1, 3)], got: [round(pr.x, 3), round(pr.y, 3)] });
    expect(Math.abs(pr.x - x1), `x ${pr.x} ≠ ${x1}`).toBeLessThanOrEqual(ET.worldTol);
    expect(Math.abs(pr.y - y1), `y ${pr.y} ≠ ${y1}`).toBeLessThanOrEqual(ET.worldTol);
    expect(await selectionId(s), 'sürüklenen nesne seçilir').toBe(id);
    // Inspector aynı (≤ 1 kare sonra)
    expect(Math.abs((await ui.slider('Konum X').value()) - pr.x), 'Inspector Konum X').toBeLessThanOrEqual(ET.worldTol);
    expect(Math.abs((await ui.slider('Konum Y').value()) - pr.y), 'Inspector Konum Y').toBeLessThanOrEqual(ET.worldTol);
    // ikinci sürükleme (yeni ölçek aynı); iki adım
    const p1 = await toPage(s, pr.x, pr.y);
    await dragBy(s, p1, second.dxPx, second.dyPx, moves);
    await s.api.frames(2);
    const pr2 = await nodeParams(s, id);
    expect(Math.abs(pr2.x - (pr.x + second.dxPx / p1.k))).toBeLessThanOrEqual(ET.worldTol);
    expect(Math.abs(pr2.y - (pr.y - second.dyPx / p1.k))).toBeLessThanOrEqual(ET.worldTol);
    // undo → birinci sürüklemenin sonu; undo → başlangıç; redo → tekrar
    await s.api.storeUndo();
    let u = await nodeParams(s, id);
    expect([u.x, u.y], 'tek undo ikinci sürüklemeyi geri alır').toEqual([pr.x, pr.y]);
    await s.api.storeUndo();
    u = await nodeParams(s, id);
    expect([u.x, u.y], 'ikinci undo birinciyi geri alır (başlangıç)').toEqual([ET.shapeA.x, ET.shapeA.y]);
    await s.api.storeRedo();
    u = await nodeParams(s, id);
    expect([u.x, u.y], 'redo birinci sürüklemeyi geri getirir').toEqual([pr.x, pr.y]);
    await s.api.storeRedo();
    u = await nodeParams(s, id);
    expect([u.x, u.y], 'redo ikinciyi geri getirir').toEqual([pr2.x, pr2.y]);
    await s.shot('e140-tasima', 'control').catch(() => {});
    await s.page.evaluate(() => document.activeElement?.blur?.());
    await s.page.keyboard.press('Escape');
    await s.api.removeNode(id);
    for (const op of ['model', 'sesBulutu']) await test.step(`K7 ${op} döndürme`, () => k7Rotate(s, op));
  });
});

// F19a K7-K8: döndürme tutamacı (gerçek işaretçi), Shift 15° adımı, çift tık 0°, tek ⌘Z; rotation=90 en/boy yer değiştirir.
const rotDot = (s) => s.page.evaluate(() => { const r = document.querySelector('.vp-edit-rotate-dot')?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
const angleDeg = (c, p) => (Math.atan2(p.x - c.x, c.y - p.y) * 180) / Math.PI; // yukarı = 0°, saat yönü +

async function k7Rotate(s, op) {
  const ui = uiOf(s);
  const id = await s.api.addNode(op, { x: 0, y: 0 });
  await s.api.frames(30);
  await s.page.mouse.click(5, 5).catch(() => {});
  await s.page.evaluate((i) => window.studio.test.ui.select?.(i), id).catch(() => {});
  if ((await selectionId(s)) !== id) { const c = await toPage(s, 0, 0); await s.page.mouse.click(c.x, c.y); await s.api.frames(2); }
  expect(await selectionId(s), 'nesne seçili').toBe(id);
  const c = await toPage(s, 0, 0);
  const h0 = await rotDot(s);
  expect(h0, 'döndürme tutamacı DOM’da').not.toBeNull();
  expect(await s.page.locator('.vp-edit-handle[data-handle="rotate"]').count()).toBe(1);
  expect((await nodeParams(s, id)).rotation ?? 0).toBe(0);
  // serbest: tutamaçtan sağa-aşağı yay
  const R = Math.hypot(h0.x - c.x, h0.y - c.y);
  const to = (deg) => ({ x: c.x + R * Math.sin((deg * Math.PI) / 180), y: c.y - R * Math.cos((deg * Math.PI) / 180) });
  const m = s.page.mouse;
  await m.move(h0.x, h0.y); await m.down();
  for (let i = 1; i <= 10; i++) { const t = to((50 * i) / 10); await m.move(t.x, t.y); }
  await m.up(); await s.api.frames(3);
  let r = (await nodeParams(s, id)).rotation;
  console.log(`[e2e] K7 ${op} serbest rotation=${r}`);
  expect(Math.abs(r), 'rotation ≠ 0').toBeGreaterThan(5);
  expect(Math.abs(Math.abs(r) - 50), 'sürüklenen açıya yakın (±5°)').toBeLessThanOrEqual(5);
  expect(Math.abs((await uiOf(s).slider(op === 'model' ? 'Dönüş Z (düzlem)' : 'Döndürme').value()) - r), 'Inspector eşleşir').toBeLessThanOrEqual(1);
  // tek ⌘Z → 0
  await s.api.storeUndo();
  expect((await nodeParams(s, id)).rotation ?? 0, 'tek ⌘Z geri alır').toBe(0);
  await s.api.storeRedo(); await s.api.frames(2);
  // Shift: 15° katı
  const h1 = await rotDot(s);
  await s.page.keyboard.down('Shift');
  await m.move(h1.x, h1.y); await m.down();
  for (let i = 1; i <= 10; i++) { const t = to(-(40 * i) / 10 + angleDeg(c, h1) * 0); await m.move(t.x, t.y); }
  await m.up(); await s.page.keyboard.up('Shift'); await s.api.frames(3);
  r = (await nodeParams(s, id)).rotation;
  console.log(`[e2e] K7 ${op} Shift rotation=${r}`);
  expect(Math.abs(r / 15 - Math.round(r / 15)) * 15, `Shift 15° katı (${r})`).toBeLessThanOrEqual(0.5);
  // çift tık → 0°
  const h2 = await rotDot(s);
  await m.dblclick(h2.x, h2.y); await s.api.frames(3);
  expect((await nodeParams(s, id)).rotation, 'çift tık → 0°').toBe(0);
  expect(s.errors).toEqual([]);

  await s.api.removeNode(id);
  await s.api.frames(2);
}
async function k8Shape(s) {
    const id = await s.api.addNode('shape', { ...e2e.scenes.shape.params, width: 0.8, height: 0.3 });
    await s.api.frames(8);
    const a = litBBox(await readOut(s, 'projector'));
    await s.api.setParam(id, 'rotation', 90);
    await s.api.frames(8);
    const b = litBBox(await readOut(s, 'projector'));
    console.log(`[e2e] K8 shape 0°: ${a.w}x${a.h}  90°: ${b.w}x${b.h}`);
    recordMetric('chromium.K8.shape', { before: [a.w, a.h], after: [b.w, b.h] });
    expect(Math.abs(b.w - a.h) / a.h, 'yeni en = eski boy').toBeLessThanOrEqual(0.02);
    expect(Math.abs(b.h - a.w) / a.w, 'yeni boy = eski en').toBeLessThanOrEqual(0.02);
  await s.api.removeNode(id);
  await s.api.frames(2);
}
async function k8Spek(s) {
    const id = await s.api.addNode('spektrogram', { x: 0, y: 0, width: 1.2, height: 0.5, sure: 1 }); // sure=1 sn: içerik 1 sn'de kutuyu doldurur; birleşik sınır kutusu kutu en/boyuna yakınsar
    const run = await useFixture(s);
    expect(run.result.ok, JSON.stringify(run.result)).toBe(true);
    await s.api.frames(60);
    // spektrogram zamanla kayar: tek karedeki ışık kutu değildir; birleşik (union) sınır kutusu ölçülür.
    const union = async () => { let u = null; for (let i = 0; i < 20; i++) { await s.api.frames(6); const q = litBBox(await readOut(s, 'projector')); if (!q.n) continue; u = u ? { x0: Math.min(u.x0, q.x0), y0: Math.min(u.y0, q.y0), x1: Math.max(u.x1, q.x1), y1: Math.max(u.y1, q.y1) } : { ...q }; } return { w: u.x1 - u.x0 + 1, h: u.y1 - u.y0 + 1 }; };
    const a = await union();
    await s.api.setParam(id, 'rotation', 90);
    await s.api.frames(10);
    const b = await union();
    console.log(`[e2e] K8 spektrogram 0°: ${a.w}x${a.h}  90°: ${b.w}x${b.h}`);
    recordMetric('chromium.K8.spektrogram', { before: [a.w, a.h], after: [b.w, b.h] });
    expect(Math.abs(b.w - a.h) / a.h, 'yeni en = eski boy').toBeLessThanOrEqual(0.02);
    expect(Math.abs(b.h - a.w) / a.w, 'yeni boy = eski en').toBeLessThanOrEqual(0.02);
  await s.api.removeNode(id);
  await s.api.frames(2);
}

const nodeIds = async (s) => Object.keys((await s.api.state()).nodes);
const pasteOff = config.ui.edit.pasteOffset;

async function k38k40(s) {
  const ui = uiOf(s);
  const empty = await s.api.call('store.emptyState');
  expect((await s.api.call('store.load', empty)).ok).toBe(true);
  await s.api.frames(2);
  const src = await shape(s, ET.shapeA.x, ET.shapeA.y);
  await ui.select(src);
  // K38: Meta+C / Meta+V
  await s.page.keyboard.press('Meta+c');
  expect(await nodeIds(s), 'K38 kopyalama graph değiştirmez').toEqual([src]);
  await s.page.keyboard.press('Meta+v');
  await expect.poll(async () => (await nodeIds(s)).length, { message: 'K38 yapıştırma yeni düğüm' }).toBe(2);
  const cp = (await nodeIds(s)).find((i) => i !== src);
  const st = (await s.api.state()).nodes;
  expect(st[cp].name, 'K38 ad').toMatch(/kopya/);
  expect(st[cp].params.x).toBeCloseTo(st[src].params.x + pasteOff.dx, 3);
  expect(st[cp].params.y).toBeCloseTo(st[src].params.y + pasteOff.dy, 3);
  expect(await selectionId(s), 'K38 seçim kopyada').toBe(cp);
  await s.api.storeUndo();
  expect(await nodeIds(s), 'K38 tek geri al kopyayı kaldırır').toEqual([src]);
  // ⌘D panoya yazmaz
  await ui.select(src);
  await s.page.keyboard.press('Meta+d');
  await expect.poll(async () => (await nodeIds(s)).length, { message: 'K38 ⌘D çoğalttı' }).toBe(2);
  const dup = (await nodeIds(s)).find((i) => i !== src);
  expect(await selectionId(s), 'K38 ⌘D seçim kopyada').toBe(dup);
  await s.api.storeUndo();
  const other = await s.api.addNode('line');
  await ui.select(other);
  await s.page.keyboard.press('Meta+c'); // pano = çizgi
  await ui.select(src);
  await s.page.keyboard.press('Meta+d'); // çoğalt: panoya yazmaz
  await expect.poll(async () => (await nodeIds(s)).length, { message: 'K38 ⌘D #2' }).toBe(3);
  await s.page.keyboard.press('Meta+v');
  await expect.poll(async () => (await nodeIds(s)).length, { message: 'K38 ⌘V eski pano (çizgi)' }).toBe(4);
  const ops = Object.values((await s.api.state()).nodes).map((n) => n.type);
  expect(ops.filter((o) => o === 'line').length, 'K38 ⌘V çizgi yapıştırdı (⌘D panoyu ezmedi)').toBe(2);

  // K39: bağlı kopya + proje değişimi
  expect((await s.api.call('store.load', empty)).ok).toBe(true);
  const lfo = await s.api.addNode('lfo');
  const sh = await shape(s, ET.shapeA.x, ET.shapeA.y);
  await s.api.dispatchOk({ type: 'connection.add', from: { node: lfo, output: 'value' }, to: { node: sh, param: 'x' } });
  await ui.select(sh);
  await s.page.keyboard.press('Meta+c');
  await s.page.keyboard.press('Meta+v');
  await expect.poll(async () => Object.keys((await s.api.state()).connections).length, { message: 'K39 kopyada bağ' }).toBe(2);
  const cp2 = await selectionId(s);
  expect(cp2).not.toBe(sh);
  const conns = Object.values((await s.api.state()).connections);
  expect(conns.filter((c) => c.from.node === lfo && c.to.node === cp2).length, "K39 aynı LFO'dan kopyaya bağ").toBe(1);
  await s.page.keyboard.press('Meta+c'); // pano = bağlı kopya
  expect((await s.api.call('store.load', empty)).ok).toBe(true);
  await s.api.frames(2);
  await s.page.keyboard.press('Meta+v');
  await expect.poll(async () => (await nodeIds(s)).length, { message: 'K39 yeni projede nesne geldi' }).toBe(1);
  expect(Object.keys((await s.api.state()).connections), 'K39 bağ atlandı').toEqual([]);
  await expect(s.page.locator('.app-message')).toContainText('bağ atlandı');

  // K40: sağ tık menüsü, Esc, metin alanında ⌘C/⌘D
  expect((await s.api.call('store.load', empty)).ok).toBe(true);
  const a = await shape(s, ET.shapeA.x, ET.shapeA.y);
  await s.api.frames(2);
  await ui.row(a).click({ button: 'right' });
  await expect(s.page.getByTestId('ctx-menu')).toBeVisible();
  await s.page.getByTestId('ctx-duplicate').click();
  await expect.poll(async () => (await nodeIds(s)).length, { message: 'K40 ctx-duplicate kopya' }).toBe(2);
  await expect(s.page.getByTestId('ctx-menu')).toBeHidden();
  await ui.row(a).click({ button: 'right' });
  await expect(s.page.getByTestId('ctx-menu')).toBeVisible();
  await s.page.keyboard.press('Escape');
  await expect(s.page.getByTestId('ctx-menu')).toBeHidden();
  const before = JSON.stringify((await s.api.state()).nodes);
  await ui.row(a).click();
  await s.page.keyboard.press('F2');
  await expect(s.page.locator('input:focus, textarea:focus').first(), 'K40 metin alanı odakta').toBeVisible();
  await s.page.keyboard.press('Meta+c');
  await s.page.keyboard.press('Meta+d');
  await s.api.frames(2);
  expect(JSON.stringify((await s.api.state()).nodes), 'K40 metin alanında ⌘C/⌘D graph değiştirmez').toBe(before);
  await s.page.keyboard.press('Escape');
}

test.describe('E144 zorunlu kontroller', () => {
  test('E144 konsol hatası yok; Düzenle + seçim + sürükleme sonrası saf siyah zemin (önizleme ve projektör)', async ({ studio }) => {
    const s = await openPreview(studio);
    expectPureBlack(await readOut(s, 'preview'), 'önizleme boş');
    expectPureBlack(await readOut(s, 'projector'), 'projektör boş');
    const id = await shape(s, ET.shapeA.x, ET.shapeA.y);
    await s.api.frames(3);
    const p0 = await toPage(s, ET.shapeA.x, ET.shapeA.y);
    await dragBy(s, p0, ET.drag.dxPx, ET.drag.dyPx, ET.drag.moves);
    await s.api.frames(3);
    expect(await selectionId(s)).toBe(id);
    const proj = await readOut(s, 'projector');
    expect(whole(proj).max, 'pozitif kontrol: şekil yanıyor').toBeGreaterThan(0);
    for (const c of cornerPatches()) expect(stats(proj, c).max, `projektör ${c.name} köşe`).toBe(0);
    const prev = await readOut(s, 'preview');
    for (const c of cornerPatches()) expect(stats(prev, c).max, `önizleme ${c.name} köşe (çerçeve/ızgara canvas'a girmez)`).toBe(0);
    // seçimi kaldır, düğümü sil → yine saf siyah
    // F15a K11: önizlemede düğüme tıkla → seçilir → Delete → silinir (kullanıcı yolu; api.removeNode değil)
    const cur = await nodeParams(s, id);
    const pc = await toPage(s, cur.x, cur.y);
    await s.page.evaluate(() => document.activeElement?.blur?.());
    await s.page.keyboard.press('Escape');
    await s.api.frames(2);
    expect(await selectionId(s), 'K11 ön koşul: seçim temiz').toBeNull();
    await s.page.mouse.click(pc.x, pc.y);
    await s.api.frames(2);
    expect(await selectionId(s), 'K11: tıklama düğümü seçti').toBe(id);
    await s.page.keyboard.press('Delete');
    await expect.poll(async () => id in (await s.api.state()).nodes, { message: 'K11: Delete düğümü sildi' }).toBe(false);
    await s.api.frames(3);
    expectPureBlack(await readOut(s, 'preview'), 'silindikten sonra önizleme');
    expectPureBlack(await readOut(s, 'projector'), 'silindikten sonra projektör');
    await test.step('K8 shape rotation=90', () => k8Shape(s));
    await test.step('K8 spektrogram rotation=90', () => k8Spek(s));
    await test.step('F19c K38-K40 kopyala/yapıştır/çoğalt (ADR-0043)', () => k38k40(s));
    expect(s.errors, 'konsol hatası/pageerror').toEqual([]);
    expect(s.external, 'dış ağ isteği').toEqual([]);
  });
});
