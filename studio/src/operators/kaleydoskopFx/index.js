// kaleydoskopFx: Kaleydoskop (kind: 'fx', siyah sınıfı 'zero'). Kutupsal katlama: merkezden açı ve uzaklık alınır, açı dilim genişliğine
// (2π / dilim) bölünüp her dilim yansıtılarak katlanır, sonuç kartezyene döndürülüp girdiden örneklenir. Standart yöntem, TSL'de yazıldı.
// Dilim sayısı uniform'dur ve tamsayıya yuvarlanır (floor), 2'nin altına inmez; değişince derleme gerekmez.
// UV [0,1] dışında ise çıktı siyah (kenar yinelemesi yok). Siyah girdi: örnek 0 → çıktı 0 (zero); ışık eklenmez.
// Not: kaleydoskop gövdeyi ekranda çoğaltır; yüzün kopyaları yüz elipsi dışında görünebilir (elips gerçek yüzü korur; F13b Risk 2).
// Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { atan, cos, floor, length, max, select, sin, uniform, uv, vec2, vec3, vec4, abs } from 'three/tsl';
import { kaleydoskopFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const TAU = Math.PI * 2;

export default {
  id: 'kaleydoskopFx',
  kind: 'fx',
  name: 'Kaleydoskop',
  description: 'Görüntüyü dilimlere katlayıp çoğaltır. Dikkat: yüzün kopyaları yüz elipsi dışında görünebilir.',
  tags: ['efekt', 'kaleydoskop', 'simetri', 'dilim', 'kaleidoscope'],
  category: 'Geometri',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    dilim: { type: 'number', ...C.ranges.dilim, default: C.defaults.dilim, label: 'Dilim', group: 'temel', bindable: true },
    donme: { type: 'number', ...C.ranges.donme, default: C.defaults.donme, unit: '°', label: 'Dönme', group: 'temel', bindable: true },
    merkezX: { type: 'number', ...C.ranges.merkezX, default: C.defaults.merkezX, label: 'Merkez X', group: 'temel', bindable: true },
    merkezY: { type: 'number', ...C.ranges.merkezY, default: C.defaults.merkezY, label: 'Merkez Y', group: 'temel', bindable: true },
    yakinlik: { type: 'number', ...C.ranges.yakinlik, default: C.defaults.yakinlik, label: 'Yakınlık', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      seg: uniform(TAU / C.defaults.dilim), // dilim açısı (rad)
      rot: uniform(0), // rad
      center: uniform(new Vector2(C.defaults.merkezX, C.defaults.merkezY)),
      zoom: uniform(C.defaults.yakinlik),
    };
    const apply = () => {
      const n = Math.max(C.ranges.dilim.min, Math.floor(cur.dilim));
      U.seg.value = TAU / n;
      U.rot.value = (cur.donme * Math.PI) / 180;
      U.center.value.set(cur.merkezX, cur.merkezY);
      U.zoom.value = Math.max(cur.yakinlik, C.ranges.yakinlik.min);
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const ratio = size.x.div(max(size.y, 1));
        const scale = vec2(ratio, 1);
        const p = uv().sub(U.center).mul(scale); // yükseklik birimi, en/boy düzeltilmiş
        const r = length(p);
        const a = atan(p.y, p.x).sub(U.rot);
        const t = a.sub(U.seg.mul(floor(a.div(U.seg)))); // 0..seg
        const folded = abs(t.sub(U.seg.mul(0.5))).add(U.rot); // dilim içinde yansıtılmış açı
        const q = vec2(cos(folded), sin(folded)).mul(r.div(U.zoom));
        const sampleUv = q.div(scale).add(U.center);
        const inside = sampleUv.x.greaterThanEqual(0).and(sampleUv.x.lessThanEqual(1)).and(sampleUv.y.greaterThanEqual(0)).and(sampleUv.y.lessThanEqual(1));
        const s = input.sample(sampleUv);
        return vec4(select(inside, s.rgb, vec3(0)), s.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['dilim', 'donme', 'merkezX', 'merkezY', 'yakinlik']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        apply();
      },
      dispose() {},
    };
  },
};
