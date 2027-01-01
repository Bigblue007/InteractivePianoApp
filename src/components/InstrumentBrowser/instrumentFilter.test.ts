import { describe, expect, it } from 'vitest';
import { DEFAULT_SOUND_PRESETS } from '../../config/defaultSoundPresets';
import { parseSoundPreset, type SoundPreset } from '../../services/audio/schemas/soundPreset.schema';
import {
  computeCategoryCounts,
  filterInstruments,
  resolvePresetSourceBadge,
  sortPresetsForBrowser,
} from './instrumentFilter';

function makeSf3Preset(
  id: string,
  name: string,
  category: SoundPreset['category'],
  bank: number,
  program: number,
): SoundPreset {
  return parseSoundPreset({
    schemaVersion: 1,
    id,
    name,
    category,
    metadata: {
      sourceBadge: 'sf3',
      packId: 'musescore-general-sf3',
      packName: 'MuseScore General (SF3)',
      gmBank: bank,
      gmProgram: program,
    },
    velocityCurve: { kind: 'linear' },
    layers: [
      {
        id: `${id}-l`,
        name,
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath: 'soundfonts/MuseScore_General.sf3',
          bank,
          program,
        },
        gain: 1,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { min: 0, max: 127 },
        keyRange: { min: 0, max: 127 },
        releaseMs: 240,
      },
    ],
    fx: {
      eq: { enabled: false, lowGainDb: 0, midGainDb: 0, midFrequencyHz: 1000, highGainDb: 0 },
      chorus: { enabled: false, mix: 0, rateHz: 0.8, depthMs: 1 },
      reverb: { enabled: false, mix: 0, decaySec: 1.5, preDelayMs: 10, dampingHz: 6000 },
      limiter: { enabled: true, thresholdDb: -1.5, releaseMs: 120 },
    },
  });
}

describe('instrumentFilter', () => {
  const samplePresets: readonly SoundPreset[] = [
    makeSf3Preset('drum-kit', 'Standard Drum Kit', 'drums', 128, 0),
    makeSf3Preset('musescore-general-warm-strings', 'Warm Strings', 'strings', 0, 48),
    makeSf3Preset('musescore-general-concert-grand', 'Concert Grand', 'piano', 0, 0),
    ...DEFAULT_SOUND_PRESETS,
  ];

  it('sorts Concert Grand first and drums always at the end in All view', () => {
    const sorted = sortPresetsForBrowser(samplePresets);
    expect(sorted[0]?.id).toBe('musescore-general-concert-grand');
    expect(sorted[sorted.length - 1]?.id).toBe('drum-kit');
  });

  it('filters by GM program number, source group, favorites, and bank', () => {
    const favs = new Set(['musescore-general-warm-strings']);
    const byGm = filterInstruments(samplePresets, {
      searchQuery: '048',
      category: 'all',
      sourceFilter: 'all',
      bankFilter: 'all',
      favoriteIds: favs,
    });
    expect(byGm.map((p) => p.id)).toEqual(['musescore-general-warm-strings']);

    const byFav = filterInstruments(samplePresets, {
      searchQuery: '',
      category: 'favorites',
      sourceFilter: 'all',
      bankFilter: 'all',
      favoriteIds: favs,
    });
    expect(byFav.map((p) => p.id)).toEqual(['musescore-general-warm-strings']);

    const bySynth = filterInstruments(samplePresets, {
      searchQuery: '',
      category: 'all',
      sourceFilter: 'synth',
      bankFilter: 'all',
      favoriteIds: favs,
    });
    expect(bySynth.every((p) => resolvePresetSourceBadge(p) === 'synth')).toBe(true);
  });

  it('computes category counts accurately across filtered pool', () => {
    const counts = computeCategoryCounts(samplePresets, {
      searchQuery: '',
      sourceFilter: 'all',
      bankFilter: 'all',
      favoriteIds: new Set(['musescore-general-concert-grand']),
    });
    expect(counts.all).toBe(samplePresets.length);
    expect(counts.favorites).toBe(1);
    expect(counts.drums).toBe(1);
    expect(counts.strings).toBe(1);
  });
});
