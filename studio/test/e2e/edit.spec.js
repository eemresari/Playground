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
  });
});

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
    expect(s.errors, 'konsol hatası/pageerror').toEqual([]);
    expect(s.external, 'dış ağ isteği').toEqual([]);
  });
});

