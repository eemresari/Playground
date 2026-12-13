// F6a e2e yardımcıları (T8a): DOM yardımcıları (ARIA seçici sözleşmesi, docs/phases/F6-plan.md §1) + saf piksel ölçümleri.
// Metin etiketleri ve eşikler e2e.config.js `ui` / `objects` bölümünde. Bu dosya `@playwright/test` içe aktarmaz:
// saf bölüm (electron.js dinamik içe aktarılır) Vitest'te sınanır (test/unit/e2e-ui-helpers.test.js). Uygulama kodu yazılırken (UI yokken) kuruldu:
// DOM yardımcıları gerçek arayüze karşı T8b'de doğrulanır; seçici/etiket farkı yalnız e2e.config.js'te düzeltilir.
import { e2e } from '../e2e.config.js';
import { linearLuma709, luma709, stats, worldEllipse } from './pixels.js';

const U = e2e.ui;
const SEL = U.selectors;

// =====================================================================================================================
// Saf bölüm: piksel ölçümleri ({ w, h, data } görüntüleri; bölge = pixels.js { x0,y0,x1,y1, inside? } normalize)
// =====================================================================================================================

/** İki görüntü arasında en büyük kanal farkı (alfa hariç); boyut farkı → Infinity. K3 (≤ 2/255), K15. */
export function maxDiff(a, b) {
  if (a.w !== b.w || a.h !== b.h) return Infinity;
  let m = 0;
  for (let i = 0; i < a.data.length; i++) {
    if ((i & 3) === 3) continue;
    const d = Math.abs(a.data[i] - b.data[i]);
    if (d > m) m = d;
  }
  return m;
}

/** Normalize (xn, yn) konumundaki piksel [r, g, b]. */
export function pixelAt(img, xn, yn) {
  const x = Math.min(img.w - 1, Math.max(0, Math.floor(xn * img.w)));
  const y = Math.min(img.h - 1, Math.max(0, Math.floor(yn * img.h)));
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
}

/** Piksel sınırları ({ xa, xb, ya, yb } dahil) — stats() ile aynı yuvarlama. */
function bounds(img, region) {
  return {
    xa: Math.max(0, Math.floor(region.x0 * img.w)),
    xb: Math.min(img.w - 1, Math.ceil(region.x1 * img.w) - 1),
    ya: Math.max(0, Math.floor(region.y0 * img.h)),
    yb: Math.min(img.h - 1, Math.ceil(region.y1 * img.h) - 1),
  };
}

const FULL = { x0: 0, y0: 0, x1: 1, y1: 1 };

/** Bölgedeki pikseller içinde luma (Rec.709, sRGB kodlu) > level olanların sayısı ve oranı. K1: oran. */
export function litInRegion(img, region = FULL, level = U.lit.luma) {
  const { xa, xb, ya, yb } = bounds(img, region);
  let n = 0;
  let lit = 0;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      if (region.inside && !region.inside((x + 0.5) / img.w, (y + 0.5) / img.h)) continue;
      n++;
      const i = (y * img.w + x) * 4;
      if (luma709(img.data[i], img.data[i + 1], img.data[i + 2]) > level) lit++;
    }
  }
  return { n, lit, fraction: n ? lit / n : 0 };
}

/** Lit piksel sayısı ve ağırlık merkezi (piksel, luma > level; ağırlıksız). K2: merkez kayması, metin sayımı. */
export function litCentroid(img, level = U.lit.luma, region = FULL) {
  const { xa, xb, ya, yb } = bounds(img, region);
  let n = 0;
  let sx = 0;
  let sy = 0;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      if (region.inside && !region.inside((x + 0.5) / img.w, (y + 0.5) / img.h)) continue;
      const i = (y * img.w + x) * 4;
      if (luma709(img.data[i], img.data[i + 1], img.data[i + 2]) > level) {
        n++;
        sx += x + 0.5;
        sy += y + 0.5;
      }
    }
  }
  return { n, cx: n ? sx / n : NaN, cy: n ? sy / n : NaN };
}

/** İki görüntünün lit ağırlık merkezi arası yatay kayma, sanal çıktı genişliğine (varsayılan 1920) ölçeklenmiş piksel. */
export function centroidShiftPx(before, after, { level = U.lit.luma, virtualW = U.position.virtual.w } = {}) {
  const a = litCentroid(before, level);
  const b = litCentroid(after, level);
  return { dx: ((b.cx - a.cx) / after.w) * virtualW, dy: ((b.cy - a.cy) / after.h) * U.position.virtual.h, before: a, after: b };
}

/**
 * Çizgi (şerit) bölgesi: merkezi (x, y) dünya birimi, `length` uzunluk, `thickness` kalınlık, `rotation` derece (saat yönünün
 * tersi, y yukarı). `scale` < 1 → kenar anti-aliasing'inden kaçınmak için içeri çek. Normalize bölge ({ bbox, inside }).
 * K1 çizgi oranı: litInRegion(img, ribbonRegion(...)).fraction ≥ lit.line.
 */
export function ribbonRegion({ x = 0, y = 0, length, thickness, rotation = 0 }, aspect, scale = 1) {
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const hl = (length * scale) / 2;
  const ht = (thickness * scale) / 2;
  const ex = Math.abs(hl * cos) + Math.abs(ht * sin); // dünya yarı genişlik / yarı yükseklik (eksen hizalı kutu)
  const ey = Math.abs(hl * sin) + Math.abs(ht * cos);
  const cxn = (x / aspect + 1) / 2;
  const cyn = (1 - y) / 2;
  return {
    x0: cxn - ex / (2 * aspect),
    x1: cxn + ex / (2 * aspect),
    y0: cyn - ey / 2,
    y1: cyn + ey / 2,
    inside: (xn, yn) => {
      const wx = (xn * 2 - 1) * aspect - x;
      const wy = 1 - yn * 2 - y;
      const u = wx * cos + wy * sin; // çizgi eksenine izdüşüm
      const v = -wx * sin + wy * cos;
      return Math.abs(u) <= hl && Math.abs(v) <= ht;
    },
  };
}

/** Bölgeyi yatayda n eşit hücreye böler (yaklaşık glif hücreleri; orantılı fontlarda `litColumnRuns` daha sağlam). */
export function equalCells(region, n) {
  const w = (region.x1 - region.x0) / n;
  return Array.from({ length: n }, (_, i) => ({ x0: region.x0 + i * w, x1: region.x0 + (i + 1) * w, y0: region.y0, y1: region.y1 }));
}

/** Her hücredeki lit piksel sayısı. K1/K13: "her glif hücresinde ≥ 1 lit piksel" → every(n >= glyphMinPixels). */
export function cellsLit(img, cells, level = U.lit.luma) {
  return cells.map((c) => litInRegion(img, c, level).lit);
}

/**
 * Bölgedeki ardışık lit sütun öbekleri [{ x0, x1 }] (piksel). Boşlukla ayrılan glifleri sayar (akzent işaretleri sütunu
 * bölmez; bitişik glifler birleşebilir, sonuç ≥ beklenen sayı denetlenir).
 */
export function litColumnRuns(img, region = FULL, level = U.lit.luma) {
  const { xa, xb, ya, yb } = bounds(img, region);
  const runs = [];
  let start = -1;
  for (let x = xa; x <= xb + 1; x++) {
    let any = false;
    if (x <= xb) {
      for (let y = ya; y <= yb && !any; y++) {
        const i = (y * img.w + x) * 4;
        any = luma709(img.data[i], img.data[i + 1], img.data[i + 2]) > level;
      }
    }
    if (any && start < 0) start = x;
    if (!any && start >= 0) {
      runs.push({ x0: start, x1: x - 1 });
      start = -1;
    }
  }
  return runs;
}

/**
 * Yüz koruma oranı (lineer ışıkta): elips çekirdeği / elips dışı. K15 ≤ ui.face.ratioMax. Elips dünya birimi
 * ({ cx, cy, rx, ry }). `outsideMean` 0 ise oran NaN (pozitif kontrol: dışarıda ışık olmalı).
 */
export function faceBodyRatio(img, ellipseWorld, { coreScale = e2e.thresholds.face.coreScale, outsideScale = e2e.thresholds.face.outsideScale } = {}) {
  const aspect = img.w / img.h;
  const core = stats(img, worldEllipse(ellipseWorld, aspect, coreScale));
  const outer = worldEllipse(ellipseWorld, aspect, outsideScale);
  const outside = stats(img, { x0: 0, y0: 0, x1: 1, y1: 1, inside: (x, y) => !outer.inside(x, y) });
  return { core, outside, ratio: outside.linLuma > 0 ? core.linLuma / outside.linLuma : NaN };
}

/** Tüm piksellerde sıfırdan farklı kanal var mı: { max, nonZero }. K15 boş sahne (arayüz renkleri çıktıya taşınmaz). */
export function blackCheck(img) {
  let max = 0;
  let nonZero = 0;
  for (let i = 0; i < img.data.length; i += 4) {
    const m = Math.max(img.data[i], img.data[i + 1], img.data[i + 2]);
    if (m > max) max = m;
    if (m > 0) nonZero++;
  }
  return { max, nonZero };
}

/** '#rrggbb' → [r, g, b]. */
export function hexToRgb(hex) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`geçersiz renk: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** 'rgb(1, 2, 3)' / 'rgba(1, 2, 3, 0.5)' → [1, 2, 3]. */
export function parseRgb(css) {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

/** Dünya birimi → sanal 1920×1080 piksel kayması (yatay): 0,5 birim → 270 px (K2 beklentisi). */
export const worldToVirtualPx = (dWorld, aspect = U.position.virtual.w / U.position.virtual.h, virtualW = U.position.virtual.w) =>
  (dWorld / (2 * aspect)) * virtualW;

/** Lineer ışık ölçümü kısayolu (K15 raporu). */
export const linLuma = (r, g, b) => linearLuma709(r, g, b);

// =====================================================================================================================
// DOM bölümü: createUi(s) — s = studio.open() sonucu ({ page, api, electron, ... }).
// =====================================================================================================================

/** Rol seçiciyi ({ role, name }) Playwright yerel adlandırma çağrısına çevirir. */
function byRole(root, { role, name }, extra = {}) {
  return root.getByRole(role, { ...(name !== undefined ? { name } : {}), ...extra });
}

const panelSelector = (id, inner = '') => SEL.panel(id).map((a) => (inner ? `${a} ${inner}` : a)).join(', ');

/** Düzen kayıt anahtarı: src/config.js `ui.layout.storageKey` (T6) varsa o, yoksa config yedeği. */
export async function layoutStorageKey() {
  try {
    const { config } = await import('../../../src/config.js');
    return config.ui?.layout?.storageKey ?? U.layout.storageKeyFallback;
  } catch {
    return U.layout.storageKeyFallback;
  }
}

/**
 * Düzen kaydını sayfa açılmadan önce yazar (K10 "bozuk düzen"). `platform.settings` anahtarı doğrudan localStorage'a
 * gidiyorsa çalışır (plan T5: localStorage); Electron'da sayfa origin'i studio:// / Vite olduğundan aynı yol. `text` ham metin.
 * @param {import('@playwright/test').BrowserContext} context
 */
export async function seedLayout(context, text) {
  const key = await layoutStorageKey();
  await context.addInitScript(
    ({ key, text }) => {
      if (location.pathname.endsWith('projector.html')) return;
      if (location.protocol !== 'http:' && location.protocol !== 'studio:') return;
      localStorage.setItem(key, text);
    },
    { key, text },
  );
}

/**
 * Sayfa içi tıklama eylemi (K1 "≤ 2 kare" ölçümü için framesUntilLit'e verilir): "Sahneye ekle" düğmesine element.click().
 * Playwright tıklamasının IPC gecikmesi kareye sayılmasın diye eylem sayfada çalışır.
 */
export const ADD_CLICK_SRC = `() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Sahneye ekle/.test((x.getAttribute('aria-label') ?? '') + ' ' + (x.textContent ?? '')));
  if (!b) throw new Error('"Sahneye ekle" düğmesi yok');
  b.click();
}`;

/**
 * Eylemi SAYFA İÇİNDE çalıştırır, sonra her çizilen karede çıktıyı okuyup `region` (normalize { x0,y0,x1,y1 }, yalnız kutu)
 * içinde luma > level olan en az `minPixels` piksel görünene dek bekler. Döner: { ok, frames, reads, lit } — frames =
 * (görünen karenin sayacı) - (eylem öncesi sayaç). K1: önizleme ve projektör için ≤ ui.frames.visible.
 */
export function framesUntilLit(s, actionSrc, region, { which = 'projector', level = U.lit.luma, minPixels = 1, maxReads = 12 } = {}) {
  return s.page.evaluate(
    async ({ actionSrc, region, which, level, minPixels, maxReads }) => {
      // eslint-disable-next-line no-new-func
      const action = new Function(`return (${actionSrc})();`);
      const t = window.studio.test;
      const f0 = t.frames;
      action();
      for (let i = 1; i <= maxReads; i++) {
        const o = await t.readOutput(which);
        const xa = Math.max(0, Math.floor(region.x0 * o.width));
        const xb = Math.min(o.width - 1, Math.ceil(region.x1 * o.width) - 1);
        const ya = Math.max(0, Math.floor(region.y0 * o.height));
        const yb = Math.min(o.height - 1, Math.ceil(region.y1 * o.height) - 1);
        let lit = 0;
        for (let y = ya; y <= yb; y++) {
          for (let x = xa; x <= xb; x++) {
            const k = (y * o.width + x) * 4;
            if (0.2126 * o.data[k] + 0.7152 * o.data[k + 1] + 0.0722 * o.data[k + 2] > level) lit++;
          }
        }
        if (lit >= minPixels) return { ok: true, frames: t.frames - f0, reads: i, lit };
      }
      return { ok: false, frames: t.frames - f0, reads: maxReads, lit: 0 };
    },
    { actionSrc: String(actionSrc), region, which, level, minPixels, maxReads },
  );
}

/** Platforma göre geri al/yinele kısayol dizgeleri (Chromium: klavye). */
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
export const shortcuts = Object.freeze({ undo: `${MOD}+z`, redo: `${MOD}+Shift+z` });

/**
 * @param {{ page: import('@playwright/test').Page, api: any, electron?: any }} s
 */
export function createUi(s) {
  const { page, api } = s;

  const outliner = () => byRole(page, SEL.outliner);
  const inspector = () => byRole(page, SEL.inspector);
  const dialog = () => byRole(page, SEL.bindDialog);
  const strip = () => byRole(page, SEL.strip);
  const panel = (id) => page.locator(panelSelector(id)).first();

  /** Store'daki düğüm kimlikleri (ekleme sırası = `state.order` değil, nodes anahtarları). */
  const nodeIds = async () => Object.keys((await api.state()).nodes);
  /** Bir işlem sırasında eklenen düğüm/bağlantı kimlikleri. */
  async function diffAdded(kind, fn) {
    const before = new Set(Object.keys((await api.state())[kind]));
    await fn();
    return Object.keys((await api.state())[kind]).filter((id) => !before.has(id));
  }

  const ui = {
    outliner, inspector, dialog, strip, panel,
    nodeIds,

    // --- Outliner ------------------------------------------------------------------------------------------------
    /** Satırlar üstten alta: [{ id, text, selected }]. */
    async rows() {
      return outliner().getByRole('option').evaluateAll((els) =>
        els.map((e) => ({ id: e.getAttribute('data-node-id'), text: (e.textContent ?? '').trim(), selected: e.getAttribute('aria-selected') === 'true' })),
      );
    },
    /** Görünen düğüm kimlikleri üstten alta (K5: state.order tersi). */
    rowIds: async () => (await ui.rows()).map((r) => r.id),
    /** Satır konumlayıcısı: ad (görünen metin içerir) ya da düğüm kimliği. */
    row(nameOrId) {
      const byId = outliner().locator(`[role=option][data-node-id="${nameOrId}"]`);
      return byId.or(outliner().getByRole('option').filter({ hasText: nameOrId })).first();
    },
    async select(nameOrId) {
      await ui.row(nameOrId).click();
      return ui.selectedId();
    },
    async selectedId() {
      const r = (await ui.rows()).find((x) => x.selected);
      return r?.id ?? null;
    },
    /** F2 ile yeniden adlandır (K5). Satır odakta olmalı: önce tıklanır. */
    async rename(nameOrId, newName) {
      await ui.row(nameOrId).click();
      await page.keyboard.press('F2');
      await page.keyboard.press(`${MOD}+a`);
      await page.keyboard.type(newName);
      await page.keyboard.press('Enter');
    },
    /** Delete tuşu: metin alanı/diyalog/Canlı dışında her yerde seçili düğümü siler (F15a: Inspector düğmesi/kaydırıcısı odakta da; K9). */
    async removeSelected() {
      await page.keyboard.press('Delete');
    },
    /** Sürükle-bırak: `from` satırını `to` satırının üst (above) ya da alt yarısına bırakır (K5). */
    async dragRow(fromNameOrId, toNameOrId, { above = true, steps = 10 } = {}) {
      const a = await ui.row(fromNameOrId).boundingBox();
      const b = await ui.row(toNameOrId).boundingBox();
      if (!a || !b) throw new Error('sürüklenecek satır görünmüyor');
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + (above ? b.height * 0.25 : b.height * 0.75), { steps });
      await page.mouse.up();
    },

    // --- Kütüphane -----------------------------------------------------------------------------------------------
    // Sol panelin iç sekmeleri (Sahne/Kütüphane) `sahne` panel kutusu içinde aranır: dockview'un dock sekmesi de
    // role=tab "Sahne"dır (panel kutusunun dışında, `.dv-tab`), sayfa genelinde aramak iki eşleşme verir (F6 T6).
    /** F15b2: Kütüphane yan paneli (aside.lib-dock) kapalıysa ray düğmesiyle açar; searchbox'u döner. */
    async openLibrary() {
      const dock = page.locator('aside.lib-dock');
      if (!(await dock.isVisible())) await page.locator('button.lib-dock-rail').click();
      await dock.waitFor({ state: 'visible' });
      return byRole(page, SEL.librarySearch);
    },
    /** F15b2: ayrı Sahne bölümü yok, panel kalıcı; no-op (eski çağrılar için). */
    async openScene() {},
    /**
     * Kütüphane'den nesne ekler: sekmeyi aç → ara → öğeyi seç → "Sahneye ekle". `nameOrOperator`: görünen ad ('Şekil') ya
     * da operatör kimliği ('shape'; küçük harf/rakam). Döner: yeni düğüm kimliği (store farkından).
     */
    async addFromLibrary(nameOrOperator) {
      const search = await ui.openLibrary();
      await search.fill(nameOrOperator);
      const isId = /^[a-z][a-z0-9-]*$/.test(nameOrOperator);
      const item = isId
        ? page.locator(`[role=option][data-operator="${nameOrOperator}"]`).first()
        : page.getByRole('option').filter({ hasText: new RegExp(nameOrOperator) /* büyük/küçük harf duyarlı: 'Görsel' ≠ 'Ses görselleştirici' */ }).first();
      const added = await diffAdded('nodes', async () => {
        const n = (await nodeIds()).length; // tıklamadan ÖNCE (sonra okunursa ekleme zaten sayılmış olur)
        await item.click();
        await byRole(page, SEL.addButton).click();
        await page.waitForFunction((c) => Object.keys(window.studio.store.state.nodes).length > c, n);
      });
      if (added.length !== 1) throw new Error(`"${nameOrOperator}" eklenince ${added.length} düğüm eklendi (1 beklenir)`);
      return added[0];
    },
    /** Kütüphane'de ara + öğeyi seç, "Sahneye ekle"ye BASMADAN (K1 kare ölçümü için: tıklamayı sayfa içi yapın). */
    async pickLibraryItem(nameOrOperator) {
      const search = await ui.openLibrary();
      await search.fill(nameOrOperator);
      const isId = /^[a-z][a-z0-9-]*$/.test(nameOrOperator);
      await (isId
        ? page.locator(`[role=option][data-operator="${nameOrOperator}"]`).first()
        : page.getByRole('option').filter({ hasText: new RegExp(nameOrOperator) /* büyük/küçük harf duyarlı: 'Görsel' ≠ 'Ses görselleştirici' */ }).first()
      ).click();
    },
    /** Kütüphane öğesine çift tık = ekle (K1 alternatifi). */
    async addByDoubleClick(nameOrOperator) {
      const search = await ui.openLibrary();
      await search.fill(nameOrOperator);
      const added = await diffAdded('nodes', async () => {
        const n = (await nodeIds()).length;
        await page.getByRole('option').filter({ hasText: new RegExp(nameOrOperator) /* büyük/küçük harf duyarlı: 'Görsel' ≠ 'Ses görselleştirici' */ }).first().dblclick();
        await page.waitForFunction((c) => Object.keys(window.studio.store.state.nodes).length > c, n);
      });
      return added[0];
    },

    // --- Inspector -----------------------------------------------------------------------------------------------
    /** Parametre satırı (data-param). */
    param: (key) => inspector().locator(`[data-param="${key}"]`),
    /**
     * Kaydırıcı (role=slider, aria-label = parametre etiketi). `press(key, n)` klavye; `drag` sürükleme (K4: 30
     * pointermove tek geçmiş adımı); `type` değere çift tık + yazma (parseParamInput).
     */
    slider(label) {
      const loc = inspector().getByRole('slider', { name: label, exact: true });
      const num = async (attr) => Number(await loc.getAttribute(attr));
      const h = {
        locator: loc,
        value: () => num('aria-valuenow'),
        min: () => num('aria-valuemin'),
        max: () => num('aria-valuemax'),
        focus: () => loc.focus(),
        /** `key` n kez (ör. 'ArrowRight', 'Shift+ArrowRight'); önce odaklar. */
        async press(key, n = 1) {
          await loc.focus();
          for (let i = 0; i < n; i++) await page.keyboard.press(key);
        },
        /** Tutamağı yatay `dx` piksel sürükler, `moves` pointermove (varsayılan config ui.drag.moves). */
        async drag(dx, moves = U.drag.moves) {
          await loc.scrollIntoViewIfNeeded(); // Inspector kaydırılabilir: 900 px yükseklikte satır görünür alanın dışında olabilir
          const b = await loc.boundingBox();
          if (!b) throw new Error(`"${label}" kaydırıcısı görünmüyor`);
          const x = b.x + b.width / 2;
          const y = b.y + b.height / 2;
          await page.mouse.move(x, y);
          await page.mouse.down();
          for (let i = 1; i <= moves; i++) await page.mouse.move(x + (dx * i) / moves, y);
          await page.mouse.up();
        },
        /** Kaydırıcıda Enter → yazma kutusu (aria-label "<etiket> değeri"), değeri yaz, Enter (T3b: Enter yazmayı açar). */
        async type(text) {
          await loc.focus();
          await page.keyboard.press('Enter');
          const box = inspector().getByRole('textbox', { name: `${label} değeri`, exact: true });
          await box.fill(String(text));
          await page.keyboard.press('Enter');
        },
      };
      return h;
    },
    /** Renk girişi: `<input type=color>` (T1b yedeği) ya da tweakpane; hex yazılır. */
    async setColor(label, hex) {
      const row = inspector().getByLabel(label, { exact: true }).first();
      await row.evaluate((el, v) => {
        el.value = v;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }, hex);
    },
    /** Metin parametresi (textarea ya da input): yaz (düzenleme oturumu = tek coalesce). */
    async setText(label, text) {
      const box = inspector().getByRole('textbox', { name: label, exact: true });
      await box.click();
      await page.keyboard.press(`${MOD}+a`);
      await page.keyboard.type(text);
    },
    /** "Görünür" anahtarı (`node.setEnabled`). */
    visibleToggle: () => inspector().getByRole('switch', { name: /Görünür/ }).or(inspector().getByRole('checkbox', { name: /Görünür/ })).first(),

    // --- "+ Bağla" -----------------------------------------------------------------------------------------------
    bindButton: (label) => page.getByRole('button', { name: SEL.bindLabel(label), exact: true }),
    /** Bağlanabilir parametrede "+ Bağla" düğmesi var mı (K8: form/color/text'te yok). */
    hasBindButton: async (label) => (await ui.bindButton(label).count()) > 0,
    async openBind(label) {
      // F14c C2: bağsız "Bağla" yalnız satır hover/odağında tıklanabilir (opacity 0 + pointer-events none); önce satırın üstüne gel
      await ui.bindButton(label).locator('xpath=ancestor::*[@data-param][1]').hover();
      await ui.bindButton(label).click();
      await dialog().waitFor({ state: 'visible' });
      return dialog();
    },
    /** Menüde kaynak çipi (çıkış adı, ör. 'Değer'); `index` aynı adlı birden çok sinyal düğümü için. */
    bindChip(output, index = 0) {
      const d = dialog();
      return d.getByRole('button', { name: output, exact: true }).or(d.getByRole('radio', { name: output, exact: true })).nth(index);
    },
    /**
     * "+ Bağla" akışı (ADR-0040): menüyü aç → kaynak çipine tıkla (bağ HEMEN kurulur) → (isteğe bağlı) kazanç/aralık/
     * yumuşatma/eğri/ters (her biri anında setMap) → "Kapat". Döner: çip tıklamasıyla oluşan yeni bağlantı kimliği.
     * map: { gain, range: [min, max], smoothMs, curve: 'linear'|'ease-in'|'ease-out'|'ease-in-out', invert }.
     */
    async bind(label, { output, index = 0, gain, range, smoothMs, curve, invert, close = true } = {}) {
      const T = U.bindText;
      const before = Object.keys((await api.state()).connections);
      const added = await diffAdded('connections', async () => {
        await ui.openBind(label);
        const d = dialog();
        if (output) await ui.bindChip(output, index).click();
        // çip tıklaması bağı hemen kurar: kısa yoklama (en çok ~2 sn)
        for (let k = 0; k < 40 && Object.keys((await api.state()).connections).length === before.length; k++) await new Promise((r) => setTimeout(r, 50));
        if (gain !== undefined) await d.getByLabel(T.gain, { exact: true }).fill(String(gain));
        if (range) {
          await d.getByLabel(T.rangeMin, { exact: true }).fill(String(range[0]));
          await d.getByLabel(T.rangeMax, { exact: true }).fill(String(range[1]));
        }
        if (smoothMs !== undefined) await d.getByLabel(T.smooth, { exact: false }).fill(String(smoothMs));
        if (curve) await d.getByLabel(T.curve, { exact: true }).selectOption({ label: U.curves[curve] }); // <select> "Eğri"
        if (invert) await d.getByLabel(T.invert, { exact: false }).check();
        if (close) {
          await d.getByRole('button', { name: T.close, exact: true }).click();
          await d.waitFor({ state: 'hidden' });
        }
      });
      return added[0] ?? null;
    },
    async closeBind() {
      await dialog().getByRole('button', { name: U.bindText.close, exact: true }).click();
      await dialog().waitFor({ state: 'hidden' });
    },
    /** Esc ile kapat (K7). */
    async closeBindWithEscape() {
      await page.keyboard.press('Escape');
      await dialog().waitFor({ state: 'hidden' });
    },
    /** Bağlı satırın bağ çipi (kaynak çipi; tıklayınca düzenleme diyaloğu). `key` = parametre anahtarı ('x'). */
    bindChipOf: (key) => ui.param(key).locator('button.st-chip').first(),
    /** Bağlı satırda düzenleme diyaloğunu açar (çipe tıkla). */
    async openBindEdit(key) {
      await ui.bindChipOf(key).click();
      await dialog().waitFor({ state: 'visible' });
      return dialog();
    },
    /** Bağlı satır: düzenleme kipi (çipe tıkla) ve "Bağı kaldır". */
    async removeBinding(key) {
      await ui.openBindEdit(key);
      await dialog().getByRole('button', { name: U.bindText.remove, exact: true }).click();
    },
    /** Menüde görünen çıkış/çip adları (aday listesi; "kendisi/döngü yok" denetimi). */
    async bindCandidates() {
      return dialog().getByRole('button').allInnerTexts();
    },

    // --- Sinyal şeridi -------------------------------------------------------------------------------------------
    /** Şerit öğeleri: [{ text, barRatio }] — seviye çubuğunun genişlik oranı (aria-valuenow ya da stil genişliği). */
    async stripItems() {
      return strip().getByRole('listitem').evaluateAll((els) =>
        els.map((e) => {
          const bar = e.querySelector('[role=progressbar],[role=meter],[data-bar]');
          let ratio = null;
          if (bar) {
            const vn = bar.getAttribute('aria-valuenow');
            const vmax = Number(bar.getAttribute('aria-valuemax') ?? 1);
            if (vn !== null) ratio = Number(vn) / (vmax || 1);
            else if (bar.parentElement) ratio = bar.getBoundingClientRect().width / (bar.parentElement.getBoundingClientRect().width || 1);
          }
          return { text: (e.textContent ?? '').trim(), barRatio: ratio };
        }),
      );
    },
    /**
     * Ses dosyası (Inspector Kaynak › Dosya…). Chromium'da `<input type=file>`/filechooser; Electron'da yerel diyalog
     * (mockDialogs ile taklit; dosya yolu T8b'de verilir). Tarayıcı yolu: Dosya… düğmesine tıkla, filechooser'a ver.
     */
    async chooseAudioFile(path, { buttonName = /Dosya/ } = {}) {
      const chooser = page.waitForEvent('filechooser');
      await inspector().getByRole('button', { name: buttonName }).first().click();
      await (await chooser).setFiles(path);
    },

    // --- Geri al / yinele ----------------------------------------------------------------------------------------
    /** Chromium: klavye (Cmd/Ctrl+Z); Electron: menü öğesi (plan R5). Odak düzenlenebilir alandaysa graph geri alınmaz (K6). */
    async undo() {
      if (s.electron) return ui.clickHistoryMenu(U.menuIds.undo);
      await page.keyboard.press(shortcuts.undo);
    },
    async redo() {
      if (s.electron) return ui.clickHistoryMenu(U.menuIds.redo);
      await page.keyboard.press(shortcuts.redo);
    },
    /** Electron: menü öğesi → IPC eşzamansız; `store.history` değişene ya da `menuSettle.timeoutMs` dolana kadar bekler. */
    async clickHistoryMenu(id) {
      const before = JSON.stringify(await ui.history());
      const clicked = await (await import('./electron.js')).clickMenu(s.electron.app, id);
      const t0 = Date.now();
      while (Date.now() - t0 < U.menuSettle.timeoutMs) {
        if (JSON.stringify(await ui.history()) !== before) break;
        await new Promise((r) => setTimeout(r, U.menuSettle.pollMs));
      }
      return clicked;
    },
    /** store.history { undo, redo } (K3: "history.undo 1 azalır"). */
    history: () => api.get('store.history'),

    // --- Paneller / düzen ----------------------------------------------------------------------------------------
    /** Her panelin kutusu: { [id]: { x, y, width, height } | null }. */
    async layout() {
      const out = {};
      for (const id of U.panels) {
        const loc = panel(id);
        out[id] = (await loc.count()) ? await loc.boundingBox() : null;
      }
      return out;
    },
    /** Panelin dockview grup kutusu (`.dv-groupview`): panel kutusu 2 px dar olduğundan K10 grup kutusuyla ölçülür. */
    groupBox: (id) => panel(id).locator('xpath=ancestor::*[contains(concat(" ", normalize-space(@class), " "), " dv-groupview ")][1]').boundingBox(),
    /** Sol sütun (sahne) ve sağ sütun (inspector) grup genişliği: K10 varsayılan 280 / 360 ± 2. */
    async columnWidths() {
      const [l, r] = await Promise.all([ui.groupBox('sahne'), ui.groupBox('inspector')]);
      return { left: l?.width ?? null, right: r?.width ?? null };
    },
    /** Dikey ayraçlardan (genişlik < yükseklik) `x`'e en yakın olanın indeksi. */
    async sashNear(x) {
      const boxes = await page.locator(SEL.sash).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, w: r.width, h: r.height }; }));
      let best = -1;
      boxes.forEach((b, i) => { if (b.h > b.w && (best < 0 || Math.abs(b.x - x) < Math.abs(boxes[best].x - x))) best = i; });
      return best;
    },
    /** n'inci görünür ayracı yatay dx piksel sürükler (K10). */
    async dragSash(index, dx, steps = 10) {
      const loc = page.locator(SEL.sash).nth(index);
      const b = await loc.boundingBox();
      if (!b) throw new Error(`ayraç ${index} görünmüyor`);
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y, { steps });
      await page.mouse.up();
    },
    /** Viewport canvas'ı: arka boyut, CSS kutusu, DPR (K10: arka boyut = kutu × DPR ± 1). */
    canvasInfo() {
      const sel = panelSelector('onizleme', 'canvas');
      return page.evaluate((sel) => {
        const c = document.querySelector(sel);
        if (!c) return null;
        const r = c.getBoundingClientRect();
        return { width: c.width, height: c.height, boxW: r.width, boxH: r.height, dpr: window.devicePixelRatio };
      }, sel);
    },
    /**
     * Panel sekmesini hedef noktaya sürükler (HTML5 sürükle-bırak: dockview). Sürüklemeyi başlatan küçük bir ilk hareket ve
     * bırakmadan önce kısa bekleme gerekir (bırakma bölgesi göstergesi dragover ile güncellenir). Grubun İÇERİK alanının
     * ortası sekme olarak birleştirir; kenarlar yeni grup böler; sekme şeridi bırakınca sürüklenen paneli eklemez (ölçüldü).
     */
    async dragPanelTab(tabText, toPoint, steps = 25) {
      const tab = page.locator('.dv-tab').filter({ hasText: tabText }).first();
      const b = await tab.boundingBox();
      if (!b) throw new Error(`"${tabText}" sekmesi görünmüyor`);
      const x = b.x + b.width / 2;
      const y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 5, y + 5, { steps: 3 });
      await page.mouse.move(toPoint.x, toPoint.y, { steps });
      await page.waitForTimeout(200);
      await page.mouse.up();
    },

    // --- T6 test kancası eki (yalnız ?test=1) ---------------------------------------------------------------------
    hooks: {
      selection: () => api.call(e2e.studioApi.uiTest.selection),
      /** UI saati p95 (ms/kare) — K16. */
      stats: () => api.call(e2e.studioApi.uiTest.stats),
      layout: () => api.call(e2e.studioApi.uiTest.layout),
      resetLayout: () => api.call(e2e.studioApi.commands.resetLayout),
    },

    // --- Hesaplanmış stil (K7, K11) --------------------------------------------------------------------------------
    /** Konumlayıcının hesaplanmış stilinden verilen özellikler. */
    style: (loc, props) => loc.evaluate((el, ps) => {
      const cs = getComputedStyle(el);
      return Object.fromEntries(ps.map((p) => [p, cs.getPropertyValue(p)]));
    }, props),
    /** Ağ dışı fontlar yüklendi mi (K11): document.fonts.check(her kural). */
    fontsOk: () => page.evaluate((rules) => Object.fromEntries(rules.map((r) => [r, document.fonts.check(r)])), U.design.fontChecks),

    // --- Çıktı ölçümleri ------------------------------------------------------------------------------------------
    /**
     * Önizleme canvas'ının ekran görüntüsü (sunum yolu): "Yüz koruma açık" rozeti gizlenir ve kutu panel köşe yarıçapı
     * kadar içeri çekilir (panelin yuvarlak köşeleri canvas'ı kırpar; arayüz pikselleri ölçüme girmesin). Siyahlık kuralı
     * gevşemez: ölçülen bölgede tüm pikseller canvas pikseli.
     */
    async previewShot(testInfo, name) {
      const box = await page.locator(SEL.canvasPreview).boundingBox();
      if (!box) throw new Error('önizleme canvas görünmüyor');
      const r = U.design.panelRadiusPx;
      const clip = { x: box.x + r, y: box.y + r, width: box.width - 2 * r, height: box.height - 2 * r };
      const path = testInfo.outputPath(`${name}.png`);
      const buf = await page.screenshot({ path, clip, style: SEL.hideOverlayCss });
      await testInfo.attach(name, { path, contentType: 'image/png' });
      return { buf, path };
    },
    /** Çıktıyı okur → { w, h, data } (scene.js readOut ile aynı). */
    async readOut(which = 'projector') {
      const { width, height, data } = await api.readOutput(which);
      return { w: width, h: height, data };
    },
  };
  return ui;
}
