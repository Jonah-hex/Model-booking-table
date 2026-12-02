const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  loadState: () => ipcRenderer.sendSync('state:load'),
  saveState: (json) => ipcRenderer.send('state:save', json),
  pickSave: (name, kind) => ipcRenderer.invoke('file:pickSave', { name, kind }),
  writeFile: (filePath, bytes) => ipcRenderer.invoke('file:write', { filePath, bytes }),
  openProject: () => ipcRenderer.invoke('file:openProject')
});
