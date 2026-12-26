import { describe, expect, it } from 'vitest';
import {
  SoundLayerSchema,
  SoundPresetSchema,
  parseSoundPreset,
} from './soundPreset.schema';

const validFx = {
  eq: { enabled: false, lowGainDb: 0, midGainDb: 0, midFrequencyHz: 1000, highGainDb: 0 },
  chorus: { enabled: false, mix: 0, rateHz: 0.5, depthMs: 3 },
  reverb: { enabled: true, mix: 0.2, decaySec: 2, preDelayMs: 20, dampingHz: 6000 },
  limiter: { enabled: true, thresholdDb: -1.5, releaseMs: 120 },
};

const validPreset = {
  schemaVersion: 1,
  id: 'grand-piano-sf2',
  name: 'Grand Piano (SF2)',
  category: 'piano',
  velocityCurve: { kind: 'linear' },
  layers: [
    {
      id: 'main',
      name: 'Main layer',
      enabled: true,
      source: {
        kind: 'soundfont',
        sourceRoot: 'resources',
        relativePath: 'soundfonts/Piano.SF2',
        bank: 0,
        program: 0,
      },
      gain: 1,
      pan: 0,
      transpose: 0,
      detuneCents: 0,
      velocityRange: { min: 0, max: 127 },
      keyRange: { min: 0, max: 127 },
      releaseMs: 250,
    },
  ],
  fx: validFx,
};

describe('soundPreset.schema', () => {
  it('parses a valid soundfont preset', () => {
    const preset = parseSoundPreset(validPreset);

    expect(preset.id).toBe('grand-piano-sf2');
    expect(preset.layers).toHaveLength(1);
    expect(preset.fx.reverb.enabled).toBe(true);
  });

  it('accepts synth source and gamma velocity curve', () => {
    const preset = parseSoundPreset({
      ...validPreset,
      category: 'layered',
      velocityCurve: { kind: 'gamma', exponent: 1.2 },
      layers: [
        validPreset.layers[0],
        {
          ...validPreset.layers[0],
          id: 'pad',
          source: { kind: 'synth', engine: 'warm-pad' },
        },
      ],
    });

    expect(preset.layers[1].source.kind).toBe('synth');
    expect(preset.velocityCurve).toEqual({ kind: 'gamma', exponent: 1.2 });
  });

  it('rejects unsafe soundfont paths', () => {
    expect(() =>
      SoundLayerSchema.parse({
        ...validPreset.layers[0],
        source: {
          ...validPreset.layers[0].source,
          relativePath: '../secret.sf2',
        },
      }),
    ).toThrow();
    expect(() =>
      SoundLayerSchema.parse({
        ...validPreset.layers[0],
        source: {
          ...validPreset.layers[0].source,
          relativePath: 'soundfonts/Piano.exe',
        },
      }),
    ).toThrow();
    expect(() =>
      SoundLayerSchema.parse({
        ...validPreset.layers[0],
        source: {
          ...validPreset.layers[0].source,
          relativePath: '\\samples\\Piano.sf2',
        },
      }),
    ).toThrow();
  });

  it('rejects inverted ranges and too short release', () => {
    expect(() =>
      SoundLayerSchema.parse({
        ...validPreset.layers[0],
        velocityRange: { min: 100, max: 10 },
      }),
    ).toThrow();
    expect(() =>
      SoundLayerSchema.parse({ ...validPreset.layers[0], releaseMs: 5 }),
    ).toThrow();
  });

  it('rejects unsupported schema version and layer counts', () => {
    expect(SoundPresetSchema.safeParse({ ...validPreset, schemaVersion: 2 }).success).toBe(false);
    expect(SoundPresetSchema.safeParse({ ...validPreset, layers: [] }).success).toBe(false);
    expect(
      SoundPresetSchema.safeParse({
        ...validPreset,
        layers: [1, 2, 3, 4].map((index) => ({ ...validPreset.layers[0], id: `l${index}` })),
      }).success,
    ).toBe(false);
  });

  it('throws a descriptive error for invalid presets', () => {
    expect(() => parseSoundPreset({ ...validPreset, name: undefined })).toThrow(
      /Neplatný sound preset: name:/,
    );
  });
});
