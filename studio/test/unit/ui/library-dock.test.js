// library-dock saf yardımcıları (F15b2, ADR-0038): panel tarafı, Esc kararı, ⌘K kararı.
import { describe, it, expect } from 'vitest';
import { dockSide, dockKeyAction, dockToggleAction } from '../../../src/ui/library-dock.js';

describe('dockSide', () => {
  it('Sahne sütununun karşı yanı', () => {
    expect(dockSide('right')).toBe('left');
    expect(dockSide('left')).toBe('right');
  });
  it('bilinmeyen değerde sol', () => {
    expect(dockSide(undefined)).toBe('left');
  });
});

describe('dockKeyAction (K6)', () => {
  it('Esc: arama doluysa temizler', () => {
    expect(dockKeyAction({ key: 'Escape', query: 'ses', focusInside: true })).toBe('clearQuery');
  });
  it('Esc: arama boşsa odağı geri verir (panel kapanmaz)', () => {
    expect(dockKeyAction({ key: 'Escape', query: '', focusInside: true })).toBe('returnFocus');
  });
  it('Esc: odak panel dışındaysa işlenmez', () => {
    expect(dockKeyAction({ key: 'Escape', query: 'x', focusInside: false })).toBeNull();
  });
  it('diğer tuşlar işlenmez', () => {
    expect(dockKeyAction({ key: 'Enter', query: '', focusInside: true })).toBeNull();
  });
});

describe('dockToggleAction (K1, K5)', () => {
  it('kapalıysa açar, açıksa kapatır', () => {
    expect(dockToggleAction({ open: false, sceneMode: false })).toBe('open');
    expect(dockToggleAction({ open: true, sceneMode: false })).toBe('close');
  });
  it('⌘K: açıkken odak dışarıdaysa önce aramaya odaklanır, odak paneldeyse kapatır', () => {
    expect(dockToggleAction({ open: true, sceneMode: false, focusInside: false })).toBe('focus');
    expect(dockToggleAction({ open: true, sceneMode: false, focusInside: true })).toBe('close');
    expect(dockToggleAction({ open: false, sceneMode: false, focusInside: false })).toBe('open');
  });
  it('Canlı\'da etkisiz', () => {
    expect(dockToggleAction({ open: false, sceneMode: true })).toBeNull();
    expect(dockToggleAction({ open: true, sceneMode: true })).toBeNull();
  });
});
