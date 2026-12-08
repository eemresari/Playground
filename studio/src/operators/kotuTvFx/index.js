// kotuTvFx: Kötü TV (kind: 'fx', siyah sınıfı 'zero'). Bozuk televizyon: satıra göre yumuşak+ince yatay dalga bozulması, kayma, çarpan statik.
// İlham: Felix Turner "BadTVShader" (2014, MIT; https://github.com/felixturner/bad-tv-shader) ve Vidvox ISF-Files "Bad TV.fs" uyarlaması
// (MIT, CREDIT: Vidvox; başlıkta Shadertoy/farklı lisans yok). Kod alınmadı: 1B değer gürültüsü ve çarpan statik kendi TSL'imizle yazıldı;
// Ashima simplex kullanılmadı. Orijinaldeki toplamalı gürültü ve parlaklık artışı yok: yalnız ofset ve çarpan (≤ 1), siyah girdi tam (0,0,0).
// UV dışı örnek siyah (orijinaldeki fract sarma yok). Zaman env.time. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { abs, clamp, float, floor, fract, max, mix, mod, sin, smoothstep, step, uniform, uv, vec2, vec4 } from 'three/tsl';
import { kotuTvFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const hash = (x) => fract(sin(x.mul(127.1)).mul(43758.5453)); // 0..1; x küçük tutulur (mod ile)
/** 1B değer gürültüsü, -1..1 (kübik yumuşatma). */
const vnoise = (x) => {
  const i = floor(x);
  const f = smoothstep(0, 1, fract(x));
  const a = hash(mod(i, 1024));
  const b = hash(mod(i.add(1), 1024));
  return mix(a, b, f).mul(2).sub(1);
};

export default {
  id: 'kotuTvFx',
  kind: 'fx',
  name: 'Kötü TV',
  description: 'Bozuk televizyon: satıra göre dalgalı yatay bozulma, kayma ve statik. Yalnız karartır, ışık eklemez.',
  tags: ['efekt', 'tv', 'bozuk', 'retro', 'statik', 'analog'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    bozulma: { type: 'number', ...C.ranges.bozulma, default: C.defaults.bozulma, label: 'Bozulma', group: 'temel', bindable: true },
    kalin: { type: 'number', ...C.ranges.kalin, default: C.defaults.kalin, label: 'Kalın dalga', group: 'temel', bindable: true },
    ince: { type: 'number', ...C.ranges.ince, default: C.defaults.ince, label: 'İnce tane', group: 'temel', bindable: true },
    yatayKayma: { type: 'number', ...C.ranges.yatayKayma, default: C.defaults.yatayKayma, label: 'Yatay kayma', group: 'temel', bindable: true },
    dikKayma: { type: 'number', ...C.ranges.dikKayma, default: C.defaults.dikKayma, label: 'Dikey kayma', group: 'temel', bindable: true },
    hiz: { type: 'number', ...C.ranges.hiz, default: C.defaults.hiz, label: 'Akış hızı', group: 'gelismis', bindable: true },
    statik: { type: 'number', ...C.ranges.statik, default: C.defaults.statik, label: 'Statik', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      master: uniform(C.defaults.bozulma),
      thick: uniform(C.defaults.kalin),
      fine: uniform(C.defaults.ince),
      shiftX: uniform(C.defaults.yatayKayma),
      shiftY: uniform(C.defaults.dikKayma),
      speed: uniform(C.defaults.hiz),
      stat: uniform(C.defaults.statik),
    };
    const apply = () => {
      U.master.value = cur.bozulma;
      U.thick.value = cur.kalin;
      U.fine.value = cur.ince;
      U.shiftX.value = cur.yatayKayma;
      U.shiftY.value = cur.dikKayma;
      U.speed.value = cur.hiz;
      U.stat.value = cur.statik;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const t = env?.time ?? float(0);
        const u = uv();
        const yt = u.y.sub(mod(t.mul(U.speed), 64)); // dalgalar yukarı akar

        // Kalın dalga: ofset küp ile güçlendirilir (çoğu yerde küçük, tepelerde keskin).
        const kd = U.thick.mul(C.thick.boost);
        const smooth = vnoise(yt.mul(C.thick.freq)).mul(C.thick.amp).mul(kd);
        const thick = smooth.mul(smooth).mul(smooth).div(max(kd, 0.001));
        const fine = vnoise(yt.mul(C.fine.freq)).mul(C.fine.amp).mul(U.fine);
        const off = thick.add(fine).mul(U.master);

        const q = vec2(u.x.add(off).add(U.shiftX), u.y.sub(U.shiftY));
        const inside = step(0, q.x).mul(step(q.x, 1)).mul(step(0, q.y)).mul(step(q.y, 1));
        const c = input.sample(clamp(q, 0, 1));

        // Çarpan statik + hafif tarama çizgisi (ikisi de ≤ 1).
        const px = floor(u.mul(size));
        const nTick = mod(floor(t.mul(C.staticFps)), 256);
        const grain = hash(mod(px.x.add(px.y.mul(1.7)), 997).add(nTick.mul(13.1)));
        const scan = float(1).sub(abs(sin(u.y.mul(size.y).div(C.scan.thickness).mul(Math.PI))).mul(C.scan.depth));
        const mult = float(1).sub(U.stat.mul(C.staticDepth).mul(grain)).mul(scan);
        return vec4(c.rgb.mul(max(mult, 0)).mul(inside), c.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['bozulma', 'kalin', 'ince', 'yatayKayma', 'dikKayma', 'hiz', 'statik']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
