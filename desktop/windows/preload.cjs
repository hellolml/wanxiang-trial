const { contextBridge, ipcRenderer } = require('electron');

if (process.isMainFrame && location.origin === 'http://127.0.0.1:19726') {
  contextBridge.exposeInMainWorld('WanxiangDesktop', Object.freeze({
    entry: 'lobby', version: '0.87.0', integration: 1, standalone: true, heroAdventure: false,
  }));
  contextBridge.exposeInMainWorld('WanxiangWindows', Object.freeze({
    postMessage(message) {
      if (!message || !['ready', 'return', 'route', 'enableLAN', 'heroAdventure'].includes(message.type)) return;
      ipcRenderer.send('wanxiang:desktop', { type: message.type, requestId: message.requestId, entry: message.entry });
    },
    onResult(callback) {
      if (typeof callback !== 'function') return;
      ipcRenderer.removeAllListeners('wanxiang:result');
      ipcRenderer.on('wanxiang:result', (_event, requestId, result) => callback(requestId, result));
    },
  }));
}
