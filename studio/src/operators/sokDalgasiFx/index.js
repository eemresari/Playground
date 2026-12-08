// sokDalgasiFx: Şok dalgası (kind: 'fx', siyah sınıfı 'zero'). Tek halka: merkezden `yaricap` uzaklıkta, `kalinlik` genişliğinde Gauss profilli
// bir bant görüntüyü radyal kaydırır (dışa itme / içe çekme). Zamanı KENDİSİ yürütmez: yarıçap 0..1 parametresidir, genişlemeyi sinyal
// (LFO / tetik zarfı) sürer; döngülü halka için yarıçapa testere LFO bağlanır. Standart yöntem, TSL'de yazıldı.
// r merkezden uzaklık / en uzak köşe uzaklığı (en/boy düzeltilmiş). Güç, `sonum` ile yarıçap büyüdükçe azalır: guc * (1 - sonum * yaricap).
// UV [0,1] dışında ise çıktı siyah (kenar yinelemesi yok). Siyah girdi → çıktı 0 (zero); ışık eklenmez.
// Not: halka içeriği elips üstüne kaydırabilir; zincir sonu kıskacı ve yüz koruma bunu karşılar (F13b Risk 1).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { exp, length, max, select, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { sokDalgasiFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'sokDalgasiFx',
  kind: 'fx',
  name: 'Şok dalgası',
  description: 'Tek halkalı şok dalgası; yarıçap sinyale (LFO, tetik) bağlanınca halka genişler ve görüntüyü iter.',
  tags: ['efekt', 'şok dalgası', 'halka', 'dalga', 'shockwave', 'çarpma'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    yaricap: { type: 'number', ...C.ranges.yaricap, default: C.defaults.yaricap, label: 'Yarıçap', group: 'temel', bindable: true },
    kalinlik: { type: 'number', ...C.ranges.kalinlik, default: C.defaults.kalinlik, label: 'Kalınlık', group: 'temel', bindable: true },
    guc: { type: 'number', ...C.ranges.guc, default: C.defaults.guc, label: 'Güç', group: 'temel', bindable: true },
    merkezX: { type: 'number', ...C.ranges.merkezX, default: C.defaults.merkezX, label: 'Merkez X', group: 'temel', bindable: true },
    merkezY: { type: 'number', ...C.ranges.merkezY, default: C.defaults.merkezY, label: 'Merkez Y', group: 'temel', bindable: true },
    sonum: { type: 'number', ...C.ranges.sonum, default: C.defaults.sonum, label: 'Sönüm', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      radius: uniform(C.defaults.yaricap),
      width: uniform(C.defaults.kalinlik),
      power: uniform(C.defaults.guc),
      center: uniform(new Vector2(C.defaults.merkezX, C.defaults.merkezY)),
      decay: uniform(C.defaults.sonum),
    };
    const apply = () => {
      U.radius.value = cur.yaricap;
      U.width.value = Math.max(cur.kalinlik, C.epsilon);
      U.power.value = cur.guc;
      U.center.value.set(cur.merkezX, cur.merkezY);
      U.decay.value = cur.sonum;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const ratio = size.x.div(max(size.y, 1));
        const scale = vec2(ratio, 1);
        const p = uv();
        const d = p.sub(U.center).mul(scale); // yükseklik birimi
        const reach = length(scale).mul(0.5); // merkezden köşe uzaklığı → normalize r = 1
        const r = length(d);
        const x = r.div(reach).sub(U.radius).div(U.width); // halka ekseninde işaretli konum (kalınlık biriminde)
        const profile = exp(x.mul(x).negate()); // Gauss bandı
        const damp = max(U.decay.mul(U.radius).oneMinus(), 0);
        const disp = profile.mul(U.power).mul(damp); // yükseklik birimi
        const dir = d.div(max(r, C.epsilon));
        const q = p.sub(dir.mul(disp).div(scale)); // güç > 0: halka içeriği dışa iter
        const inside = q.x.greaterThanEqual(0).and(q.x.lessThanEqual(1)).and(q.y.greaterThanEqual(0)).and(q.y.lessThanEqual(1));
        const s = input.sample(q);
        return vec4(select(inside, s.rgb, vec3(0)), s.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['yaricap', 'kalinlik', 'guc', 'merkezX', 'merkezY', 'sonum']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
