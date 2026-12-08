// lensBozulmaFx: Lens bozulması (kind: 'fx', siyah sınıfı 'zero'). Brown-Conrady radyal modeli: çıktı pikseli, merkezden r uzaklıkta
// kaynağın r * (1 + k1 r^2 + k2 r^4) / zoom noktasından örneklenir. k1 > 0 varil (fısheye), k1 < 0 yastık. r en/boy düzeltmeli
// (daire bozulur, elips değil), r = 1 merkezden yarım ekran yüksekliği. Kaynak UV [0,1] dışındaysa çıktı siyah (kenar yinelemesi yok);
// zoom kenarı kapatır. Yalnız örnekleme + select, ışık eklemez: girdi 0 ise çıktı tam (0,0,0). Kendi TSL.
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { dot, max, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { lensBozulmaFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'lensBozulmaFx',
  kind: 'fx',
  name: 'Lens bozulması',
  description: 'Fısheye (varil) ya da yastık bozulması uygular; zoom bozulma sonrası siyah kenarı kapatır. Merkez sinyale bağlanabilir.',
  tags: ['efekt', 'lens', 'fısheye', 'bozulma', 'varil', 'yastık', 'distortion'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    k1: { type: 'number', ...C.ranges.k1, default: C.defaults.k1, label: 'Bozulma (+ varil, - yastık)', group: 'temel', bindable: true },
    k2: { type: 'number', ...C.ranges.k2, default: C.defaults.k2, label: 'Bozulma 2 (kenar)', group: 'temel', bindable: true },
    zoom: { type: 'number', ...C.ranges.zoom, default: C.defaults.zoom, label: 'Zoom', group: 'temel', bindable: true },
    merkezX: { type: 'number', ...C.ranges.merkezX, default: C.defaults.merkezX, label: 'Merkez X', group: 'temel', bindable: true },
    merkezY: { type: 'number', ...C.ranges.merkezY, default: C.defaults.merkezY, label: 'Merkez Y', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      k1: uniform(C.defaults.k1),
      k2: uniform(C.defaults.k2),
      zoom: uniform(C.defaults.zoom),
      center: uniform(new Vector2(C.defaults.merkezX, C.defaults.merkezY)),
    };
    const apply = () => {
      U.k1.value = cur.k1;
      U.k2.value = cur.k2;
      U.zoom.value = Math.max(cur.zoom, C.ranges.zoom.min);
      U.center.value.set(cur.merkezX, cur.merkezY);
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const ratio = size.x.div(max(size.y, 1)); // en / boy
        const aspect = vec2(ratio, 1);
        const q = uv().sub(U.center).mul(aspect).mul(C.radiusScale); // r = 1: yarım ekran yüksekliği
        const r2 = dot(q, q);
        const k = r2.mul(U.k2).add(U.k1).mul(r2).add(1).div(U.zoom); // (1 + k1 r^2 + k2 r^4) / zoom
        const s = q.mul(k).div(aspect.mul(C.radiusScale)).add(U.center);
        const inside = s.x.greaterThanEqual(0).and(s.x.lessThanEqual(1)).and(s.y.greaterThanEqual(0)).and(s.y.lessThanEqual(1));
        const px = input.sample(s);
        return vec4(select(inside, px.rgb, vec3(0)), px.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['k1', 'k2', 'zoom', 'merkezX', 'merkezY']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
