// frontend/electron/preload.cjs
// Exposes a tiny, safe bridge so the (branch) web app can bind the local Tally
// connector agent to the branch that just logged in. In a normal browser this
// bridge does not exist, so the web app's calls become harmless no-ops.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ffTallyAgent', {
  // payload: { branchId, branchName, serverUrl, connectorKey, tallyUrl? }
  bind: (payload) => ipcRenderer.invoke('tally-agent:bind', payload),
  unbind: () => ipcRenderer.invoke('tally-agent:unbind'),
  // Subscribe to agent lifecycle events (connecting / registered / errors / reads).
  onEvent: (cb) => ipcRenderer.on('tally-agent:event', (_e, data) => cb(data)),
  isElectron: true,
});
