// assets.js: operatörlere verilen yerel varlık yükleyicileri (ctx.assets; ADR-0018 §3). F6a: font (MSDF atlası).
// F6b texture/video/gltf ekler. Varlıklar yerelde (ADR-0006): göreli URL, çalışma anında dış ağ yok.
// Önbellek sahibi bu modüldür: `font(id)` aynı kimlik için tek `{ font, texture }` döner (yükleme sürerken de aynı
// söz). Doku paylaşımlıdır: operatör `dispose`'unda bırakmaz, `assets.dispose()` (renderer.dispose) bırakır.
// Ayarlar config.assets'ten (src/config.js). Yükleyiciler enjekte edilebilir (Node'da Vitest); varsayılanlar three'nin FileLoader/TextureLoader'ı.

import { FileLoader, TextureLoader, NoColorSpace } from 'three/webgpu';

function defaultBase() {
  return (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
}

/**
 * @param {object} [o]
 * @param {{ fontDir: string, fontIdPattern: string, baseUrl?: string }} o.config platform config.assets
 * @param {(url: string) => Promise<object>} [o.loadJson] atlas JSON yükleyici
 * @param {(url: string) => Promise<import('three').Texture>} [o.loadTexture] atlas PNG yükleyici
 */
export function createAssets({ config, loadJson, loadTexture }) {
  const c = config; // platform config.assets ({ fontDir, fontIdPattern }) + isteğe bağlı baseUrl
  const base = (c.baseUrl ?? defaultBase()).replace(/\/?$/, '/');
  const idRe = new RegExp(c.fontIdPattern);
  const json =
    loadJson ??
    (async (url) => {
      const loader = new FileLoader();
      loader.setResponseType('json');
      return loader.loadAsync(url);
    });
  const png = loadTexture ?? ((url) => new TextureLoader().loadAsync(url));

  /** @type {Map<string, Promise<{ id: string, font: object, texture: import('three').Texture }>>} */
  const fonts = new Map();
  const loaded = new Set();
  let disposed = false;

  const api = {
    /**
     * MSDF font atlası: BMFont JSON + PNG dokusu. Aynı kimlik önbellekten döner; hata önbelleğe girmez.
     * @param {string} id atlas adı (public/fonts/msdf/<id>.{json,png}), örn. 'manrope-700'
     * @returns {Promise<{ id: string, font: object, texture: import('three').Texture }>}
     */
    font(id) {
      if (disposed) return Promise.reject(new Error('assets kapatıldı'));
      if (typeof id !== 'string' || !idRe.test(id)) return Promise.reject(new TypeError(`geçersiz font kimliği: ${String(id)}`));
      let p = fonts.get(id);
      if (!p) {
        const url = `${base}${c.fontDir.replace(/^\/+|\/+$/g, '')}/${id}`;
        p = Promise.all([json(`${url}.json`), png(`${url}.png`)]).then(([font, texture]) => {
          // MSDF kanalları veri: renk dönüşümü yok (median(r,g,b) doğrusal okunmalı)
          texture.colorSpace = NoColorSpace;
          texture.needsUpdate = true;
          if (disposed) texture.dispose();
          else loaded.add(id);
          return { id, font, texture };
        });
        p.catch(() => fonts.delete(id));
        fonts.set(id, p);
      }
      return p;
    },
    /** Yüklenmiş kimlikler (test/stats). */
    get loadedFonts() {
      return [...loaded];
    },
    /** Önbelleğin dokularını bırakır. Renderer kapanırken çağrılır; sonrasında `font` reddeder. */
    async dispose() {
      disposed = true;
      const all = [...fonts.values()];
      fonts.clear();
      loaded.clear();
      for (const p of all) (await p.catch(() => null))?.texture.dispose();
    },
  };
  return api;
}
