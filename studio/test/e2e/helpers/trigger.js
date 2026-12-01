// F8b2 Tetikle/Sıfırla e2e yardımcıları (T33).
import { e2e } from '../e2e.config.js';

export const TR = e2e.setup;
export const phaseOf = (s, id) => s.page.evaluate((i) => window.studio.test.phase(i), id);
export const cmd = (s, name, id) => s.page.evaluate(([n, i]) => window.studio.commands[n](i), [name, id]);
export const actionBtn = (s, a) => s.page.locator(`.st-inspector-actions [data-action=${a}]`);
export const statusText = (s) => s.page.locator('.app-message').textContent();
export const selectedId = (s) => s.page.evaluate(() => window.studio.test.ui.selection());
