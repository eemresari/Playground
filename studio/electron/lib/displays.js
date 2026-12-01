// electron/lib/displays.js — projektör ekranı seçimi (saf, Electron'suz; birim testlenir).
// legacy/app/electron/lib/displays.js'ten kopyalandı (ADR-0016 §2: içe aktarma yok), davranış aynı.
// Ekran biçimi: { id, bounds: { x, y, width, height }, label?, primary? }. Koordinatlar işletim sisteminin
// ekran koordinatlarıdır (ana ekran solda/sağda/üstte olabilir, negatif değerler normaldir).
import { shell } from '../config.js';

/** Elektron'daki `screen.getPrimaryDisplay().id` yoksa: `primary: true` işaretli ekran, o da yoksa ilki. */
function resolvePrimaryId(displays, primaryId) {
  if (primaryId !== undefined && primaryId !== null && displays.some((d) => d.id === primaryId)) return primaryId;
  return (displays.find((d) => d.primary) ?? displays[0])?.id ?? null;
}

/** Ekran sınırları içinde ortalanmış pencere (ekrandan büyükse ekrana sığdırılır). */
export function centeredBounds(bounds, size) {
  const width = Math.min(size.width, bounds.width);
  const height = Math.min(size.height, bounds.height);
  return {
    x: bounds.x + Math.round((bounds.width - width) / 2),
    y: bounds.y + Math.round((bounds.height - height) / 2),
    width,
    height,
  };
}

/**
 * Projektör için ekran seç.
 * Sıra: tercih kimliği (varsa ve ekran mevcutsa) → ana olmayan ilk ekran → ana ekran.
 * Hedef ana ekransa (tek ekran ya da tercih) pencere `windowed` (ortalı, çerçeveli) olur; ana olmayan ekranda
 * `opts.mode` ('borderless' | 'fullscreen') ve ekran sınırları birebir kullanılır.
 * @param {Array} displays
 * @param {number|string|null} primaryId ana ekran kimliği
 * @param {number|string|null} [pref] tercih edilen ekran kimliği (config ya da menü)
 * @param {{ mode?: string, windowed?: { width: number, height: number } }} [opts] varsayılan: electron/config.js
 * @returns {{ displayId: number|string|null, bounds: object, mode: string }}
 */
export function chooseDisplay(displays, primaryId, pref = null, opts = {}) {
  const mode = opts.mode ?? shell.projector.mode;
  const windowed = opts.windowed ?? shell.projector.windowed;
  if (!displays?.length) return { displayId: null, bounds: { x: 0, y: 0, ...windowed }, mode: 'windowed' };

  const primary = resolvePrimaryId(displays, primaryId);
  const target =
    displays.find((d) => pref !== null && pref !== undefined && d.id === pref) ??
    displays.find((d) => d.id !== primary) ??
    displays.find((d) => d.id === primary);

  if (target.id === primary) {
    return { displayId: target.id, bounds: centeredBounds(target.bounds, windowed), mode: 'windowed' };
  }
  return { displayId: target.id, bounds: { ...target.bounds }, mode };
}

/** Pencere çerçevesi kipe bağlıdır: yalnız 'windowed' çerçeveli (borderless/fullscreen çerçevesiz). */
export const frameFor = (mode) => mode === 'windowed';

/**
 * Çerçeve pencere oluşturulurken sabitlenir ve sonradan değişmez (Electron). Yeni yerleşimin kipi çerçeveyi
 * değiştirecekse (borderless ↔ windowed) pencere taşınamaz, kapatıp yeniden açılmalıdır.
 * @param {boolean|undefined} currentFrame açık pencerenin çerçevesi
 * @param {string} nextMode yeni kip
 */
export const needsReopen = (currentFrame, nextMode) => currentFrame !== undefined && currentFrame !== frameFor(nextMode);

const sameBounds = (a, b) => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

/**
 * Ekran listesi değişti: projektör penceresine ne yapılacak.
 * - Pencere yoksa (`current` null) ya da ekran eklendiyse: dokunma (`none`; `added` menüde gösterilir).
 * - Projektörün ekranı çıkarıldıysa: ana ekrana pencere olarak taşı (`move`).
 * - Projektörün ekranı duruyor ama sınırları değiştiyse (çözünürlük/yerleşim) ve pencere tam ekran kaplıyorsa:
 *   yeni sınırlara oturt (`move`, aynı ekran).
 * @param {Array} prev önceki liste
 * @param {Array} next yeni liste
 * @param {{ displayId: number|string|null, mode: string }|null} current açık projektörün ekranı ve kipi
 * @param {number|string|null} [nextPrimaryId] yeni listede ana ekran kimliği
 * @returns {{ type: 'none'|'move', added: Array, removed: Array, displayId?: any, bounds?: object, mode?: string }}
 */
export function onDisplaysChanged(prev, next, current, nextPrimaryId = null, opts = {}) {
  const nextIds = new Set(next.map((d) => d.id));
  const prevIds = new Set(prev.map((d) => d.id));
  const added = next.filter((d) => !prevIds.has(d.id));
  const removed = prev.filter((d) => !nextIds.has(d.id));
  const none = { type: 'none', added, removed };
  if (!current || current.displayId === null || current.displayId === undefined) return none;

  if (!nextIds.has(current.displayId)) {
    const primary = resolvePrimaryId(next, nextPrimaryId);
    const d = next.find((x) => x.id === primary);
    if (!d) return none;
    const windowed = opts.windowed ?? shell.projector.windowed;
    return { type: 'move', added, removed, displayId: d.id, bounds: centeredBounds(d.bounds, windowed), mode: 'windowed' };
  }

  const before = prev.find((d) => d.id === current.displayId);
  const after = next.find((d) => d.id === current.displayId);
  if (current.mode !== 'windowed' && before && !sameBounds(before.bounds, after.bounds)) {
    return { type: 'move', added, removed, displayId: after.id, bounds: { ...after.bounds }, mode: current.mode };
  }
  return none;
}
