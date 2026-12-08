// palette.test.js: F12c T5 komut paleti saf modeli (ui/palette.js; DOM yok).
import { describe, it, expect } from 'vitest';
import { paletteItems, filterItems } from '../../../src/ui/palette.js';

const manifests = [
  { id: 'shape', name: 'Şekil', kind: 'object', category: 'Geometri', description: 'Düz geometri', tags: ['küre'] },
  { id: 'gommage', name: 'Gommage', kind: 'object', category: 'Beden', description: 'Bedeni toza çevirir' },
  { id: 'silhouetteGlow', name: 'Silüet Işığı', kind: 'fx', category: 'Işık', description: 'Siluete bloom benzeri parıltı' },
  { id: 'bloomFx', name: 'Bloom', kind: 'fx', category: 'Işık', description: 'Parlak bölgelerden yayılan ışık' },
  { id: 'lfo', name: 'LFO', kind: 'signal', category: 'Sinyal', description: 'Salınım' },
];
const sections = [{ id: 'scene', label: 'Sahne' }, { id: 'library', label: 'Kütüphane' }, { id: 'vision', label: 'Vision' }, { id: 'setup', label: 'Kurulum' }];

describe('F12c T5 palette modeli', () => {
  it('komut kümesi, boş sorgu sırası, katlanmış arama ve sıralama (etiket başı > kelime başı > içinde > ipucu)', () => {
    const items = paletteItems({ manifests, sections, extra: [{ id: 'command:x', label: 'Özel', kind: 'command', target: 'x' }] });
    expect(items.filter((i) => i.kind === 'command').map((i) => i.target)).toEqual(['settings', 'setup', 'shortcuts', 'sceneMode', 'x']);
    expect(items.filter((i) => i.kind === 'panel').map((i) => i.target)).toEqual(['scene', 'library', 'vision', 'setup']);
    expect(items.filter((i) => i.kind === 'add').map((i) => i.id)).toEqual(manifests.map((m) => `add:${m.id}`));
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
    // boş sorgu = tüm liste, komutlar → paneller → ekle
    const all = filterItems(items, '  ');
    expect(all).toHaveLength(items.length);
    expect(all.map((i) => i.kind)).toEqual([...all.map((i) => i.kind)].sort((a, b) => ['command', 'panel', 'add'].indexOf(a) - ['command', 'panel', 'add'].indexOf(b)));
    // "bloom": Bloom fx ilk (etiket başı, "Ekle: " öneki sayılmaz); Silüet'in açıklamasındaki bloom ipucu sonra gelir
    expect(filterItems(items, 'bloom').map((i) => i.id)).toEqual(['add:bloomFx', 'add:silhouetteGlow']);
    // Türkçe katlama: "sekil", "ISIK", "gommage" (kelime içinde) bulur
    expect(filterItems(items, 'sekil')[0].id).toBe('add:shape');
    expect(filterItems(items, 'ISIK').map((i) => i.id)).toContain('add:silhouetteGlow');
    expect(filterItems(items, 'kutuphane')[0].id).toBe('panel:library');
    // çok terimli: hepsi eşleşmeli; eşleşmeyen sorgu boş
    expect(filterItems(items, 'ekle lfo').map((i) => i.id)).toEqual(['add:lfo']);
    expect(filterItems(items, 'zzzz')).toEqual([]);
    // kelime başı etiket içinden önce gelir: "ışığı" kelime başı, "ayar" etiket başı
    expect(filterItems(items, 'ayar')[0].id).toBe('command:settings');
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
