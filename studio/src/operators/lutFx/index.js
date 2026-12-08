// lutFx: LUT renk görünümü (kind: 'fx', siyah sınıfı 'lifts'). Dört hazır görünüm (sıcak, soğuk, teal-turuncu, solgun) çalışma anında
// prosedürel 33³ `Data3DTexture`'a pişirilir (lut.js; LUT dosyası yok, çevrimdışı). Örnekleme three `examples/jsm/tsl/display/Lut3DNode.js`
// (MIT) yöntemiyle aynı: uvw = 0.5/N + rgb * (1 - 1/N) (kenar texel merkezi), `texture3D(...).sample(uvw)`, girdiyle `yogunluk` karışımı;
// düğüm sınıfı kullanılmadı (görünüm değişince tabloyu yerinde güncelleyip derlemeyi tekrarlamamak için aynı TextureNode kalır). ADR-0033.
// Renk uzayı: fx girdisi DOĞRUSAL sRGB (core/render/program.js). Tablo algısal (sRGB) indekslenir: girdi sRGBTransferOETF ile kodlanır,
// örnek sRGBTransferEOTF ile doğrusala döner. Tablo 8 bit; çıktı değeri üç.js doğrusal çalışma uzayı.
// Siyah: prosedürel tablolarda (0,0,0) → (0,0,0) (lut.js); yine de gerçek LUT'lar siyahı kaldırabildiğinden sınıf 'lifts'
// (platform girdi ≈ 0 pikselde çıktıyı 0'a karıştırır). Görünüm değişince yalnız tablo verisi yeniden yazılır (needsUpdate), derleme olmaz.
// Sözleşme: ADR-0030, operators/README.md "fx".

import { ClampToEdgeWrapping, Data3DTexture, LinearFilter, RGBAFormat, UnsignedByteType } from 'three/webgpu';
import { clamp, float, max, mix, sRGBTransferEOTF, sRGBTransferOETF, texture3D, uniform, uv, vec3, vec4 } from 'three/tsl';
import { lutFxConfig as C } from './config.js';
import { buildLutData } from './lut.js';
import thumbnail from './thumb.svg?raw';

export default {
  id: 'lutFx',
  kind: 'fx',
  name: 'LUT görünüm',
  description: 'Hazır renk görünümleri (sıcak, soğuk, teal-turuncu, solgun) 3D LUT ile uygular; yoğunlukla girdiyle karıştırılır.',
  tags: ['efekt', 'renk', 'lut', 'grading', 'sinematik'],
  category: 'Renk',
  thumbnail,
  order: C.order,
  fx: { black: 'lifts' },

  params: {
    look: { type: 'enum', options: C.looks.map(({ value, label }) => ({ value, label })), default: C.defaults.look, label: 'Görünüm', group: 'temel' },
    intensity: { type: 'number', ...C.ranges.intensity, default: C.defaults.intensity, label: 'Yoğunluk', group: 'temel', bindable: true },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const size = C.size;
    const data = new Uint8Array(size * size * size * 4);
    const tex = new Data3DTexture(data, size, size, size);
    tex.format = RGBAFormat;
    tex.type = UnsignedByteType;
    tex.minFilter = LinearFilter;
    tex.magFilter = LinearFilter;
    tex.wrapS = tex.wrapT = tex.wrapR = ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.unpackAlignment = 1;
    const intensity = uniform(C.defaults.intensity);
    let look = null;

    const bake = (value) => {
      const def = C.looks.find((l) => l.value === value);
      if (!def || value === look) return;
      look = value;
      buildLutData(size, def, C.luma, data);
      tex.needsUpdate = true;
    };
    bake(C.defaults.look);

    return {
      build(input) {
        const px = input.sample(uv());
        const enc = sRGBTransferOETF(clamp(max(px.rgb, 0), 0, 1));
        const half = float(0.5 / size);
        const uvw = vec3(half).add(enc.mul(1 - 1 / size));
        const graded = sRGBTransferEOTF(texture3D(tex).sample(uvw).rgb);
        return vec4(mix(px.rgb, graded, intensity), px.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        if (has('look') && typeof params.look === 'string') bake(params.look);
        if (has('intensity') && Number.isFinite(params.intensity)) intensity.value = params.intensity;
      },
      dispose() {
        tex.dispose();
      },
    };
  },
};
