import { z } from 'zod';
import {
  SamplePackCatalogEntrySchema,
  type SamplePackCatalogEntry,
} from './schemas/samplePack.schema';

const MUSESCORE_GENERAL_SF3_SHA256 =
  '5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3';

export const OFFICIAL_SAMPLE_CATALOG: readonly SamplePackCatalogEntry[] = z
  .array(SamplePackCatalogEntrySchema)
  .parse([
    {
      schemaVersion: 1,
      id: 'musescore-general-sf3',
      name: 'MuseScore General (SF3)',
      description:
        'Ověřený General MIDI zvukový bank MuseScore_General ve formátu SF3 (MIT, FluidR3) s koncertním klavírem, elektrickým pianem a smyčci.',
      version: '0.2.0',
      format: 'sf3',
      fileName: 'MuseScore_General.sf3',
      sizeBytes: 39900972,
      downloadUrl:
        'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
      sha256: MUSESCORE_GENERAL_SF3_SHA256,
      licenseId: 'MIT',
      licenseUrl:
        'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md',
      attribution:
        'MuseScore_General v0.2.0 by S. Christian Collins; FluidR3 by Frank Wen; FluidR3Mono by Michael Cowgill. MIT License.',
      presets: [
        {
          id: 'musescore-general-concert-grand',
          name: 'Concert Grand',
          category: 'piano',
          description: 'Akustický koncertní klavír (GM program 0, bank 0).',
          bank: 0,
          program: 0,
          velocityCurve: { kind: 'linear' },
          fxProfile: 'concert-hall',
        },
        {
          id: 'musescore-general-electric-piano',
          name: 'Electric Piano',
          category: 'epiano',
          description: 'Elektrické piano Tine (GM program 4, bank 0).',
          bank: 0,
          program: 4,
          velocityCurve: { kind: 'soft' },
          fxProfile: 'epiano',
        },
        {
          id: 'musescore-general-warm-strings',
          name: 'Warm Strings',
          category: 'strings',
          description: 'Smyčcový ansámbl Strings Fast (GM program 48, bank 0).',
          bank: 0,
          program: 48,
          velocityCurve: { kind: 'linear' },
          fxProfile: 'strings',
        },
      ],
    },
  ]);

export function getOfficialSamplePack(packId: string): SamplePackCatalogEntry | undefined {
  return OFFICIAL_SAMPLE_CATALOG.find((entry) => entry.id === packId);
}
