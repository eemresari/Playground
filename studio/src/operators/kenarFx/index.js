// kenarFx: Kenar (kind: 'fx', siyah sınıfı 'zero'). 3x3 Sobel kenar bulma, TSL'de kendi yazımımız: three'nin SobelOperatorNode'u
// (MIT) örnek aralığını sabit 1 piksel alır ve kalınlık/eşik/renk istemediğimiz için kullanılmadı; çekirdek aynı standart Sobel matrisi.
// Girdi doğrusal sRGB HalfFloat (core/render/program.js); gradyan algısal parlaklık üzerinde (sRGB OETF) alınır ki koyu bölgelerin
// kenarı da yakalansın. Gradyan 4'e bölünür (basamak kenarı için 1). Kenar, merkez pikselde ışık varsa çizilir (siyah kapısı):
// siyah piksel siyah kalır, kenar çizgisi parlak tarafın iç kenarına oturur; bu yüzden ışık yaymaz ve sınıf 'zero'.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Color, Vector2 } from 'three/webgpu';
import { clamp, dot, max, mix, sRGBTransferOETF, smoothstep, sqrt, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { kenarFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const COLOR = C.hex(C.defaults.color);

export default {
  id: 'kenarFx',
  kind: 'fx',
  name: 'Kenar',
  description: 'Sobel ile görüntünün kenarlarını çizer; yalnız çizgi ya da görüntünün üstüne parıltı.',
  tags: ['efekt', 'kenar', 'sobel', 'çizgi', 'outline'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    mode: { type: 'enum', options: C.modes, default: C.defaults.mode, label: 'Mod', group: 'temel' },
    thickness: { type: 'number', ...C.ranges.thickness, default: C.defaults.thickness, unit: 'px', label: 'Kalınlık', group: 'temel', bindable: true },
    threshold: { type: 'number', ...C.ranges.threshold, default: C.defaults.threshold, label: 'Eşik', group: 'temel', bindable: true },
    strength: { type: 'number', ...C.ranges.strength, default: C.defaults.strength, label: 'Güç', group: 'temel', bindable: true },
    colorMode: { type: 'enum', options: C.colorModes, default: C.defaults.colorMode, label: 'Renk modu', group: 'temel' },
    color: { type: 'color', default: COLOR, label: 'Çizgi rengi', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults, color: COLOR };

    const U = {
      thickness: uniform(C.defaults.thickness),
      threshold: uniform(C.defaults.threshold),
      strength: uniform(C.defaults.strength),
      overlay: uniform(0), // 1: görüntü + kenar
      source: uniform(0), // 1: kenar rengi kaynaktan
      color: uniform(new Color(COLOR)),
    };

    const apply = () => {
      U.thickness.value = cur.thickness;
      U.threshold.value = cur.threshold;
      U.strength.value = cur.strength;
      U.overlay.value = cur.mode === 'ust' ? 1 : 0;
      U.source.value = cur.colorMode === 'kaynak' ? 1 : 0;
      U.color.value.set(cur.color);
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const texel = vec2(1).div(size).mul(U.thickness);
        const coord = uv();
        const w = vec3(...C.luma);

        // 3x3 komşuluk: renk ve algısal parlaklık.
        const rgbs = [];
        const lum = [];
        for (let y = -1; y <= 1; y++) {
          for (let x = -1; x <= 1; x++) {
            const rgb = clamp(input.sample(coord.add(texel.mul(vec2(x, y)))).rgb, 0, 1);
            rgbs.push(rgb);
            lum.push(sRGBTransferOETF(dot(rgb, w)));
          }
        }
        // lum indeksi: (y+1)*3 + (x+1). Sobel çekirdekleri.
        const gx = lum[2].add(lum[5].mul(2)).add(lum[8]).sub(lum[0]).sub(lum[3].mul(2)).sub(lum[6]);
        const gy = lum[6].add(lum[7].mul(2)).add(lum[8]).sub(lum[0]).sub(lum[1].mul(2)).sub(lum[2]);
        const mag = sqrt(gx.mul(gx).add(gy.mul(gy))).div(4);

        const edge = smoothstep(U.threshold, U.threshold.add(C.softness), mag).mul(U.strength);

        const center = input.sample(coord);
        const lit = step(C.blackEps, max(max(center.r, center.g), center.b)); // siyah kapısı
        const brightest = rgbs.reduce((a, b) => max(a, b)); // komşuluğun kanal başına en parlağı (kaynak renk)
        const edgeColor = mix(vec3(U.color), brightest, U.source);

        const line = edgeColor.mul(edge).mul(lit);
        const rgb = line.add(center.rgb.mul(U.overlay));
        return vec4(max(rgb, 0), center.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['thickness', 'threshold', 'strength']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('mode') && C.modes.some((m) => m.value === params.mode)) cur.mode = params.mode;
        if (has('colorMode') && C.colorModes.some((m) => m.value === params.colorMode)) cur.colorMode = params.colorMode;
        if (has('color') && typeof params.color === 'string') cur.color = params.color;
        apply();
      },
      dispose() {},
    };
  },
};
