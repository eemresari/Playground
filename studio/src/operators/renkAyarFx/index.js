// renkAyarFx: Renk ayarı (kind: 'fx', siyah sınıfı 'lifts'). Parlaklık, kontrast, doygunluk, ton kaydırma, sıcaklık, gamma; TSL'de yazıldı.
// Renk uzayı: fx girdisi DOĞRUSAL sRGB HalfFloat (core/render/program.js). Ayarlar algısal olsun diye girdiyi sRGB'ye kodlar (sRGBTransferOETF),
// sırayla uygular: sıcaklık (kırmızı/mavi çarpanı) → ton (three `hue`, radyan) → doygunluk (luma ile karışım) → kontrast (0.5 ekseni)
// → parlaklık (toplama) → gamma (pow 1/gamma), sonra doğrusala döner (sRGBTransferEOTF). Alfa korunur.
// Siyah: parlaklık > 0 ve kontrast < 1 siyahı kaldırır (0 girdi → > 0 çıktı), bu yüzden sınıf 'lifts': platform girdi ≈ 0 pikselde
// çıktıyı 0'a doğru karıştırır, kullanıcı yine parlaklıkla zemini değil içeriği aydınlatır. Tüm parametreler uniform; build yalnız zincir değişince.
// Sözleşme: ADR-0030, operators/README.md "fx".

import { MathUtils } from 'three/webgpu';
import { clamp, dot, float, hue, max, mix, pow, sRGBTransferEOTF, sRGBTransferOETF, uniform, uv, vec3, vec4 } from 'three/tsl';
import { renkAyarFxConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const num = (key) => ({ type: 'number', ...C.ranges[key], default: C.defaults[key], group: 'temel', bindable: true });

export default {
  id: 'renkAyarFx',
  kind: 'fx',
  name: 'Renk ayarı',
  description: 'Parlaklık, kontrast, doygunluk, ton, sıcaklık ve gamma ayarı (algısal sRGB uzayında).',
  tags: ['efekt', 'renk', 'parlaklık', 'kontrast', 'doygunluk', 'ton', 'gamma'],
  category: 'Renk',
  thumbnail,
  order: C.order,
  fx: { black: 'lifts' },

  params: {
    brightness: { ...num('brightness'), label: 'Parlaklık' },
    contrast: { ...num('contrast'), label: 'Kontrast' },
    saturation: { ...num('saturation'), label: 'Doygunluk' },
    hue: { ...num('hue'), unit: '°', label: 'Ton kaydırma' },
    temperature: { ...num('temperature'), label: 'Sıcaklık' },
    gamma: { ...num('gamma'), label: 'Gamma' },
  },

  /** @param {import('../types.js').OperatorContext} _ctx */
  create(_ctx) {
    const U = {
      brightness: uniform(C.defaults.brightness),
      contrast: uniform(C.defaults.contrast),
      saturation: uniform(C.defaults.saturation),
      hue: uniform(0), // radyan
      temperature: uniform(C.defaults.temperature),
      invGamma: uniform(1),
    };

    return {
      build(input) {
        const a = input.sample(uv());
        const rgb = max(a.rgb, 0);
        let c = sRGBTransferOETF(rgb);
        const g = C.temperatureGain;
        c = c.mul(vec3(float(1).add(U.temperature.mul(g.red)), float(1).add(U.temperature.mul(g.green)), float(1).sub(U.temperature.mul(g.blue))));
        c = hue(c, U.hue);
        c = mix(vec3(dot(c, vec3(...C.luma))), c, U.saturation);
        c = c.sub(C.pivot).mul(U.contrast).add(C.pivot);
        c = c.add(U.brightness);
        c = pow(clamp(c, 0, 1), vec3(U.invGamma));
        return vec4(max(sRGBTransferEOTF(c), 0), a.a);
      },
      setParams(params, changed) {
        const has = (key) => !changed || (changed.has ? changed.has(key) : changed.includes(key));
        const ok = (k) => has(k) && Number.isFinite(params[k]);
        if (ok('brightness')) U.brightness.value = params.brightness;
        if (ok('contrast')) U.contrast.value = params.contrast;
        if (ok('saturation')) U.saturation.value = params.saturation;
        if (ok('hue')) U.hue.value = MathUtils.degToRad(params.hue);
        if (ok('temperature')) U.temperature.value = params.temperature;
        if (ok('gamma')) U.invGamma.value = 1 / Math.max(C.minGamma, params.gamma);
      },
      dispose() {},
    };
  },
};
