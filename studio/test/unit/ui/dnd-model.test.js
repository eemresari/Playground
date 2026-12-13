// dnd-model.test.js: F9b-1 T48 tür sınıflama ve operatör id doğrulama (K87, K88, K91, K92). DOM yok.
import { describe, it, expect } from 'vitest';
import { config } from '../../../src/config.js';
import { classifyDragTypes, resolveOperator, isProjectName, splitDropFiles, strayDropVerdict, libraryDockAccepts } from '../../../src/ui/dnd-model.js';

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

describe('proje dosyası ayırma (C5a)', () => {
  const ext = config.project.extension;
  it('isProjectName: büyük/küçük harf duyarsız, yalnız uzantı ya da başka uzantı değil', () => {
    expect(isProjectName('Sahne.studyo', ext)).toBe(true);
    expect(isProjectName('SAHNE.STUDYO', ext)).toBe(true);
    expect(isProjectName('.studyo', ext)).toBe(false);
    expect(isProjectName('a.studyo.png', ext)).toBe(false);
    expect(isProjectName(undefined, ext)).toBe(false);
  });
  it('splitDropFiles: birden çok proje → ilki, kalanlar rest; proje yoksa project null', () => {
    const [a, b, c] = [{ name: 'a.png' }, { name: 'x.studyo' }, { name: 'y.studyo' }];
    expect(splitDropFiles([a, b, c], ext)).toEqual({ project: b, rest: [a, c] });
    expect(splitDropFiles([a], ext)).toEqual({ project: null, rest: [a] });
    expect(splitDropFiles(null, ext)).toEqual({ project: null, rest: [] });
  });
});

describe('strayDropVerdict / libraryDockAccepts (F15b)', () => {
  it('strayDropVerdict: proje → project, diğer dosya → reject, boş → none', () => {
    expect(strayDropVerdict([{ name: 'a.studyo' }])).toBe('project');
    expect(strayDropVerdict([{ name: 'a.png' }, { name: 'b.studyo' }])).toBe('project');
    expect(strayDropVerdict([{ name: 'a.png' }])).toBe('reject');
    expect(strayDropVerdict([])).toBe('none');
    expect(strayDropVerdict(null)).toBe('none');
  });
  it('libraryDockAccepts: dosya ve operatör; dragging iken hiçbiri; none değil', () => {
    expect(libraryDockAccepts('files', false)).toBe(true);
    expect(libraryDockAccepts('operator', false)).toBe(true);
    expect(libraryDockAccepts('operator', true)).toBe(false);
    expect(libraryDockAccepts('none', false)).toBe(false);
  });
});
