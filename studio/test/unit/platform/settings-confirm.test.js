// settings-confirm.test.js: platform.settings, platform.confirmUnsaved, platform.setDirty (F6 T5; K10 ayar kalıcılığı,
// K14 onay). Sahte depolama/confirm/studioHost; gerçek diyalog ve localStorage e2e'de.
import { describe, it, expect, vi } from 'vitest';
import { createBrowserPlatform } from '../../../src/platform/browser.js';

function fakeStorage() {
  const m = new Map();
  return {
    m,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
  };
}
const quiet = () => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn() });

describe('platform.confirmUnsaved', () => {
  const base = { storage: fakeStorage(), document: null, target: null, console: quiet() };

  it('tarayıcı: Tamam → discard, İptal → cancel; mesaj proje adını içerir, boş ad → varsayılan', async () => {
    const yes = vi.fn(() => true);
    const p = createBrowserPlatform({ ...base, confirm: yes });
    expect(await p.confirmUnsaved({ name: 'Gösteri' })).toBe('discard');
    expect(yes.mock.calls[0][0]).toContain('Gösteri');
    expect(await createBrowserPlatform({ ...base, confirm: () => false }).confirmUnsaved({ name: 'x' })).toBe('cancel');
    await p.confirmUnsaved({ name: '  ' });
    expect(yes.mock.calls[1][0]).toContain('Adsız');
  });



});
