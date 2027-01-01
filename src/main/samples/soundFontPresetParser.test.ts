import { existsSync } from 'node:fs'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  parseSoundFontPresetsFromBuffer,
  parseSoundFontPresetsFromFile,
} from './soundFontPresetParser'

function buildChunk(id: string, payload: Buffer): Buffer {
  const pad = payload.length & 1
  const out = Buffer.alloc(8 + payload.length + pad)
  out.write(id, 0, 4, 'ascii')
  out.writeUInt32LE(payload.length, 4)
  payload.copy(out, 8)
  return out
}

function buildList(listType: string, subchunks: Buffer[]): Buffer {
  const body = Buffer.concat([Buffer.from(listType, 'ascii'), ...subchunks])
  return buildChunk('LIST', body)
}

function buildPhdrRecord(name: string, program: number, bank: number): Buffer {
  const rec = Buffer.alloc(38)
  rec.write(name.slice(0, 19), 0, 'latin1')
  rec.writeUInt16LE(program, 20)
  rec.writeUInt16LE(bank, 22)
  return rec
}

function buildSyntheticSoundFont(
  records: Array<{ name: string; program: number; bank: number }>,
  sdtaPaddingBytes = 1024,
): Buffer {
  const infoList = buildList('INFO', [buildChunk('ifil', Buffer.from([2, 0, 1, 0]))])
  const sdtaList = buildList('sdta', [buildChunk('smpl', Buffer.alloc(sdtaPaddingBytes))])
  const phdrPayload = Buffer.concat([
    ...records.map((r) => buildPhdrRecord(r.name, r.program, r.bank)),
    buildPhdrRecord('EOP', 0, 0),
  ])
  const pdtaList = buildList('pdta', [buildChunk('phdr', phdrPayload)])
  const body = Buffer.concat([Buffer.from('sfbk', 'ascii'), infoList, sdtaList, pdtaList])
  const header = Buffer.alloc(8)
  header.write('RIFF', 0, 4, 'ascii')
  header.writeUInt32LE(body.length, 4)
  return Buffer.concat([header, body])
}

describe('soundFontPresetParser', () => {
  const tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('parses presets from buffer, deduplicates bank:program, and sorts drums (bank 128) last', () => {
    const sf2 = buildSyntheticSoundFont([
      { name: 'Standard Kit', program: 0, bank: 128 },
      { name: 'Warm Strings', program: 48, bank: 0 },
      { name: 'Concert Grand', program: 0, bank: 0 },
      { name: 'Duplicate Grand', program: 0, bank: 0 },
      { name: 'Electric Piano', program: 4, bank: 0 },
    ])

    const presets = parseSoundFontPresetsFromBuffer(sf2)
    expect(presets).toEqual([
      { name: 'Concert Grand', bank: 0, program: 0 },
      { name: 'Electric Piano', bank: 0, program: 4 },
      { name: 'Warm Strings', bank: 0, program: 48 },
      { name: 'Standard Kit', bank: 128, program: 0 },
    ])
  })

  it('reads phdr from file via offset seek while skipping large sdta payload', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'harmonia-phdr-'))
    tempDirs.push(dir)
    const filePath = join(dir, 'test.sf2')
    const sf2 = buildSyntheticSoundFont(
      [
        { name: 'Grand Piano', program: 0, bank: 0 },
        { name: 'Jazz Organ', program: 16, bank: 0 },
      ],
      64 * 1024,
    )
    await writeFile(filePath, sf2)

    const presets = await parseSoundFontPresetsFromFile(filePath)
    expect(presets).toHaveLength(2)
    expect(presets[0]).toEqual({ name: 'Grand Piano', bank: 0, program: 0 })
    expect(presets[1]).toEqual({ name: 'Jazz Organ', bank: 0, program: 16 })
  })

  it('rejects non-RIFF/sfbk inputs (Fail-Fast)', () => {
    expect(() => parseSoundFontPresetsFromBuffer(Buffer.from('NOT_A_SOUNDFONT'))).toThrow()
  })

  it('parses all >= 128 GM presets from local MuseScore_General.sf3 when synced', async () => {
    const sf3Path = resolve(process.cwd(), 'public', 'soundfonts', 'MuseScore_General.sf3')
    if (!existsSync(sf3Path)) {
      return
    }
    const presets = await parseSoundFontPresetsFromFile(sf3Path)
    expect(presets.length).toBeGreaterThanOrEqual(128)
    expect(presets[0]?.bank).toBe(0)
    expect(presets[0]?.program).toBe(0)
    // Verify bank 128 drums appear at the end if present
    const firstDrumIdx = presets.findIndex((p) => p.bank === 128)
    if (firstDrumIdx !== -1) {
      expect(presets.slice(firstDrumIdx).every((p) => p.bank === 128)).toBe(true)
    }
  })
})
