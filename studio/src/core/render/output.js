// output.js: projektör penceresi bağlantısı (projector.html). legacy/app/src/engine/outputWindow.js'ten kopyalanıp
// sadeleştirildi (ekran seçimi ve tam ekran isteği Electron kabuğunda; tuş iletimi F6).
// Aynı origin popup: kontrol penceresi onun DOM'una erişir, renderer bu penceredeki canvas'a (#out) CanvasTarget ile
// çizer. Pencere kapanır ya da yeniden yüklenirse yoklama (config.output.pollMs) bunu fark eder, bağlantıyı yeniler/keser.

/**
 * @param {object} o
 * @param {object} o.config platform config (output.page, windowName, pollMs, connectTimeoutMs, windowed;
 *   render.maxPixelRatio)
 * @param {(win: Window, canvas: HTMLCanvasElement) => void} o.onConnect
 * @param {() => void} o.onDisconnect
 * @param {() => void} [o.onResize]
 * @param {Window} [o.host] açan pencere (test için enjekte edilebilir)
 */
export function createProjector({ config, onConnect, onDisconnect, onResize, host = globalThis.window }) {
  const C = config.output;
  let win = null;
  let canvas = null;
  let connected = false;
  let poll = 0;
  let message = '';

  function connect(w, c) {
    if (connected) disconnect();
    canvas = c;
    connected = true;
    w.addEventListener('resize', () => onResize?.());
    w.document.addEventListener('fullscreenchange', () => onResize?.());
    onConnect(w, c);
  }

  function disconnect() {
    if (!connected) return;
    connected = false;
    canvas = null;
    onDisconnect();
  }

  function startPolling() {
    host.clearInterval(poll);
    const t0 = host.performance.now();
    poll = host.setInterval(() => {
      const w = win;
      if (!w || w.closed) {
        disconnect();
        host.clearInterval(poll);
        win = null;
        return;
      }
      let doc;
      try {
        doc = w.document;
      } catch {
        return; // gezinme sürüyor
      }
      const c = doc?.readyState === 'complete' ? doc.getElementById('out') : null;
      if (c && c !== canvas) connect(w, c);
      else if (!c && connected) disconnect(); // yeniden yükleniyor
      else if (!connected && host.performance.now() - t0 > C.connectTimeoutMs) {
        message = 'Projektör penceresine bağlanılamadı.';
      }
    }, C.pollMs);
  }

  return {
    get connected() {
      return connected;
    },
    get message() {
      return message;
    },
    get window() {
      return connected ? win : null;
    },
    get canvas() {
      return canvas;
    },

    /** Projektör canvas'ının CSS boyutu ve piksel oranı (bağlı değilse null). */
    size() {
      if (!connected) return null;
      return {
        w: win.innerWidth,
        h: win.innerHeight,
        dpr: Math.min(win.devicePixelRatio || 1, config.render.maxPixelRatio),
      };
    },

    /**
     * Pencereyi açar; zaten açıksa öne getirir. Tarayıcıda kullanıcı jestinden çağrılmalı (popup engeli).
     * Electron'da kabuk pencereyi ekran 2'ye yerleştirir (ADR-0016 §3).
     * @returns {boolean} pencere açıldı/var mı
     */
    open() {
      if (win && !win.closed) {
        win.focus();
        return true;
      }
      const feat = `popup,width=${C.windowed.width},height=${C.windowed.height}`;
      const w = host.open(C.page, C.windowName, feat);
      if (!w) {
        message = 'Açılır pencere engellendi: tarayıcıda bu site için açılır pencerelere izin ver.';
        return false;
      }
      message = '';
      win = w;
      startPolling();
      return true;
    },

    close() {
      host.clearInterval(poll);
      if (win && !win.closed) win.close();
      win = null;
      disconnect();
    },

    dispose() {
      host.clearInterval(poll);
      disconnect();
    },
  };
}
