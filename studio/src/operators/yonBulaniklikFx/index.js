// yonBulaniklikFx: Yönlü bulanıklık (kind: 'fx', siyah sınıfı 'halo'). Seçilen açı boyunca çizgi üzerinde `taps` örnek, tepe ağırlıklı ortalama
// (hareket bulanıklığı). Hazır düğüm kullanılmadı: GaussianBlurNode sigma'sı derleme sayısıdır ve kendi geçişleri vardır; burada tek geçişli 1B
// N-tap (three hashBlur/boxBlur, MIT, fikri). Örnek sayısı döngü uç değeri uniform'dur (derlemesiz). Örnek konumu Interleaved Gradient Noise ile
// (Jimenez 2014) piksel başı kaydırılır. UV dışı örnek = siyah (kenar yinelemesi yok), paydada sayılır; siyah girdi → tam 0.
// Siyah sınıfı 'halo': ışık siyaha taşar, kuyruğu platform `config.fx.blackFloor` ile keser. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { Fn, Loop, dot, float, fract, int, max, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { yonBulaniklikFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'yonBulaniklikFx',
  kind: 'fx',
  name: 'Yönlü bulanıklık',
  description: 'Görüntüyü seçilen açı boyunca bulandırır (hareket çizgisi). Miktar ekran yüksekliğine oranlıdır.',
  tags: ['efekt', 'bulanıklık', 'yönlü', 'hareket', 'motion blur'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'halo' },

  params: {
    amount: { type: 'number', ...C.ranges.amount, default: C.defaults.amount, label: 'Miktar', group: 'temel', bindable: true },
    angle: { type: 'number', ...C.ranges.angle, default: C.defaults.angle, label: 'Açı', group: 'temel', bindable: true },
    taps: { type: 'number', ...C.ranges.taps, default: C.defaults.taps, label: 'Örnek sayısı', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = { amount: uniform(C.defaults.amount), dir: uniform(new Vector2(1, 0)), taps: uniform(C.defaults.taps) };
    const apply = () => {
      const a = (cur.angle * Math.PI) / 180;
      U.amount.value = cur.amount;
      U.dir.value.set(Math.cos(a), Math.sin(a));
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
          const jitter = fract(float(52.9829189).mul(fract(dot(p.mul(size), vec2(0.06711056, 0.00583715)))));
          const step = vec2(U.dir.x.div(ratio), U.dir.y).mul(U.amount); // t = ±1 → çizginin uçları
          const acc = vec3(0).toVar();
          const wSum = float(0).toVar();
          Loop({ start: int(0), end: U.taps.toInt(), type: 'int' }, ({ i }) => {
            const t = i.toFloat().add(jitter).div(U.taps).mul(2).sub(1); // [-1, 1)
            const w = float(1).sub(t.mul(t)).add(0.05); // tepe ağırlıklı (parabol), uçlar sıfırlanmaz
            const q = p.add(step.mul(t));
            const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
            acc.addAssign(select(inside, input.sample(q).rgb, vec3(0)).mul(w));
            wSum.addAssign(w);
          });
          return vec4(acc.div(wSum), center.a);
        });
        return run();
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['amount', 'angle', 'taps']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
