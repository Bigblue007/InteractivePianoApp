import { createHash } from 'node:crypto'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  MAX_SAMPLE_PACK_BYTES,
  type DownloadProgressEvent,
  type SamplePackCatalogEntry,
} from '../../services/sampleLibrary/schemas/samplePack.schema'
import { SampleDownloadService } from './SampleDownloadService'
import { SampleStorageService } from './SampleStorageService'

function createValidSf3Buffer(payload = 'download-test-payload'): Buffer {
  const payloadBuf = Buffer.from(payload, 'utf-8')
  const header = Buffer.alloc(12)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(4 + payloadBuf.byteLength, 4)
  header.write('sfbk', 8, 'ascii')
  return Buffer.concat([header, payloadBuf])
}

function createCatalogEntry(bytes: Buffer, overrides?: Partial<SamplePackCatalogEntry>): SamplePackCatalogEntry {
  return {
    schemaVersion: 1,
    id: 'test-piano-sf3',
    name: 'Test Piano SF3',
    description: 'Unit test soundbank entry.',
    version: '1.0.0',
    format: 'sf3',
    fileName: 'Test_Piano.sf3',
    sizeBytes: bytes.byteLength,
    downloadUrl: 'https://github.com/Bigblue007/InteractivePianoApp/releases/download/v1/Test_Piano.sf3',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    licenseId: 'MIT',
    licenseUrl: 'https://opensource.org/licenses/MIT',
    attribution: 'Test Author',
    presets: [
      {
        id: 'test-piano-main',
        name: 'Test Piano',
        category: 'piano',
        bank: 0,
        program: 0,
        velocityCurve: { kind: 'linear' },
        fxProfile: 'concert-hall',
      },
    ],
    ...overrides,
  }
}

function createChunkedResponse(chunks: Buffer[], headers?: HeadersInit): Response {
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new Uint8Array(chunk))
      }
      controller.close()
    },
  })
  return new Response(stream, {
    status: 200,
    headers: {
      'content-length': String(chunks.reduce((sum, item) => sum + item.byteLength, 0)),
      ...headers,
    },
  })
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

describe('SampleDownloadService', () => {
  let tempRoot: string
  let storage: SampleStorageService

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'harmonia-sample-dl-'))
    storage = new SampleStorageService(join(tempRoot, 'userData'))
  })

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true })
  })

  it('downloads a valid SF3 file, verifies SHA-256, commits atomically and emits progress phases', async () => {
    const sf3 = createValidSf3Buffer('abc123-piano-data')
    const entry = createCatalogEntry(sf3)
    const phases: DownloadProgressEvent['phase'][] = []

    const downloader = new SampleDownloadService(storage, {
      fetchImpl: async () => createChunkedResponse([sf3.subarray(0, 12), sf3.subarray(12)]),
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })

    const installed = await downloader.downloadPack({ packId: entry.id }, (event) => {
      phases.push(event.phase)
    })

    const paths = storage.getCatalogPackPaths(entry.id, entry.fileName)
    expect(installed.packId).toBe(entry.id)
    expect(installed.sha256).toBe(entry.sha256)
    expect(await fileExists(paths.targetPath)).toBe(true)
    expect(await fileExists(paths.partPath)).toBe(false)
    expect(phases[0]).toBe('connecting')
    expect(phases).toContain('downloading')
    expect(phases).toContain('verifying')
    expect(phases).toContain('installing')
    expect(phases[phases.length - 1]).toBe('completed')
  })

  it('deletes .part file and throws when SHA-256 does not match', async () => {
    const sf3 = createValidSf3Buffer('real-content')
    const entry = createCatalogEntry(sf3, {
      sha256: '0'.repeat(64),
    })

    const downloader = new SampleDownloadService(storage, {
      fetchImpl: async () => createChunkedResponse([sf3]),
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })

    await expect(downloader.downloadPack({ packId: entry.id })).rejects.toThrow(/SHA-256/)
    const paths = storage.getCatalogPackPaths(entry.id, entry.fileName)
    expect(await fileExists(paths.partPath)).toBe(false)
    expect(await fileExists(paths.targetPath)).toBe(false)
  })

  it('fails fast on invalid RIFF header and removes .part file', async () => {
    const badBytes = Buffer.from('<!DOCTYPE html>error page</html>', 'utf-8')
    const entry = createCatalogEntry(badBytes)

    const downloader = new SampleDownloadService(storage, {
      fetchImpl: async () => createChunkedResponse([badBytes]),
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })

    await expect(downloader.downloadPack({ packId: entry.id })).rejects.toThrow(/RIFF/)
    const paths = storage.getCatalogPackPaths(entry.id, entry.fileName)
    expect(await fileExists(paths.partPath)).toBe(false)
  })

  it('allows validated HTTPS redirects across whitelisted hosts', async () => {
    const sf3 = createValidSf3Buffer('redirected-ok')
    const entry = createCatalogEntry(sf3)
    const visited: string[] = []

    const downloader = new SampleDownloadService(storage, {
      fetchImpl: async (input) => {
        const url = String(input)
        visited.push(url)
        if (visited.length === 1) {
          return new Response(null, {
            status: 302,
            headers: {
              location: 'https://objects.githubusercontent.com/releases/Test_Piano.sf3',
            },
          })
        }
        return createChunkedResponse([sf3])
      },
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })

    const installed = await downloader.downloadPack({ packId: entry.id })
    expect(installed.packId).toBe(entry.id)
    expect(visited).toHaveLength(2)
  })

  it('blocks redirects to untrusted hosts or http:', async () => {
    const sf3 = createValidSf3Buffer('blocked-redirect')
    const entry = createCatalogEntry(sf3)

    const evilDownloader = new SampleDownloadService(storage, {
      fetchImpl: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'https://evil.example.com/payload.sf3' },
        }),
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })
    await expect(evilDownloader.downloadPack({ packId: entry.id })).rejects.toThrow(
      /whitelistovanou doménu/,
    )

    const httpDownloader = new SampleDownloadService(storage, {
      fetchImpl: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://ftp.osuosl.org/pub/musescore/Test_Piano.sf3' },
        }),
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })
    await expect(httpDownloader.downloadPack({ packId: entry.id })).rejects.toThrow(
      /whitelistovanou doménu/,
    )
  })

  it('rejects responses exceeding MAX_SAMPLE_PACK_BYTES via Content-Length', async () => {
    const sf3 = createValidSf3Buffer('too-big')
    const entry = createCatalogEntry(sf3)

    const downloader = new SampleDownloadService(storage, {
      fetchImpl: async () =>
        new Response(new ReadableStream<Uint8Array>({ start() {} }), {
          status: 200,
          headers: { 'content-length': String(MAX_SAMPLE_PACK_BYTES + 1) },
        }),
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })

    await expect(downloader.downloadPack({ packId: entry.id })).rejects.toThrow(/512 MB/)
  })

  it('supports cancelDownload, emits cancelled phase and deletes .part file', async () => {
    const sf3 = createValidSf3Buffer('cancel-me-payload')
    const entry = createCatalogEntry(sf3)
    const phases: DownloadProgressEvent['phase'][] = []
    let downloader: SampleDownloadService | null = null

    downloader = new SampleDownloadService(storage, {
      fetchImpl: async (_input, init) => {
        const signal = init?.signal
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(new Uint8Array(sf3.subarray(0, 12)))
            setTimeout(() => {
              downloader?.cancelDownload(entry.id)
            }, 5)
            signal?.addEventListener('abort', () => {
              controller.error(Object.assign(new Error('Aborted'), { name: 'AbortError' }))
            })
          },
        })
        return new Response(stream, {
          status: 200,
          headers: { 'content-length': String(sf3.byteLength) },
        })
      },
      resolveCatalogPack: (id) => (id === entry.id ? entry : undefined),
    })

    await expect(
      downloader.downloadPack({ packId: entry.id }, (event) => {
        phases.push(event.phase)
      }),
    ).rejects.toThrow(/zrušeno/)

    const paths = storage.getCatalogPackPaths(entry.id, entry.fileName)
    expect(await fileExists(paths.partPath)).toBe(false)
    expect(phases).toContain('cancelled')
  })

  it('rejects unknown packId using the default official catalog resolver', async () => {
    const downloader = new SampleDownloadService(storage)
    await expect(downloader.downloadPack({ packId: 'non-existent-pack' })).rejects.toThrow(
      /oficiálním katalogu/,
    )
  })
})
