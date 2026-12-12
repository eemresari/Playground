// asciiFx: ASCII (kind: 'fx', siyah sınıfı 'zero'). Görüntüyü hücrelere böler, hücre parlaklığına göre karakter atlasından glif seçer.
// Kaynak: darkroomengineering/aniso `components/ascii-effect/fragment.glsl` (MIT, THIRD_PARTY.md), TSL'e çevrildi.
// Atlas çalışma anında 2D canvas'a çizilir (16×16, DM Mono; yoksa monospace) ve `CanvasTexture` olur. Karakter dizisi değişince atlas yeniden
// çizilir, doku düğümü aynı kalır (derleme yok). Tüm parametreler uniform; build yalnız zincir değişince çağrılır.
// Siyah: hücre merkezindeki piksel siyahsa çıktı 0 (kapı `lit`); böylece dizi boşlukla başlamasa, `ters`/`tekRenk` açık olsa da 'zero' sınıfı tutar.
// Sözleşme: ADR-0030, operators/README.md "fx".

import { CanvasTexture, Color, LinearFilter, NoColorSpace, Vector2 } from 'three/webgpu';
import { abs, dot, float, floor, fract, max, mix, mod, sin, step, texture, uniform, uv, vec2, vec3, vec4, clamp } from 'three/tsl';
import { asciiFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const A = C.atlas;
const COLOR_DEFAULT = C.hex(C.defaults.color);
const SIZE = A.grid * A.cell;

function makeCanvas() {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(SIZE, SIZE);
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas');
    c.width = SIZE;
    c.height = SIZE;
    return c;
  }
  return null; // Node (birim testi): atlas çizilmez, doku boş kalır
}

/** Dizgeyi kod noktalarına böler, atlas kapasitesine kırpar; boşsa varsayılan diziye döner. */
function glyphsOf(text) {
  const list = Array.from(typeof text === 'string' ? text : '').slice(0, A.grid * A.grid);
  return list.length ? list : Array.from(C.defaults.chars);
}

export default {
  id: 'asciiFx',
  kind: 'fx',
  name: 'ASCII',
  description: 'Görüntüyü karakterlerle yeniden çizer; parlaklığa göre koyudan açığa karakter seçer.',
  tags: ['efekt', 'ascii', 'karakter', 'matrix'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    granularity: { type: 'number', ...C.ranges.granularity, default: C.defaults.granularity, unit: 'px', label: 'Hücre boyu', group: 'temel', bindable: true },
    charLimit: { type: 'number', ...C.ranges.charLimit, default: C.defaults.charLimit, label: 'Karakter sınırı', group: 'temel', bindable: true },
    chars: { type: 'text', maxLength: C.maxChars, default: C.defaults.chars, label: 'Karakterler (koyudan açığa)', group: 'temel' },
    colorMode: { type: 'enum', options: C.colorModes, default: C.defaults.colorMode, label: 'Renk modu', group: 'temel' },
    color: { type: 'color', default: COLOR_DEFAULT, label: 'Renk', group: 'temel' },
    invert: { type: 'bool', default: C.defaults.invert, label: 'Ters', group: 'temel' },
    fill: { type: 'bool', default: C.defaults.fill, label: 'Doldur', group: 'temel' },
    matrix: { type: 'bool', default: C.defaults.matrix, label: 'Matrix', group: 'temel' },
    matrixSpeed: { type: 'number', ...C.ranges.matrixSpeed, default: C.defaults.matrixSpeed, label: 'Matrix hızı', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults, color: COLOR_DEFAULT };
    let glyphs = glyphsOf(cur.chars);
    let drawnKey = null;
    let fontReady = false;
    let fontWarned = false;
    let disposed = false;

    const canvas = makeCanvas();
    const atlas = new CanvasTexture(canvas);
    atlas.colorSpace = NoColorSpace;
    atlas.minFilter = LinearFilter;
    atlas.magFilter = LinearFilter;
    atlas.generateMipmaps = false;

    const family = `"${A.fontFamily}", ${A.fallbackFamily}`;
    function drawAtlas() {
      if (!canvas) return;
      const key = `${glyphs.join('')}|${fontReady}`;
      if (key === drawnKey) return;
      drawnKey = key;
      const g = canvas.getContext('2d');
      g.fillStyle = 'black';
      g.fillRect(0, 0, SIZE, SIZE);
      g.fillStyle = 'white';
      g.font = `${A.fontWeight} ${Math.round(A.cell * A.glyphScale)}px ${family}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      glyphs.forEach((ch, i) => {
        if (ch.trim() === '') return;
        const col = i % A.grid;
        const row = Math.floor(i / A.grid);
        g.fillText(ch, (col + 0.5) * A.cell, (row + 0.5) * A.cell);
      });
      atlas.needsUpdate = true;
    }
    drawAtlas();
    if (typeof document !== 'undefined' && document.fonts?.load) {
      document.fonts
        .load(`${A.fontWeight} ${A.cell}px "${A.fontFamily}"`)
        .then(() => {
          if (disposed) return;
          fontReady = true;
          drawAtlas();
        })
        .catch((err) => {
          // Font yüklenemezse atlas sistem monospace'ine düşer (projeksiyon görünümü değişir): bir kez uyar
          if (!fontWarned) {
            fontWarned = true;
            console.warn(`[asciiFx] atlas fontu "${A.fontFamily}" yüklenemedi, ${A.fallbackFamily} kullanılıyor:`, err);
          }
        });
    }

    const U = {
      granularity: uniform(C.defaults.granularity),
      count: uniform(2),
      wKaynak: uniform(1),
      wGri: uniform(0),
      wTek: uniform(0),
      color: uniform(new Color(COLOR_DEFAULT)),
      invert: uniform(0),
      fill: uniform(0),
      matrix: uniform(0),
      matrixSpeed: uniform(C.defaults.matrixSpeed),
    };
    const atlasNode = texture(atlas);

    const apply = () => {
      U.granularity.value = cur.granularity;
      U.count.value = Math.max(1, Math.min(glyphs.length, Math.round(cur.charLimit)));
      U.wKaynak.value = cur.colorMode === 'kaynak' ? 1 : 0;
      U.wGri.value = cur.colorMode === 'gri' ? 1 : 0;
      U.wTek.value = cur.colorMode === 'tekRenk' ? 1 : 0;
      U.color.value.set(cur.color);
      U.invert.value = cur.invert ? 1 : 0;
      U.fill.value = cur.fill ? 1 : 0;
      U.matrix.value = cur.matrix ? 1 : 0;
      U.matrixSpeed.value = cur.matrixSpeed;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const division = size.div(U.granularity);
        const baseUV = uv();

        // Hücre merkezine oturt; matrix modunda sütun başına rastgele hızla dikey kaydır.
        const cell = floor(baseUV.mul(division)).add(0.5).div(division);
        const rnd = abs(fract(sin(cell.x).mul(C.matrixRand)));
        const scrolled = fract(cell.y.add(env.time.mul(U.matrixSpeed).mul(rnd)));
        const pixelUV = vec2(cell.x, mix(cell.y, scrolled, U.matrix));
        const pixel = input.sample(pixelUV);

        const rgb = clamp(pixel.rgb, 0, 1);
        const gray0 = dot(rgb, vec3(...C.luma));
        const gray = mix(gray0, float(1).sub(gray0), U.invert);
        const lit = step(C.blackEps, max(max(rgb.r, rgb.g), rgb.b)); // siyah hücre: çıktı 0

        const charIndex = floor(gray.mul(U.count.sub(1)).add(0.0001)); // 0 .. count-1
        const col = mod(charIndex, A.grid);
        const row = floor(charIndex.div(A.grid));
        const inCell = fract(baseUV.mul(division));
        // Atlas flipY: v = 1 üst satır. Hücre içi v yukarı arttığı için satır üstten sayılır.
        const atlasUV = vec2(col.add(inCell.x).div(A.grid), float(A.grid - 1).sub(row).add(inCell.y).div(A.grid));
        const glyph = atlasNode.sample(atlasUV).r;

        const tint = rgb.mul(U.wKaynak).add(vec3(gray0).mul(U.wGri)).add(vec3(U.color).mul(U.wTek));
        const outRgb = rgb.mul(U.fill).add(tint.mul(glyph)).mul(lit);
        return vec4(clamp(outRgb, 0, 1), pixel.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['granularity', 'charLimit', 'matrixSpeed']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('colorMode') && C.colorModes.some((m) => m.value === params.colorMode)) cur.colorMode = params.colorMode;
        if (has('color') && typeof params.color === 'string') cur.color = params.color;
        for (const k of ['invert', 'fill', 'matrix']) if (has(k) && typeof params[k] === 'boolean') cur[k] = params[k];
        if (has('chars') && typeof params.chars === 'string') {
          cur.chars = params.chars;
          glyphs = glyphsOf(cur.chars);
          drawAtlas();
        }
        apply();
      },
      dispose() {
        disposed = true;
        atlas.dispose();
        atlas.image = null;
      },
    };
  },
};
