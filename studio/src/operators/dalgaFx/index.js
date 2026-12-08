// dalgaFx: Dalga (kind: 'fx', siyah sınıfı 'zero'). Merkezden dışa yayılan radyal sinüs yer değiştirmesi (su dalgası). Standart yöntem, TSL'de yazıldı.
// offset = yön * sin(2π (r * frekans - t * hiz)) * genlik * exp(-r * sönüm); örnek UV'si bu kadar kayar. r: merkezden uzaklık (yükseklik birimi).
// Zaman env.time (saniye, TSL düğümü). UV [0,1] dışında ise çıktı siyah (kenar yinelemesi yok). Siyah girdi → çıktı 0 (zero); ışık eklenmez.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { exp, max, select, sin, length, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { dalgaFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const TAU = Math.PI * 2;

export default {
  id: 'dalgaFx',
  kind: 'fx',
  name: 'Dalga',
  description: 'Merkezden dışa yayılan su dalgası: görüntüyü radyal sinüsle kaydırır.',
  tags: ['efekt', 'dalga', 'su', 'dalgalanma', 'ripple'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    genlik: { type: 'number', ...C.ranges.genlik, default: C.defaults.genlik, label: 'Genlik', group: 'temel', bindable: true },
    frekans: { type: 'number', ...C.ranges.frekans, default: C.defaults.frekans, label: 'Frekans', group: 'temel', bindable: true },
    hiz: { type: 'number', ...C.ranges.hiz, default: C.defaults.hiz, label: 'Hız', group: 'temel', bindable: true },
    merkezX: { type: 'number', ...C.ranges.merkezX, default: C.defaults.merkezX, label: 'Merkez X', group: 'temel', bindable: true },
    merkezY: { type: 'number', ...C.ranges.merkezY, default: C.defaults.merkezY, label: 'Merkez Y', group: 'temel', bindable: true },
    sonum: { type: 'number', ...C.ranges.sonum, default: C.defaults.sonum, label: 'Sönüm', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      amp: uniform(C.defaults.genlik),
      freq: uniform(C.defaults.frekans),
      speed: uniform(C.defaults.hiz),
      center: uniform(new Vector2(C.defaults.merkezX, C.defaults.merkezY)),
      decay: uniform(C.defaults.sonum),
    };
    const apply = () => {
      U.amp.value = cur.genlik;
      U.freq.value = cur.frekans;
      U.speed.value = cur.hiz;
      U.center.value.set(cur.merkezX, cur.merkezY);
      U.decay.value = cur.sonum;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const time = env?.time ?? uniform(0);
        const ratio = size.x.div(max(size.y, 1));
        const scale = vec2(ratio, 1);
        const p = uv();
        const d = p.sub(U.center).mul(scale); // yükseklik birimi
        const r = length(d);
        const dir = d.div(max(r, C.radiusMin));
        const phase = r.mul(U.freq).sub(time.mul(U.speed)).mul(TAU);
        const disp = sin(phase).mul(U.amp).mul(exp(r.mul(U.decay).negate())); // yükseklik birimi
        const q = p.add(dir.mul(disp).div(scale));
        const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
        const s = input.sample(q);
        return vec4(select(inside, s.rgb, vec3(0)), s.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['genlik', 'frekans', 'hiz', 'merkezX', 'merkezY', 'sonum']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
