import { z } from 'zod';
import { create } from 'zustand';
import {
  DEFAULT_PRESET_ID,
  DEFAULT_SOUND_PRESETS,
} from '../config/defaultSoundPresets';
import type {
  AudioBackendId,
  AudioLatencyStats,
} from '../services/audio/ports/AudioEngine';
import {
  DEFAULT_NATIVE_AUDIO_CONFIG,
  NativeAudioConfigSchema,
  type NativeAudioAvailability,
  type NativeAudioConfig,
  type NativeAudioDeviceInfo,
} from '../services/audio/schemas/nativeAudio.schema';
import type { SoundPreset } from '../services/audio/schemas/soundPreset.schema';
import { DEFAULT_BUNDLED_PRESET_ID } from '../services/sampleLibrary/gmPresetClassifier';
import { logger } from '../utils/logger';

export const AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY = 'harmonia:audio-output:v1';
export const NATIVE_AUDIO_CONFIG_STORAGE_KEY = 'harmonia:native-audio-config:v1';
export const INSTRUMENT_PREFERENCES_STORAGE_KEY = 'harmonia:instrument-preferences:v1';
export const MIN_MASTER_VOLUME = 0;
export const MAX_UI_MASTER_VOLUME = 1.5;
export const DEFAULT_MASTER_VOLUME = 1.0;
export const MAX_RECENT_PRESETS = 5;

export const DEFAULT_FAVORITE_PRESET_IDS: readonly string[] = [
  DEFAULT_BUNDLED_PRESET_ID,
  'concert-grand-warm-pad',
  'musescore-general-electric-piano',
  'musescore-general-sf3-b0-p16',
  'musescore-general-warm-strings',
  DEFAULT_PRESET_ID,
];

export const MasterVolumeSchema = z
  .number()
  .finite()
  .min(MIN_MASTER_VOLUME)
  .max(MAX_UI_MASTER_VOLUME);

export const AudioOutputPreferencesSchema = z.object({
  masterVolume: MasterVolumeSchema.default(DEFAULT_MASTER_VOLUME),
  muted: z.boolean().default(false),
});

export const InstrumentPreferencesSchema = z.object({
  lastActivePresetId: z.string().min(1).max(64).nullable().default(null),
  favoritePresetIds: z.array(z.string().min(1).max(64)).max(128).default([]),
  recentPresetIds: z.array(z.string().min(1).max(64)).max(10).default([]),
});

export type AudioOutputPreferences = z.infer<typeof AudioOutputPreferencesSchema>;
export type InstrumentPreferences = z.infer<typeof InstrumentPreferencesSchema>;

const DEFAULT_AUDIO_OUTPUT_PREFERENCES: AudioOutputPreferences = {
  masterVolume: DEFAULT_MASTER_VOLUME,
  muted: false,
};

function buildDefaultInstrumentPreferences(): InstrumentPreferences {
  return {
    lastActivePresetId: null,
    favoritePresetIds: [...DEFAULT_FAVORITE_PRESET_IDS],
    recentPresetIds: [],
  };
}

export function resolvePreferredPresetId(
  presets: readonly SoundPreset[],
  lastActivePresetId: string | null,
): string {
  if (
    lastActivePresetId !== null &&
    presets.some((preset) => preset.id === lastActivePresetId)
  ) {
    return lastActivePresetId;
  }
  if (presets.some((preset) => preset.id === DEFAULT_BUNDLED_PRESET_ID)) {
    return DEFAULT_BUNDLED_PRESET_ID;
  }
  if (presets.some((preset) => preset.id === DEFAULT_PRESET_ID)) {
    return DEFAULT_PRESET_ID;
  }
  return presets[0]?.id ?? DEFAULT_PRESET_ID;
}

export function parseMasterVolume(input: unknown): number {
  const result = MasterVolumeSchema.safeParse(input);
  if (!result.success) {
    throw new RangeError(
      `Master volume musí být číslo v rozsahu ${String(MIN_MASTER_VOLUME)}..${String(MAX_UI_MASTER_VOLUME)} (získáno: ${String(input)})`,
    );
  }
  return Math.round(result.data * 100) / 100;
}

export function parseAudioOutputPreferences(input: unknown): AudioOutputPreferences {
  const result = AudioOutputPreferencesSchema.safeParse(input);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Neplatné předvolby výstupu audia: ${details}`);
  }
  return {
    masterVolume: Math.round(result.data.masterVolume * 100) / 100,
    muted: result.data.muted,
  };
}

export function getEffectiveMasterVolume(masterVolume: number, muted: boolean): number {
  const validated = parseMasterVolume(masterVolume);
  return muted ? 0 : validated;
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return typeof window.localStorage !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function loadStoredAudioOutputPreferences(): AudioOutputPreferences {
  const storage = getStorage();
  if (!storage) {
    return { ...DEFAULT_AUDIO_OUTPUT_PREFERENCES };
  }
  const raw = storage.getItem(AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_AUDIO_OUTPUT_PREFERENCES };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = AudioOutputPreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn(
        'useAudioStore',
        'Uložené předvolby hlasitosti jsou neplatné, obnovuji výchozí',
      );
      return { ...DEFAULT_AUDIO_OUTPUT_PREFERENCES };
    }
    return {
      masterVolume: Math.round(result.data.masterVolume * 100) / 100,
      muted: result.data.muted,
    };
  } catch (error) {
    logger.warn(
      'useAudioStore',
      'Nepodařilo se načíst předvolby hlasitosti z localStorage',
      error,
    );
    return { ...DEFAULT_AUDIO_OUTPUT_PREFERENCES };
  }
}

function saveAudioOutputPreferences(preferences: AudioOutputPreferences): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    logger.warn(
      'useAudioStore',
      'Nepodařilo se uložit předvolby hlasitosti do localStorage',
      error,
    );
  }
}

export function loadStoredInstrumentPreferences(): InstrumentPreferences {
  const storage = getStorage();
  if (!storage) {
    return buildDefaultInstrumentPreferences();
  }
  const raw = storage.getItem(INSTRUMENT_PREFERENCES_STORAGE_KEY);
  if (raw === null) {
    return buildDefaultInstrumentPreferences();
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = InstrumentPreferencesSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn(
        'useAudioStore',
        'Stored instrument preferences are invalid, restoring defaults',
      );
      return buildDefaultInstrumentPreferences();
    }
    return result.data;
  } catch (error) {
    logger.warn(
      'useAudioStore',
      'Failed to load instrument preferences from localStorage',
      error,
    );
    return buildDefaultInstrumentPreferences();
  }
}

function saveInstrumentPreferences(preferences: InstrumentPreferences): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(INSTRUMENT_PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    logger.warn(
      'useAudioStore',
      'Failed to persist instrument preferences to localStorage',
      error,
    );
  }
}

export function loadStoredNativeAudioConfig(): NativeAudioConfig {
  const storage = getStorage();
  if (!storage) {
    return { ...DEFAULT_NATIVE_AUDIO_CONFIG };
  }
  const raw = storage.getItem(NATIVE_AUDIO_CONFIG_STORAGE_KEY);
  if (raw === null) {
    return { ...DEFAULT_NATIVE_AUDIO_CONFIG };
  }
  try {
    const parsedJson: unknown = JSON.parse(raw);
    const result = NativeAudioConfigSchema.safeParse(parsedJson);
    if (!result.success) {
      logger.warn(
        'useAudioStore',
        'Stored native audio config is invalid, restoring defaults',
      );
      return { ...DEFAULT_NATIVE_AUDIO_CONFIG };
    }
    return result.data;
  } catch (error) {
    logger.warn(
      'useAudioStore',
      'Failed to load native audio config from localStorage',
      error,
    );
    return { ...DEFAULT_NATIVE_AUDIO_CONFIG };
  }
}

function saveNativeAudioConfig(config: NativeAudioConfig): void {
  const storage = getStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(NATIVE_AUDIO_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch (error) {
    logger.warn(
      'useAudioStore',
      'Failed to persist native audio config to localStorage',
      error,
    );
  }
}

interface AudioState {
  presets: readonly SoundPreset[];
  activePresetId: string;
  loadingPresetId: string | null;
  loadingBankName: string | null;
  initialized: boolean;
  error: string | null;
  latencyStats: AudioLatencyStats | null;
  masterVolume: number;
  muted: boolean;
  lastActivePresetId: string | null;
  favoritePresetIds: readonly string[];
  recentPresetIds: readonly string[];
  cachedSoundFontKeys: readonly string[];
  nativeAvailability: NativeAudioAvailability | null;
  nativeConfig: NativeAudioConfig;
  activeBackend: AudioBackendId;
  nativeFallbackReason: string | null;
  nativeOutputDevices: readonly NativeAudioDeviceInfo[];
  switchingBackend: boolean;

  setPresets: (presets: readonly SoundPreset[]) => void;
  setActivePreset: (id: string, options?: { persist?: boolean }) => void;
  setLoadingPreset: (id: string | null, bankName?: string | null) => void;
  setInitialized: (initialized: boolean) => void;
  setError: (error: string | null) => void;
  setLatencyStats: (stats: AudioLatencyStats | null) => void;
  setMasterVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  resetOutputPreferences: () => void;
  toggleFavoritePreset: (presetId: string) => void;
  resetInstrumentPreferences: () => void;
  setCachedSoundFontKeys: (keys: readonly string[]) => void;
  setNativeAvailability: (availability: NativeAudioAvailability | null) => void;
  setNativeConfig: (config: NativeAudioConfig) => void;
  setActiveBackend: (backend: AudioBackendId) => void;
  setNativeFallbackReason: (reason: string | null) => void;
  setNativeOutputDevices: (devices: readonly NativeAudioDeviceInfo[]) => void;
  setSwitchingBackend: (switching: boolean) => void;
}

const initialOutputPreferences = loadStoredAudioOutputPreferences();
const initialInstrumentPreferences = loadStoredInstrumentPreferences();
const initialNativeConfig = loadStoredNativeAudioConfig();

export const useAudioStore = create<AudioState>((set, get) => ({
  presets: [...DEFAULT_SOUND_PRESETS],
  activePresetId: resolvePreferredPresetId(
    DEFAULT_SOUND_PRESETS,
    initialInstrumentPreferences.lastActivePresetId,
  ),
  loadingPresetId: null,
  loadingBankName: null,
  initialized: false,
  error: null,
  latencyStats: null,
  masterVolume: initialOutputPreferences.masterVolume,
  muted: initialOutputPreferences.muted,
  lastActivePresetId: initialInstrumentPreferences.lastActivePresetId,
  favoritePresetIds: initialInstrumentPreferences.favoritePresetIds,
  recentPresetIds: initialInstrumentPreferences.recentPresetIds,
  cachedSoundFontKeys: [],
  nativeAvailability: null,
  nativeConfig: initialNativeConfig,
  activeBackend: 'webaudio-spessasynth',
  nativeFallbackReason: null,
  nativeOutputDevices: [],
  switchingBackend: false,

  setPresets: (presets) => set({ presets: [...presets] }),

  setActivePreset: (activePresetId, options) => {
    const shouldPersist = options?.persist !== false;
    if (!shouldPersist) {
      set({ activePresetId });
      return;
    }
    const nextRecent = [
      activePresetId,
      ...get().recentPresetIds.filter((id) => id !== activePresetId),
    ].slice(0, MAX_RECENT_PRESETS);
    const nextPrefs: InstrumentPreferences = {
      lastActivePresetId: activePresetId,
      favoritePresetIds: [...get().favoritePresetIds],
      recentPresetIds: nextRecent,
    };
    saveInstrumentPreferences(nextPrefs);
    set({
      activePresetId,
      lastActivePresetId: activePresetId,
      recentPresetIds: nextRecent,
    });
  },

  setLoadingPreset: (loadingPresetId, loadingBankName = null) =>
    set({
      loadingPresetId,
      loadingBankName: loadingPresetId === null ? null : loadingBankName,
    }),

  setInitialized: (initialized) => set({ initialized }),
  setError: (error) => set({ error }),
  setLatencyStats: (latencyStats) => set({ latencyStats }),

  setMasterVolume: (volume) => {
    const validated = parseMasterVolume(volume);
    const nextPreferences: AudioOutputPreferences = {
      masterVolume: validated,
      muted: get().muted,
    };
    saveAudioOutputPreferences(nextPreferences);
    set({ masterVolume: validated });
  },

  setMuted: (muted) => {
    const nextMuted = Boolean(muted);
    const nextPreferences: AudioOutputPreferences = {
      masterVolume: get().masterVolume,
      muted: nextMuted,
    };
    saveAudioOutputPreferences(nextPreferences);
    set({ muted: nextMuted });
  },

  resetOutputPreferences: () => {
    const defaults: AudioOutputPreferences = { ...DEFAULT_AUDIO_OUTPUT_PREFERENCES };
    saveAudioOutputPreferences(defaults);
    set(defaults);
  },

  toggleFavoritePreset: (presetId) => {
    const trimmed = presetId.trim();
    if (trimmed.length === 0 || trimmed.length > 64) {
      return;
    }
    const current = get().favoritePresetIds;
    const exists = current.includes(trimmed);
    const nextFavorites = exists
      ? current.filter((id) => id !== trimmed)
      : [trimmed, ...current].slice(0, 128);
    const nextPrefs: InstrumentPreferences = {
      lastActivePresetId: get().lastActivePresetId,
      favoritePresetIds: nextFavorites,
      recentPresetIds: [...get().recentPresetIds],
    };
    saveInstrumentPreferences(nextPrefs);
    set({ favoritePresetIds: nextFavorites });
  },

  resetInstrumentPreferences: () => {
    const defaults = buildDefaultInstrumentPreferences();
    saveInstrumentPreferences(defaults);
    set({
      lastActivePresetId: defaults.lastActivePresetId,
      favoritePresetIds: defaults.favoritePresetIds,
      recentPresetIds: defaults.recentPresetIds,
    });
  },

  setCachedSoundFontKeys: (keys) => set({ cachedSoundFontKeys: [...keys] }),
  setNativeAvailability: (nativeAvailability) => set({ nativeAvailability }),
  setNativeConfig: (config) => {
    const validated = NativeAudioConfigSchema.parse(config);
    saveNativeAudioConfig(validated);
    set({ nativeConfig: validated });
  },
  setActiveBackend: (activeBackend) => set({ activeBackend }),
  setNativeFallbackReason: (nativeFallbackReason) => set({ nativeFallbackReason }),
  setNativeOutputDevices: (devices) => set({ nativeOutputDevices: [...devices] }),
  setSwitchingBackend: (switchingBackend) => set({ switchingBackend }),
}));
