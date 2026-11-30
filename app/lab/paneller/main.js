// paneller: dockview-core 8.11.0 ile Sahne görünümü A · Üç panel iskeleti (Outliner · Viewport · Inspector), Viewport'ta
// WebGPURenderer canvas'ı (ışık × sentetik maske, siyah zemin). Ölçülenler: canvas ↔ panel boyutu, toJSON/fromJSON, yeniden
// boyutlandırırken render döngüsü, FPS kaybı (aynı sahne dockview'sız taban), sürükleme/ayırma API'si, popout.
//
// CSS notu: 8.11.0'da ESM girişi (`dist/package/main.esm.mjs`) CSS içermez ve pakette .css dosyası yoktur; stiller yalnız UMD
// paketinde (`dist/dockview-core.js`) JS ile enjekte edilir. Bu yüzden UMD dosyası içe aktarılır (Vite onu önceden paketler).
import * as dockviewNs from 'dockview-core/dist/dockview-core.js';
import { defineLab, THREE } from '../_shared/harness.js';
import { maskTexture } from '../_shared/mask.js';
import { lab as cfg } from '../config.js';
import { paneller as pc } from './config.js';
import { canvasSize, sweepWidth } from './size.js';
import { texture, uniform, vec3 } from 'three/tsl';

const dockview = dockviewNs.createDockview ? dockviewNs : dockviewNs.default; // UMD → ESM ara yüz farkı
const { createDockview } = dockview;
const t = pc.theme;

// --- tema: tasarım dili token'ları (kaba) → dockview değişkenleri -------------------------------------------------------
function installTheme() {
  const st = document.createElement('style');
  st.textContent = `
  :root { --lab-panel: ${t.panel}; --lab-raised: ${t.panelRaised}; --lab-line: ${t.line}; --lab-dim: ${t.textDim}; --lab-accent: ${t.accent}; --lab-control: ${t.controlHeight}px; }
  .${t.className} {
    color-scheme: dark;
    --dv-group-view-background-color: ${t.panel};
    --dv-tabs-and-actions-container-background-color: ${t.bg};
    --dv-tabs-and-actions-container-height: ${t.tabHeight}px;
    --dv-tabs-and-actions-container-font-size: 12px;
    --dv-activegroup-visiblepanel-tab-background-color: ${t.panel};
    --dv-activegroup-hiddenpanel-tab-background-color: ${t.bg};
    --dv-inactivegroup-visiblepanel-tab-background-color: ${t.panel};
    --dv-inactivegroup-hiddenpanel-tab-background-color: ${t.bg};
    --dv-activegroup-visiblepanel-tab-color: ${t.text};
    --dv-activegroup-hiddenpanel-tab-color: ${t.textDim};
    --dv-inactivegroup-visiblepanel-tab-color: ${t.textDim};
    --dv-inactivegroup-hiddenpanel-tab-color: ${t.textDim};
    --dv-tab-divider-color: ${t.line};
    --dv-separator-border: ${t.line};
    --dv-paneview-header-border-color: ${t.line};
    --dv-sash-color: ${t.bg};
    --dv-active-sash-color: ${t.accent};
    --dv-active-sash-transition-duration: 0.1s;
    --dv-active-sash-transition-delay: 0.2s;
    --dv-drag-over-background-color: rgba(94, 234, 212, 0.18);
    --dv-drag-over-border-color: ${t.accent};
    --dv-icon-hover-background-color: rgba(255, 255, 255, 0.08);
    --dv-edge-dock-indicator-color: ${t.accent};
    --dv-edge-drop-strip-size: 8px;
    --dv-overlay-z-index: 999;
    --dv-tab-font-size: inherit;
    --dv-border-radius: ${t.radius}px;
    --dv-tab-border-radius: ${t.radius}px;
    --dv-sash-border-radius: 0px;
    --dv-dropdown-border-radius: ${t.radius}px;
    --dv-tab-margin: 0;
    --dv-spacing-padding: 0px;
    --dv-tab-close-icon-size: inherit;
    --dv-floating-group-border: none;
    --dv-floating-border: 1px solid ${t.line};
    --dv-floating-box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
    --dv-floating-group-dragging-opacity: 0.5;
    --dv-floating-titlebar-height: 22px;
    --dv-floating-titlebar-background-color: ${t.bg};
    --dv-floating-titlebar-border-bottom: var(--dv-floating-border);
    --dv-drag-over-border: none;
    --dv-tabs-container-scrollbar-color: ${t.line};
    --dv-context-menu-background-color: ${t.panelRaised};
    --dv-context-menu-color: ${t.text};
  }`;
  document.head.appendChild(st);
}
installTheme();

// --- kalıcı viewport: stage + canvas panel içeriklerinden bağımsız yaşar (fromJSON paneli yeniden kurar) ---------------
const stage = document.createElement('div');
stage.className = 'lab-stage';
const canvas = document.createElement('canvas');
stage.appendChild(canvas);
const strip = document.createElement('div');
strip.className = 'lab-strip';
strip.style.height = `${pc.layout.signalStripHeight}px`;
strip.textContent = 'sinyal şeridi (yer tutucu)';
const stageWrap = document.createElement('div');
stageWrap.className = 'lab-stage-wrap';
stageWrap.append(stage, strip);

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// Panel içerikleri: createComponent her fromJSON'da yeniden çağrılır (panel nesneleri yeni, stageWrap aynı)
const components = {
  outliner() {
    const root = el('div', 'lab-pane');
    root.append(el('h4', '', 'Sahne'));
    const ul = el('ul');
    pc.outlinerItems.forEach((s, i) => ul.append(el('li', i === 1 ? 'on' : '', s)));
    root.append(ul);
    return { element: root, init() {} };
  },
  viewport() {
    const root = el('div');
    root.style.cssText = 'height:100%;width:100%';
    root.append(stageWrap);
    return { element: root, init() { root.append(stageWrap); } };
  },
  inspector() {
    const root = el('div', 'lab-pane');
    root.append(el('h4', '', 'Inspector'));
    for (const [k, v] of pc.inspectorRows) {
      const row = el('div', 'lab-row');
      row.append(el('span', '', k), el('span', '', v));
      root.append(row);
    }
    return { element: root, init() {} };
  },
};

defineLab({
  id: 'paneller',
  async run(ctx) {
    // Renderer: ortak createRenderer (canvas panelden gelir); boyut ResizeObserver ile panelden okunur
    const r = await ctx.createRenderer({ canvas, append: false }); // varsayılan 1280×720: analyze RenderTarget'ı ve ilk boyut; sonra panel belirler
    canvas.style.width = '100%'; // createRenderer sabit px yazar; panele uy
    canvas.style.height = '100%';

    // Sahne: ışık × maske (K8: maske dışı siyah kalır)
    const THREEns = THREE;
    const scene = new THREEns.Scene();
    const camera = new THREEns.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const maskTex = maskTexture(THREEns, cfg.mask);
    const light = uniform(new THREEns.Color(pc.light.color).multiplyScalar(pc.light.intensity));
    const mat = new THREEns.MeshBasicNodeMaterial();
    mat.colorNode = vec3(texture(maskTex).r).mul(light);
    scene.add(new THREEns.Mesh(new THREEns.PlaneGeometry(2, 2), mat));

    // Boyut: stage'in aygıt pikseli içerik boyutu (ResizeObserver; DPR). Gizliyse (0) dokunma.
    const sizeLog = { resizes: 0, last: null, skipped: 0 };
    const applySize = (w, h) => {
      const s = canvasSize(w, h, 1); // w,h zaten aygıt pikseli
      if (!s) { sizeLog.skipped++; return; }
      if (canvas.width === s.width && canvas.height === s.height) return;
      r.renderer.setPixelRatio(1);
      r.renderer.setSize(s.width, s.height, false);
      sizeLog.resizes++;
      sizeLog.last = s;
    };
    const ro = new ResizeObserver((entries) => {
      const e = entries[entries.length - 1];
      const dp = e.devicePixelContentBoxSize?.[0];
      // Electron'da CDP DPR emülasyonu devicePixelContentBoxSize'ı ölçeklemez (E34a ölçümü: dpr 2, kutu 800 = css). Kutu css×dpr'dan
      // 2 px'ten fazla sapıyorsa güvenilmez sayılır, contentRect × dpr kullanılır (gerçek ekranda ikisi ≤1 px farklı olur).
      const cw = e.contentRect.width * devicePixelRatio, ch = e.contentRect.height * devicePixelRatio;
      if (dp && Math.abs(dp.inlineSize - cw) <= 2 && Math.abs(dp.blockSize - ch) <= 2) applySize(dp.inlineSize, dp.blockSize);
      else applySize(e.contentRect.width * devicePixelRatio, e.contentRect.height * devicePixelRatio);
    });
    try { ro.observe(stage, { box: 'device-pixel-content-box' }); } catch { ro.observe(stage); }
    // DPR değişimi (pencere başka ekrana taşındı, tarayıcı yakınlaştırma): CSS boyutu aynı kalırsa ResizeObserver tetiklenmeyebilir.
    // matchMedia(resolution) her değişimde yeniden kurulur.
    const dprLog = { changes: 0 };
    const watchDpr = () => {
      matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener('change', () => {
        dprLog.changes++;
        const b = stage.getBoundingClientRect();
        applySize(b.width * devicePixelRatio, b.height * devicePixelRatio);
        watchDpr();
    addEventListener('resize', () => { const b = stage.getBoundingClientRect(); applySize(b.width * devicePixelRatio, b.height * devicePixelRatio); });
      }, { once: true });
    };
    watchDpr();

    // Render döngüsü: sayaçlı rAF
    const loop = { frames: 0, running: false };
    const tick = () => {
      if (!loop.running) return;
      r.render(scene, camera);
      loop.frames++;
      requestAnimationFrame(tick);
    };
    const startLoop = () => { if (!loop.running) { loop.running = true; requestAnimationFrame(tick); } };
    const stopLoop = () => { loop.running = false; };
    const nextFrame = () => new Promise((res) => requestAnimationFrame(res));
    const settle = async (n = 3) => { for (let i = 0; i < n; i++) await nextFrame(); };

    // dockview
    const dockEl = document.getElementById('dock');
    const dock = createDockview(dockEl, {
      theme: { name: 'studio', className: t.className, colorScheme: 'dark', gap: pc.layout.gap },
      createComponent: ({ name }) => components[name](),
    });
    const L = pc.layout;
    dock.addPanel({ id: L.viewport.id, component: 'viewport', title: L.viewport.title, renderer: 'always' });
    dock.addPanel({
      id: L.outliner.id, component: 'outliner', title: L.outliner.title,
      position: { referencePanel: L.viewport.id, direction: 'left' }, initialWidth: L.outliner.width, minimumWidth: L.outliner.minWidth,
    });
    dock.addPanel({
      id: L.inspector.id, component: 'inspector', title: L.inspector.title,
      position: { referencePanel: L.viewport.id, direction: 'right' }, initialWidth: L.inspector.width, minimumWidth: L.inspector.minWidth,
    });
    await settle();
    startLoop();

    const cssInfo = () => ({
      dvRoot: !!document.querySelector('.dv-dockview'),
      themeHost: (document.querySelector(`.${t.className}`) ?? { tagName: null }).tagName,
      tabHeightVar: getComputedStyle(document.querySelector('.dv-dockview') ?? dockEl).getPropertyValue('--dv-tabs-and-actions-container-height').trim(),
      styleTags: document.querySelectorAll('style').length,
    });

    // --- API ---------------------------------------------------------------------------------------------------------
    const rect = (e) => { const b = e.getBoundingClientRect(); return { w: b.width, h: b.height }; };
    const panelBox = (id) => { const p = dock.getPanel(id); return p ? { id, groupWidth: p.group.api.width, groupHeight: p.group.api.height } : null; };
    const api = ctx.api;
    api.version = '8.11.0';
    api.ids = () => dock.panels.map((p) => p.id);
    api.groupCount = () => dock.groups.length;
    api.setSizes = async ({ outliner, inspector }) => {
      if (outliner != null) dock.getPanel(L.outliner.id).group.api.setSize({ width: outliner });
      if (inspector != null) dock.getPanel(L.inspector.id).group.api.setSize({ width: inspector });
      await settle(4);
    };
    /** Viewport içeriği ↔ canvas çizim boyutu. stage = canvas'ın oturduğu alan (panel içeriği − sinyal şeridi). */
    api.boxes = () => ({
      dpr: devicePixelRatio,
      canvas: { width: canvas.width, height: canvas.height, cssW: rect(canvas).w, cssH: rect(canvas).h },
      stage: { cssW: stage.clientWidth, cssH: stage.clientHeight },
      panels: ['outliner', 'viewport', 'inspector'].map(panelBox),
      sizeLog: { ...sizeLog }, dprChanges: dprLog.changes,
      loopFrames: loop.frames,
    });
    api.settle = settle;
    api.analyze = () => r.analyze(scene, camera); // RenderTarget'a ayrı çizim (1280×720): canvas boyutundan bağımsız K8 kontrolü
    api.toJSON = () => dock.toJSON();
    api.fromJSON = async (j) => { dock.fromJSON(j); await settle(4); };
    /** toJSON → derin kopya → fromJSON → toJSON; iki JSON'u döner (eşitlik testte karar verilir). */
    api.roundTrip = async () => {
      const a = dock.toJSON();
      const copy = JSON.parse(JSON.stringify(a));
      const before = loop.frames;
      dock.fromJSON(copy);
      await settle(4);
      const b = dock.toJSON();
      return { a, b, loopAdvanced: loop.frames - before, boxes: api.boxes() };
    };
    /** n ms boyunca döngü kare sayısı (boşta). */
    api.countFrames = async (ms) => {
      const f0 = loop.frames;
      const t0 = performance.now();
      while (performance.now() - t0 < ms) await nextFrame();
      return { frames: loop.frames - f0, ms: performance.now() - t0 };
    };
    /** ms boyunca her karede outliner ve inspector genişliğini salındırır (viewport genişliği değişir); döngü kare sayısı ve yeniden boyutlandırma sayısı. */
    api.countFramesWhileResizing = async (ms, opts = pc.resize) => {
      const g = dock.getPanel(L.outliner.id).group;
      const gi = dock.getPanel(L.inspector.id).group;
      const f0 = loop.frames;
      const rs0 = sizeLog.resizes;
      const t0 = performance.now();
      const outW = new Set();
      const stageW = new Set();
      while (performance.now() - t0 < ms) {
        await nextFrame();
        // yalnız outliner'ı oynatmak viewport'u değiştirmez (dockview farkı inspector'a yazar): ikisini birlikte sür
        const w = sweepWidth(performance.now() - t0, opts);
        g.api.setSize({ width: w });
        gi.api.setSize({ width: w });
        outW.add(g.api.width);
        stageW.add(stage.clientWidth);
      }
      const frames = loop.frames - f0; // ölçüm penceresi burada biter; settle sonraki kareleri saymaz
      const ms2 = performance.now() - t0;
      const rs = sizeLog.resizes - rs0;
      await settle(3); // ResizeObserver bir kare geriden gelir: son boyut oturmadan boxes okunmaz
      return { frames, ms: ms2, canvasResizes: rs, distinctOutlinerWidths: outW.size, distinctStageWidths: stageW.size, boxes: api.boxes() };
    };
    /** Panel sürükleme/ayırma API'si: inspector'ı outliner grubuna sekme olarak taşı, sonra sağa ayır. */
    api.moveInspectorIntoOutliner = async () => {
      const ins = dock.getPanel(L.inspector.id);
      const out = dock.getPanel(L.outliner.id);
      ins.api.moveTo({ group: out.group, position: 'center' });
      await settle(4);
      return { groups: dock.groups.length, sameGroup: ins.group.id === out.group.id, boxes: api.boxes() };
    };
    api.splitInspectorRight = async () => {
      const ins = dock.getPanel(L.inspector.id);
      const vp = dock.getPanel(L.viewport.id);
      ins.api.moveTo({ group: vp.group, position: 'right' });
      await settle(4);
      return { groups: dock.groups.length, boxes: api.boxes() };
    };
    api.floatOutliner = async () => {
      const out = dock.getPanel(L.outliner.id);
      dock.addFloatingGroup(out, { x: 40, y: 40, width: 260, height: 300 });
      await settle(4);
      return { groups: dock.groups.length, boxes: api.boxes() };
    };
    /** Ayrı pencere (popout). Sayfa Playwright'ta 'popup' olayını dinler. */
    api.popout = async (id = L.outliner.id) => {
      const p = dock.getPanel(id);
      const ok = await dock.addPopoutGroup(p, { popoutUrl: pc.popoutUrl });
      await settle(4);
      return { ok, groups: dock.groups.length };
    };
    api.startLoop = startLoop;
    api.stopLoop = stopLoop;

    // --- ölçüm: dockview içinde (paneller) ve aynı canvas dockview'sız düz bir katmanda (taban) -----------------------------
    // Taban: dockview'u bozmadan, canvas'ı aynı piksel boyutlu düz bir kapağa taşıyıp ölçer; sonra geri koyar.
    if (ctx.params.get('olcum') === '0') return { values: { dockviewVersion: api.version, cssInjected: cssInfo(), panelIds: api.ids(), groups: api.groupCount(), initialBoxes: api.boxes(), initialJSON: dock.toJSON() } };
    stopLoop();
    await settle();
    const before = { w: canvas.width, h: canvas.height };
    const step = () => r.render(scene, camera);
    await ctx.measure('paneller', cfg.measure.frames, step);
    const overlay = el('div');
    overlay.style.cssText = `position:fixed;left:0;top:0;width:${before.w / devicePixelRatio}px;height:${before.h / devicePixelRatio}px;z-index:99999;background:#000`;
    document.body.appendChild(overlay);
    overlay.appendChild(canvas);
    canvas.style.position = 'static';
    await settle();
    await ctx.measure('taban', cfg.measure.frames, step);
    canvas.style.position = '';
    stage.appendChild(canvas);
    overlay.remove();
    await settle(4);
    startLoop();

    return {
      values: {
        dockviewVersion: api.version,
        cssInjected: cssInfo(),
        namespaceKeys: Object.keys(dockviewNs).length,
        defaultExport: !dockviewNs.createDockview,
        panelIds: api.ids(),
        groups: api.groupCount(),
        initialBoxes: api.boxes(),
        initialJSON: dock.toJSON(),
        hasTimestamp: r.hasTimestamp,
        fontFamily: getComputedStyle(document.body).fontFamily,
        popoutUrl: pc.popoutUrl,
        baseline: { w: before.w, h: before.h },
      },
    };
  },
});
