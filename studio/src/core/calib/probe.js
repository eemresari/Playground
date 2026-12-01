// probe.js: kamera karesini küçük bir canvas'a çizip parlaklık (luma, 0..1) okur (ADR-0023). legacy/app/src/calib/camProbe.js'ten
// uyarlandı. Satır 0 = görüntünün üstü, aynasız (maske uzayıyla aynı). DOM'a yalnız `createCanvas` ve `video` üzerinden dokunur:
// ikisi de enjekte edilir, Node'da sahte video/canvas ile sınanır. Ortak zaman yardımcıları (`wait`, `abortable`) da burada;
// runner.js ve latency.js bunları kullanır.
//
// Legacy'den farklar: canvas üretimi enjekte edilir (`createCanvas`); `now`/`raf` enjekte edilir; luma hesabı saf işlev (`lumaFromRGBA`);
// `sourceSize` (kameranın gerçek piksel boyutu) eklendi: çözücü hatayı kamera pikselinde ölçer.

/** RGBA bayt dizisinden luma (Rec.709, 0..1) → out. Saf. */
export function lumaFromRGBA(data, out) {
  for (let i = 0; i < out.length; i++) {
    out[i] = (0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2]) / 255;
  }
  return out;
}

/** Zaman aşımı (ms) beklemesi. */
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export class AbortError extends Error {
  constructor(message = 'iptal edildi') {
    super(message);
    this.name = 'AbortError';
  }
}

/** `promise`, `signal` iptal edilince AbortError ile reddedilir (takılan kamera/bekleme çalıştırıcıyı kilitlemesin). */
export function abortable(promise, signal) {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new AbortError());
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(new AbortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      }
    );
  });
}

/**
 * @param {object} o
 * @param {{ videoWidth?: number, videoHeight?: number, requestVideoFrameCallback?: Function }} o.video  kamera <video>'su
 * @param {number} o.width  okuma genişliği (yükseklik en-boydan)
 * @param {() => { width: number, height: number, getContext: Function }} [o.createCanvas]  varsayılan: document.createElement('canvas')
 * @param {(cb: () => void) => void} [o.raf]  requestVideoFrameCallback yoksa kullanılır (varsayılan requestAnimationFrame)
 * @param {() => number} [o.now]  performance.now
 */
export function createCamProbe({
  video,
  width,
  createCanvas = () => document.createElement('canvas'),
  raf = (cb) => requestAnimationFrame(cb),
  now = () => performance.now(),
}) {
  const canvas = createCanvas();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const probe = {
    width: 0,
    height: 0,
    luma: new Float32Array(0),

    /** Kameranın gerçek piksel boyutu (çözücü hatayı bu ölçekte hesaplar). */
    get sourceSize() {
      return { w: video.videoWidth || 0, h: video.videoHeight || 0 };
    },

    setWidth(w) {
      const vw = video.videoWidth || 16;
      const vh = video.videoHeight || 9;
      probe.width = Math.max(8, Math.round(w));
      probe.height = Math.max(8, Math.round((w * vh) / vw));
      canvas.width = probe.width;
      canvas.height = probe.height;
      probe.luma = new Float32Array(probe.width * probe.height);
    },

    /** Mevcut kareyi okur → luma (aynı dizi her çağrıda yeniden yazılır). */
    read() {
      const { width: W, height: H } = probe;
      ctx.drawImage(video, 0, 0, W, H);
      return lumaFromRGBA(ctx.getImageData(0, 0, W, H).data, probe.luma);
    },

    mean() {
      const L = probe.read();
      let s = 0;
      for (let i = 0; i < L.length; i++) s += L[i];
      return s / L.length;
    },

    /** Bir sonraki yeni kamera karesini bekler; geri çağrı zamanını (`now`) döner. */
    nextFrame() {
      if (typeof video.requestVideoFrameCallback === 'function') {
        return new Promise((res) => video.requestVideoFrameCallback(() => res(now())));
      }
      return new Promise((res) => raf(() => res(now())));
    },

    async frames(n) {
      let t = 0;
      for (let i = 0; i < n; i++) t = await probe.nextFrame();
      return t;
    },

    /** n karenin ortalaması (gürültü azaltma). Yeni dizi döner. */
    async readAvg(n) {
      const acc = new Float32Array(probe.luma.length);
      for (let k = 0; k < n; k++) {
        await probe.nextFrame();
        const L = probe.read();
        for (let i = 0; i < acc.length; i++) acc[i] += L[i];
      }
      for (let i = 0; i < acc.length; i++) acc[i] /= n;
      return acc;
    },
  };
  probe.setWidth(width);
  return probe;
}
