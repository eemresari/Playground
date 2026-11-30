// electron/config.js — Electron kabuğunun (F3 kanıtı) tüm sayıları ve sabitleri tek yerde (ADR-0006 madde 5).
// Uygulama kodu (src/) bu dosyayı bilmez. Projektör pencere adı ve sayfası uygulama config'inden okunur (tek kaynak).
import { config as appConfig } from '../src/config.js';

export const shell = {
  appName: 'Projeksiyon Stüdyosu',

  // Kontrol penceresi
  window: {
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    backgroundColor: '#000000',
  },

  // Projektör penceresi (uygulamanın window.open'ı ile açılır; ekran seçimi T2)
  projector: {
    windowName: appConfig.output.windowName, // 'gommage-output'
    page: appConfig.output.url.replace(/^\.\//, ''), // 'output.html'
    windowed: { width: 1280, height: 720 }, // tek ekran / ana ekran / varsayılan pencere boyutu
    // Projektör ekranında pencere: 'borderless' (çerçevesiz, ekran sınırlarında; varsayılan) | 'fullscreen'
    // (gerçek tam ekran; macOS'ta ayrı Space açar, o yüzden varsayılan değil).
    mode: 'borderless',
    preferredDisplayId: null, // null: ana olmayan ilk ekran. Menüden seçim çalışma süresince bunu geçer.
    // İkinci ekran varsa uygulama hazır olunca projektör penceresini kendisi açar (--smoke'ta açmaz).
    autoOpen: true,
    // Kontrol penceresinde tıklanan düğme (uygulama kodu değişmez; F5'te platform adaptörüne taşınır)
    openButtonSelector: 'button[title="Projektör penceresini aç"]',
    backgroundColor: '#000000', // ADR-0006: saf siyah zemin
    title: 'Projektör',
    // Çerçeve değişimi için kapatıp yeniden açarken: pencere görünene dek en çok `attempts` kez, `intervalMs` arayla dene
    reopen: { attempts: 20, intervalMs: 150 },
  },

  // Test: STUDIO_E2E=1 iken bu değişkendeki JSON ekran listesi gerçek ekranların yerine geçer
  // ([{ id, bounds: { x, y, width, height }, label?, primary? }]; hiçbiri primary değilse ilki ana ekran).
  fakeDisplaysEnv: 'STUDIO_FAKE_DISPLAYS',

  // Yalnız geliştirme/test (app.isPackaged değilken) dikkate alınan ortam değişkenleri. Paketli sürümde hepsi yok
  // sayılır; tek geçerli başlangıç origin'i studio://app.
  devEnv: ['STUDIO_URL', 'STUDIO_E2E', 'STUDIO_E2E_SWITCHES', 'STUDIO_USER_DATA', 'STUDIO_FAKE_DISPLAYS'],

  // Üretim modu: dist/ özel protokolle sunulur. Origin sabit (studio://app) → localStorage açılışlar arasında kalır.
  protocol: {
    scheme: 'studio',
    host: 'app',
    index: 'index.html',
    distDir: 'dist', // app/ köküne göre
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
      '.task': 'application/octet-stream',
      '.tflite': 'application/octet-stream',
      '.mp4': 'video/mp4',
      '.webm': 'video/webm',
      '.y4m': 'application/octet-stream',
      '.txt': 'text/plain; charset=utf-8',
    },
  },

  // Güvenlik tabanı (K19)
  security: {
    // Uygulama origin'i dışında yalnız yerel geri döngü (Vite dev server, B planı yerel HTTP) http origin'leri.
    loopbackHosts: ['localhost', '127.0.0.1', '[::1]'],
    // İzin işleyicisi: yalnız bunlar. media yalnız video (ses yok).
    allowPermissions: ['media', 'fullscreen', 'window-management'],
  },

  // studio:dev: Vite dev server (kullanıcının `npm run dev` 5173'ü ve e2e'nin 5199'u ile çakışmasın). Port sabit →
  // origin sabit (localStorage).
  dev: {
    host: 'localhost',
    port: 5180,
  },

  // Hazır olma (dataset.studioReady) yoklaması ve --smoke
  ready: {
    pollMs: 100,
    timeoutMs: 30_000, // K18: --smoke 30 s içinde 0 ile çıkmalı
  },

  // Chromium anahtarları (app.commandLine.appendSwitch, app 'ready' öncesi). [ad, değer?]
  // T1 spike (macOS arm64, Electron 45.5.0 / Chromium 156): ayrıntı ve hangisinin gerektiği raporda.
  switches: [
    // R4: kontrol penceresi örtülünce/küçülünce motorun rAF'ı durmasın (projektör donmasın)
    ['disable-renderer-backgrounding'],
    ['disable-backgrounding-occluded-windows'],
    ['disable-background-timer-throttling'],
  ],
  // Ek anahtarlar (test/spike): STUDIO_E2E_SWITCHES = JSON dizi ya da boşlukla ayrık "--ad=değer" listesi.
  switchesEnv: 'STUDIO_E2E_SWITCHES',

  // Uygulamanın ihtiyaç duyduğu modeller (run.mjs başlamadan önce denetler; indirme yapmaz)
  requiredModels: [
    appConfig.mediapipe.models[appConfig.mediapipe.defaultModel].path,
    appConfig.mediapipe.models[appConfig.face.model].path,
  ].map((p) => `public/${p.replace(/^\.\//, '')}`),

  // run.mjs: dist/ bu girdilerden eskiyse yeniden derlenir (app/ köküne göre)
  buildInputs: ['src', 'public', 'index.html', 'vite.config.js'],

  // Telefon kumandası (T3, ADR-0007 kanıtı; mesaj biçimi protokol kararı değil). Sunucu menüden açılınca başlar,
  // QR penceresi kapanınca durur. Ortam: STUDIO_REMOTE_HOST (QR'a yazılan adres; e2e 127.0.0.1),
  // STUDIO_REMOTE_PORT (0 = işletim sistemi seçer; e2e çakışmasın diye).
  remote: {
    port: 8790,
    // Telefonun erişebilmesi için tüm arayüzler. RİSK KABUL (kanıt fazı): VPN ve diğer genel arayüzler de dinlenir
    // (erişim yalnız ≥128 bit token ile). Kumanda fazında ADR-0007 kapsamında tek arayüze bağlanacak.
    bindHost: '0.0.0.0',
    hostEnv: 'STUDIO_REMOTE_HOST',
    portEnv: 'STUDIO_REMOTE_PORT',
    phonePage: 'remote/phone.html', // electron/ köküne göre; tek sunulan dosya (GET /)
    tokenParam: 't', // http://adres:port/?t=<token> (sayfa ve WebSocket aynı token)
    tokenBytes: 16, // 128 bit, base64url = 22 karakter
    maxClients: 8,
    maxPayloadBytes: 1024,
    heartbeatMs: 5000, // ws ping aralığı; bir sonraki aralığa dek pong yoksa istemci terminate edilir (0 = kapalı)
    maxMessagesPerSec: 50, // istemci başına; aşan mesajlar yok sayılır (telefon sayfası en çok ~10/sn gönderir)
    // Sanal/özel arayüz adları: aday listesinde sona itilir (QR'a gerçek Wi-Fi/Ethernet adresi girsin)
    virtualInterfacePattern: '(docker|veth|br-|vmnet|vboxnet|vethernet|wsl|hyper-v|virtualbox|utun|tailscale|zerotier|bridge|awdl|llw)',
    // Telefon sayfası (stüdyo sayfayı sunarken JSON olarak gömer)
    phone: {
      pingCount: 20, // otomatik ölçüm (p50/p95); ?n= ile değiştirilebilir (en çok maxPingCount)
      maxPingCount: 200,
      pingIntervalMs: 100,
      reconnectMs: 1000,
    },
    // QR penceresi
    window: { width: 560, height: 820, backgroundColor: '#000000', title: 'Telefon kumandası' },
    page: 'pages/remote.html', // electron/ köküne göre
    preload: 'preload.cjs', // electron/ köküne göre
    qr: { margin: 4, errorCorrectionLevel: 'M', size: 360 }, // margin: modül sayısı (sessiz bölge)
    recentMessages: 10, // QR penceresinde görünen son mesaj sayısı
  },
};
