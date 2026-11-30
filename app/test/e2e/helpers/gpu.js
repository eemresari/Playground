// WebGPU doğrulama: three sessizce WebGL'e düşebilir; headless shell SwiftShader verir. İkisi de testi düşürür.
import { expect } from '@playwright/test';

export async function gpuInfo(page) {
  return page.evaluate(async () => {
    const a = await navigator.gpu?.requestAdapter();
    const info = a?.info ?? null;
    const r = window.gommage.engine.renderer;
    return {
      adapter: a ? { vendor: info?.vendor ?? '', architecture: info?.architecture ?? '', description: info?.description ?? '', isFallbackAdapter: info?.isFallbackAdapter ?? a.isFallbackAdapter ?? null } : null,
      isWebGPUBackend: r.backend?.isWebGPUBackend === true,
      backend: r.backend?.constructor?.name ?? '',
    };
  });
}

export function assertRealWebGPU(info) {
  expect(info.adapter, 'navigator.gpu adaptörü yok').not.toBeNull();
  expect(info.isWebGPUBackend, `three WebGPU backend değil (${info.backend}): sessiz WebGL düşüşü`).toBe(true);
  expect(info.adapter.architecture, 'yazılımsal adaptör (SwiftShader): channel: "chromium" gerekli').not.toBe('swiftshader');
  // Yeni Chrome'da alan GPUAdapterInfo'da; hiçbir yerde yoksa (null) architecture kontrolü yeterli sayılır
  expect(info.adapter.isFallbackAdapter, 'fallback (yazılımsal) adaptör').not.toBe(true);
}
