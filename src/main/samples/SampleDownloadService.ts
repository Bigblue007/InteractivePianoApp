import { createHash } from 'node:crypto'
import { mkdir, open, rm } from 'node:fs/promises'
import {
  AllowedHttpsDownloadUrlSchema,
  DownloadPackRequestSchema,
  DownloadProgressEventSchema,
  MAX_SAMPLE_PACK_BYTES,
  SamplePackCatalogEntrySchema,
  SamplePackIdSchema,
  type DownloadProgressEvent,
  type InstalledSamplePack,
  type SamplePackCatalogEntry,
} from '../../services/sampleLibrary/schemas/samplePack.schema'
import { getOfficialSamplePack } from '../../services/sampleLibrary/officialSampleCatalog'
import {
  SOUND_FONT_HEADER_BYTES,
  validateSoundFontHeader,
} from '../../services/sampleLibrary/soundFontHeaderValidator'
import type { SampleStorageService } from './SampleStorageService'

const REDIRECT_STATUS_CODES = new Set([301, 302, 303, 307, 308])
const DEFAULT_MAX_REDIRECTS = 5

export interface SampleDownloadServiceOptions {
  fetchImpl?: typeof fetch
  maxRedirects?: number
  resolveCatalogPack?: (packId: string) => SamplePackCatalogEntry | undefined
}

function isAbortError(error: unknown, signal: AbortSignal): boolean {
  if (signal.aborted) {
    return true
  }
  return error instanceof Error && error.name === 'AbortError'
}

export class SampleDownloadService {
  private readonly fetchImpl: typeof fetch
  private readonly maxRedirects: number
  private readonly resolveCatalogPack: (packId: string) => SamplePackCatalogEntry | undefined
  private readonly activeDownloads = new Map<string, AbortController>()

  constructor(
    private readonly storage: SampleStorageService,
    options?: SampleDownloadServiceOptions,
  ) {
    this.fetchImpl = options?.fetchImpl ?? globalThis.fetch
    this.maxRedirects = options?.maxRedirects ?? DEFAULT_MAX_REDIRECTS
    this.resolveCatalogPack = options?.resolveCatalogPack ?? getOfficialSamplePack
  }

  cancelDownload(rawPackId: string): void {
    const packId = SamplePackIdSchema.parse(rawPackId)
    const controller = this.activeDownloads.get(packId)
    if (controller) {
      controller.abort()
    }
  }

  async downloadPack(
    rawRequest: unknown,
    onProgress?: (event: DownloadProgressEvent) => void,
  ): Promise<InstalledSamplePack> {
    const { packId } = DownloadPackRequestSchema.parse(rawRequest)
    const rawEntry = this.resolveCatalogPack(packId)
    if (!rawEntry) {
      throw new Error(`Neznámý zvukový bank v oficiálním katalogu: "${packId}"`)
    }
    const entry = SamplePackCatalogEntrySchema.parse(rawEntry)

    if (this.activeDownloads.has(entry.id)) {
      throw new Error(`Balíček "${entry.id}" se již stahuje`)
    }

    const controller = new AbortController()
    this.activeDownloads.set(entry.id, controller)

    const paths = this.storage.getCatalogPackPaths(entry.id, entry.fileName)
    let totalBytes: number | undefined = entry.sizeBytes
    let receivedBytes = 0

    const emit = (
      phase: DownloadProgressEvent['phase'],
      percent: number,
      errorMessage?: string,
    ): void => {
      if (!onProgress) {
        return
      }
      const event = DownloadProgressEventSchema.parse({
        packId: entry.id,
        phase,
        receivedBytes,
        ...(totalBytes !== undefined ? { totalBytes } : {}),
        percent: Math.min(100, Math.max(0, percent)),
        ...(errorMessage !== undefined ? { errorMessage: errorMessage.slice(0, 500) } : {}),
      })
      onProgress(event)
    }

    try {
      emit('connecting', 0)

      const response = await this.fetchWithValidatedRedirects(
        entry.downloadUrl,
        controller.signal,
      )

      if (!response.ok) {
        throw new Error(
          `Stahování selhalo s HTTP statusem ${String(response.status)} ${response.statusText}`,
        )
      }

      const contentLengthHeader = response.headers.get('content-length')
      if (contentLengthHeader !== null) {
        const parsedLength = Number(contentLengthHeader)
        if (!Number.isFinite(parsedLength) || parsedLength <= 0) {
          throw new Error(`Neplatná hlavička Content-Length: "${contentLengthHeader}"`)
        }
        if (parsedLength > MAX_SAMPLE_PACK_BYTES) {
          throw new Error(
            `Velikost souboru (${String(parsedLength)} B) překračuje povolený limit 512 MB`,
          )
        }
        totalBytes = Math.round(parsedLength)
      }

      if (!response.body) {
        throw new Error('HTTP odpověď neobsahuje čitelné tělo streamu')
      }

      await mkdir(paths.packDir, { recursive: true })
      const fileHandle = await open(paths.partPath, 'w')
      const hash = createHash('sha256')
      const headerBuffer = Buffer.alloc(SOUND_FONT_HEADER_BYTES)
      let headerBytesRead = 0
      let headerVerified = false

      const reader = response.body.getReader()
      try {
        while (true) {
          const { done, value } = await reader.read()
          if (done) {
            break
          }
          if (!value || value.byteLength === 0) {
            continue
          }

          receivedBytes += value.byteLength
          if (receivedBytes > MAX_SAMPLE_PACK_BYTES) {
            await reader.cancel()
            throw new Error('Stahovaný soubor překročil maximální povolený limit 512 MB')
          }

          const chunk = Buffer.from(value.buffer, value.byteOffset, value.byteLength)

          if (!headerVerified) {
            const needed = SOUND_FONT_HEADER_BYTES - headerBytesRead
            const toCopy = Math.min(needed, chunk.byteLength)
            chunk.copy(headerBuffer, headerBytesRead, 0, toCopy)
            headerBytesRead += toCopy
            if (headerBytesRead === SOUND_FONT_HEADER_BYTES) {
              validateSoundFontHeader(headerBuffer, entry.format)
              headerVerified = true
            }
          }

          hash.update(chunk)
          await fileHandle.write(chunk)

          const percent =
            totalBytes && totalBytes > 0
              ? Math.round((receivedBytes / totalBytes) * 95)
              : 0
          emit('downloading', percent)
        }
      } finally {
        reader.releaseLock()
        await fileHandle.close()
      }

      emit('verifying', 96)

      if (receivedBytes <= 0) {
        throw new Error('Stažený soubor je prázdný')
      }

      if (!headerVerified) {
        validateSoundFontHeader(headerBuffer.subarray(0, headerBytesRead), entry.format)
      }

      const actualSha256 = hash.digest('hex').toLowerCase()
      const expectedSha256 = entry.sha256.toLowerCase()
      if (actualSha256 !== expectedSha256) {
        throw new Error(
          `SHA-256 integritní kontrola selhala (očekáváno ${expectedSha256.slice(0, 12)}…, přijato ${actualSha256.slice(0, 12)}…)`,
        )
      }

      emit('installing', 98)
      const installed = await this.storage.commitDownloadedPack(
        entry,
        paths.partPath,
        receivedBytes,
        actualSha256,
      )
      emit('completed', 100)
      return installed
    } catch (error) {
      await rm(paths.partPath, { force: true })

      if (isAbortError(error, controller.signal)) {
        emit('cancelled', 0, 'Stahování bylo zrušeno uživatelem')
        throw new Error(`Stahování balíčku "${entry.id}" bylo zrušeno`)
      }

      const message =
        error instanceof Error ? error.message : 'Neočekávaná chyba při stahování soundbanku'
      emit('error', 0, message)
      throw error
    } finally {
      this.activeDownloads.delete(entry.id)
    }
  }

  private async fetchWithValidatedRedirects(
    initialUrl: string,
    signal: AbortSignal,
  ): Promise<Response> {
    let currentUrl = AllowedHttpsDownloadUrlSchema.parse(initialUrl)

    for (let redirectCount = 0; redirectCount <= this.maxRedirects; redirectCount += 1) {
      const response = await this.fetchImpl(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal,
      })

      if (!REDIRECT_STATUS_CODES.has(response.status)) {
        return response
      }

      if (redirectCount === this.maxRedirects) {
        throw new Error(
          `Překročen maximální počet přesměrování (${String(this.maxRedirects)})`,
        )
      }

      const locationHeader = response.headers.get('location')
      if (!locationHeader) {
        throw new Error(
          `HTTP přesměrování ${String(response.status)} neobsahuje hlavičku Location`,
        )
      }

      const nextUrl = new URL(locationHeader, currentUrl).toString()
      currentUrl = AllowedHttpsDownloadUrlSchema.parse(nextUrl)
    }

    throw new Error('Neočekávané ukončení smyčky přesměrování')
  }
}
