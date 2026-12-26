import { contextBridge, ipcRenderer } from 'electron'

type SecretKey = 'openrouter-api-key'

contextBridge.exposeInMainWorld('electronAPI', {
  readSampleFile: (path: string): Promise<ArrayBuffer> =>
    ipcRenderer.invoke('read-sample-file', path),
  listSampleFiles: (dir: string): Promise<string[]> =>
    ipcRenderer.invoke('list-sample-files', dir),
  getAppDataPath: (): Promise<string> =>
    ipcRenderer.invoke('get-app-data-path'),
  getResourcesPath: (): Promise<string> =>
    ipcRenderer.invoke('get-resources-path'),
  resolveResourcePath: (relativePath: string): Promise<string> =>
    ipcRenderer.invoke('resolve-resource-path', relativePath),
  secrets: {
    isAvailable: (): Promise<boolean> =>
      ipcRenderer.invoke('secret:is-available'),
    has: (key: SecretKey): Promise<boolean> =>
      ipcRenderer.invoke('secret:has', key),
    set: (key: SecretKey, value: string): Promise<void> =>
      ipcRenderer.invoke('secret:set', key, value),
    delete: (key: SecretKey): Promise<void> =>
      ipcRenderer.invoke('secret:delete', key),
  },
  platform: process.platform,
  isElectron: true,
})
