// aynaFx: Ayna (kind: 'fx', siyah sınıfı 'zero'). Görüntünün bir yarısını eksen boyunca yansıtır (yatay / dikey / dörtlü); eksen ötelenebilir.
// UV katlama: u' = c - |u - c| (kaynak sol/alt) ya da c + |u - c| (kaynak sağ/üst). Eksen merkezde değilse yansıyan taraf kadrajın dışına
// taşabilir: UV [0,1] dışında ise çıktı siyah (kenar yinelemesi yok). Siyah girdi: örnek 0 → çıktı 0 (zero), ışık eklenmez.
// Not: ayna gövdeyi ekranda çoğaltır; yüzün kopyası yüz elipsi dışında görünebilir (elips gerçek yüzü korur; ADR-0030, F13b Risk 2).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { abs, float, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { aynaFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'aynaFx',
  kind: 'fx',
  name: 'Ayna',
  description: 'Görüntüyü eksen boyunca yansıtır (yatay, dikey, dörtlü). Dikkat: yüzün kopyası yüz elipsi dışında görünebilir.',
  tags: ['efekt', 'ayna', 'simetri', 'yansıma', 'mirror'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    mod: { type: 'enum', options: C.modes, default: C.defaults.mod, label: 'Mod', group: 'temel' },
    merkezX: { type: 'number', ...C.ranges.merkezX, default: C.defaults.merkezX, label: 'Eksen X', group: 'temel', bindable: true },
    merkezY: { type: 'number', ...C.ranges.merkezY, default: C.defaults.merkezY, label: 'Eksen Y', group: 'temel', bindable: true },
    kenar: { type: 'enum', options: C.sides, default: C.defaults.kenar, label: 'Kaynak taraf', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      center: uniform(new Vector2(C.defaults.merkezX, C.defaults.merkezY)),
      useX: uniform(1), // yatay yansıma açık
      useY: uniform(0), // dikey yansıma açık
      flip: uniform(0), // 1 = sağ/üst kalır
    };
    const apply = () => {
      U.center.value.set(cur.merkezX, cur.merkezY);
      U.useX.value = cur.mod === 'yatay' || cur.mod === 'dortlu' ? 1 : 0;
      U.useY.value = cur.mod === 'dikey' || cur.mod === 'dortlu' ? 1 : 0;
      U.flip.value = cur.kenar === 'sag-ust' ? 1 : 0;
    };
    apply();

    return {
      build(input, _env) {
        const p = uv();
        const d = p.sub(U.center);
        const sgn = select(U.flip.greaterThan(0.5), float(1), float(-1)); // -1: c - |d|, +1: c + |d|
        const folded = U.center.add(abs(d).mul(sgn));
        const q = vec2(select(U.useX.greaterThan(0.5), folded.x, p.x), select(U.useY.greaterThan(0.5), folded.y, p.y));
        const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
        const s = input.sample(q);
        return vec4(select(inside, s.rgb, vec3(0)), s.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['merkezX', 'merkezY']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('mod') && C.modes.some((m) => m.value === params.mod)) cur.mod = params.mod;
        if (has('kenar') && C.sides.some((s) => s.value === params.kenar)) cur.kenar = params.kenar;
        apply();
      },
      dispose() {},
    };
  },
};
