import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { readFile, realpath, stat } from 'node:fs/promises'
import {
  assertAllowedSoundFontExtension,
  assertPathWithinRoots,
  isAllowedNavigationUrl,
  isSafeExternalUrl,
  resolveSafeRelativePath,
} from './security/pathValidator'
import { SecretStore, assertSecretKey } from './security/secretStore'
import { SampleStorageService } from './samples/SampleStorageService'
import { SampleDownloadService } from './samples/SampleDownloadService'
import { NativeAudioService } from './audio/NativeAudioService'
import {
  SupportedLocaleSchema,
  type SupportedLocale,
} from '../locales/localePack.schema'
import { MAIN_STRINGS, resolveMainLocale } from './i18n/mainStrings'
import {
  DownloadPackRequestSchema,
  MAX_SAMPLE_PACK_BYTES,
  SamplePackIdSchema,
} from '../services/sampleLibrary/schemas/samplePack.schema'
import { z } from 'zod'
import { SoundFontRelativePathSchema } from '../services/audio/schemas/soundPreset.schema'

const SoundFontCacheTargetSchema = z.object({
  sourceRoot: z.enum(['resources', 'userData']),
  relativePath: SoundFontRelativePathSchema,
})

// Must be called before app 'ready' to enforce sandbox across all renderers
app.enableSandbox()

function getResourceRoot(): string {
  return app.isPackaged ? process.resourcesPath : join(process.cwd(), 'public')
}

function getAllowedSampleRoots(): string[] {
  return [
    join(app.getPath('userData'), 'soundfonts'),
    join(getResourceRoot(), 'soundfonts'),
  ]
}

async function assertRealPathWithinRoots(targetPath: string, allowedRoots: readonly string[]): Promise<string> {
  const checkedPath = assertPathWithinRoots(targetPath, allowedRoots)
  const resolvedRealTarget = await realpath(checkedPath)
  const resolvedRealRoots = await Promise.all(
    allowedRoots.map(async (root) => {
      try {
        return await realpath(root)
      } catch {
        return root
      }
    }),
  )
  return assertPathWithinRoots(resolvedRealTarget, resolvedRealRoots)
}

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: 'Harmonia Desktop',
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  // Open only safe external http/https links in default browser
  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (isSafeExternalUrl(details.url)) {
      shell.openExternal(details.url)
    }
    return { action: 'deny' }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

let secretStore: SecretStore | null = null
let sampleStorageService: SampleStorageService | null = null
let sampleDownloadService: SampleDownloadService | null = null
let nativeAudioService: NativeAudioService | null = null
let activeLocale: SupportedLocale | null = null

function getActiveLocale(): SupportedLocale {
  return activeLocale ?? resolveMainLocale(app.getLocale())
}

function getSecretStore(): SecretStore {
  if (!secretStore) {
    secretStore = new SecretStore(join(app.getPath('userData'), 'secrets'), safeStorage)
  }
  return secretStore
}

function getSampleStorageService(): SampleStorageService {
  if (!sampleStorageService) {
    sampleStorageService = new SampleStorageService(
      app.getPath('userData'),
      join(getResourceRoot(), 'soundfonts'),
    )
  }
  return sampleStorageService
}

function getSampleDownloadService(): SampleDownloadService {
  if (!sampleDownloadService) {
    sampleDownloadService = new SampleDownloadService(getSampleStorageService())
  }
  return sampleDownloadService
}

function getNativeAudioService(): NativeAudioService {
  if (!nativeAudioService) {
    nativeAudioService = new NativeAudioService({
      isPackaged: app.isPackaged,
      resourcesPath: process.resourcesPath,
      workerScriptPath: join(__dirname, 'nativeAudioWorker.js'),
      resolveVerifiedSoundFontPath: async (sourceRoot, relativePath) => {
        const baseRoot =
          sourceRoot === 'userData' ? app.getPath('userData') : getResourceRoot()
        const resolvedCandidate = resolveSafeRelativePath(baseRoot, relativePath)
        const safePath = await assertRealPathWithinRoots(
          resolvedCandidate,
          getAllowedSampleRoots(),
        )
        assertAllowedSoundFontExtension(safePath)
        return safePath
      },
    })
  }
  return nativeAudioService
}

// Lock down navigation and block webviews across all WebContents instances
app.on('web-contents-created', (_event, contents) => {
  contents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })

  contents.on('will-navigate', (event, navigationUrl) => {
    const rendererHtmlPath = join(__dirname, '../renderer/index.html')
    if (
      !isAllowedNavigationUrl(
        navigationUrl,
        process.env['ELECTRON_RENDERER_URL'],
        rendererHtmlPath,
      )
    ) {
      event.preventDefault()
    }
  })
})

app.whenReady().then(() => {
  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  nativeAudioService?.dispose()
  nativeAudioService = null
})

// Secure IPC handlers for sample loading from disk (strict soundfonts root, symlink, extension & size validation)
ipcMain.handle('read-sample-file', async (_, filePath: string) => {
  const safePath = await assertRealPathWithinRoots(filePath, getAllowedSampleRoots())
  assertAllowedSoundFontExtension(safePath)
  const fileStat = await stat(safePath)
  if (!fileStat.isFile()) {
    throw new Error('Access denied: target path is not a regular file')
  }
  if (fileStat.size <= 0 || fileStat.size > MAX_SAMPLE_PACK_BYTES) {
    throw new Error(
      `Access denied: sample file size (${String(fileStat.size)} B) is outside allowed limit (max ${String(MAX_SAMPLE_PACK_BYTES)} B)`,
    )
  }
  const buffer = await readFile(safePath)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
})

ipcMain.handle('get-app-data-path', () => {
  return app.getPath('userData')
})

ipcMain.handle('app:set-locale', (_, rawLocale: unknown) => {
  activeLocale = SupportedLocaleSchema.parse(rawLocale)
})

ipcMain.handle('resolve-resource-path', (_, relativePath: string) => {
  return resolveSafeRelativePath(getResourceRoot(), relativePath)
})

// Secure OS keychain IPC handlers (never exposes plaintext secret getter to renderer)
ipcMain.handle('secret:is-available', async () => {
  return await getSecretStore().isAvailable()
})

ipcMain.handle('secret:has', async (_, key: unknown) => {
  const validKey = assertSecretKey(key)
  return await getSecretStore().hasSecret(validKey)
})

ipcMain.handle('secret:set', async (_, key: unknown, value: unknown) => {
  const validKey = assertSecretKey(key)
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('Secret value must be a non-empty string')
  }
  await getSecretStore().setSecret(validKey, value)
})

ipcMain.handle('secret:delete', async (_, key: unknown) => {
  const validKey = assertSecretKey(key)
  await getSecretStore().deleteSecret(validKey)
})

// Secure SF3/SF2 sample library IPC handlers (strict HTTPS whitelist, SHA-256 & userData root)
ipcMain.handle('samples:list-installed', async () => {
  return await getSampleStorageService().listInstalled()
})

ipcMain.handle('samples:download-pack', async (event, rawRequest: unknown) => {
  const validatedRequest = DownloadPackRequestSchema.parse(rawRequest)
  return await getSampleDownloadService().downloadPack(validatedRequest, (progress) => {
    if (!event.sender.isDestroyed()) {
      event.sender.send('samples:download-progress', progress)
    }
  })
})

ipcMain.handle('samples:cancel-download', (_, rawPackId: unknown) => {
  const validPackId = SamplePackIdSchema.parse(rawPackId)
  getSampleDownloadService().cancelDownload(validPackId)
})

ipcMain.handle('samples:uninstall-pack', async (_, rawPackId: unknown) => {
  const validPackId = SamplePackIdSchema.parse(rawPackId)
  await getSampleStorageService().uninstallPack(validPackId)
})

ipcMain.handle('samples:import-local', async (event) => {
  const ownerWindow = BrowserWindow.fromWebContents(event.sender) ?? undefined
  const strings = MAIN_STRINGS[getActiveLocale()]
  const dialogOptions = {
    title: strings.importSoundFontTitle,
    properties: ['openFile'] as ('openFile')[],
    filters: [
      {
        name: strings.soundFontFilterName,
        extensions: ['sf3', 'sf2', 'sfogg', 'dls'],
      },
    ],
  }
  const result = ownerWindow
    ? await dialog.showOpenDialog(ownerWindow, dialogOptions)
    : await dialog.showOpenDialog(dialogOptions)

  if (result.canceled || result.filePaths.length === 0) {
    return null
  }
  return await getSampleStorageService().importLocalSoundFont(result.filePaths[0])
})

// Native low-latency audio/MIDI IPC handlers (isolated UtilityProcess + strict soundfont root validation)
ipcMain.handle('audio-native:is-available', () => {
  return getNativeAudioService().getAvailability()
})

ipcMain.handle('audio-native:list-output-devices', async () => {
  return await getNativeAudioService().listOutputDevices()
})

ipcMain.handle('audio-native:list-midi-inputs', async () => {
  return await getNativeAudioService().listMidiInputs()
})

ipcMain.handle('audio-native:start', async (_, rawConfig: unknown) => {
  return await getNativeAudioService().start(rawConfig)
})

ipcMain.handle('audio-native:stop', async () => {
  await getNativeAudioService().stop()
})

ipcMain.handle('audio-native:load-preset', async (_, rawPreset: unknown) => {
  await getNativeAudioService().loadPreset(rawPreset)
})

ipcMain.handle('audio-native:prewarm-soundfont', async (_, rawTarget: unknown) => {
  const { sourceRoot, relativePath } = SoundFontCacheTargetSchema.parse(rawTarget)
  await getNativeAudioService().prewarmSoundFont(sourceRoot, relativePath)
})

ipcMain.handle('audio-native:list-cached-soundfonts', async () => {
  return await getNativeAudioService().listCachedSoundFonts()
})

ipcMain.handle('audio-native:evict-cached-soundfont', async (_, rawTarget: unknown) => {
  const { sourceRoot, relativePath } = SoundFontCacheTargetSchema.parse(rawTarget)
  await getNativeAudioService().evictCachedSoundFont(sourceRoot, relativePath)
})

ipcMain.handle('audio-native:play-test-tone', async () => {
  await getNativeAudioService().playTestTone()
})

ipcMain.handle('audio-native:get-telemetry', async () => {
  return await getNativeAudioService().getTelemetry()
})

ipcMain.handle('audio-native:reset-telemetry', async () => {
  return await getNativeAudioService().resetTelemetry()
})

ipcMain.handle('audio-native:connect-port', async (event) => {
  await getNativeAudioService().connectRealtimePort(event.sender)
})
