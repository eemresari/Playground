// rgbIzFx: RGB iz (kind: 'fx', siyah sınıfı 'halo', feedback: true). Önceki kare kaydırılıp KANAL BAŞINA ayrı sönümle solar: kırmızı en uzun,
// mavi en kısa yaşarsa hareket eden parlak kenarlar kırmızıdan maviye renk değiştiren bir iz bırakır.
// Birleşim `max(girdi, kayık önceki × kanalSönüm × kazanç)` (kanal kanala); TOPLAMA YOK. UV [0,1] dışı = siyah.
// Sönüm ve kayma kare hızından bağımsız: update({dt}) uniform'ları günceller (config.js). Önceki kare: `env.previous` (fx.js fbRT).

import { Vector3 } from 'three/webgpu';
import { max, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { rgbIzFxConfig as C, geriBeslemeAdim } from './config.js';
import thumbnail from './thumb.svg?raw';

const P = (key, label, group = 'temel') => ({ type: 'number', ...C.ranges[key], default: C.defaults[key], label, group, bindable: true });

export default {
  id: 'rgbIzFx',
  kind: 'fx',
  name: 'RGB iz',
  description: 'Her renk kanalı farklı hızda solar: hareket eden parlak şekiller kırmızıdan maviye akan renkli bir iz bırakır.',
  tags: ['efekt', 'geri besleme', 'rgb', 'iz', 'renk', 'feedback'],
  category: 'Geri besleme',
  thumbnail,
  order: C.order,
  fx: { black: 'halo', feedback: true },

  params: {
    sonumR: P('sonumR', 'Sönüm kırmızı'),
    sonumG: P('sonumG', 'Sönüm yeşil'),
    sonumB: P('sonumB', 'Sönüm mavi'),
    kaydirX: P('kaydirX', 'Kaydırma X'),
    kaydirY: P('kaydirY', 'Kaydırma Y'),
    kazanc: P('kazanc', 'Kazanç', 'gelismis'),
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    let lastDt = 1 / C.refFps;
    const U = {
      decay: uniform(new Vector3(C.defaults.sonumR, C.defaults.sonumG, C.defaults.sonumB)),
      shiftX: uniform(0),
      shiftY: uniform(0),
    };
    const apply = () => {
      let scale = 1;
      const d = ['sonumR', 'sonumG', 'sonumB'].map((k) => {
        const a = geriBeslemeAdim(cur[k], lastDt);
        scale = a.scale;
        return a.decay * Math.pow(Math.min(Math.max(cur.kazanc, 0), 1), a.scale); // kazanç ≤ 1; ^scale: dt bağımsız
      });
      U.decay.value.set(d[0], d[1], d[2]);
      U.shiftX.value = cur.kaydirX * scale;
      U.shiftY.value = cur.kaydirY * scale;
    };
    apply();

    return {
      build(input, env) {
        const prev = env.previous;
        // içerik kaydırma yönünde aktığı için şimdiki piksel önceki karede kaymanın tersindeki konumdan gelir
        const s = uv().sub(vec2(U.shiftX, U.shiftY));
        const inside = s.x.greaterThanEqual(0).and(s.x.lessThanEqual(1)).and(s.y.greaterThanEqual(0)).and(s.y.lessThanEqual(1));
        const trail = select(inside, prev.sample(s).rgb, vec3(0)).mul(U.decay);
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
