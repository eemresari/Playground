// dilimFx: Dilim (kind: 'fx', siyah sınıfı 'zero'). Görüntüyü N şeride böler, her şeridi kendi hash'iyle yatay (ya da dikey) kaydırır.
// Fikir: constraint-systems/sift (MIT; yalnız fikir), kod TSL'de yeniden yazıldı. Kayma desenini `hiz` Hz'de yeniler (<= 12 Hz, config);
// `kayma` genliktir ve sinyale bağlanır (tetik/LFO ile şeritler açılır). Kayma [0,1] dışına çıkarsa örnek siyahtır (kenar yinelemesi yok).
// Siyah: yalnız örnekleme + select, ışık eklemez, kazanç <= 1: girdi 0 ise çıktı tam (0,0,0).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { dot, fract, floor, mod, select, sin, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { dilimFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'dilimFx',
  kind: 'fx',
  name: 'Dilim',
  description: 'Görüntüyü şeritlere böler ve her şeridi rastgele kaydırır (glitch dilimleri). Kayma miktarı sinyale bağlanabilir.',
  tags: ['efekt', 'dilim', 'glitch', 'şerit', 'kayma', 'slice'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    sayi: { type: 'number', ...C.ranges.sayi, default: C.defaults.sayi, label: 'Şerit sayısı', group: 'temel', bindable: true },
    kayma: { type: 'number', ...C.ranges.kayma, default: C.defaults.kayma, label: 'Kayma', group: 'temel', bindable: true },
    yon: { type: 'enum', options: C.yonler, default: C.defaults.yon, label: 'Yön', group: 'temel' },
    hiz: { type: 'number', ...C.ranges.hiz, default: C.defaults.hiz, unit: 'Hz', label: 'Yenileme hızı', group: 'temel', bindable: false },
    tohum: { type: 'number', ...C.ranges.tohum, default: C.defaults.tohum, label: 'Tohum', group: 'gelismis', bindable: false },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      sayi: uniform(C.defaults.sayi),
      kayma: uniform(C.defaults.kayma),
      dikey: uniform(0), // 1 = dikey şeritler
      hiz: uniform(C.defaults.hiz),
      tohum: uniform(C.defaults.tohum),
    };
    const apply = () => {
      U.sayi.value = Math.max(1, Math.round(cur.sayi));
      U.kayma.value = cur.kayma;
      U.dikey.value = cur.yon === 'dikey' ? 1 : 0;
      U.hiz.value = Math.min(Math.max(cur.hiz, C.ranges.hiz.min), C.ranges.hiz.max); // üst sınır: fotosensitif
      U.tohum.value = Math.round(cur.tohum);
    };
    apply();

    return {
      build(input, env) {
        const t = env?.time ?? uniform(0);
        const p = uv();
        const dikey = U.dikey.greaterThan(0.5);
        const c = select(dikey, p.x, p.y); // şerit ekseni
        const id = floor(c.mul(U.sayi));
        const step = mod(floor(t.mul(U.hiz)), 512); // desen adımı (hiz Hz); mod: float32 hassasiyeti
        const h = fract(sin(dot(vec2(id.add(U.tohum.mul(C.hash.tohumAdim)), step), vec2(...C.hash.dot))).mul(C.hash.mul)); // 0..1
        const shift = h.mul(2).sub(1).mul(U.kayma);
        const s = p.add(select(dikey, vec2(0, shift), vec2(shift, 0)));
        const inside = s.x.greaterThanEqual(0).and(s.x.lessThanEqual(1)).and(s.y.greaterThanEqual(0)).and(s.y.lessThanEqual(1));
        const px = input.sample(s);
        return vec4(select(inside, px.rgb, vec3(0)), px.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['sayi', 'kayma', 'hiz', 'tohum']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('yon') && C.yonler.some((y) => y.value === params.yon)) cur.yon = params.yon;
        apply();
      },
      dispose() {},
    };
  },
};
