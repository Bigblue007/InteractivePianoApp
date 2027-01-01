import { describe, expect, it } from 'vitest'
import {
  buildPresetTemplatesFromParsed,
  classifyGmPreset,
  DEFAULT_BUNDLED_PRESET_ID,
  MUSESCORE_GENERAL_PACK_ID,
} from './gmPresetClassifier'

describe('gmPresetClassifier', () => {
  it('classifies representative GM families into expected Harmonia categories', () => {
    expect(classifyGmPreset(0, 0).category).toBe('piano')
    expect(classifyGmPreset(0, 4).category).toBe('epiano')
    expect(classifyGmPreset(0, 16).category).toBe('organ')
    expect(classifyGmPreset(0, 24).category).toBe('guitar')
    expect(classifyGmPreset(0, 33).category).toBe('bass')
    expect(classifyGmPreset(0, 48).category).toBe('strings')
    expect(classifyGmPreset(0, 56).category).toBe('winds')
    expect(classifyGmPreset(0, 88).category).toBe('synth')
    expect(classifyGmPreset(0, 122).category).toBe('other')
    expect(classifyGmPreset(128, 0).category).toBe('drums')
  })

  it('preserves curated stable IDs for MuseScore_General.sf3 and generates deterministic IDs for others', () => {
    const templates = buildPresetTemplatesFromParsed(MUSESCORE_GENERAL_PACK_ID, [
      { name: 'Piano', bank: 0, program: 0 },
      { name: 'Electric Piano 1', bank: 0, program: 4 },
      { name: 'Strings', bank: 0, program: 48 },
      { name: 'Church Organ', bank: 0, program: 19 },
      { name: 'Standard Kit', bank: 128, program: 0 },
    ])

    expect(templates.map((t) => t.id)).toEqual([
      DEFAULT_BUNDLED_PRESET_ID,
      'musescore-general-electric-piano',
      'musescore-general-warm-strings',
      'musescore-general-sf3-b0-p19',
      'musescore-general-sf3-b128-p0',
    ])
    expect(templates[0]?.name).toBe('Concert Grand')
    expect(templates[3]?.category).toBe('organ')
    expect(templates[4]?.category).toBe('drums')
  })

  it('truncates long packIds safely so generated preset IDs always stay <= 64 chars', () => {
    const longPackId = 'local-very-long-custom-soundfont-collection-name-1234567890abcd'
    const [template] = buildPresetTemplatesFromParsed(longPackId, [
      { name: 'Custom Grand', bank: 128, program: 127 },
    ])
    expect(template).toBeDefined()
    expect(template!.id.length).toBeLessThanOrEqual(64)
  })
})
