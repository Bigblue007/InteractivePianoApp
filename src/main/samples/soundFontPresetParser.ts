import { open, stat } from 'node:fs/promises'
import { z } from 'zod'

const RIFF_HEADER_SIZE = 12
const CHUNK_HEADER_SIZE = 8
const PHDR_RECORD_SIZE = 38
const MAX_PHDR_BYTES = 2 * 1024 * 1024

export const ParsedSoundFontPresetSchema = z.object({
  name: z.string().trim().min(1).max(80),
  bank: z.number().int().min(0).max(16383),
  program: z.number().int().min(0).max(127),
})

export type ParsedSoundFontPreset = z.infer<typeof ParsedSoundFontPresetSchema>

function decodeNullTerminatedName(buffer: Buffer, start: number, maxLen: number): string {
  let end = start
  const limit = Math.min(buffer.length, start + maxLen)
  while (end < limit && buffer[end] !== 0) {
    end += 1
  }
  return buffer.subarray(start, end).toString('latin1').trim()
}

function parsePhdrChunk(phdrData: Buffer): ParsedSoundFontPreset[] {
  if (phdrData.length < PHDR_RECORD_SIZE || phdrData.length % PHDR_RECORD_SIZE !== 0) {
    throw new Error(
      `Neplatná velikost SoundFont phdr sekce (${String(phdrData.length)} B — musí být násobek ${String(PHDR_RECORD_SIZE)} B)`,
    )
  }

  const recordCount = phdrData.length / PHDR_RECORD_SIZE
  // Poslední záznam v SF2/SF3 phdr je povinný EOS sentinel ("EOP")
  const presetCount = Math.max(0, recordCount - 1)
  const seenKeys = new Set<string>()
  const presets: ParsedSoundFontPreset[] = []

  for (let index = 0; index < presetCount; index += 1) {
    const base = index * PHDR_RECORD_SIZE
    const rawName = decodeNullTerminatedName(phdrData, base, 20)
    const program = phdrData.readUInt16LE(base + 20)
    const bank = phdrData.readUInt16LE(base + 22)

    if (rawName === '' || rawName.toUpperCase() === 'EOP') {
      continue
    }
    if (program > 127 || bank > 16383) {
      continue
    }

    const dedupeKey = `${String(bank)}:${String(program)}`
    if (seenKeys.has(dedupeKey)) {
      continue
    }
    seenKeys.add(dedupeKey)

    presets.push(
      ParsedSoundFontPresetSchema.parse({
        name: rawName,
        bank,
        program,
      }),
    )
  }

  // Deterministické řazení: melodické banky vzestupně, GM bicí (bank 128) na konec
  presets.sort((left, right) => {
    const leftIsDrum = left.bank === 128 ? 1 : 0
    const rightIsDrum = right.bank === 128 ? 1 : 0
    if (leftIsDrum !== rightIsDrum) {
      return leftIsDrum - rightIsDrum
    }
    if (left.bank !== right.bank) {
      return left.bank - right.bank
    }
    return left.program - right.program
  })

  return presets
}

/**
 * Rychle extrahuje seznam presetů (`name`, `bank`, `program`) z binárního RIFF/sfbk bufferu
 * (SF2 / SF3 / SFOGG) bez čtení nebo dekódování `sdta` audio samplů.
 */
export function parseSoundFontPresetsFromBuffer(buffer: Buffer): ParsedSoundFontPreset[] {
  if (
    buffer.length < RIFF_HEADER_SIZE ||
    buffer.toString('ascii', 0, 4) !== 'RIFF' ||
    buffer.toString('ascii', 8, 12) !== 'sfbk'
  ) {
    throw new Error('Soubor není platný RIFF/sfbk SoundFont (SF2/SF3)')
  }

  const declaredSize = buffer.readUInt32LE(4)
  const riffEnd = Math.min(buffer.length, 8 + declaredSize)

  let offset = RIFF_HEADER_SIZE
  while (offset + CHUNK_HEADER_SIZE <= riffEnd) {
    const chunkId = buffer.toString('ascii', offset, offset + 4)
    const chunkSize = buffer.readUInt32LE(offset + 4)
    const payloadStart = offset + CHUNK_HEADER_SIZE
    const payloadEnd = payloadStart + chunkSize

    if (payloadEnd > riffEnd) {
      throw new Error(`Poškozený nebo zkrácený RIFF chunk "${chunkId}"`)
    }

    if (chunkId === 'LIST' && chunkSize >= 4) {
      const listType = buffer.toString('ascii', payloadStart, payloadStart + 4)
      if (listType === 'pdta') {
        let pdtaOffset = payloadStart + 4
        while (pdtaOffset + CHUNK_HEADER_SIZE <= payloadEnd) {
          const subId = buffer.toString('ascii', pdtaOffset, pdtaOffset + 4)
          const subSize = buffer.readUInt32LE(pdtaOffset + 4)
          const subStart = pdtaOffset + CHUNK_HEADER_SIZE
          const subEnd = subStart + subSize
          if (subEnd > payloadEnd) {
            throw new Error(`Poškozený pdta pod-chunk "${subId}"`)
          }
          if (subId === 'phdr') {
            if (subSize > MAX_PHDR_BYTES) {
              throw new Error(`Sekce phdr překračuje povolený limit ${String(MAX_PHDR_BYTES)} B`)
            }
            return parsePhdrChunk(buffer.subarray(subStart, subEnd))
          }
          pdtaOffset = subEnd + (subSize & 1)
        }
        throw new Error('SoundFont neobsahuje povinnou sekci pdta/phdr')
      }
    }

    offset = payloadEnd + (chunkSize & 1)
  }

  throw new Error('SoundFont neobsahuje povinnou sekci LIST/pdta')
}

async function readExactAt(
  handle: Awaited<ReturnType<typeof open>>,
  position: number,
  length: number,
): Promise<Buffer> {
  const buf = Buffer.allocUnsafe(length)
  let totalRead = 0
  while (totalRead < length) {
    const { bytesRead } = await handle.read(
      buf,
      totalRead,
      length - totalRead,
      position + totalRead,
    )
    if (bytesRead <= 0) {
      throw new Error(`Neočekávaný konec souboru SoundFont na offsetu ${String(position + totalRead)}`)
    }
    totalRead += bytesRead
  }
  return buf
}

/**
 * Čte pouze RIFF/pdta/phdr hlavičky přímo ze souboru na disku přes seek (přeskakuje `sdta` audio data).
 * U 40 MB SF3 souboru přečte < 100 KB dat a trvá jednotky milisekund.
 */
export async function parseSoundFontPresetsFromFile(
  filePath: string,
): Promise<ParsedSoundFontPreset[]> {
  const fileStat = await stat(filePath)
  if (!fileStat.isFile() || fileStat.size < RIFF_HEADER_SIZE) {
    throw new Error('Soubor SoundFont je prázdný nebo neplatný')
  }

  const handle = await open(filePath, 'r')
  try {
    const riffHeader = await readExactAt(handle, 0, RIFF_HEADER_SIZE)
    if (
      riffHeader.toString('ascii', 0, 4) !== 'RIFF' ||
      riffHeader.toString('ascii', 8, 12) !== 'sfbk'
    ) {
      throw new Error('Soubor není platný RIFF/sfbk SoundFont (SF2/SF3)')
    }

    const declaredSize = riffHeader.readUInt32LE(4)
    const riffEnd = Math.min(fileStat.size, 8 + declaredSize)

    let offset = RIFF_HEADER_SIZE
    while (offset + CHUNK_HEADER_SIZE <= riffEnd) {
      const chunkHeader = await readExactAt(handle, offset, CHUNK_HEADER_SIZE)
      const chunkId = chunkHeader.toString('ascii', 0, 4)
      const chunkSize = chunkHeader.readUInt32LE(4)
      const payloadStart = offset + CHUNK_HEADER_SIZE
      const payloadEnd = payloadStart + chunkSize

      if (payloadEnd > riffEnd) {
        throw new Error(`Poškozený nebo zkrácený RIFF chunk "${chunkId}"`)
      }

      if (chunkId === 'LIST' && chunkSize >= 4) {
        const listTypeBuf = await readExactAt(handle, payloadStart, 4)
        if (listTypeBuf.toString('ascii', 0, 4) === 'pdta') {
          let pdtaOffset = payloadStart + 4
          while (pdtaOffset + CHUNK_HEADER_SIZE <= payloadEnd) {
            const subHeader = await readExactAt(handle, pdtaOffset, CHUNK_HEADER_SIZE)
            const subId = subHeader.toString('ascii', 0, 4)
            const subSize = subHeader.readUInt32LE(4)
            const subStart = pdtaOffset + CHUNK_HEADER_SIZE
            const subEnd = subStart + subSize
            if (subEnd > payloadEnd) {
              throw new Error(`Poškozený pdta pod-chunk "${subId}"`)
            }
            if (subId === 'phdr') {
              if (subSize > MAX_PHDR_BYTES) {
                throw new Error(
                  `Sekce phdr překračuje povolený limit ${String(MAX_PHDR_BYTES)} B`,
                )
              }
              const phdrData = await readExactAt(handle, subStart, subSize)
              return parsePhdrChunk(phdrData)
            }
            pdtaOffset = subEnd + (subSize & 1)
          }
          throw new Error('SoundFont neobsahuje povinnou sekci pdta/phdr')
        }
      }

      // Přeskočit INFO / sdta bez čtení jejich obsahu
      offset = payloadEnd + (chunkSize & 1)
    }

    throw new Error('SoundFont neobsahuje povinnou sekci LIST/pdta')
  } finally {
    await handle.close()
  }
}
