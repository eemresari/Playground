// palette.test.js: F12c T5 komut paleti saf modeli (ui/palette.js; DOM yok).
import { describe, it, expect } from 'vitest';
import { layerBox } from '../../../src/ui/ekle-layer.js';
import { config } from '../../../src/config.js';
import { paletteItems, filterItems, filterCommands, addShortcutLabel } from '../../../src/ui/palette.js';

describe('F12c T5 / F14c2 C3a palette modeli', () => {
  it('yalnız komutlar (add/panel yok), boş sorgu sırası, katlanmış arama ve sıralama; filterCommands boş sorguda gizli; kısayol etiketi', () => {
    const items = paletteItems({ extra: [{ id: 'command:x', label: 'Özel', kind: 'command', target: 'x' }] });
    expect(items.map((i) => i.target)).toEqual(['settings', 'setup', 'shortcuts', 'sceneMode', 'x']);
    expect(items.every((i) => i.kind === 'command' && i.id.startsWith('command:'))).toBe(true);
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    expect(filterItems(items, '  ')).toHaveLength(items.length); // boş sorgu = tüm liste, girdi sırası
    expect(filterItems(items, 'kurulum').map((i) => i.target)).toEqual(['setup']);
    expect(filterItems(items, 'AYAR')[0].target).toBe('settings'); // büyük-küçük katlama
    expect(filterItems(items, 'kisayol').map((i) => i.target)).toEqual(['shortcuts']); // aksan katlama
    expect(filterItems(items, 'zzzz')).toEqual([]);
    expect(filterCommands(items, '   ')).toEqual([]); // Ekle katmanında boş sorgu → komut bölümü gizli
    expect(filterCommands(items, 'ayar').map((i) => i.target)).toContain('settings');
    expect(addShortcutLabel(true)).toBe('⌘K');
    expect(addShortcutLabel(false)).toBe('Ctrl+K');
  });
});

describe('F14c2 C3a Ekle katmanı konumu (layerBox)', () => {
  it('önizlemenin sol-üstüne yaslı, genişlik widthFrac/maxWidthPx ile sınırlı; önizleme yoksa görünüm penceresinde ortalı', () => {
    const L = config.ui.ekleLayer;
    const VP = { width: 1440, height: 900 };
    const b = layerBox({ left: 100, top: 50, width: 800, height: 600 }, L, VP);
    expect([b.left, b.top, b.maxHeight]).toEqual([100 + L.insetPx, 50 + L.insetPx, 600 - 2 * L.insetPx]);
    expect(b.width).toBe(Math.min(L.maxWidthPx, Math.round(800 * L.widthFrac)));
    expect(layerBox({ left: 0, top: 0, width: 5000, height: 900 }, L, VP).width).toBe(L.maxWidthPx);
    const f = layerBox(null, L, VP);
    expect([f.width, f.left, f.top]).toEqual([L.fallbackWidthPx, Math.round((VP.width - L.fallbackWidthPx) / 2), L.insetPx]);
  });
});

describe('F12c düzeltme: Kütüphane ↑/↓ geometrik gezinme + dış tıklama', () => {
  it('verticalNeighbor: gruplar arası komşu satırda yatay merkezi en yakın kart; uçta null', async () => {
    const { verticalNeighbor } = await import('../../../src/ui/panels/library.js');
    // grup 1: 3 kart (top 0), grup 2: 2 kart (top 100); cx 50/150/250 ve 50/150
    const items = [
      { id: 'a', top: 0, cx: 50 }, { id: 'b', top: 0, cx: 150 }, { id: 'c', top: 0, cx: 250 },
      { id: 'd', top: 100, cx: 50 }, { id: 'e', top: 100, cx: 150 },
    ];
    expect(verticalNeighbor(items, 'a', 1)).toBe('d');
    expect(verticalNeighbor(items, 'c', 1)).toBe('e'); // düz indeks (+3) yanlış kartı verirdi
    expect(verticalNeighbor(items, 'e', -1)).toBe('b');
    expect(verticalNeighbor(items, 'b', -1)).toBeNull();
    expect(verticalNeighbor(items, 'e', 1)).toBeNull();
  });

  it('isOutsideRect: kutu içi/dışı', async () => {
    const { isOutsideRect } = await import('../../../src/ui/dialog-dismiss.js');
    const r = { left: 100, right: 300, top: 0, bottom: 200 };
    expect(isOutsideRect(r, 150, 100)).toBe(false);
    expect(isOutsideRect(r, 50, 100)).toBe(true);
    expect(isOutsideRect(r, 150, 250)).toBe(true);
  });
});
