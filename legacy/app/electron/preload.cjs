// preload.cjs — yalnız kabuk sayfaları (QR penceresi). Yalnız contextBridge + ipcRenderer (Electron 45 sandbox'lı
// preload'da Node shim'leri yok). Uygulama (kontrol) penceresine preload verilmez.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('remote', {
  getState: () => ipcRenderer.invoke('remote:get-state'),
  onState: (cb) => {
    ipcRenderer.on('remote:state', (_e, state) => cb(state));
  },
});
