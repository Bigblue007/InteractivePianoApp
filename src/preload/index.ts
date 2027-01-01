import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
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

type SecretKey = 'openrouter-api-key'

let nativeAudioPort: MessagePort | null = null
const realtimeEventListeners = new Set<(event: NativeRealtimeEvent) => void>()
const pendingPortResolvers: Array<() => void> = []

ipcRenderer.on('audio-native:port', (ipcEvent: IpcRendererEvent) => {
  const port = ipcEvent.ports[0]
  if (!port) {
    return
  }
  if (nativeAudioPort) {
    try {
      nativeAudioPort.close()
    } catch {
      // Ignore error closing previous port
    }
  }
  nativeAudioPort = port
  port.onmessage = (messageEvent: MessageEvent) => {
    const data = messageEvent.data as NativeRealtimeEvent
    for (const listener of realtimeEventListeners) {
      listener(data)
    }
  }
  port.start()
  while (pendingPortResolvers.length > 0) {
    const resolve = pendingPortResolvers.shift()
    resolve?.()
  }
})

contextBridge.exposeInMainWorld('electronAPI', {
  readSampleFile: (path: string): Promise<ArrayBuffer> =>
    ipcRenderer.invoke('read-sample-file', path),
  getAppDataPath: (): Promise<string> =>
    ipcRenderer.invoke('get-app-data-path'),
  resolveResourcePath: (relativePath: string): Promise<string> =>
    ipcRenderer.invoke('resolve-resource-path', relativePath),
  app: {
    setLocale: (locale: SupportedLocale): Promise<void> =>
      ipcRenderer.invoke('app:set-locale', locale),
  },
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
  audioNative: {
    isAvailable: (): Promise<NativeAudioAvailability> =>
      ipcRenderer.invoke('audio-native:is-available'),
    listOutputDevices: (): Promise<NativeAudioDeviceInfo[]> =>
      ipcRenderer.invoke('audio-native:list-output-devices'),
    listMidiInputs: (): Promise<NativeMidiDeviceInfo[]> =>
      ipcRenderer.invoke('audio-native:list-midi-inputs'),
    start: (config: NativeAudioConfig): Promise<NativeTelemetrySnapshot> =>
      ipcRenderer.invoke('audio-native:start', config),
    stop: (): Promise<void> =>
      ipcRenderer.invoke('audio-native:stop'),
    loadPreset: (preset: SoundPreset): Promise<void> =>
      ipcRenderer.invoke('audio-native:load-preset', preset),
    prewarmSoundFont: (
      sourceRoot: 'resources' | 'userData',
      relativePath: string,
    ): Promise<void> =>
      ipcRenderer.invoke('audio-native:prewarm-soundfont', { sourceRoot, relativePath }),
    listCachedSoundFonts: (): Promise<string[]> =>
      ipcRenderer.invoke('audio-native:list-cached-soundfonts'),
    evictCachedSoundFont: (
      sourceRoot: 'resources' | 'userData',
      relativePath: string,
    ): Promise<void> =>
      ipcRenderer.invoke('audio-native:evict-cached-soundfont', {
        sourceRoot,
        relativePath,
      }),
    playTestTone: (): Promise<void> =>
      ipcRenderer.invoke('audio-native:play-test-tone'),
    getTelemetry: (): Promise<NativeTelemetrySnapshot> =>
      ipcRenderer.invoke('audio-native:get-telemetry'),
    resetTelemetry: (): Promise<NativeTelemetrySnapshot> =>
      ipcRenderer.invoke('audio-native:reset-telemetry'),
    connectRealtimePort: async (): Promise<void> => {
      if (nativeAudioPort) {
        return
      }
      const waitForPort = new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error('Timed out waiting for native audio MessagePort'))
        }, 5000)
        pendingPortResolvers.push(() => {
          clearTimeout(timer)
          resolve()
        })
      })
      await ipcRenderer.invoke('audio-native:connect-port')
      await waitForPort
    },
    sendRealtimeCommand: (command: NativeRealtimeCommand): void => {
      nativeAudioPort?.postMessage(command)
    },
    onRealtimeEvent: (listener: (event: NativeRealtimeEvent) => void): (() => void) => {
      realtimeEventListeners.add(listener)
      return () => {
        realtimeEventListeners.delete(listener)
      }
    },
  },
  platform: process.platform,
  isElectron: true,
})
