// content-model.js: "Yüzey içeriği" görünümünün saf mantığı (F20b2 Y19b, ADR-0046, tasarım İçerik A). DOM/GPU yok, Vitest ile sınanır.
// Kullanan: ui/content-menu.js (görünüm seçicideki yüzey menüsü), panels/viewport.js (rozet, mini "çıktıdaki yeri", durum uzlaştırma).
//   aspectLabel(aspect)                    '16:9' / '1:1' gibi hazır oran, değilse '1,78:1'
//   contentMenuItems(state, o)             menü öğeleri: 'Çıktı' + her yüzey ({ kind, id, label, hint, colorVar, index })
//   reconcileContentSurface(id, state)     yüzey silindi/kapatıldıysa null
//   contentBadgeText(name, label)          rozet metni
//   hiddenOutsideCount(state, id)          bu yüzey dışındaki nesne sayısı (içerik görünümünde gizli)
//   miniPoints(corners)                    köşe dörtgeni → SVG `points` (0..1 birim kare, y aşağı)
import { config } from '../config.js';
import { surfaceColorIndex, surfaceColorVar } from './surface-model.js';

const UI = config.surface.ui;
const nf = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 2, minimumFractionDigits: 2 });

/** En-boy (genişlik/yükseklik) → etiket: hazır oran (±aspectTolerance) ya da `1,78:1`. */
export function aspectLabel(aspect) {
  if (!(typeof aspect === 'number' && Number.isFinite(aspect) && aspect > 0)) return '—';
  const hit = UI.aspectPresets.find((p) => Math.abs(p.w / p.h - aspect) <= UI.aspectTolerance);
  return hit ? hit.id : `${nf.format(aspect)}:1`;
}

const isSurfaceNode = (n) => n && n.kind === 'object';
const nodeCount = (state, id) => Object.values(state?.nodes ?? {}).filter((n) => isSurfaceNode(n) && n.surface === id).length;

/**
 * Yüzey menüsü öğeleri. `aspectOf(id)`: çözülmüş yüzey en-boyu (motor); `outAspect`: çıktı en-boyu.
 * Kapalı (`enabled === false`) yüzey listelenir ama seçilemez (`disabled`).
 * @returns {{ kind: 'output'|'surface', id: string|null, label: string, hint: string, colorVar: string|null, index: number, disabled: boolean }[]}
 */
export function contentMenuItems(state, { aspectOf = () => null, outAspect = 1 } = {}) {
  const items = [{ kind: 'output', id: null, label: 'Çıktı', hint: `tüm projektör · ${aspectLabel(outAspect)}`, colorVar: null, index: -1, disabled: false }];
  (state?.surfaces ?? []).forEach((s, i) => {
    const a = aspectOf(s.id);
    const n = nodeCount(state, s.id);
    items.push({
      kind: 'surface',
      id: s.id,
      label: s.name ?? s.id,
      hint: `${aspectLabel(a ?? (s.aspect > 0 ? s.aspect : outAspect))} · ${n} nesne`,
      colorVar: surfaceColorVar(i),
      index: surfaceColorIndex(i),
      disabled: s.enabled === false,
    });
  });
  return items;
}

/** Seçili içerik yüzeyinin yeni durumda geçerli hâli: yüzey var ve açıksa aynı kimlik, yoksa null. */
export function reconcileContentSurface(id, state) {
  if (id == null) return null;
  const s = (state?.surfaces ?? []).find((x) => x.id === id);
  return s && s.enabled !== false ? id : null;
}

export const contentBadgeText = (name, label) => `Yüzey içeriği · ${name} · ${label}`;

/** İçerik görünümünde gizli nesne sayısı: bu yüzeye atanmamış nesneler (ana katman + diğer yüzeyler). */
export function hiddenOutsideCount(state, id) {
  return Object.values(state?.nodes ?? {}).filter((n) => isSurfaceNode(n) && n.surface !== id).length;
}

/** Yüzey sırası → renk değişkeni (menü noktası, mini şekil). */
export const contentColorVar = (state, id) => surfaceColorVar(Math.max(0, (state?.surfaces ?? []).findIndex((s) => s.id === id)));

/** Köşe dizisi [x0,y0,...x3,y3] (çıktı uv) → SVG `points`; geçersizse ''. */
export function miniPoints(corners) {
  if (!Array.isArray(corners) || corners.length < 8 || !corners.slice(0, 8).every((v) => typeof v === 'number' && Number.isFinite(v))) return '';
  const pts = [];
  for (let i = 0; i < 8; i += 2) pts.push(`${+corners[i].toFixed(4)},${+corners[i + 1].toFixed(4)}`);
  return pts.join(' ');
}
