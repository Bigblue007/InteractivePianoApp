import { describe, expect, it, vi } from 'vitest';
import type { SamplesAPI } from '../../preload/types';
import { SampleLibraryClient, SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE } from './SampleLibraryClient';
import {
  DownloadProgressEventSchema,
  InstalledSamplePackSchema,
  SamplePackCatalogEntrySchema,
  type DownloadProgressEvent,
  type InstalledSamplePack,
  type SamplePackCatalogEntry,
} from './schemas/samplePack.schema';

const VALID_SHA256 = 'b'.repeat(64);

const validCatalogEntry: SamplePackCatalogEntry = SamplePackCatalogEntrySchema.parse({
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
  presets: [
    {
      id: 'musescore-general-concert-grand',
      name: 'Concert Grand',
      category: 'piano',
      bank: 0,
      program: 0,
      velocityCurve: { kind: 'linear' },
      fxProfile: 'concert-hall',
    },
  ],
});

const validInstalledPack: InstalledSamplePack = InstalledSamplePackSchema.parse({
  packId: validCatalogEntry.id,
  source: 'catalog',
  name: validCatalogEntry.name,
  version: validCatalogEntry.version,
  format: validCatalogEntry.format,
  relativePath: 'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
  sizeBytes: validCatalogEntry.sizeBytes,
  sha256: validCatalogEntry.sha256,
  licenseId: validCatalogEntry.licenseId,
  attribution: validCatalogEntry.attribution,
  installedAtIso: '2026-12-27T20:30:00.000Z',
  presets: validCatalogEntry.presets,
});

function createFakeSamplesApi(overrides: Partial<SamplesAPI> = {}): SamplesAPI {
  const base: SamplesAPI = {
    listInstalled: vi.fn(async () => [validInstalledPack]),
    downloadPack: vi.fn(async () => validInstalledPack),
    cancelDownload: vi.fn(async () => undefined),
    uninstallPack: vi.fn(async () => undefined),
    importLocalSoundFont: vi.fn(async () => null),
    onDownloadProgress: (_listener: (event: DownloadProgressEvent) => void) => () => {},
  };
  return { ...base, ...overrides };
}

describe('SampleLibraryClient', () => {
  it('cleanly detects non-Electron environments without window.electronAPI.samples', async () => {
    const client = new SampleLibraryClient();

    expect(client.isAvailable()).toBe(false);
    await expect(client.listInstalled()).rejects.toThrow(SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE);
    await expect(client.cancelDownload('musescore-general-sf3')).rejects.toThrow(
      SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE,
    );

    const unsubscribe = client.onDownloadProgress(() => {});
    expect(typeof unsubscribe).toBe('function');
    unsubscribe();
  });

  it('wraps list, download, cancel, uninstall and local import with Zod validation', async () => {
    const api = createFakeSamplesApi();
    const client = new SampleLibraryClient(api);

    expect(client.isAvailable()).toBe(true);
    await expect(client.listInstalled()).resolves.toEqual([validInstalledPack]);
    await expect(client.downloadPack({ entry: validCatalogEntry })).resolves.toEqual(
      validInstalledPack,
    );
    await expect(client.cancelDownload(validCatalogEntry.id)).resolves.toBeUndefined();
    await expect(client.uninstallPack(validCatalogEntry.id)).resolves.toBeUndefined();
    await expect(client.importLocalSoundFont()).resolves.toBeNull();

    expect(api.downloadPack).toHaveBeenCalledWith({ entry: validCatalogEntry });
    expect(api.cancelDownload).toHaveBeenCalledWith(validCatalogEntry.id);
    expect(api.uninstallPack).toHaveBeenCalledWith(validCatalogEntry.id);
  });

  it('rejects invalid requests and pack IDs before calling IPC', async () => {
    const downloadPack = vi.fn<SamplesAPI['downloadPack']>(async () => validInstalledPack);
    const cancelDownload = vi.fn<SamplesAPI['cancelDownload']>(async () => undefined);
    const uninstallPack = vi.fn<SamplesAPI['uninstallPack']>(async () => undefined);
    const client = new SampleLibraryClient(
      createFakeSamplesApi({ downloadPack, cancelDownload, uninstallPack }),
    );

    await expect(
      client.downloadPack({
        entry: { ...validCatalogEntry, downloadUrl: 'https://evil.example/file.sf3' },
      }),
    ).rejects.toThrow();
    await expect(client.cancelDownload('../bad-id')).rejects.toThrow();
    await expect(client.uninstallPack('Invalid_ID')).rejects.toThrow();

    expect(downloadPack).not.toHaveBeenCalled();
    expect(cancelDownload).not.toHaveBeenCalled();
    expect(uninstallPack).not.toHaveBeenCalled();
  });

  it('validates download progress events and forwards them to the listener', () => {
    let emitProgress: ((event: DownloadProgressEvent) => void) | undefined;
    const unsubscribe = vi.fn();
    const api = createFakeSamplesApi({
      onDownloadProgress: (listener) => {
        emitProgress = listener;
        return unsubscribe;
      },
    });
    const client = new SampleLibraryClient(api);
    const received: DownloadProgressEvent[] = [];

    const stop = client.onDownloadProgress((event) => {
      received.push(event);
    });

    const event = DownloadProgressEventSchema.parse({
      packId: validCatalogEntry.id,
      phase: 'downloading',
      receivedBytes: 1024,
      totalBytes: validCatalogEntry.sizeBytes,
      percent: 12,
    });
    emitProgress?.(event);

    expect(received).toEqual([event]);
    stop();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });
});
