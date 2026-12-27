import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ALLOWED_DOWNLOAD_HOSTS, SamplePackCatalogEntrySchema } from './schemas/samplePack.schema';
import { OFFICIAL_SAMPLE_CATALOG, getOfficialSamplePack } from './officialSampleCatalog';

describe('officialSampleCatalog', () => {
  it('contains only schema-valid entries with unique IDs and preset IDs', () => {
    expect(OFFICIAL_SAMPLE_CATALOG.length).toBeGreaterThanOrEqual(1);
    expect(
      z.array(SamplePackCatalogEntrySchema).safeParse(OFFICIAL_SAMPLE_CATALOG).success,
    ).toBe(true);

    const packIds = OFFICIAL_SAMPLE_CATALOG.map((entry) => entry.id);
    expect(new Set(packIds).size).toBe(packIds.length);

    const presetIds = OFFICIAL_SAMPLE_CATALOG.flatMap((entry) =>
      entry.presets.map((preset) => preset.id),
    );
    expect(new Set(presetIds).size).toBe(presetIds.length);
  });

  it('pins the verified MuseScore_General.sf3 artifact with real metadata and SHA-256', () => {
    const entry = getOfficialSamplePack('musescore-general-sf3');

    expect(entry).toBeDefined();
    expect(entry).toMatchObject({
      schemaVersion: 1,
      id: 'musescore-general-sf3',
      version: '0.2.0',
      format: 'sf3',
      fileName: 'MuseScore_General.sf3',
      sizeBytes: 39900972,
      downloadUrl:
        'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
      sha256: '5b85b6c2c61d10b2b91cddd41efcce7b25cd31c8271d511c73afafbef20b6fa3',
      licenseId: 'MIT',
      licenseUrl:
        'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md',
    });
    expect(entry?.attribution).toContain('MIT');
    expect(entry?.attribution).toContain('MuseScore_General');
    expect(entry?.presets.map((preset) => preset.name)).toEqual([
      'Concert Grand',
      'Electric Piano',
      'Warm Strings',
    ]);
    expect(entry?.presets.map((preset) => preset.program)).toEqual([0, 4, 48]);
  });

  it('has no placeholder URLs and uses only whitelisted https hosts', () => {
    for (const entry of OFFICIAL_SAMPLE_CATALOG) {
      const parsedUrl = new URL(entry.downloadUrl);
      expect(parsedUrl.protocol).toBe('https:');
      expect(ALLOWED_DOWNLOAD_HOSTS).toContain(parsedUrl.hostname.toLowerCase());

      const lowerUrl = entry.downloadUrl.toLowerCase();
      expect(lowerUrl).not.toContain('placeholder');
      expect(lowerUrl).not.toContain('example.com');
      expect(lowerUrl).not.toContain('todo');
      expect(lowerUrl).not.toContain('localhost');
      expect(entry.licenseUrl.startsWith('https://')).toBe(true);
    }
  });

  it('returns undefined for unknown pack IDs', () => {
    expect(getOfficialSamplePack('unknown-pack')).toBeUndefined();
  });
});
