// halftoneFx: Halftone (kind: 'fx', siyah sınıfı 'zero'). İki mod:
//  - nokta: döndürülmüş ızgarada hücre başına tek daire, alan = algısal (sRGB) parlaklık; dairenin rengi kaynağın tonu (parlaklığa bölünmüş)
//    ya da tek renk. Karanlık = nokta yok.
//  - cmyk: kaynak C,M,Y,K'ye ayrılır (K = min, tam gri bileşen kaldırma), her mürekkep kendi açısında (15/75/0/45°) nokta olur,
//    "kağıt" (beyaz ya da tek renk ışık) üzerinde çarpımsal süzgeç olarak birleşir. Siyah girdi = tüm hücreler kapalı = ışık yok.
// Yöntem: standart halftone ekran (döndürülmüş ızgara + eşik dairesi), TSL'de yazıldı; fikir three/examples/jsm/tsl/display/DotScreenNode.js
// (MIT, three.js yazarları, kod alınmadı: orada nokta modeli sinüs deseni, burada hücre merkezi örneklemeli daire). ADR-0033.
// Renk uzayı: fx girdisi DOĞRUSAL sRGB HalfFloat (bkz. ditherFx); alan/kapsama algısal olsun diye parlaklık sRGB'ye kodlanıp ölçülür.
// Hücre rengi/boyutu hücre merkezi çevresindeki 5 noktanın ortalamasıdır (küçük nesneler merkezi ıskalamasın).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Color, Vector2 } from 'three/webgpu';
import { clamp, cos, dot, float, floor, length, max, mix, sin, sqrt, sRGBTransferOETF, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { halftoneFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const COLOR = C.hex(C.defaults.color);
const DEG = Math.PI / 180;

const rotate = (p, c, s) => vec2(c.mul(p.x).add(s.mul(p.y)), c.mul(p.y).sub(s.mul(p.x)));
const unrotate = (q, c, s) => vec2(c.mul(q.x).sub(s.mul(q.y)), s.mul(q.x).add(c.mul(q.y)));
const enc = (x) => sRGBTransferOETF(vec3(x)).x; // tek kanalı sRGB'ye kodla

/** Döndürülmüş ızgara: piksel konumu (ekran px), hücre px, açı (radyan, düğüm) → hücre içi yerel konum ve hücre ortalama rengi. */
function grid(input, px, size, cell, angle) {
  const c = cos(angle);
  const s = sin(angle);
  const q = rotate(px, c, s).div(cell);
  const idx = floor(q);
  const local = q.sub(idx).sub(0.5);
  const center = idx.add(0.5);
  let acc = vec4(0);
  for (const [ox, oy] of C.taps) acc = acc.add(input.sample(unrotate(center.add(vec2(ox, oy)).mul(cell), c, s).div(size)));
  acc = acc.div(C.taps.length);
  return { dist: length(local), rgb: clamp(acc.rgb, 0, 1), a: acc.a };
}

/** Nokta kapsaması 0..1: alan = amount, kenar bandı 1 px + yumuşaklık. amount 0 → r 0 → kapsama tam 0. */
function coverage(dist, amount, cell, soft) {
  const r = sqrt(clamp(amount, 0, 1)).mul(C.fullRadius);
  const w = cell.reciprocal().add(soft.mul(r).mul(C.edgeSoftScale));
  return clamp(r.sub(dist).div(w), 0, 1);
}

export default {
  id: 'halftoneFx',
  kind: 'fx',
  name: 'Halftone',
  description: 'Görüntüyü döndürülmüş ızgarada parlaklığa göre büyüyen noktalara (ya da CMYK ofset noktalarına) çevirir.',
  tags: ['efekt', 'halftone', 'nokta', 'cmyk', 'baskı', 'retro'],
  category: 'Stilize',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    mode: { type: 'enum', options: C.modes, default: C.defaults.mode, label: 'Mod', group: 'temel' },
    cell: { type: 'number', ...C.ranges.cell, default: C.defaults.cell, unit: 'px', label: 'Hücre boyu', group: 'temel', bindable: true },
    angle: { type: 'number', ...C.ranges.angle, default: C.defaults.angle, unit: '°', label: 'Açı', group: 'temel', bindable: true },
    softness: { type: 'number', ...C.ranges.softness, default: C.defaults.softness, label: 'Nokta yumuşaklığı', group: 'temel', bindable: true },
    colorMode: { type: 'enum', options: C.colorModes, default: C.defaults.colorMode, label: 'Renk modu', group: 'temel' },
    color: { type: 'color', default: COLOR, label: 'Renk', group: 'temel' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults, color: COLOR };

    const U = {
      cell: uniform(C.defaults.cell),
      angle: uniform(C.defaults.angle * DEG),
      cmykRot: uniform((C.defaults.angle - C.cmykBaseAngle) * DEG),
      softness: uniform(C.defaults.softness),
      wCmyk: uniform(0),
      wSingle: uniform(0),
      color: uniform(new Color(COLOR)),
    };

    const apply = () => {
      U.cell.value = Math.max(1, cur.cell);
      U.angle.value = cur.angle * DEG;
      U.cmykRot.value = (cur.angle - C.cmykBaseAngle) * DEG;
      U.softness.value = cur.softness;
      U.wCmyk.value = cur.mode === 'cmyk' ? 1 : 0;
      U.wSingle.value = cur.colorMode === 'tek' ? 1 : 0;
      U.color.value.set(cur.color);
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const px = uv().mul(size);
        const lumaW = vec3(...C.luma);
        const rad = (deg) => U.cmykRot.add(deg * DEG);
        const wC = U.wCmyk;

        // Izgara açıları: nokta modunda hepsi tek açı (yalnız g0 kullanılır), cmyk'ta kendi açıları. Dallanma yok (örnekleme tekdüze akışta).
        const A = C.cmykAngles;
        const g0 = grid(input, px, size, U.cell, mix(U.angle, rad(A.c), wC)); // nokta: tek ızgara / cmyk: C
        const g1 = grid(input, px, size, U.cell, rad(A.m));
        const g2 = grid(input, px, size, U.cell, rad(A.y));
        const g3 = grid(input, px, size, U.cell, rad(A.k));
        const maxCh = (rgb) => max(max(rgb.r, rgb.g), rgb.b);

        // --- nokta modu ---
        const litDot = step(C.blackEps, maxCh(g0.rgb));
        const lum = enc(dot(g0.rgb, lumaW));
        const covDot = coverage(g0.dist, lum, U.cell, U.softness);
        const hue = g0.rgb.div(max(maxCh(g0.rgb), C.blackEps));
        const dotRgb = mix(hue, vec3(U.color), U.wSingle).mul(covDot).mul(litDot);

        // --- cmyk modu: mürekkep miktarı = 1 - kodlanmış kanal, K = min, diğerlerinden çıkarılır ---
        const inkOf = (g, pick) => {
          const e = vec3(enc(g.rgb.r), enc(g.rgb.g), enc(g.rgb.b));
          const k = float(1).sub(maxCh(e));
          return pick === 'k' ? k : float(1).sub(pick === 'c' ? e.x : pick === 'm' ? e.y : e.z).sub(k);
        };
        const factor = (g, key) => {
          const t = vec3(...C.inkColors[key]);
          return vec3(1).sub(vec3(1).sub(t).mul(coverage(g.dist, inkOf(g, key), U.cell, U.softness)));
        };
        const litCmyk = step(C.blackEps, max(max(maxCh(g0.rgb), maxCh(g1.rgb)), max(maxCh(g2.rgb), maxCh(g3.rgb))));
        const paper = mix(vec3(1), vec3(U.color), U.wSingle);
        const cmykRgb = paper.mul(factor(g0, 'c')).mul(factor(g1, 'm')).mul(factor(g2, 'y')).mul(factor(g3, 'k')).mul(litCmyk);

        const out = mix(dotRgb, cmykRgb, wC);
        return vec4(max(out, 0), g0.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['cell', 'angle', 'softness']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('mode') && C.modes.some((m) => m.value === params.mode)) cur.mode = params.mode;
        if (has('colorMode') && C.colorModes.some((m) => m.value === params.colorMode)) cur.colorMode = params.colorMode;
        if (has('color') && typeof params.color === 'string') cur.color = params.color;
        apply();
      },
      dispose() {},
    };
  },
};
