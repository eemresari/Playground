// F8b1 Vision paneli e2e yardımcıları (T31): sekme/satır/göz seçicileri, kalıcı ayar okuma.
import { config } from '../../../src/config.js';
import { visionTab, layersOf, overlayStats } from './preview.js';

export { visionTab, layersOf, overlayStats };
export const VZ = config.ui.vision;
export const row = (s, id) => s.page.locator(`li.vz-row[data-layer="${id}"]`);
export const eye = (s, id) => row(s, id).locator('button.vz-eye');
export const openVision = async (s) => { if ((await visionTab(s).getAttribute('aria-pressed')) !== 'true') await visionTab(s).click(); // F14c2: Maske görünümü await s.page.locator('#sol-panel-vision').waitFor({ state: 'visible' }); };
export const layerState = async (s, id) => (await layersOf(s)).find((l) => l.id === id);
export const stored = (s) => s.page.evaluate((k) => { const v = localStorage.getItem(k); return v === null ? null : JSON.parse(v); }, VZ.settingsKey);
/** overlay sayacı `pred(stats)` doğru olana dek yoklar (kare bekler; sabit sleep yok). */
export async function pollOverlay(s, pred, maxFrames = 300) {
  let st = null;
  for (let i = 0; i < maxFrames; i++) {
    st = await overlayStats(s);
    if (pred(st)) return { ok: true, st, tries: i };
    await s.api.frames(2);
  }
  return { ok: false, st, tries: maxFrames };
}
