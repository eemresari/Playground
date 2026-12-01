// WebGPU doğrulama: three sessizce WebGL'e düşebilir; headless shell SwiftShader verir. İkisi de testi düşürür.
import { expect } from '@playwright/test';

/** Adaptör bilgisi + uygulamanın bildirdiği backend (dataset.studioBackend). Uygulama olmadan da çalışır (backend ''). */
export async function gpuInfo(page) {
  return page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter();
    const info = a?.info ?? null;
    return {
      adapter: a
        ? {
            vendor: info?.vendor ?? '',
            architecture: info?.architecture ?? '',
            description: info?.description ?? '',
            isFallbackAdapter: info?.isFallbackAdapter ?? a.isFallbackAdapter ?? null,
          }
        : null,
      backend: document.documentElement.dataset.studioBackend ?? '',
    };
  });
}

/** Gerçek GPU adaptörü (SwiftShader/fallback değil). `requireBackend`: uygulama 'webgpu' bildirmiş olmalı (K19). */
export function assertRealWebGPU(info, { requireBackend = true } = {}) {
  expect(info.adapter, 'navigator.gpu adaptörü yok').not.toBeNull();
  expect(info.adapter.architecture, 'yazılımsal adaptör (SwiftShader): channel: "chromium" gerekli').not.toBe('swiftshader');
  expect(info.adapter.isFallbackAdapter, 'fallback (yazılımsal) adaptör').not.toBe(true);
  if (requireBackend) expect(info.backend, 'dataset.studioBackend webgpu değil: sessiz WebGL düşüşü').toBe('webgpu');
}
