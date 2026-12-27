import {
  parseSoundPreset,
  type DspFxChainConfig,
  type SoundPreset,
} from '../audio/schemas/soundPreset.schema';
import type {
  InstalledSamplePack,
  SampleFxProfile,
  SamplePresetTemplate,
} from './schemas/samplePack.schema';

const FULL_MIDI_RANGE = { min: 0, max: 127 } as const;
const SOUNDFONT_LAYER_RELEASE_MS = 240;

const FX_PROFILE_CONFIGS: Record<SampleFxProfile, DspFxChainConfig> = {
  'concert-hall': {
    eq: {
      enabled: true,
      lowGainDb: 0.5,
      midGainDb: -0.5,
      midFrequencyHz: 1100,
      highGainDb: 1.0,
    },
    chorus: {
      enabled: false,
      mix: 0,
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
  },
  epiano: {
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
  },
  organ: {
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
  },
  strings: {
    eq: {
      enabled: true,
      lowGainDb: 1.0,
      midGainDb: 0.5,
      midFrequencyHz: 1200,
      highGainDb: 1.2,
    },
    chorus: {
      enabled: true,
      mix: 0.2,
      rateHz: 0.45,
      depthMs: 1.4,
    },
    reverb: {
      enabled: true,
      mix: 0.3,
      decaySec: 2.6,
      preDelayMs: 24,
      dampingHz: 5600,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 150,
    },
  },
};

export function buildUserDataPreset(
  template: SamplePresetTemplate,
  pack: InstalledSamplePack,
): SoundPreset {
  const layerId = `${template.id}-layer`.slice(0, 64);
  return parseSoundPreset({
    schemaVersion: 1,
    id: template.id,
    name: template.name,
    category: template.category,
    ...(template.description !== undefined ? { description: template.description } : {}),
    velocityCurve: template.velocityCurve,
    layers: [
      {
        id: layerId,
        name: template.name,
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot: 'userData',
          relativePath: pack.relativePath,
          bank: template.bank,
          program: template.program,
        },
        gain: 1.0,
        pan: 0,
        transpose: 0,
        detuneCents: 0,
        velocityRange: { ...FULL_MIDI_RANGE },
        keyRange: { ...FULL_MIDI_RANGE },
        releaseMs: SOUNDFONT_LAYER_RELEASE_MS,
      },
    ],
    fx: FX_PROFILE_CONFIGS[template.fxProfile],
  });
}

export function buildUserDataPresets(
  installedPacks: readonly InstalledSamplePack[],
): SoundPreset[] {
  const presets: SoundPreset[] = [];
  const seenIds = new Set<string>();

  for (const pack of installedPacks) {
    for (const template of pack.presets) {
      if (seenIds.has(template.id)) {
        throw new Error(`Duplicitní ID preset uživatelských soundbanků: "${template.id}"`);
      }
      seenIds.add(template.id);
      presets.push(buildUserDataPreset(template, pack));
    }
  }

  return presets;
}
