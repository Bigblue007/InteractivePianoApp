import { create } from 'zustand';
import { DEFAULT_SOUND_PRESETS } from '../config/defaultSoundPresets';
import { audioRuntime } from '../services/audio/AudioRuntime';
import { SampleLibraryClient, SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE } from '../services/sampleLibrary/SampleLibraryClient';
import { buildUserDataPresets } from '../services/sampleLibrary/samplePresetMapper';
import {
  DownloadProgressEventSchema,
  SamplePackCatalogEntrySchema,
  SamplePackIdSchema,
  type DownloadProgressEvent,
  type InstalledSamplePack,
  type SamplePackCatalogEntry,
} from '../services/sampleLibrary/schemas/samplePack.schema';
import { resolvePreferredPresetId, useAudioStore } from './useAudioStore';

type DownloadProgressByPackId = Readonly<Record<string, DownloadProgressEvent>>;

export interface SampleLibraryState {
  readonly isAvailable: boolean;
  readonly initialized: boolean;
  readonly isLoading: boolean;
  readonly installedPacks: readonly InstalledSamplePack[];
  readonly downloadByPackId: DownloadProgressByPackId;
  readonly error: string | null;

  initialize: () => Promise<void>;
  refreshInstalled: () => Promise<void>;
  installPack: (entry: SamplePackCatalogEntry) => Promise<InstalledSamplePack | null>;
  cancelDownload: (packId: string) => Promise<void>;
  uninstallPack: (packId: string) => Promise<boolean>;
  importLocalSoundFont: () => Promise<InstalledSamplePack | null>;
  clearError: () => void;
}

function toErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) {
    const message = error.message.trim();
    if (message.length > 0) {
      return message;
    }
  }
  return fallback;
}

function syncPresetsToAudioStore(installedPacks: readonly InstalledSamplePack[]): void {
  const userPresets = buildUserDataPresets(installedPacks);
  const allPresets = [...userPresets, ...DEFAULT_SOUND_PRESETS];
  const audioStore = useAudioStore.getState();
  audioStore.setPresets(allPresets);

  if (!audioStore.initialized) {
    const preferredId = resolvePreferredPresetId(allPresets, audioStore.lastActivePresetId);
    if (audioStore.activePresetId !== preferredId) {
      audioStore.setActivePreset(preferredId, { persist: false });
    }
    void audioRuntime.prewarmActivePresetSoundFont();
  }
}

export function createSampleLibraryStore(client: SampleLibraryClient) {
  const cancelRequestedPackIds = new Set<string>();
  let initializePromise: Promise<void> | null = null;

  return create<SampleLibraryState>((set, get) => {
    client.onDownloadProgress((event) => {
      set((state) => ({
        downloadByPackId: {
          ...state.downloadByPackId,
          [event.packId]: event,
        },
        error:
          event.phase === 'error' && event.errorMessage !== undefined
            ? event.errorMessage
            : state.error,
      }));
    });

    return {
      isAvailable: client.isAvailable(),
      initialized: false,
      isLoading: false,
      installedPacks: [],
      downloadByPackId: {},
      error: null,

      initialize: async () => {
        if (get().initialized) {
          return;
        }
        if (initializePromise !== null) {
          await initializePromise;
          return;
        }
        initializePromise = (async () => {
          try {
            await get().refreshInstalled();
          } finally {
            set({ initialized: true });
            initializePromise = null;
          }
        })();
        await initializePromise;
      },

      refreshInstalled: async () => {
        if (!client.isAvailable()) {
          useAudioStore.getState().setPresets([...DEFAULT_SOUND_PRESETS]);
          set({
            isAvailable: false,
            isLoading: false,
            installedPacks: [],
          });
          return;
        }

        set({ isLoading: true, error: null });
        try {
          const installedPacks = await client.listInstalled();
          syncPresetsToAudioStore(installedPacks);
          set({
            isAvailable: true,
            isLoading: false,
            installedPacks,
            error: null,
          });
        } catch (error) {
          set({
            isLoading: false,
            error: toErrorMessage(error, 'Nepodařilo se načíst nainstalované zvukové banky.'),
          });
        }
      },

      installPack: async (entry) => {
        set({ error: null });
        if (!client.isAvailable()) {
          set({ error: SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE });
          return null;
        }

        let packId: string | null = null;
        try {
          const parsedEntry = SamplePackCatalogEntrySchema.parse(entry);
          const parsedPackId = parsedEntry.id;
          packId = parsedPackId;
          cancelRequestedPackIds.delete(parsedPackId);

          const connectingEvent = DownloadProgressEventSchema.parse({
            packId: parsedPackId,
            phase: 'connecting',
            receivedBytes: 0,
            totalBytes: parsedEntry.sizeBytes,
            percent: 0,
          });
          set((state) => ({
            downloadByPackId: {
              ...state.downloadByPackId,
              [parsedPackId]: connectingEvent,
            },
          }));

          const installed = await client.downloadPack({ packId: parsedPackId });
          const nextInstalledPacks = [
            ...get().installedPacks.filter((pack) => pack.packId !== installed.packId),
            installed,
          ];
          syncPresetsToAudioStore(nextInstalledPacks);

          const completedEvent = DownloadProgressEventSchema.parse({
            packId: installed.packId,
            phase: 'completed',
            receivedBytes: installed.sizeBytes,
            totalBytes: installed.sizeBytes,
            percent: 100,
          });
          set((state) => ({
            installedPacks: nextInstalledPacks,
            downloadByPackId: {
              ...state.downloadByPackId,
              [installed.packId]: completedEvent,
            },
          }));
          return installed;
        } catch (error) {
          const wasCancelled = packId !== null && cancelRequestedPackIds.has(packId);
          if (packId !== null) {
            cancelRequestedPackIds.delete(packId);
          }
          if (!wasCancelled) {
            set({
              error: toErrorMessage(error, 'Instalace zvukového banku selhala.'),
            });
          }
          return null;
        }
      },

      cancelDownload: async (packId) => {
        set({ error: null });
        if (!client.isAvailable()) {
          set({ error: SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE });
          return;
        }

        let validatedPackId: string | null = null;
        try {
          validatedPackId = SamplePackIdSchema.parse(packId);
          cancelRequestedPackIds.add(validatedPackId);
          await client.cancelDownload(validatedPackId);
        } catch (error) {
          if (validatedPackId !== null) {
            cancelRequestedPackIds.delete(validatedPackId);
          }
          set({
            error: toErrorMessage(error, 'Zrušení stahování zvukového banku selhalo.'),
          });
        }
      },

      uninstallPack: async (packId) => {
        set({ error: null });
        if (!client.isAvailable()) {
          set({ error: SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE });
          return false;
        }

        try {
          const validatedPackId = SamplePackIdSchema.parse(packId);
          const targetPack = get().installedPacks.find(
            (pack) => pack.packId === validatedPackId,
          );
          await client.uninstallPack(validatedPackId);

          const nextInstalledPacks = get().installedPacks.filter(
            (pack) => pack.packId !== validatedPackId,
          );
          syncPresetsToAudioStore(nextInstalledPacks);
          set((state) => ({
            installedPacks: nextInstalledPacks,
            downloadByPackId: Object.fromEntries(
              Object.entries(state.downloadByPackId).filter(([id]) => id !== validatedPackId),
            ),
          }));

          if (targetPack) {
            await audioRuntime.handleSamplePackUninstalled(
              targetPack.relativePath,
              targetPack.presets.map((template) => template.id),
              targetPack.sourceRoot,
            );
          }
          return true;
        } catch (error) {
          set({
            error: toErrorMessage(error, 'Odinstalace zvukového banku selhala.'),
          });
          return false;
        }
      },

      importLocalSoundFont: async () => {
        set({ error: null });
        if (!client.isAvailable()) {
          set({ error: SAMPLE_LIBRARY_UNAVAILABLE_MESSAGE });
          return null;
        }

        try {
          const installed = await client.importLocalSoundFont();
          if (!installed) {
            return null;
          }

          const nextInstalledPacks = [
            ...get().installedPacks.filter((pack) => pack.packId !== installed.packId),
            installed,
          ];
          syncPresetsToAudioStore(nextInstalledPacks);
          set({ installedPacks: nextInstalledPacks });
          return installed;
        } catch (error) {
          set({
            error: toErrorMessage(error, 'Import lokálního zvukového banku selhal.'),
          });
          return null;
        }
      },

      clearError: () => {
        set({ error: null });
      },
    };
  });
}

export const useSampleLibraryStore = createSampleLibraryStore(new SampleLibraryClient());
