// taramaFx: Tarama / crosshatch (kind: 'fx', siyah sınıfı 'lifts'). Parlaklığa göre 1-4 kat çizgi tarama (45°, 135°, 0°, 90°) çizer:
// varsayılanda parlak yer çok kat çizgi alır, karanlık yer çizgisiz kalır (mürekkep = ışık, projektörde ışık çizgisi); `invert`
// açıkken karanlık yer çok kat alır (klasik kağıt-mürekkep). Kat k, (k+1)/(katSayısı+1) parlaklık eşiğini aşınca görünür; parlaklık
// algısal (sRGB OETF) uzayda hesaplanır (fx girdisi doğrusal sRGB HalfFloat). Çizgi: ekran piksel koordinatında, açıya dik eksende
// mod(aralık) mesafesine göre 1 piksel kenar yumuşatmalı. Yöntem standart crosshatch shading, TSL'de yazıldı (kod alınmadı).
// Siyah: varsayılanda girdi 0 → parlaklık 0 → hiçbir eşik aşılmaz → çıktı 0. `invert` açıkken siyah pikseller çizgi alırdı (siyahı
// kaldırır); tek sınıf seçildiği için 'lifts': platform girdi ≈ 0 pikselde çıktıyı 0'a doğru karıştırır.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Color, Vector2 } from 'three/webgpu';
import { clamp, dot, float, mix, mod, sRGBTransferOETF, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { taramaFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const COLOR = C.hex(C.defaults.color);

export default {
  id: 'taramaFx',
  kind: 'fx',
  name: 'Tarama',
  description: 'Parlaklığa göre 1-4 kat çapraz/yatay/dikey çizgiyle tarama (crosshatch) çizimi.',
  tags: ['efekt', 'tarama', 'crosshatch', 'çizgi', 'karakalem'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'lifts' },

  params: {
    layers: { type: 'number', ...C.ranges.layers, default: C.defaults.layers, label: 'Kat', group: 'temel', bindable: true },
    spacing: { type: 'number', ...C.ranges.spacing, default: C.defaults.spacing, unit: 'px', label: 'Çizgi aralığı', group: 'temel', bindable: true },
    thickness: { type: 'number', ...C.ranges.thickness, default: C.defaults.thickness, unit: 'px', label: 'Çizgi kalınlığı', group: 'temel', bindable: true },
    gain: { type: 'number', ...C.ranges.gain, default: C.defaults.gain, label: 'Parlaklık kazancı', group: 'temel', bindable: true },
    color: { type: 'color', default: COLOR, label: 'Mürekkep rengi', group: 'temel' },
    invert: { type: 'bool', default: C.defaults.invert, label: 'Ters (karanlığa çizgi)', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults, color: COLOR };
    const U = {
      layers: uniform(C.defaults.layers),
      spacing: uniform(C.defaults.spacing),
      thickness: uniform(C.defaults.thickness),
      gain: uniform(C.defaults.gain),
      color: uniform(new Color(COLOR)),
      invert: uniform(0),
    };

    const apply = () => {
      U.layers.value = Math.min(C.angles.length, Math.max(1, Math.round(cur.layers)));
      U.spacing.value = Math.max(1, cur.spacing);
      U.thickness.value = cur.thickness;
      U.gain.value = cur.gain;
      U.color.value.set(cur.color);
      U.invert.value = cur.invert ? 1 : 0;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const pixel = input.sample(uv());
        const p = uv().mul(size); // ekran pikseli koordinatı
        const lum = sRGBTransferOETF(clamp(dot(clamp(pixel.rgb, 0, 1), vec3(...C.luma)), 0, 1));
        const v = clamp(lum.mul(U.gain), 0, 1);
        const level = mix(v, float(1).sub(v), U.invert); // çizgi yoğunluğu: parlaklık ya da (ters) karanlık

        let line = float(0);
        C.angles.forEach((deg, k) => {
          const a = (deg * Math.PI) / 180;
          const t = dot(p, vec2(-Math.sin(a), Math.cos(a))); // çizgi eksenine dik koordinat
          const d = mod(t, U.spacing).sub(U.spacing.mul(0.5)).abs(); // çizgi merkezine uzaklık
          const mask = clamp(U.thickness.mul(0.5).add(C.edge).sub(d), 0, 1);
          const threshold = float(k + 1).div(U.layers.add(1));
          const active = level.greaterThan(threshold).and(U.layers.greaterThan(k)).select(1, 0);
          line = line.max(mask.mul(active));
        });
        return vec4(vec3(U.color).mul(line), pixel.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['layers', 'spacing', 'thickness', 'gain']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('color') && typeof params.color === 'string') cur.color = params.color;
        if (has('invert') && typeof params.invert === 'boolean') cur.invert = params.invert;
        apply();
      },
      dispose() {},
    };
  },
};
