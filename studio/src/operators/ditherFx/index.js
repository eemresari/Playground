// ditherFx: Dither (kind: 'fx', siyah sınıfı 'lifts'). Görüntüyü `pixelSize` ekran pikselinlik hücrelere böler, hücre merkezinden örnekler ve
// sıralı eşik matrisiyle nicemler (iki renk / RGB kanal / gri ton). Yöntem: standart sıralı dither (eşik = matris değeri), TSL'de yazıldı.
// Bayer ve kümelenmiş nokta matrisleri: sayısal tablo; fikir: makew0rld/didder (GPL-3.0, kod alınmadı). Gürültü: Jimenez 2014 interleaved
// gradient noise formülü (sayısal sabitler). ADR-0033.
// Renk uzayı (kodda doğrulandı): fx girdisi program hedefinden gelir (core/render/program.js: HalfFloat RenderTarget, colorSpace varsayılanı
// NoColorSpace) = üç.js çalışma uzayı, yani DOĞRUSAL sRGB; sRGB'ye çevirme yalnız canvas'a yazarken yapılır. Bu yüzden `linear` kapalıyken
// (varsayılan, algısal) nicemleme için girdiyi sRGB'ye kodlar (sRGBTransferOETF), nicemler, sonra doğrusala döneriz; `linear` açıkken doğrudan
// doğrusal ışıkta nicemleriz (koyu tonlar daha az, açık tonlar daha çok yanar). colorA/colorB `Color` uniform'u: hex sRGB'den doğrusala çevrilir.
// Siyah: hücre girdisi (maks. kanal) < blackEps ise seviye 0 zorlanır (kontrast < 1 ya da yayılma siyahı kaldıramaz); colorA siyah değilse
// siyah piksel colorA olur, bu yüzden sınıf 'lifts' (platform girdi ≈ 0 pikselde çıktıyı 0'a karıştırır).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Color, Vector2 } from 'three/webgpu';
import { clamp, dot, float, floor, fract, max, mix, mod, select, sRGBTransferEOTF, sRGBTransferOETF, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { ditherFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const COLOR_A = C.hex(C.defaults.colorA);
const COLOR_B = C.hex(C.defaults.colorB);
const PATTERN_INDEX = Object.fromEntries(C.patterns.map((p, i) => [p.value, i]));

/** Bayer eşiği 0..1 (hücre tamsayı koordinatı): bit-interleave, kenar 2^bits. (0,0)→0, (1,0)→2, (0,1)→3, (1,1)→1 (2×2 standart). */
function bayer(cx, cy, bits) {
  let index = float(0);
  for (let i = 0; i < bits; i++) {
    const bx = mod(floor(cx.div(2 ** i)), 2);
    const by = mod(floor(cy.div(2 ** i)), 2);
    const digit = mod(bx.add(by), 2).mul(2).add(by); // (bx xor by) * 2 + by
    index = index.add(digit.mul(4 ** (bits - 1 - i)));
  }
  const n = 4 ** bits;
  return index.add(0.5).div(n);
}

/** Tablodan (4×4) eşik: sıra değeri → (sıra + 0.5) / 16. */
function table4(cx, cy, table) {
  const idx = mod(cx, 4).add(mod(cy, 4).mul(4));
  let rank = float(0);
  table.forEach((v, k) => {
    rank = select(idx.equal(k), float(v), rank);
  });
  return rank.add(0.5).div(table.length);
}

export default {
  id: 'ditherFx',
  kind: 'fx',
  name: 'Dither',
  description: 'Görüntüyü sıralı eşik matrisiyle (Bayer, nokta, çizgi, gürültü) az renge indirir; retro kaba görünüm.',
  tags: ['efekt', 'dither', 'retro', 'bayer', 'halftone'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'lifts' },

  params: {
    pattern: { type: 'enum', options: C.patterns, default: C.defaults.pattern, label: 'Desen', group: 'temel' },
    pixelSize: { type: 'number', ...C.ranges.pixelSize, default: C.defaults.pixelSize, unit: 'px', label: 'Hücre boyu', group: 'temel', bindable: true },
    mode: { type: 'enum', options: C.modes, default: C.defaults.mode, label: 'Mod', group: 'temel' },
    colorA: { type: 'color', default: COLOR_A, label: 'Koyu renk', group: 'temel' },
    colorB: { type: 'color', default: COLOR_B, label: 'Açık renk', group: 'temel' },
    levels: { type: 'number', ...C.ranges.levels, default: C.defaults.levels, label: 'Seviye', group: 'temel', bindable: true },
    spread: { type: 'number', ...C.ranges.spread, default: C.defaults.spread, label: 'Dither genliği', group: 'temel', bindable: true },
    contrast: { type: 'number', ...C.ranges.contrast, default: C.defaults.contrast, label: 'Kontrast', group: 'temel', bindable: true },
    linear: { type: 'bool', default: C.defaults.linear, label: 'Doğrusal ışıkta nicemle', group: 'gelismis' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults, colorA: COLOR_A, colorB: COLOR_B };

    const U = {
      pattern: uniform(PATTERN_INDEX[C.defaults.pattern]),
      pixelSize: uniform(C.defaults.pixelSize),
      wIki: uniform(1),
      wKanal: uniform(0),
      wGri: uniform(0),
      steps: uniform(1), // seviye sayısı - 1 (ikiRenk'te 1)
      colorA: uniform(new Color(COLOR_A)),
      colorB: uniform(new Color(COLOR_B)),
      spread: uniform(C.defaults.spread),
      contrast: uniform(C.defaults.contrast),
      perceptual: uniform(1),
    };

    const apply = () => {
      U.pattern.value = PATTERN_INDEX[cur.pattern];
      U.pixelSize.value = Math.max(1, Math.round(cur.pixelSize));
      U.wIki.value = cur.mode === 'ikiRenk' ? 1 : 0;
      U.wKanal.value = cur.mode === 'kanal' ? 1 : 0;
      U.wGri.value = cur.mode === 'gri' ? 1 : 0;
      U.steps.value = cur.mode === 'ikiRenk' ? 1 : Math.max(1, Math.round(cur.levels) - 1);
      U.colorA.value.set(cur.colorA);
      U.colorB.value.set(cur.colorB);
      U.spread.value = cur.spread;
      U.contrast.value = cur.contrast;
      U.perceptual.value = cur.linear ? 0 : 1;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const cell = floor(uv().mul(size).div(U.pixelSize)); // dither hücresi (tamsayı koordinat)
        const pixel = input.sample(cell.add(0.5).mul(U.pixelSize).div(size)); // hücre merkezi
        const rgb = clamp(pixel.rgb, 0, 1);
        const lit = step(C.blackEps, max(max(rgb.r, rgb.g), rgb.b)); // siyah hücre: seviye 0

        // Eşik 0..1 (< 1): her desen için hesaplanır, uniform ile seçilir (derleme yok).
        const cx = cell.x;
        const cy = cell.y;
        const P = PATTERN_INDEX;
        const noise = fract(float(C.ign.a).mul(fract(cx.mul(C.ign.b).add(cy.mul(C.ign.c)))));
        let t = select(U.pattern.equal(P.gurultu), noise, float(0.5));
        t = select(U.pattern.equal(P.cizgiDikey), mod(cx, C.linePeriod).add(0.5).div(C.linePeriod), t);
        t = select(U.pattern.equal(P.cizgiYatay), mod(cy, C.linePeriod).add(0.5).div(C.linePeriod), t);
        t = select(U.pattern.equal(P.kume4), table4(cx, cy, C.kume4), t);
        for (const [name, bits] of Object.entries(C.bayerBits)) t = select(U.pattern.equal(P[name]), bayer(cx, cy, bits), t);
        const bias = t.sub(0.5).mul(U.spread).add(0.5); // spread 0 → düz eşikleme (yuvarlama)

        // Nicemleme uzayı: algısal (sRGB) ya da doğrusal. Kontrast gri eksenli (0.5) ve bu uzayda uygulanır.
        const enc = (x) => mix(x, sRGBTransferOETF(x), U.perceptual);
        const dec = (x) => mix(x, sRGBTransferEOTF(x), U.perceptual);
        const quant = (v) => floor(clamp(v.sub(0.5).mul(U.contrast).add(0.5), 0, 1).mul(U.steps).add(bias)).div(U.steps).clamp(0, 1).mul(lit);

        const luma = dot(rgb, vec3(...C.luma)); // doğrusal parlaklık Y
        const qGray = quant(enc(vec3(luma)).x); // 0..1
        const qRgb = quant(enc(rgb));

        const iki = mix(vec3(U.colorA), vec3(U.colorB), qGray);
        const gri = dec(vec3(qGray));
        const kanal = dec(qRgb);
        const out = iki.mul(U.wIki).add(gri.mul(U.wGri)).add(kanal.mul(U.wKanal));
        return vec4(max(out, 0), pixel.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['pixelSize', 'levels', 'spread', 'contrast']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('pattern') && C.patterns.some((p) => p.value === params.pattern)) cur.pattern = params.pattern;
        if (has('mode') && C.modes.some((m) => m.value === params.mode)) cur.mode = params.mode;
        for (const k of ['colorA', 'colorB']) if (has(k) && typeof params[k] === 'string') cur[k] = params[k];
        if (has('linear') && typeof params.linear === 'boolean') cur.linear = params.linear;
        apply();
      },
      dispose() {},
    };
  },
};
