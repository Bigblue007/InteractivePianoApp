import {
  parseSoundPreset,
  type SoundPreset,
} from '../services/audio/schemas/soundPreset.schema';

export const DEFAULT_PRESET_ID = 'grand-piano-sf2';

const FULL_RANGE = { min: 0, max: 127 } as const;

const CONCERT_HALL_FX = {
  eq: {
    enabled: true,
    lowGainDb: 0.5,
    midGainDb: -0.5,
    midFrequencyHz: 1100,
    highGainDb: 1.0,
  },
  chorus: {
    enabled: false,
    mix: 0.0,
    rateHz: 0.8,
    depthMs: 3.0,
  },
  reverb: {
    enabled: true,
    mix: 0.22,
    decaySec: 1.8,
    preDelayMs: 18,
    dampingHz: 6500,
  },
  limiter: {
    enabled: true,
    thresholdDb: -1.5,
    releaseMs: 120,
  },
} as const;

const LAYERED_HALL_FX = {
  eq: {
    enabled: true,
    lowGainDb: 1.0,
    midGainDb: -0.5,
    midFrequencyHz: 1000,
    highGainDb: 1.2,
  },
  chorus: {
    enabled: true,
    mix: 0.12,
    rateHz: 0.5,
    depthMs: 1.0,
  },
  reverb: {
    enabled: true,
    mix: 0.28,
    decaySec: 2.4,
    preDelayMs: 22,
    dampingHz: 5800,
  },
  limiter: {
    enabled: true,
    thresholdDb: -1.5,
    releaseMs: 140,
  },
} as const;

const EPIANO_FX = {
  eq: {
    enabled: true,
    lowGainDb: 1.0,
    midGainDb: 0.5,
    midFrequencyHz: 1400,
    highGainDb: 1.5,
  },
  chorus: {
    enabled: true,
    mix: 0.22,
    rateHz: 0.65,
    depthMs: 1.2,
  },
  reverb: {
    enabled: true,
    mix: 0.18,
    decaySec: 1.4,
    preDelayMs: 14,
    dampingHz: 7000,
  },
  limiter: {
    enabled: true,
    thresholdDb: -1.5,
    releaseMs: 120,
  },
} as const;

const ORGAN_FX = {
  eq: {
    enabled: true,
    lowGainDb: 1.5,
    midGainDb: 1.0,
    midFrequencyHz: 950,
    highGainDb: 0.5,
  },
  chorus: {
    enabled: true,
    mix: 0.18,
    rateHz: 0.8,
    depthMs: 0.8,
  },
  reverb: {
    enabled: true,
    mix: 0.16,
    decaySec: 1.3,
    preDelayMs: 12,
    dampingHz: 6200,
  },
  limiter: {
    enabled: true,
    thresholdDb: -1.5,
    releaseMs: 100,
  },
} as const;

const RAW_PRESETS: readonly unknown[] = [
  {
    schemaVersion: 1,
    id: DEFAULT_PRESET_ID,
    name: 'Grand Piano (SF2)',
    category: 'piano',
    description: 'Koncertní akustické piano ze soundfontu Piano.SF2 s jemným Concert Hall reverbem.',
    velocityCurve: { kind: 'soft' },
    layers: [
      {
        id: 'piano-main',
        name: 'Grand Piano',
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath: 'soundfonts/Piano.SF2',
          bank: 0,
          program: 0,
        },
        gain: 1.0,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 260,
      },
    ],
    fx: CONCERT_HALL_FX,
  },
  {
    schemaVersion: 1,
    id: 'grand-piano-warm-pad',
    name: 'Grand Piano + Warm Pad (Layered)',
    category: 'layered',
    description: 'Vrstvené koncertní piano doplněné o jemný syntetický warm pad.',
    velocityCurve: { kind: 'soft' },
    layers: [
      {
        id: 'layered-piano',
        name: 'Grand Piano',
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath: 'soundfonts/Piano.SF2',
          bank: 0,
          program: 0,
        },
        gain: 0.95,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 280,
      },
      {
        id: 'layered-pad',
        name: 'Warm Pad',
        enabled: true,
        source: {
          kind: 'synth',
          engine: 'warm-pad',
        },
        gain: 0.38,
        pan: 0,
        transpose: 0,
        detuneCents: 6,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 650,
      },
    ],
    fx: LAYERED_HALL_FX,
  },
  {
    schemaVersion: 1,
    id: 'sc88-epiano-sf2',
    name: 'SC88 E.Piano',
    category: 'epiano',
    description: 'Klasické elektrické piano SC88 se stereo chorusem.',
    velocityCurve: { kind: 'linear' },
    layers: [
      {
        id: 'sc88-main',
        name: 'SC88 E.Piano',
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath: 'soundfonts/SC88 E.Piano.SF2',
          bank: 0,
          program: 0,
        },
        gain: 1.0,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 240,
      },
    ],
    fx: EPIANO_FX,
  },
  {
    schemaVersion: 1,
    id: 'organ-b3-sf2',
    name: 'Organ B3',
    category: 'organ',
    description: 'Hammond B3 varhany ze soundfontu Organ_B3.SF2.',
    velocityCurve: { kind: 'hard' },
    layers: [
      {
        id: 'organ-b3-main',
        name: 'Organ B3',
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath: 'soundfonts/Organ_B3.SF2',
          bank: 0,
          program: 0,
        },
        gain: 0.95,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 140,
      },
    ],
    fx: ORGAN_FX,
  },
  {
    schemaVersion: 1,
    id: 'roland-rock-organ-sf2',
    name: 'Roland Rock Organ',
    category: 'organ',
    description: 'Rockové varhany Roland s jemným chorusem a ekvalizací.',
    velocityCurve: { kind: 'hard' },
    layers: [
      {
        id: 'roland-organ-main',
        name: 'Roland Rock Organ',
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'resources',
          relativePath: 'soundfonts/Roland Rock Organ.SF2',
          bank: 0,
          program: 0,
        },
        gain: 0.95,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 140,
      },
    ],
    fx: ORGAN_FX,
  },
  {
    schemaVersion: 1,
    id: 'acoustic-piano-synth',
    name: 'Acoustic Piano (Synth)',
    category: 'piano',
    description: 'Lehký syntetický fallback bez potřeby externího soundfontu.',
    velocityCurve: { kind: 'soft' },
    layers: [
      {
        id: 'synth-piano-main',
        name: 'Acoustic Piano Synth',
        enabled: true,
        source: {
          kind: 'synth',
          engine: 'acoustic-piano',
        },
        gain: 1.0,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 180,
      },
    ],
    fx: CONCERT_HALL_FX,
  },
  {
    schemaVersion: 1,
    id: 'fm-epiano-synth',
    name: 'FM E.Piano (Synth)',
    category: 'epiano',
    description: 'Syntetické FM elektrické piano s chorusem.',
    velocityCurve: { kind: 'linear' },
    layers: [
      {
        id: 'synth-fm-main',
        name: 'FM E.Piano Synth',
        enabled: true,
        source: {
          kind: 'synth',
          engine: 'fm-epiano',
        },
        gain: 1.0,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 220,
      },
    ],
    fx: EPIANO_FX,
  },
];

export const DEFAULT_SOUND_PRESETS: readonly SoundPreset[] = RAW_PRESETS.map((preset) =>
  parseSoundPreset(preset),
);

export function getDefaultSoundPresetById(id: string): SoundPreset | undefined {
  return DEFAULT_SOUND_PRESETS.find((preset) => preset.id === id);
}
