// main.js: kontrol penceresinin girişi (F5 T7, F6 T6). Sıra:
//   stil → platform → store (operatör kaydı) → otomatik kayıt geri yükleme → canvas → renderer + köprü + ses
//   → mountApp (dock, paneller, seçim, UI saati) → kirli durum takibi → kısayollar → window.studio
//   → test kancaları (yalnız `?test=1` ve paketsiz derleme) → dataset.studioReady = '1', studioBackend.
// Hata olursa dataset.studioError (Electron --smoke ve e2e bunu okur), #app'te ve konsolda bildirim.
//
// window.studio (ADR-0016 §3; kabuk menüsü electron/config.js `studioApi`, e2e test/e2e/e2e.config.js `studioApi`):
//   { version, platform: 'browser'|'electron',
//     store: { state, canUndo, canRedo, history, registry, dispatch, undo, redo, load, subscribe, emptyState },
//     commands: { undo, redo, newProject(opts?: { tur, items }), showStart, openProject, openRecent(path), saveProject, saveProjectAs, resetLayout },  // Promise döner
//     projector: { open, close, connected (değer), message (değer) },
//     inputs: { audio: { useMic, useFile(ArrayBuffer|Blob|File), stop (Promise döner),
//               status, source, bpm, bpmStatus, error (değer) } },                    // ADR-0019 §3
//     inputs.camera: { start(deviceId?) → Promise<{ ok, status, ... }>, stop, status ('off'|'starting'|'running'|'denied'|'error'),
//               devices() → Promise<[{ deviceId, label }]>, error (değer) },               // ADR-0021 §1; kendiliğinden açılmaz
//     inputs.lyrics (operatör cephesi, needs 'lyrics'): { status, frame(), use(id, on) } (ADR-0041)
//     inputs.vision: { status, stats() },                                                  // salt okunur (ADR-0021 §2, ADR-0024)
//     calibration: { status (değer), load, save, reset, setPoints(proj, cam, camSize?), nudge(dx, dy, ds, big),
//               runAuto, measureLatency (Promise), cancel, export() → metin, import(metin) → sonuç },   // ADR-0023
//     blackout: { get, set(on), toggle → boolean; subscribe(fn(on)) → unsubscribe },   // F9 T35; commands.toggleBlackout() → boolean
//     commands.trigger(nodeId) / reset(nodeId): Promise<boolean> (beden efektleri; köprü trigger/reset);
//       commands.canTrigger(nodeId) / canReset(nodeId): boolean (eşzamanlı, F8b2)
//     assets: { import(file, { accept?, onProgress? }) → Promise<{ id, kind, name, mime, bytes }> (ret: AssetError
//               { code, message }); yalnız depoya alır, graph'a yazmaz (çağıran asset.register + setParam gönderir),
//               status(nodeId) → { state, id, code?, message? } | null },              // ADR-0020, F6b §0.3/4, S5
//     test?: src/testHooks.js (yalnız ?test=1 ve paketsiz derleme; `ui: { selection, stats, layout }`,
//            `assets: { stats, videoInfo }`, `vision: { setSyntheticBody, maskStats, faceEllipse, frameAge, layers }`,
//            `preview: { view, setView, mirror }`, `overlay: { stats }` (F8b1),
//            `operators: { verify }` dahil) }
//
// Vision hattı (F8; ADR-0021..0024): kamera (kendiliğinden açılmaz) → vision (worker) → maske/kenar alanı → gövde katmanı. Kare sırası:
// audio.update → vision.update (yalnız yaşam döngüsü; F21b: sonuçlar onmessage'da) → (sentetik tik) → body.update → bridge.update; yüz koruma kaynağı (faceSource) renderer'a verilir ve
// güvenlik bileşimi her karede BİR kez ilerletir (main `current()` çağırmaz). Kalibrasyon kaydı settings `studyo.kurulum` (proje dışı).
//
// Varlıklar (ADR-0020, F6b T16): renderer URL'yi platform.assets.url/release'ten alır; başarılı her içe aktarmadan
// sonra r.refreshAssets([id]) (eksik varlık kendiliğinden çözülür, K28); proje yüklenince (Aç, Yeni) platform
// releaseAll; yüklenen projenin (Aç, otomatik kayıt geri yükleme) eksik varlıkları tek notify('warn') ile bildirilir.
import './ui/styles/index.css';
import { version } from '../package.json';
import { config } from './config.js';
import { selectPlatform } from './platform/index.js';
import { bindUnloadGuard } from './platform/browser.js';
import { operators } from './operators/registry.js';
import { createStore, getModel, referencedAssetIds } from './core/graph/index.js';
import { assetError } from './core/assets/index.js';
import { createAutosave } from './core/project/autosave.js';
import { needsLazyCreate, shouldAdopt, newProjectName, needsRename } from './core/project/library-flow.js';
import { buildStarterState, PROJECT_TYPES, STARTER_ITEMS, derivedInputs, isMixed } from './core/project/templates.js';
import { createGiris } from './ui/giris/giris.js';
import { sanitizeName } from './ui/outliner-model.js';
import { serialize, parse } from './core/project/file.js';
import { createRenderer, createBridge } from './core/render/index.js';
import { createAudioInput, audioView } from './core/inputs/audio.js';
import { createAudioDevicesModel } from './ui/audio-devices-model.js';
import { createCameraInput } from './core/inputs/camera.js';
import { createLyricsInput, lyricsView, unsupportedHost } from './core/inputs/lyrics.js';
import { createVision, releaseMask } from './core/inputs/vision.js';
import { createMask } from './core/inputs/mask.js';
import { createDistance } from './core/inputs/distance.js';
import { faceEllipseFromLandmarks } from './core/inputs/face.js';
import { createCalibration } from './core/calib/calibration.js';
import { createCalibrationService } from './core/calib/service.js';
import { readSetup } from './core/calib/setup.js';
import { createVisionFaceSource } from './core/render/faceSource.js';
import { createDirtyTracker, contentFingerprint } from './core/project/dirty.js';
import { createFileAutosave } from './core/project/file-autosave.js';
import { mountApp } from './ui/app.js';
import { createScenePanel } from './ui/panels/scene.js';
import { createViewportPanel } from './ui/panels/viewport.js';
import { createDropRouter, LIVE_DROP_MESSAGE } from './ui/dnd.js';
import { dropParams } from './ui/edit/edit-model.js';
import { strayDropVerdict, splitDropFiles } from './ui/dnd-model.js';
import { createSignalsPanel } from './ui/panels/signals.js';
import { createInspectorPanel } from './ui/panels/inspector.js';
import { createSelection } from './ui/selection.js';
import { createImportController } from './ui/import.js';
import { bindShortcuts, deletedMessage, hasOpenDialog, hasOpenMenu, hasTextSelection, MENU_SHORTCUTS } from './ui/shortcuts.js';
import { clipboardSession, clipboardMessage } from './ui/clipboard-session.js';
import { copyNodes, pasteOffset } from './core/graph/index.js';
import { createVisionModel } from './ui/vision-model.js';
import { createTestPatternHolder } from './ui/surface-model.js';
import { createOverlay } from './ui/overlay/overlay.js';
import { createSetupModel } from './ui/setup-model.js';
import { createSetupWizard } from './ui/setup/wizard.js';

const html = document.documentElement;

/**
 * Test kancaları: `?test=1` VE derleme sabiti `__STUDIO_TEST_HOOKS__` (vite.config.js; `--mode paket`'te false → kanca
 * kodu derlemeye hiç girmez, K18). Paketli sürümde başlangıç adresi de sabit `studio://app/index.html` (sorgusuz).
 */
const testHooks = __STUDIO_TEST_HOOKS__ && new URLSearchParams(location.search).get(config.test.query) === '1';

/** Kamera <video>'su: gizli ama DOM'da (kopuk öğede requestVideoFrameCallback güvenilmez; stil config.inputs.camera.videoStyle). */
function createCameraVideo() {
  const v = document.createElement('video');
  v.setAttribute('aria-hidden', 'true');
  v.dataset.studioCamera = '1';
  v.style.cssText = config.inputs.camera.videoStyle;
  document.body.append(v);
  return v;
}

async function boot() {
  const platform = selectPlatform();
  html.dataset.studioPlatform = platform.kind;

  const store = createStore({ registry: operators, config });
  const fileOpts = { registry: store.registry, config };
  const autosave = createAutosave({ store, platform, config });
  const restoredInfo = await autosave.restore();
  platform.onBeforeClose(() => autosave.flush());

  // Otomatik kayıt bağı (ADR-0036): yalnız kurtarma yuvası geri yüklendiyse bağlı proje dosyası mevcut proje olur;
  // dosyanın durumu izleyicinin temeli olur (yuva = dosya ise açılışta temiz). Tarayıcıda `link` yok, eski davranış.
  let linkBaseline = null;
  // Tembel yaratma (F16, ADR-0039 karar 4): dosyasız boş proje ilk değişiklikte kütüphanede dosya yaratır (fileAutosave.write).
  let lazyCreate = false;
  let externalNotice = null; // dosya dışarıda değişmişse açılışta gösterilecek ileti (app kurulunca status'a da yazılır)
  if (platform.project?.link) {
    try {
      if (restoredInfo?.restored) {
        const link = await platform.project.link();
        const lost = link?.lost === true; // bağ vardı ama dosya yok: yeniden yaratma yok (ADR-0036)
        if (link && !lost) {
          const p = parse(link.text, fileOpts);
          if (p.ok) {
            linkBaseline = p.state;
            // Dosya yuvadan yeni (dışarıda değişmiş) ve içerik farklıysa dosyadaki hali yükle: yuva eski kalır, dosya ezilmesin.
            // Geçmiş boş (store.load sıfırlar), temel = dosya (temiz); touch() çağrılmaz. Yuva yazımı otomatik kayıt tarafından yapılır.
            if (link.newer === true && serialize(p.state, fileOpts) !== serialize(store.state, fileOpts)) {
              const loaded = store.load(p.state);
              if (loaded.ok) externalNotice = 'Proje dosyası dışarıda değişmiş; dosyadaki hali açıldı.';
              else {
                linkBaseline = null;
                await platform.project.reset?.(); // dosya yüklenemedi: bağ düşer, yuva dosyayı ezmesin
                platform.notify('warn', 'Proje dosyası dışarıda değişmiş ama açılamadı; otomatik dosya kaydı kapalı. Kaydet ile yeni yer seç.');
              }
            }
          } else {
            await platform.project.reset?.(); // dosya ayrıştırılamıyor: bağ düşer (bugünkü davranış)
            platform.notify('warn', 'Bağlı proje dosyası okunamadı; otomatik dosya kaydı kapalı. Kaydet ile yeni yer seç.');
          }
        } else if (shouldAdopt({ restored: true, linked: false, lost, orderLength: store.state.order.length })) {
          // Geçiş (F16 T5): v0.27'den kalan dosyasız iş kütüphanede dosyaya bağlanır; yuva = dosya olduğundan temiz başlar.
          try {
            const created = await platform.project.create?.(serialize(store.state, fileOpts), { suggestedName: store.state.meta.name });
            if (created) linkBaseline = store.state;
          } catch (err) {
            console.warn('[studio] dosyasız proje kütüphaneye alınamadı:', err);
            platform.notify('warn', 'Proje kütüphane klasörüne kaydedilemedi; çalışma yalnız kurtarma yuvasında. Kaydet ile yeni yer seç.');
          }
        } else if (lost) {
          platform.notify('warn', 'Proje dosyası bulunamadı; proje dosyasız açıldı. Kaydet ile yeni yer seç.');
        } else if (store.state.order.length === 0) {
          lazyCreate = true; // boş yuva: dosya ilk değişiklikte yaratılır
        }
      } else {
        await platform.project.reset?.(); // yuva yok: eski bağ yok sayılır
        lazyCreate = true;
      }
    } catch (err) {
      console.warn('[studio] otomatik kayıt bağı kurulamadı:', err);
    }
  }

  let r = null; // renderer (hazır olunca)
  let bridge = null; // graph → render köprüsü (hazır olunca)
  let app = null; // arayüz çerçevesi (mountApp; hazır olunca)
  let tracker = null; // kaydedilmemiş değişiklik takibi (hazır olunca)
  let fileAutosave = null; // dosyası olan projeye otomatik yazım (yalnız Electron; tracker sonrası)
  // Ad değişimi → dosya yeniden adlandırma (F16 T3, ADR-0039 karar 8): `syncedName` dosya adıyla uyumlu bilinen ad;
  // `projectGen` proje değişince artar (bekleyen/uçuştaki yeniden adlandırma yeni projenin dosyasına işlenmesin).
  let syncedName = store.state.meta.name;
  let renameTimer = null;
  let projectGen = 0;
  /** Proje yüklendi/kuruldu (store.load sonrası, eşzamanlı çağrılır): yükleme kaynaklı ad değişimi rename tetiklemez. */
  const noteProjectLoaded = () => {
    projectGen++;
    if (renameTimer !== null) clearTimeout(renameTimer);
    renameTimer = null;
    syncedName = store.state.meta.name;
  };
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
    try {
      await fileAutosave?.flush(); // dosyalı projede <2 sn önceki düzenleme "Kaydet?" sordurmasın
    } catch (err) {
      console.warn('[studio] onay öncesi dosya yazımı tamamlanamadı:', err);
    }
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

  /**
   * Aç akışı (dosya diyaloğu ya da son projeler): onay → seç → ayrıştır → yükle → "mevcut proje" (K14). `pick` seçilen
   * `{ name, text, token }` ya da iptalde null döner. `unlink`: açılan dosya "mevcut proje" olmaz, bağ düşer (bırakma).
   */
  async function openFlow(pick, { unlink = false } = {}) {
    if (!(await confirmDiscard())) return { ok: false, canceled: true };
    let picked;
    try {
      picked = await pick();
    } catch (err) {
      return notifyError('Proje açılamadı', err);
    }
    if (!picked) return { ok: false, canceled: true };
    const p = parse(picked.text, fileOpts);
    if (!p.ok) return notifyError('Proje açılamadı', p.error);
    fileAutosave?.cancel(); // eski projenin bekleyen/uçuştaki yazımı yeni projenin temelini bozmasın
    if (unlink) {
      // Bırakma: bağ yüklemeden ÖNCE düşer (yükleme ile bağ düşmesi arasında eski dosyaya yazım olmasın). Ayrıştırma
      // yukarıda başarılı olduğundan yükleme hatası pratikte yoktur; olursa eski proje açık kalır ama dosya bağı kaybolur
      // (Kaydet diyalog açar): veri kaybı değil, kabul edildi. newProject/Aç'ta tersi: bağ yükleme başarılıysa değişir.
      try {
        await platform.project.reset?.();
      } catch (err) {
        console.warn('[studio] son kayıt yolu unutulamadı:', err);
      }
    }
    const loaded = store.load(p.state);
    if (!loaded.ok) return notifyError('Proje açılamadı', loaded.error);
    releaseAllAssets();
    noteProjectLoaded();
    lazyCreate = false; // açılan proje dosyalı (ya da bırakılan: dosyasız ama yeni dosya yaratılmaz)
    tracker?.markClean();
    // Yalnız yükleme başarılıysa dosya "mevcut proje" olur; yoksa sonraki Kaydet önceki dosyaya/diyaloğa gider.
    if (!unlink) {
      try {
        await platform.project.opened?.(picked);
      } catch (err) {
        console.warn('[studio] açılan dosya mevcut proje yapılamadı (Kaydet diyalog açar):', err);
      }
    }
    if (p.warnings.length) {
      platform.notify('warn', `Proje ${p.warnings.length} uyarıyla açıldı: ${p.warnings[0].message}`);
      status(`Açıldı (${p.warnings.length} uyarı): ${picked.name}`, 'warn');
    } else status(`Açıldı: ${picked.name}`);
    if (giris?.isOpen) giris.close(); // menü (⌘O) giriş ekranı açıkken proje açtıysa ekran arkada kalmasın
    const missingAssets = await warnMissingAssets();
    return { ok: true, name: picked.name, warnings: p.warnings.length, missingAssets };
  }

  /**
   * Bırakılan `.studyo` (F14c C5a): içerik `File.text()` ile okunur (yol yok; ADR-0016 §3, ADR-0020 §2). Açık dialog (Kurulum,
   * Ayarlar, palet) varken yok sayılır; giriş ekranı istisnadır (openFlow kapatır). Bozuk dosya onay sorulmadan reddedilir.
   * Bırakılan dosya "mevcut proje" olmaz: Electron'da son kayıt yolu unutulur (Kaydet önceki dosyanın üstüne yazmasın).
   */
  let droppedOpening = false; // art arda iki bırakma iki openFlow başlatmasın (F14c1 inceleme)
  async function openDroppedProject(file) {
    if (droppedOpening) {
      status('Bir proje zaten açılıyor: bırakma yok sayıldı', 'warn');
      return { ok: false, ignored: true };
    }
    if (app?.workspace?.sceneMode) {
      // Canlı modda yanlış bırakma gösteriyi anında değiştirmesin (ADR-0026: canlı gösteri güvenliği)
      const msg = 'Canlı modda proje açılmaz: önce Sahne moduna dönün';
      status(msg, 'warn');
      platform.notify('warn', msg);
      return { ok: false, ignored: true };
    }
    droppedOpening = true;
    try {
      return await openDroppedProjectNow(file);
    } finally {
      droppedOpening = false;
    }
  }

  async function openDroppedProjectNow(file) {
    const blocking = Array.from(document.querySelectorAll('dialog[open]')).find((d) => d !== giris?.element);
    if (blocking) {
      const msg = 'Açık bir pencere var: proje bırakma yok sayıldı (önce pencereyi kapatın)';
      status(msg, 'warn');
      platform.notify('warn', msg);
      return { ok: false, ignored: true };
    }
    const ext = `.${config.project.extension}`;
    const rawName = file?.name ?? 'proje';
    const name = rawName.toLowerCase().endsWith(ext) ? rawName.slice(0, -ext.length) || 'proje' : rawName; // tarayıcı open() ile aynı: uzantısız
    if (!(file?.size <= config.project.maxBytes)) {
      return notifyError('Proje açılamadı', `${rawName} çok büyük (en fazla ${Math.round(config.project.maxBytes / 1_000_000)} MB)`);
    }
    let text;
    try {
      text = await file.text();
    } catch (err) {
      return notifyError('Proje okunamadı', err);
    }
    const pre = parse(text, fileOpts);
    if (!pre.ok) return notifyError('Proje açılamadı', pre.error);
    const r = await openFlow(async () => ({ name, text }), { unlink: true }); // bağ düşer: sonraki Kaydet önceki dosyanın üstüne yazmaz
    if (!r.ok) return r;
    if (platform.kind === 'electron' && !r.warnings) status(`Açıldı: ${name} (Farklı kaydet ile konumlandır)`);
    return r;
  }

  /** Giriş ekranı (ADR-0034): tembel kurulur, mountApp sonrası açılır. Son projeler platformdan alınır (hata → boş liste). */
  let giris = null;
  async function openStart() {
    giris ??= createGiris({
      document,
      types: PROJECT_TYPES,
      items: STARTER_ITEMS,
      derive: (ids) => derivedInputs(ids, store.registry),
      isMixed,
      nameMaxLength: config.project.nameMaxLength,
    });
    if (giris.isOpen) return;
    let recent = [];
    try {
      const list = await platform.project.recent?.();
      if (Array.isArray(list)) recent = list;
    } catch (err) {
      console.warn('[studio] son projeler okunamadı:', err);
    }
    const s = store.state;
    // Açık proje listede yoksa (henüz dosyası yok) ve boş değilse yolsuz sanal "açık" satır; tembel boş projede satır yok
    if (!recent.some((r) => r?.current) && s.order.length > 0) {
      recent = [{ name: s.meta.name, tur: s.meta.tur ?? 'bos', current: true, at: Date.now() }, ...recent];
    }
    giris.open({
      recent,
      kind: platform.kind,
      version,
      onStart: ({ tur, items, name }) => void commands.newProject({ tur, items, name }),
      onClose: () => {},
      onOpen: () => commands.openProject(),
      onOpenRecent: (path) => commands.openRecent(path),
    });
  }

  /** nodes.paste sonucu: seçimi ilk yeni düğüme geçirir, durum iletisini yazar. Boş/başarısız işlemde false. */
  function finishPaste(res, verb) {
    if (!res.ok) {
      status(`${verb === 'Çoğaltıldı' ? 'Çoğaltılamadı' : 'Yapıştırılamadı'}: ${res.error.message}`, 'warn');
      if (verb === 'Yapıştırıldı') clipboardSession.undoPaste();
      return false;
    }
    if (!res.ids?.length) {
      status(verb === 'Çoğaltıldı' ? 'Çoğaltılacak nesne kalmadı' : 'Yapıştırılacak nesne kalmadı', 'warn');
      if (verb === 'Yapıştırıldı') clipboardSession.undoPaste();
      return false;
    }
    selection.set(res.ids[0]);
    status(clipboardMessage(verb, store.state.nodes[res.ids[0]]?.name ?? '', res));
    return true;
  }

  // Kullanıcı komutları: menü (Electron), kısayol, panel düğmeleri ve e2e aynı yolu kullanır.
  const commands = {
    /** Karartma aç/kapat (F9 T35; oturum durumu: dirty/undo/proje yok). Eşzamanlı: yeni durumu (boolean) döndürür. */
    toggleBlackout() {
      return r.blackout.toggle();
    },
    /** Kapanışta ana süreç sorar: tracker gecikmesini beklemeden kesin kirli bayrağı (eşzamanlı hesap) döndürür. */
    async checkDirty() {
      // Dosyası olan projede bekleyen otomatik yazım önce biter (Canlı'da yazım durur, flush bir şey yapmaz).
      try {
        await fileAutosave?.flush();
      } catch (err) {
        console.warn('[studio] kapanışta dosya yazımı tamamlanamadı:', err);
      }
      return tracker?.check() ?? false;
    },
    async undo() {
      return store.undo();
    },
    async redo() {
      return store.redo();
    },
    // Kopyala / yapıştır / çoğalt (F19c C3, ADR-0043): kısayol, Electron menüsü (C5), sağ tık menüsü (C4) ve e2e aynı yolu kullanır.
    // Eşzamanlı; seçim yoksa, Canlı modda ya da diyalog açıkken sessizce hiçbir şey yapmaz. Pano modül düzeyinde (proje yüklemesinden etkilenmez).
    /** Seçili nesneyi panoya kopyalar (graph değişmez). Kopyalanırsa true. */
    copySelection() {
      if (app?.workspace?.sceneMode || hasOpenDialog() || hasOpenMenu()) return false;
      if (hasTextSelection()) return false; // seçili düz metin yerel kopyalanır (Electron menüsü de buna düşer)
      const id = selection.get();
      if (!id || !store.state.nodes[id]) {
        status('Önce bir nesne seçin', 'warn');
        return false;
      }
      const payload = copyNodes(store.state, [id], store.registry);
      if (!payload) {
        status('Bu nesne kopyalanamaz', 'warn');
        return false;
      }
      clipboardSession.set(payload);
      status(clipboardMessage('Kopyalandı', store.state.nodes[id].name));
      return true;
    },
    /** Panoyu yapıştırır: seçili düğümün hemen sonrasına (seçim yoksa sona), n. yapıştırmada ofset n katı; seçim yeni nesneye geçer. */
    pasteClipboard() {
      if (app?.workspace?.sceneMode || hasOpenDialog() || hasOpenMenu()) return false;
      const payload = clipboardSession.get();
      if (!payload) {
        status('Pano boş', 'warn');
        return false;
      }
      const sel = selection.get();
      const at = sel ? store.state.order.indexOf(sel) : -1;
      const n = clipboardSession.nextPaste();
      const res = store.dispatch({ type: 'nodes.paste', items: payload, offset: pasteOffset(config, n), ...(at >= 0 ? { index: at + 1 } : {}) });
      return finishPaste(res, 'Yapıştırıldı');
    },
    /** Seçili nesneyi çoğaltır (panoya yazmaz): kaynağın hemen sonrasına, ofset n=1; seçim kopyaya geçer. */
    duplicateSelection() {
      if (app?.workspace?.sceneMode || hasOpenDialog() || hasOpenMenu()) return false;
      const id = selection.get();
      if (!id || !store.state.nodes[id]) {
        status('Önce bir nesne seçin', 'warn');
        return false;
      }
      const payload = copyNodes(store.state, [id], store.registry);
      if (!payload) {
        status('Bu nesne çoğaltılamaz', 'warn');
        return false;
      }
      const res = store.dispatch({ type: 'nodes.paste', items: payload, offset: pasteOffset(config, 1), index: store.state.order.indexOf(id) + 1 });
      return finishPaste(res, 'Çoğaltıldı');
    },
    // opts.tur ('beden'|'etkilesim'|'ses'|'bos') + opts.items (starter öğe kimlikleri; verilmezse türün varsayılanı): şablonlu proje (ADR-0034).
    // Verilmezse boş proje (tur 'bos'). opts.name verilirse proje adı odur (dosya adı çakışırsa platform sıra eki ekler).
    // Başarısızlıkta eski proje korunur.
    async newProject(opts = {}) {
      if (!(await confirmDiscard())) return { ok: false, canceled: true };
      try {
        const tur = typeof opts?.tur === 'string' ? opts.tur : 'bos';
        // Ad = tür başlığı + en küçük boş sıra (kütüphane klasörüne göre; tarayıcıda taban ad). Dosya adı = meta.name (ADR-0039).
        const given = sanitizeName(opts?.name, config.project.nameMaxLength);
        const base = given ?? newProjectName(tur, PROJECT_TYPES, config.project.templates.blankName);
        let name = base;
        if (!given) {
          try {
            name = (await platform.project.nextName?.(base))?.name || base;
          } catch (err) {
            console.warn('[studio] yeni proje adı alınamadı:', err);
          }
        }
        const built = buildStarterState({ store, tur, items: Array.isArray(opts?.items) ? opts.items : undefined, name });
        if (!built.ok) return notifyError('Yeni proje açılamadı', built.error);
        fileAutosave?.cancel(); // eski projenin yazımı yeni projenin temelini bozmasın
        const loaded = store.load(built.state);
        if (!loaded.ok) return notifyError('Yeni proje açılamadı', loaded.error);
        noteProjectLoaded();
        lazyCreate = false;
        await platform.project.reset?.(); // yükleme başarılıysa son kayıt yolu unutulur (başarısızsa eski proje + yolu kalır)
        releaseAllAssets(); // eski düğümler load'da eşzamanlı bırakıldı; yeni URL istekleri sonraki mikro görevde
        const state = store.state;
        if (state.order.length === 0) {
          lazyCreate = true; // boş proje: dosya ilk değişiklikte yaratılır
          tracker?.markClean(state);
        } else {
          let failed = false;
          try {
            await platform.project.create?.(serialize(state, fileOpts), { suggestedName: state.meta.name });
          } catch (err) {
            failed = true;
            console.warn('[studio] yeni proje dosyası yaratılamadı:', err);
            const msg = 'Yeni proje dosyası yaratılamadı; çalışma yalnız kurtarma yuvasında. Kaydet ile yeni yer seç.';
            status(msg, 'warn');
            platform.notify('warn', msg);
          }
          if (!failed) tracker?.markClean(state); // tarayıcıda create null döner: eski davranış (temiz)
          // create hatasında temiz işaretlenmez: dosyasız proje kirli sayılır ("Kaydet?" sorulur)
        }
        if (giris?.isOpen) giris.close(); // menü/kısayolla yeni proje kurulduysa giriş ekranı arkada kalmasın
        status('Yeni proje');
        return { ok: true };
      } catch (err) {
        return notifyError('Yeni proje açılamadı', err);
      }
    },
    async openProject() {
      return openFlow(() => platform.project.open());
    },
    /** Son projeler listesinden aç (giriş ekranı; yol renderer'a gösterilmez, platform çözer; ADR-0034). */
    async openRecent(path) {
      return openFlow(() => platform.project.openRecent(path));
    },
    /** Giriş ekranını (yeni proje / devam / aç) gösterir; ⌘N ve Dosya › Yeni buraya bağlıdır. */
    async showStart() {
      await openStart();
      return { ok: true };
    },
    /** Beden efektini tetikler / sıfırlar (köprü; hazır ve açık düğüm için true). */
    async trigger(nodeId) {
      return bridge?.trigger(nodeId) ?? false;
    },
    async reset(nodeId) {
      return bridge?.reset(nodeId) ?? false;
    },
    /** Saf erişimci (Inspector düğme durumu, F8b2): düğüm hazır + açık + operatörde var mı. Eşzamanlı. */
    canTrigger(nodeId) {
      return bridge?.canTrigger(nodeId) ?? false;
    },
    canReset(nodeId) {
      return bridge?.canReset(nodeId) ?? false;
    },
    /** Operatör yeteneği `{ trigger, reset }` (düğme var/yok; açık/kapalı fark etmez). */
    supports(nodeId) {
      return bridge?.supports(nodeId) ?? { trigger: false, reset: false };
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
      lazyCreate = false; // Kaydet dosyayı mevcut proje yaptı
      tracker?.markClean(state);
      status(`Kaydedildi: ${res.name}`);
      return { ok: true, name: res.name };
    } catch (err) {
      return notifyError('Kaydedilemedi', err);
    }
  }

  // Ses sağlayıcısı (ADR-0019 §3): kaynak kullanıcı eylemiyle seçilir; yalnız açık bırakılmış mikrofon açılışta başlar (ADR-0044, audioDevices).
  // measure: update süresi yalnız test kancası açıkken ölçülür (studio.test.audioUpdateMs).
  const audio = createAudioInput({ config, notify: (level, msg) => platform.notify(level, msg), measure: testHooks });

  window.addEventListener('pagehide', () => void audio.dispose()); // iz ve AudioContext bırakılır

  // Ses cihazı seçimi (F14a T6/T7): kayıtlı giriş/çıkış kimliği sağlayıcıya açılışta uygulanır; liste `devicechange`'de yenilenir.
  // Üst çubuk menüsü bu modele sonra bağlanır (`audioDevices`: state, subscribe, selectInput, selectOutput).
  const audioDevices = createAudioDevicesModel({ config, settings: platform.settings ?? null, audio });
  void audioDevices.init();
  window.addEventListener('pagehide', () => audioDevices.dispose());

  // ---- Kamera ve vision hattı (ADR-0021..0024) ----
  // Kamera ses gibi KENDİLİĞİNDEN AÇILMAZ (kullanıcı eylemi: window.studio.inputs.camera.start / teknik kabuk düğmesi). Vision worker'ı
  // kamera ilk kez çalışınca kurulur. Maske vision'dan doğrudan Mask'e akar (maskSink); gövde katmanı mask/dist'i her karede okur.
  const nowMs = () => performance.now(); // body, faceSource, mask: hepsi aynı ms saati
  const notify = (level, msg) => platform.notify(level, msg);
  const settings = platform.settings ?? null;
  const camera = createCameraInput({ config, notify, settings, createVideo: createCameraVideo });
  // Lirik sağlayıcısı (ADR-0041): host = platform.lyrics (yoksa 'desteklenmiyor'); ayarlar kurulum ayarı (lyrics.enabled/offsetMs).
  // Yoklama yalnız ≥1 tüketici varken çalışır: lirik/text düğümü ya da açık Ayarlar diyaloğu (`use('ayarlar', true/false)`).
  // Otomasyon izni ilk yoklamada sorulur.
  const lyrics = createLyricsInput({ host: platform.kind === 'electron' && platform.lyrics ? platform.lyrics : unsupportedHost, clock: nowMs, config, settings });
  window.addEventListener('pagehide', () => lyrics.dispose());
  const mask = createMask(config.mask, { now: nowMs });
  const dist = createDistance(config.distanceField);
  // Projektör boyutu (kalibrasyon `screenMismatch`): bağlıysa projektör, değilse sanal çıktı boyutu (UI çıktı boyutuyla aynı kural)
  const calibration = createCalibration({
    config: config.calibration,
    screenSize: () => {
      const s = r?.projector.size();
      return s ? { w: s.w, h: s.h } : { w: config.output.virtualWidth, h: config.output.virtualHeight };
    },
  });
  const vision = createVision({ camera, config, notify, now: nowMs, maskSink: mask, logModelSize: testHooks });
  window.addEventListener('pagehide', () => {
    vision.dispose(); // worker sonlanır
    camera.dispose(); // izler durur
  });

  // Test derlemesinde sentetik gövde (kamerasız beden testi); paket derlemesinde bu dal ve testHooks.js hiç yok (K18).
  const testMod = __STUDIO_TEST_HOOKS__ && testHooks ? await import('./testHooks.js') : null;
  const synthetic =
    testMod?.createSyntheticBody({
      config,
      mask,
      now: nowMs,
      onChange: (on) => {
        vision.maskSink = on ? null : mask; // sentetik gövdeyken gerçek kameranın maskesi onu ezmez
      },
    }) ?? null;

  const cameraLive = () => (synthetic?.active ?? false) || camera.status === 'running';

  // Yüz koruma kaynağı (ADR-0022): kamera poz-lite yüzü + kalibrasyon → projektör elipsi; yedek elips gövde kutusundan. Renderer'a
  // verilir, güvenlik bileşimi her karede BİR kez ilerletir. Kapatma yolu yok; face.js adı faceSource beklentisinden farklı (adaptör).
  const baseFaces = { ellipseFromLandmarks: (lm, aspect, cfg) => faceEllipseFromLandmarks(lm, aspect, cfg) };
  const faceSource = createVisionFaceSource({
    vision: synthetic ? synthetic.wrapVision(vision) : vision,
    calibration,
    config,
    faces: synthetic ? synthetic.wrapFaces(baseFaces) : baseFaces,
    bbox: () => mask.bbox,
    now: nowMs,
    notify,
    // Kare kaynağı açık mı: kamera çalışıyor ya da sentetik gövde. Kamera düşünce (stop, kopma, izin yok) elips son konumda
    // dondurulmaz: tutma → yedek → kademeli sönme kuralı işler (ani kapanma yok). Açıkken kare kesilirse bayat kuralı geçerli.
    live: () => cameraLive(),
  });
  const visionFrame = () => synthetic?.frame() ?? vision.frame();
  const bodyInputs = Object.freeze({
    camAspect: () => {
      const f = visionFrame();
      return f && f.height > 0 ? f.width / f.height : null; // null → gövde katmanı config kamera oranına düşer
    },
    faceEllipse: () => faceSource.cameraEllipse,
    // F21 ölçümü: body.js yeni maske sürümünü yükleme için ilk gördüğünde (stamp = kamera geri çağrısı zamanı).
    maskUploaded: (stamp) => vision.markUploaded(stamp),
    // Son yeni kare zamanı (body.js bayat kuralı). Kamera durunca (running değil) da son kare zamanı döner: maske kameradan
    // beslenmediği için kendiliğinden boşalmaz (e2e E97 ölçümü), bayat kuralı gövde ışığını staleMs sonra 0 yapar (ADR-0022 B2).
    // Kamera hiç açılmadıysa frameAge sonsuzdur → null (bayat sayılmaz).
    lastFrameAt: () => {
      const sentetik = synthetic?.lastFrameAt() ?? null;
      if (sentetik !== null) return sentetik;
      const age = faceSource.frameAge();
      return Number.isFinite(age) ? nowMs() - age : null;
    },
  });

  // Önizleme canvas'ı: renderer'a verilir, Viewport paneline (onizleme) yerleşir (panel taşınınca aynı canvas yaşar).
  const canvas = document.createElement('canvas');
  canvas.id = 'preview';
  r = await createRenderer({
    canvas,
    config,
    test: testHooks,
    faceSource,
    bodySources: { mask, dist, calibration, inputs: bodyInputs, notify },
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
  // Operatörlere salt okunur cepheler (ADR-0019 §3, ADR-0021 §4): kaynak denetimi (start/stop) yok. Köprü yalnız manifest `needs`
  // ile isteyene verir; `camera` köprüde { status, size }'a daraltılır (video öğesi verilmez).
  const operatorInputs = {
    audio: audioView(audio),
    lyrics: lyricsView(lyrics),
    camera: Object.freeze({
      get status() {
        return camera.status;
      },
      get size() {
        const s = camera.size;
        return s.w > 0 && s.h > 0 ? { width: s.w, height: s.h } : null;
      },
    }),
    hand: Object.freeze({
      get status() {
        return vision.status;
      },
      frame: () => vision.hands(),
    }),
    pose: Object.freeze({
      get status() {
        return vision.status;
      },
      frame: () => vision.pose(),
    }),
  };
  bridge = createBridge({
    store,
    registry: store.registry,
    scene: r.scene,
    context: r.context,
    config,
    inputs: operatorInputs,
    body: r.body,
    fx: r.fx,
    surfaces: r.surfaces,
  });

  // El modeli yalnız bir el düğümü varken çalışır (segmentasyon ve poz her zaman: yüz koruma yedek elipsi maske kutusundan türer)
  const needsHand = (state) => state.order.some((id) => operators.get(state.nodes[id]?.type)?.needs?.includes('hand'));
  vision.setDemand({ hand: needsHand(store.state) });
  store.subscribe(({ state }) => vision.setDemand({ hand: needsHand(state) }));

  // Kare sırası (ADR-0019 §1, ADR-0021): ses öznitelikleri → vision yaşam döngüsü (F21b: kare gönderme ve worker sonuçları render
  // tikinden BAĞIMSIZ, kamera rVFC geri çağrısı ve onmessage'da; maske deposuna render ortasında yazılmaz, JS tek iş parçacıklı)
  // → gövde katmanı (maske sürümü/kenar alanı/homografi; sürüm denetli) → köprü (sinyaller → nesneler) → render (renderer içinde;
  // güvenlik bileşimi yüz kaynağını burada ilerletir)
  r.start((frame) => {
    audio.update(frame);
    lyrics.tick();
    vision.update(frame);
    synthetic?.tick();
    // Kamera 'running' dışına düştüyse (stop, ended→error, denied) maske kameradan beslenmez: holdMs sonra boşalır; gövde ışığı
    // bayatlıkla (bodyInputs.lastFrameAt: kamera daha önce kare verdiyse) staleMs sonra zaten 0
    if (!cameraLive()) releaseMask(mask);
    r.body.update(frame);
    bridge.update(frame);
  });

  // Kalibrasyon hizmeti (ADR-0023): kayıt settings `studyo.kurulum` (proje dosyasına girmez); açılışta kayıtlı kalibrasyon yüklenir
  const calibrationService = createCalibrationService({ calibration, config, settings, notify, camera, pattern: r.pattern, blackout: r.blackout });
  calibrationService.load();
  // Esc: süren otomatik kalibrasyon/gecikme ölçümünü iptal eder (düğmeyle aynı yol; desen kapanır)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && calibrationService.busy) calibrationService.cancel();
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
  // Sürükle-bırak (F9b-1): önizleme, Outliner ve Kütüphane tek yönlendiriciyi paylaşır (ui/dnd.js; ADR-0017 komut yolu).
  // Düzenle görünümünde bırakılan operatör bırakılan noktaya iner (F9b-3b K142): edit.pos bildiren operatör için x/y, yoksa {}.
  const placeParams = (op, at, aspect = null) => { // aspect: yüzey içeriği görünümünde yüzey en-boyu (F20b2), yoksa çıktı
    const e = store.registry.entry(op);
    return e ? dropParams(e, at, aspect ?? r.context.space.outAspect(), e.specs) : {};
  };
  // Bırakma iletileri (Canlı'da yok sayma, efekt reddi, "Katmana eklendi") durum satırında da görünür; notify yalnız log'a yazar.
  const dropNotify = (level, msg) => { notify(level, msg); status(msg, level); };
  const dropRouter = createDropRouter({ store, importer, selection, notify: dropNotify, placeParams, onProject: openDroppedProject, isLive: () => Boolean(app?.workspace?.sceneMode) });

  // Bırakma alanı dışına düşen dosya sayfayı dosyaya yönlendirmesin (Electron/tarayıcı varsayılanı); bırakma hedefleri
  // (önizleme, Outliner, Kütüphane; ui/dnd.js) olayı işleyip preventDefault yapar (defaultPrevented → kalkan dokunmaz),
  // hedef dışında bırakılan dosya etkisizdir (drop'ta yok sayılır; imleç 'copy', çünkü 'none' .studyo drop'unu da keser, C5a). Yalnız dosya sürüklemesi (dockview sekmeleri değil).
  const isFileDrag = (e) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  for (const type of ['dragover', 'drop']) {
    window.addEventListener(type, (e) => {
      if (e.defaultPrevented || !isFileDrag(e)) return;
      e.preventDefault();
      // C5a: korumalı modda dragover'da dosya adı okunamaz (proje mi bilinmez) ve 'none' drop olayını tümüyle keser; bu yüzden
      // 'copy' kalır. Hedef dışına (üst çubuk, giriş ekranı vb.) bırakılan .studyo proje açar, diğer dosyalar drop'ta yok sayılır.
      if (type === 'dragover' && e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      if (type === 'drop') {
        const files = Array.from(e.dataTransfer?.files ?? []); // eşzamanlı oku
        const verdict = strayDropVerdict(files, config.project.extension);
        if (verdict === 'project') {
          const { project } = splitDropFiles(files, config.project.extension);
          openDroppedProject(project).catch((err) => notifyError('Proje açılamadı', err));
        } else if (verdict === 'reject') notify('warn', app?.workspace?.sceneMode ? LIVE_DROP_MESSAGE : "Buraya bırakılamaz: dosyayı önizlemeye ya da Outliner'a bırak."); // bırakma başına tek ileti (F15b)
      }
    });
  }

  // Vision katman modeli (F8b1; tek kaynak) ve 2B overlay iskeleti. Maske parametreleri (yumuşatma, ters çevir) canlı mask'e yazılır.
  const visionModel = createVisionModel({
    settings,
    config,
    onMask: (key, value) => {
      mask[key] = value; // sentetik gövde / ham `update` yolu
      vision.setMaskParams({ alphaMin: key === 'emaAlpha' ? value : undefined, invert: key === 'invert' ? value : undefined }); // worker (F21c)
    },
  });
  const overlay = createOverlay({
    model: visionModel,
    data: Object.freeze({ dist, vision, faceEllipse: () => faceSource.cameraEllipse, frame: () => visionFrame(), calibration }),
    config,
  });

  // Önizleme görünümleri (F8b1, T20): renderer katman modelini ve kamera <video>'sunu okur (yalnız önizleme canvas'ı; projektör aynı)
  r.preview.setSources({
    state: () => ({
      view: visionModel.view(),
      mirror: visionModel.mirror(),
      visible: visionModel.visibility(),
      opacity: { kamera: visionModel.layer('kamera').opacity, maske: visionModel.layer('maske').opacity, sahne: visionModel.layer('sahne').opacity },
    }),
    video: () => (camera.status === 'running' ? camera.video : null),
  });

  // Kurulum sihirbazı (F8b2 T25a; plan kararı 1): üst çubuktaki "Kurulum" düğmesi açar, kendiliğinden açılmaz. Kaynaklar `deps` ile verilir
  // (ui/setup/** three/platform içe aktarmaz). `ui.tick` UI saatinden tembel bağlanır (sihirbaz yalnız `mountApp` sonrası açılır).
  // `displays`: platform.displays (T25b; yoksa null → tarayıcıda ekran seçimi yok).
  const setupCamera = Object.freeze({
    start: (deviceId) => camera.start(deviceId),
    stop: () => camera.stop(),
    devices: () => camera.listDevices(),
    subscribe: (fn) => camera.subscribe(fn),
    get status() {
      return camera.status;
    },
    get error() {
      return camera.error;
    },
    get deviceId() {
      return camera.deviceId;
    },
    get video() {
      return camera.video;
    },
    get size() {
      return camera.size;
    },
  });
  const setupProjector = Object.freeze({
    open: () => r.projector.open(),
    close: () => r.projector.close(),
    size: () => (typeof r.projector.size === 'function' ? r.projector.size() : null),
    get connected() {
      return r.projector.connected;
    },
    get message() {
      return r.projector.message;
    },
  });
  const setupDisplays = platform.displays ?? null;
  // Kayıtlı projektör ekranı açılışta uygulanır (sihirbaz açılmasa da). Listede yoksa dokunulmaz; sihirbaz Projektör adımı uyarır.
  if (setupDisplays && settings) {
    const savedDisplayId = readSetup(settings.get(config.setup.settingsKey) ?? null, config).setup.projector?.displayId;
    if (Number.isInteger(savedDisplayId)) {
      setupDisplays
        .list()
        // Etkin olsa da seçilir: tercih kayıtlı ekrana sabitlenir.
        .then((list) => (list.some((d) => d.id === savedDisplayId) ? setupDisplays.select(savedDisplayId) : null))
        .catch((err) => console.warn('[kurulum] kayıtlı projektör ekranı uygulanamadı:', err));
    }
  }
  const setupModel = createSetupModel({ config, camera: setupCamera, calibration: calibrationService, projector: setupProjector, displays: setupDisplays, settings });
  const setupWizard = createSetupWizard({
    model: setupModel,
    deps: {
      camera: setupCamera,
      calibration: calibrationService,
      projector: setupProjector,
      displays: setupDisplays,
      blackout: r.blackout,
      ui: Object.freeze({ tick: (fn) => app.ui.tick(fn) }),
      config,
    },
  });

  // Yüzey test deseni (F20b2): Inspector düğmesi ve Yüzeyler görünümü `T` tuşu aynı oturum durumunu paylaşır (oturum durumu; dosyaya girmez).
  const surfacePattern = r.surfaces ? createTestPatternHolder((id) => r.surfaces.setTestPattern(id)) : null;
  const surfaceTools = r.surfaces
    ? { setTestPattern: (id) => surfacePattern.set(id), getTestPattern: surfacePattern.get, subscribeTestPattern: surfacePattern.subscribe, aspectOf: (id) => r.surfaces.aspectOf(id) }
    : null;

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
    blackout: r.blackout,
    audio,
    lyrics, // F18: Ayarlar "Lirik" kutusu (status, setSettings)
    selection,
    visionModel,
    overlay,
    visionStats: () => vision.stats(),
    importer, // "Ekle ⌘K" katmanındaki Kütüphane bırakma alanı
    dropRouter, // aynı katman: dosya/operatör/.studyo bırakması tek yönlendiriciden (F15b)
    setupWizard,
    audioDevices, // F14a: üst çubuk "Ses: ..." metni ve cihaz menüsü
    camera, // F14a: üst çubuk "Kamera: ..." düğmesi (tıkla: aç / kapat)
    panels: {
      onizleme: (d) => createViewportPanel({ ...d, dropRouter, bridge, surfaceTools }), // etkin olması için ui/app.js factories: `onizleme: panels.onizleme ?? createViewportPanel`; bridge: Düzenle katmanı (F9b-3)
      sahne: (d) => createScenePanel({ ...d, assetsView, importer, dropRouter }),
      sinyaller: createSignalsPanel,
      inspector: (d) => createInspectorPanel({ ...d, assetsView, importer, bodySources: bridge.bodySourceView, surfaceTools }), // maske kaynağı durumu (F9b-4 T82)
    },
  });
  window.addEventListener('pagehide', () => importer.dispose());
  window.addEventListener('pagehide', () => calibrationService.dispose()); // gösterilen kalibrasyon noktası kapanır

  // Kaydedilmemiş değişiklik (K14): temel boş proje (otomatik kayıttan dönen, hiç kaydedilmemiş iş kirli sayılır);
  // Kaydet/Aç/Yeni temeli günceller. Bayrak üst çubukta "•" ve macOS pencere noktası.
  tracker = createDirtyTracker({
    store,
    fingerprint: contentFingerprint((s) => serialize(s, fileOpts)),
    delayMs: config.autosave.delayMs,
    baseline: linkBaseline ?? store.emptyState(),
    onChange: (d) => {
      app.setDirty(d);
      platform.setDirty(d);
    },
  });
  tracker.check();
  if (externalNotice) {
    status(externalNotice, 'warn');
    platform.notify('warn', externalNotice);
  }
  // Dosyaya otomatik yazım (ADR-0036 §3): ayar açık, Canlı değil, proje kirli ve bağlı dosya varken; diyalog asla açılmaz.
  if (platform.project?.link && platform.project?.autoWrite) {
    const toFileEnabled = () => platform.settings?.get(config.autosave.toFileKey) !== false; // yok = açık; her çağrıda okunur
    fileAutosave = createFileAutosave({
      store,
      serialize: (s) => serialize(s, fileOpts),
      write: async (text) => {
        const r = await platform.project.autoWrite(text);
        if (r?.status === 'written') return { ok: true };
        if (r?.status === 'lost') {
          lazyCreate = false; // silinen dosya sessizce yeniden yaratılmaz (ADR-0036)
          return { lost: true };
        }
        // Dosyasız (nofile): tembel proje ilk değişiklikte kütüphanede yaratılır (ADR-0039 karar 4)
        if (needsLazyCreate({ lazy: lazyCreate, linked: false, dirty: tracker.check() })) {
          const sentName = store.state.meta.name; // create'e giden ad (await sırasında değişen ad sonra rename tetikler)
          const created = await platform.project.create?.(text, { suggestedName: sentName });
          if (created) {
            lazyCreate = false;
            syncedName = sentName;
            return { ok: true };
          }
        }
        return { skipped: true };
      },
      delayMs: config.autosave.fileDelayMs,
      enabled: toFileEnabled,
      paused: () => !!app?.workspace?.sceneMode,
      needed: () => tracker.check(),
      onWritten: (s) => tracker.markClean(s),
      onError: () => status('Otomatik kayıt dosyaya yazılamadı; ⌘S ile elle kaydet ya da dosya iznini kontrol et.', 'warn'),
      onLost: () => {
        const msg = 'Proje dosyası bulunamadı; otomatik kayıt durdu. Kaydet ile yeni yer seç.';
        status(msg, 'warn');
        platform.notify('warn', msg);
      },
    });
    // Ad değişince kütüphane dosyasının adı da değişir (T3): debounce → bekleyen yazım → rename. Yükleme kaynaklı ad
    // değişimi noteProjectLoaded ile bastırılır; tembel (dosyasız) projede çağrılmaz.
    if (platform.project?.rename) {
      let renameFailed = false;
      store.subscribe(() => {
        const name = store.state.meta.name;
        if (renameTimer !== null) clearTimeout(renameTimer);
        renameTimer = null;
        if (!needsRename({ name, synced: syncedName })) return;
        const gen = projectGen;
        renameTimer = setTimeout(async () => {
          renameTimer = null;
          try {
            await fileAutosave?.flush(); // bekleyen içerik eski yola yazılsın; sonra ad değişsin
            if (gen !== projectGen || lazyCreate) return; // proje değişti ya da dosya yok
            const wanted = store.state.meta.name;
            if (!needsRename({ name: wanted, synced: syncedName })) return;
            await platform.project.rename(wanted);
            if (gen === projectGen) syncedName = wanted;
            renameFailed = false;
          } catch (err) {
            console.warn('[studio] proje dosyası yeniden adlandırılamadı:', err);
            if (!renameFailed) status('Proje dosyası yeniden adlandırılamadı (içerik kayıtlı).', 'warn'); // ardışık hatada tek uyarı
            renameFailed = true;
          }
        }, config.autosave.renameDelayMs);
      });
      window.addEventListener('pagehide', () => {
        if (renameTimer !== null) clearTimeout(renameTimer);
      });
    }
    // Canlı'dan çıkışta bekleyen yazım hemen yapılır.
    let wasLive = !!app.workspace.sceneMode;
    app.workspace.subscribe(() => {
      const live = !!app.workspace.sceneMode;
      if (wasLive && !live) fileAutosave.kick();
      wasLive = live;
    });
    window.addEventListener('pagehide', () => fileAutosave.dispose());
    // Ayarlar'da otomatik dosya kaydı açılınca bekleyen yazım hemen yapılır (settings-dialog olayı yayar).
    document.getElementById('app')?.addEventListener('studio:autosave-file-change', () => fileAutosave.kick());
    // K3: kurtarma yuvası diskteki dosyadan farklı açıldıysa (son değişiklik dosyaya yazılamadan kapanmış) ilk yazım
    // store değişikliği beklemeden zamanlanır; dosyasız projede `nofile` → sessiz atlanır.
    if (tracker.check()) fileAutosave.touch();
  }
  // Tarayıcıda kapanış/yenileme uyarısı (F9 T40, K72). Electron'da onay ana süreçte (`close`), burada bağlanmaz.
  if (platform.kind === 'browser') bindUnloadGuard(window, () => tracker.check());

  // Kısayollar: Electron'da Dosya/Düzen menü hızlandırıcıları aynı komutları çağırır (MENU_SHORTCUTS sayfada
  // bağlanmaz); Delete/F2/Esc menüde yok, her iki platformda sayfa dinler.
  bindShortcuts({
    target: window,
    skip: platform.kind === 'browser' ? [] : MENU_SHORTCUTS,
    sceneMode: () => app.workspace.sceneMode,
    maskView: () => visionModel.view() === 'mask',
    commands: {
      ...commands,
      newProject() {
        void commands.showStart(); // ⌘N: giriş ekranı (ADR-0034); komut paleti/e2e `commands.newProject()` doğrudan boş proje
      },
      deleteSelection() {
        const id = selection.get();
        if (!id || !store.state.nodes[id]) return;
        if (app?.workspace?.sceneMode) return; // Canlı'da silme yok (F15a T6; kısayol da eler, komut yolu için ikinci kapı)
        const name = store.state.nodes[id].name;
        const res = store.dispatch({ type: 'node.remove', id });
        if (!res.ok) platform.notify('warn', `Silinemedi: ${res.error.message}`);
        else status(deletedMessage(name));
      },
      renameSelection() {
        const id = selection.get();
        if (id && store.state.nodes[id]) app.panel('sahne')?.startRename?.(id);
      },
      clearSelection() {
        if (selection.get() !== null || selection.getSurface?.()) selection.set(null); // set(null) yüzey seçimini de kapatır
      },
      openPalette() {
        app.openPalette();
      },
      openShortcuts() {
        app.openShortcuts();
      },
      toggleSceneMode() {
        app.workspace.toggleSceneMode(); // F12b T7: Tab; yalnız gövde/canvas odağında (shortcuts.js)
      },
      toggleColumn() {
        app.toggleColumn(); // F14b2: ⌘\ yan sütunu gizle/göster (sahne modunda yok sayılır)
      },
      triggerSelection() {
        const id = selection.get();
        if (!id || !store.state.nodes[id]) return status('Önce bir düğüm seçin', 'warn');
        if (!commands.canTrigger(id)) return status('Bu düğüm şu an tetiklenemez', 'warn');
        void commands.trigger(id);
      },
      resetSelection() {
        const id = selection.get();
        if (!id || !store.state.nodes[id]) return status('Önce bir düğüm seçin', 'warn');
        if (!commands.canReset(id)) return status('Bu düğüm şu an sıfırlanamaz', 'warn');
        void commands.reset(id);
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
      camera: Object.freeze({
        start: (deviceId) => camera.start(deviceId),
        stop: () => camera.stop(),
        devices: () => camera.listDevices(),
        get status() {
          return camera.status;
        },
        get error() {
          return camera.error;
        },
      }),
      vision: Object.freeze({
        get status() {
          return vision.status;
        },
        stats: () => vision.stats(),
      }),
    }),
    calibration: Object.freeze({
      get status() {
        return calibrationService.status;
      },
      load: () => calibrationService.load(),
      save: () => calibrationService.save(),
      reset: () => calibrationService.reset(),
      setPoints: (proj, cam, camSize, opts) => calibrationService.setPoints(proj, cam, camSize, opts),
      nudge: (dx, dy, ds, big) => calibrationService.nudge(dx, dy, ds, big),
      runAuto: () => calibrationService.runAuto(),
      measureLatency: () => calibrationService.measureLatency(),
      cancel: () => calibrationService.cancel(),
      export: () => calibrationService.exportText(),
      // (özellik sözdizimi: kısa yöntem `import(` yapı testinde dinamik içe aktarma sanılır)
      import: (text) => calibrationService.importText(text),
    }),
    commands: Object.freeze(commands),
    // Karartma (F9 T35): get/set/toggle → boolean (yeni durum), subscribe(fn(on)) → unsubscribe. Yalnız projektör çıktısı siyah olur.
    blackout: Object.freeze({
      get: () => r.blackout.get(),
      set: (on) => r.blackout.set(on),
      toggle: () => r.blackout.toggle(),
      subscribe: (fn) => r.blackout.subscribe(fn),
    }),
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
    const { installTestHooks, maskStats } = testMod;
    const { renderNodeToFloat } = await import('./core/render/offscreen.js');
    const ui = {
      selection: () => app.selection.get(),
      stats: () => app.stats(),
      layout: () => app.layout(),
    };
    const vision_ = {
      setSyntheticBody: (shape) => synthetic.set(shape),
      maskStats: () => maskStats(mask, config.mask.bboxThreshold),
      faceEllipse: () => faceSource.cameraEllipse,
      frameAge: () => faceSource.frameAge(),
    };
    // Köprü `verifyNoise`'u taşımaz; örnek bridge.get(id).instance'tadır (gommage: GPU dN ↔ CPU). Render hedefi platformda (K18).
    const operators_ = {
      verify: async (nodeId) => {
        const inst = bridge.get(nodeId)?.instance;
        if (typeof inst?.verifyNoise !== 'function') return null;
        return inst.verifyNoise((node, w, h) => renderNodeToFloat(r.renderer, node, w, h));
      },
    };
    vision_.layers = () => visionModel.layers();
    const preview_ = {
      view: () => visionModel.view(),
      setView: (v) => visionModel.setView(v),
      mirror: () => visionModel.mirror(),
    };
    const hooks = installTestHooks({
      surfacePattern,
      store,
      renderer: r,
      bridge,
      audio,
      lyrics,
      ui,
      vision: vision_,
      operators: operators_,
      preview: preview_,
      overlay: { stats: () => overlay.stats() },
      setup: {
        open: () => setupWizard.open(),
        close: () => setupWizard.close(),
        isOpen: () => setupWizard.isOpen(),
        step: () => setupModel.step(),
        setStep: (s) => setupModel.setStep(s),
        state: () => ({
          open: setupWizard.isOpen(),
          step: setupModel.step(),
          stepIndex: setupModel.index(),
          mode: setupModel.mode(),
          complete: Object.fromEntries(setupModel.steps().map((st) => [st.id, setupModel.complete(st.id)])),
          patternActive: r.pattern.active, // render/pattern.js: desen (nokta/dolgu) açık mı (K51)
          busy: calibrationService.busy,
        }),
      },
    });
    if (hooks) studio.test = hooks;
  }
  Object.defineProperty(window, 'studio', { value: Object.freeze(studio), enumerable: true });

  html.dataset.studioBackend = r.backend;
  html.dataset.studioReady = '1';

  // Otomatik kayıttan geri yüklenen projenin eksik varlıkları (açılışı bekletmez)
  void warnMissingAssets();

  // Giriş ekranı (ADR-0034): her açılışta; test kancası açıkken yalnız ?giris=1 (mevcut e2e'ler arayüzü doğrudan kullanır).
  const girisWanted = !testHooks || new URLSearchParams(location.search).get(config.test.girisQuery) === '1';
  if (girisWanted) void openStart();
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
