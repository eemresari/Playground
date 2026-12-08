// audio: ses sinyali (kind: 'signal', needs: ['audio']). Platform ses sağlayıcısının (ctx.inputs.audio, ADR-0019)
// kare başına tek hesaplanan özniteliklerini sinyal çıkışlarına verir. Kaynak yoksa / izin reddedildiyse
// sağlayıcı frame() null döner ve read() null döner: bağlı parametreler taban değerini alır (ADR-0019 §1).
// Bu operatör ses kütüphanesini içe aktarmaz; yalnız ctx.inputs.audio okur.

import { audioConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

const outputs = {};
for (const [key, label] of Object.entries(C.outputs)) {
  outputs[key] = { label, min: 0, max: key === 'bpm' ? C.bpmMax : 1 };
}

export default {
  id: 'audio',
  kind: 'signal',
  name: 'Ses',
  description: 'Mikrofon ya da dosya sesinin seviyesi, bas/orta/tiz bantları, vuruşu ve temposu.',
  tags: ['sinyal', 'ses'],
  category: 'Sinyal',
  thumbnail,
  order: C.order,
  needs: ['audio'],

  params: {
    gain: { type: 'number', ...C.gain, label: 'Kazanç', group: 'temel', bindable: true },
  },

  outputs,

  /** @param {import('../types.js').OperatorContext & { inputs?: { audio?: { frame: () => (object | null) } } }} ctx */
  create(ctx) {
    const source = ctx?.inputs?.audio ?? null;
    let gain = C.gain.default;

    return {
      setParams(params, changed) {
        if ((!changed || (changed.has ? changed.has('gain') : changed.includes('gain'))) && Number.isFinite(params.gain)) {
          gain = params.gain;
        }
      },

      /** @returns {Readonly<Record<string, number>> | null} sinyal yoksa null; sonlu olmayan alan NaN (bağlama tabana düşer) */
      read() {
        const f = source?.frame?.();
        if (!f) return null;
        const out = {};
        for (const key of Object.keys(outputs)) {
          const v = f[key];
          if (typeof v !== 'number' || !Number.isFinite(v)) {
            out[key] = NaN;
            continue;
          }
          const scaled = C.gained.includes(key) ? v * gain : v;
          out[key] = clamp(scaled, outputs[key].min, outputs[key].max);
        }
        return Object.freeze(out); // donmuş: köprü kopyalamadan kullanır
      },

      dispose() {},
    };
  },
};
