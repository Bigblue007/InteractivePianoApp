export type SecretKey = 'openrouter-api-key'

export interface SecretsAPI {
  isAvailable: () => Promise<boolean>
  has: (key: SecretKey) => Promise<boolean>
  set: (key: SecretKey, value: string) => Promise<void>
  delete: (key: SecretKey) => Promise<void>
}

export interface ElectronAPI {
  readSampleFile: (path: string) => Promise<ArrayBuffer>
  listSampleFiles: (dir: string) => Promise<string[]>
  getAppDataPath: () => Promise<string>
  getResourcesPath: () => Promise<string>
  resolveResourcePath: (relativePath: string) => Promise<string>
  secrets: SecretsAPI
  platform: string
  isElectron: boolean
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}
