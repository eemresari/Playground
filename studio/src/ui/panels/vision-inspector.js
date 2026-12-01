// panels/vision-inspector.js: Inspector'ın "katman" görünümü (F8b1 T22; tasarım VisionKatman sağ panel). Vision panelinde bir katman
// seçilince inspector.js düğüm yerine bunu gösterir. YALNIZ canlı uygulanabilenler yazılır: opaklık (tüm katmanlar), Maske'de
// yumuşatma (`mask.emaAlpha`) ve ters çevir (`mask.invert`); hepsi `visionModel` üzerinden (graph'a ve geri al geçmişine YAZMAZ).
// Eşik, kayıpta tutma, kırpma, model, işlemci vb. salt-okunur ("yeniden başlatma gerektirir"; yazılabilir hâli F8c).
// Yüz koruma: salt-okunur bilgi, hiçbir denetim yok (ADR-0006/0022). Stil: mevcut st-* sınıfları (yeni CSS yok).
import { el } from '../dom.js';
import { createSlider, createToggle } from '../controls/index.js';
import { uiSettings } from '../params.js';
import { opacityText, readonlyRows, writableControls } from '../vision-panel-model.js';

/**
 * @param {object} o
 * @param {object} o.visionModel
 * @param {object} o.config
 * @returns {{ element: HTMLElement, id: string, sync(): void, dispose(): void }}
 */
export function createVisionInspector({ visionModel: model, config, id }) {
  const layer = model.layer(id);
  if (!layer) throw new Error(`bilinmeyen katman: ${id}`);
  const settings = uiSettings(config);
  const cfgMask = config.ui.vision.mask;
  const controls = new Map();
  const wanted = writableControls(id, layer.locked);

  const swatch = el('i', { className: 'vz-swatch', 'aria-hidden': 'true' });
  swatch.style.setProperty('--c', `var(--${layer.token})`);
  const order = model.layers().findIndex((l) => l.id === id) + 1;
  const header = el('div', { className: 'st-panel-h' },
    swatch,
    el('strong', { className: 'st-inspector-name', textContent: layer.label }),
    el('small', { textContent: layer.locked ? 'kilitli' : `katman ${order}/${model.layers().filter((l) => !l.locked).length}` }));

  const body = el('div', { className: 'st-inspector-body' });
  const group = el('div', { className: 'st-group' });

  const paramRow = (key, label, control) =>
    el('div', { className: 'st-param st-param-inline', dataset: { param: key, kind: control.kind } }, el('span', { className: 'lab', textContent: label }), el('div', { className: 'st-param-control' }, control.element));

  if (wanted.includes('opacity')) {
    const c = createSlider({
      nodeId: `$layer:${id}`, key: 'opacity', spec: { type: 'number', min: 0, max: 1 }, label: 'Opaklık',
      value: layer.opacity, settings, onCommit: (v) => model.setOpacity(id, v),
    });
    controls.set('opacity', { c, get: () => model.layer(id).opacity });
    group.append(c.element);
  }
  if (wanted.includes('emaAlpha')) {
    const c = createSlider({
      nodeId: '$layer:maske', key: 'emaAlpha', spec: { type: 'number', min: cfgMask.emaMin, max: cfgMask.emaMax, step: cfgMask.emaStep }, label: 'Yumuşatma',
      value: model.maskParam('emaAlpha'), settings, onCommit: (v) => model.setMaskParam('emaAlpha', v),
    });
    controls.set('emaAlpha', { c, get: () => model.maskParam('emaAlpha') });
    group.append(c.element);
  }
  if (wanted.includes('invert')) {
    const c = createToggle({ label: 'Ters çevir', value: model.maskParam('invert'), onCommit: (v) => model.setMaskParam('invert', v) });
    controls.set('invert', { c, get: () => model.maskParam('invert') });
    group.append(paramRow('invert', 'Ters çevir', { element: c.element, kind: 'bool' }));
  }
  if (group.childElementCount) body.append(el('div', { className: 'st-group-h', textContent: 'Katman' }), group);

  const ro = readonlyRows(id, config);
  if (ro.length) {
    const g = el('div', { className: 'st-group', dataset: { readonly: 'true' } }, el('div', { className: 'st-group-h', textContent: 'Algılama' }));
    for (const r of ro) {
      g.append(el('div', { className: 'st-param st-param-inline', dataset: { param: r.label, readonly: 'true' }, title: 'Yeniden başlatma gerektirir' },
        el('span', { className: 'lab', textContent: r.label }), el('span', { className: 'val', textContent: r.value })));
    }
    body.append(g, el('p', { className: 'st-hint', textContent: 'Bu değerler yeniden başlatma gerektirir; şimdilik yalnız gösterilir.' }));
  }
  if (layer.locked) {
    body.append(el('p', { className: 'st-hint', dataset: { locked: 'true' }, textContent: 'Yüz koruma kapatılamaz: göz güvenliği için platform her zaman uygular. Bu katman görünüm ve kapsamdan bağımsızdır.' }));
  }
  const state = el('p', { className: 'st-hint', dataset: { layerState: '' } });
  if (!layer.locked) body.append(state);

  const element = el('div', { className: 'st-layer-view', dataset: { layer: id } }, header, body);

  function sync() {
    for (const { c, get } of controls.values()) c.set(get());
    if (!layer.locked) {
      const l = model.layer(id);
      state.textContent = `${l.visible ? 'Görünür' : 'Gizli'} · opaklık ${opacityText(l.opacity)}`;
    }
  }
  sync();

  return {
    element,
    id,
    sync,
    dispose() {
      for (const { c } of controls.values()) c.dispose();
      element.remove();
    },
  };
}
