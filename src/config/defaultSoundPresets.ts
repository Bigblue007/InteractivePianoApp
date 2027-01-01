import {
  parseSoundPreset,
  type SoundPreset,
} from '../services/audio/schemas/soundPreset.schema';

export const DEFAULT_PRESET_ID = 'acoustic-piano-synth';
export const INTERNAL_SYNTH_PACK_ID = 'internal-synth';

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

const RAW_PRESETS: readonly unknown[] = [
  {
    schemaVersion: 1,
    id: DEFAULT_PRESET_ID,
    name: 'Acoustic Piano (Synth)',
    category: 'piano',
    description: 'Okamžitý syntetický klavír bez nutnosti externího soundfontu (0 ms load).',
    metadata: {
      sourceBadge: 'synth',
      packId: INTERNAL_SYNTH_PACK_ID,
      packName: 'Harmonia Synth',
    },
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
    description: 'Syntetické FM elektrické piano s chorusem (0 ms load).',
    metadata: {
      sourceBadge: 'synth',
      packId: INTERNAL_SYNTH_PACK_ID,
      packName: 'Harmonia Synth',
    },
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
  {
    schemaVersion: 1,
    id: 'synth-piano-warm-pad',
    name: 'Synth Piano + Warm Pad',
    category: 'layered',
    description: 'Vrstvené interní syntetické piano s jemným warm padem (0 ms load).',
    metadata: {
      sourceBadge: 'layered',
      packId: INTERNAL_SYNTH_PACK_ID,
      packName: 'Harmonia Synth',
    },
    velocityCurve: { kind: 'soft' },
    layers: [
      {
        id: 'layered-synth-piano',
        name: 'Acoustic Piano Synth',
        enabled: true,
        source: {
          kind: 'synth',
          engine: 'acoustic-piano',
        },
        gain: 0.92,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_RANGE },
        keyRange: { ...FULL_RANGE },
        releaseMs: 200,
      },
      {
        id: 'layered-synth-pad',
        name: 'Warm Pad',
        enabled: true,
        source: {
          kind: 'synth',
          engine: 'warm-pad',
        },
        gain: 0.36,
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
];

export const DEFAULT_SOUND_PRESETS: readonly SoundPreset[] = RAW_PRESETS.map((preset) =>
  parseSoundPreset(preset),
);

export function getDefaultSoundPresetById(id: string): SoundPreset | undefined {
  return DEFAULT_SOUND_PRESETS.find((preset) => preset.id === id);
}
