import type { SupportedLocale } from '../locales/localePack.schema'
import type {
  NativeAudioAvailability,
  NativeAudioConfig,
  NativeAudioDeviceInfo,
  NativeMidiDeviceInfo,
  NativeRealtimeCommand,
  NativeRealtimeEvent,
  NativeTelemetrySnapshot,
} from '../services/audio/schemas/nativeAudio.schema'
import type { SoundPreset } from '../services/audio/schemas/soundPreset.schema'
import type {
  DownloadPackRequest,
  DownloadProgressEvent,
  InstalledSamplePack,
} from '../services/sampleLibrary/schemas/samplePack.schema'

export type SecretKey = 'openrouter-api-key'

export interface AppAPI {
  setLocale: (locale: SupportedLocale) => Promise<void>
}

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

export interface NativeAudioAPI {
  isAvailable: () => Promise<NativeAudioAvailability>
  listOutputDevices: () => Promise<NativeAudioDeviceInfo[]>
  listMidiInputs: () => Promise<NativeMidiDeviceInfo[]>
  start: (config: NativeAudioConfig) => Promise<NativeTelemetrySnapshot>
  stop: () => Promise<void>
  loadPreset: (preset: SoundPreset) => Promise<void>
  prewarmSoundFont: (
    sourceRoot: 'resources' | 'userData',
    relativePath: string,
  ) => Promise<void>
  listCachedSoundFonts: () => Promise<string[]>
  evictCachedSoundFont: (
    sourceRoot: 'resources' | 'userData',
    relativePath: string,
  ) => Promise<void>
  playTestTone: () => Promise<void>
  getTelemetry: () => Promise<NativeTelemetrySnapshot>
  resetTelemetry: () => Promise<NativeTelemetrySnapshot>
  connectRealtimePort: () => Promise<void>
  sendRealtimeCommand: (command: NativeRealtimeCommand) => void
  onRealtimeEvent: (listener: (event: NativeRealtimeEvent) => void) => () => void
}

export interface ElectronAPI {
  readSampleFile: (path: string) => Promise<ArrayBuffer>
  getAppDataPath: () => Promise<string>
  resolveResourcePath: (relativePath: string) => Promise<string>
  app: AppAPI
  secrets: SecretsAPI
  samples: SamplesAPI
  audioNative: NativeAudioAPI
  platform: string
  isElectron: boolean
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI
  }
}
