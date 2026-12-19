// panels/viewport.js: Önizleme paneli (F6 T2; dockview kimliği `onizleme`, `renderer: 'always'`).
// Önizleme canvas'ını barındırır: canvas main.js'te kurulur ve renderer'a verilir, burada yalnız panele eklenir
// (panel taşınınca/kayan gruba alınınca aynı canvas DOM'da yaşar; T0 spike B). Arka tampon boyutunu renderer her
// karede canvas'ın CSS kutusundan alır (core/render/index.js syncPreviewSize): burada boyut yazılmaz.
// Başlık "Önizleme · Çıktı" + meta `W×H · fps · ms` (DM Mono). "Yüz koruma açık" rozeti bilgi amaçlıdır: tıklanamaz,
// hiçbir durumu değiştirmez; yüz koruma platformdadır ve kapatılamaz (ADR-0006).
//
// F8b1 (T20): görünüm düğmeleri (Simülasyon/Maske/Hizalama/Çıktı; `role=group`, `aria-pressed`), Ayna düğmesi, HUD
// (görünüm açıklaması + "Kalibrasyonsuz oturtma" rozeti), 2B overlay canvas'ı (`deps.overlay.element`) ve kısayollar
// (`1`-`4`, `M`, Shift+`1`-`6`; shortcuts.js eşlemesi, odak düzenlenebilirken/diyalog açıkken etkisiz). Durum tek kaynaktan:
// `deps.visionModel` (ui/vision-model.js); GPU çizimi core/render/preview.js (main.js `render.preview.setSources`).
// Görünümler yalnız önizleme canvas'ını etkiler; projektör ve yüz koruma aynı (ADR-0006).
//
// F12b T4 (K6): eski `.vp-head` kalktı; panel adı sol üstte `.vp-tag`.
// F14b B4a (ADR-0035): görünüm/ayna/kaynak/meta çubuğu (`.vp-toolbar`, role=toolbar, "Önizleme araçları") artık yüzen değil: panelin ÜSTÜNDE sabit
// `config.ui.viewport.toolbarHeightPx` (40) yüksekliğinde, `.vp-stage` onun altındaki alanı doldurur (canvas'a binmez). Sağda "Düzen ▾" menüsü
// (ui/layout-menu.js): yalnız olay yayar → `onLayoutAction({type:'preset',id} | {type:'side',side} | {type:'toggleColumn'})`; seçili durum
// dışarıdan `setLayoutState({preset, side, columnHidden})` ile verilir. Bağlama (app.js/dock) B4b'dedir.
//
// F9b-1: başlıkta Kamera/Sahne kaynak düğmeleri (`.vp-sources`; `aria-pressed` = katman görünürlüğü, Çıktı görünümünde
// `aria-disabled`, tıklama etkisiz) ve `.vp-stage` bırakma hedefi (dosya + Kütüphane operatörü; `deps.dropRouter`, yoksa
// hedef takılmaz). Dockview dış dosya sürüklemesinde (panel verisi yok) kendi örtüsünü göstermez ve olayı yutmaz (v8.11 okundu).
//
// F9b-3a (ADR-0029): Düzenle görünümünde (`data-view="edit"`) canvas `--vp-edit-pad` kadar içeri alınır (CSS), canvas'ın üstüne SVG
// katmanı (`ui/edit/edit-layer.js`) ve seçme/taşıma denetleyicisi (`edit-controller.js`) kurulur; başka görünümde ikisi de
// sökülür (DOM'da `.vp-edit` kalmaz, dinleyici kalmaz). Katman GPU canvas'ına/çıktıya girmez. Çıktı oranı: `render.context.space.outAspect()`
// (yoksa projektör/sanal boyut oranı). Seçim kutusu store/seçim değişiminde rAF ile birleşik güncellenir (+ UI saatinde yoklama).
//
// F20b2 Y19b (ADR-0046, tasarım İçerik A): "Yüzey içeriği" Düzenle görünümünün alt kipidir. Araç çubuğunda Düzenle'nin yanında yüzey menüsü
// (ui/content-menu.js; yüzey yoksa ya da başka görünümdeyken gizli): yüzey seçilince `render.setPreviewSurface(id)` (önizleme o yüzeyin bükülmemiş
// içerik dokusunu yüzey en-boyunda çizer; projektör çıktısı değişmez) ve denetleyici `setContentSurface(id)` (yalnız o yüzeyin nesneleri, yüzey en-boyu).
// Durum burada (oturum; seçimden ayrı: nesne seçmek kipi bozmaz). Yüzey silinir/kapanır, görünüm değişir ya da (nesne seçili değilken) Esc → "Çıktı".
// Bırakılan yeni nesne o yüzeye atanır (dnd.js `surface`). Rozet `content-badge`, köşe mini kutusu `content-mini` (yüzeyin çıktıdaki dörtgeni).
//
// Config: `config.ui.viewport.statsMs`, `config.ui.preview` (meta güncelleme aralığı, ms), `config.output.virtualWidth/virtualHeight`.
import { el, setText } from '../dom.js';
import { bindShortcuts, LAYER_SHORTCUTS, VIEW_SHORTCUTS, hasOpenDialog, hasOpenMenu, inDeleteScope, isEditable } from '../shortcuts.js';
import { attachDropTarget } from '../dnd.js';
import { isFxDragTypes } from '../dnd-model.js';
import { createEditLayer } from '../edit/edit-layer.js';
import { screenToWorld } from '../edit/edit-geometry.js';
import { createEditController, selectionCorners, selectionRotate } from '../edit/edit-controller.js';
import { createSurfaceLayer } from '../surface-layer.js';
import { createContentMenu } from '../content-menu.js';
import { aspectLabel, contentBadgeText, contentColorVar, contentMenuItems, hiddenOutsideCount, miniPoints, reconcileContentSurface } from '../content-model.js';
import { reconcileTestPattern } from '../surface-model.js';
import { createContextMenu } from '../context-menu.js';
import { createLayoutMenu } from '../layout-menu.js';
import { addShortcutLabel } from '../palette.js';
import { detectMac } from '../shortcuts.js';

/** Görünüm kimliği → { etiket, HUD açıklaması }. */
export const VIEW_TEXT = Object.freeze({
  simulation: { label: 'Simülasyon', hud: 'Simülasyon: kamera × projektör ışığı' },
  mask: { label: 'Maske', hud: 'Maske: kamera + gövde maskesi' },
  align: { label: 'Hizalama', hud: 'Hizalama: kamera + kalibrasyon' },
  output: { label: 'Çıktı', hud: 'Çıktı: projektöre giden görüntü' },
  edit: { label: 'Düzenle', hud: 'Düzenle: sahne çerçevesi ve ızgara' },
  surfaces: { label: 'Yüzeyler', hud: 'Yüzeyler: köşeleri sürükle · Tab: sonraki yüzey · T: test deseni' },
});
const CHIP_TEXT = 'Kalibrasyonsuz oturtma';
/** Önizleme kaynak düğmeleri (F9b-1): vision katman kimliği → etiket. Bağımsız iki katman düğmesi (karşılıklı dışlayan mod değil). */
export const SOURCE_BUTTONS = Object.freeze([
  { layer: 'kamera', label: 'Kamera' },
  { layer: 'sahne', label: 'Sahne' },
]);

/** Çıktı tabanlı görünüm: kamera/ayna/kaynak düğmeleri etkisiz (Çıktı ve F20b2 Yüzeyler; core/render/preview.js `isOutputView` ile aynı küme). */
const isOutputLike = (view) => view === 'output' || view === 'surfaces';

/**
 * Boş sahne ipucu (F15b T4) görünür mü? Yalnız arayüz DOM'u; kanvas/çıktıya girmez. Saf.
 * Düğüm sayısı bilinmiyorsa (store yok) gizli; Çıktı görünümünde gizli. Canlı modda gizleme CSS'te (`[data-scene-mode]`).
 * @param {{ nodeCount: number | null, view: string | null }} o
 */
export function emptyHintVisible({ nodeCount, view }) {
  return nodeCount === 0 && view !== 'output' && view !== 'surfaces';
}

/**
 * "Sahne gizli" ipucu görünür mü? Önizleme başlığındaki Sahne kaynak düğmesi kapalıyken nesneler önizlemede çizilmez (çıktı
 * etkilenmez); kullanıcı bunu fark etmeyip "ekran siyah" sanmasın. Çıktı görünümünde katman uygulanmaz, gizli. Saf.
 * @param {{ view: string | null, sahneVisible: boolean | null }} o
 */
export function sceneHiddenHintVisible({ view, sahneVisible }) {
  return view !== null && view !== 'output' && view !== 'surfaces' && sahneVisible === false;
}

/** Meta metnine vision segmentasyon süresi eklenir: `… · seg 5.8 ms` (yoksa eklenmez). Saf. */
export function metaWithSeg(meta, segMs) {
  const p50 = segMs && Number.isFinite(segMs.p50) ? segMs.p50 : null;
  return p50 === null ? meta : `${meta} · seg ${p50.toFixed(1)} ms`;
}

/**
 * Kare sayacı örneklerinden fps ve kare süresi (ms). Saf.
 * @param {number} framesDelta
 * @param {number} ms geçen süre
 * @returns {{ fps: number, frameMs: number } | null}
 */
export function frameRate(framesDelta, ms) {
  if (!(ms > 0) || !(framesDelta > 0)) return null;
  const fps = (framesDelta * 1000) / ms;
  return { fps, frameMs: ms / framesDelta };
}

/** Meta metni: `1920×1080 · 60 fps · 16.4 ms` (kare yoksa `—`). */
export function viewportMeta(size, rate) {
  const res = size ? `${size.w}×${size.h}` : '—';
  if (!rate) return `${res} · — fps · — ms`;
  return `${res} · ${Math.round(rate.fps)} fps · ${rate.frameMs.toFixed(1)} ms`;
}

/**
 * @param {object} deps panel sözleşmesi (F6-plan §1) + T2 ekleri
 * @param {HTMLCanvasElement} deps.canvas önizleme canvas'ı (main.js)
 * @param {{ readonly frames: number }} [deps.render] renderer (kare sayacı)
 * @param {(() => object|null) | { connected: boolean, size?(): { w: number, h: number } | null } | null} [deps.projector]
 *   projektör yüzü ya da onu döndüren işlev
 * @param {object} deps.config platform config
 * @param {{ tick(fn: (now: number) => void): () => void }} deps.ui tek UI saati
 * @param {object | null} [deps.visionModel] F8b1: ui/vision-model.js örneği (yoksa görünüm düğmeleri kurulmaz)
 * @param {{ element: HTMLElement, setView(v: string): void, tick(): void } | null} [deps.overlay] 2B overlay (canvas'ın üstüne)
 * @param {(() => { segMs?: { p50: number | null } }) | null} [deps.visionStats] vision.stats() (meta `seg ms`)
 * @param {{ handle(dt: DataTransfer): Promise<object> } | null} [deps.dropRouter] F9b-1: ui/dnd.js yönlendiricisi (bırakma hedefi)
 * @param {object | null} [deps.store] F9b-3: graph store'u (Düzenle için; `store`, `selection`, `bridge` üçü de gerekir)
 * @param {{ get(): string|null, set(id: string|null): boolean, subscribe(fn: Function): () => void } | null} [deps.selection]
 * @param {{ get(id: string): object | null } | null} [deps.bridge] render köprüsü (main.js verir; örnek `bounds()` için)
 * @param {{ setTestPattern(id: string|null): void, getTestPattern?(): string|null } | null} [deps.surfaceTools] F20b2: Yüzeyler görünümü `T` tuşu (ortak test deseni tutucusu; main.js)
 * @param {((action: { type: 'preset', id: string } | { type: 'side', side: 'left'|'right' } | { type: 'toggleColumn' }) => void) | null} [deps.onLayoutAction]
 *   B4a: "Düzen ▾" menüsü eylemleri (yalnız olay; uygulama B4b)
 * @returns {{ element: HTMLElement, setLayoutState(s: { preset?: string|null, side?: 'left'|'right', columnHidden?: boolean }): void, dispose(): void }}
 */
export function createViewportPanel({ canvas, render = null, projector = null, config, ui, visionModel = null, overlay = null, visionStats = null, dropRouter = null, store = null, selection = null, bridge = null, onLayoutAction = null, commands = null, workspace = null, platform = null, surfaceTools = null }) {
  const statsMs = config.ui.viewport.statsMs;
  const virtual = { w: config.output.virtualWidth, h: config.output.virtualHeight };
  const getProjector = typeof projector === 'function' ? projector : () => projector;

  const meta = el('span', { className: 'vp-meta' }, '—');
  // F12b T4: panel adı sol üstte küçük etiket (.vp-tag); eski vp-head içeriği sahne içinde alta yüzen araç çubuğuna taşındı.
  const title = el('span', { className: 'vp-tag', textContent: 'Önizleme · Çıktı' });
  const P = config.ui.preview;
  let contentId = null; // yüzey içeriği kipi (F20b2): yüzey kimliği ya da null (normal Düzenle); oturum durumu
  /** @type {Map<string, HTMLButtonElement>} */
  const viewButtons = new Map();
  let views = null;
  let mirrorBtn = null;
  let sources = null;
  /** @type {Map<string, HTMLButtonElement>} */
  const sourceButtons = new Map();
  if (visionModel) {
    views = el('div', { className: 'vp-views', role: 'group', 'aria-label': 'Önizleme görünümü' });
    for (const v of P.views) {
      const b = el(
        'button',
        { type: 'button', className: 'vp-view', 'data-view': v, 'aria-pressed': 'false', onclick: () => visionModel.setView(v) },
        VIEW_TEXT[v].label,
        ' ',
        el('span', { className: 'vp-view-key', textContent: P.keys[v] }),
      );
      viewButtons.set(v, b);
      views.append(b);
    }
    mirrorBtn = el(
      'button',
      { type: 'button', className: 'vp-mirror', 'aria-pressed': 'false', title: 'Ayna (yalnız kamera tabanlı görünümler)', onclick: () => visionModel.setMirror(!visionModel.mirror()) },
      'Ayna ',
      el('span', { className: 'vp-view-key', textContent: P.keys.mirror }),
    );
    sources = el('div', { className: 'vp-sources', role: 'group', 'aria-label': 'Önizleme kaynağı' });
    for (const { layer, label } of SOURCE_BUTTONS) {
      const b = el(
        'button',
        {
          type: 'button',
          className: 'vp-source',
          'data-layer': layer,
          'aria-pressed': 'false',
          onclick: () => {
            if (isOutputLike(visionModel.view())) return; // Çıktı (ve Yüzeyler) görünümünde kaynak seçimi yok (çıktı zaten yalnız sahne)
            visionModel.setVisible(layer, !visionModel.layer(layer)?.visible);
          },
        },
        label,
      );
      sourceButtons.set(layer, b);
      sources.append(b);
    }
  }
  const sep = () => el('span', { className: 'vp-tb-sep', 'aria-hidden': 'true' });
  const layoutMenu = createLayoutMenu({ onAction: (action) => onLayoutAction?.(action) });
  const spacer = el('span', { className: 'vp-tb-spacer', 'aria-hidden': 'true' });
  // Çubuk sahnenin dışında (üstünde) durur: stage dinleyicileri (seçim/gizmo/bırakma) çubuk olaylarını görmez.
  const contentMenu = createContentMenu({
    onSelect: (id) => {
      setContent(id);
      if (id) selection?.setSurface?.(id); // Inspector yüzeyi gösterir; nesne seçimi kalkar
    },
  });
  const toolbar = el('div', { className: 'vp-toolbar', role: 'toolbar', 'aria-label': 'Önizleme araçları' }, ...(views ? [views, contentMenu.element, sep(), mirrorBtn, sources, sep()] : []), meta, spacer, layoutMenu.element);
  toolbar.style.setProperty('--vp-toolbar-h', `${config.ui.viewport.toolbarHeightPx}px`);
  const badge = el('span', { className: 'vp-badge', textContent: 'Yüz koruma açık', title: 'Yüz koruma her zaman açıktır' });
  // Düzen için en az satır içi stil: canvas sahneyi doldurur, sahne paneli doldurur (renderer CSS kutusunu okur).
  const legend = el('span', { className: 'vp-legend' });
  const chip = el('span', { className: 'vp-chip', textContent: CHIP_TEXT, hidden: true });
  const hud = el('div', { className: 'vp-hud', hidden: true }, legend, chip);
  // F15b T4: boş sahne ipucu (soluk, tıklamayı geçirir: altındaki bırakma hedefini engellemez). Çıktı penceresine girmez.
  const emptyHint = el('div', { className: 'vp-empty-hint', hidden: true, dataset: { testid: 'vp-empty-hint' } },
    el('p', { className: 'vp-empty-title', textContent: 'Sahne boş.' }),
    el('p', { textContent: `${addShortcutLabel(detectMac())} ile nesne ekle ya da görsel, video, model, .studyo dosyasını buraya sürükle.` }));
  // Sahne katmanı gizliyken ipucu + "Göster" düğmesi (düğme tıklanır, gerisi tıklamayı geçirir). Çıktı penceresine girmez.
  const hiddenHint = el('div', { className: 'vp-empty-hint vp-hidden-hint', hidden: true, dataset: { testid: 'vp-scene-hidden-hint' } },
    el('p', { className: 'vp-empty-title', textContent: 'Sahne önizlemede gizli.' }),
    el('p', { textContent: 'Nesneler çıktıda çizilir; önizlemede görmek için Sahne\'yi aç.' }),
    el('button', { type: 'button', className: 'btn vp-hidden-show', textContent: 'Sahneyi göster', onclick: () => visionModel?.setVisible('sahne', true) }));
  // Yüzeyler görünümü (F20b2): hiç yüzey yokken ipucu (soluk, tıklamayı geçirir)
  const surfaceHint = el('div', { className: 'vp-empty-hint vp-surface-hint', hidden: true, dataset: { testid: 'surface-empty-hint' } },
    el('p', { className: 'vp-empty-title', textContent: 'Yüzey yok' }),
    el('p', { textContent: 'Sahne listesinden + Yüzey ekle.' }));
  // Yüzey içeriği kipi (F20b2): rozet + "çıktıdaki yeri" mini kutusu (yalnız kipte görünür; tıklamayı geçirir)
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const contentDot = el('span', { className: 'vp-content-dot', 'aria-hidden': 'true' });
  const contentText = el('span', { dataset: { testid: 'content-badge' } });
  const contentHidden = el('span', { className: 'vp-content-badge-hidden', dataset: { testid: 'content-hidden' } });
  const contentBadge = el('div', { className: 'vp-content-badge', hidden: true, role: 'status' }, el('div', { className: 'vp-content-badge-main' }, contentDot, contentText), contentHidden);
  const miniSvg = globalThis.document.createElementNS(SVG_NS, 'svg');
  miniSvg.setAttribute('class', 'vp-content-mini-svg');
  miniSvg.setAttribute('viewBox', '0 0 1 1');
  miniSvg.setAttribute('preserveAspectRatio', 'none');
  miniSvg.setAttribute('aria-hidden', 'true');
  const miniPoly = globalThis.document.createElementNS(SVG_NS, 'polygon');
  miniPoly.setAttribute('class', 'vp-content-mini-poly');
  miniSvg.append(miniPoly);
  const contentMini = el('div', { className: 'vp-content-mini', hidden: true, dataset: { testid: 'content-mini' }, 'aria-hidden': 'true' }, el('div', { className: 'vp-content-mini-cap', textContent: 'Çıktıdaki yeri' }), miniSvg);
  contentMini.style.setProperty('--vp-content-mini-w', `${config.ui.edit.content.miniWidthPx}px`);
  const stage = el('div', { className: 'vp-stage', style: 'position:relative;flex:1 1 auto;min-height:0;overflow:hidden' }, canvas, ...(overlay ? [overlay.element] : []), hud, emptyHint, hiddenHint, surfaceHint, contentBadge, contentMini, title, badge);
  canvas.style.position = 'absolute';
  canvas.style.inset = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.display = 'block';
  const element = el('section', { className: 'vp', 'aria-label': 'Önizleme', style: 'display:flex;flex-direction:column;height:100%;min-height:0' }, toolbar, stage);

  // --- Düzenle katmanı (F9b-3a) ----------------------------------------------------------------------------------------
  const E = config.ui.edit;
  const canEdit = Boolean(visionModel && store && selection && bridge && E);
  /** @type {null | { refresh(): void, poll(): void, frame(): object | null, dispose(): void }} */
  let dropHitId = null; // fx bırakma vurgusundaki nesne (F19b2)
  let edit = null; // + hitAt(clientX, clientY) → { id, corners }|null, setDropTarget(corners|null) (fx bırakma hedefi, F19b2)

  /** Çıktı en-boy oranı: render'ın projektör uzayı, yoksa projektör/sanal boyut oranı. */
  function outAspect() {
    const a = render?.context?.space?.outAspect?.();
    if (typeof a === 'number' && a > 0 && Number.isFinite(a)) return a;
    const p = getProjector();
    const s = (p?.connected && p.size?.()) || virtual;
    return s.w / s.h;
  }

  /** Yüzey içerik en-boyu: motor çözümü (`surfaces.aspectOf`), yoksa yüzeyin kendi oranı, o da yoksa çıktı oranı. */
  function surfaceAspect(id) {
    const a = render?.surfaces?.aspectOf?.(id);
    if (typeof a === 'number' && a > 0 && Number.isFinite(a)) return a;
    const own = (store?.state?.surfaces ?? []).find((x) => x.id === id)?.aspect;
    return typeof own === 'number' && own > 0 ? own : outAspect();
  }

  // Sağ tık menüsü (F19c C4): yalnız Düzenle görünümünde (denetleyici o zaman bağlı); Canlı'da açılmaz.
  const ctxMenu = commands?.copySelection && selection
    ? createContextMenu({ config, commands, hasSelection: () => selection.get() != null, isLive: () => Boolean(workspace?.sceneMode) })
    : null;

  function enterEdit() {
    if (edit || !canEdit) return;
    const layer = createEditLayer({ grid: E.grid });
    layer.mount(stage);
    let box = null; // canvas'ın stage içindeki kutusu; yalnız boyut değişince ölçülür (işaretçi yolunda düzen okuması yok)
    let rafHandle = null;
    let ro = null;
    const raf = globalThis.requestAnimationFrame?.bind(globalThis);
    const caf = globalThis.cancelAnimationFrame?.bind(globalThis);

    function measure() {
      box = { x: canvas.offsetLeft, y: canvas.offsetTop, w: canvas.clientWidth, h: canvas.clientHeight };
    }
    function refresh() {
      const surface = ctl.contentSurface() ?? undefined; // yüzey içeriği kipinde yalnız o yüzeyin nesneleri (F20b2)
      const corners = selectionCorners({ state: store.state, selection, registry: store.registry, bridge, surface });
      const rotate = corners ? selectionRotate({ state: store.state, selection, registry: store.registry, bridge, surface }) : null;
      layer.update({ box, outAspect: ctl.activeAspect(), selection: corners ? { corners, rotate } : null });
    }
    function schedule() {
      if (rafHandle !== null) return;
      if (!raf) return refresh();
      rafHandle = raf(() => {
        rafHandle = null;
        refresh();
      });
    }

    const ctl = createEditController({
      target: stage,
      getFrame: () => layer.frame(),
      getOutAspect: outAspect,
      getSurfaceAspect: surfaceAspect,
      getState: () => store.state,
      dispatch: (cmd, opts) => store.dispatch(cmd, opts),
      selection,
      registry: store.registry,
      bridge,
      layer,
      config,
      onContextMenu: ctxMenu ? ({ clientX, clientY }) => ctxMenu.open({ x: clientX, y: clientY }) : undefined,
    });
    const unsubs = [store.subscribe(schedule), selection.subscribe(schedule)];
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        measure();
        schedule();
      });
      ro.observe(stage);
    }
    measure();
    refresh();
    ctl.attach();
    edit = {
      refresh,
      frame: () => layer.frame(),
      aspect: () => ctl.activeAspect(),
      setContentSurface: (id) => ctl.setContentSurface(id),
      hitAt: (x, y) => ctl.hitAtClient(x, y),
      setDropTarget: (corners) => layer.setDropTarget(corners),
      poll: refresh, // UI saati: projektör oranı/köprü durumu (örnek hazır oldu, boyut değişti) değişimini yakalar; update idempotent
      dispose() {
        ctl.detach();
        for (const u of unsubs) u();
        ro?.disconnect();
        if (rafHandle !== null) caf?.(rafHandle);
        rafHandle = null;
        layer.unmount();
      },
    };
  }

  function exitEdit() {
    ctxMenu?.close(false);
    if (!edit) return;
    dropHitId = null;
    edit.dispose();
    edit = null;
  }

  // --- Yüzeyler görünümü (F20b2, ADR-0046): çıktı tabanlı önizleme + SVG katmanı (ui/surface-layer.js) -----------------------------------------
  const canSurfaces = Boolean(visionModel && store && selection && config.ui.surface);
  /** @type {null | { poll(): void, dispose(): void, nudge(e: KeyboardEvent): boolean }} */
  let surf = null;

  /** Çıktı piksel boyutu (ok tuşu adımı): bağlı projektör, yoksa sanal boyut (meta ile aynı kural). */
  function outSize() {
    const p = getProjector();
    return (p?.connected && p.size?.()) || virtual;
  }

  function enterSurfaces() {
    if (surf || !canSurfaces) return;
    const layer = createSurfaceLayer({
      config,
      getState: () => store.state,
      dispatch: (cmd, opts) => store.dispatch(cmd, opts),
      selection,
      getOutSize: outSize,
      isLive: () => Boolean(workspace?.sceneMode),
      notify: (level, msg) => platform?.notify?.(level, msg),
    });
    layer.mount(stage);
    let box = null;
    let rafHandle = null;
    let ro = null;
    const raf = globalThis.requestAnimationFrame?.bind(globalThis);
    const caf = globalThis.cancelAnimationFrame?.bind(globalThis);
    const measure = () => {
      box = { x: canvas.offsetLeft, y: canvas.offsetTop, w: canvas.clientWidth, h: canvas.clientHeight };
    };
    const refresh = () => {
      layer.update({ box, outAspect: outAspect() });
      surfaceHint.hidden = (store.state.surfaces ?? []).length > 0;
    };
    const schedule = () => {
      if (rafHandle !== null) return;
      if (!raf) return refresh();
      rafHandle = raf(() => {
        rafHandle = null;
        refresh();
      });
    };
    // Yüzey seçili değilse ilkini seç (hiç yüzey yoksa ipucu görünür)
    const first = store.state.surfaces?.[0]?.id ?? null;
    if (first && !selection.getSurface()) selection.setSurface(first);
    const unsubs = [
      store.subscribe((ev) => {
        // Test deseni oturum durumu: yüzey silinince ya da proje yüklenince düşer (Inspector kapalıyken de)
        const cur = surfaceTools?.getTestPattern?.() ?? null;
        if (cur !== null) surfaceTools.setTestPattern(ev?.origin === 'load' ? null : reconcileTestPattern(cur, store.state));
        schedule();
      }),
      selection.subscribe(schedule),
    ];
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        measure();
        schedule();
      });
      ro.observe(stage);
    }
    measure();
    refresh();
    surf = {
      poll: refresh, // UI saati: Canlı mod / projektör oranı değişimini yakalar (update idempotent)
      nudge: (e) => layer.nudge(e),
      dispose() {
        for (const u of unsubs) u();
        ro?.disconnect();
        if (rafHandle !== null) caf?.(rafHandle);
        rafHandle = null;
        layer.dispose();
      },
    };
  }

  function exitSurfaces() {
    surfaceHint.hidden = true;
    if (!surf) return;
    surf.dispose();
    surf = null;
    if (surfaceTools?.getTestPattern?.() != null) surfaceTools.setTestPattern(null); // görünümden çıkınca projektördeki test deseni kapanır
  }

  /**
   * Yüzeyler görünümü klavyesi (yakalama aşamasında, genel kısayoldan önce): Tab/Shift+Tab yüzey değiştir (yüzey <2 ise etkisiz; Canlı'yı AÇMAZ),
   * T test deseni, ok = seçili köşe. Odak bir düğmede kalsa da çalışır; yalnız metin girişi, açık diyalog/menü işlemi durdurur. Canlı'da yok (Tab sahne modunu kapatır).
   */
  const onSurfaceKey = (e) => {
    if (!surf || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (workspace?.sceneMode) return;
    const active = globalThis.document?.activeElement;
    if (isEditable(active) || hasOpenDialog() || hasOpenMenu()) return;
    let handled = false;
    if (e.key === 'Tab') {
      handled = true; // Yüzeyler görünümünde Tab hiçbir zaman Canlı'yı açmaz
      const list = store.state.surfaces ?? [];
      if (list.length > 1 && !e.repeat) {
        const i = list.findIndex((s) => s.id === selection.getSurface());
        const step = e.shiftKey ? -1 : 1;
        selection.setSurface(list[i < 0 ? (step > 0 ? 0 : list.length - 1) : (i + step + list.length) % list.length].id);
      }
    } else if (!e.shiftKey && (e.key === 't' || e.key === 'T' || e.code === 'KeyT')) {
      const id = selection.getSurface();
      if (id && surfaceTools?.setTestPattern) {
        handled = true;
        if (!e.repeat) surfaceTools.setTestPattern(surfaceTools.getTestPattern?.() === id ? null : id);
      }
    } else if (e.key.startsWith('Arrow')) {
      handled = surf.nudge(e);
    }
    if (handled) e.preventDefault();
  };
  globalThis.window?.addEventListener('keydown', onSurfaceKey, true);

  /** Boş sahne ipucu: düğüm sayısı 0 iken görünür (store aboneliği) ve Çıktı görünümünde gizli. */
  function syncEmptyHint() {
    const nodeCount = store?.state?.nodes ? Object.keys(store.state.nodes).length : null;
    const view = visionModel?.view() ?? null;
    const sahneVisible = visionModel ? Boolean(visionModel.layer('sahne')?.visible) : null;
    hiddenHint.hidden = !sceneHiddenHintVisible({ view, sahneVisible });
    emptyHint.hidden = !hiddenHint.hidden || !emptyHintVisible({ nodeCount, view }); // gizliyken "Sahne boş" yerine bu ipucu
  }
  const unsubHint = store?.subscribe ? store.subscribe(syncEmptyHint) : () => {};

  // --- Yüzey içeriği kipi (F20b2 Y19b): durum uzlaştırma, rozet, mini kutu ---------------------------------------------------------------------
  let shownContent = null; // motora/denetleyiciye en son uygulanan kip
  /** Kullanıcı niyeti: yüzey kimliği ya da null (Çıktı). Geçersizse uzlaştırma null'a döndürür. */
  function setContent(id) {
    contentId = id ?? null;
    syncContent();
  }
  /** Kipi geçerli durumla uzlaştırır (görünüm, yüzey silindi/kapandı): motor önizlemesi, denetleyici, menü, rozet, mini. İdempotent. */
  function syncContent() {
    const state = store?.state ?? null;
    const view = visionModel?.view() ?? null;
    const sid = view === 'edit' && edit ? reconcileContentSurface(contentId, state) : null;
    contentId = sid;
    const changed = sid !== shownContent;
    shownContent = sid;
    if (changed) {
      render?.setPreviewSurface?.(sid);
      edit?.setContentSurface(sid);
    }
    const items = state && view === 'edit' ? contentMenuItems(state, { aspectOf: surfaceAspect, outAspect: outAspect() }) : [];
    const active = sid ? items.find((i) => i.id === sid) ?? null : null;
    contentMenu.setModel({ visible: canEdit && view === 'edit' && items.length > 1, activeId: sid, activeLabel: active?.label ?? 'Çıktı', activeColorVar: active?.colorVar ?? null, items });
    contentBadge.hidden = !sid;
    contentMini.hidden = !sid;
    if (sid) {
      const surf = state.surfaces.find((x) => x.id === sid);
      contentDot.style.background = `var(${active?.colorVar ?? contentColorVar(state, sid)})`;
      setText(contentText, contentBadgeText(active?.label ?? sid, aspectLabel(surfaceAspect(sid))));
      const hidden = hiddenOutsideCount(state, sid);
      setText(contentHidden, hidden > 0 ? `Yüzey dışı ${hidden} nesne gizli` : '');
      miniPoly.setAttribute('points', miniPoints(surf?.corners));
      contentMini.style.setProperty('--vp-content-color', `var(${active?.colorVar ?? contentColorVar(state, sid)})`);
      miniSvg.style.aspectRatio = String(outAspect());
    }
    if (changed) edit?.refresh();
  }
  /** Seçim yüzey içeriği kipindeyken başka bir yüzeye (Sahne listesinden yüzey ya da o yüzeyin nesnesi) geçerse kip onu izler. */
  function followSelection() {
    if (!contentId || !selection) return;
    const s = selection.getSurface?.() ?? null;
    const n = selection.get();
    const target = s ?? (n ? store?.state?.nodes?.[n]?.surface ?? null : null);
    if (target && target !== contentId) contentId = target; // geçersizse syncContent null'a döndürür
  }
  const unsubContent = [
    ...(store?.subscribe ? [store.subscribe(syncContent)] : []),
    ...(selection?.subscribe ? [selection.subscribe(() => { followSelection(); syncContent(); })] : []),
  ];
  /** Esc (yakalama aşaması, genel kısayoldan önce): nesne seçiliyken seçimi temizler (kısayol); değilse içerik kipinden Çıktı'ya döner. */
  const onContentKey = (e) => {
    if (!contentId || e.key !== 'Escape' || e.defaultPrevented || e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;
    const active = globalThis.document?.activeElement;
    if (isEditable(active) || !inDeleteScope(active) || hasOpenDialog() || hasOpenMenu()) return;
    if (selection?.get() != null) return;
    setContent(null);
  };
  globalThis.window?.addEventListener('keydown', onContentKey, true);

  /** Görünüm durumunu DOM'a yansıtır (model aboneliği). */
  function syncView() {
    if (!visionModel) return;
    const view = visionModel.view();
    for (const [v, b] of viewButtons) b.setAttribute('aria-pressed', String(v === view));
    mirrorBtn.setAttribute('aria-pressed', String(visionModel.mirror()));
    mirrorBtn.dataset.inactive = String(isOutputLike(view) || view === 'edit'); // Düzenle'de ayna uygulanmaz (ADR-0029); Yüzeyler çıktı tabanlı
    for (const [layer, b] of sourceButtons) {
      b.setAttribute('aria-pressed', String(Boolean(visionModel.layer(layer)?.visible)));
      if (isOutputLike(view)) b.setAttribute('aria-disabled', 'true');
      else b.removeAttribute('aria-disabled');
    }
    setText(title, `Önizleme · ${VIEW_TEXT[view]?.label ?? view}`);
    syncEmptyHint();
    setText(legend, VIEW_TEXT[view]?.hud ?? '');
    hud.hidden = view === 'output';
    overlay?.setView?.(view);
    // Düzenle: bir çalışma görünümü (Simülasyon gibi: ayna/kaynak düğmeleri etkin, HUD görünür); yalnız burada katman + etkileşim
    stage.dataset.view = view;
    stage.style.setProperty('--vp-edit-pad', `${(view === 'surfaces' ? config.ui.surface?.padPx : E?.padPx) ?? 0}px`);
    if (view === 'edit') enterEdit();
    else exitEdit();
    if (view === 'surfaces') enterSurfaces();
    else exitSurfaces();
    syncContent();
  }
  const unsubscribe = visionModel ? visionModel.subscribe(syncView) : () => {};
  // Canlı'ya girişte projektördeki test deseni kapanır (Canlı'da kapatma yolu yok; desen sahnede kalmasın). Tutucu Inspector düğmesini de günceller.
  const unsubWorkspace = workspace?.subscribe
    ? workspace.subscribe(() => {
        if (workspace.sceneMode && surfaceTools?.getTestPattern?.() != null) surfaceTools.setTestPattern(null);
      })
    : () => {};
  syncView();
  syncEmptyHint(); // visionModel yoksa syncView erken döner

  // Bırakma hedefi: Finder dosyası → importer.importDrop, Kütüphane öğesi → node.add (ui/dnd.js). Yönlendirici yoksa takılmaz.
  // Düzenle görünümünde bırakılan nokta dünya koordinatına çevrilir (F9b-3b K142; pay bölgesi çerçeve dışı, dropParams kıskaçlar).
  function locateDrop(clientX, clientY) {
    if (!edit) return null;
    const frame = edit.frame();
    if (!frame || !Number.isFinite(clientX) || !Number.isFinite(clientY)) return null;
    const r = stage.getBoundingClientRect();
    return screenToWorld({ x: clientX - r.left, y: clientY - r.top }, frame, edit.aspect());
  }
  // fx kartı sürüklenirken imleç altındaki nesne vurgulanır (`.vp-edit-drop-target`) ve bırakmada hedef olur (F19b2, ADR-0042).
  // Düzenle görünümü kapalıyken (`edit` yok) hitTest çalışmaz (dünya koordinatı için düzenle çerçevesi gerekir): hedef yok → tüm çıktı.
  // Vurgu bırakma/iptal/Esc/ayrılmada kalkar: attachDropTarget `onOver(false)` her temizlikte çağrılır.
  function setDropHit(hit) {
    const id = hit?.id ?? null;
    if (id === dropHitId) return;
    dropHitId = id;
    edit?.setDropTarget(hit?.corners ?? null);
  }
  function hitDrop(clientX, clientY) {
    return edit?.hitAt(clientX, clientY)?.id ?? null;
  }
  const detachDrop = dropRouter
    ? attachDropTarget(stage, {
        router: { handle: (dt, o) => dropRouter.handle(dt, contentId ? { ...o, surface: contentId, aspect: edit?.aspect() ?? null } : o) }, // yüzey içeriği kipinde yeni nesne o yüzeye atanır
        locate: locateDrop,
        hit: hitDrop,
        onMove: (e) => setDropHit(edit && !contentId && isFxDragTypes(e.dataTransfer?.types) ? edit.hitAt(e.clientX, e.clientY) : null), // yüzey içeriğinde fx nesneye değil yüzeye girer
        onOver: (over) => { if (!over) setDropHit(null); },
      })
    : () => {};

  // Kısayollar: yalnız önizleme/vision adları bağlanır (diğerleri main.js'te); metin alanı/diyalog bastırması bindShortcuts'ta
  const unbindKeys = visionModel
    ? bindShortcuts({
        target: globalThis.window ?? globalThis,
        commands: {
          ...Object.fromEntries(VIEW_SHORTCUTS.map((name, i) => [name, () => visionModel.setView(P.views[i])])),
          toggleMirror: () => visionModel.setMirror(!visionModel.mirror()),
          ...Object.fromEntries(LAYER_SHORTCUTS.map((name, i) => [name, () => visionModel.toggleIndex(i)])),
        },
      })
    : () => {};

  let lastT = 0;
  let lastFrames = 0;
  const stop = ui.tick((now) => {
    overlay?.tick?.();
    edit?.poll();
    surf?.poll();
    if (visionModel) {
      const compose = render?.preview?.stats?.().plan === 'compose' && visionModel.view() === 'simulation';
      if (chip.hidden === compose) chip.hidden = !compose;
    }
    if (lastT && now - lastT < statsMs) return;
    const frames = render?.frames ?? 0;
    const rate = lastT ? frameRate(frames - lastFrames, now - lastT) : null;
    lastT = now;
    lastFrames = frames;
    const p = getProjector();
    const size = (p?.connected && p.size?.()) || virtual;
    setText(meta, metaWithSeg(viewportMeta(size, rate), visionStats?.()?.segMs));
  });

  return {
    element,
    /** Düzen menüsünün seçili durumu (B4b dock durumundan çağırır). Menü açıksa yeniden çizilir. */
    setLayoutState(s) {
      layoutMenu.setState(s);
    },
    /** Odağı Düzen düğmesine verir (taraf değişiminde önizleme yeniden kurulunca odak düşmesin). */
    focusLayoutButton() {
      layoutMenu.button.focus();
    },
    dispose() {
      layoutMenu.dispose();
      ctxMenu?.dispose();
      stop();
      unbindKeys();
      unsubscribe();
      unsubWorkspace();
      unsubHint();
      contentId = null;
      syncContent();
      for (const u of unsubContent) u();
      contentMenu.dispose();
      exitEdit();
      exitSurfaces();
      globalThis.window?.removeEventListener('keydown', onSurfaceKey, true);
      globalThis.window?.removeEventListener('keydown', onContentKey, true);
      detachDrop();
      // Canvas main.js'e aittir: panel kapanınca DOM'dan çıkarılır ama yok edilmez (sıfırlamada yeni panele eklenir).
      if (canvas.parentNode === stage) canvas.remove();
    },
  };
}
