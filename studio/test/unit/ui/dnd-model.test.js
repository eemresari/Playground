// dnd-model.test.js: F9b-1 T48 tür sınıflama ve operatör id doğrulama (K87, K88, K91, K92). DOM yok.
import { describe, it, expect } from 'vitest';
import { config } from '../../../src/config.js';
import { classifyDragTypes, readOperatorId, resolveOperator } from '../../../src/ui/dnd-model.js';

const MIME = config.ui.dnd.operatorMime;

describe('classifyDragTypes', () => {
  it('Files -> files', () => expect(classifyDragTypes(['Files'], MIME)).toBe('files'));
  it('operatör MIME -> operator', () => expect(classifyDragTypes([MIME], MIME)).toBe('operator'));
  it('Files + operatör: files önceliklidir', () => expect(classifyDragTypes([MIME, 'Files'], MIME)).toBe('files'));
  it('Outliner text/plain ve Dockview türü kabul edilmez', () => {
    expect(classifyDragTypes(['text/plain'], MIME)).toBe('none');
    expect(classifyDragTypes(['application/x-dockview-tab'], MIME)).toBe('none');
  });
  it('boş/eksik types -> none; DOMStringList benzeri de okunur', () => {
    expect(classifyDragTypes([], MIME)).toBe('none');
    expect(classifyDragTypes(null, MIME)).toBe('none');
    expect(classifyDragTypes(undefined, MIME)).toBe('none');
    expect(classifyDragTypes({ 0: 'Files', length: 1 }, MIME)).toBe('files');
  });
});

describe('operatör id doğrulama', () => {
  const registry = { entry: (id) => (id === 'shape' ? { id } : undefined) };
  it('readOperatorId kırpar, boş/yanlış tür/çok uzun için null', () => {
    expect(readOperatorId('  shape ')).toBe('shape');
    expect(readOperatorId('')).toBeNull();
    expect(readOperatorId('   ')).toBeNull();
    expect(readOperatorId(null)).toBeNull();
    expect(readOperatorId('x'.repeat(200))).toBeNull();
  });
  it('resolveOperator yalnız kayıtlı id döndürür', () => {
    expect(resolveOperator(registry, 'shape')).toBe('shape');
    expect(resolveOperator(registry, 'yok')).toBeNull();
    expect(resolveOperator(registry, '')).toBeNull();
    expect(resolveOperator(null, 'shape')).toBeNull();
  });
});
