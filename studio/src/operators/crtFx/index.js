// crtFx: CRT (kind: 'fx', siyah sınıfı 'zero'). Tüplü ekran görünümü: ekran eğriliği (varil bükmesi), tarama çizgileri, aperture/slot
// maskesi, yuvarlak köşe. Yayımlanmış CRT ilkelerinden (varil UV bükmesi, ışın profili, maske üçlüsü) kendi TSL'imizle yazıldı; kod alınmadı.
// Tarama çizgisi ve maske yalnız ÇARPAR (en çok 1), ışık eklenmez: siyah girdi tam (0,0,0). Eğrilik dışına taşan UV siyahtır (kenar yinelenmez).
// Tüm parametreler uniform; build yalnız zincir değişince çağrılır. Sözleşme: ADR-0030, operators/README.md "fx".

import { Vector2 } from 'three/webgpu';
import { abs, clamp, cos, float, floor, fract, length, max, mix, mod, pow, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import { crtFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

// Tarama profilinin ortalaması (sayısal): çizgiler piksel ızgarasından sıklaşınca desen bu ortalamaya erir (moiré yok, hücre parlaklığı korunur).
const SCAN_MEAN = (() => {
  let s = 0;
  for (let i = 0; i < 512; i++) s += Math.pow(Math.cos(((i + 0.5) / 512) * Math.PI * 2) * 0.5 + 0.5, C.beamShape);
  return s / 512;
})();

const MODE_INDEX = Object.fromEntries(C.maskeler.map((m, i) => [m.value, i]));

export default {
  id: 'crtFx',
  kind: 'fx',
  name: 'CRT',
  description: 'Tüplü ekran: eğrilik, tarama çizgileri, aperture/slot maskesi ve yuvarlak köşeler. Yalnız karartır, ışık eklemez.',
  tags: ['efekt', 'crt', 'retro', 'tarama', 'scanline', 'tüp'],
  category: 'Retro/Glitch',
  thumbnail,
  order: C.order,
  fx: { black: 'zero' },

  params: {
    scanline: { type: 'number', ...C.ranges.scanline, default: C.defaults.scanline, label: 'Tarama çizgisi', group: 'temel', bindable: true },
    sayi: { type: 'number', ...C.ranges.sayi, default: C.defaults.sayi, label: 'Çizgi sayısı', group: 'temel', bindable: true },
    maske: { type: 'enum', options: C.maskeler, default: C.defaults.maske, label: 'Maske', group: 'temel' },
    maskeSiddet: { type: 'number', ...C.ranges.maskeSiddet, default: C.defaults.maskeSiddet, label: 'Maske şiddeti', group: 'temel', bindable: true },
    egrilik: { type: 'number', ...C.ranges.egrilik, default: C.defaults.egrilik, label: 'Eğrilik', group: 'temel', bindable: true },
    kose: { type: 'number', ...C.ranges.kose, default: C.defaults.kose, label: 'Köşe yuvarlama', group: 'gelismis', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const cur = { ...C.defaults };
    const U = {
      scan: uniform(C.defaults.scanline),
      lines: uniform(C.defaults.sayi),
      maskAmt: uniform(0),
      slot: uniform(0),
      curve: uniform(C.defaults.egrilik),
      radius: uniform(C.defaults.kose),
    };
    const apply = () => {
      U.scan.value = cur.scanline;
      U.lines.value = cur.sayi;
      U.maskAmt.value = cur.maske === 'yok' ? 0 : cur.maskeSiddet;
      U.slot.value = cur.maske === 'slot' ? 1 : 0;
      U.curve.value = cur.egrilik;
      U.radius.value = cur.kose;
    };
    apply();

    return {
      build(input, env) {
        const size = env?.size ?? uniform(new Vector2(1, 1));
        const ratio = size.x.div(max(size.y, 1));
        const px = uv().mul(size); // ekran pikseli (maske çıktı uzayında)

        // Varil bükmesi: kenara doğru kaynak koordinatı büyür, taşan kısım siyah.
        const p = uv().mul(2).sub(1);
        const pw = p.mul(vec2(float(1).add(p.y.mul(p.y).mul(U.curve)), float(1).add(p.x.mul(p.x).mul(U.curve))));
        const uw = pw.mul(0.5).add(0.5);
        const inside = step(0, uw.x).mul(step(uw.x, 1)).mul(step(0, uw.y)).mul(step(uw.y, 1));
        const c = input.sample(clamp(uw, 0, 1));

        // Tarama çizgisi: çizgi başına cos profili; çarpan ≤ 1.
        const w = cos(uw.y.mul(U.lines).mul(Math.PI * 2)).mul(0.5).add(0.5);
        const aa = smoothstep(C.scanAaPx[0], C.scanAaPx[1], size.y.div(max(U.lines, 1))); // çizgi başına piksel
        const scan = mix(float(1), mix(float(SCAN_MEAN), pow(w, C.beamShape), aa), U.scan);

        // Maske: RGB üçlüsü; slot'ta satır başına yarım üçlü kayma ve satır boşluğu.
        const rowIdx = floor(px.y.div(C.slotHeight));
        const xs = px.x.add(U.slot.mul(mod(rowIdx, 2)).mul(C.apertureWidth * 0.5));
        const idx = floor(mod(xs, C.apertureWidth));
        const onehot = vec3(step(abs(idx), 0.5), step(abs(idx.sub(1)), 0.5), step(abs(idx.sub(2)), 0.5));
        const tri = mix(vec3(C.maskDim), vec3(1), onehot);
        const gapRow = step(fract(px.y.div(C.slotHeight)), C.slotGap);
        const gapCol = step(fract(xs.div(C.apertureWidth * 3)), 0.5);
        const gap = U.slot.mul(gapRow).mul(gapCol);
        const maskFull = tri.mul(mix(float(1), float(C.slotGapDim), gap));
        const mask = mix(vec3(1), maskFull, U.maskAmt);

        // Yuvarlak köşe (yarım yükseklik biriminde yuvarlatılmış kutu uzaklığı).
        const q = abs(pw.mul(vec2(ratio, 1)));
        const half = vec2(ratio, 1);
        const r = max(U.radius, 0.0001);
        const d = length(max(q.sub(half.sub(r)), 0)).sub(r);
        const corner = float(1).sub(smoothstep(0, C.cornerSoft, d));

        const gain = scan.mul(corner).mul(inside);
        return vec4(c.rgb.mul(mask).mul(gain), c.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        for (const k of ['scanline', 'sayi', 'maskeSiddet', 'egrilik', 'kose']) if (has(k) && Number.isFinite(params[k])) cur[k] = params[k];
        if (has('maske') && MODE_INDEX[params.maske] !== undefined) cur.maske = params.maske;
        apply();
      },
      dispose() {},
    };
  },
};
