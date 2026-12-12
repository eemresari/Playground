// zoomGeriBeslemeFx: Zoom geri besleme (kind: 'fx', siyah sınıfı 'halo', feedback: true). Önceki karenin çıktısı zoom/dönme/kaydırma ile
// dönüştürülüp solarak girdinin altında tutulur: tünel, spiral, video-feedback izi.
// Birleşim `max(girdi, önceki(dönüştürülmüş UV) × etkinSönüm × kazanç)`; TOPLAMA YOK (ışık biriktirmez, kazanç ≤ 1, sönüm ≤ 0,98).
// UV [0,1] dışı = siyah (kenar uzatma yok). Sönüm ve hareket kare hızından bağımsız: update({dt}) uniform'ları günceller (config.js).
// Önceki kare platformdan (`env.previous`, fx.js fbRT; koruma + mix sonrası). Sözleşme: ADR-0030 §5, operators/README.md "fx".

import { max, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { zoomGeriBeslemeFxConfig as C, geriBeslemeAdim } from './config.js';
import thumbnail from './thumb.svg?raw';

const P = (key, label, group = 'temel') => ({ type: 'number', ...C.ranges[key], default: C.defaults[key], label, group, bindable: true });

export default {
  id: 'zoomGeriBeslemeFx',
  kind: 'fx',
  name: 'Zoom geri besleme',
  description: 'Önceki kareyi büyütüp döndürerek solduran video-feedback: tüneller, spiraller, uzayan izler.',
  tags: ['efekt', 'geri besleme', 'zoom', 'tünel', 'iz', 'feedback'],
  category: 'Geri besleme',
  thumbnail,
  order: C.order,
  fx: { black: 'halo', feedback: true },

  params: {
    zoom: P('zoom', 'Zoom'),
    donme: P('donme', 'Dönme'),
    kaydirX: P('kaydirX', 'Kaydırma X'),
    kaydirY: P('kaydirY', 'Kaydırma Y'),
    sonum: P('sonum', 'Sönüm'),
    kazanc: P('kazanc', 'Kazanç', 'gelismis'),
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    let lastDt = 1 / C.refFps;
    const U = {
      zoom: uniform(1 + C.defaults.zoom),
      cs: uniform(1), // cos/sin(dönme): CPU'da bir kez, GPU'da trig yok
      sn: uniform(0),
      shiftX: uniform(0),
      shiftY: uniform(0),
      decay: uniform(C.defaults.sonum),
    };
    const apply = () => {
      const { scale, decay } = geriBeslemeAdim(cur.sonum, lastDt);
      const ang = cur.donme * scale;
      U.zoom.value = 1 + cur.zoom * scale;
      U.cs.value = Math.cos(ang);
      U.sn.value = Math.sin(ang);
      U.shiftX.value = cur.kaydirX * scale;
      U.shiftY.value = cur.kaydirY * scale;
      U.decay.value = decay * Math.pow(Math.min(Math.max(cur.kazanc, 0), 1), scale); // kazanç ≤ 1: ışık birikmez; ^scale: dt bağımsız
    };
    apply();

    return {
      build(input, env) {
        const aspect = env.aspect;
        const prev = env.previous;
        // Önceki kareyi şimdiki konuma getiren ters dönüşüm: kaydırmayı geri al, ekran-en/boy uzayında /zoom ve ters döndür
        const p = uv().sub(0.5).sub(vec2(U.shiftX, U.shiftY)).mul(vec2(aspect, 1)).div(U.zoom);
        const q = vec2(p.x.mul(U.cs).add(p.y.mul(U.sn)), p.y.mul(U.cs).sub(p.x.mul(U.sn)));
        const s = q.div(vec2(aspect, 1)).add(0.5);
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
