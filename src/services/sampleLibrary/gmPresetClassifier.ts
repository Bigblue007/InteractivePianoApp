import type {
  SoundPresetCategory,
  VelocityCurve,
} from '../audio/schemas/soundPreset.schema'
import type {
  SampleFxProfile,
  SamplePresetTemplate,
} from './schemas/samplePack.schema'

export const MUSESCORE_GENERAL_PACK_ID = 'musescore-general-sf3'
export const DEFAULT_BUNDLED_PRESET_ID = 'musescore-general-concert-grand'

export interface RawSoundFontPresetInfo {
  readonly name: string
  readonly bank: number
  readonly program: number
}

export interface GmClassification {
  readonly category: SoundPresetCategory
  readonly fxProfile: SampleFxProfile
  readonly velocityCurve: VelocityCurve
}

const CURATED_MUSESCORE_OVERRIDES: Readonly<
  Record<
    string,
    {
      readonly id: string
      readonly name: string
      readonly category: SoundPresetCategory
      readonly description: string
      readonly velocityCurve: VelocityCurve
      readonly fxProfile: SampleFxProfile
    }
  >
> = {
  '0:0': {
    id: DEFAULT_BUNDLED_PRESET_ID,
    name: 'Concert Grand',
    category: 'piano',
    description: 'Akustický koncertní klavír (GM program 0, bank 0).',
    velocityCurve: { kind: 'linear' },
    fxProfile: 'concert-hall',
  },
  '0:4': {
    id: 'musescore-general-electric-piano',
    name: 'Electric Piano',
    category: 'epiano',
    description: 'Elektrické piano Tine (GM program 4, bank 0).',
    velocityCurve: { kind: 'soft' },
    fxProfile: 'epiano',
  },
  '0:48': {
    id: 'musescore-general-warm-strings',
    name: 'Warm Strings',
    category: 'strings',
    description: 'Smyčcový ansámbl Strings Fast (GM program 48, bank 0).',
    velocityCurve: { kind: 'linear' },
    fxProfile: 'strings',
  },
}

/**
 * Klasifikuje General MIDI (bank, program) do přehledných kategorií Harmonia Desktop
 * s odpovídajícím DSP FX profilem a dynamickou křivkou.
 */
export function classifyGmPreset(bank: number, program: number): GmClassification {
  if (bank === 128) {
    return {
      category: 'drums',
      fxProfile: 'drums',
      velocityCurve: { kind: 'linear' },
    }
  }

  if (program <= 3 || program === 6 || program === 7) {
    return {
      category: 'piano',
      fxProfile: 'concert-hall',
      velocityCurve: { kind: 'linear' },
    }
  }

  if (program === 4 || program === 5) {
    return {
      category: 'epiano',
      fxProfile: 'epiano',
      velocityCurve: { kind: 'soft' },
    }
  }

  if (program >= 16 && program <= 23) {
    return {
      category: 'organ',
      fxProfile: 'organ',
      velocityCurve: { kind: 'hard' },
    }
  }

  if ((program >= 24 && program <= 31) || program === 46) {
    return {
      category: 'guitar',
      fxProfile: 'guitar',
      velocityCurve: { kind: 'linear' },
    }
  }

  if (program >= 32 && program <= 39) {
    return {
      category: 'bass',
      fxProfile: 'bass',
      velocityCurve: { kind: 'linear' },
    }
  }

  if ((program >= 40 && program <= 45) || (program >= 47 && program <= 55)) {
    return {
      category: 'strings',
      fxProfile: 'strings',
      velocityCurve: { kind: 'linear' },
    }
  }

  if (program >= 56 && program <= 79) {
    return {
      category: 'winds',
      fxProfile: 'winds',
      velocityCurve: { kind: 'linear' },
    }
  }

  if (program >= 80 && program <= 103) {
    return {
      category: 'synth',
      fxProfile: 'synth',
      velocityCurve: { kind: 'linear' },
    }
  }

  if (program >= 112 && program <= 119) {
    return {
      category: 'drums',
      fxProfile: 'drums',
      velocityCurve: { kind: 'linear' },
    }
  }

  return {
    category: 'other',
    fxProfile: 'neutral',
    velocityCurve: { kind: 'linear' },
  }
}

function buildDeterministicPresetId(
  packId: string,
  bank: number,
  program: number,
): string {
  const suffix = `-b${String(bank)}-p${String(program)}`
  const maxPrefixLen = Math.max(1, 64 - suffix.length)
  return `${packId.slice(0, maxPrefixLen)}${suffix}`
}

/**
 * Převede surové presety načtené z `phdr` hlavičky na validní šablony `SamplePresetTemplate`
 * se zachováním stabilních ID pro kurátorované presety `MuseScore_General.sf3`.
 */
export function buildPresetTemplatesFromParsed(
  packId: string,
  parsedPresets: readonly RawSoundFontPresetInfo[],
): SamplePresetTemplate[] {
  const isMuseScore = packId === MUSESCORE_GENERAL_PACK_ID
  const seenIds = new Set<string>()
  const templates: SamplePresetTemplate[] = []

  for (const raw of parsedPresets) {
    const bankProgramKey = `${String(raw.bank)}:${String(raw.program)}`
    const curated = isMuseScore ? CURATED_MUSESCORE_OVERRIDES[bankProgramKey] : undefined
    const classification = classifyGmPreset(raw.bank, raw.program)

    const id = curated?.id ?? buildDeterministicPresetId(packId, raw.bank, raw.program)
    if (seenIds.has(id)) {
      continue
    }
    seenIds.add(id)

    templates.push({
      id,
      name: (curated?.name ?? raw.name).slice(0, 80),
      category: curated?.category ?? classification.category,
      description:
        curated?.description ??
        `GM Bank ${String(raw.bank)}, Program ${String(raw.program).padStart(3, '0')}.`,
      bank: raw.bank,
      program: raw.program,
      velocityCurve: curated?.velocityCurve ?? classification.velocityCurve,
      fxProfile: curated?.fxProfile ?? classification.fxProfile,
    })
  }

  return templates
}
