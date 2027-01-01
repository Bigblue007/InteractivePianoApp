import { createHash } from 'node:crypto'
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SampleStorageService } from './SampleStorageService'

function createValidSf3Buffer(payload = 'harmonia-test-sf3'): Buffer {
  const payloadBuf = Buffer.from(payload, 'utf-8')
  const header = Buffer.alloc(12)
  header.write('RIFF', 0, 'ascii')
  header.writeUInt32LE(4 + payloadBuf.byteLength, 4)
  header.write('sfbk', 8, 'ascii')
  return Buffer.concat([header, payloadBuf])
}

describe('SampleStorageService', () => {
  let tempRoot: string
  let userDataDir: string
  let sourceDir: string
  let storage: SampleStorageService

  beforeEach(async () => {
    tempRoot = await mkdtemp(join(tmpdir(), 'harmonia-sample-storage-'))
    userDataDir = join(tempRoot, 'userData')
    sourceDir = join(tempRoot, 'source')
    storage = new SampleStorageService(userDataDir)
  })

  afterEach(async () => {
    await rm(tempRoot, { recursive: true, force: true })
  })

  it('returns empty array when manifest.json does not exist', async () => {
    expect(await storage.listInstalled()).toEqual([])
  })

  it('imports a valid local .sf3 file, calculates SHA-256 and persists manifest', async () => {
    const fs = await import('node:fs/promises')
    await fs.mkdir(sourceDir, { recursive: true })
    const fileBytes = createValidSf3Buffer('grand-piano-data')
    const expectedSha = createHash('sha256').update(fileBytes).digest('hex')
    const sourcePath = join(sourceDir, 'My_Piano.sf3')
    await writeFile(sourcePath, fileBytes)

    const installed = await storage.importLocalSoundFont(sourcePath)

    expect(installed.source).toBe('local-import')
    expect(installed.format).toBe('sf3')
    expect(installed.sha256).toBe(expectedSha)
    expect(installed.sizeBytes).toBe(fileBytes.byteLength)
    expect(installed.licenseId).toBe('Local-User')
    expect(installed.relativePath).toMatch(/^soundfonts\/user\/local-my-piano-[a-f0-9]{8}\/My_Piano\.sf3$/)

    const listed = await storage.listInstalled()
    expect(listed).toHaveLength(1)
    expect(listed[0].packId).toBe(installed.packId)
  })

  it('rejects a spoofed header and leaves no leftover .part files', async () => {
    const fs = await import('node:fs/promises')
    await fs.mkdir(sourceDir, { recursive: true })
    const fakePath = join(sourceDir, 'spoofed.sf3')
    await writeFile(fakePath, Buffer.from('<html>Not a soundfont</html>', 'utf-8'))

    await expect(storage.importLocalSoundFont(fakePath)).rejects.toThrow(/RIFF/)

    const userDir = join(userDataDir, 'soundfonts', 'user')
    const entries = await readdir(userDir)
    expect(entries).toEqual([])
    expect(await storage.listInstalled()).toEqual([])
  })

  it('rejects unsupported file extensions', async () => {
    const fs = await import('node:fs/promises')
    await fs.mkdir(sourceDir, { recursive: true })
    const zipPath = join(sourceDir, 'archive.zip')
    await writeFile(zipPath, createValidSf3Buffer())

    await expect(storage.importLocalSoundFont(zipPath)).rejects.toThrow(/Nepodporovaný formát/)
  })

  it('uninstalls an installed pack cleanly and rejects traversal packIds', async () => {
    const fs = await import('node:fs/promises')
    await fs.mkdir(sourceDir, { recursive: true })
    const sourcePath = join(sourceDir, 'Uninstall_Test.sf3')
    await writeFile(sourcePath, createValidSf3Buffer('uninstall-me'))

    const installed = await storage.importLocalSoundFont(sourcePath)
    expect(await storage.listInstalled()).toHaveLength(1)

    await storage.uninstallPack(installed.packId)
    expect(await storage.listInstalled()).toEqual([])

    await expect(storage.uninstallPack('../outside')).rejects.toThrow()
  })

  it('exposes bundled MuseScore_General.sf3 from bundledSoundfontsRoot and blocks uninstall', async () => {
    const fs = await import('node:fs/promises')
    const bundledRoot = join(tempRoot, 'resources-soundfonts')
    await fs.mkdir(bundledRoot, { recursive: true })
    await writeFile(join(bundledRoot, 'MuseScore_General.sf3'), createValidSf3Buffer('bundled'))

    const bundledStorage = new SampleStorageService(userDataDir, bundledRoot)
    const listed = await bundledStorage.listInstalled()
    expect(listed).toHaveLength(1)
    expect(listed[0]?.packId).toBe('musescore-general-sf3')
    expect(listed[0]?.source).toBe('bundled')
    expect(listed[0]?.sourceRoot).toBe('resources')

    await expect(bundledStorage.uninstallPack('musescore-general-sf3')).rejects.toThrow(
      /Výchozí přibalenou/,
    )
  })
})
