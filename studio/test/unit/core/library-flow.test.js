import { describe, it, expect } from 'vitest';
import { needsLazyCreate, shouldAdopt, newProjectName, needsRename } from '../../../src/core/project/library-flow.js';
import { PROJECT_TYPES } from '../../../src/core/project/templates.js';
import { config } from '../../../src/config.js';

describe('library-flow (ADR-0039)', () => {
  it('needsLazyCreate: yalnız lazy + bağsız + kirli', () => {
    expect(needsLazyCreate({ lazy: true, linked: false, dirty: true })).toBe(true);
    expect(needsLazyCreate({ lazy: false, linked: false, dirty: true })).toBe(false); // lost sonrası/dosyalı proje
    expect(needsLazyCreate({ lazy: true, linked: true, dirty: true })).toBe(false);
    expect(needsLazyCreate({ lazy: true, linked: false, dirty: false })).toBe(false);
  });

  it('shouldAdopt: yuva geri yüklendi + bağsız + içerik var', () => {
    expect(shouldAdopt({ restored: true, linked: false, orderLength: 2 })).toBe(true);
    expect(shouldAdopt({ restored: true, linked: false, orderLength: 0 })).toBe(false); // boş yuva: tembel
    expect(shouldAdopt({ restored: true, linked: true, orderLength: 2 })).toBe(false);
    expect(shouldAdopt({ restored: false, linked: false, orderLength: 2 })).toBe(false);
    expect(shouldAdopt({ restored: true, linked: false, lost: true, orderLength: 2 })).toBe(false); // bağ vardı, dosya silinmiş: yeniden yaratma yok
  });

  it('newProjectName: tür başlığı; bos türü config.blankName', () => {
    const blank = config.project.templates.blankName;
    expect(newProjectName('beden', PROJECT_TYPES, blank)).toBe('Beden projeksiyonu');
    expect(newProjectName('ses', PROJECT_TYPES, blank)).toBe('Ses reaktif');
    expect(newProjectName('bos', PROJECT_TYPES, blank)).toBe('Boş proje');
    expect(newProjectName('bilinmeyen', PROJECT_TYPES, blank)).toBe('Boş proje');
  });

  it('needsRename: boş/aynı ad atlanır', () => {
    expect(needsRename({ name: 'Yeni ad', synced: 'Eski' })).toBe(true);
    expect(needsRename({ name: 'Eski', synced: 'Eski' })).toBe(false);
    expect(needsRename({ name: '  ', synced: 'Eski' })).toBe(false);
    expect(needsRename({ name: undefined, synced: 'Eski' })).toBe(false);
  });
});
