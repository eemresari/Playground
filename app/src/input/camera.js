// camera.js — getUserMedia, cihaz listesi/seçimi, video dosyası modu.

import { config } from '../config.js';

export class CameraInput {
  video = document.createElement('video');
  stream = null;
  source = 'none'; // 'webcam' | 'file'
  deviceId = null;

  constructor() {
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
  }

  get width() {
    return this.video.videoWidth;
  }
  get height() {
    return this.video.videoHeight;
  }
  get ready() {
    return this.video.readyState >= 2 && this.video.videoWidth > 0;
  }

  /** ?video=... varsa dosyayı, yoksa webcam'i başlatır. */
  async start() {
    const file = new URLSearchParams(location.search).get(config.camera.videoParam);
    if (file) return this.startFile(file);
    const saved = safeGet(config.camera.storageKey);
    return this.startWebcam(saved || undefined);
  }

  async startFile(url) {
    this.#stopStream();
    this.source = 'file';
    this.video.srcObject = null;
    this.video.src = url;
    this.video.loop = true;
    await this.video.play();
    await this.#waitForSize();
  }

  async startWebcam(deviceId) {
    this.#stopStream();
    this.source = 'webcam';
    const video = {
      width: { ideal: config.camera.width },
      height: { ideal: config.camera.height },
      frameRate: { ideal: config.camera.frameRate },
    };
    if (deviceId) video.deviceId = { exact: deviceId };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (err) {
      // Kayıtlı cihaz artık yoksa varsayılana düş.
      if (deviceId && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
        safeSet(config.camera.storageKey, '');
        return this.startWebcam(undefined);
      }
      throw err;
    }
    const track = this.stream.getVideoTracks()[0];
    this.deviceId = track.getSettings().deviceId ?? null;
    if (this.deviceId) safeSet(config.camera.storageKey, this.deviceId);
    this.video.removeAttribute('src');
    this.video.srcObject = this.stream;
    await this.video.play();
    await this.#waitForSize();
    console.info('[camera]', track.label, track.getSettings());
  }

  /** İzin alındıktan sonra etiketlerle birlikte döner. */
  async listDevices() {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((d) => d.kind === 'videoinput')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Kamera ${i + 1}` }));
  }

  #stopStream() {
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  #waitForSize() {
    if (this.ready) return Promise.resolve();
    return new Promise((resolve) => {
      const check = () => (this.ready ? resolve() : requestAnimationFrame(check));
      check();
    });
  }
}

function safeGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function safeSet(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* yok say */
  }
}
