// controls/index.js: parametre belirtimi → kontrol. Sayı kaydırıcı (tam Param satırı), enum segment (≤
// ui.inspector.segmentedMax) ya da açılır liste, bool anahtar, renk, metin. Kaydırıcı dışındakiler yalnız aracı döner;
// satırı Inspector kurar.
import { createSlider } from './slider.js';
import { createSegmented } from './segmented.js';
import { createSelect } from './select.js';
import { createToggle } from './toggle.js';
import { createColor } from './color.js';
import { createText } from './text.js';

export { createSlider, createSegmented, createSelect, createToggle, createColor, createText };

/**
 * @param {object} spec ParamSpec
 * @param {{ nodeId: string, key: string, label: string, value: any, settings: object,
 *   onCommit: (value: any, coalesceKey?: string) => void }} o
 * @returns {{ element: HTMLElement, set(v: any): void, dispose(): void, setLive?(v: any): void,
 *   setBound?(token: string|null): void, track?: HTMLElement, bindline?: HTMLElement } | null}
 */
export function createControl(spec, o) {
  switch (spec.type) {
    case 'number':
      return createSlider({ ...o, spec });
    case 'enum':
      return spec.options.length <= o.settings.inspector.segmentedMax
        ? createSegmented({ label: o.label, options: spec.options, value: o.value, onCommit: o.onCommit })
        : createSelect({ label: o.label, options: spec.options, value: o.value, onCommit: o.onCommit });
    case 'bool':
      return createToggle({ label: o.label, value: o.value, onCommit: o.onCommit });
    case 'color':
      return createColor({ ...o, spec });
    case 'text':
      return createText({ ...o, spec, rows: o.settings.inspector.textRows });
    default:
      return null;
  }
}
