import { describe, expect, it } from 'vitest';
import { SoundPresetSchema } from '../audio/schemas/soundPreset.schema';
import { InstalledSamplePackSchema, type InstalledSamplePack } from './schemas/samplePack.schema';
import { buildUserDataPreset, buildUserDataPresets } from './samplePresetMapper';

const VALID_SHA256 = 'c'.repeat(64);

function createInstalledPack(overrides: Partial<InstalledSamplePack> = {}): InstalledSamplePack {
  return InstalledSamplePackSchema.parse({
    packId: 'musescore-general-sf3',
    source: 'catalog',
    name: 'MuseScore General (SF3)',
    version: '0.2.0',
    format: 'sf3',
    relativePath: 'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
    sizeBytes: 39900972,
    sha256: VALID_SHA256,
    licenseId: 'MIT',
    attribution: 'MuseScore_General by S. Christian Collins. MIT License.',
    installedAtIso: '2026-12-27T20:30:00.000Z',
    presets: [
      {
        id: 'musescore-general-concert-grand',
        name: 'Concert Grand',
        category: 'piano',
        description: 'Akustický koncertní klavír.',
        bank: 0,
        program: 0,
        velocityCurve: { kind: 'linear' },
        fxProfile: 'concert-hall',
      },
      {
        id: 'musescore-general-electric-piano',
        name: 'Electric Piano',
        category: 'epiano',
        bank: 0,
        program: 4,
        velocityCurve: { kind: 'soft' },
        fxProfile: 'epiano',
      },
    ],
    ...overrides,
  });
}

describe('samplePresetMapper', () => {
  it('maps installed pack preset templates to Zod-validated userData SoundPresets', () => {
    const pack = createInstalledPack();
    const template = pack.presets[0];
    const preset = buildUserDataPreset(template, pack);

    expect(SoundPresetSchema.safeParse(preset).success).toBe(true);
    expect(preset).toMatchObject({
      schemaVersion: 1,
      id: 'musescore-general-concert-grand',
      name: 'Concert Grand',
      category: 'piano',
      description: 'Akustický koncertní klavír.',
      velocityCurve: { kind: 'linear' },
    });
    expect(preset.layers).toHaveLength(1);
    expect(preset.layers[0]).toMatchObject({
      id: 'musescore-general-concert-grand-layer',
      enabled: true,
      source: {
        kind: 'soundfont',
        sourceRoot: 'userData',
        relativePath: pack.relativePath,
        bank: 0,
        program: 0,
      },
    });
    expect(preset.fx.reverb.enabled).toBe(true);
    expect(preset.fx.reverb.dampingHz).toBe(6500);
  });

  it('omits optional description when template has none and maps fx profiles', () => {
    const pack = createInstalledPack();
    const preset = buildUserDataPreset(pack.presets[1], pack);

    expect(preset.description).toBeUndefined();
    expect(preset.fx.chorus.enabled).toBe(true);
    expect(preset.layers[0].source).toMatchObject({
      bank: 0,
      program: 4,
    });
  });

  it('builds presets for all installed packs in order and rejects duplicate IDs', () => {
    const pack = createInstalledPack();
    const presets = buildUserDataPresets([pack]);

    expect(presets.map((preset) => preset.id)).toEqual([
      'musescore-general-concert-grand',
      'musescore-general-electric-piano',
      'concert-grand-warm-pad',
      'epiano-warm-pad',
    ]);
    expect(
      presets.every(
        (preset) =>
          preset.layers[0].source.kind === 'soundfont' &&
          preset.layers[0].source.sourceRoot === 'userData',
      ),
    ).toBe(true);

    const duplicatePack = createInstalledPack({
      packId: 'duplicate-pack',
      relativePath: 'soundfonts/packs/duplicate-pack/Duplicate.sf3',
      presets: [pack.presets[0]],
    });
    expect(() => buildUserDataPresets([pack, duplicatePack])).toThrow(/Duplicitní ID preset/);
  });
});
