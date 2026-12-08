// kromatikFx: Kromatik sapma (kind: 'fx', siyah sınıfı 'zero'). Mercek benzeri radyal renk saçılması: kırmızı merkezden dışa, mavi içe ölçeklenmiş
// konumdan örneklenir, yeşil yerinde kalır; sapma merkezden uzaklıkla artar (pow(r, falloff)). Hazır düğüm (three ChromaticAberrationNode, MIT)
// kullanılmadı: kenar yinelemesi yapar, girdi dokusunun boyutunu CPU'dan okur ve fx zincirinin girdisine (düğüm) oturmaz; fikir aynı, tek geçişli
// kendi TSL. UV dışı örnek = siyah (kenar yinelemesi yok). Siyah girdi: her kanal 0 örneklenir → tam (0,0,0).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { Fn, float, length, max, pow, select, uniform, uv, vec4 } from 'three/tsl';
import { kromatikFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'kromatikFx',
  kind: 'fx',
  name: 'Kromatik sapma',
  description: 'Merkezden uzaklaştıkça artan radyal mercek renk sapması. Yönlü kayma için RGB kaydır efektini kullan.',
  tags: ['efekt', 'kromatik', 'sapma', 'mercek', 'rgb', 'glitch'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    strength: { type: 'number', ...C.ranges.strength, default: C.defaults.strength, label: 'Güç', group: 'temel', bindable: true },
    x: { type: 'number', ...C.ranges.x, default: C.defaults.x, label: 'Merkez X', group: 'temel', bindable: true },
    y: { type: 'number', ...C.ranges.y, default: C.defaults.y, label: 'Merkez Y', group: 'temel', bindable: true },
    falloff: { type: 'number', ...C.ranges.falloff, default: C.defaults.falloff, label: 'Kenar eğrisi', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      strength: uniform(C.defaults.strength),
      center: uniform(new Vector2(C.defaults.x, C.defaults.y)),
      falloff: uniform(C.defaults.falloff),
    };
    const apply = () => {
      U.strength.value = cur.strength;
      U.center.value.set(cur.x, cur.y);
      U.falloff.value = cur.falloff;
    };
    apply();

    return {
      build(input) {
        const run = Fn(() => {
          const d = uv().sub(U.center);
          const r = max(length(d).div(Math.SQRT1_2), C.rMin); // köşe ≈ 1 (merkez ortadayken)
          const k = U.strength.mul(C.maxScale).mul(pow(r, U.falloff));
          const inside = (p) => p.x.greaterThanEqual(0).and(p.x.lessThanEqual(1)).and(p.y.greaterThanEqual(0)).and(p.y.lessThanEqual(1));
          const tap = (scale) => {
            const p = U.center.add(d.mul(scale));
            return select(inside(p), input.sample(p), vec4(0, 0, 0, 0));
          };
          const g = input.sample(uv());
          const rr = tap(float(1).add(k)).r;
          const bb = tap(float(1).sub(k)).b;
          return vec4(rr, g.g, bb, g.a);
        });
        return run();
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['strength', 'x', 'y', 'falloff']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
