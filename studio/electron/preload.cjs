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
  projectRecent: 'studio:project-recent',
  projectOpenRecent: 'studio:project-open-recent',
  projectLink: 'studio:project-link',
  projectAutoWrite: 'studio:project-auto-write',
  projectNextName: 'studio:project-next-name',
  projectCreate: 'studio:project-create',
  projectRename: 'studio:project-rename',
  confirmUnsaved: 'studio:confirm-unsaved',
  documentEdited: 'studio:document-edited',
  notify: 'studio:notify',
  command: 'studio:command',
  commandDone: 'studio:command-done',
  assetImportBegin: 'studio:asset-import-begin',
  assetImportChunk: 'studio:asset-import-chunk',
  assetImportEnd: 'studio:asset-import-end',
  assetImportAbort: 'studio:asset-import-abort',
  assetHas: 'studio:asset-has',
  displaysList: 'studio:displays-list',
  projectorDisplaySet: 'studio:projector-display-set',
  displaysChanged: 'studio:displays-changed',
  lyricsNowPlaying: 'studio:lyrics-now-playing',
  lyricsGet: 'studio:lyrics-get',
  lyricsCache: 'studio:lyrics-cache',
  lyricsCacheClear: 'studio:lyrics-cache-clear',
};
const MAX_BYTES = 20000000; // = src/config.js project.maxBytes (ana süreç de denetler)
const ASSET_CHUNK_BYTES = 8388608; // = src/config.js assets.chunkBytes (ana süreç de denetler)
const ASSET_ID = /^[0-9a-f]{64}$/; // = src/config.js assets.idPattern

/** Varlık parçası: Uint8Array, boş değil, ≤ ASSET_CHUNK_BYTES. Dosya yolu yok (webUtils kullanılmaz, ADR-0020 §2). */
function assetChunk(c) {
  // Dünyalar arası kopya: instanceof yerine etiket (contextBridge typed array'i yalıtılmış dünyaya kopyalar)
  if (Object.prototype.toString.call(c) !== '[object Uint8Array]') throw new TypeError('studioHost: varlık parçası Uint8Array olmalı');
  if (c.byteLength === 0 || c.byteLength > ASSET_CHUNK_BYTES) {
    throw new RangeError(`studioHost: varlık parçası 1..${ASSET_CHUNK_BYTES} bayt olmalı`);
  }
  return c;
}

/** assetHas girdisi: kimlik dizisi, her biri 64 küçük onaltılık hane. */
function assetIds(ids) {
  if (!Array.isArray(ids)) throw new TypeError('studioHost: kimlik dizisi bekleniyordu');
  const out = ids.map(String);
  for (const id of out) if (!ASSET_ID.test(id)) throw new TypeError('studioHost: geçersiz varlık kimliği');
  return out;
}

/** lyricsGet girdisi: { name, artist, album, durationMs } (dizgi/sayı; sınır denetimi ana süreçte). */
function lyricsTrack(t) {
  if (!t || typeof t !== 'object') throw new TypeError('studioHost: şarkı nesnesi bekleniyordu');
  return { name: String(t.name ?? ''), artist: String(t.artist ?? ''), album: String(t.album ?? ''), durationMs: Number(t.durationMs) };
}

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

// Ekran listesi değişti (ana → renderer, yük yok): abone geri çağrısı yükü görmez, listeyi displaysList ile yeniden okur.
const displayListeners = new Set();
ipcRenderer.on(CH.displaysChanged, () => {
  for (const fn of [...displayListeners]) {
    try {
      fn();
    } catch (e) {
      console.error('[studioHost] ekran dinleyicisi:', e);
    }
  }
});

/** Ekran kimliği: sonlu tam sayı (ana süreç ayrıca listeyle doğrular). */
function displayId(id) {
  if (typeof id !== 'number' || !Number.isInteger(id)) throw new TypeError('studioHost: ekran kimliği tam sayı olmalı');
  return id;
}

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
  projectRecent: () => ipcRenderer.invoke(CH.projectRecent),
  projectOpenRecent: async (p) => ipcRenderer.invoke(CH.projectOpenRecent, String(p)),
  projectLink: () => ipcRenderer.invoke(CH.projectLink),
  projectAutoWrite: async (t) => ipcRenderer.invoke(CH.projectAutoWrite, text(t)),
  projectNextName: async (base) => ipcRenderer.invoke(CH.projectNextName, String(base || '')),
  projectCreate: async (t, opts) => ipcRenderer.invoke(CH.projectCreate, text(t), { suggestedName: String((opts && opts.suggestedName) || '') }),
  projectRename: async (name) => ipcRenderer.invoke(CH.projectRename, String(name || '')),
  confirmUnsaved: (name) => ipcRenderer.invoke(CH.confirmUnsaved, String(name)),
  setDocumentEdited: (dirty) => ipcRenderer.invoke(CH.documentEdited, Boolean(dirty)),
  notify: (level, message) => ipcRenderer.invoke(CH.notify, String(level), String(message)),
  // Varlık içe aktarma (ADR-0020 §2): renderer File'ı parçalar; ana süreç yazar, sha256'yı ve imzayı denetler.
  assetImportBegin: async (d) =>
    ipcRenderer.invoke(CH.assetImportBegin, {
      kind: String((d && d.kind) || ''),
      name: String((d && d.name) || ''),
      bytes: Number(d && d.bytes),
    }),
  assetImportChunk: async (session, chunk) => ipcRenderer.invoke(CH.assetImportChunk, String(session), assetChunk(chunk)),
  assetImportEnd: async (session) => ipcRenderer.invoke(CH.assetImportEnd, String(session)),
  assetImportAbort: async (session) => ipcRenderer.invoke(CH.assetImportAbort, String(session)),
  assetHas: async (ids) => ipcRenderer.invoke(CH.assetHas, assetIds(ids)),
  // Projektör ekranı (F8b2 T25b)
  displaysList: () => ipcRenderer.invoke(CH.displaysList),
  projectorDisplaySet: async (id) => ipcRenderer.invoke(CH.projectorDisplaySet, displayId(id)),
  // Lirik (ADR-0041): şarkı bilgisi ve söz yalnız veri; yol yok
  lyricsNowPlaying: () => ipcRenderer.invoke(CH.lyricsNowPlaying),
  lyricsGet: (track) => ipcRenderer.invoke(CH.lyricsGet, lyricsTrack(track)),
  lyricsCache: () => ipcRenderer.invoke(CH.lyricsCache),
  lyricsCacheClear: () => ipcRenderer.invoke(CH.lyricsCacheClear),
  onDisplaysChanged: (cb) => {
    if (typeof cb !== 'function') return () => {};
    displayListeners.add(cb);
    return () => displayListeners.delete(cb);
  },
  onCommand: (cb) => {
    commandHandler = typeof cb === 'function' ? cb : null;
  },
});
