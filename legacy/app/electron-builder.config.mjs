// electron-builder yapılandırması (ADR-0014): yalnız paketlenmemiş klasör hedefi (dir). `npm run paketle` kullanır.
// Windows: release/win-unpacked/Projeksiyon Studyosu.exe · macOS: release/mac-<arch>/Projeksiyon Studyosu.app (Finder adı: Projeksiyon Stüdyosu)
// Her platform kendi makinesinde paketlenir (çapraz paketleme yok). İmza/notarizasyon/yükleyici sonraki faz.
import { shell } from './electron/config.js';

// macOS: paket adı ASCII olmalı. 'ü' içeren ad .app ve Helper adlarında NFD'ye dönüşür (u + U+0308); Electron'un yardımcı
// süreç aramasıyla eşleşmez ve paketli uygulama açılışta SIGTRAP ile çöker (T8'de ölçüldü, Electron 45.5.0, macOS arm64).
// Finder'da görünen ad CFBundleDisplayName ile Türkçe kalır. Windows'ta da dosya adı ASCII (denenmemiş platformda yol/kodlama
// riski almamak için); pencere başlığı uygulamadan gelir, Türkçe kalır.
const asciiName = shell.appName.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const fileName = asciiName;

export default {
  appId: 'studio.projeksiyon.app',
  productName: fileName,
  executableName: fileName,
  directories: { output: 'release' },
  // Ana süreç: ESM, asar içinden çalışır. electron/config.js ../src/config.js'i okur → o da pakette olmalı.
  files: [
    'package.json',
    'electron/**/*',
    '!electron/run.mjs', // geliştirme başlatıcısı (vite/electron ister), pakette gereksiz
    'src/config.js',
    'dist/**/*', // vite çıktısı: index.html, output.html, assets, models (~60 MB), mediapipe/wasm, fontlar, dokular
    // node_modules: yalnız ana sürecin çalışma anı bağımlılıkları (ws, qrcode ve bunların ağacı). Tarayıcı tarafı
    // paketleri Vite ile dist/ içine gömülüdür; tekrar kopyalanmasın.
    '!node_modules/{three,gsap,three-msdf-text-utils,@mediapipe}{,/**}',
  ],
  // asar içinden wasm/.task/.tflite özel protokolle (fs.readFile → Response) servis edilir; Electron fs'i asar'ı
  // okur, bu yüzden asarUnpack gerekmedi (T8 doğrulaması: smoke). Gerekirse: asarUnpack: ['dist/models/**', 'dist/mediapipe/**'].
  asar: true,
  mac: {
    category: 'public.app-category.graphics-design',
    target: [{ target: 'dir' }],
    extendInfo: {
      CFBundleDisplayName: shell.appName,
      NSCameraUsageDescription: 'Stüdyo, siluet ve hareket algılamak için kamerayı kullanır. Görüntü cihazdan çıkmaz.',
    },
    // Geliştirici sertifikası yok (ADR-0014). Info.plist değişince Electron'un imzası geçersiz olur ve Apple Silicon
    // süreci öldürür (SIGTRAP) → ad-hoc imza ('-'). Ad-hoc + hardened runtime kitaplık doğrulamasında takılır → kapalı.
    // Başka Mac'te ilk açılışta Gatekeeper uyarısı verir (sağ tık › Aç).
    identity: '-',
    hardenedRuntime: false,
  },
  win: {
    target: [{ target: 'dir' }],
  },
  // Yerel kütüphane derlemesi gerekmez (ws/qrcode saf JS)
  npmRebuild: false,
};
