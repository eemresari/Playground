// F9b-3a Düzenle görünümü e2e yardımcıları (E137-E144): çerçeve geometrisi, dünya↔sayfa dönüşümü, gerçek işaretçi sürüklemesi,
// setParams sayacı kancası. Sayılar src/config.js ui.edit (uygulama) ve e2e.config.js edit (test) tablolarından.
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

export const ET = e2e.edit;

export const frameBox = (s) => s.page.evaluate(() => { const r = document.querySelector('.vp-edit-frame').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
export const selectionId = (s) => s.api.call('test.ui.selection');
export const nodeParams = async (s, id) => (await s.api.state()).nodes[id].params;

/** Dünya (x,y; y yukarı) → sayfa pikseli; k = px/birim (= çerçeve yüksekliği / 2). */
export async function toPage(s, wx, wy) {
  const f = await frameBox(s);
  const k = f.h / 2;
  return { x: f.x + f.w / 2 + wx * k, y: f.y + f.h / 2 - wy * k, k, outAspect: f.w / f.h };
}

/** Gerçek işaretçi sürüklemesi: from'a git, bas, `moves` adımda (dx,dy) kaydır, bırak. */
export async function dragBy(s, from, dx, dy, moves = ET.drag.moves, { release = true } = {}) {
  const m = s.page.mouse;
  await m.move(from.x, from.y);
  await m.down();
  for (let i = 1; i <= moves; i++) await m.move(from.x + (dx * i) / moves, from.y + (dy * i) / moves);
  if (release) await m.up();
}

