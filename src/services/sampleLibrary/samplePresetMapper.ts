import {
  parseSoundPreset,
  type DspFxChainConfig,
  type SoundPreset,
} from '../audio/schemas/soundPreset.schema';
import { MUSESCORE_GENERAL_PACK_ID } from './gmPresetClassifier';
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
  guitar: {
    eq: {
      enabled: true,
      lowGainDb: 0.5,
      midGainDb: 0.5,
      midFrequencyHz: 1600,
      highGainDb: 1.2,
    },
    chorus: {
      enabled: false,
      mix: 0,
      rateHz: 0.7,
      depthMs: 1.5,
    },
    reverb: {
      enabled: true,
      mix: 0.18,
      decaySec: 1.5,
      preDelayMs: 14,
      dampingHz: 6800,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 120,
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
  winds: {
    eq: {
      enabled: true,
      lowGainDb: 0,
      midGainDb: 0.5,
      midFrequencyHz: 1500,
      highGainDb: 0.8,
    },
    chorus: {
      enabled: false,
      mix: 0,
      rateHz: 0.6,
      depthMs: 1.2,
    },
    reverb: {
      enabled: true,
      mix: 0.24,
      decaySec: 2.0,
      preDelayMs: 20,
      dampingHz: 6200,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 130,
    },
  },
  bass: {
    eq: {
      enabled: true,
      lowGainDb: 2.0,
      midGainDb: -0.5,
      midFrequencyHz: 800,
      highGainDb: 0,
    },
    chorus: {
      enabled: false,
      mix: 0,
      rateHz: 0.5,
      depthMs: 1.0,
    },
    reverb: {
      enabled: false,
      mix: 0.05,
      decaySec: 0.9,
      preDelayMs: 8,
      dampingHz: 4500,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 100,
    },
  },
  synth: {
    eq: {
      enabled: true,
      lowGainDb: 1.0,
      midGainDb: 0,
      midFrequencyHz: 1200,
      highGainDb: 1.2,
    },
    chorus: {
      enabled: true,
      mix: 0.16,
      rateHz: 0.6,
      depthMs: 1.4,
    },
    reverb: {
      enabled: true,
      mix: 0.24,
      decaySec: 2.2,
      preDelayMs: 18,
      dampingHz: 6800,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 120,
    },
  },
  drums: {
    eq: {
      enabled: true,
      lowGainDb: 1.0,
      midGainDb: 0,
      midFrequencyHz: 1000,
      highGainDb: 1.0,
    },
    chorus: {
      enabled: false,
      mix: 0,
      rateHz: 0.8,
      depthMs: 1.0,
    },
    reverb: {
      enabled: true,
      mix: 0.12,
      decaySec: 1.0,
      preDelayMs: 8,
      dampingHz: 7500,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 80,
    },
  },
  neutral: {
    eq: {
      enabled: false,
      lowGainDb: 0,
      midGainDb: 0,
      midFrequencyHz: 1000,
      highGainDb: 0,
    },
    chorus: {
      enabled: false,
      mix: 0,
      rateHz: 0.8,
      depthMs: 1.0,
    },
    reverb: {
      enabled: true,
      mix: 0.15,
      decaySec: 1.4,
      preDelayMs: 12,
      dampingHz: 6500,
    },
    limiter: {
      enabled: true,
      thresholdDb: -1.5,
      releaseMs: 120,
    },
  },
};

const LAYERED_HALL_FX: DspFxChainConfig = {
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
};

export function buildUserDataPreset(
  template: SamplePresetTemplate,
  pack: InstalledSamplePack,
): SoundPreset {
  const layerId = `${template.id}-layer`.slice(0, 64);
  const sourceRoot = pack.sourceRoot ?? 'userData';
  return parseSoundPreset({
    schemaVersion: 1,
    id: template.id,
    name: template.name,
    category: template.category,
    ...(template.description !== undefined ? { description: template.description } : {}),
    metadata: {
      sourceBadge: pack.format,
      packId: pack.packId,
      packName: pack.name,
      gmBank: template.bank,
      gmProgram: template.program,
      isBundledDefault: pack.source === 'bundled',
    },
    velocityCurve: template.velocityCurve,
    layers: [
      {
        id: layerId,
        name: template.name,
        enabled: true,
        source: {
          kind: 'soundfont',
          sourceRoot,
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

/**
 * Odvozuje kurátorované vrstvené (Layered) presety nad přibalenou nebo nainstalovanou
 * bankou `MuseScore_General.sf3` + interním Warm Pad syntezátorem.
 */
export function buildDerivedLayeredPresets(
  installedPacks: readonly InstalledSamplePack[],
): SoundPreset[] {
  const museScorePack = installedPacks.find(
    (pack) => pack.packId === MUSESCORE_GENERAL_PACK_ID,
  );
  if (!museScorePack) {
    return [];
  }

  const sourceRoot = museScorePack.sourceRoot ?? 'userData';
  const hasPiano = museScorePack.presets.some((p) => p.bank === 0 && p.program === 0);
  const hasEpiano = museScorePack.presets.some((p) => p.bank === 0 && p.program === 4);
  const layered: SoundPreset[] = [];

  if (hasPiano) {
    layered.push(
      parseSoundPreset({
        schemaVersion: 1,
        id: 'concert-grand-warm-pad',
        name: 'Concert Grand + Warm Pad',
        category: 'layered',
        description:
          'Vrstvené koncertní piano z MuseScore General SF3 doplněné o jemný syntetický warm pad.',
        metadata: {
          sourceBadge: 'layered',
          packId: 'internal-synth',
          packName: `${museScorePack.name} + Synth Pad`,
          gmBank: 0,
          gmProgram: 0,
          isBundledDefault: museScorePack.source === 'bundled',
        },
        velocityCurve: { kind: 'linear' },
        layers: [
          {
            id: 'layered-concert-grand',
            name: 'Concert Grand',
            enabled: true,
            source: {
              kind: 'soundfont',
              sourceRoot,
              relativePath: museScorePack.relativePath,
              bank: 0,
              program: 0,
            },
            gain: 0.95,
            pan: 0,
            transpose: 0,
            detuneCents: 0,
            velocityRange: { ...FULL_MIDI_RANGE },
            keyRange: { ...FULL_MIDI_RANGE },
            releaseMs: 280,
          },
          {
            id: 'layered-warm-pad',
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
            velocityRange: { ...FULL_MIDI_RANGE },
            keyRange: { ...FULL_MIDI_RANGE },
            releaseMs: 650,
          },
        ],
        fx: LAYERED_HALL_FX,
      }),
    );
  }

  if (hasEpiano) {
    layered.push(
      parseSoundPreset({
        schemaVersion: 1,
        id: 'epiano-warm-pad',
        name: 'Electric Piano + Warm Pad',
        category: 'layered',
        description:
          'Elektrické piano z MuseScore General SF3 vrstvené s jemným syntetickým warm padem.',
        metadata: {
          sourceBadge: 'layered',
          packId: 'internal-synth',
          packName: `${museScorePack.name} + Synth Pad`,
          gmBank: 0,
          gmProgram: 4,
          isBundledDefault: museScorePack.source === 'bundled',
        },
        velocityCurve: { kind: 'soft' },
        layers: [
          {
            id: 'layered-epiano-main',
            name: 'Electric Piano',
            enabled: true,
            source: {
              kind: 'soundfont',
              sourceRoot,
              relativePath: museScorePack.relativePath,
              bank: 0,
              program: 4,
            },
            gain: 0.95,
            pan: 0,
            transpose: 0,
            detuneCents: 0,
            velocityRange: { ...FULL_MIDI_RANGE },
            keyRange: { ...FULL_MIDI_RANGE },
            releaseMs: 260,
          },
          {
            id: 'layered-epiano-pad',
            name: 'Warm Pad',
            enabled: true,
            source: {
              kind: 'synth',
              engine: 'warm-pad',
            },
            gain: 0.32,
            pan: 0,
            transpose: 0,
            detuneCents: 5,
            velocityRange: { ...FULL_MIDI_RANGE },
            keyRange: { ...FULL_MIDI_RANGE },
            releaseMs: 620,
          },
        ],
        fx: LAYERED_HALL_FX,
      }),
    );
  }

  return layered;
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

  for (const layeredPreset of buildDerivedLayeredPresets(installedPacks)) {
    if (!seenIds.has(layeredPreset.id)) {
      seenIds.add(layeredPreset.id);
      presets.push(layeredPreset);
    }
  }

  return presets;
}
