// F9b-3a Düzenle görünümü e2e yardımcıları (E137-E144): çerçeve geometrisi, dünya↔sayfa dönüşümü, gerçek işaretçi sürüklemesi,
// setParams sayacı kancası. Sayılar src/config.js ui.edit (uygulama) ve e2e.config.js edit (test) tablolarından.
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

export const EC = config.ui.edit;
export const ET = e2e.edit;

export const stageBox = (s) => s.page.evaluate(() => { const r = document.querySelector('.vp-stage').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
export const canvasBox = (s) => s.page.evaluate(() => { const r = document.querySelector('.vp-stage canvas:not(.vp-overlay)').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
export const frameBox = (s) => s.page.evaluate(() => { const r = document.querySelector('.vp-edit-frame').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; });
export const editCount = (s) => s.page.locator('.vp-edit').count();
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

/** store.subscribe ile node.setParams sayacı + rAF penceresi başına en çok (studio.store bir görünüm nesnesidir: dispatch sarılamaz). */
export const installProbe = (s) => s.page.evaluate(() => {
  const P = (window.__editProbe = { total: 0, cur: 0, maxPerFrame: 0, frames: 0, stop: false });
  window.studio.store.subscribe((ev) => { if (ev?.command?.type === 'node.setParams') { P.total++; P.cur++; } });
  const tick = () => { P.maxPerFrame = Math.max(P.maxPerFrame, P.cur); P.cur = 0; P.frames++; if (!P.stop) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
export const readProbe = (s) => s.page.evaluate(() => { const P = window.__editProbe; return { total: P.total, maxPerFrame: Math.max(P.maxPerFrame, P.cur), rafFrames: P.frames }; });
