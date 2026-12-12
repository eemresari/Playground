// F10a1 çıktı efekti e2e yardımcıları (T95): fx teşhisi (test.fxFrames / test.fxStats), düğüm ekleme, piksel ölçümleri.
// Sayılar e2e.config.js `fx` bölümünde.
import { readdirSync, readFileSync } from 'node:fs';
import { e2e } from '../e2e.config.js';
import { stats, whole } from './pixels.js';

const F = e2e.fx;

export const fxFrames = (s) => s.page.evaluate(() => window.studio.test.fxFrames);
export const fxStats = (s) => s.page.evaluate(() => window.studio.test.fxStats());

/** Sahneye küçük parlak nesne ekler → düğüm kimliği. */
export const addSmallBright = (s) => s.api.addNode('shape', F.smallBright);

/** fx düğümü ekler (parametreler verilmezse varsayılan) → kimlik. */
export const addFx = (s, op, params) => s.api.addNode(op, params);

/** state.order içindeki fx düğümlerinin sırası (uygulanma sırası). */
export async function fxOrder(s) {
  const st = await s.api.state();
  return st.order.filter((id) => st.nodes[id]?.kind === 'fx');
}

/** Tüm görüntünün sRGB piksel toplamı (R+G+B): eklenen ışığın kaba ölçüsü. */
export function lightSum(img) {
  let sum = 0;
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1] + d[i + 2];
  return sum;
}

/** İki görüntünün tam eşitliği (bayt bayt, alfa dahil). */
export function identical(a, b) {
  if (a.w !== b.w || a.h !== b.h) return false;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) return false;
  return true;
}

/** Hücre ortalama luma'ları (cols × rows), farklı çözünürlükler karşılaştırılabilsin. */
export function cellMeans(img, { cols, rows } = F.previewCells) {
  const out = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      out.push(stats(img, { x0: c / cols, y0: r / rows, x1: (c + 1) / cols, y1: (r + 1) / rows }).luma);
    }
  }
  return out;
}

/** Nesne kutusundan (merkez, yarı boyut: kare yüksekliği biriminde) ≥ d uzaklıktaki piksellerin maks. kanalı. */
export function maxFarFrom(img, { cx = 0.5, cy = 0.5, halfW, halfH }, d) {
  const { w, h, data } = img;
  let max = 0;
  let n = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = ((x + 0.5) / w - cx) * (w / h);
      const py = (y + 0.5) / h - cy;
      const dx = Math.max(Math.abs(px) - halfW, 0);
      const dy = Math.max(Math.abs(py) - halfH, 0);
      if (Math.hypot(dx, dy) < d) continue;
      n++;
      const i = (y * w + x) * 4;
      max = Math.max(max, data[i], data[i + 1], data[i + 2]);
    }
  }
  return { max, n };
}

/** Kırmızı ve mavi kanal ağırlık merkezi x konumu farkı (px): RGB kaydır ayrışması. */
export function channelSeparationPx(img) {
  const { w, h, data } = img;
  let rs = 0, rw = 0, bs = 0, bw = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      rs += x * data[i]; rw += data[i];
      bs += x * data[i + 2]; bw += data[i + 2];
    }
  }
  return rw && bw ? rs / rw - bs / bw : 0;
}

export { whole };

/**
 * Tüm fx operatörleri (ADR-0031: elle id listesi yok). src/operators/<id>/index.js içinde `kind: 'fx'` olanlar;
 * uç parametre = config.js `<id>Config.ranges`: her parametre üst sınırda, `F.lowIsStrong` anahtarları alt sınırda.
 * @returns {Promise<{ id: string, extreme: Record<string, number>, black?: string }[]>}
 */
export async function fxOperators() {
  const root = new URL('../../../src/operators/', import.meta.url);
  const out = [];
  for (const d of readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory() || d.name.startsWith('_')) continue;
    let src;
    try { src = readFileSync(new URL(`${d.name}/index.js`, root), 'utf8'); } catch { continue; }
    if (!/^\s*kind:\s*'fx'/m.test(src)) continue;
    const cfg = (await import(new URL(`${d.name}/config.js`, root).href))[`${d.name}Config`];
    const extreme = {};
    for (const [k, r] of Object.entries(cfg.ranges)) extreme[k] = F.lowIsStrong.includes(k) ? r.min : r.max;
    Object.assign(extreme, F.extremeOverride?.[d.name]); // uç değer test nesnesini yutuyorsa (ör. ASCII hücresi > nesne)
    for (const k of Object.keys(extreme)) if (extreme[k] === undefined) delete extreme[k]; // undefined = parametre değil (ortak aralık)
    out.push({ id: d.name, extreme, black: /black:\s*'(\w+)'/.exec(src)?.[1], feedback: /feedback:\s*true/.test(src), defaults: cfg.defaults, ranges: cfg.ranges });
  }
  return out;
}
