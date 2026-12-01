// preload.cjs — kontrol penceresinin dar köprüsü (ADR-0016 §3): window.studioHost. Yalnız contextBridge + ipcRenderer
// (Electron 45 sandbox'lı preload'da Node yok, yerel dosya içe aktarılamaz: kanal adları ve boyut sınırı burada
// sabit, electron/config.js'teki `ipc` ile aynı olmalı; birim testi karşılaştırır).
// Dosya yolu hiçbir yönde geçmez: renderer yalnız metin ve önerilen ad verir/alır.
// Yanıtlar { ok: true, value } | { ok: false, error }; açma/çözme src/platform/electron.js'te.
const { contextBridge, ipcRenderer } = require('electron');

const CH = {
  autosaveRead: 'studio:autosave-read',
  autosaveWrite: 'studio:autosave-write',
  autosaveFlush: 'studio:autosave-flush',
  autosaveKeepCorrupt: 'studio:autosave-keep-corrupt',
  projectOpen: 'studio:project-open',
  projectOpened: 'studio:project-opened',
  projectSave: 'studio:project-save',
  projectReset: 'studio:project-reset',
  confirmUnsaved: 'studio:confirm-unsaved',
  documentEdited: 'studio:document-edited',
  notify: 'studio:notify',
  command: 'studio:command',
  commandDone: 'studio:command-done',
};
const MAX_BYTES = 20000000; // = src/config.js project.maxBytes (ana süreç de denetler)

function text(t) {
  if (typeof t !== 'string') throw new TypeError('studioHost: metin bekleniyordu');
  if (t.length * 3 > MAX_BYTES && new TextEncoder().encode(t).length > MAX_BYTES) {
    throw new RangeError(`studioHost: metin çok büyük (sınır ${MAX_BYTES} bayt)`);
  }
  return t;
}

// Ana süreç komutları (ör. kapanışta 'flush'): işleyici bitince yanıtlanır; işleyici yoksa hemen.
let commandHandler = null;
ipcRenderer.on(CH.command, async (_e, msg) => {
  const id = msg && typeof msg.id === 'number' ? msg.id : null;
  try {
    if (commandHandler && msg && typeof msg.name === 'string') await commandHandler(msg.name);
  } catch (e) {
    console.error('[studioHost] komut hatası:', e);
  } finally {
    if (id !== null) ipcRenderer.send(CH.commandDone, id);
  }
});

// Söz döndüren işlevler async: metin denetimi hatası reddedilen söz olur (autosaveFlush eşzamanlı, fırlatır).
contextBridge.exposeInMainWorld('studioHost', {
  autosaveRead: () => ipcRenderer.invoke(CH.autosaveRead),
  autosaveWrite: async (t) => ipcRenderer.invoke(CH.autosaveWrite, text(t)),
  autosaveFlush: (t) => ipcRenderer.sendSync(CH.autosaveFlush, text(t)),
  autosaveKeepCorrupt: async (t) => ipcRenderer.invoke(CH.autosaveKeepCorrupt, text(t)),
  projectOpen: () => ipcRenderer.invoke(CH.projectOpen),
  projectOpened: (token) => ipcRenderer.invoke(CH.projectOpened, String(token)),
  projectSave: async (t, opts) =>
    ipcRenderer.invoke(CH.projectSave, text(t), {
      as: Boolean(opts && opts.as),
      suggestedName: String((opts && opts.suggestedName) || ''),
    }),
  projectReset: () => ipcRenderer.invoke(CH.projectReset),
  confirmUnsaved: (name) => ipcRenderer.invoke(CH.confirmUnsaved, String(name)),
  setDocumentEdited: (dirty) => ipcRenderer.invoke(CH.documentEdited, Boolean(dirty)),
  notify: (level, message) => ipcRenderer.invoke(CH.notify, String(level), String(message)),
  onCommand: (cb) => {
    commandHandler = typeof cb === 'function' ? cb : null;
  },
});
