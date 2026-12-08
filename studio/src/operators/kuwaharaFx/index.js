// kuwaharaFx: Kuwahara (kind: 'fx', siyah sınıfı 'zero'). Yağlı boya görünümü: her pikselin çevresi dört kadrana bölünür
// (kadran = pikseli köşe alan (yarıçap+1)² kutu), her kadranın ortalaması ve varyansı hesaplanır, çıktı kadran ortalamalarının
// varyansa ters orantılı ağırlıklı toplamıdır (genelleştirilmiş Kuwahara, keskinlik üssü q). Anizotropik değil, temel 4 kadran.
// Yöntem: Kyprianidis vd. 2009 genelleştirilmiş Kuwahara; kadranlı biçim ve ağırlık formülü GarrettGunnell/Post-Processing
// (Acerola, MIT) uygulamasından esinlendi. Kod kopyalanmadı, TSL'de yeniden yazıldı (kaynak ve lisans yine de THIRD_PARTY'de anılır).
// Maliyet tahmini (ölçülmedi): kare başı piksel × 4 × (r+1)² doku okuması. 1080p'de (2,07 M piksel) r=8: 324 okuma/piksel ≈ 670 M okuma
// (önbellekten, ~3-6 ms RTX 5070 sınıfı); r=4: 100 okuma ≈ 0,2 G ≈ 1-2 ms; r=2: 36 okuma. Döngü sınırı uniform (yarıçap): küçük
// yarıçap gerçekten daha az okur, yeniden derleme yok. Örnekler [0,1]'e kırpılır (HDR varyansı ağırlığı sıfırlayıp NaN üretmesin).
// Siyah: bulanıklık ışık taşıyabilir (parlak nesneye bitişik siyah pikselin kadranları nesneyi içerir), bu yüzden merkez piksel
// siyahsa (maks. kanal < blackEps) çıktı 0'a kapılanır; kapı sayesinde piksel başı siyah → siyah, sınıf 'zero'. Parlak nesne siyaha
// taşmaz (kenarı keskin kalır, yağlı boya fırçası siyah zeminde de böyle davranır).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { Fn, Loop, clamp, float, int, max, pow, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { kuwaharaFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const QUADRANTS = [[-1, -1], [1, -1], [-1, 1], [1, 1]];

export default {
  id: 'kuwaharaFx',
  kind: 'fx',
  name: 'Kuwahara',
  description: 'Yağlı boya görünümü: kenarları koruyarak düz renk lekeleri oluşturur.',
  tags: ['efekt', 'kuwahara', 'yağlı boya', 'boya', 'painterly'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    radius: { type: 'number', ...C.ranges.radius, default: C.defaults.radius, unit: 'px', label: 'Yarıçap', group: 'temel', bindable: true },
    sharpness: { type: 'number', ...C.ranges.sharpness, default: C.defaults.sharpness, label: 'Keskinlik', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      radius: uniform(C.defaults.radius),
      sharpness: uniform(C.defaults.sharpness),
    };

    const apply = () => {
      U.radius.value = Math.min(C.maxRadius, Math.max(1, Math.round(cur.radius)));
      U.sharpness.value = cur.sharpness;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const texel = vec2(1).div(size);
        const coord = uv();
        const count = U.radius.add(1).pow(2); // kadran başına örnek sayısı
        const end = U.radius.toInt();

        const run = Fn(() => {
          const center = input.sample(coord);
          const sumW = float(0).toVar();
          const sumMean = vec3(0).toVar();
          for (const [sx, sy] of QUADRANTS) {
            const m1 = vec3(0).toVar();
            const m2 = vec3(0).toVar();
            // tek Loop, iki parametre: iç içe Loop döngü değişkenini (i) gölgeler (LoopNode.getVarName)
            const range = { start: int(0), end, type: 'int', condition: '<=' };
            Loop(range, range, ({ i, j }) => {
              const offset = vec2(i.toFloat().mul(sx), j.toFloat().mul(sy)).mul(texel);
              const c = clamp(input.sample(coord.add(offset)).rgb, 0, 1);
              m1.addAssign(c);
              m2.addAssign(c.mul(c));
            });
            const mean = m1.div(count);
            const variance = max(m2.div(count).sub(mean.mul(mean)), 0);
            const sigma2 = variance.x.add(variance.y).add(variance.z);
            const w = pow(sigma2.mul(C.varianceScale), U.sharpness.mul(0.5)).add(1).reciprocal();
            sumMean.addAssign(mean.mul(w));
            sumW.addAssign(w);
          }
          const lit = step(C.blackEps, max(max(center.r, center.g), center.b)); // siyah kapısı
          return vec4(sumMean.div(max(sumW, 1e-30)).mul(lit), center.a);
        });
        return run();
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['radius', 'sharpness']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
