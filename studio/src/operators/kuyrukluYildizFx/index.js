// kuyrukluYildizFx: Kuyruklu yıldız (kind: 'fx', siyah sınıfı 'halo', feedback: true). Yalnız eşik üstü parlak pikseller iz bırakır;
// iz önceki karenin seçilen yönde `uzaklik` kadar kaymışıdır, her karede söner ve parlaklığı eşiğin altına inince kesilir (sonlu kuyruk).
// Birleşim `max(girdi, kayık önceki × etkinSönüm × kazanç)`; TOPLAMA YOK (ışık biriktirmez). UV [0,1] dışı = siyah.
// Sönüm ve kayma kare hızından bağımsız: update({dt}) uniform'ları günceller (config.js). Önceki kare: `env.previous` (fx.js fbRT).

import { max, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { kuyrukluYildizFxConfig as C, geriBeslemeAdim } from './config.js';
import thumbnail from './thumb.svg?raw';

const P = (key, label, group = 'temel') => ({ type: 'number', ...C.ranges[key], default: C.defaults[key], label, group, bindable: true });

export default {
  id: 'kuyrukluYildizFx',
  kind: 'fx',
  name: 'Kuyruklu yıldız',
  description: 'Yalnız parlak noktalar bir yöne akan sönen kuyruk bırakır; karanlık kısımlar iz bırakmaz.',
  tags: ['efekt', 'geri besleme', 'kuyruklu yıldız', 'iz', 'parlak', 'feedback'],
  category: 'Geri besleme',
  thumbnail,
  order: C.order,
  fx: { black: 'halo', feedback: true },

  params: {
    yon: P('yon', 'Yön (°)'),
    uzaklik: P('uzaklik', 'Uzaklık'),
    esik: P('esik', 'Eşik'),
    sonum: P('sonum', 'Sönüm'),
    kazanc: P('kazanc', 'Kazanç', 'gelismis'),
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    let lastDt = 1 / C.refFps;
    const U = {
      dirX: uniform(0), // kare başı kayma (ekran yüksekliği biriminde); x en/boy ile GPU'da bölünür
      dirY: uniform(0),
      esik: uniform(C.defaults.esik),
      decay: uniform(C.defaults.sonum),
    };
    const apply = () => {
      const { scale, decay } = geriBeslemeAdim(cur.sonum, lastDt);
      const ang = (cur.yon * Math.PI) / 180;
      U.dirX.value = Math.cos(ang) * cur.uzaklik * scale;
      U.dirY.value = Math.sin(ang) * cur.uzaklik * scale;
      U.esik.value = cur.esik;
      U.decay.value = decay * Math.pow(Math.min(Math.max(cur.kazanc, 0), 1), scale); // kazanç ≤ 1: ışık birikmez; ^scale: dt bağımsız
    };
    apply();

    return {
      build(input, env) {
        const prev = env.previous;
        // içerik yönde aktığı için şimdiki piksel, önceki karede kaymanın tersindeki konumdan gelir
        const s = uv().sub(vec2(U.dirX.div(env.aspect), U.dirY));
        const inside = s.x.greaterThanEqual(0).and(s.x.lessThanEqual(1)).and(s.y.greaterThanEqual(0)).and(s.y.lessThanEqual(1));
        const p = prev.sample(s).rgb;
        const bright = max(max(p.r, p.g), p.b).greaterThanEqual(U.esik); // eşik altı iz bırakmaz / kuyruk eşiğe inince kesilir
        const trail = select(inside.and(bright), p, vec3(0)).mul(U.decay);
        return vec4(max(input.rgb, trail), input.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of Object.keys(C.defaults)) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      update(frame) {
        lastDt = frame?.dt;
        apply();
      },
      dispose() {},
    };
  },
};
