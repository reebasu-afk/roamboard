const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = (name) => (...args) => ipcRenderer.invoke('api', name, args);
const api = {};
for (const n of ['index', 'loadBoard', 'saveBoard', 'saveText', 'patchBoard', 'patchFolder', 'purgeBoard', 'settings', 'checked', 'addAsset', 'readAsset',
  'openAsset', 'saveAssetAs', 'openUrl', 'linkPreview', 'pickFiles', 'savePDF', 'pagePDF', 'saveBytes', 'printPage', 'exportBoard', 'importBoard',
  'fullscreen', 'setTheme', 'win', 'hasSmall', 'saveSmall', 'fetchImage', 'clipGif', 'launchFile', 'update']) api[n] = call(n);
api.on = (channel, fn) => {
  if (!['flush', 'open-file', 'win', 'update'].includes(channel)) return;
  ipcRenderer.on(channel, (_e, data) => fn(data));
};
api.flushed = () => ipcRenderer.send('flushed');
api.pathForFile = (f) => webUtils.getPathForFile(f);
api.platform = process.platform;
contextBridge.exposeInMainWorld('roam', api);
