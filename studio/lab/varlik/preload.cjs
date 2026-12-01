// lab/varlik/preload.cjs — spike preload: yalnız S6 IPC kanalları (sandbox: CommonJS).
const { contextBridge, ipcRenderer } = require('electron');
const allowed = new Set(['imp-begin', 'imp-chunk', 'imp-end', 'ping']);
contextBridge.exposeInMainWorld('spikeHost', {
  invoke: (ch, ...a) => (allowed.has(ch) ? ipcRenderer.invoke(ch, ...a) : Promise.reject(new Error(`kanal yok: ${ch}`))),
});
