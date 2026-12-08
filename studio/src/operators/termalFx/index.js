// termalFx: Termal kamera (kind: 'fx', siyah sınıfı 'zero'). Parlaklık (algısal luma) → sıcaklık t 0..1 → palet (demir / gökkuşağı / beyaz sıcak).
// Yöntem: standart sahte renk eşlemesi (parlaklık tablosu); palet durakları config'te, aralar TSL'de parça parça doğrusal karıştırılır.
// Renk uzayı: fx girdisi DOĞRUSAL sRGB (ditherFx başlığına bak). Luma doğrusal Y'den hesaplanır, sRGB'ye kodlanıp t olur; palet sRGB'de
// tanımlı ve sRGB'de karıştırılır, çıktıda sRGBTransferEOTF ile doğrusala dönülür (ekrana yazılırken yeniden kodlanır).
// Siyah (zero): her palet siyahla başlar (palet(0) = 0) ve girdi maks. kanalı < blackEps ise t zorlanarak 0 yapılır; kontrast/eşik 0'dan
// değer üretmez, sıfır girdi → sıfır çıktı. Dolayısıyla 'lifts' gerekmez, platform dokunmaz.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { clamp, dot, float, max, mix, select, sRGBTransferEOTF, sRGBTransferOETF, step, uniform, vec3, vec4 } from 'three/tsl';
import { termalFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const PALETTE_INDEX = Object.fromEntries(C.palettes.map((p, i) => [p.value, i]));
const channels = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((v) => v / 255);

/** Duraklardan parça parça doğrusal palet (sRGB): t 0..1 → vec3. */
function paletteNode(stops, t) {
  let col = vec3(...channels(stops[0][1]));
  for (let i = 1; i < stops.length; i++) {
    const [p0] = stops[i - 1];
    const [p1, hex] = stops[i];
    const f = clamp(t.sub(p0).div(p1 - p0), 0, 1);
    col = mix(col, vec3(...channels(hex)), f);
  }
  return col;
}

export default {
  id: 'termalFx',
  kind: 'fx',
  name: 'Termal',
  description: 'Parlaklığı termal kamera paletine boyar (demir, gökkuşağı, beyaz sıcak); soğuk bölgeler siyah kalır.',
  tags: ['efekt', 'termal', 'ısı', 'sahte renk', 'palet'],
  category: 'Renk',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    palette: { type: 'enum', options: C.palettes, default: C.defaults.palette, label: 'Palet', group: 'temel' },
    contrast: { type: 'number', ...C.ranges.contrast, default: C.defaults.contrast, label: 'Kontrast', group: 'temel', bindable: true },
    threshold: { type: 'number', ...C.ranges.threshold, default: C.defaults.threshold, label: 'Soğuk eşiği', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      palette: uniform(PALETTE_INDEX[C.defaults.palette]),
      contrast: uniform(C.defaults.contrast),
      threshold: uniform(C.defaults.threshold),
    };
    const apply = () => {
      U.palette.value = PALETTE_INDEX[cur.palette];
      U.contrast.value = cur.contrast;
      U.threshold.value = cur.threshold;
    };
    apply();

    return {
      build(input, _env) {
        const rgb = clamp(input.rgb, 0, 1);
        const lit = step(C.blackEps, max(max(rgb.r, rgb.g), rgb.b));
        const y = sRGBTransferOETF(vec3(dot(rgb, vec3(...C.luma)))).x; // algısal parlaklık 0..1
        const contrasted = clamp(y.sub(0.5).mul(U.contrast).add(0.5), 0, 1);
        const t = clamp(contrasted.sub(U.threshold).div(float(1).sub(U.threshold)), 0, 1).mul(lit); // eşik altı 0 → paletin siyahı

        let col = vec3(0);
        for (const p of C.palettes) col = select(U.palette.equal(PALETTE_INDEX[p.value]), paletteNode(C.stops[p.value], t), col);
        return vec4(max(sRGBTransferEOTF(col), 0), input.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['contrast', 'threshold']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('palette') && C.palettes.some((p) => p.value === params.palette)) cur.palette = params.palette;
        apply();
      },
      dispose() {},
    };
  },
};
