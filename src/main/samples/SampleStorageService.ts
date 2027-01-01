import { createHash, randomUUID } from 'node:crypto'
import { createReadStream } from 'node:fs'
import {
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import {
  buildPresetTemplatesFromParsed,
  MUSESCORE_GENERAL_PACK_ID,
} from '../../services/sampleLibrary/gmPresetClassifier'
import { getOfficialSamplePack } from '../../services/sampleLibrary/officialSampleCatalog'
import {
  CURRENT_PRESET_DISCOVERY_VERSION,
  InstalledSamplePackSchema,
  MAX_SAMPLE_PACK_BYTES,
  SampleManifestSchema,
  SamplePackIdSchema,
  type InstalledSamplePack,
  type SampleFormat,
  type SampleManifest,
  type SamplePackCatalogEntry,
  type SamplePresetTemplate,
} from '../../services/sampleLibrary/schemas/samplePack.schema'
import {
  SOUND_FONT_HEADER_BYTES,
  validateSoundFontHeader,
} from '../../services/sampleLibrary/soundFontHeaderValidator'
import { assertPathWithinRoots, resolveSafeRelativePath } from '../security/pathValidator'
import { parseSoundFontPresetsFromFile } from './soundFontPresetParser'

const SOUNDFONTS_DIR_NAME = 'soundfonts'
const MANIFEST_FILE_NAME = 'manifest.json'
const PACKS_SUBDIR = 'packs'
const USER_SUBDIR = 'user'
const SAFE_FILENAME_REGEX = /^[a-zA-Z0-9._\- ]+\.(sf2|SF2|sf3|SF3|sfogg|dls|DLS)$/

export interface CatalogPackPaths {
  packDir: string
  targetPath: string
  partPath: string
  relativePath: string
}

function isEnoentError(error: unknown): boolean {
  return (
    error instanceof Error &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === 'ENOENT'
  )
}

function assertSafeFileName(fileName: string): string {
  if (
    typeof fileName !== 'string' ||
    fileName.trim() === '' ||
    fileName.includes('/') ||
    fileName.includes('\\') ||
    fileName.includes('..') ||
    !SAFE_FILENAME_REGEX.test(fileName)
  ) {
    throw new Error(`Neplatný název souboru soundbanku: "${String(fileName)}"`)
  }
  return fileName
}

function detectFormatFromFileName(fileName: string): SampleFormat {
  const ext = extname(fileName).toLowerCase()
  switch (ext) {
    case '.sf3':
      return 'sf3'
    case '.sf2':
      return 'sf2'
    case '.sfogg':
      return 'sfogg'
    case '.dls':
      return 'dls'
    default:
      throw new Error(`Nepodporovaný formát soundbanku: "${ext}"`)
  }
}

function sanitizeImportedFileName(rawBaseName: string, format: SampleFormat): string {
  const rawStem = rawBaseName.slice(0, rawBaseName.length - extname(rawBaseName).length)
  const safeStem =
    rawStem
      .replace(/[^a-zA-Z0-9._\- ]+/g, '-')
      .replace(/\.{2,}/g, '.')
      .replace(/^[\s.-]+|[\s.-]+$/g, '')
      .slice(0, 64) || 'soundbank'
  return `${safeStem}.${format}`
}

function buildLocalPackId(rawBaseName: string, sha256: string): string {
  const rawStem = rawBaseName.slice(0, rawBaseName.length - extname(rawBaseName).length)
  const slug =
    rawStem
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'import'
  const candidate = `local-${slug}-${sha256.slice(0, 8).toLowerCase()}`
  return SamplePackIdSchema.parse(candidate)
}

function formatDisplayName(rawBaseName: string): string {
  const rawStem = rawBaseName.slice(0, rawBaseName.length - extname(rawBaseName).length)
  const cleaned = rawStem.replace(/[_-]+/g, ' ').trim()
  return (cleaned || 'Lokální SoundFont').slice(0, 100)
}

function supportsRiffPhdrDiscovery(format: SampleFormat): boolean {
  return format === 'sf2' || format === 'sf3' || format === 'sfogg'
}

export class SampleStorageService {
  private readonly soundfontsRoot: string
  private readonly manifestPath: string
  private bundledPackCache: {
    readonly cacheKey: string
    readonly pack: InstalledSamplePack
  } | null = null

  constructor(
    private readonly userDataPath: string,
    private readonly bundledSoundfontsRoot?: string,
  ) {
    this.soundfontsRoot = join(userDataPath, SOUNDFONTS_DIR_NAME)
    this.manifestPath = join(this.soundfontsRoot, MANIFEST_FILE_NAME)
  }

  getSoundfontsRoot(): string {
    return this.soundfontsRoot
  }

  getCatalogPackPaths(rawPackId: string, rawFileName: string): CatalogPackPaths {
    const packId = SamplePackIdSchema.parse(rawPackId)
    const fileName = assertSafeFileName(rawFileName)
    const relativePath = `${SOUNDFONTS_DIR_NAME}/${PACKS_SUBDIR}/${packId}/${fileName}`
    const packDir = resolveSafeRelativePath(
      this.soundfontsRoot,
      `${PACKS_SUBDIR}/${packId}`,
    )
    const targetPath = resolveSafeRelativePath(
      this.soundfontsRoot,
      `${PACKS_SUBDIR}/${packId}/${fileName}`,
    )
    const partPath = resolveSafeRelativePath(
      this.soundfontsRoot,
      `${PACKS_SUBDIR}/${packId}/${fileName}.part`,
    )
    return { packDir, targetPath, partPath, relativePath }
  }

  async ensureRootDir(): Promise<void> {
    await mkdir(this.soundfontsRoot, { recursive: true })
  }

  private async discoverPresetsForFile(
    filePath: string,
    packId: string,
    format: SampleFormat,
    fallbackPresets: readonly SamplePresetTemplate[],
  ): Promise<SamplePresetTemplate[]> {
    if (!supportsRiffPhdrDiscovery(format)) {
      return [...fallbackPresets]
    }
    try {
      const parsed = await parseSoundFontPresetsFromFile(filePath)
      if (parsed.length === 0) {
        return [...fallbackPresets]
      }
      return buildPresetTemplatesFromParsed(packId, parsed)
    } catch {
      return [...fallbackPresets]
    }
  }

  private async discoverBundledDefaultPack(): Promise<InstalledSamplePack | null> {
    if (!this.bundledSoundfontsRoot) {
      return null
    }
    const entry = getOfficialSamplePack(MUSESCORE_GENERAL_PACK_ID)
    if (!entry) {
      return null
    }

    try {
      const safeBundledPath = resolveSafeRelativePath(
        this.bundledSoundfontsRoot,
        entry.fileName,
      )
      const fileStat = await stat(safeBundledPath)
      if (!fileStat.isFile() || fileStat.size <= 0 || fileStat.size > MAX_SAMPLE_PACK_BYTES) {
        return null
      }

      const cacheKey = `${String(fileStat.size)}:${String(Math.trunc(fileStat.mtimeMs))}`
      if (this.bundledPackCache?.cacheKey === cacheKey) {
        return this.bundledPackCache.pack
      }

      const presets = await this.discoverPresetsForFile(
        safeBundledPath,
        entry.id,
        entry.format,
        entry.presets,
      )

      const pack = InstalledSamplePackSchema.parse({
        packId: entry.id,
        source: 'bundled',
        sourceRoot: 'resources',
        name: entry.name,
        version: entry.version,
        format: entry.format,
        relativePath: `${SOUNDFONTS_DIR_NAME}/${entry.fileName}`,
        sizeBytes: fileStat.size,
        sha256: entry.sha256.toLowerCase(),
        licenseId: entry.licenseId,
        attribution: entry.attribution,
        installedAtIso: fileStat.mtime.toISOString(),
        presetDiscoveryVersion: CURRENT_PRESET_DISCOVERY_VERSION,
        presets,
      })

      this.bundledPackCache = { cacheKey, pack }
      return pack
    } catch {
      return null
    }
  }

  async listInstalled(): Promise<InstalledSamplePack[]> {
    const bundledPack = await this.discoverBundledDefaultPack()
    const manifest = await this.readManifest()
    const existingPacks: InstalledSamplePack[] = []
    const upgradedManifestPacks: InstalledSamplePack[] = []
    let manifestUpgraded = false

    for (const pack of manifest.packs) {
      try {
        const safePath = assertPathWithinRoots(
          resolveSafeRelativePath(this.userDataPath, pack.relativePath),
          [this.soundfontsRoot],
        )
        const fileStat = await stat(safePath)
        if (!fileStat.isFile()) {
          continue
        }

        let resolvedPack: InstalledSamplePack = pack
        if (
          pack.presetDiscoveryVersion !== CURRENT_PRESET_DISCOVERY_VERSION &&
          supportsRiffPhdrDiscovery(pack.format)
        ) {
          const discoveredPresets = await this.discoverPresetsForFile(
            safePath,
            pack.packId,
            pack.format,
            pack.presets,
          )
          resolvedPack = InstalledSamplePackSchema.parse({
            ...pack,
            sourceRoot: 'userData',
            presetDiscoveryVersion: CURRENT_PRESET_DISCOVERY_VERSION,
            presets: discoveredPresets,
          })
          manifestUpgraded = true
        }

        upgradedManifestPacks.push(resolvedPack)
        if (!bundledPack || resolvedPack.packId !== bundledPack.packId) {
          existingPacks.push(resolvedPack)
        }
      } catch {
        // Chybějící nebo neplatný soubor na disku přeskočíme
      }
    }

    if (manifestUpgraded) {
      try {
        await this.writeManifest({ schemaVersion: 1, packs: upgradedManifestPacks })
      } catch {
        // Selhání zápisu migrace neblokuje vrácení načtených bank
      }
    }

    return bundledPack ? [bundledPack, ...existingPacks] : existingPacks
  }

  async commitDownloadedPack(
    entry: SamplePackCatalogEntry,
    partPath: string,
    sizeBytes: number,
    sha256: string,
  ): Promise<InstalledSamplePack> {
    const paths = this.getCatalogPackPaths(entry.id, entry.fileName)
    assertPathWithinRoots(partPath, [paths.packDir])

    await mkdir(paths.packDir, { recursive: true })
    await rename(partPath, paths.targetPath)

    const discoveredPresets = await this.discoverPresetsForFile(
      paths.targetPath,
      entry.id,
      entry.format,
      entry.presets,
    )

    const installed = InstalledSamplePackSchema.parse({
      packId: entry.id,
      source: 'catalog',
      sourceRoot: 'userData',
      name: entry.name,
      version: entry.version,
      format: entry.format,
      relativePath: paths.relativePath,
      sizeBytes,
      sha256: sha256.toLowerCase(),
      licenseId: entry.licenseId,
      attribution: entry.attribution,
      installedAtIso: new Date().toISOString(),
      presetDiscoveryVersion: CURRENT_PRESET_DISCOVERY_VERSION,
      presets: discoveredPresets,
    })

    await this.upsertManifestPack(installed)
    return installed
  }

  async uninstallPack(rawPackId: string): Promise<void> {
    const packId = SamplePackIdSchema.parse(rawPackId)
    const manifest = await this.readManifest()
    const targetPack = manifest.packs.find((pack) => pack.packId === packId)

    if (!targetPack) {
      const bundledPack = await this.discoverBundledDefaultPack()
      if (bundledPack && bundledPack.packId === packId) {
        throw new Error('Výchozí přibalenou zvukovou banku nelze odinstalovat')
      }
      return
    }

    const absFilePath = assertPathWithinRoots(
      resolveSafeRelativePath(this.userDataPath, targetPack.relativePath),
      [this.soundfontsRoot],
    )
    const packDir = assertPathWithinRoots(dirname(absFilePath), [this.soundfontsRoot])

    try {
      const realRoot = await realpath(this.soundfontsRoot)
      const realPackDir = await realpath(packDir)
      assertPathWithinRoots(realPackDir, [realRoot])
      if (realPackDir !== realRoot) {
        await rm(realPackDir, { recursive: true, force: false })
      }
    } catch (error) {
      if (!isEnoentError(error)) {
        throw error
      }
    }

    const nextManifest: SampleManifest = SampleManifestSchema.parse({
      schemaVersion: 1,
      packs: manifest.packs.filter((pack) => pack.packId !== packId),
    })
    await this.writeManifest(nextManifest)
  }

  async importLocalSoundFont(sourceFilePath: string): Promise<InstalledSamplePack> {
    if (typeof sourceFilePath !== 'string' || sourceFilePath.trim() === '') {
      throw new Error('Cesta ke zvolenému soundbanku nesmí být prázdná')
    }

    const rawBaseName = basename(sourceFilePath)
    const format = detectFormatFromFileName(rawBaseName)
    const sourceStat = await stat(sourceFilePath)
    if (!sourceStat.isFile()) {
      throw new Error('Zvolená cesta není platný soubor')
    }
    if (sourceStat.size <= 0 || sourceStat.size > MAX_SAMPLE_PACK_BYTES) {
      throw new Error(
        `Velikost souboru (${String(sourceStat.size)} B) je mimo povolený limit (max ${String(MAX_SAMPLE_PACK_BYTES)} B)`,
      )
    }

    const safeFileName = sanitizeImportedFileName(rawBaseName, format)
    const tempDir = resolveSafeRelativePath(
      this.soundfontsRoot,
      `${USER_SUBDIR}/.import-${randomUUID()}`,
    )
    const partPath = join(tempDir, `${safeFileName}.part`)

    await mkdir(tempDir, { recursive: true })

    try {
      const { sha256, bytesWritten } = await this.copyAndVerifyStream(
        sourceFilePath,
        partPath,
        format,
      )

      const packId = buildLocalPackId(rawBaseName, sha256)
      const relativePath = `${SOUNDFONTS_DIR_NAME}/${USER_SUBDIR}/${packId}/${safeFileName}`
      const finalDir = resolveSafeRelativePath(
        this.soundfontsRoot,
        `${USER_SUBDIR}/${packId}`,
      )
      const finalPath = resolveSafeRelativePath(
        this.soundfontsRoot,
        `${USER_SUBDIR}/${packId}/${safeFileName}`,
      )

      await mkdir(finalDir, { recursive: true })
      await rename(partPath, finalPath)
      await rm(tempDir, { recursive: true, force: true })

      const displayName = formatDisplayName(rawBaseName)
      const fallbackPresets: SamplePresetTemplate[] = [
        {
          id: `${packId}-default`.slice(0, 64),
          name: displayName.slice(0, 80),
          category: 'piano',
          description: `Lokálně importovaný ${format.toUpperCase()} soundbank.`,
          bank: 0,
          program: 0,
          velocityCurve: { kind: 'soft' },
          fxProfile: 'concert-hall',
        },
      ]

      const discoveredPresets = await this.discoverPresetsForFile(
        finalPath,
        packId,
        format,
        fallbackPresets,
      )

      const installed = InstalledSamplePackSchema.parse({
        packId,
        source: 'local-import',
        sourceRoot: 'userData',
        name: displayName,
        version: 'local',
        format,
        relativePath,
        sizeBytes: bytesWritten,
        sha256: sha256.toLowerCase(),
        licenseId: 'Local-User',
        attribution: 'Lokálně importovaný soubor uživatele.',
        installedAtIso: new Date().toISOString(),
        presetDiscoveryVersion: CURRENT_PRESET_DISCOVERY_VERSION,
        presets: discoveredPresets,
      })

      await this.upsertManifestPack(installed)
      return installed
    } catch (error) {
      await rm(tempDir, { recursive: true, force: true })
      throw error
    }
  }

  private async copyAndVerifyStream(
    sourceFilePath: string,
    partPath: string,
    format: SampleFormat,
  ): Promise<{ sha256: string; bytesWritten: number }> {
    const hash = createHash('sha256')
    const headerBuffer = Buffer.alloc(SOUND_FONT_HEADER_BYTES)
    let headerBytesRead = 0
    let headerVerified = false
    let bytesWritten = 0

    const fileHandle = await open(partPath, 'w')
    try {
      const stream = createReadStream(sourceFilePath)
      for await (const rawChunk of stream) {
        const chunk = Buffer.isBuffer(rawChunk) ? rawChunk : Buffer.from(rawChunk)
        bytesWritten += chunk.byteLength
        if (bytesWritten > MAX_SAMPLE_PACK_BYTES) {
          throw new Error('Soubor překračuje maximální povolenou velikost 512 MB')
        }

        if (!headerVerified) {
          const needed = SOUND_FONT_HEADER_BYTES - headerBytesRead
          const toCopy = Math.min(needed, chunk.byteLength)
          chunk.copy(headerBuffer, headerBytesRead, 0, toCopy)
          headerBytesRead += toCopy
          if (headerBytesRead === SOUND_FONT_HEADER_BYTES) {
            validateSoundFontHeader(headerBuffer, format)
            headerVerified = true
          }
        }

        hash.update(chunk)
        await fileHandle.write(chunk)
      }

      if (!headerVerified) {
        validateSoundFontHeader(headerBuffer.subarray(0, headerBytesRead), format)
      }
      if (bytesWritten <= 0) {
        throw new Error('Soubor je prázdný')
      }
    } finally {
      await fileHandle.close()
    }

    return { sha256: hash.digest('hex'), bytesWritten }
  }

  private async readManifest(): Promise<SampleManifest> {
    try {
      const raw = await readFile(this.manifestPath, 'utf-8')
      const parsed: unknown = JSON.parse(raw)
      return SampleManifestSchema.parse(parsed)
    } catch (error) {
      if (isEnoentError(error)) {
        return { schemaVersion: 1, packs: [] }
      }
      throw error
    }
  }

  private async writeManifest(manifest: SampleManifest): Promise<void> {
    const validated = SampleManifestSchema.parse(manifest)
    await this.ensureRootDir()
    const tempPath = join(this.soundfontsRoot, `${MANIFEST_FILE_NAME}.tmp`)
    await writeFile(tempPath, JSON.stringify(validated, null, 2), 'utf-8')
    await rename(tempPath, this.manifestPath)
  }

  private async upsertManifestPack(installed: InstalledSamplePack): Promise<void> {
    const current = await this.readManifest()
    const nextPacks = [
      ...current.packs.filter((pack) => pack.packId !== installed.packId),
      installed,
    ]
    await this.writeManifest({ schemaVersion: 1, packs: nextPacks })
  }
}
