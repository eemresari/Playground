// camProbe.js — kamera karesini küçük bir canvas'a çizip parlaklık (luma, 0..1) okur.
// Satır 0 = görüntünün üstü, aynasız (maske uzayıyla aynı).

export class CamProbe {
  /** @param {HTMLVideoElement} video @param {number} width okuma genişliği (yükseklik en-boydan) */
  constructor(video, width) {
    this.video = video;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.setWidth(width);
  }

  setWidth(width) {
    const vw = this.video.videoWidth || 16, vh = this.video.videoHeight || 9;
    this.width = Math.max(8, Math.round(width));
    this.height = Math.max(8, Math.round((width * vh) / vw));
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    this.luma = new Float32Array(this.width * this.height);
  }

  /** Mevcut kareyi okur → this.luma. */
  read() {
    const { ctx, width: W, height: H } = this;
    ctx.drawImage(this.video, 0, 0, W, H);
    const d = ctx.getImageData(0, 0, W, H).data;
    const L = this.luma;
    for (let i = 0; i < L.length; i++) L[i] = (0.2126 * d[i * 4] + 0.7152 * d[i * 4 + 1] + 0.0722 * d[i * 4 + 2]) / 255;
    return L;
  }

  mean() {
    const L = this.read();
    let s = 0;
    for (let i = 0; i < L.length; i++) s += L[i];
    return s / L.length;
  }

  /** Bir sonraki yeni kamera karesini bekler; callback zamanını (performance.now) döner. */
  nextFrame() {
    const v = this.video;
    if ('requestVideoFrameCallback' in v) return new Promise((res) => v.requestVideoFrameCallback(() => res(performance.now())));
    return new Promise((res) => requestAnimationFrame(() => res(performance.now())));
  }

  async frames(n) {
    let t = 0;
    for (let i = 0; i < n; i++) t = await this.nextFrame();
    return t;
  }

  /** n karenin ortalaması (gürültü azaltma). */
  async readAvg(n) {
    const acc = new Float32Array(this.luma.length);
    for (let k = 0; k < n; k++) {
      await this.nextFrame();
      const L = this.read();
      for (let i = 0; i < acc.length; i++) acc[i] += L[i];
    }
    for (let i = 0; i < acc.length; i++) acc[i] /= n;
    return acc;
  }
}

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
