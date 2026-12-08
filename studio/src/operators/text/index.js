// text: MSDF metin (kind: 'object'). Glif yerleşimi three-msdf-text-utils 1.2.1 (yalnız src/ alt modülleri: ana giriş
// paketlenmiş ikinci three getirir, CATALOG [3g1]); atlaslar public/fonts/msdf (scripts/make-font-atlas.mjs, ctx.assets.font).
// Kurallar ve sözleşme: operators/README.md. Yüz koruma ve siyah zemin platformdadır; bu dosya yalnız kendi
// nesnesini çizer ve materyal opaklığını ctx.opacity ile çarpar.
// Atlasta olmayan karakter çizilmez; düğüm başına her karakter için bir kez console.warn.

import * as THREE from 'three/webgpu';
import MSDFTextGeometry from 'three-msdf-text-utils/src/MSDFTextGeometry/index.js';
import MSDFTextNodeMaterial from 'three-msdf-text-utils/src/MSDFTextNodeMaterial/index.js';
import { textConfig as C } from './config.js';
import { atlasCodes, sanitizeText, anchorOf } from './layout.js';
import thumbnail from './thumb.svg?raw';

const DEG = Math.PI / 180;

export default {
  id: 'text',
  kind: 'object',
  name: 'Metin',
  description: 'Türkçe karakter destekli yazı (MSDF, keskin ölçeklenir).',
  tags: ['temel', 'metin', 'yazı'],
  category: 'Geometri',
  thumbnail,
  order: C.order,

  /** Düzenle görünümü (ADR-0029 §2.6): konum x/y, boyut `size` (tek ölçek `s`), döndürme `rotation`. */
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'size' } },

  params: {
    text: { type: 'text', default: C.defaults.text, maxLength: C.maxLength, label: 'Metin', group: 'temel' },
    font: {
      type: 'enum',
      options: Object.entries(C.fonts).map(([value, f]) => ({ value, label: f.label })),
      default: C.defaults.font,
      label: 'Yazı tipi',
      group: 'temel',
    },
    size: { type: 'number', ...C.ranges.size, default: C.defaults.size, label: 'Boyut', group: 'temel', bindable: true },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Konum X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Konum Y', group: 'temel', bindable: true },
    rotation: { type: 'number', ...C.ranges.rotation, default: C.defaults.rotation, unit: '°', label: 'Döndürme', group: 'temel', bindable: true },
    color: { type: 'color', default: C.defaults.color, label: 'Renk', group: 'temel' },
    align: { type: 'enum', options: C.aligns, default: C.defaults.align, label: 'Hizalama', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} ctx */
  async create(ctx) {
    // Her yazı tipinin atlası (ctx.assets önbelleğinde, paylaşımlı: dispose'ta bırakılmaz) ve kendi materyali:
    // MSDF materyalinin `map`'i kurulumda sabitlenir
    const loaded = await Promise.all(Object.entries(C.fonts).map(async ([key, f]) => [key, await ctx.assets.font(f.atlas)]));
    const fonts = {};
    for (const [key, { font, texture }] of loaded) {
      const material = new MSDFTextNodeMaterial({ map: texture, color: C.defaults.color, transparent: true });
      material.depthTest = false;
      material.depthWrite = false;
      material.side = THREE.DoubleSide;
      // Kenar koyulaşması yok: dolgu rengi düz (kütüphanenin varsayılanı kenarı siyaha karıştırır)
      material.colorNode = material.color;
      // Katman opaklığı materyalin kendi opaklık düğümüyle (uOpacity x kapsama) çarpılır (ADR-0018 §3)
      if (ctx.opacity) material.opacityNode = ctx.opacity.mul(material.opacityNode);
      fonts[key] = { font, texture, codes: atlasCodes(font), material };
    }

    const root = new THREE.Group(); // konum + döndürme çapada
    const mesh = new THREE.Mesh(undefined, fonts[C.defaults.font].material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    root.add(mesh);

    const warned = new Set();
    const cur = { text: '', font: C.defaults.font, align: C.defaults.align, size: C.defaults.size };
    let geometry = null;
    let anchor = { ax: 0, cy: 0 };
    let lineHeightPx = 1;
    let glyphs = 0;
    let boundsCache = { w: C.bounds.min, h: C.bounds.min }; // rebuild/size değişiminde güncellenir; bounds() hesap yapmaz
    let layoutInfo = null; // { width, lines } (atlas px)

    function place() {
      const s = cur.size / lineHeightPx;
      mesh.scale.set(s, -s, s); // atlas y aşağı, dünya y yukarı
      mesh.position.set(-anchor.ax * s, anchor.cy * s, 0);
      // Gerçek ölçü: MSDF yerleşiminin genişliği (px) x ölçek; yükseklik = satır sayısı x satır yüksekliği (= size)
      const min = C.bounds.min;
      // ox/oy: kutu merkezinin (x,y)'ye göre yerel ofseti (döndürmeden önce). Sol hizada metin (x,y)'den sağa, sağ hizada sola uzanır;
      // dikey hizalama hep ortalı (anchorOf.cy) → oy = 0 (ADR-0029 bounds ox/oy).
      if (layoutInfo && glyphs > 0) {
        const textW = layoutInfo.width * s;
        const ox = cur.align === 'left' ? textW / 2 : cur.align === 'right' ? -textW / 2 : 0;
        boundsCache = { w: Math.max(textW, min), h: Math.max(layoutInfo.lines * cur.size, min), ox, oy: 0 };
      } else {
        boundsCache = { w: Math.max(cur.size * C.bounds.emptyWidthRatio, min), h: Math.max(cur.size, min), ox: 0, oy: 0 };
      }
    }

    function rebuild() {
      const f = fonts[cur.font];
      const { text, missing } = sanitizeText(cur.text, f.codes);
      for (const ch of missing) {
        const k = `${cur.font}:${ch}`;
        if (warned.has(k)) continue;
        warned.add(k);
        console.warn(`[metin] "${ch}" (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}) ${C.fonts[cur.font].label} atlasında yok; çizilmez.`);
      }
      const next = new MSDFTextGeometry({ text, font: f.font, align: cur.align });
      mesh.geometry = next;
      geometry?.dispose();
      geometry = next;
      glyphs = next.visibleGlyphs.length;
      lineHeightPx = next.layout.lineHeight || f.font.common.lineHeight || 1;
      anchor = anchorOf(next.layout, cur.align);
      layoutInfo = { width: next.layout.width, lines: Math.max(1, next.layout.linesTotal || 1) };
      mesh.material = f.material;
      mesh.visible = glyphs > 0; // boş geometri çizilmez
      place();
    }

    return {
      objects: [root],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        let dirty = false;
        for (const key of ['text', 'font', 'align']) {
          if (has(key) && params[key] !== cur[key]) {
            cur[key] = params[key];
            dirty = true;
          }
        }
        if (!geometry) dirty = true; // ilk çağrı
        if (has('size')) cur.size = params.size;
        if (dirty) rebuild();
        else if (has('size')) place();
        if (has('x') || has('y')) root.position.set(params.x, params.y, 0);
        if (has('rotation')) root.rotation.z = params.rotation * DEG;
        if (has('color')) for (const f of Object.values(fonts)) f.material.color.value.set(params.color);
      },

      /** Düzenle sınırı (dünya birimi, döndürmeden önce): gerçek metin bloğu; merkez (x,y) + (ox,oy) (sol/sağ hizada ofsetli); boş metinde küçük yer tutucu kutu. */
      bounds: () => boundsCache,

      /** Test/stats: çizilen glif sayısı. */
      stats: () => [{ label: 'Glif', value: String(glyphs) }],

      dispose() {
        geometry?.dispose();
        geometry = null;
        for (const f of Object.values(fonts)) f.material.dispose(); // atlas dokusu ctx.assets'in (paylaşımlı)
      },
    };
  },
};
