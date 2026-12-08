// bulaniklikFx: Bulanıklık (kind: 'fx', siyah sınıfı 'halo'). Tek geçişli disk bulanıklığı: Vogel (altın açı) spirali üzerinde `taps` örnek, ortalama.
// Fikir three r181 hashBlur.js (MIT) ile aynı (tek geçiş, çok örnek); hazır düğüm kullanılmadı: GaussianBlurNode sigma'sı derleme sayısıdır ve
// kendi render geçişleri vardır, hashBlur gürültülüdür. Örnek sayısı döngü uç değeri uniform'dur (derlemesiz). Piksel başı dönüş: Interleaved
// Gradient Noise (Jimenez 2014; ditherFx ile aynı formül). UV dışı örnek = siyah (kenar yinelemesi yok), paydada sayılır; siyah girdi → tam 0.
// Siyah sınıfı 'halo': ışık siyaha taşar, kuyruğu platform `config.fx.blackFloor` ile keser. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { Fn, Loop, cos, dot, float, fract, int, max, select, sin, sqrt, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { bulaniklikFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'bulaniklikFx',
  kind: 'fx',
  name: 'Bulanıklık',
  description: 'Görüntüyü yumuşatır (disk bulanıklığı). Miktar ekran yüksekliğine oranlıdır; kalite örnek sayısıdır.',
  tags: ['efekt', 'bulanıklık', 'blur', 'yumuşat'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'halo' },

  params: {
    amount: { type: 'number', ...C.ranges.amount, default: C.defaults.amount, label: 'Miktar', group: 'temel', bindable: true },
    taps: { type: 'number', ...C.ranges.taps, default: C.defaults.taps, label: 'Örnek sayısı', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = { amount: uniform(C.defaults.amount), taps: uniform(C.defaults.taps) };
    const apply = () => {
      U.amount.value = cur.amount;
      U.taps.value = Math.min(C.maxTaps, Math.max(1, Math.round(cur.taps)));
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const ratio = size.x.div(max(size.y, 1));
        const run = Fn(() => {
          const p = uv();
          const center = input.sample(p);
          const rot = fract(float(52.9829189).mul(fract(dot(p.mul(size), vec2(0.06711056, 0.00583715)))));
          const acc = vec3(0).toVar();
          Loop({ start: int(0), end: U.taps.toInt(), type: 'int' }, ({ i }) => {
            const f = i.toFloat();
            const rad = sqrt(f.add(0.5).div(U.taps));
            const ang = f.mul(C.goldenAngle).add(rot.mul(6.283185307179586));
            const q = p.add(vec2(cos(ang).div(ratio), sin(ang)).mul(rad).mul(U.amount));
            const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
            acc.addAssign(select(inside, input.sample(q).rgb, vec3(0)));
          });
          return vec4(acc.div(U.taps), center.a);
        });
        return run();
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['amount', 'taps']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
