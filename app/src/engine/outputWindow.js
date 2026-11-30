// outputWindow.js — projektör penceresi (public/output.html). Aynı origin popup: kontrol penceresi doğrudan
// DOM'una erişir, motor bu penceredeki canvas'a çizer (CanvasTarget). Pencere kapanır ya da yeniden yüklenirse
// yoklama (pollMs) bunu fark eder ve bağlantıyı yeniler/keser.
// Ekran seçimi: Window Management API (getScreenDetails) varsa pencere seçilen ekranda açılır.

import { config } from '../config.js';

export class OutputWindow {
  /** @type {Window|null} */
  win = null;
  /** @type {HTMLCanvasElement|null} */
  canvas = null;
  connected = false;
  /** Bilinen ekranlar: [{ id, label, left, top, width, height, primary }] (izin yoksa boş). */
  screens = [];
  screenId = safeGet(config.output.screenStorageKey) || '';
  message = '';
  #poll = 0;
  #token = Math.random().toString(36).slice(2);

  /**
   * @param {object} hooks
   * @param {(win: Window, canvas: HTMLCanvasElement) => void} hooks.onConnect
   * @param {() => void} hooks.onDisconnect
   * @param {(e: KeyboardEvent) => void} hooks.onKey  projektör penceresindeki tuşlar
   * @param {() => void} [hooks.onResize]
   */
  constructor(hooks) {
    this.hooks = hooks;
  }

  /** Projektör penceresinin CSS boyutu ve piksel oranı (bağlı değilse null). */
  size() {
    if (!this.connected) return null;
    const w = this.win;
    return { w: w.innerWidth, h: w.innerHeight, dpr: Math.min(w.devicePixelRatio || 1, config.output.maxPixelRatio) };
  }

  get fullscreen() {
    return !!(this.connected && this.win.document.fullscreenElement);
  }

  /** Ekran listesini ister (tarayıcı izin sorabilir). Dönen liste UI'da seçilir. */
  async detectScreens() {
    if (!('getScreenDetails' in window)) {
      this.message = 'Tarayıcı ekran listesini desteklemiyor: pencereyi projektöre sürükleyip çift tıkla.';
      return this.screens;
    }
    try {
      const d = await window.getScreenDetails();
      this.screens = d.screens.map((s, i) => ({
        id: `${s.left},${s.top},${s.width}x${s.height}`,
        label: `Ekran ${i + 1} · ${s.width}×${s.height}${s.isPrimary ? ' (ana)' : ''}${s.label ? ` · ${s.label}` : ''}`,
        left: s.availLeft ?? s.left,
        top: s.availTop ?? s.top,
        width: s.availWidth ?? s.width,
        height: s.availHeight ?? s.height,
        primary: s.isPrimary,
      }));
      // Seçim yoksa ana olmayan ilk ekran (genelde projektör).
      if (!this.screens.some((s) => s.id === this.screenId)) {
        this.screenId = (this.screens.find((s) => !s.primary) ?? this.screens[0])?.id ?? '';
      }
      this.message = '';
    } catch (e) {
      this.message = `Ekran listesi alınamadı (${e.message}). Pencereyi projektöre sürükleyip çift tıkla.`;
    }
    return this.screens;
  }

  setScreen(id) {
    this.screenId = id;
    safeSet(config.output.screenStorageKey, id);
  }

  /** Pencereyi açar (zaten açıksa öne getirir ve yeniden bağlanır). Kullanıcı tıklamasından çağrılmalı. */
  open() {
    const s = this.screens.find((x) => x.id === this.screenId);
    const feat = s
      ? `popup,left=${s.left},top=${s.top},width=${s.width},height=${s.height}`
      : 'popup,width=1280,height=720';
    if (this.win && !this.win.closed) {
      this.win.focus();
      return;
    }
    const win = window.open(config.output.url, config.output.windowName, feat);
    if (!win) {
      this.message = 'Açılır pencere engellendi: tarayıcıda bu site için açılır pencerelere izin ver.';
      return;
    }
    this.message = '';
    this.win = win;
    this.#startPolling();
  }

  close() {
    if (this.win && !this.win.closed) this.win.close();
    this.#disconnect();
  }

  /** Tam ekran ister. Tarayıcı başka pencereden isteği reddedebilir → mesaj. */
  async requestFullscreen() {
    if (!this.connected) {
      this.message = 'Önce çıktı penceresini aç.';
      return;
    }
    try {
      await this.win.document.documentElement.requestFullscreen();
      this.message = '';
    } catch {
      this.message = 'Tarayıcı izin vermedi: projektör penceresinde çift tıkla (ya da F11).';
    }
  }

  #startPolling() {
    clearInterval(this.#poll);
    const t0 = performance.now();
    this.#poll = setInterval(() => {
      const w = this.win;
      if (!w || w.closed) {
        this.#disconnect();
        clearInterval(this.#poll);
        this.win = null;
        return;
      }
      let doc;
      try {
        doc = w.document;
      } catch {
        return; // gezinme sürüyor
      }
      const canvas = doc?.readyState === 'complete' ? doc.getElementById('out') : null;
      if (canvas && canvas !== this.canvas) this.#connect(w, canvas);
      else if (!canvas && this.connected) this.#disconnect(); // yeniden yükleniyor
      else if (!this.connected && performance.now() - t0 > config.output.connectTimeoutMs) {
        this.message = 'Projektör penceresine bağlanılamadı.';
      }
    }, config.output.pollMs);
  }

  #connect(win, canvas) {
    if (this.connected) this.#disconnect();
    this.canvas = canvas;
    this.connected = true;
    win.document.body.classList.add('connected');
    win.__gommageOwner = this.#token;
    win.addEventListener('keydown', (e) => this.hooks.onKey(e));
    win.addEventListener('resize', () => this.hooks.onResize?.());
    win.document.addEventListener('fullscreenchange', () => this.hooks.onResize?.());
    this.hooks.onConnect(win, canvas);
  }

  #disconnect() {
    if (!this.connected) return;
    this.connected = false;
    this.canvas = null;
    this.hooks.onDisconnect();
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
