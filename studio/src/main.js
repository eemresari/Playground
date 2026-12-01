// main.js: kontrol penceresinin girişi (F5 T7, F6 T6). Sıra:
//   stil → platform → store (operatör kaydı) → otomatik kayıt geri yükleme → canvas → renderer + köprü + ses
//   → mountApp (dock, paneller, seçim, UI saati) → kirli durum takibi → kısayollar → window.studio
//   → test kancaları (yalnız `?test=1` ve paketsiz derleme) → dataset.studioReady = '1', studioBackend.
// Hata olursa dataset.studioError (Electron --smoke ve e2e bunu okur), #app'te ve konsolda bildirim.
//
// window.studio (ADR-0016 §3; kabuk menüsü electron/config.js `studioApi`, e2e test/e2e/e2e.config.js `studioApi`):
//   { version, platform: 'browser'|'electron',
//     store: { state, canUndo, canRedo, history, registry, dispatch, undo, redo, load, subscribe, emptyState },
//     commands: { undo, redo, newProject, openProject, saveProject, saveProjectAs, resetLayout },  // Promise döner
//     projector: { open, close, connected (değer), message (değer) },
//     inputs: { audio: { useMic, useFile(ArrayBuffer|Blob|File), stop (Promise döner),
//               status, source, bpm, bpmStatus, error (değer) } },                    // ADR-0019 §3
//     assets: { import(file, { accept?, onProgress? }) → Promise<{ id, kind, name, mime, bytes }> (ret: AssetError
//               { code, message }); yalnız depoya alır, graph'a yazmaz (çağıran asset.register + setParam gönderir),
//               status(nodeId) → { state, id, code?, message? } | null },              // ADR-0020, F6b §0.3/4, S5
//     test?: src/testHooks.js (yalnız ?test=1 ve paketsiz derleme; `ui: { selection, stats, layout }`,
//            `assets: { stats, videoInfo }` dahil) }
//
// Varlıklar (ADR-0020, F6b T16): renderer URL'yi platform.assets.url/release'ten alır; başarılı her içe aktarmadan
// sonra r.refreshAssets([id]) (eksik varlık kendiliğinden çözülür, K28); proje yüklenince (Aç, Yeni) platform
// releaseAll; yüklenen projenin (Aç, otomatik kayıt geri yükleme) eksik varlıkları tek notify('warn') ile bildirilir.
import './ui/styles/index.css';
import { version } from '../package.json';
import { config } from './config.js';
import { selectPlatform } from './platform/index.js';
import { operators } from './operators/registry.js';
import { createStore, getModel, referencedAssetIds } from './core/graph/index.js';
import { assetError } from './core/assets/index.js';
import { createAutosave } from './core/project/autosave.js';
import { serialize, parse } from './core/project/file.js';
import { createRenderer, createBridge } from './core/render/index.js';
import { createAudioInput, audioView } from './core/inputs/audio.js';
import { createDirtyTracker, contentFingerprint } from './core/project/dirty.js';
import { mountApp } from './ui/app.js';
import { createScenePanel } from './ui/panels/scene.js';
import { createSignalsPanel } from './ui/panels/signals.js';
import { createInspectorPanel } from './ui/panels/inspector.js';
import { createSelection } from './ui/selection.js';
import { createImportController } from './ui/import.js';
import { bindShortcuts, MENU_SHORTCUTS } from './ui/shortcuts.js';

const html = document.documentElement;

/**
 * Test kancaları: `?test=1` VE derleme sabiti `__STUDIO_TEST_HOOKS__` (vite.config.js; `--mode paket`'te false → kanca
 * kodu derlemeye hiç girmez, K18). Paketli sürümde başlangıç adresi de sabit `studio://app/index.html` (sorgusuz).
 */
const testHooks = __STUDIO_TEST_HOOKS__ && new URLSearchParams(location.search).get(config.test.query) === '1';

async function boot() {
  const platform = selectPlatform();
  html.dataset.studioPlatform = platform.kind;

  const store = createStore({ registry: operators, config });
  const fileOpts = { registry: store.registry, config };
  const autosave = createAutosave({ store, platform, config });
  await autosave.restore();
  platform.onBeforeClose(() => autosave.flush());

  let r = null; // renderer (hazır olunca)
  let app = null; // arayüz çerçevesi (mountApp; hazır olunca)
  let tracker = null; // kaydedilmemiş değişiklik takibi (hazır olunca)
  const projectorView = () => r?.projector ?? null;
  const status = (msg, level) => app?.status(msg, level);

  // ---- Varlıklar (ADR-0020) ----
  const graphModel = getModel(operators, config); // store ile aynı (önbellekli) model: başvurulan varlık kümesi

  /** Proje yüklenince önceki projenin varlık URL'leri bırakılır (tarayıcı: blob URL; Electron'da işlem yok). */
  const releaseAllAssets = () => {
    try {
      platform.assets?.releaseAll?.();
    } catch (err) {
      console.warn('[studio] varlık URL\'leri bırakılamadı:', err);
    }
  };

  /**
   * Yüklenen projenin başvurduğu ama depoda olmayan varlıklar (ADR-0020 §10): tek notify('warn'). Proje reddedilmez.
   * @returns {Promise<number>} eksik sayısı
   */
  async function warnMissingAssets(state = store.state) {
    const ids = [...referencedAssetIds(state.order.map((id) => state.nodes[id]), state.assets, graphModel)];
    if (ids.length === 0 || typeof platform.assets?.has !== 'function') return 0;
    let present;
    try {
      present = new Set(await platform.assets.has(ids));
    } catch (err) {
      console.warn('[studio] varlık deposu sorgulanamadı:', err);
      return 0;
    }
    const missing = ids.filter((id) => !present.has(id));
    if (missing.length === 0) return 0;
    const first = state.assets[missing[0]];
    let msg = assetError('missing-load', { kind: first.kind, name: first.name, size: first.bytes }, config.assets).message;
    if (missing.length > 1) msg += ` ve ${missing.length - 1} varlık daha`;
    platform.notify('warn', msg);
    status(msg, 'warn');
    return missing.length;
  }

  const notifyError = (prefix, err) => {
    const msg = `${prefix}: ${err?.message ?? err}`;
    status(msg, 'error');
    platform.notify('error', msg);
    return { ok: false, error: { message: msg } };
  };

  /**
   * Yeni/Aç öncesi kaydedilmemiş değişiklik onayı (K14). Temizse sorulmaz. save → kaydedilir (başarısız/iptal → dur),
   * discard → devam, cancel → dur.
   * @returns {Promise<boolean>} devam edilsin mi
   */
  async function confirmDiscard() {
    if (!tracker?.check()) return true;
    let choice;
    try {
      choice = await platform.confirmUnsaved({ name: store.state.meta.name });
    } catch (err) {
      notifyError('Onay sorulamadı', err);
      return false;
    }
    if (choice === 'discard') return true;
    if (choice === 'save') return (await save(false)).ok === true;
    return false;
  }

  // Kullanıcı komutları: menü (Electron), kısayol, panel düğmeleri ve e2e aynı yolu kullanır.
  const commands = {
    async undo() {
      return store.undo();
    },
    async redo() {
      return store.redo();
    },
    async newProject() {
      if (!(await confirmDiscard())) return { ok: false, canceled: true };
      try {
        await platform.project.reset?.();
        store.load(store.emptyState());
        releaseAllAssets(); // eski düğümler load'da eşzamanlı bırakıldı; yeni URL istekleri sonraki mikro görevde
        tracker?.markClean();
        status('Yeni proje');
        return { ok: true };
      } catch (err) {
        return notifyError('Yeni proje açılamadı', err);
      }
    },
    async openProject() {
      if (!(await confirmDiscard())) return { ok: false, canceled: true };
      let picked;
      try {
        picked = await platform.project.open();
      } catch (err) {
        return notifyError('Proje açılamadı', err);
      }
      if (!picked) return { ok: false, canceled: true };
      const p = parse(picked.text, fileOpts);
      if (!p.ok) return notifyError('Proje açılamadı', p.error);
      const loaded = store.load(p.state);
      if (!loaded.ok) return notifyError('Proje açılamadı', loaded.error);
      releaseAllAssets();
      tracker?.markClean();
      // Yalnız yükleme başarılıysa dosya "mevcut proje" olur; yoksa sonraki Kaydet önceki dosyaya/diyaloğa gider.
      try {
        await platform.project.opened?.(picked);
      } catch (err) {
        console.warn('[studio] açılan dosya mevcut proje yapılamadı (Kaydet diyalog açar):', err);
      }
      if (p.warnings.length) {
        platform.notify('warn', `Proje ${p.warnings.length} uyarıyla açıldı: ${p.warnings[0].message}`);
        status(`Açıldı (${p.warnings.length} uyarı): ${picked.name}`, 'warn');
      } else status(`Açıldı: ${picked.name}`);
      const missingAssets = await warnMissingAssets();
      return { ok: true, name: picked.name, warnings: p.warnings.length, missingAssets };
    },
    saveProject: () => save(false),
    saveProjectAs: () => save(true),
    /** Görünüm › Düzeni sıfırla (Electron menüsü): varsayılan dock düzeni. */
    async resetLayout() {
      return app ? app.resetLayout() : { ok: false };
    },
  };

  async function save(as) {
    try {
      const state = store.state;
      const text = serialize(state, fileOpts);
      const res = await platform.project.save(text, { as, suggestedName: state.meta.name });
      if (!res) return { ok: false, canceled: true };
      tracker?.markClean(state);
      status(`Kaydedildi: ${res.name}`);
      return { ok: true, name: res.name };
    } catch (err) {
      return notifyError('Kaydedilemedi', err);
    }
  }

  // Ses sağlayıcısı (ADR-0019 §3): kaynak kullanıcı eylemiyle seçilir, kendiliğinden başlamaz.
  // measure: update süresi yalnız test kancası açıkken ölçülür (studio.test.audioUpdateMs).
  const audio = createAudioInput({ config, notify: (level, msg) => platform.notify(level, msg), measure: testHooks });

  window.addEventListener('pagehide', () => void audio.dispose()); // iz ve AudioContext bırakılır

  // Önizleme canvas'ı: renderer'a verilir, Viewport paneline (onizleme) yerleşir (panel taşınınca aynı canvas yaşar).
  const canvas = document.createElement('canvas');
  canvas.id = 'preview';
  r = await createRenderer({
    canvas,
    config,
    test: testHooks,
    // Çekirdek platformu içe aktarmaz (ADR-0016 §2): URL çözücüsü buradan enjekte edilir
    assets: {
      resolveUrl: (id) => platform.assets?.url?.(id) ?? null,
      releaseUrl: (id) => platform.assets?.release?.(id),
    },
  });

  /** İçe aktarma yüzü: platform.assets.import + başarıda r.refreshAssets([id]) (eksik düğüm yeniden yüklenir, K28). */
  const assetsApi = Object.freeze({
    // (özellik sözdizimi: kısa yöntem `import(` yapı testinde dinamik içe aktarma sanılır)
    import: async (file, opts = {}) => {
      if (typeof platform.assets?.import !== 'function') throw new Error('Bu platformda varlık içe aktarma yok');
      const meta = await platform.assets.import(file, opts);
      try {
        r.refreshAssets([meta.id]);
      } catch (err) {
        console.warn('[studio] varlık yenilenemedi:', err);
      }
      return meta;
    },
  });
  const bridge = createBridge({
    store,
    registry: store.registry,
    scene: r.scene,
    context: r.context,
    config,
    // Operatörlere salt okunur cephe (ADR-0019 §3): status, source, frame(); kaynak denetimi yok.
    inputs: { audio: audioView(audio) },
  });
  // Kare sırası (ADR-0019 §1): ses öznitelikleri → köprü (sinyaller → nesneler) → render (renderer içinde)
  r.start((frame) => {
    audio.update(frame);
    bridge.update(frame);
  });

  // Seçim main'de kurulur: içe aktarma denetleyicisi (bırakılan son nesneyi seçer) ve paneller aynı seçimi paylaşır.
  const selection = createSelection({ store });
  const importer = createImportController({
    store,
    platform: { notify: (level, msg) => platform.notify(level, msg), assets: assetsApi },
    selection,
    config,
  });
  const assetsView = r.assetsView;

  // Bırakma alanı dışına düşen dosya sayfayı dosyaya yönlendirmesin (Electron/tarayıcı varsayılanı); alan kendi
  // olayını işler (defaultPrevented), dışarıda bırakma etkisizdir. Yalnız dosya sürüklemesi (dockview sekmeleri değil).
  const isFileDrag = (e) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  for (const type of ['dragover', 'drop']) {
    window.addEventListener(type, (e) => {
      if (e.defaultPrevented || !isFileDrag(e)) return;
      e.preventDefault();
      if (type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'none';
    });
  }

  // Arayüz (Sahne görünümü A; ADR-0015). signals: köprünün salt okunur görünümü (paneller; test kancası değil).
  app = mountApp({
    root: document.getElementById('app'),
    store,
    config,
    commands,
    platform,
    signals: Object.freeze({ resolved: (id) => bridge.resolved(id), outputs: (id) => bridge.outputs(id) }),
    canvas,
    render: r,
    projector: projectorView,
    audio,
    selection,
    panels: {
      sahne: (d) => createScenePanel({ ...d, assetsView, importer }),
      sinyaller: createSignalsPanel,
      inspector: (d) => createInspectorPanel({ ...d, assetsView, importer }),
    },
  });
  window.addEventListener('pagehide', () => importer.dispose());

  // Kaydedilmemiş değişiklik (K14): temel boş proje (otomatik kayıttan dönen, hiç kaydedilmemiş iş kirli sayılır);
  // Kaydet/Aç/Yeni temeli günceller. Bayrak üst çubukta "•" ve macOS pencere noktası.
  tracker = createDirtyTracker({
    store,
    fingerprint: contentFingerprint((s) => serialize(s, fileOpts)),
    delayMs: config.autosave.delayMs,
    baseline: store.emptyState(),
    onChange: (d) => {
      app.setDirty(d);
      platform.setDirty(d);
    },
  });
  tracker.check();

  // Kısayollar: Electron'da Dosya/Düzen menü hızlandırıcıları aynı komutları çağırır (MENU_SHORTCUTS sayfada
  // bağlanmaz); Delete/F2/Esc menüde yok, her iki platformda sayfa dinler.
  bindShortcuts({
    target: window,
    skip: platform.kind === 'browser' ? [] : MENU_SHORTCUTS,
    commands: {
      ...commands,
      deleteSelection() {
        const id = selection.get();
        if (!id || !store.state.nodes[id]) return;
        const res = store.dispatch({ type: 'node.remove', id });
        if (!res.ok) platform.notify('warn', `Silinemedi: ${res.error.message}`);
      },
      renameSelection() {
        const id = selection.get();
        if (id && store.state.nodes[id]) app.panel('sahne')?.startRename?.(id);
      },
      clearSelection() {
        if (selection.get() !== null) selection.set(null);
      },
    },
  });

  const storeView = Object.freeze({
    get state() {
      return store.state;
    },
    get canUndo() {
      return store.canUndo;
    },
    get canRedo() {
      return store.canRedo;
    },
    get history() {
      return store.history;
    },
    registry: store.registry,
    dispatch: (cmd, opts) => store.dispatch(cmd, opts),
    undo: () => store.undo(),
    redo: () => store.redo(),
    load: (state) => store.load(state),
    subscribe: (fn) => store.subscribe(fn),
    emptyState: (opts) => store.emptyState(opts),
  });

  const studio = {
    version,
    platform: platform.kind,
    store: storeView,
    inputs: Object.freeze({
      audio: Object.freeze({
        useMic: () => audio.useMic(),
        useFile: (data) => audio.useFile(data),
        stop: () => audio.stop(),
        get status() {
          return audio.status;
        },
        get source() {
          return audio.source;
        },
        get bpm() {
          return audio.bpm;
        },
        get bpmStatus() {
          return audio.bpmStatus;
        },
        get error() {
          return audio.error;
        },
      }),
    }),
    commands: Object.freeze(commands),
    assets: Object.freeze({
      import: (file, opts = {}) => assetsApi.import(file, opts),
      status: (nodeId) => assetsView.status(nodeId),
    }),
    projector: Object.freeze({
      open: () => r.projector.open(),
      close: () => r.projector.close(),
      get connected() {
        return r.projector.connected;
      },
      get message() {
        return r.projector.message;
      },
    }),
  };
  if (__STUDIO_TEST_HOOKS__ && testHooks) {
    const { installTestHooks } = await import('./testHooks.js');
    const ui = {
      selection: () => app.selection.get(),
      stats: () => app.stats(),
      layout: () => app.layout(),
    };
    const hooks = installTestHooks({ store, renderer: r, bridge, audio, ui });
    if (hooks) studio.test = hooks;
  }
  Object.defineProperty(window, 'studio', { value: Object.freeze(studio), enumerable: true });

  html.dataset.studioBackend = r.backend;
  html.dataset.studioReady = '1';

  // Otomatik kayıttan geri yüklenen projenin eksik varlıkları (açılışı bekletmez)
  void warnMissingAssets();
}

boot().catch((err) => {
  const msg = err?.message ?? String(err);
  html.dataset.studioError = msg;
  console.error('[studio] açılış hatası:', err);
  const app = document.getElementById('app');
  if (app) {
    const p = document.createElement('p');
    p.className = 'boot-error';
    p.textContent = `Açılamadı: ${msg}`;
    app.append(p);
  }
});
