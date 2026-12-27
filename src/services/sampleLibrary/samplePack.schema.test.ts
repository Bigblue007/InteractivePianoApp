import { describe, expect, it } from 'vitest';
import {
  ALLOWED_DOWNLOAD_HOSTS,
  AllowedHttpsDownloadUrlSchema,
  DownloadPackRequestSchema,
  DownloadProgressEventSchema,
  InstalledSamplePackSchema,
  MAX_SAMPLE_PACK_BYTES,
  SampleManifestSchema,
  SamplePackCatalogEntrySchema,
  SamplePackIdSchema,
  Sha256HexSchema,
} from './schemas/samplePack.schema';

const VALID_SHA256 = 'a'.repeat(64);

const validPresetTemplate = {
  id: 'musescore-general-concert-grand',
  name: 'Concert Grand',
  category: 'piano',
  description: 'Akustický koncertní klavír.',
  bank: 0,
  program: 0,
  velocityCurve: { kind: 'linear' },
  fxProfile: 'concert-hall',
};

const validCatalogEntry = {
  schemaVersion: 1,
  id: 'musescore-general-sf3',
  name: 'MuseScore General (SF3)',
  description: 'Ověřený General MIDI zvukový bank.',
  version: '0.2.0',
  format: 'sf3',
  fileName: 'MuseScore_General.sf3',
  sizeBytes: 39900972,
  downloadUrl:
    'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
  sha256: VALID_SHA256,
  licenseId: 'MIT',
  licenseUrl:
    'https://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General_License.md',
  attribution: 'MuseScore_General by S. Christian Collins. MIT License.',
  presets: [validPresetTemplate],
};

const validInstalledPack = {
  packId: 'musescore-general-sf3',
  source: 'catalog',
  name: 'MuseScore General (SF3)',
  version: '0.2.0',
  format: 'sf3',
  relativePath: 'musescore-general-sf3/MuseScore_General.sf3',
  sizeBytes: 39900972,
  sha256: VALID_SHA256,
  licenseId: 'MIT',
  attribution: 'MuseScore_General by S. Christian Collins. MIT License.',
  installedAtIso: '2026-12-27T20:30:00.000Z',
  presets: [validPresetTemplate],
};

describe('samplePack.schema identifiers and hashes', () => {
  it('accepts valid pack IDs and rejects malformed ones', () => {
    expect(SamplePackIdSchema.safeParse('musescore-general-sf3').success).toBe(true);
    expect(SamplePackIdSchema.safeParse('ab').success).toBe(true);
    expect(SamplePackIdSchema.safeParse('0-pack').success).toBe(true);

    expect(SamplePackIdSchema.safeParse('a').success).toBe(false);
    expect(SamplePackIdSchema.safeParse('-pack').success).toBe(false);
    expect(SamplePackIdSchema.safeParse('MuseScore').success).toBe(false);
    expect(SamplePackIdSchema.safeParse('pack_name').success).toBe(false);
    expect(SamplePackIdSchema.safeParse('a'.repeat(65)).success).toBe(false);
  });

  it('requires exactly 64 hexadecimal characters for SHA-256', () => {
    expect(Sha256HexSchema.safeParse('A'.repeat(64)).success).toBe(true);
    expect(Sha256HexSchema.safeParse('0123456789abcdef'.repeat(4)).success).toBe(true);

    expect(Sha256HexSchema.safeParse('a'.repeat(63)).success).toBe(false);
    expect(Sha256HexSchema.safeParse('a'.repeat(65)).success).toBe(false);
    expect(Sha256HexSchema.safeParse('g'.repeat(64)).success).toBe(false);
    expect(Sha256HexSchema.safeParse('').success).toBe(false);
  });
});

describe('AllowedHttpsDownloadUrlSchema', () => {
  it('allows only https URLs from the download host whitelist', () => {
    expect(ALLOWED_DOWNLOAD_HOSTS).toEqual([
      'ftp.osuosl.org',
      'github.com',
      'objects.githubusercontent.com',
    ]);

    for (const host of ALLOWED_DOWNLOAD_HOSTS) {
      expect(AllowedHttpsDownloadUrlSchema.safeParse(`https://${host}/releases/file.sf3`).success).toBe(
        true,
      );
    }
    expect(
      AllowedHttpsDownloadUrlSchema.safeParse('https://FTP.OSUOSL.ORG/file.sf3').success,
    ).toBe(true);
  });

  it('rejects http, foreign domains, lookalike hosts and non-URLs', () => {
    const rejectedUrls = [
      'http://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
      'ftp://ftp.osuosl.org/pub/musescore/soundfont/MuseScore_General/MuseScore_General.sf3',
      'https://evil.example/file.sf3',
      'https://ftp.osuosl.org.evil.example/file.sf3',
      'https://evil.example/ftp.osuosl.org/file.sf3',
      'https://github.com@evil.example/file.sf3',
      'not-a-url',
      '',
    ];

    for (const url of rejectedUrls) {
      expect(AllowedHttpsDownloadUrlSchema.safeParse(url).success, url).toBe(false);
    }
  });
});

describe('SamplePackCatalogEntrySchema', () => {
  it('parses a valid catalog entry', () => {
    const parsed = SamplePackCatalogEntrySchema.parse(validCatalogEntry);

    expect(parsed.id).toBe('musescore-general-sf3');
    expect(parsed.sizeBytes).toBe(39900972);
    expect(parsed.presets).toHaveLength(1);
  });

  it('rejects unsupported versions, formats, filenames and sizes', () => {
    expect(
      SamplePackCatalogEntrySchema.safeParse({ ...validCatalogEntry, schemaVersion: 2 }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({ ...validCatalogEntry, format: 'wav' }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({ ...validCatalogEntry, fileName: 'MuseScore.zip' })
        .success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        fileName: '../MuseScore_General.sf3',
      }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({ ...validCatalogEntry, sizeBytes: 0 }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        sizeBytes: MAX_SAMPLE_PACK_BYTES + 1,
      }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({ ...validCatalogEntry, presets: [] }).success,
    ).toBe(false);
  });

  it('rejects invalid preset templates and download URLs', () => {
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        presets: [{ ...validPresetTemplate, bank: 16384 }],
      }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        presets: [{ ...validPresetTemplate, program: 128 }],
      }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        presets: [{ ...validPresetTemplate, velocityCurve: { kind: 'gamma', exponent: 9 } }],
      }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        downloadUrl: 'http://ftp.osuosl.org/file.sf3',
      }).success,
    ).toBe(false);
    expect(
      SamplePackCatalogEntrySchema.safeParse({
        ...validCatalogEntry,
        sha256: 'xyz',
      }).success,
    ).toBe(false);
  });
});

describe('InstalledSamplePackSchema and SampleManifestSchema', () => {
  it('parses a valid installed pack and manifest', () => {
    const installed = InstalledSamplePackSchema.parse(validInstalledPack);
    expect(installed.source).toBe('catalog');

    const manifest = SampleManifestSchema.parse({
      schemaVersion: 1,
      packs: [validInstalledPack],
    });
    expect(manifest.packs).toHaveLength(1);
  });

  it('rejects unsafe relative paths and invalid timestamps', () => {
    const unsafePaths = [
      '../secret.sf3',
      '/absolute/MuseScore_General.sf3',
      '\\windows\\MuseScore_General.sf3',
      'musescore-general-sf3/MuseScore_General.exe',
    ];

    for (const relativePath of unsafePaths) {
      expect(
        InstalledSamplePackSchema.safeParse({ ...validInstalledPack, relativePath }).success,
        relativePath,
      ).toBe(false);
    }

    expect(
      InstalledSamplePackSchema.safeParse({
        ...validInstalledPack,
        installedAtIso: 'not-a-date',
      }).success,
    ).toBe(false);
  });

  it('rejects unsupported manifest schema versions and non-array packs', () => {
    expect(SampleManifestSchema.safeParse({ schemaVersion: 2, packs: [] }).success).toBe(false);
    expect(SampleManifestSchema.safeParse({ schemaVersion: 1, packs: {} }).success).toBe(false);
  });
});

describe('DownloadProgressEventSchema and DownloadPackRequestSchema', () => {
  it('parses valid progress events and rejects invalid percentages', () => {
    const event = DownloadProgressEventSchema.parse({
      packId: 'musescore-general-sf3',
      phase: 'downloading',
      receivedBytes: 1024,
      totalBytes: 39900972,
      percent: 12.5,
    });
    expect(event.percent).toBe(12.5);

    expect(
      DownloadProgressEventSchema.safeParse({
        packId: 'musescore-general-sf3',
        phase: 'downloading',
        receivedBytes: -1,
        percent: 0,
      }).success,
    ).toBe(false);
    expect(
      DownloadProgressEventSchema.safeParse({
        packId: 'musescore-general-sf3',
        phase: 'unknown',
        receivedBytes: 0,
        percent: 0,
      }).success,
    ).toBe(false);
    expect(
      DownloadProgressEventSchema.safeParse({
        packId: 'musescore-general-sf3',
        phase: 'error',
        receivedBytes: 0,
        percent: 101,
        errorMessage: 'Chyba',
      }).success,
    ).toBe(false);
  });

  it('validates nested catalog entry in download requests', () => {
    expect(DownloadPackRequestSchema.safeParse({ entry: validCatalogEntry }).success).toBe(true);
    expect(
      DownloadPackRequestSchema.safeParse({
        entry: { ...validCatalogEntry, downloadUrl: 'https://evil.example/file.sf3' },
      }).success,
    ).toBe(false);
    expect(DownloadPackRequestSchema.safeParse({}).success).toBe(false);
  });
});
