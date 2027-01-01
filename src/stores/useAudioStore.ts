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
import { logger } from '../utils/logger';

export const AUDIO_OUTPUT_PREFERENCES_STORAGE_KEY = 'harmonia:audio-output:v1';
export const NATIVE_AUDIO_CONFIG_STORAGE_KEY = 'harmonia:native-audio-config:v1';
export const MIN_MASTER_VOLUME = 0;
export const MAX_UI_MASTER_VOLUME = 1.5;
export const DEFAULT_MASTER_VOLUME = 1.0;

export const MasterVolumeSchema = z
  .number()
  .finite()
  .min(MIN_MASTER_VOLUME)
  .max(MAX_UI_MASTER_VOLUME);

export const AudioOutputPreferencesSchema = z.object({
  masterVolume: MasterVolumeSchema.default(DEFAULT_MASTER_VOLUME),
  muted: z.boolean().default(false),
});

export type AudioOutputPreferences = z.infer<typeof AudioOutputPreferencesSchema>;

const DEFAULT_AUDIO_OUTPUT_PREFERENCES: AudioOutputPreferences = {
  masterVolume: DEFAULT_MASTER_VOLUME,
  muted: false,
};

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
  initialized: boolean;
  error: string | null;
  latencyStats: AudioLatencyStats | null;
  masterVolume: number;
  muted: boolean;
  nativeAvailability: NativeAudioAvailability | null;
  nativeConfig: NativeAudioConfig;
  activeBackend: AudioBackendId;
  nativeFallbackReason: string | null;
  nativeOutputDevices: readonly NativeAudioDeviceInfo[];
  switchingBackend: boolean;

  setPresets: (presets: readonly SoundPreset[]) => void;
  setActivePreset: (id: string) => void;
  setLoadingPreset: (id: string | null) => void;
  setInitialized: (initialized: boolean) => void;
  setError: (error: string | null) => void;
  setLatencyStats: (stats: AudioLatencyStats | null) => void;
  setMasterVolume: (volume: number) => void;
  setMuted: (muted: boolean) => void;
  resetOutputPreferences: () => void;
  setNativeAvailability: (availability: NativeAudioAvailability | null) => void;
  setNativeConfig: (config: NativeAudioConfig) => void;
  setActiveBackend: (backend: AudioBackendId) => void;
  setNativeFallbackReason: (reason: string | null) => void;
  setNativeOutputDevices: (devices: readonly NativeAudioDeviceInfo[]) => void;
  setSwitchingBackend: (switching: boolean) => void;
}

const initialOutputPreferences = loadStoredAudioOutputPreferences();
const initialNativeConfig = loadStoredNativeAudioConfig();

export const useAudioStore = create<AudioState>((set, get) => ({
  presets: [...DEFAULT_SOUND_PRESETS],
  activePresetId: DEFAULT_PRESET_ID,
  loadingPresetId: null,
  initialized: false,
  error: null,
  latencyStats: null,
  masterVolume: initialOutputPreferences.masterVolume,
  muted: initialOutputPreferences.muted,
  nativeAvailability: null,
  nativeConfig: initialNativeConfig,
  activeBackend: 'webaudio-spessasynth',
  nativeFallbackReason: null,
  nativeOutputDevices: [],
  switchingBackend: false,

  setPresets: (presets) => set({ presets: [...presets] }),
  setActivePreset: (activePresetId) => set({ activePresetId }),
  setLoadingPreset: (loadingPresetId) => set({ loadingPresetId }),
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
