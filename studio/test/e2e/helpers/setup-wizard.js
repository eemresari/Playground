// F8b2 Kurulum sihirbazı e2e yardımcıları (T33): seçiciler, durum okuma, açma/kapama. Sayılar e2e.config.js `setup` ve src config'ten.
import { config } from '../../../src/config.js';
import { e2e } from '../e2e.config.js';

export const SU = e2e.setup;
export const CAL = config.calibration;
export const openBtn = (s) => s.page.locator('.btn.app-setup');
export const dialog = (s) => s.page.locator('.su-dialog');
export const stepBtn = (s, id) => s.page.locator(`.su-step[data-step="${id}"]`);
export const nav = (s, a) => s.page.locator(`.su-dialog [data-action=${a}]`);
export const body = (s, id) => s.page.locator(`[data-step-body=${id}]`);
export const handle = (s, id) => s.page.locator(`[data-handle=${id}]`);
export const wst = (s) => s.page.evaluate(() => window.studio.test.setup.state());
export const camStatus = (s) => s.page.evaluate(() => window.studio.inputs.camera.status);
export const calStatus = (s) => s.page.evaluate(() => window.studio.calibration.status);
export const settingsOf = (s) => s.page.evaluate((k) => { const v = localStorage.getItem(k); return v === null ? null : JSON.parse(v); }, SU.storageKey);
export const histOf = (s) => s.page.evaluate(() => JSON.stringify(window.studio.store.history));
export const projectBytes = (s) => s.api.state().then((x) => JSON.stringify(x));

export async function openWizard(s, stepId) {
  await openBtn(s).click();
  await dialog(s).waitFor({ state: 'visible' });
  if (stepId) await stepBtn(s, stepId).click();
}
/** Sihirbaz açıkken tutamacı ok tuşlarıyla (n kez) oynatır. */
export async function nudge(s, id, key, n = 1, shift = false) {
  const h = handle(s, id);
  await h.focus();
  for (let i = 0; i < n; i++) await s.page.keyboard.press(shift ? `Shift+${key}` : key);
}
