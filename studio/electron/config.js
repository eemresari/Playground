// electron/config.js — masaüstü kabuğunun tüm sayıları ve sabitleri (ADR-0006 madde 5, ADR-0016).
// legacy/app/electron/config.js'ten evrildi: kumanda (remote) ve model denetimi yok; projektör açma DOM seçicisi
// yerine window.studio API'si; dosya/otomatik kayıt (files) eklendi.
// electron/** src/'den yalnız src/config.js'i okur (ADR-0016 §2): pencere/sayfa adları ve proje sınırları tek kaynak.
import { config as appConfig } from '../src/config.js';

export const shell = {
  appName: 'Playground',

  // Kontrol penceresi
  window: {
    // Taban 1440 + Kütüphane yan paneli (açık genişlik + ray düğmesi; src/config.js ui.libraryDock, ADR-0038).
    // Ekran küçükse main.js pencereyi çalışma alanına kıstırır (lib/window-size.js).
    width: 1440 + appConfig.ui.libraryDock.width + appConfig.ui.libraryDock.railWidth,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#000000',
  },

  // Kontrol penceresinin preload'u (electron/ köküne göre). Yalnız contextBridge + ipcRenderer; window.studioHost.
  preload: 'preload.cjs',

  // Projektör penceresi (uygulamanın window.open'ı ile açılır; ekran seçimi kabukta)
  projector: {
    windowName: appConfig.output.windowName, // 'studio-projector'
    page: appConfig.output.page.replace(/^\.\//, ''), // 'projector.html'
    windowed: { ...appConfig.output.windowed }, // tek ekran / ana ekran / menüden açılış boyutu
    // Projektör ekranında pencere: 'borderless' (çerçevesiz, ekran sınırlarında; varsayılan) | 'fullscreen'
    // (gerçek tam ekran; macOS'ta ayrı Space açar, o yüzden varsayılan değil).
    mode: 'borderless',
    preferredDisplayId: null, // null: ana olmayan ilk ekran. Menüden seçim çalışma süresince bunu geçer.
    // İkinci ekran varsa uygulama hazır olunca projektör penceresi açılır (--smoke'ta açılmaz).
    autoOpen: true,
    backgroundColor: '#000000', // ADR-0006: saf siyah zemin
    title: 'Projektör',
    // Çerçeve değişimi için kapatıp yeniden açarken: pencere görünene dek en çok `attempts` kez, `intervalMs` arayla dene
    reopen: { attempts: 20, intervalMs: 150 },
  },

  // Kabuk → uygulama: menü öğeleri sayfadaki window.studio API'sini çağırır (ADR-0016 §3; DOM seçicisi yok).
  // Değerler window.studio altındaki yol (yalnız harf ve nokta). T7 API'si değişirse yalnız bu tablo değişir.
  studioApi: {
    newProject: 'commands.showStart', // Dosya › Yeni: giriş ekranı (ADR-0034); yeni proje oradan başlar
    openProject: 'commands.openProject',
    saveProject: 'commands.saveProject',
    saveProjectAs: 'commands.saveProjectAs',
    undo: 'commands.undo',
    redo: 'commands.redo',
    copySelection: 'commands.copySelection', // Düzen › Kopyala/Yapıştır/Çoğalt (ADR-0043); odak metin alanındaysa yerel işlem
    pasteClipboard: 'commands.pasteClipboard',
    duplicateSelection: 'commands.duplicateSelection',
    projectorOpen: 'projector.open',
    projectorClose: 'projector.close',
    resetLayout: 'commands.resetLayout', // Görünüm › Düzeni sıfırla (F6)
    checkDirty: 'commands.checkDirty', // kapanışta eşzamanlı kirli denetimi (F9; tracker.check() sonucu)
  },

  // IPC (preload ↔ ana süreç). Kanal listesi sabit; işleyiciler gönderen çerçeveyi (kontrol penceresinin ana çerçevesi,
  // uygulama origin'i) ve metin boyutunu denetler. Renderer hiçbir zaman dosya yolu göndermez.
  ipc: {
    channels: {
      autosaveRead: 'studio:autosave-read', // invoke → string|null
      autosaveWrite: 'studio:autosave-write', // invoke(text)
      autosaveFlush: 'studio:autosave-flush', // sendSync(text): kapanışta eşzamanlı yazım
      autosaveKeepCorrupt: 'studio:autosave-keep-corrupt', // invoke(text)
      projectOpen: 'studio:project-open', // invoke → { name, text, token } | null (native diyalog; yol henüz "mevcut" değil)
      projectOpened: 'studio:project-opened', // invoke(token): renderer yüklemeyi onayladı → açılan yol mevcut proje olur
      projectSave: 'studio:project-save', // invoke(text, { as, suggestedName }) → { name } | null
      projectReset: 'studio:project-reset', // invoke: yeni proje, son kaydedilen yol unutulur
      projectRecent: 'studio:project-recent', // invoke → [{ path, name, tur, at, current }] (son projeler, var olanlar; current: gönderenin açık projesi)
      projectOpenRecent: 'studio:project-open-recent', // invoke(path) → { name, text, token } (yalnız listedeki yol; ADR-0034 §6)
      projectLink: 'studio:project-link', // invoke → { name, text } | null (otomatik kayıt bağı; yol renderer'a gitmez, F15a)
      projectAutoWrite: 'studio:project-auto-write', // invoke(text) → { status: 'written'|'nofile'|'lost' } (diyalog açmaz)
      projectNextName: 'studio:project-next-name', // invoke(taban) → { name } (kütüphanede en küçük boş "<taban> N"; salt okunur; ADR-0039)
      projectCreate: 'studio:project-create', // invoke(text, { suggestedName }) → { name } (kütüphanede yeni dosya + mevcut proje; çakışmada sıra eki; yol yok; ADR-0039)
      projectRename: 'studio:project-rename', // invoke(name) → { renamed, name? } (yalnız kütüphanedeki mevcut proje dosyası; yol yok; ADR-0039)
      confirmUnsaved: 'studio:confirm-unsaved', // invoke(name) → 'save'|'discard'|'cancel' (yerel diyalog; yalnız Yeni/Aç'ta)
      documentEdited: 'studio:document-edited', // invoke(bool): macOS pencere "değişti" noktası
      notify: 'studio:notify', // invoke(level, message)
      command: 'studio:command', // ana → renderer: { id, name }
      commandDone: 'studio:command-done', // renderer → ana: id
      // Varlık içe aktarma (ADR-0020 §2): parçalı akış; yanıtta yol yok, yalnız künye { id, kind, name, mime, bytes }
      assetImportBegin: 'studio:asset-import-begin', // invoke({ kind, name, bytes }) → { session }
      assetImportChunk: 'studio:asset-import-chunk', // invoke(session, Uint8Array ≤ chunkBytes) → { received }
      assetImportEnd: 'studio:asset-import-end', // invoke(session) → künye
      assetImportAbort: 'studio:asset-import-abort', // invoke(session) → bool
      assetHas: 'studio:asset-has', // invoke(ids) → depoda bulunanlar
      // Projektör ekranı (F8b2 T25b): renderer yalnız sayı kimlik gönderir; ana süreç kimliği listeyle doğrular
      displaysList: 'studio:displays-list', // invoke → [{ id, label, width, height, primary, active }]
      projectorDisplaySet: 'studio:projector-display-set', // invoke(id: sayı) → { ok } (kimlik listede yoksa { ok: false })
      displaysChanged: 'studio:displays-changed', // ana → renderer: ekran listesi/etkin ekran değişti (yük yok)
      // Lirik (ADR-0041): Spotify çalan şarkı (AppleScript) + LRCLIB sözleri; ağ ve işletim sistemi yalnız ana süreçte, yol/dosya yok
      lyricsNowPlaying: 'studio:lyrics-now-playing', // invoke → { state, track?, positionMs? }
      lyricsGet: 'studio:lyrics-get', // invoke({ name, artist, album, durationMs }) → { status, synced?, plain? }
      lyricsCache: 'studio:lyrics-cache', // invoke → { files, bytes }
      lyricsCacheClear: 'studio:lyrics-cache-clear', // invoke → { files: 0, bytes: 0 }
    },
    maxBytes: appConfig.project.maxBytes, // metin boyutu sınırı (UTF-8 bayt)
    assetChunkBytes: appConfig.assets.chunkBytes, // varlık parçası en çok (preload ve ana süreç denetler)
    assetIdPattern: appConfig.assets.idPattern, // varlık kimliği (preload assetHas denetimi)
    maxMessageLength: 2000, // notify mesajı kesilir
    levels: ['info', 'warn', 'error'],
    // Kaydedilmemiş değişiklik diyaloğu (dialog.showMessageBox). Düğme sırası = `buttons`; yanıt indeksi bu listeyle
    // 'save'|'discard'|'cancel'e çevrilir. `{name}` proje adı (nameMaxLength'e kesilir).
    confirmUnsaved: {
      title: 'Kaydedilmemiş değişiklikler',
      message: '"{name}" projesinde kaydedilmemiş değişiklikler var.',
      detail: 'Devam etmeden önce kaydedilsin mi?',
      buttons: [
        { id: 'save', label: 'Kaydet' },
        { id: 'discard', label: 'Kaydetme' },
        { id: 'cancel', label: 'Vazgeç' },
      ],
      defaultId: 0, // Kaydet
      cancelId: 2, // Vazgeç (Esc)
      nameMaxLength: 80,
    },
  },

  // Dosyalar: userData/<dir>/<autosave>. Atomik yazım (geçici dosya + rename).
  files: {
    dir: 'projeler',
    autosaveName: appConfig.autosave.fileName, // 'otomatik-kayit.studyo'
    extension: appConfig.project.extension, // 'studyo'
    filterName: 'Stüdyo projesi',
    defaultName: appConfig.project.defaultName, // 'Adsız'
    nameMaxLength: appConfig.project.nameMaxLength,
    linkName: 'otomatik-kayit.bag.json', // userData/<dir>/<linkName>: { version, path } otomatik kayıt ↔ proje dosyası bağı (ADR-0036)
    linkMaxBytes: 64 * 1024, // bağ dosyası küçük; şişkin dosya bozuk sayılır (link.js)
    recentName: 'son-projeler.json', // userData/<recentName> (ADR-0034 §6)
    recentMax: 24, // ADR-0039: kütüphane gezgini son projeleri de gösterir
    projectsFolder: 'Stüdyo Projeleri', // <Belgeler>/<projectsFolder>: proje kütüphanesi (ADR-0039)
    newBlankName: 'Boş proje', // Yeni boş proje dosya adı tabanı: 'Boş proje 1', 'Boş proje 2'…
    recentTurler: ['beden', 'etkilesim', 'ses', 'bos'], // meta.tur izinli değerleri; yoksa 'bos'
    // Windows: rename üstüne yazarken antivirüs/indeksleyici EPERM/EBUSY verebilir → sınırlı yeniden deneme
    renameRetry: { attempts: 3, delayMs: 50, codes: ['EPERM', 'EACCES', 'EBUSY'] },
  },

  // Lirik (ADR-0041): önbellek userData/<dir>/<sha1>.json. Sayılar (TTL, maxFiles, LRCLIB, zaman aşımları) src/config.js
  // inputs.lyrics'te (tek kaynak); burada yalnız ana sürece özgü adlar.
  lyrics: {
    dir: 'lirik',
    processName: 'Spotify', // pgrep -x <ad>: süreç yoksa AppleScript çalıştırılmaz (Spotify'ı açmamak için)
    fakeEnv: 'STUDIO_FAKE_SPOTIFY', // STUDIO_E2E=1 iken: sahte Spotify/LRCLIB fikstürü (JSON dosya yolu); paketlide yok sayılır
    userAgent: 'Playground-Studio', // <ad>/<sürüm> (yerel)
    ...appConfig.inputs.lyrics,
  },

  // Varlık deposu (ADR-0020 §2–§3): userData/<dir>/<sha256>.<uzantı>; içe aktarma geçicileri <dir>/<tempDir>/ (açılışta
  // boşaltılır). Sınırlar, imzalar, parça boyu ve şema src/config.js `assets`'tedir (tek kaynak).
  assets: {
    dir: 'varliklar',
    tempDir: '.gecici',
    readChunkBytes: 262_144, // varlik:// yanıt akışının okuma parçası (bayt)
    maxHasIds: 10_000, // assetHas tek çağrıda en çok kimlik
    // İçe aktarma oturumu bu kadar ms parça almazsa iptal edilir (renderer takıldı/öldü; geçici silinir)
    sessionIdleMs: 60_000,
    // Varlık rename'i (Windows Defender büyük dosyayı uzun tarar): i. bekleme = min(delayMs × backoff^(i-1), maxDelayMs);
    // 10 deneme ≈ 5 s toplam bekleme. Proje dosyalarının kısa denemesi (files.renameRetry) ayrı.
    renameRetry: { attempts: 10, delayMs: 50, backoff: 1.6, maxDelayMs: 1500, codes: ['EPERM', 'EACCES', 'EBUSY'] },
    scheme: appConfig.assets.protocol.scheme, // 'varlik'
    host: appConfig.assets.protocol.host, // 'depo'
  },

  // Kapanış: ana süreç pencereyi kapatmadan önce renderer'dan otomatik kaydı boşaltmasını ister ('flush' komutu) ve
  // en çok bu kadar bekler (R8).
  // confirm: kirli projede kapanışta Kaydet/Kaydetme/Vazgeç sorulur (F9 T39).
  // dirtyCheckTimeoutMs: kapanışta renderer'a eşzamanlı kirli denetimi (tracker gecikmesi yüzünden yansıyan bayrak eski olabilir);
  // bekleyen dosya yazımı (flush) bu sürede biter (F15a); renderer bu sürede yanıtlamazsa kirli sayılır (onay sorulur; Kaydet sonrası yanıtsızsa pencere açık kalır, iş kaybolmaz).
  close: { flushCommand: 'flush', flushTimeoutMs: 1500, confirm: true, dirtyCheckTimeoutMs: 800 },

  // Test: STUDIO_E2E=1 iken bu değişkendeki JSON ekran listesi gerçek ekranların yerine geçer
  // ([{ id, bounds: { x, y, width, height }, label?, primary? }]; hiçbiri primary değilse ilki ana ekran).
  fakeDisplaysEnv: 'STUDIO_FAKE_DISPLAYS',

  // Yalnız geliştirme/test (app.isPackaged değilken) dikkate alınan ortam değişkenleri. Paketli sürümde hepsi yok
  // sayılır; tek geçerli başlangıç origin'i studio://app.
  devEnv: ['STUDIO_URL', 'STUDIO_E2E', 'STUDIO_E2E_SWITCHES', 'STUDIO_USER_DATA', 'STUDIO_DOCUMENTS_DIR', 'STUDIO_FAKE_DISPLAYS', 'STUDIO_FAKE_SPOTIFY'],

  // Üretim modu: dist/ özel protokolle sunulur. Origin sabit (studio://app) → localStorage açılışlar arasında kalır.
  protocol: {
    scheme: 'studio',
    host: 'app',
    index: 'index.html',
    distDir: 'dist', // studio/ köküne göre
    // Uzantı → MIME. Listede olmayan: application/octet-stream.
    mime: {
      '.html': 'text/html; charset=utf-8',
      '.js': 'text/javascript; charset=utf-8',
      '.mjs': 'text/javascript; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.wasm': 'application/wasm',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.ico': 'image/x-icon',
      '.woff': 'font/woff',
      '.woff2': 'font/woff2',
      '.ttf': 'font/ttf',
      '.otf': 'font/otf',
      '.glb': 'model/gltf-binary',
      '.gltf': 'model/gltf+json',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.txt': 'text/plain; charset=utf-8',
    },
  },

  // Güvenlik tabanı (F3 K19)
  security: {
    // Uygulama origin'i dışında yalnız yerel geri döngü (Vite dev server) http origin'leri.
    loopbackHosts: ['localhost', '127.0.0.1', '[::1]'],
    // İzin işleyicisi: yalnız bunlar. `media` mikrofon ve kamera (mediaTypes yalnız 'audio'/'video' içerir; ADR-0019 §4,
    // ADR-0021); ekran yakalama vb. reddedilir.
    allowPermissions: ['fullscreen', 'window-management', 'media'],
  },

  // studio:dev: Vite dev server (eski uygulamanın 5180'i ve e2e'nin 5299'u ile çakışmasın). Port sabit → origin sabit.
  dev: {
    host: 'localhost',
    port: 5280,
  },

  // Hazır olma (dataset.studioReady / dataset.studioError) yoklaması ve --smoke
  ready: {
    pollMs: 100,
    timeoutMs: 30_000, // K26: --smoke 30 s içinde 0 ile çıkmalı
  },

  // --smoke (K75–K79; paketlide de çalışır, argv ile): hazır olunca sonda koşar, stdout'a tek `[smoke] {json}` satırı yazar,
  // başarıda 0, aksi halde 1 ile çıkar. timeoutMs tüm koşunun üst sınırı (aşımda rapor ok:false + çıkış 1).
  smoke: {
    fpsMin: 50, // 2 s rAF ortalaması (bilgi amaçlı eşik; gerçek sahne FPS'i değil)
    fpsWindowMs: 2000,
    timeoutMs: 30_000,
    reportPrefix: '[smoke] ',
    probe: {
      // Yollar src/config.js'ten türer (models.wasmPath, models.hand.path, assets.decoders.dracoDir); yalnız dosya adları burada
      wasmFile: 'vision_wasm_internal.wasm',
      dracoFile: 'draco_decoder.wasm',
      modelKey: 'hand', // appConfig.models[modelKey].path
      wasmType: 'application/wasm',
      h264Type: 'video/mp4; codecs="avc1.42E01E"',
      h264Ok: ['probably', 'maybe'],
      invalidAssetId: 'gecersiz-id', // varlik://depo/<id>: depoda yok → HTTP 4xx (404); ağ hatası = protokol kayıtsız
      // netRequests: bu şemalar dışındaki (studio/varlik hariç) her istek sayılır; yerel şemalar sayılmaz
      localSchemes: ['data:', 'blob:', 'devtools:', 'about:'],
    },
  },

  // Chromium anahtarları (app.commandLine.appendSwitch, app 'ready' öncesi). [ad, değer?]
  switches: [
    // Kontrol penceresi örtülünce/küçülünce motorun rAF'ı durmasın (projektör donmasın; F3 R4)
    ['disable-renderer-backgrounding'],
    ['disable-backgrounding-occluded-windows'],
    ['disable-background-timer-throttling'],
  ],
  // Ek anahtarlar (test/spike): STUDIO_E2E_SWITCHES = JSON dizi ya da boşlukla ayrık "--ad=değer" listesi.
  switchesEnv: 'STUDIO_E2E_SWITCHES',

  // Derleme kipi (F6 T5, ADR-0016 §3 "paketli sürümde test kancası hiç"): `vite build --mode paket` test kancası
  // kodunu derlemeden çıkarır (vite.config.js `define.__STUDIO_TEST_HOOKS__ = false`). dist/ içine bir damga yazılır;
  // run.mjs/e2e global-setup/paketle kip uyuşmazsa yeniden derler. Kipler: 'production' (varsayılan, kancalar açık) | 'paket'.
  build: {
    packMode: 'paket',
    stampFile: '.studio-build.json', // dist/ içinde: { mode }
    // Paket derlemesinde dist/**/*.js içinde bulunmaması gereken dizgeler (K18, kelime sınırıyla aranır)
    hookStrings: ['readOutput', 'setFace', 'audioFrame', 'installTestHooks'],
  },

  // run.mjs: dist/ bu girdilerden eskiyse yeniden derlenir (studio/ köküne göre)
  buildInputs: ['src', 'public', 'index.html', 'projector.html', 'vite.config.js'],
};
