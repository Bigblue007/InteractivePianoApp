import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type {
  DownloadPackRequest,
  DownloadProgressEvent,
  InstalledSamplePack,
} from '../services/sampleLibrary/schemas/samplePack.schema'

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
  samples: {
    listInstalled: (): Promise<InstalledSamplePack[]> =>
      ipcRenderer.invoke('samples:list-installed'),
    downloadPack: (request: DownloadPackRequest): Promise<InstalledSamplePack> =>
      ipcRenderer.invoke('samples:download-pack', request),
    cancelDownload: (packId: string): Promise<void> =>
      ipcRenderer.invoke('samples:cancel-download', packId),
    uninstallPack: (packId: string): Promise<void> =>
      ipcRenderer.invoke('samples:uninstall-pack', packId),
    importLocalSoundFont: (): Promise<InstalledSamplePack | null> =>
      ipcRenderer.invoke('samples:import-local'),
    onDownloadProgress: (listener: (event: DownloadProgressEvent) => void): (() => void) => {
      const handler = (_ipcEvent: IpcRendererEvent, event: DownloadProgressEvent): void => {
        listener(event)
      }
      ipcRenderer.on('samples:download-progress', handler)
      return () => {
        ipcRenderer.removeListener('samples:download-progress', handler)
      }
    },
  },
  platform: process.platform,
  isElectron: true,
})
