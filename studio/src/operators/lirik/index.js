// lirik: şarkı sözü sinyali (kind: 'signal', needs: ['lyrics'], ADR-0041). Platform lirik sağlayıcısının (ctx.inputs.lyrics)
// kare başına tek hesaplanan özelliklerini sinyal çıkışlarına verir. Çalmıyor / kapalı / söz yok → sağlayıcı frame() null döner,
// read() null döner: bağlı parametreler taban değerini alır. Görsel çıktı yok. Tüketici kaydı: oluşturulunca use(id, true),
// dispose'ta use(id, false); yoklama yalnız tüketici varken çalışır.

import { lirikConfig as C } from './config.js';
import thumbnail from './thumb.svg?raw';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const finite01 = (v) => (typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : 0);

let seq = 0; // her örnek için tekil tüketici kimliği (ctx'te düğüm kimliği yok)

/** Tetik zarfı: since sonsuz/geçersiz → 0; since 0 → 1. */
function envelope(since, tau) {
  if (typeof since !== 'number' || !Number.isFinite(since) || since < 0) return since === 0 ? 1 : 0;
  return Math.exp(-since / tau);
}

const outputs = {};
for (const [key, label] of Object.entries(C.outputs)) outputs[key] = { label, min: 0, max: 1 };

export default {
  id: 'lirik',
  kind: 'signal',
  name: 'Lirik',
  description: 'Spotify\'da çalan şarkının sözü: satır ve kelime tetikleri, satır ve şarkı ilerlemesi.',
  tags: ['sinyal', 'lirik', 'şarkı sözü', 'spotify'],
  category: 'Sinyal',
  thumbnail,
  order: C.order,
  needs: ['lyrics'],

  params: {
    sonum: { type: 'number', ...C.sonum, label: 'Sönüm', group: 'temel', bindable: false },
  },

  outputs,

  /** @param {import('../types.js').OperatorContext & { inputs?: { lyrics?: { frame: () => (object | null), use: (id: string, on: boolean) => void } } }} ctx */
  create(ctx) {
    const source = ctx?.inputs?.lyrics ?? null;
    const id = `lirik#${++seq}`;
    let tau = C.sonum.default;
    let disposed = false;
    source?.use?.(id, true);

    return {
      setParams(params, changed) {
        if ((!changed || (changed.has ? changed.has('sonum') : changed.includes('sonum'))) && Number.isFinite(params.sonum)) {
          tau = Math.min(Math.max(params.sonum, C.sonum.min), C.sonum.max);
        }
      },

      /** @returns {Readonly<Record<string, number>> | null} sinyal yoksa null */
      read() {
        const f = source?.frame?.();
        if (!f) return null;
        return Object.freeze({
          satir: f.lineIndex >= 0 ? clamp01(envelope(f.sinceLine, tau)) : 0,
          kelime: clamp01(envelope(f.sinceWord, tau)),
          satirIlerleme: finite01(f.lineProgress),
          sarkiIlerleme: finite01(f.songProgress),
          caliyor: f.playing ? 1 : 0,
        });
      },

      dispose() {
        if (disposed) return;
        disposed = true;
        source?.use?.(id, false);
      },
    };
  },
};
