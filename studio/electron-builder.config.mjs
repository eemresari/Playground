// electron-builder yapılandırması (ADR-0014): yalnız paketlenmemiş klasör hedefi (dir). `npm run paketle` kullanır.
// legacy/app/electron-builder.config.mjs'ten evrildi (kamera izni, model/MediaPipe dışlamaları F5'te yok).
// Windows: release/win-unpacked/Projeksiyon Studyosu.exe · macOS: release/mac-<arch>/Projeksiyon Studyosu.app (Finder adı: Projeksiyon Stüdyosu)
// Her platform kendi makinesinde paketlenir (çapraz paketleme yok). İmza/notarizasyon/yükleyici sonraki faz.
import { shell } from './electron/config.js';

// macOS: paket adı ASCII olmalı. 'ü' içeren ad .app ve Helper adlarında NFD'ye dönüşür (u + U+0308); Electron'un yardımcı
// süreç aramasıyla eşleşmez ve paketli uygulama açılışta SIGTRAP ile çöker (F3 T8'de ölçüldü, Electron 45.5.0, macOS arm64).
// Finder'da görünen ad CFBundleDisplayName ile Türkçe kalır. Windows'ta da dosya adı ASCII; pencere başlığı uygulamadan gelir.
const asciiName = shell.appName.normalize('NFD').replace(/[̀-ͯ]/g, '');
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
    'dist/**/*', // vite çıktısı: index.html, projector.html, assets
    // node_modules: ana sürecin çalışma anı bağımlılığı yok. Tarayıcı tarafı paketleri Vite ile dist/ içine gömülüdür.
    '!node_modules/{three,immer,valibot,realtime-bpm-analyzer}{,/**}',
  ],
  asar: true,
  mac: {
    category: 'public.app-category.graphics-design',
    target: [{ target: 'dir' }],
    extendInfo: {
      CFBundleDisplayName: shell.appName,
      // Mikrofon izin istemi metni (ADR-0019 §4). Yoksa macOS paketli uygulamada sessizce reddeder.
      NSMicrophoneUsageDescription: 'Projeksiyon Stüdyosu, görüntüyü sese tepki verecek şekilde çalıştırmak için mikrofonu kullanır.',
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
  npmRebuild: false, // yerel modül yok
};
