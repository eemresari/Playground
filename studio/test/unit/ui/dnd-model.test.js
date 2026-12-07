// dnd-model.test.js: F9b-1 T48 tür sınıflama ve operatör id doğrulama (K87, K88, K91, K92). DOM yok.
import { describe, it, expect } from 'vitest';
import { config } from '../../../src/config.js';
import { classifyDragTypes, resolveOperator } from '../../../src/ui/dnd-model.js';

const MIME = config.ui.dnd.operatorMime;

describe('classifyDragTypes', () => {
  it('Files -> files', () => expect(classifyDragTypes(['Files'], MIME)).toBe('files'));
});

describe('operatör id doğrulama', () => {
  const registry = { entry: (id) => (id === 'shape' ? { id } : undefined) };
  it('resolveOperator yalnız kayıtlı id döndürür', () => {
    expect(resolveOperator(registry, 'shape')).toBe('shape');
    expect(resolveOperator(registry, 'yok')).toBeNull();
    expect(resolveOperator(registry, '')).toBeNull();
    expect(resolveOperator(null, 'shape')).toBeNull();
  });
});
