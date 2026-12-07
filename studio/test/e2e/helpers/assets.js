// F6b varlık e2e yardımcıları (T15a). Sayılar/adlar/seçiciler e2e.config.js `assets`; fikstürler scripts/make-asset-fixtures.mjs.
// Uygulama tarafı henüz yokken sözleşmeye göre yazıldı (plan §1.2 S3/S5/S6): window.studio.assets.{import,status},
// Inspector/bırakma alanı seçicileri. `@playwright/test` içe aktarmaz (Node fs + sayfa içi kod dizgeleri).
// Dosya belirtimi `FileSpec`:
//   string                                  fikstür adı (ör. 'dort-renk.png') ya da mutlak yol
//   { name, mimeType?, buffer }             bellekten dosya
//   { name, mimeType?, size, head? }        SENTETİK: `size` bayt (sıfır dolgulu), başı `head` (Buffer/base64); büyük dosyada
//                                           bayt aktarılmaz, File sayfa içinde kurulur (K29: 65 MB PNG başlıklı, K38: 128 MB)
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { e2e } from '../e2e.config.js';

const A = e2e.assets;
const UI = A.ui;
const API = e2e.studioApi;

// --- Fikstür yolları ------------------------------------------------------------------------------------------------
/** Fikstürün mutlak yolu (üretilen ya da depodaki); yoksa hata. */
export function fixturePath(name) {
  if (A.generated[name]) return resolve(e2e.appRoot, A.dirs.generated, name);
  if (A.stored[name]) return resolve(e2e.appRoot, A.dirs.stored, name);
  throw new Error(`bilinmeyen fikstür: ${name} (e2e.config.js assets.generated/stored)`);
}
export const fixtureMime = (name) => A.generated[name] ?? A.stored[name] ?? 'application/octet-stream';
export const fixtureBytes = (name) => statSync(fixturePath(name)).size;

/** FileSpec → { name, mimeType, buffer } | { name, mimeType, size, head } | { name, mimeType, path }. */
export function fileSpec(file) {
  if (typeof file === 'string') {
    const path = existsSync(file) ? file : fixturePath(file);
    return { name: basename(path), mimeType: fixtureMime(basename(path)), path };
  }
  return { mimeType: 'application/octet-stream', ...file };
}
const isSynthetic = (s) => typeof s.size === 'number' && !s.buffer;

/** Bellekteki (base64) biçim: sayfa içi File kurucusuna geçer. Sentetik: size + head. */
function wire(spec) {
  if (spec.path) return { name: spec.name, type: spec.mimeType, b64: readFileSync(spec.path).toString('base64') };
  if (spec.buffer) return { name: spec.name, type: spec.mimeType, b64: Buffer.from(spec.buffer).toString('base64') };
  const head = spec.head ? Buffer.from(spec.head, typeof spec.head === 'string' ? 'base64' : undefined) : Buffer.alloc(0);
  return { name: spec.name, type: spec.mimeType, size: spec.size, b64: head.toString('base64') };
}

/** Sayfa içi: wire[] → File[] (sentetik: baş + sıfır dolgu, parçalı Blob). */
const MAKE_FILES = `(items) => items.map((w) => {
  const head = Uint8Array.from(atob(w.b64), (c) => c.charCodeAt(0));
  const parts = [head];
  if (w.size !== undefined) {
    let left = w.size - head.length;
    const chunk = new Uint8Array(Math.min(left, 8 * 1024 * 1024));
    while (left > 0) { const n = Math.min(left, chunk.length); parts.push(n === chunk.length ? chunk : chunk.subarray(0, n)); left -= n; }
  }
  return new File(parts, w.name, { type: w.type });
})`;

// Sayfa içi yardımcı DİZGE ifadesi olarak kurulur (api.js emsali): Playwright dizgeyi CDP ile çalıştırır, üretim CSP'sinde
// (Electron `studio://app`, 'unsafe-eval' yok) sayfa kodu eval kullanmaz. NOT: dizge verilen evaluate/evaluateHandle işlevi
// ÇAĞIRMAZ (ifadeyi değerlendirir), bu yüzden kurulum bir kez ifade olarak yapılır, çağrılar gerçek işlevlerle.
const installFiles = (page) => page.evaluate(`window.__assetFiles = window.__assetFiles || (${MAKE_FILES})`);

/** Sayfa içi (gerçek işlev): `el.files = items` + change. installFiles ile kurulan window.__assetFiles'ı kullanır. */
function setInputFilesInPage(el, items) {
  const dt = new DataTransfer();
  for (const f of window.__assetFiles(items)) dt.items.add(f);
  el.files = dt.files;
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

// --- Inspector ile içe aktarma -------------------------------------------------------------------------------------
const inspectorOf = (page) => page.getByRole(e2e.ui.selectors.inspector.role, { name: e2e.ui.selectors.inspector.name });

/**
 * Seçili düğümün Inspector varlık satırından dosya içe aktarır. `labelOrKey`: parametre etiketi ('Kaynak') ya da anahtarı
 * ('src'). Gizli `input[type=file]` hedeflenir: gerçek dosya/bellek belirtimi `setInputFiles`; sentetik belirtim sayfa içinde
 * `input.files` + `change` olayı ile. İçe aktarma çözümünü beklemez: `waitAssetState` kullan.
 */
export async function importViaInspector(s, labelOrKey, file) {
  const page = s.page;
  const row = inspectorOf(page).locator('[data-param]').filter({ has: page.getByRole('button', { name: UI.chooseLabel(labelOrKey) }) });
  const input = row.locator('input[type=file]').or(inspectorOf(page).locator(UI.inputSelector(labelOrKey))).first();
  const spec = fileSpec(file);
  if (isSynthetic(spec)) {
    await installFiles(page);
    await input.evaluate(setInputFilesInPage, [wire(spec)]);
  } else if (spec.path) {
    await input.setInputFiles(spec.path);
  } else {
    await input.setInputFiles({ name: spec.name, mimeType: spec.mimeType, buffer: Buffer.from(spec.buffer) });
  }
}

// --- Bırakma alanı ---------------------------------------------------------------------------------------------------
export const dropZone = (s) => s.page.getByRole(UI.dropZone.role, { name: UI.dropZone.name });

// --- Durum ---------------------------------------------------------------------------------------------------------
/** window.studio.assets.status(nodeId) → { state, id, code?, message? } | null (değeri '' olan düğüm). */
export const assetStatus = (s, nodeId) => s.api.call(API.assets.status, nodeId);

/** `window.studio.assets.import(file, { accept })`: tarayıcıdan (DOM'suz) içe aktarma; ret → { error: { code, message } }. */
export function importViaApi(s, file, accept) {
  const w = wire(fileSpec(file));
  return installFiles(s.page).then(() =>
    s.page.evaluate(
      async ([item, acc, path]) => {
        const [f] = window.__assetFiles([item]);
        let o = window.studio;
        const parts = path.split('.');
        for (const p of parts.slice(0, -1)) o = o[p];
        try {
          return { ok: true, asset: await o[parts.at(-1)](f, { accept: acc }) };
        } catch (e) {
          return { ok: false, error: { code: e.code ?? null, message: e.message } };
        }
      },
      [w, accept, API.assets.import],
    ),
  );
}

/**
 * Düğüm durumu `state` olana dek bekler (yokla); zaman aşımında hata (son durum iletiyle). `state` 'empty' → status() null.
 * Döner: son durum nesnesi.
 */
export async function waitAssetState(s, nodeId, state, { timeout = A.thresholds.ok.timeoutMs } = {}) {
  const t0 = Date.now();
  let last = null;
  for (;;) {
    last = await assetStatus(s, nodeId);
    if ((last?.state ?? 'empty') === state) return last;
    if (Date.now() - t0 > timeout) throw new Error(`düğüm ${nodeId} ${timeout} ms içinde "${state}" olmadı; son durum: ${JSON.stringify(last)}`);
    await s.page.waitForTimeout(20);
  }
}

/**
 * Video öğesi bilgisi (test kancası; yalnız ?test=1). Beklenen biçim (plan'da sabit değil; T16 testHooks'ta açar):
 * { currentTime, paused, playbackRate, readyState, videoWidth, videoHeight, ended?, frames? }. Kanca yoksa hata atar.
 */
export const videoInfo = (s, nodeId) => s.api.call(API.assetTest.videoInfo, nodeId);
/** ctx.assets.stats() (test kancası): { textures, videos, gltf, refs } (K39). */
export const assetStats = (s) => s.api.call(API.assetTest.stats);

// --- CSP ihlalleri (K32) ---------------------------------------------------------------------------------------------
/** Sayfa yüklenmeden ÖNCE çağır (context init script): `securitypolicyviolation` olaylarını sayar. */
export async function watchCsp(context) {
  await context.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
}

// --- Electron depo (Node fs) -------------------------------------------------------------------------------------------
/**
 * `userData/varliklar/` ve `.gecici/` içeriği (Electron e2e; userData = `s.electron.userData`). Kök yoksa boş.
 * @returns {{ files: { name: string, bytes: number }[], temp: string[], names: string[] }}
 */
export function depotFiles(userData) {
  const dir = join(userData, A.depot.dir);
  const list = (d) => (existsSync(d) ? readdirSync(d) : []);
  const files = list(dir)
    .filter((n) => n !== A.depot.tempDir && statSync(join(dir, n)).isFile())
    .map((name) => ({ name, bytes: statSync(join(dir, name)).size }));
  return { files, temp: list(join(dir, A.depot.tempDir)), names: files.map((f) => f.name) };
}

// =====================================================================================================================
// T15b eki: ölçüm yardımcıları (saf piksel) ve sayfa içi izleyiciler. Görüntü = { w, h, data } (pixels.js), satır 0 = üst.
// =====================================================================================================================
const FULL_REGION = { x0: 0, y0: 0, x1: 1, y1: 1 };

/** Bölgede (normalize) luma (Rec.709, sRGB kodlu) > level olan piksellerin sınır kutusu (piksel) + sayısı. */
export function litBounds(img, region = FULL_REGION, level = e2e.ui.lit.luma) {
  const xa = Math.max(0, Math.floor(region.x0 * img.w)), xb = Math.min(img.w - 1, Math.ceil(region.x1 * img.w) - 1);
  const ya = Math.max(0, Math.floor(region.y0 * img.h)), yb = Math.min(img.h - 1, Math.ceil(region.y1 * img.h) - 1);
  let n = 0, x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1, lumaSum = 0, total = 0;
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) {
      const i = (y * img.w + x) * 4;
      const l = 0.2126 * img.data[i] + 0.7152 * img.data[i + 1] + 0.0722 * img.data[i + 2];
      total++;
      lumaSum += l;
      if (l > level) {
        n++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return { n, total, ratio: total ? n / total : 0, meanLuma: total ? lumaSum / total / 255 : 0, x0, x1, y0, y1, width: x1 - x0 + 1, height: y1 - y0 + 1 };
}

/** Bölgedeki en büyük kanal farkı (alfa hariç). */
export function maxDiffIn(a, b, region = FULL_REGION) {
  if (a.w !== b.w || a.h !== b.h) return Infinity;
  const xa = Math.max(0, Math.floor(region.x0 * a.w)), xb = Math.min(a.w - 1, Math.ceil(region.x1 * a.w) - 1);
  const ya = Math.max(0, Math.floor(region.y0 * a.h)), yb = Math.min(a.h - 1, Math.ceil(region.y1 * a.h) - 1);
  let m = 0;
  for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
    const i = (y * a.w + x) * 4;
    for (let c = 0; c < 3; c++) m = Math.max(m, Math.abs(a.data[i + c] - b.data[i + c]));
  }
  return m;
}

/** Dünya kutusu (merkez + boyut, projektör uzayı) → normalize bölge. */
export const worldBox = (img, cx, cy, w, h, scale = 1) => {
  const aspect = img.w / img.h;
  return { x0: (cx - (w * scale) / 2) / aspect / 2 + 0.5, x1: (cx + (w * scale) / 2) / aspect / 2 + 0.5, y0: 0.5 - (cy + (h * scale) / 2) / 2, y1: 0.5 - (cy - (h * scale) / 2) / 2 };
};

/** Normalize (xn, yn) konumundaki piksel [r, g, b]. */
export const pixelAtN = (img, xn, yn) => {
  const x = Math.min(img.w - 1, Math.max(0, Math.floor(xn * img.w)));
  const y = Math.min(img.h - 1, Math.max(0, Math.floor(yn * img.h)));
  const i = (y * img.w + x) * 4;
  return [img.data[i], img.data[i + 1], img.data[i + 2]];
};

/**
 * Yer tutucu ölçümü (K21/K30/K36): dünya kutusu (cx, cy, w, h) için kenar şeritlerinde lit piksel sayısı (sol/sağ/üst/alt),
 * iç bölgenin (çerçeveden `inset` px içeride, köşegen şeritleri hariç) en büyük kanalı. lineWidth dünya birimi.
 */
export function placeholderMetrics(img, { cx = 0, cy = 0, w, h, lineWidth, inset = e2e.assets.thresholds.placeholderInset, level = e2e.ui.lit.luma }) {
  const ppu = img.h / 2; // piksel / dünya birimi
  const ccx = img.w / 2 + cx * ppu;
  const ccy = img.h / 2 - cy * ppu;
  const hw = (w * ppu) / 2, hh = (h * ppu) / 2;
  const lw = lineWidth * ppu;
  const at = (x, y) => {
    const i = (y * img.w + x) * 4;
    return [img.data[i], img.data[i + 1], img.data[i + 2]];
  };
  const lum = (x, y) => { const [r, g, b] = at(x, y); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const edge = { left: 0, right: 0, top: 0, bottom: 0 };
  const band = Math.ceil(lw) + 2;
  for (let y = Math.max(0, Math.floor(ccy - hh) - 1); y <= Math.min(img.h - 1, Math.ceil(ccy + hh) + 1); y++) {
    for (let x = Math.max(0, Math.floor(ccx - hw) - 1); x <= Math.min(img.w - 1, Math.ceil(ccx + hw) + 1); x++) {
      const dx = x + 0.5 - ccx, dy = y + 0.5 - ccy;
      if (lum(x, y) <= level) continue;
      // yalnız kenar şeridinde say (köşegen/içerisi değil)
      if (Math.abs(dy) > hh - band && Math.abs(dx) < hw - band) edge[dy < 0 ? 'top' : 'bottom']++;
      if (Math.abs(dx) > hw - band && Math.abs(dy) < hh - band) edge[dx < 0 ? 'left' : 'right']++;
    }
  }
  let innerMax = 0, innerN = 0;
  const dn = Math.hypot(hw, hh);
  for (let y = Math.floor(ccy - hh); y <= Math.ceil(ccy + hh); y++) {
    for (let x = Math.floor(ccx - hw); x <= Math.ceil(ccx + hw); x++) {
      if (x < 0 || y < 0 || x >= img.w || y >= img.h) continue;
      const dx = x + 0.5 - ccx, dy = y + 0.5 - ccy;
      if (Math.abs(dx) > hw - lw - inset || Math.abs(dy) > hh - lw - inset) continue;
      // iki köşegene uzaklık (şerit yarı genişliği lw/2 + kenar yumuşatma payı)
      if (Math.abs(hh * dx - hw * dy) / dn < lw + 3 || Math.abs(hh * dx + hw * dy) / dn < lw + 3) continue;
      innerN++;
      innerMax = Math.max(innerMax, ...at(x, y));
    }
  }
  return { edge, innerMax, innerN };
}

/** Sayfa içi: kimlikli `video` öğelerini toplar (document.createElement yamalı; sayfa yüklenmeden önce çağır). */
export async function watchVideos(context) {
  await context.addInitScript(() => {
    const orig = Document.prototype.createElement;
    window.__videos = [];
    Document.prototype.createElement = function (tag, ...rest) {
      const el = orig.call(this, tag, ...rest);
      if (String(tag).toLowerCase() === 'video') window.__videos.push(el);
      return el;
    };
  });
}

/**
 * Sayfa içi sürekli izleyici (içe aktarma Playwright dışından tetiklenirken kare sayısını doğru ölçmek için): her çizilen
 * karede çıktıyı okur; `status(nodeId).state === 'ok'` olduğu kareyi (okFrame) ve `probe` sağlandığı ilk kareyi (passFrame)
 * kaydeder. probe: { kind: 'colors', points: [{ xn, yn, rgb }], tol } | { kind: 'lit', region, level, ratioMin }.
 * `finishProbe` sonucu bekler: { ok, okFrame, passFrame, frames (= passFrame - okFrame), msOk, msPass }.
 */
export function startProbe(page, nodeId, probe, { timeoutMs = 8000, which = 'projector' } = {}) {
  return page.evaluate(
    ([id, pr, timeout, wh]) => {
      const t = window.studio.test;
      const t0 = performance.now();
      const luma = (o, k) => 0.2126 * o.data[k] + 0.7152 * o.data[k + 1] + 0.0722 * o.data[k + 2];
      const passes = (o) => {
        if (pr.kind === 'colors') {
          return pr.points.every((p) => {
            const x = Math.min(o.width - 1, Math.floor(p.xn * o.width)), y = Math.min(o.height - 1, Math.floor(p.yn * o.height));
            const k = (y * o.width + x) * 4;
            return [0, 1, 2].every((c) => Math.abs(o.data[k + c] - p.rgb[c]) <= pr.tol);
          });
        }
        const xa = Math.floor(pr.region.x0 * o.width), xb = Math.ceil(pr.region.x1 * o.width) - 1;
        const ya = Math.floor(pr.region.y0 * o.height), yb = Math.ceil(pr.region.y1 * o.height) - 1;
        let n = 0, lit = 0;
        for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) { n++; if (luma(o, (y * o.width + x) * 4) > pr.level) lit++; }
        return n > 0 && lit / n >= pr.ratioMin;
      };
      window.__probe = (async () => {
        const r = { ok: false, okFrame: null, passFrame: null, msOk: null, msPass: null };
        while (performance.now() - t0 < timeout) {
          const o = await t.readOutput(wh);
          const fr = t.frames;
          if (r.okFrame === null && window.studio.assets.status(id)?.state === 'ok') { r.okFrame = fr; r.msOk = performance.now() - t0; }
          if (r.okFrame !== null && passes(o)) { r.ok = true; r.passFrame = fr; r.msPass = performance.now() - t0; break; }
        }
        r.frames = r.passFrame !== null && r.okFrame !== null ? r.passFrame - r.okFrame : null;
        return r;
      })();
    },
    [nodeId, probe, timeoutMs, which],
  );
}
export const finishProbe = (page) => page.evaluate(() => window.__probe);

