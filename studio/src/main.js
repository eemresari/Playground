// main.js: kontrol penceresinin girişi (F5 T7). Sıra:
//   platform → store (operatör kaydı) → otomatik kayıt geri yükleme → kabuk (canvas) → renderer + köprü + güvenlik
//   → kısayollar (yalnız tarayıcı) → window.studio → dataset.studioReady = '1', studioBackend.
// Hata olursa dataset.studioError (Electron --smoke ve e2e bunu okur), kabukta ve platform.notify ile bildirim.
//
// window.studio (ADR-0016 §3; kabuk menüsü electron/config.js `studioApi`, e2e test/e2e/e2e.config.js `studioApi`):
//   { version, platform: 'browser'|'electron',
//     store: { state, canUndo, canRedo, history, registry, dispatch, undo, redo, load, subscribe, emptyState },
//     commands: { undo, redo, newProject, openProject, saveProject, saveProjectAs },   // Promise döner
//     projector: { open, close, connected (değer), message (değer) },
//     inputs: { audio: { useMic, useFile(ArrayBuffer|Blob|File), stop (Promise döner),
//               status, source, bpm, bpmStatus, error (değer) } },                    // ADR-0019 §3
//     test?: { dispatch, state (değer), readOutput, setFace, faceDim, node, frames,
//              resolved(id), outputs(id), signalStats(), audioFrame(), audioUpdateMs() } } // yalnız ?test=1
import { version } from '../package.json';
import { config } from './config.js';
import { selectPlatform } from './platform/index.js';
import { operators } from './operators/registry.js';
import { createStore } from './core/graph/index.js';
import { createAutosave } from './core/project/autosave.js';
import { serialize, parse } from './core/project/file.js';
import { createRenderer, createBridge } from './core/render/index.js';
import { createAudioInput, audioView } from './core/inputs/audio.js';
import { createShell } from './ui/shell.js';
import { bindShortcuts } from './ui/shortcuts.js';

const html = document.documentElement;

/**
 * Test kancaları: `?test=1`. Paketli sürümde başlangıç adresi sabit `studio://app/index.html` (sorgusuz) ve kabuk
 * gezinmeyi uygulama origin'iyle sınırlar; bu yüzden paketli sürüme sorgu ulaşmaz (ADR-0016 §3).
 */
const testHooks = new URLSearchParams(location.search).get(config.test.query) === '1';

async function boot() {
  const platform = selectPlatform();
  html.dataset.studioPlatform = platform.kind;

  const store = createStore({ registry: operators, config });
  const fileOpts = { registry: store.registry, config };
  const autosave = createAutosave({ store, platform, config });
  await autosave.restore();
  platform.onBeforeClose(() => autosave.flush());

  let r = null; // renderer (hazır olunca)
  const projectorView = () => r?.projector ?? null;

  const notifyError = (prefix, err) => {
    const msg = `${prefix}: ${err?.message ?? err}`;
    shell.status(msg, 'error');
    platform.notify('error', msg);
    return { ok: false, error: { message: msg } };
  };

  // Kullanıcı komutları: menü (Electron), kısayol (tarayıcı), kabuk düğmeleri ve e2e aynı yolu kullanır.
  const commands = {
    async undo() {
      return store.undo();
    },
    async redo() {
      return store.redo();
    },
    async newProject() {
      try {
        await platform.project.reset?.();
        store.load(store.emptyState());
        shell.status('Yeni proje');
        return { ok: true };
      } catch (err) {
        return notifyError('Yeni proje açılamadı', err);
      }
    },
    async openProject() {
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
      // Yalnız yükleme başarılıysa dosya "mevcut proje" olur; yoksa sonraki Kaydet önceki dosyaya/diyaloğa gider.
      try {
        await platform.project.opened?.(picked);
      } catch (err) {
        console.warn('[studio] açılan dosya mevcut proje yapılamadı (Kaydet diyalog açar):', err);
      }
      if (p.warnings.length) {
        platform.notify('warn', `Proje ${p.warnings.length} uyarıyla açıldı: ${p.warnings[0].message}`);
        shell.status(`Açıldı (${p.warnings.length} uyarı): ${picked.name}`, 'warn');
      } else shell.status(`Açıldı: ${picked.name}`);
      return { ok: true, name: picked.name, warnings: p.warnings.length };
    },
    saveProject: () => save(false),
    saveProjectAs: () => save(true),
  };

  async function save(as) {
    try {
      const text = serialize(store.state, fileOpts);
      const res = await platform.project.save(text, { as, suggestedName: store.state.meta.name });
      if (!res) return { ok: false, canceled: true };
      shell.status(`Kaydedildi: ${res.name}`);
      return { ok: true, name: res.name };
    } catch (err) {
      return notifyError('Kaydedilemedi', err);
    }
  }

  // Ses sağlayıcısı (ADR-0019 §3): kaynak kullanıcı eylemiyle seçilir, kendiliğinden başlamaz.
  // measure: update süresi yalnız test kancası açıkken ölçülür (studio.test.audioUpdateMs).
  const audio = createAudioInput({ config, notify: (level, msg) => platform.notify(level, msg), measure: testHooks });

  window.addEventListener('pagehide', () => void audio.dispose()); // iz ve AudioContext bırakılır
  const shell = createShell({ root: document.getElementById('app'), store, config, commands, projector: projectorView, audio });

  r = await createRenderer({ canvas: shell.canvas, config, test: testHooks });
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
  shell.refresh();

  // Electron'da menü hızlandırıcıları aynı komutları çağırır; sayfada da bağlamak çift tetiklerdi.
  if (platform.kind === 'browser') bindShortcuts({ target: window, commands });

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
  if (testHooks && r.test) {
    studio.test = Object.freeze({
      dispatch: (cmd, opts) => store.dispatch(cmd, opts),
      get state() {
        return store.state;
      },
      readOutput: (which) => r.test.readOutput(which),
      setFace: (e) => r.test.setFace(e),
      faceDim: () => r.test.faceDim(),
      /** Köprüdeki düğüm durumu (teşhis): { status, error } | null. */
      node: (id) => {
        const e = bridge.get(id);
        return e ? { status: e.status, error: e.error ? String(e.error?.message ?? e.error) : null } : null;
      },
      get frames() {
        return r.frames;
      },
      /** Düğümün çözülmüş (bağlama uygulanmış, donmuş) parametreleri ya da null; taban için `state`. */
      resolved: (id) => bridge.resolved(id),
      /** Sinyal düğümünün bu kareki çıkışları ya da null. */
      outputs: (id) => bridge.outputs(id),
      /** { updateMs, orderBuilds, budgetMs, signalOrder } */
      signalStats: () => ({ ...bridge.stats(), signalOrder: [...bridge.signalOrder()] }),
      /** Ses sağlayıcısının son kare öznitelikleri ya da null. */
      audioFrame: () => audio.frame(),
      /** Ses sağlayıcısı update() süresi, son config.inputs.audio.statsWindow karenin p95'i (ms). */
      audioUpdateMs: () => audio.stats().p95Ms,
    });
  }
  Object.defineProperty(window, 'studio', { value: Object.freeze(studio), enumerable: true });

  html.dataset.studioBackend = r.backend;
  html.dataset.studioReady = '1';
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
