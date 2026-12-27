import type {
  DownloadPackRequest,
  DownloadProgressEvent,
  InstalledSamplePack,
} from '../services/sampleLibrary/schemas/samplePack.schema'

export type SecretKey = 'openrouter-api-key'

export interface SecretsAPI {
  isAvailable: () => Promise<boolean>
  has: (key: SecretKey) => Promise<boolean>
  set: (key: SecretKey, value: string) => Promise<void>
  delete: (key: SecretKey) => Promise<void>
}

export interface SamplesAPI {
  listInstalled: () => Promise<InstalledSamplePack[]>
  downloadPack: (request: DownloadPackRequest) => Promise<InstalledSamplePack>
  cancelDownload: (packId: string) => Promise<void>
  uninstallPack: (packId: string) => Promise<void>
  importLocalSoundFont: () => Promise<InstalledSamplePack | null>
  onDownloadProgress: (listener: (event: DownloadProgressEvent) => void) => () => void
}

export interface ElectronAPI {
  readSampleFile: (path: string) => Promise<ArrayBuffer>
  listSampleFiles: (dir: string) => Promise<string[]>
  getAppDataPath: () => Promise<string>
  getResourcesPath: () => Promise<string>
  resolveResourcePath: (relativePath: string) => Promise<string>
  secrets: SecretsAPI
  samples: SamplesAPI
  platform: string
  isElectron: boolean
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}
