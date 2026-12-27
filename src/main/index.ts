import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import { readFile, readdir, realpath } from 'node:fs/promises'
import {
  assertPathWithinRoots,
  isSafeExternalUrl,
  resolveSafeRelativePath,
} from './security/pathValidator'
import { SecretStore, assertSecretKey } from './security/secretStore'
import { SampleStorageService } from './samples/SampleStorageService'
import { SampleDownloadService } from './samples/SampleDownloadService'
import {
  DownloadPackRequestSchema,
  SamplePackIdSchema,
} from '../services/sampleLibrary/schemas/samplePack.schema'

// Must be called before app 'ready' to enforce sandbox across all renderers
app.enableSandbox()

function getResourceRoot(): string {
  return app.isPackaged ? process.resourcesPath : join(process.cwd(), 'public')
}

function getAllowedRoots(): string[] {
  return [app.getPath('userData'), getResourceRoot()]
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

function getSecretStore(): SecretStore {
  if (!secretStore) {
    secretStore = new SecretStore(join(app.getPath('userData'), 'secrets'), safeStorage)
  }
  return secretStore
}

function getSampleStorageService(): SampleStorageService {
  if (!sampleStorageService) {
    sampleStorageService = new SampleStorageService(app.getPath('userData'))
  }
  return sampleStorageService
}

function getSampleDownloadService(): SampleDownloadService {
  if (!sampleDownloadService) {
    sampleDownloadService = new SampleDownloadService(getSampleStorageService())
  }
  return sampleDownloadService
}

app.whenReady().then(() => {
  createWindow()

  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit()
})

// Secure IPC handlers for sample loading from disk (strict root & symlink validation)
ipcMain.handle('read-sample-file', async (_, filePath: string) => {
  const safePath = await assertRealPathWithinRoots(filePath, getAllowedRoots())
  const buffer = await readFile(safePath)
  return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength)
})

ipcMain.handle('list-sample-files', async (_, dirPath: string) => {
  const safeDir = await assertRealPathWithinRoots(dirPath, getAllowedRoots())
  return await readdir(safeDir, { recursive: true })
})

ipcMain.handle('get-app-data-path', () => {
  return app.getPath('userData')
})

ipcMain.handle('get-resources-path', () => {
  return process.resourcesPath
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
  const dialogOptions = {
    title: 'Importovat zvukový bank (SF3 / SF2 / SFOGG / DLS)',
    properties: ['openFile'] as ('openFile')[],
    filters: [
      {
        name: 'SoundFont / DLS',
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
