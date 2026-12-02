// library-dnd.test.js: F9b-1 T49 Kütüphane öğesi sürüklenebilirliği (K87). Ortam node: sahte öğe (EventTarget).
import { describe, it, expect, vi } from 'vitest';
import { config } from '../../../src/config.js';
import { makeOperatorDraggable } from '../../../src/ui/panels/library.js';

const MIME = config.ui.dnd.operatorMime;

function fakeRow() {
  const row = new EventTarget();
  row.attrs = {};
  row.setAttribute = (k, v) => { row.attrs[k] = String(v); };
  return row;
}
function dragstart(row, dataTransfer) {
  const e = new Event('dragstart');
  e.dataTransfer = dataTransfer;
  row.dispatchEvent(e);
}

describe('makeOperatorDraggable', () => {
  it('draggable="true" ve dragstart MIME = operatör id, effectAllowed copy', () => {
    const row = fakeRow();
    makeOperatorDraggable(row, 'shape', MIME);
    expect(row.attrs.draggable).toBe('true');
    const dt = { setData: vi.fn(), effectAllowed: '' };
    dragstart(row, dt);
    expect(dt.setData).toHaveBeenCalledWith(MIME, 'shape');
    expect(dt.effectAllowed).toBe('copy');
  });
  it('dataTransfer yoksa hata vermez', () => {
    const row = fakeRow();
    makeOperatorDraggable(row, 'shape', MIME);
    expect(() => dragstart(row, undefined)).not.toThrow();
  });
  it('MIME verilmezse hiçbir şey kurulmaz', () => {
    const row = fakeRow();
    makeOperatorDraggable(row, 'shape', undefined);
    expect(row.attrs.draggable).toBeUndefined();
    const dt = { setData: vi.fn() };
    dragstart(row, dt);
    expect(dt.setData).not.toHaveBeenCalled();
  });
  it('tıklama/çift tık dinleyicilerine dokunmaz (dragstart dışı olay etkilenmez)', () => {
    const row = fakeRow();
    const onClick = vi.fn();
    row.addEventListener('click', onClick);
    makeOperatorDraggable(row, 'shape', MIME);
    row.dispatchEvent(new Event('click'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
