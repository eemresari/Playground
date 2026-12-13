// giris-model (F12d): tür seçimi varsayılanlara döner, karma etiketi, türetilmiş durum satırı, başlatma yükü, klavye eylemleri.
import { describe, expect, it, vi } from 'vitest';
import { absoluteWhen, createGirisModel, derivedLabel, emptyRecentText, orderRecent, relativeWhen, turLabel } from '../../../src/ui/giris/giris-model.js';

const types = [
  { id: 'beden', title: 'Beden projeksiyonu', desc: '', key: '1', signal: 'pose', defaults: ['seg', 'silFx'] },
  { id: 'ses', title: 'Ses reaktif', desc: '', key: '3', signal: 'audio', defaults: ['ses', 'spektrum'] },
  { id: 'bos', title: 'Boş / karma', desc: '', key: '4', signal: null, defaults: [] },
];
const items = [
  { id: 'el', label: 'El izleme', signal: 'hand' },
  { id: 'seg', label: 'Segmentasyon', signal: 'pose' },
  { id: 'silFx', label: 'Silüet parıltısı', signal: 'pose' },
  { id: 'ses', label: 'Ses girişi', signal: 'audio' },
  { id: 'spektrum', label: 'Spektrum', signal: 'audio' },
];
const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
function make() {
  const derive = vi.fn((ids) => ({ camera: ids.includes('seg') || ids.includes('el'), segmentation: ids.includes('seg'), hand: ids.includes('el'), audio: ids.includes('ses') }));
  const isMixed = vi.fn((tur, ids) => !same(ids, types.find((t) => t.id === tur).defaults));
  return createGirisModel({ types, items, derive, isMixed });
}

describe('createGirisModel', () => {
  it('tür seçimi kutuları türün varsayılanına döndürür; karma etiketi kutu değişince açılır', () => {
    const m = make();
    expect(m.tur.id).toBe('beden');
    expect(m.itemIds()).toEqual(['seg', 'silFx']);
    expect(m.mixed()).toBe(false);
    m.toggle('el');
    expect(m.mixed()).toBe(true);
    m.select('ses');
    expect(m.itemIds()).toEqual(['ses', 'spektrum']);
    expect(m.mixed()).toBe(false);
    m.toggle('spektrum');
    m.select('ses');
    expect(m.isOn('spektrum')).toBe(true);
  });

  it('bilinmeyen tür/öğe yok sayılır; ses öğesi işaretliyse çubuklar', () => {
    const m = make();
    expect(m.select('yok')).toBe(false);
    m.toggle('yok');
    expect(m.itemIds()).toEqual(['seg', 'silFx']);
    expect(m.hasAudio()).toBe(false);
    m.toggle('ses');
    expect(m.hasAudio()).toBe(true);
  });

  it('başlatma yükü: seçili tür + işaretliler; Esc yolu başka türün varsayılanıyla, seçimi değiştirmez', () => {
    const m = make();
    m.toggle('el');
    expect(m.payload()).toEqual({ tur: 'beden', items: ['el', 'seg', 'silFx'] });
    expect(m.payload('bos')).toEqual({ tur: 'bos', items: [] });
    expect(m.tur.id).toBe('beden');
    expect(m.startLabel()).toBe('Beden projeksiyonu başlat');
  });

  it('durum satırı derive sonucundan; hiçbiri yoksa "Kamera kapalı"', () => {
    const m = make();
    expect(m.derivedLabel()).toBe('Kamera açılır · Segmentasyon açılır');
    m.select('bos');
    expect(m.derivedLabel()).toBe('Kamera kapalı');
    expect(derivedLabel({ audio: true })).toBe('Ses girişi açılır');
  });

  it('klavye: 1-4 tür, Enter başlat, mod+Enter hiçbir şey yapmaz, mod+O aç, Esc kapatır', () => {
    const m = make();
    expect(m.keyAction({ key: '3' })).toEqual({ type: 'tur', id: 'ses' });
    expect(m.keyAction({ key: '2' })).toBeNull();
    expect(m.keyAction({ key: 'Enter' })).toEqual({ type: 'baslat' });
    expect(m.keyAction({ key: 'Enter' }, { nativeEnter: true })).toBeNull();
    expect(m.keyAction({ key: 'Enter', metaKey: true })).toBeNull();
    expect(m.keyAction({ key: 'Enter', ctrlKey: true })).toBeNull();
    expect(m.keyAction({ key: 'o', metaKey: true })).toEqual({ type: 'ac' });
    expect(m.keyAction({ key: '1', metaKey: true })).toBeNull();
    expect(m.keyAction({ key: 'Escape' })).toEqual({ type: 'kapat' });
  });
});

describe('relativeWhen', () => {
  const now = Date.UTC(2026, 11, 8, 12);
  it('bugün, dün, gün, hafta, ay', () => {
    const ago = (d) => now - d * 86_400_000;
    expect([0, 1, 3, 8, 45].map((d) => relativeWhen(ago(d), now))).toEqual(['bugün', 'dün', '3 gün', '1 hafta', '1 ay']);
    expect(relativeWhen('x', now)).toBe('');
  });
});

describe('Projeler bölümü yardımcıları', () => {
  it('turLabel: bilinen türün adı, bilinmeyen/boş için "Proje"', () => {
    const types = [{ id: 'beden', title: 'Beden projeksiyonu' }];
    expect(turLabel(types, 'beden')).toBe('Beden projeksiyonu');
    expect(turLabel(types, 'yok')).toBe('Proje');
    expect(turLabel(types, undefined)).toBe('Proje');
    expect(turLabel(undefined, 'beden')).toBe('Proje');
  });
  it('emptyRecentText: tarayıcı ve masaüstü metinleri farklı', () => {
    expect(emptyRecentText('browser')).toContain('Tarayıcı sürümünde');
    expect(emptyRecentText('electron')).toContain('Henüz proje yok');
    expect(emptyRecentText(undefined)).toContain('Henüz proje yok');
  });
  it('orderRecent: current ilk, kalanı at azalan; adsız ve yolsuz-current-olmayan elenir', () => {
    const list = [
      { path: '/a', name: 'A', at: 10 },
      { path: '/b', name: 'B', at: 30 },
      { path: '/c', name: 'C', at: 20, current: true },
      { path: '/d', at: 99 },
      null,
      { name: 'Yolsuz', at: 50 },
    ];
    expect(orderRecent(list).map((r) => r.name)).toEqual(['C', 'B', 'A']);
    expect(orderRecent([{ name: 'Sanal', current: true, at: 1 }, { path: '/x', name: 'X', at: 5 }]).map((r) => r.name)).toEqual(['Sanal', 'X']);
    expect(orderRecent(undefined)).toEqual([]);
  });
  it('absoluteWhen: geçerli tarih dolu, geçersiz boş', () => {
    expect(absoluteWhen(Date.UTC(2026, 11, 8, 12))).toMatch(/2026/);
    expect(absoluteWhen('x')).toBe('');
  });
});
