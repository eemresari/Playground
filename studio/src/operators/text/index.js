// text: MSDF metin (kind: 'object'). Glif yerleşimi three-msdf-text-utils 1.2.1 (yalnız src/ alt modülleri: ana giriş
// paketlenmiş ikinci three getirir, CATALOG [3g1]); atlaslar public/fonts/msdf (scripts/make-font-atlas.mjs, ctx.assets.font).
// Kurallar ve sözleşme: operators/README.md. Yüz koruma ve siyah zemin platformdadır; bu dosya yalnız kendi
// nesnesini çizer ve materyal opaklığını ctx.opacity ile çarpar.
// Atlasta olmayan karakter çizilmez; düğüm başına her karakter için bir kez console.warn.

import * as THREE from 'three/webgpu';
import MSDFTextGeometry from 'three-msdf-text-utils/src/MSDFTextGeometry/index.js';
import MSDFTextNodeMaterial from 'three-msdf-text-utils/src/MSDFTextNodeMaterial/index.js';
import { textConfig as C } from './config.js';
import { atlasCodes, sanitizeText, anchorOf, applyCase, resolveLocale, wrapWords, wordGlyphCountsByToken } from './layout.js';
import thumbnail from './thumb.svg?raw';
import { localFonts } from '../_shared/localFonts.js';

const DEG = Math.PI / 180;
/** Yerleşik (OFL, repoda) + yerel (git dışı, `npm run fonts:local`) fontlar; yerel olanlar listenin sonunda. */
const FONTS = { ...C.fonts, ...localFonts };

let seq = 0; // lirik tüketici kimliği (ctx'te düğüm kimliği yok)
const SOURCES = [
  { value: 'sabit', label: 'Sabit metin' },
  { value: 'satir', label: 'Lirik satırı' },
  { value: 'sarki', label: 'Şarkı adı' },
  { value: 'sanatci', label: 'Sanatçı' },
  { value: 'sarkiSanatci', label: 'Şarkı · Sanatçı' },
];
const REVEALS = [
  { value: 'tum', label: 'Hepsi birden' },
  { value: 'kelime', label: 'Kelime kelime' },
];

/** Lirik karesinden (null olabilir) kaynak metni. */
function lyricText(source, f) {
  if (!f) return '';
  switch (source) {
    case 'satir': return String(f.line ?? '');
    case 'sarki': return String(f.track?.name ?? '');
    case 'sanatci': return String(f.track?.artist ?? '');
    case 'sarkiSanatci': {
      const n = f.track?.name ?? '';
      const a = f.track?.artist ?? '';
      return n && a ? `${n} · ${a}` : n || a;
    }
    default: return '';
  }
}

export default {
  id: 'text',
  kind: 'object',
  name: 'Metin',
  description: 'Türkçe karakter destekli yazı (MSDF, keskin ölçeklenir).',
  tags: ['temel', 'metin', 'yazı'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  needs: ['lyrics'],

  /** Düzenle görünümü (ADR-0029 §2.6): konum x/y, boyut `size` (tek ölçek `s`), döndürme `rotation`. */
  edit: { pos: ['x', 'y'], rotation: 'rotation', size: { s: 'size' } },

  params: {
    text: { type: 'text', default: C.defaults.text, maxLength: C.maxLength, label: 'Metin', group: 'temel' },
    font: {
      type: 'enum',
      options: Object.entries(FONTS).map(([value, f]) => ({ value, label: f.label })),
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
    source: { type: 'enum', options: SOURCES, default: 'sabit', label: 'Metin kaynağı', group: 'gelismis' },
    reveal: { type: 'enum', options: REVEALS, default: 'tum', label: 'Beliriş', group: 'gelismis' },
    maxChars: { type: 'number', min: C.wrap.maxChars.off, max: C.wrap.maxChars.max, step: C.wrap.maxChars.step, default: C.defaults.maxChars, label: 'Satır en çok karakter (0 = kapalı)', group: 'gelismis', bindable: false },
    maxWords: { type: 'number', min: C.wrap.maxWords.off, max: C.wrap.maxWords.max, step: C.wrap.maxWords.step, default: C.defaults.maxWords, label: 'Satır en çok kelime (0 = kapalı)', group: 'gelismis', bindable: false },
    wrapWidth: { type: 'number', ...C.wrap.wrapWidth, default: C.defaults.wrapWidth, label: 'Sarma genişliği (0 = kapalı)', group: 'gelismis', bindable: false },
    lineHeight: { type: 'number', ...C.ranges.lineHeight, default: C.defaults.lineHeight, label: 'Satır aralığı', group: 'gelismis', bindable: false },
    letterSpacing: { type: 'number', ...C.ranges.letterSpacing, default: C.defaults.letterSpacing, unit: 'em', label: 'Harf aralığı', group: 'gelismis', bindable: false },
    case: { type: 'enum', options: C.cases, default: C.defaults.case, label: 'Harf biçimi', group: 'gelismis' },
  },

  /** @param {import('../types.js').OperatorContext} ctx */
  async create(ctx) {
    // Yazı tipi atlasları seçilince yüklenir (ctx.assets önbelleğinde, paylaşımlı: dispose'ta bırakılmaz); her birinin
    // kendi materyali var: MSDF materyalinin `map`'i kurulumda sabitlenir. Varsayılan font kurulumda hazır.
    /** @type {Record<string, { font: object, texture: import('three').Texture, codes: Set<number>, material: any }>} */
    const fonts = {};
    const loading = new Map(); // anahtar → Promise
    const failed = new Set(); // yüklenemeyen anahtarlar (varsayılana düşülür)
    let color = C.defaults.color;
    let disposed = false;

    function addFont(key, { font, texture }) {
      const material = new MSDFTextNodeMaterial({ map: texture, color, transparent: true });
      material.depthTest = false;
      material.depthWrite = false;
      material.side = THREE.DoubleSide;
      // Kenar koyulaşması yok: dolgu rengi düz (kütüphanenin varsayılanı kenarı siyaha karıştırır)
      material.colorNode = material.color;
      // Katman opaklığı materyalin kendi opaklık düğümüyle (uOpacity x kapsama) çarpılır (ADR-0018 §3)
      if (ctx.opacity) material.opacityNode = ctx.opacity.mul(material.opacityNode);
      fonts[key] = { font, texture, codes: atlasCodes(font), material };
    }

    /** Atlası yükler (tekrar çağrı aynı sözü döndürür); yüklenince istenen font hâlâ buysa yeniden kurar. */
    function requestFont(key) {
      if (fonts[key] || failed.has(key) || loading.has(key)) return;
      const p = ctx.assets.font(FONTS[key].atlas).then(
        (a) => {
          loading.delete(key);
          if (disposed) return;
          addFont(key, a);
          if (cur.font === key) sync();
        },
        (e) => {
          loading.delete(key);
          failed.add(key);
          console.warn(`[metin] ${FONTS[key].label} atlası yüklenemedi (${e?.message ?? e}); ${FONTS[C.defaults.font].label} kullanılıyor.`);
          if (!disposed && cur.font === key) sync();
        },
      );
      loading.set(key, p);
    }

    addFont(C.defaults.font, await ctx.assets.font(FONTS[C.defaults.font].atlas));
    let shownFont = C.defaults.font; // geometrinin kurulduğu font

    /** Çizilecek font: istenen yüklüyse o; yükleniyorsa eldeki (geçişte boş kare yok), ilk kurulumda null (yanlış fontla
     *  bir kare görünmesin); bilinmiyor/yüklenemediyse varsayılan. */
    function fontKey() {
      const want = FONTS[cur.font] && !failed.has(cur.font) ? cur.font : C.defaults.font;
      if (fonts[want]) return want;
      requestFont(want);
      return geometry ? shownFont : null;
    }

    const root = new THREE.Group(); // konum + döndürme çapada
    const mesh = new THREE.Mesh(undefined, fonts[C.defaults.font].material);
    mesh.frustumCulled = false;
    mesh.visible = false;
    root.add(mesh);

    const warned = new Set();
    const cur = {
      text: '', font: C.defaults.font, align: C.defaults.align, size: C.defaults.size,
      source: 'sabit', reveal: 'tum', maxChars: 0, maxWords: 0, wrapWidth: 0, lineHeight: 1, letterSpacing: 0, case: 'asis',
    };
    const lyrics = ctx?.inputs?.lyrics ?? null;
    const consumerId = `text#${++seq}`;
    let consuming = false;
    let lyric = { text: '', shown: 0 }; // son lirik karesi (kaynak ≠ sabit)
    let signature = null; // son kurulumun metin + yerleşim imzası
    let counts = []; // kelime sonu kümülatif glif sayıları (sanitize sonrası metin)
    let totalGlyphs = 0;
    let builds = 0;
    let drawn = -1; // setDrawRange'e verilen glif sayısı
    let geometry = null;
    let anchor = { ax: 0, cy: 0 };
    let lineHeightPx = 1;
    let glyphs = 0; // görünür (çizilen) glif
    let boundsCache = { w: C.bounds.min, h: C.bounds.min }; // rebuild/size değişiminde güncellenir; bounds() hesap yapmaz
    let layoutInfo = null; // { width, lines } (atlas px)

    function place() {
      const s = scaleOf();
      mesh.scale.set(s, -s, s); // atlas y aşağı, dünya y yukarı
      mesh.position.set(-anchor.ax * s, anchor.cy * s, 0);
      // Gerçek ölçü: MSDF yerleşiminin genişliği (px) x ölçek; yükseklik = satır sayısı x satır yüksekliği (= size)
      const min = C.bounds.min;
      // ox/oy: kutu merkezinin (x,y)'ye göre yerel ofseti (döndürmeden önce). Sol hizada metin (x,y)'den sağa, sağ hizada sola uzanır;
      // dikey hizalama hep ortalı (anchorOf.cy) → oy = 0 (ADR-0029 bounds ox/oy).
      if (layoutInfo && totalGlyphs > 0) {
        const textW = layoutInfo.width * s;
        const ox = cur.align === 'left' ? textW / 2 : cur.align === 'right' ? -textW / 2 : 0;
        boundsCache = { w: Math.max(textW, min), h: Math.max(layoutInfo.lines * cur.size * cur.lineHeight, min), ox, oy: 0 };
      } else {
        boundsCache = { w: Math.max(cur.size * C.bounds.emptyWidthRatio, min), h: Math.max(cur.size, min), ox: 0, oy: 0 };
      }
    }

    /** Atlas pikseli → dünya ölçeği: `size` = temel satır yüksekliği (lineHeight çarpanından bağımsız). */
    const scaleOf = () => cur.size / (lineHeightPx || 1);

    const sourceText = () => (cur.source === 'sabit' ? cur.text : lyric.text);

    /**
     * Metin hattı: kaynak → büyük/küçük harf → sarma → atlas temizliği. Yerleşim yalnız imza değişince kurulur.
     * wrapWidth açıkken sarma genişliği atlas birimine çevrilip `wrap.quantPx` adımına yuvarlanır: `size` sinyale bağlıysa
     * yalnız bu adım geçildikçe yeniden kurulur (aynı yuvarlanmış değerde size değişimi kurulum yapmaz).
     */
    function sync() {
      const key = fontKey();
      if (!key) return; // atlas yükleniyor; yüklenince requestFont yeniden çağırır
      const f = fonts[key];
      lineHeightPx = f.font.common.lineHeight || 1;
      const q = C.wrap.quantPx;
      const wrapPx = cur.wrapWidth > 0 ? Math.max(q, Math.round(cur.wrapWidth / scaleOf() / q) * q) : 0;
      const raw = sourceText();
      const sig = `${key}|${cur.align}|${cur.case}|${cur.maxChars}|${cur.maxWords}|${wrapPx}|${cur.lineHeight}|${cur.letterSpacing}|${raw}`;
      if (sig !== signature) {
        signature = sig;
        shownFont = key;
        rebuild(f, raw, wrapPx);
      }
      applyReveal();
    }

    function rebuild(f, raw, wrapPx) {
      const locale = resolveLocale(raw, C.locale, C.turkishLetters);
      const wrapped = wrapWords(applyCase(raw, cur.case, locale), { maxChars: cur.maxChars, maxWords: cur.maxWords });
      const { text, missing } = sanitizeText(wrapped, f.codes);
      for (const ch of missing) {
        const k = `${shownFont}:${ch}`;
        if (warned.has(k)) continue;
        warned.add(k);
        console.warn(`[metin] "${ch}" (U+${ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}) ${FONTS[shownFont].label} atlasında yok; çizilmez.`);
      }
      // width yalnız > 0 iken verilir: width 0 hiçbir şey çizmez (L1)
      const opts = {
        text, font: f.font, align: cur.align,
        lineHeight: cur.lineHeight * f.font.common.lineHeight,
        letterSpacing: cur.letterSpacing * f.font.info.size,
      };
      if (wrapPx > 0) opts.width = wrapPx;
      const next = new MSDFTextGeometry(opts);
      mesh.geometry = next;
      geometry?.dispose();
      geometry = next;
      builds++;
      totalGlyphs = next.visibleGlyphs.length;
      // Kelime sayımı sağlayıcıyla aynı token bölmesiyle (atlasta olmayan token silinse de kelime sayısı kaymaz)
      counts = wordGlyphCountsByToken(wrapped, (tok) => sanitizeText(tok, f.codes).text);
      if (counts.length && counts[counts.length - 1] !== totalGlyphs) {
        console.warn(`[metin] kelime glif sayımı geometriyle uyuşmuyor (${counts[counts.length - 1]} ≠ ${totalGlyphs}); son kelime tüm glifleri gösterir.`);
        counts[counts.length - 1] = totalGlyphs;
      }
      anchor = anchorOf(next.layout, cur.align);
      layoutInfo = { width: next.layout.width, lines: Math.max(1, next.layout.linesTotal || 1) };
      mesh.material = f.material;
      drawn = -1;
      place();
    }

    /** Çizilecek glif sayısı: kelime beliriminde (yalnız lirik satırı) görünen kelimeye kadar; yerleşim tam satıra göre kalır. */
    function applyReveal() {
      if (!geometry) return;
      let n = totalGlyphs;
      if (cur.reveal === 'kelime' && cur.source === 'satir') {
        const k = Math.min(Math.max(0, Math.floor(lyric.shown) || 0), counts.length);
        n = k === 0 ? 0 : Math.min(counts[k - 1], totalGlyphs);
      }
      if (n !== drawn) {
        drawn = n;
        geometry.setDrawRange(0, 6 * n);
      }
      glyphs = n;
      mesh.visible = n > 0; // boş geometri çizilmez
    }

    function setConsuming(on) {
      if (on === consuming || !lyrics) return;
      consuming = on;
      lyrics.use?.(consumerId, on);
      if (!on) lyric = { text: '', shown: 0 };
    }

    return {
      objects: [root],

      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        let dirty = false;
        for (const key of ['text', 'font', 'align', 'source', 'reveal', 'maxChars', 'maxWords', 'wrapWidth', 'lineHeight', 'letterSpacing', 'case']) {
          if (has(key) && params[key] !== undefined && params[key] !== cur[key]) {
            cur[key] = params[key];
            dirty = true;
            if (key === 'source') lyric = { text: '', shown: 0 }; // eski kaynağın satırıyla bir kare kurulmasın
          }
        }
        if (!geometry) dirty = true; // ilk çağrı
        let sizeChanged = false;
        if (has('size') && params.size !== cur.size) {
          cur.size = params.size;
          sizeChanged = true;
        }
        if (has('source')) setConsuming(cur.source !== 'sabit');
        if (dirty || sizeChanged) {
          sync(); // imza değişmediyse yeniden kurma yok
          if (sizeChanged) place();
        }
        if (has('x') || has('y')) root.position.set(params.x, params.y, 0);
        if (has('rotation')) root.rotation.z = params.rotation * DEG;
        if (has('color') && params.color !== undefined) {
          color = params.color;
          for (const f of Object.values(fonts)) f.material.color.value.set(color);
        }
      },

      /** Kare başı: yalnız lirik kaynağında sağlayıcıdan satır okunur; imza değişmedikçe geometri kurulmaz. */
      update() {
        if (cur.source === 'sabit' || !lyrics) return;
        const f = lyrics.frame?.() ?? null;
        const text = lyricText(cur.source, f);
        const shown = f && cur.source === 'satir' ? f.wordsShown ?? 0 : 0;
        if (text === lyric.text && shown === lyric.shown) return;
        const textSame = text === lyric.text;
        lyric = { text, shown };
        if (textSame) applyReveal(); // yalnız kelime ilerlemesi: imza/yerleşim değişmez
        else sync();
      },

      /** Düzenle sınırı (dünya birimi, döndürmeden önce): gerçek metin bloğu; merkez (x,y) + (ox,oy) (sol/sağ hizada ofsetli); boş metinde küçük yer tutucu kutu. */
      bounds: () => boundsCache,

      /** Test/stats: çizilen glif sayısı. */
      stats: () => [
        { label: 'Glif', value: String(glyphs) },
        { label: 'Toplam glif', value: String(totalGlyphs) },
        { label: 'Kurulum', value: String(builds) },
      ],

      dispose() {
        disposed = true;
        setConsuming(false);
        geometry?.dispose();
        geometry = null;
        for (const f of Object.values(fonts)) f.material.dispose(); // atlas dokusu ctx.assets'in (paylaşımlı)
      },
    };
  },
};
