import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PRESET_ID, DEFAULT_SOUND_PRESETS } from '../config/defaultSoundPresets';
import type { SamplesAPI } from '../preload/types';
import { audioRuntime } from '../services/audio/AudioRuntime';
import {
  InstalledSamplePackSchema,
  SamplePackCatalogEntrySchema,
  type DownloadPackRequest,
  type DownloadProgressEvent,
  type InstalledSamplePack,
  type SamplePackCatalogEntry,
} from '../services/sampleLibrary/schemas/samplePack.schema';
import { SampleLibraryClient } from '../services/sampleLibrary/SampleLibraryClient';
import { useAudioStore } from './useAudioStore';
import { createSampleLibraryStore } from './useSampleLibraryStore';

const VALID_SHA256 = 'd'.repeat(64);

const catalogEntry: SamplePackCatalogEntry = SamplePackCatalogEntrySchema.parse({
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

const installedPack: InstalledSamplePack = InstalledSamplePackSchema.parse({
  packId: catalogEntry.id,
  source: 'catalog',
  name: catalogEntry.name,
  version: catalogEntry.version,
  format: catalogEntry.format,
  relativePath: 'soundfonts/packs/musescore-general-sf3/MuseScore_General.sf3',
  sizeBytes: catalogEntry.sizeBytes,
  sha256: catalogEntry.sha256,
  licenseId: catalogEntry.licenseId,
  attribution: catalogEntry.attribution,
  installedAtIso: '2026-12-27T20:30:00.000Z',
  presets: catalogEntry.presets,
});

const localImportedPack: InstalledSamplePack = InstalledSamplePackSchema.parse({
  packId: 'local-custom-piano-12345678',
  source: 'local-import',
  name: 'Custom Piano',
  version: 'local',
  format: 'sf2',
  relativePath: 'soundfonts/user/local-custom-piano-12345678/Custom Piano.sf2',
  sizeBytes: 2048,
  sha256: VALID_SHA256,
  licenseId: 'Local-User',
  attribution: 'Lokálně importovaný soubor uživatele.',
  installedAtIso: '2026-12-27T20:31:00.000Z',
  presets: [
    {
      id: 'local-custom-piano-12345678-default',
      name: 'Custom Piano',
      category: 'piano',
      description: 'Lokálně importovaný SF2 soundbank.',
      bank: 0,
      program: 0,
      velocityCurve: { kind: 'soft' },
      fxProfile: 'concert-hall',
    },
  ],
});

interface FakeSamplesApiController {
  api: SamplesAPI;
  emitProgress: (event: DownloadProgressEvent) => void;
}

function createFakeSamplesApi(overrides: Partial<SamplesAPI> = {}): FakeSamplesApiController {
  let progressListener: ((event: DownloadProgressEvent) => void) | null = null;
  const base: SamplesAPI = {
    listInstalled: async () => [installedPack],
    downloadPack: async (_request: DownloadPackRequest) => installedPack,
    cancelDownload: async (_packId: string) => undefined,
    uninstallPack: async (_packId: string) => undefined,
    importLocalSoundFont: async () => localImportedPack,
    onDownloadProgress: (listener) => {
      progressListener = listener;
      return () => {
        progressListener = null;
      };
    },
  };
  return {
    api: { ...base, ...overrides },
    emitProgress: (event) => {
      progressListener?.(event);
    },
  };
}

describe('useSampleLibraryStore', () => {
  beforeEach(() => {
    useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
    useAudioStore.getState().setActivePreset(DEFAULT_PRESET_ID);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('handles non-Electron environments cleanly without errors during refresh', async () => {
    const store = createSampleLibraryStore(new SampleLibraryClient());

    expect(store.getState().isAvailable).toBe(false);
    await store.getState().initialize();

    expect(store.getState().initialized).toBe(true);
    expect(store.getState().isLoading).toBe(false);
    expect(store.getState().error).toBeNull();
    expect(store.getState().installedPacks).toEqual([]);

    const result = await store.getState().installPack(catalogEntry);
    expect(result).toBeNull();
    expect(store.getState().error).toContain('Electron');
  });

  it('loads installed packs and registers Zod-validated userData presets in useAudioStore', async () => {
    const { api } = createFakeSamplesApi();
    const store = createSampleLibraryStore(new SampleLibraryClient(api));

    await store.getState().refreshInstalled();

    expect(store.getState().installedPacks).toEqual([installedPack]);
    expect(store.getState().error).toBeNull();

    const presets = useAudioStore.getState().presets;
    // MuseScore pack with program 0 also derives Concert Grand + Warm Pad layered preset
    expect(presets).toHaveLength(DEFAULT_SOUND_PRESETS.length + 2);
    const registered = presets.find(
      (preset) => preset.id === 'musescore-general-concert-grand',
    );
    expect(registered?.layers[0].source).toEqual({
      kind: 'soundfont',
      sourceRoot: 'userData',
      relativePath: installedPack.relativePath,
      bank: 0,
      program: 0,
    });
  });

  it('tracks download progress, registers installed presets and completes installation', async () => {
    let resolveDownload: ((pack: InstalledSamplePack) => void) | undefined;
    const downloadPack = vi.fn<SamplesAPI['downloadPack']>(
      (_request: DownloadPackRequest) =>
        new Promise<InstalledSamplePack>((resolve) => {
          resolveDownload = resolve;
        }),
    );
    const { api, emitProgress } = createFakeSamplesApi({ downloadPack });
    const store = createSampleLibraryStore(new SampleLibraryClient(api));

    const installPromise = store.getState().installPack(catalogEntry);
    expect(store.getState().downloadByPackId[catalogEntry.id]?.phase).toBe('connecting');

    emitProgress({
      packId: catalogEntry.id,
      phase: 'downloading',
      receivedBytes: 1024,
      totalBytes: catalogEntry.sizeBytes,
      percent: 42,
    });
    expect(store.getState().downloadByPackId[catalogEntry.id]?.percent).toBe(42);

    resolveDownload?.(installedPack);
    const installed = await installPromise;

    expect(installed).toEqual(installedPack);
    expect(downloadPack).toHaveBeenCalledWith({ packId: catalogEntry.id });
    expect(store.getState().installedPacks).toEqual([installedPack]);
    expect(store.getState().downloadByPackId[catalogEntry.id]?.phase).toBe('completed');
    expect(
      useAudioStore
        .getState()
        .presets.some((preset) => preset.id === 'musescore-general-concert-grand'),
    ).toBe(true);
  });

  it('stores download errors and lets the user cancel an active download without an error', async () => {
    let rejectDownload: ((error: Error) => void) | undefined;
    const downloadPack = vi.fn<SamplesAPI['downloadPack']>(
      (_request: DownloadPackRequest) =>
        new Promise<InstalledSamplePack>((_resolve, reject) => {
          rejectDownload = reject;
        }),
    );
    const cancelDownload = vi.fn<SamplesAPI['cancelDownload']>(async (packId: string) => {
      progress?.emitProgress({
        packId,
        phase: 'cancelled',
        receivedBytes: 0,
        totalBytes: catalogEntry.sizeBytes,
        percent: 0,
        errorMessage: 'Stahování bylo zrušeno uživatelem',
      });
      rejectDownload?.(new Error(`Stahování balíčku "${packId}" bylo zrušeno`));
    });
    const progress = createFakeSamplesApi({ downloadPack, cancelDownload });
    const store = createSampleLibraryStore(new SampleLibraryClient(progress.api));

    const installPromise = store.getState().installPack(catalogEntry);
    await store.getState().cancelDownload(catalogEntry.id);

    expect(await installPromise).toBeNull();
    expect(cancelDownload).toHaveBeenCalledWith(catalogEntry.id);
    expect(store.getState().error).toBeNull();
    expect(store.getState().downloadByPackId[catalogEntry.id]?.phase).toBe('cancelled');

    const failingApi = createFakeSamplesApi({
      downloadPack: async () => {
        throw new Error('SHA-256 integritní kontrola selhala');
      },
    });
    const failingStore = createSampleLibraryStore(new SampleLibraryClient(failingApi.api));
    expect(await failingStore.getState().installPack(catalogEntry)).toBeNull();
    expect(failingStore.getState().error).toContain('SHA-256');
  });

  it('evicts cache and switches away from removed active preset during uninstallation', async () => {
    const uninstallPack = vi.fn<SamplesAPI['uninstallPack']>(async () => undefined);
    const runtimeSpy = vi
      .spyOn(audioRuntime, 'handleSamplePackUninstalled')
      .mockResolvedValue();
    const { api } = createFakeSamplesApi({ uninstallPack });
    const store = createSampleLibraryStore(new SampleLibraryClient(api));

    await store.getState().refreshInstalled();
    expect(
      useAudioStore
        .getState()
        .presets.some((preset) => preset.id === 'musescore-general-concert-grand'),
    ).toBe(true);

    const uninstalled = await store.getState().uninstallPack(installedPack.packId);

    expect(uninstalled).toBe(true);
    expect(uninstallPack).toHaveBeenCalledWith(installedPack.packId);
    expect(store.getState().installedPacks).toEqual([]);
    expect(runtimeSpy).toHaveBeenCalledWith(
      installedPack.relativePath,
      ['musescore-general-concert-grand'],
      'userData',
    );
    expect(
      useAudioStore
        .getState()
        .presets.some((preset) => preset.id === 'musescore-general-concert-grand'),
    ).toBe(false);
    expect(useAudioStore.getState().presets).toHaveLength(DEFAULT_SOUND_PRESETS.length);
  });

  it('registers locally imported soundfonts and ignores a cancelled dialog', async () => {
    const importLocalSoundFont = vi.fn<SamplesAPI['importLocalSoundFont']>(async () => null);
    const { api } = createFakeSamplesApi({ importLocalSoundFont });
    const store = createSampleLibraryStore(new SampleLibraryClient(api));

    expect(await store.getState().importLocalSoundFont()).toBeNull();
    expect(store.getState().installedPacks).toEqual([]);

    importLocalSoundFont.mockResolvedValueOnce(localImportedPack);
    const imported = await store.getState().importLocalSoundFont();

    expect(imported).toEqual(localImportedPack);
    expect(store.getState().installedPacks).toEqual([localImportedPack]);
    const registered = useAudioStore
      .getState()
      .presets.find((preset) => preset.id === 'local-custom-piano-12345678-default');
    expect(registered?.layers[0].source).toEqual({
      kind: 'soundfont',
      sourceRoot: 'userData',
      relativePath: localImportedPack.relativePath,
      bank: 0,
      program: 0,
    });
  });

  it('concurrent initialize() calls await in-flight listInstalled() and restore persisted lastActivePresetId', async () => {
    let resolveList: ((packs: InstalledSamplePack[]) => void) | undefined;
    const listInstalled = vi.fn<SamplesAPI['listInstalled']>(
      () =>
        new Promise<InstalledSamplePack[]>((resolve) => {
          resolveList = resolve;
        }),
    );
    const { api } = createFakeSamplesApi({ listInstalled });
    const store = createSampleLibraryStore(new SampleLibraryClient(api));

    useAudioStore.setState({
      initialized: false,
      presets: [...DEFAULT_SOUND_PRESETS],
      activePresetId: DEFAULT_PRESET_ID,
      lastActivePresetId: 'musescore-general-concert-grand',
    });

    const firstInit = store.getState().initialize();
    let secondResolvedEarly = false;
    const secondInit = store
      .getState()
      .initialize()
      .then(() => {
        if (!store.getState().initialized) {
          secondResolvedEarly = true;
        }
      });

    await Promise.resolve();
    expect(secondResolvedEarly).toBe(false);

    resolveList?.([installedPack]);
    await Promise.all([firstInit, secondInit]);

    expect(listInstalled).toHaveBeenCalledTimes(1);
    expect(store.getState().initialized).toBe(true);
    expect(useAudioStore.getState().activePresetId).toBe('musescore-general-concert-grand');
  });
});
